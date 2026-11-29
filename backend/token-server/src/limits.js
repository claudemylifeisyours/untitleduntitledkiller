// Rate limits (bh-sec3): fixed windows counted in D1 (msg_rate, the same table the messages limits use).
// hit() adds one and says whether the key is over max in this window. Keys: 'ip:<ip>:<what>', '<uid>:<what>', 'play:...'.
export const clientIp = req => (req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'noip').slice(0, 64);
export async function hit(env, key, max, ms) {
  const now = Date.now(), win = Math.floor(now / ms) * ms;
  const r = await env.DB.prepare('INSERT INTO msg_rate (k, win, n) VALUES (?, ?, 1) ON CONFLICT(k, win) DO UPDATE SET n = n + 1 RETURNING n').bind(String(key).slice(0, 300), win).first();
  return !!r && r.n > max;
}
/* A JSON request body as a plain object. Bad JSON, null, a list or a bare value all come back as {}, so handlers can read fields without a 500. */
export const readObj = req => req.json().then(v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, () => ({}));
export const slowDown = (json, s = 60) => json({ error: 'Slow down a little', retryAfter: s }, 429);

/* HTTP Range (bh-sec3): one parser for every route that seeks. null: no usable Range, send the whole file (200), as RFC 9110
   says for a header that doesn't parse or asks for several ranges; { bad: true }: nothing of the file is in it (416);
   otherwise { start, end } (inclusive). */
export function parseRange(h, size) {
  if (!h) return null; const mm = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(String(h)); if (!mm || (!mm[1] && !mm[2])) return null;
  if (!(size >= 0)) return null;
  let start, end;
  if (mm[1]) { start = +mm[1]; end = mm[2] ? +mm[2] : size - 1; if (mm[2] && end < start) return null; end = Math.min(end, size - 1); }
  else { const n = +mm[2]; if (!(n > 0)) return { bad: true }; start = Math.max(0, size - n); end = size - 1; }
  if (!Number.isSafeInteger(start) || start >= size || end < start) return { bad: true };
  return { start, end };
}
