// Small badge helpers that profiles, posts and artist pages share (migration 038). Self-contained on purpose: no imports from the other
// source files, so none of them can end up in an import cycle. Every function answers empty (never throws) before migration 038 is applied.
//   CMP Veterans: the first 100 artists by verification date (profiles.verified_at). The place is kept in the veterans table (n), so
//   a later change to who is verified never moves anyone's place. An admin can take a place away or give one (src/stream2.js, admin).
//   Official community: the community an artist marked official, which their profile links to.
export const VETERANS_MAX = 100;

/** Give a place to every verified artist profile that has none yet, oldest verification first, while fewer than 100 places were ever given. */
export async function syncVeterans(env) {
  try {
    const have = (await env.DB.prepare('SELECT COUNT(*) n FROM veterans').first()).n; if (have >= VETERANS_MAX) return 0;
    const rows = (await env.DB.prepare("SELECT uid, COALESCE(verified_at, updated, joined) at FROM profiles WHERE verified = 1 AND artist_on = 1 AND handle IS NOT NULL AND uid NOT IN (SELECT uid FROM veterans) ORDER BY COALESCE(verified_at, updated, joined), uid LIMIT ?").bind(VETERANS_MAX - have).all()).results;
    for (const r of rows) await env.DB.prepare('INSERT OR IGNORE INTO veterans (uid, n, at) VALUES (?1, (SELECT COALESCE(MAX(n), 0) + 1 FROM veterans), ?2)').bind(r.uid, r.at || Date.now()).run();
    return rows.length;
  } catch (e) { return 0; }
}
let lastSync = 0; // an artist can switch the artist profile on after being verified: the places are caught up at most once a minute
/** { uid: place } for these accounts that are CMP Veterans now. */
export async function veteranBadges(env, uids) {
  const want = [...new Set((uids || []).filter(Boolean))]; if (!want.length) return {};
  if (Date.now() - lastSync > 60e3) { lastSync = Date.now(); await syncVeterans(env); }
  try { const rows = (await env.DB.prepare('SELECT uid, n FROM veterans WHERE removed = 0 AND uid IN (SELECT value FROM json_each(?))').bind(JSON.stringify(want)).all()).results; return Object.fromEntries(rows.map(r => [r.uid, r.n])); } catch (e) { return {}; }
}
/** The official community of these artist accounts: { uid: { slug, name, members } }. */
export async function officialCommunities(env, uids) {
  const want = [...new Set((uids || []).filter(Boolean))]; if (!want.length) return {};
  try { const rows = (await env.DB.prepare("SELECT owner, slug, name, members FROM communities WHERE official = 1 AND removed = 0 AND kind = 'community' AND owner IN (SELECT value FROM json_each(?))").bind(JSON.stringify(want)).all()).results;
    return Object.fromEntries(rows.map(r => [r.owner, { slug: r.slug, name: r.name, members: r.members }])); } catch (e) { return {}; }
}
