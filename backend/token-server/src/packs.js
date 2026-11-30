// Wholesale code packs: a batch of one-time redeem codes for one release, made by its artist (for themselves or for a vendor they sell it to).
//   GET  /v1/me/packs[?release=ID]                  the packs I hold, and the ones I made and sold on (the codes themselves are never listed)
//   POST /v1/me/packs {release, qty, vendor?, note?}  make a pack (the release's creator or an admin; vendor = a Compass username who then holds it)
//   GET  /v1/me/packs/:id                           one pack
//   GET  /v1/me/packs/:id/sheet?format=pdf|csv&layout=labels|cards&paper=a4|letter&part=N   printable sheets: only the account that holds the pack
//   GET  /v1/admin/packs                            every pack: who holds it, how many are used (never the codes)                     (admin)
//   POST /v1/admin/packs/:id/void {note?}           cancel a pack: its unused codes stop working, copies already redeemed stay        (admin)
//   GET  /redeem?code=…  (src/redeem-page.js)       the page the QR opens
// The codes are kept as hashes in `codes` (what /v1/redeem reads) and as a list in storage (packs/<id>.json) so the holder can print them again.
import { ownsRelease } from './partner.js';
import { packPdf, packCsv, pdfImage, PDF_MAX } from './packsheet.js';

const MAX_QTY = 10000, ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', ID = /^[a-z0-9]{12}$/;
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const mkCode = () => { const c = [...crypto.getRandomValues(new Uint8Array(12))].map(x => ABC[x % ABC.length]).join(''); return c.slice(0, 4) + '-' + c.slice(4, 8) + '-' + c.slice(8); };
const NEED = 'Apply migration 037 first (migrations-037-packs.sql)';
const has037 = async env => { try { await env.DB.prepare('SELECT id FROM code_packs LIMIT 1').first(); await env.DB.prepare('SELECT pack FROM codes LIMIT 1').first(); return true; } catch (e) { return false; } };
const audit = async (env, user, action, target, detail) => { try { await env.DB.prepare('INSERT INTO admin_audit (at, uid, email, action, target, detail) VALUES (?, ?, ?, ?, ?, ?)').bind(Date.now(), user.uid, user.email || null, action, target || null, detail ? JSON.stringify(detail).slice(0, 2000) : null).run(); } catch (e) { } };

export async function packsRoute(req, env, p, m, { json, fail, firebaseUser, isAdmin, sha256, normCode, hit }) {
  const mine = p === '/v1/me/packs' || p.startsWith('/v1/me/packs/'), adm = p === '/v1/admin/packs' || p.startsWith('/v1/admin/packs/'); if (!mine && !adm) return null;
  const user = await firebaseUser(req, env); if (!user) return fail(401, 'Sign in first'); const admin = isAdmin(user), DB = env.DB;
  if (!(await has037(env))) return fail(500, NEED);
  const handleOf = async uid => { const r = await DB.prepare('SELECT handle, name FROM profiles WHERE uid = ?').bind(uid).first().catch(() => null); return r ? { handle: r.handle || null, name: r.name || '' } : { handle: null, name: '' }; };
  const out = async (r, me) => { const rel = await DB.prepare('SELECT title, artist FROM releases WHERE id = ?').bind(r.release).first(), used = (await DB.prepare('SELECT COUNT(*) n FROM codes WHERE pack = ? AND used_by IS NOT NULL').bind(r.id).first()).n;
    const o = { id: r.id, release: r.release, title: rel ? rel.title : r.release, artist: rel ? rel.artist : '', qty: r.qty, used, created: r.created, note: r.note || '', voided: r.voided_at ? { at: r.voided_at, note: r.void_note || '' } : null, parts: Math.ceil(r.qty / PDF_MAX) };
    if (me) { o.role = r.owner_uid === me ? 'holder' : 'seller'; if (o.role === 'seller') o.vendor = (await handleOf(r.owner_uid)).handle; } return o; };

  if (adm) {
    if (!admin) return fail(403, 'Admins only');
    if (p === '/v1/admin/packs' && m === 'GET') { const rows = (await DB.prepare('SELECT * FROM code_packs ORDER BY created DESC LIMIT 500').all()).results, list = [];
      for (const r of rows) { const o = await out(r), h = await handleOf(r.owner_uid), mk = await handleOf(r.made_by); list.push({ ...o, holder: h.handle || r.owner_uid, madeBy: mk.handle || r.made_by }); } return json({ packs: list }); }
    const vm = p.match(/^\/v1\/admin\/packs\/([a-z0-9]{12})\/void$/);
    if (vm && m === 'POST') { const r = await DB.prepare('SELECT * FROM code_packs WHERE id = ?').bind(vm[1]).first(); if (!r) return fail(404, 'No such pack'); if (r.voided_at) return fail(409, 'That pack is already void');
      const b = await req.json().catch(() => ({})), note = String(b && b.note || '').replace(/\s+/g, ' ').trim().slice(0, 200); await DB.prepare('UPDATE code_packs SET voided_at = ?, voided_by = ?, void_note = ? WHERE id = ?').bind(Date.now(), user.email || user.uid, note, r.id).run();
      await audit(env, user, 'pack-void', r.id, { release: r.release, note }); return json({ ok: true, pack: await out({ ...r, voided_at: Date.now(), void_note: note }) }); }
    return fail(404, 'Not found');
  }

  if (p === '/v1/me/packs' && m === 'GET') { const rel = new URL(req.url).searchParams.get('release');
    const rows = (await DB.prepare('SELECT * FROM code_packs WHERE (owner_uid = ?1 OR made_by = ?1)' + (rel ? ' AND release = ?2' : '') + ' ORDER BY created DESC LIMIT 200').bind(...(rel ? [user.uid, rel] : [user.uid])).all()).results; return json({ packs: await Promise.all(rows.map(r => out(r, user.uid))) }); }
  if (p === '/v1/me/packs' && m === 'POST') {
    if (!env.FILES) return fail(503, 'Storage is not enabled'); if (await hit(env, user.uid + ':packnew', 20, 3600e3)) return fail(429, 'Slow down a little');
    const b = await req.json().then(v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}).catch(() => ({})), rid = String(b.release || ''), rel = await DB.prepare('SELECT id, title, artist, down_at FROM releases WHERE id = ?').bind(rid).first();
    if (!rel || !(admin || await ownsRelease(env, user, rid))) return fail(404, 'No such release of yours'); if (rel.down_at) return fail(409, 'Compass took this release down');
    const qty = Math.round(+b.qty); if (!(qty >= 1 && qty <= MAX_QTY)) return fail(400, 'A pack holds 1 to ' + MAX_QTY.toLocaleString() + ' codes');
    let owner = user.uid; const v = String(b.vendor || '').trim().replace(/^@+/, '').toLowerCase(); if (v) { const pr = await DB.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(v).first(); if (!pr) return fail(404, '@' + v + ' has no Compass profile'); owner = pr.uid; }
    const note = String(b.note || '').replace(/\s+/g, ' ').trim().slice(0, 200), id = rand(12), now = Date.now(), codes = new Set(); while (codes.size < qty) codes.add(mkCode());
    const list = [...codes], hashes = await Promise.all(list.map(c => sha256(normCode(c)))), batch = 'pack ' + id;
    await env.FILES.put('packs/' + id + '.json', JSON.stringify({ codes: list }), { httpMetadata: { contentType: 'application/json' } });
    const st = [DB.prepare('INSERT INTO code_packs (id, release, owner_uid, made_by, qty, batch, note, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, rel.id, owner, user.uid, qty, batch, note, now)];
    for (let i = 0; i < hashes.length; i += 19) { const part = hashes.slice(i, i + 19); st.push(DB.prepare('INSERT INTO codes (hash, release, batch, created, pack) VALUES ' + part.map(() => '(?, ?, ?, ?, ?)').join(', ')).bind(...part.flatMap(h => [h, rel.id, batch, now, id]))); }
    for (let i = 0; i < st.length; i += 40) await DB.batch(st.slice(i, i + 40));
    await audit(env, user, 'pack-new', id, { release: rel.id, qty, holder: owner === user.uid ? 'self' : owner }); return json({ ok: true, pack: await out({ id, release: rel.id, owner_uid: owner, made_by: user.uid, qty, note, created: now }, user.uid) });
  }
  const pm = p.match(/^\/v1\/me\/packs\/([a-z0-9]{12})(?:\/(sheet))?$/); if (!pm) return fail(404, 'Not found');
  const r = await DB.prepare('SELECT * FROM code_packs WHERE id = ?').bind(pm[1]).first(); if (!r || (r.owner_uid !== user.uid && r.made_by !== user.uid)) return fail(404, 'No such pack'); // the admin panel sees packs; their codes only the holder does
  if (!pm[2] && m === 'GET') return json({ pack: await out(r, user.uid) });
  if (pm[2] && m === 'GET') {
    if (r.owner_uid !== user.uid) return fail(403, 'The codes are shown only to the account that holds this pack'); if (r.voided_at) return fail(409, 'This pack was cancelled');
    if (await hit(env, user.uid + ':packget', 60, 3600e3)) return fail(429, 'Slow down a little');
    const q = new URL(req.url).searchParams, fmt = q.get('format') === 'csv' ? 'csv' : 'pdf', layout = q.get('layout') === 'cards' ? 'cards' : 'labels', paper = q.get('paper') === 'letter' ? 'letter' : 'a4', part = Math.max(1, Math.round(+q.get('part') || 1));
    const o = env.FILES && await env.FILES.get('packs/' + r.id + '.json'); if (!o) return fail(404, 'The codes of this pack are not available'); const all = JSON.parse(await o.text()).codes || [];
    const rel = await DB.prepare('SELECT id, title, artist, cover FROM releases WHERE id = ?').bind(r.release).first() || { id: r.release, title: r.release, artist: '' }, base = (rel.title + ' - ' + r.qty + ' codes').replace(/[^\w .()-]+/g, '').trim().slice(0, 80) || 'codes';
    const head = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }, info = { title: rel.title, artist: rel.artist, origin: new URL(req.url).origin };
    if (fmt === 'csv') return new Response(packCsv(all, info), { headers: { ...head, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="' + base + '.csv"' } });
    const slice = all.slice((part - 1) * PDF_MAX, part * PDF_MAX); if (!slice.length) return fail(404, 'That part does not exist');
    let image = null; if (rel.cover && env.FILES) { const co = await env.FILES.get('releases/' + rel.id + '/' + rel.cover); if (co) image = await pdfImage(new Uint8Array(await co.arrayBuffer())); }
    const pdf = await packPdf(slice, info, { paper, layout, image }); return new Response(pdf, { headers: { ...head, 'content-type': 'application/pdf', 'x-parts': String(Math.ceil(all.length / PDF_MAX)), 'content-disposition': 'attachment; filename="' + base + (all.length > PDF_MAX ? ' part ' + part : '') + ' ' + layout + ' ' + paper + '.pdf"' } });
  }
  return fail(405, 'Not allowed');
}
