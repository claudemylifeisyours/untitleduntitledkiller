// Group chat storage modes (C7, "Store in My Cloud Vault"; migration 046). Files sent in a chat normally last one week and count against
// nobody. A group can turn on a vault: files sent with ?vault=1 (PUT /v1/msg/chats/:id/att?vault=1) are then KEPT (no expiry) inside the
// vault's capacity, until the vault is turned off (they then last the usual week from that moment). The server still never sees what a
// file is: it only knows sizes and who sent them, as for every chat file.
//   mode owner   one member (the sponsor, whoever turns it on) backs the pool with their plan, up to a cap they choose (at most their
//                remaining cloud storage when they set it).
//   mode pool    members pledge capacity from their own plans; the vault's capacity is the sum of the pledges.
//   mode split   billing (split equally or per uploader): waits on payments. Refused with code 'billing_soon'; the apps show it as
//                "Coming with payments". PLACEHOLDER before 1.0 (docs/placeholders.md): split billing.
// Live usage: bytes used, per-member bytes, and soft alerts at 80% and 90% (level; alert: the level just reached by an upload, once).
//   GET  /v1/msg/vault/:chat                     the vault of a group you are in: {on, mode, sponsor, cap, used, pct, level, members:[{uid, handle, bytes, pledge}], billing}
//   PUT  /v1/msg/vault/:chat {mode, cap}         group owner/admins: owner | pool | off (split answers 402 billing_soon)
//   PUT  /v1/msg/vault/:chat/pledge {bytes}      any member, pool mode: your pledge (0 takes it back; at most your remaining cloud storage)
//   admin: GET /v1/admin/vaults?q=  (every vault: chat id, mode, sponsor, cap, used, files, members; never names or contents)
//          POST /v1/admin/vaults/:chat/off       turn a vault off (its files then expire in a week like any chat file)
import { account, limitOf } from './cloud.js';
import { readObj } from './limits.js';

export const ATT_WEEK = 7 * 24 * 3600e3, VAULT_MAX = 2 * 1024 ** 4; // a cap can never be more than 2 TB
const idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(s);
const remaining = async (env, uid) => { const a = await account(env, uid); return Math.max(0, limitOf(a) - (a.bytes || 0)); };
const levelOf = pct => pct >= 90 ? 90 : pct >= 80 ? 80 : 0;

async function capOf(env, v) {
  if (!v) return 0; if (v.mode === 'owner') return v.cap || 0;
  if (v.mode === 'pool') { const r = await env.DB.prepare('SELECT COALESCE(SUM(bytes), 0) n FROM chat_vault_pledges WHERE chat_id = ?').bind(v.chat_id).first(); return r ? r.n : 0; }
  return 0;
}
const usedOf = async (env, chat) => ((await env.DB.prepare('SELECT COALESCE(SUM(size), 0) n FROM msg_blobs WHERE chat_id = ? AND vault = 1').bind(chat).first()) || {}).n || 0;
export const vaultRow = (env, chat) => env.DB.prepare('SELECT * FROM chat_vaults WHERE chat_id = ?').bind(chat).first().catch(() => null);

/** may `size` more bytes go into this group's vault? (checked by the attachment upload before it stores anything) */
export async function vaultRoom(env, chat, size) {
  const v = await vaultRow(env, chat); if (!v) return { error: [409, 'This group has no storage vault. Turn it on in the group\'s Storage settings, or send the file normally (it lasts one week).'] };
  const cap = await capOf(env, v), used = await usedOf(env, chat);
  if (used + size > cap) return { error: [413, 'The group\'s storage is full (' + Math.round(used / 1048576) + ' of ' + Math.round(cap / 1048576) + ' MB). Ask the group to add capacity, or send the file normally.'], code: 'vault_full' };
  return { ok: true };
}
/** after an upload: the soft alert level reached, reported once per level (80, then 90) */
export async function vaultAlert(env, chat) {
  const v = await vaultRow(env, chat); if (!v) return null; const cap = await capOf(env, v), used = await usedOf(env, chat), pct = cap ? Math.round(used / cap * 1000) / 10 : 0, lv = levelOf(pct);
  if (lv !== (v.alerted || 0)) await env.DB.prepare('UPDATE chat_vaults SET alerted = ? WHERE chat_id = ?').bind(lv, chat).run();
  return { level: lv, pct, used, cap, alert: lv > (v.alerted || 0) ? lv : 0 };
}
async function turnOff(env, chat) {
  const now = Date.now();
  await env.DB.batch([env.DB.prepare('UPDATE msg_blobs SET vault = 0, expires = ? WHERE chat_id = ? AND vault = 1').bind(now + ATT_WEEK, chat),
    env.DB.prepare('DELETE FROM chat_vault_pledges WHERE chat_id = ?').bind(chat), env.DB.prepare('DELETE FROM chat_vaults WHERE chat_id = ?').bind(chat)]);
}
async function view(env, chat, v) {
  const cap = await capOf(env, v), used = await usedOf(env, chat), pct = cap ? Math.round(used / cap * 1000) / 10 : 0;
  const mem = (await env.DB.prepare(`SELECT m.uid, p.handle, p.name, (SELECT COALESCE(SUM(size), 0) FROM msg_blobs b WHERE b.chat_id = m.chat_id AND b.uid = m.uid AND b.vault = 1) bytes,
    (SELECT bytes FROM chat_vault_pledges g WHERE g.chat_id = m.chat_id AND g.uid = m.uid) pledge FROM chat_members m LEFT JOIN profiles p ON p.uid = m.uid WHERE m.chat_id = ? ORDER BY bytes DESC LIMIT 500`).bind(chat).all()).results || [];
  return { on: !!v, mode: v ? v.mode : 'off', sponsor: v && v.sponsor || null, cap, used, pct, level: levelOf(pct), updated: v ? v.updated : null,
    members: mem.map(x => ({ uid: x.uid, handle: x.handle || null, name: x.name || x.handle || '', bytes: x.bytes || 0, pledge: x.pledge || 0 })),
    billing: { available: false, note: 'Split billing (equal or per uploader) is coming with payments.' } };
}

export async function vaultRoute(req, env, p, m, { firebaseUser, isAdmin, json, fail }) {
  const adm = p.startsWith('/v1/admin/vaults'); if (!adm && !p.startsWith('/v1/msg/vault/')) return null;
  const u = await firebaseUser(req, env); if (!u) return fail(401, 'Sign in first');
  if (adm) {
    if (!isAdmin(u, env)) return fail(403, 'Admins only');
    if (p === '/v1/admin/vaults' && m === 'GET') {
      const q = (new URL(req.url).searchParams.get('q') || '').trim().slice(0, 80);
      const rows = (await env.DB.prepare(`SELECT v.*, p.handle sponsor_handle, (SELECT COUNT(*) FROM chat_members WHERE chat_id = v.chat_id) members, (SELECT COUNT(*) FROM msg_blobs WHERE chat_id = v.chat_id AND vault = 1) files,
        (SELECT COALESCE(SUM(size), 0) FROM msg_blobs WHERE chat_id = v.chat_id AND vault = 1) used, (SELECT COALESCE(SUM(bytes), 0) FROM chat_vault_pledges WHERE chat_id = v.chat_id) pledged
        FROM chat_vaults v LEFT JOIN profiles p ON p.uid = v.sponsor ${q ? 'WHERE v.chat_id = ?1 OR p.handle LIKE ?2' : ''} ORDER BY used DESC LIMIT 200`).bind(...(q ? [q, '%' + q.replace(/^@/, '').replace(/[%_]/g, '') + '%'] : [])).all()).results || [];
      return json({ vaults: rows.map(r => { const cap = r.mode === 'pool' ? r.pledged : r.cap; return { chat: r.chat_id, mode: r.mode, sponsor: r.sponsor ? { uid: r.sponsor, handle: r.sponsor_handle || null } : null, cap, used: r.used, pct: cap ? Math.round(r.used / cap * 1000) / 10 : 0, files: r.files, members: r.members, updated: r.updated }; }) });
    }
    const om = p.match(/^\/v1\/admin\/vaults\/([A-Za-z0-9_-]{8,64})\/off$/);
    if (om && m === 'POST') { if (!(await vaultRow(env, om[1]))) return fail(404, 'No such vault'); await turnOff(env, om[1]); return json({ ok: true, off: om[1] }); }
    return fail(404, 'Not found');
  }
  const mm = p.match(/^\/v1\/msg\/vault\/([^/]+)(\/pledge)?$/); if (!mm || !idOk(mm[1])) return fail(404, 'No such chat');
  const chat = await env.DB.prepare('SELECT c.id, c.kind, m.role FROM chats c JOIN chat_members m ON m.chat_id = c.id WHERE c.id = ? AND m.uid = ?').bind(mm[1], u.uid).first();
  if (!chat) return fail(404, 'No such chat'); if (chat.kind !== 'group') return fail(400, 'Only group chats have a storage vault');
  let v = await vaultRow(env, chat.id);
  if (m === 'GET' && !mm[2]) return json(await view(env, chat.id, v));
  if (m !== 'PUT') return fail(405, 'GET or PUT');
  const b = await readObj(req);
  if (mm[2]) { // a pledge
    if (!v || v.mode !== 'pool') return fail(409, 'Pledges are for a shared pool. The group\'s storage is not a shared pool.');
    const n = Math.floor(+b.bytes); if (!Number.isFinite(n) || n < 0) return fail(400, 'Say how many bytes you pledge');
    if (n === 0) await env.DB.prepare('DELETE FROM chat_vault_pledges WHERE chat_id = ? AND uid = ?').bind(chat.id, u.uid).run();
    else { const cur = (await env.DB.prepare('SELECT bytes FROM chat_vault_pledges WHERE chat_id = ? AND uid = ?').bind(chat.id, u.uid).first() || {}).bytes || 0;
      if (n > cur && n - cur > await remaining(env, u.uid)) return fail(413, 'That is more than your remaining cloud storage.');
      const used = await usedOf(env, chat.id), others = (await env.DB.prepare('SELECT COALESCE(SUM(bytes), 0) n FROM chat_vault_pledges WHERE chat_id = ? AND uid != ?').bind(chat.id, u.uid).first()).n;
      if (others + n < used) return fail(409, 'The group already uses more than that. Pledge at least ' + Math.ceil((used - others) / 1048576) + ' MB, or remove files first.');
      await env.DB.prepare('INSERT INTO chat_vault_pledges (chat_id, uid, bytes, at) VALUES (?, ?, ?, ?) ON CONFLICT(chat_id, uid) DO UPDATE SET bytes = excluded.bytes, at = excluded.at').bind(chat.id, u.uid, Math.min(n, VAULT_MAX), Date.now()).run(); }
    await vaultAlert(env, chat.id); return json(await view(env, chat.id, await vaultRow(env, chat.id)));
  }
  if (chat.role !== 'owner' && chat.role !== 'admin') return fail(403, 'Only the group\'s admins can change its storage');
  const mode = b.mode;
  if (mode === 'split') return json({ error: 'Split billing comes with payments. Use a single owner or a shared pool for now.', code: 'billing_soon' }, 402);
  if (mode === 'off') { if (v) await turnOff(env, chat.id); return json(await view(env, chat.id, null)); }
  if (mode !== 'owner' && mode !== 'pool') return fail(400, 'Pick owner, pool or off');
  const used = await usedOf(env, chat.id), now = Date.now();
  if (mode === 'owner') {
    const cap = Math.floor(+b.cap); if (!(cap > 0)) return fail(400, 'Choose how much of your storage the group can use');
    const room = await remaining(env, u.uid) + (v && v.mode === 'owner' && v.sponsor === u.uid ? v.cap : 0);
    if (cap > room || cap > VAULT_MAX) return fail(413, 'That is more than your remaining cloud storage (' + Math.floor(room / 1048576) + ' MB).');
    if (cap < used) return fail(409, 'The group already uses ' + Math.ceil(used / 1048576) + ' MB. Choose at least that much.');
    await env.DB.prepare('INSERT INTO chat_vaults (chat_id, mode, sponsor, cap, alerted, by_uid, updated) VALUES (?1, ?2, ?3, ?4, 0, ?3, ?5) ON CONFLICT(chat_id) DO UPDATE SET mode = excluded.mode, sponsor = excluded.sponsor, cap = excluded.cap, by_uid = excluded.by_uid, updated = excluded.updated').bind(chat.id, 'owner', u.uid, cap, now).run();
    await env.DB.prepare('DELETE FROM chat_vault_pledges WHERE chat_id = ?').bind(chat.id).run();
  } else {
    await env.DB.prepare('INSERT INTO chat_vaults (chat_id, mode, sponsor, cap, alerted, by_uid, updated) VALUES (?1, ?2, NULL, 0, 0, ?3, ?4) ON CONFLICT(chat_id) DO UPDATE SET mode = excluded.mode, sponsor = NULL, cap = 0, by_uid = excluded.by_uid, updated = excluded.updated').bind(chat.id, 'pool', u.uid, now).run();
    const n = Math.floor(+b.cap); if (n > 0) { if (n > await remaining(env, u.uid)) return fail(413, 'That is more than your remaining cloud storage.'); await env.DB.prepare('INSERT INTO chat_vault_pledges (chat_id, uid, bytes, at) VALUES (?, ?, ?, ?) ON CONFLICT(chat_id, uid) DO UPDATE SET bytes = excluded.bytes, at = excluded.at').bind(chat.id, u.uid, n, now).run(); }
  }
  v = await vaultRow(env, chat.id); await vaultAlert(env, chat.id); return json(await view(env, chat.id, v));
}
