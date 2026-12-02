// Feature switches the apps read at start (owner, 2026-12-01: The Stream is cut from the launch, behind one flag).
//   GET  /v1/features                 public, no sign-in: { stream: bool, links: bool }. Absent row: stream off, links on.
//   GET  /v1/admin/features           admins: the same, plus when and by whom it last changed
//   POST /v1/admin/features {stream}  admins: switch The Stream on or off for every app (the code stays in the apps; they read this at start)
// Stored in the settings table (key 'features'); no migration. The Stream's own routes keep working while it is off, so switching it on again
// needs no data work: the apps simply show it again.
const KEY = 'features';
const jp = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };
export async function featureFlags(env) {
  const r = env.DB ? await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(KEY).first().catch(() => null) : null, v = jp(r && r.value, {});
  return { stream: v.stream === true, links: v.links !== false, at: +v.at || null, by: v.by || null }; /* links: the desktop app's YouTube / SoundCloud downloads (on unless switched off) */
}
export async function featuresPublic(env, p, m, { json, fail }) {
  if (p !== '/v1/features') return null; if (m !== 'GET') return fail(405, 'GET only');
  const f = await featureFlags(env); return json({ stream: f.stream, links: f.links });
}
export async function featuresAdmin(env, p, m, body, user, { json, fail }, audit) {
  if (p !== '/v1/admin/features') return null;
  if (m === 'POST') {
    if (typeof body.stream !== 'boolean' && typeof body.links !== 'boolean') return fail(400, 'Say stream or links: true or false');
    const cur = await featureFlags(env), v = { stream: typeof body.stream === 'boolean' ? body.stream : cur.stream, links: typeof body.links === 'boolean' ? body.links : cur.links, at: Date.now(), by: user && user.email || null };
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(KEY, JSON.stringify(v)).run();
    if (audit) await audit(env, user, 'features', typeof body.stream === 'boolean' ? 'stream' : 'links', (typeof body.stream === 'boolean' ? body.stream : body.links) ? 'on' : 'off');
  } else if (m !== 'GET') return fail(405, 'GET or POST');
  return json(await featureFlags(env));
}
