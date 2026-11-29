// Link previews (bh-social-x, migration 025): the server fetches the title, description and picture of the first https link
// in a post, so apps never call other sites themselves (no viewer's address reaches them) and the card looks the same everywhere.
// The fetch is SSRF-safe:
//   - https only, port 443, no user:password@, at most 2048 characters;
//   - names: no single-label names, no localhost, .local, .internal, .lan, .home, .corp, .arpa and the like;
//   - addresses: the name is resolved first (DNS over HTTPS, env.DOH_URL or Cloudflare's) and every A/AAAA answer must be a
//     public address: no private, loopback, link-local, carrier-grade NAT, multicast, documentation or reserved ranges
//     (IPv4 inside IPv6, NAT64 and 6to4 are unwrapped and checked too). An IP literal in the link is checked the same way;
//   - redirects are followed by hand (at most 3), each hop checked again; a 4 s deadline for everything; at most 512 KB of
//     HTML is read (only <head> matters) and a picture of up to 1.5 MB, checked by its bytes (WebP, PNG or JPEG only);
//   - cached in link_previews: a good preview for 7 days, a failure for 6 hours. Pictures are copied to R2
//     (pub/links/<hash>.<ext>) and served from /v1/pub/links/, never hot-linked.
// Workers' fetch can't reach private networks anyway; these checks don't rely on that.
import { pngSize, jpegSize, webpSize } from './profiles.js';

export const LP = Object.freeze({ timeout: 4000, maxHtml: 512 * 1024, maxImg: 1.5 * 1024 * 1024, hops: 3, okTtl: 7 * 864e5, failTtl: 6 * 3600e3, maxUrl: 2048 });
const UA = 'CompassLinkPreview/1.0 (+https://compass.fm)';
const BAD_SUFFIX = ['localhost', 'local', 'internal', 'intranet', 'lan', 'home', 'corp', 'private', 'localdomain', 'arpa', 'test', 'invalid', 'example', 'onion', 'alt', 'home.arpa'];

/** The first https link in a post's text (as the apps link it), or null. */
export function firstLink(text) { const m = String(text || '').match(/\bhttps:\/\/[^\s<]+[^\s<.,;:!?)'"]/); return m ? m[0].slice(0, LP.maxUrl) : null; }

/* ---------- addresses ---------- */
const v4 = s => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s); if (!m) return null; const b = m.slice(1).map(Number); return b.every(x => x <= 255) ? b : null; };
/** Is this IPv4 address (four numbers) anything but a public unicast address? */
export function v4Blocked(b) {
  const [a, c] = b, in_ = (net, bits) => { const n = (b[0] << 24 >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3], m = net.split('.').map(Number), nn = (m[0] << 24 >>> 0) + (m[1] << 16) + (m[2] << 8) + m[3]; return bits === 0 || (n >>> (32 - bits)) === (nn >>> (32 - bits)); };
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && c === 254) || (a === 172 && c >= 16 && c <= 31) || (a === 192 && c === 168) || in_('100.64.0.0', 10) || in_('192.0.0.0', 24) || in_('192.0.2.0', 24)
    || in_('192.88.99.0', 24) || in_('198.18.0.0', 15) || in_('198.51.100.0', 24) || in_('203.0.113.0', 24);
}
/** Eight 16-bit groups of an IPv6 address, or null. */
export function v6(s) {
  s = String(s).replace(/^\[|\]$/g, '').toLowerCase(); if (!/^[0-9a-f:.]+$/.test(s) || !s.includes(':')) return null;
  const lastC = s.lastIndexOf(':'), end = s.slice(lastC + 1);
  if (end.includes('.')) { const b = v4(end); if (!b) return null; s = s.slice(0, lastC + 1) + ((b[0] << 8) | b[1]).toString(16) + ':' + ((b[2] << 8) | b[3]).toString(16); } // ::ffff:1.2.3.4
  const halves = s.split('::'); if (halves.length > 2) return null;
  const part = h => h === '' ? [] : h.split(':').map(x => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN));
  const L = part(halves[0]), R = halves.length === 2 ? part(halves[1]) : [];
  if ([...L, ...R].some(Number.isNaN)) return null;
  const fill = halves.length === 2 ? 8 - L.length - R.length : 0;
  if (fill < (halves.length === 2 ? 1 : 0) || (halves.length === 1 && L.length !== 8)) return null;
  return [...L, ...Array(fill).fill(0), ...R];
}
/** Is this IPv6 address anything but public unicast (2000::/3, less documentation, Teredo and 6to4 with a private inside)? */
export function v6Blocked(g) {
  if (!g || g.length !== 8) return true;
  const v4of = (hi, lo) => [hi >> 8, hi & 255, lo >> 8, lo & 255];
  if (g.slice(0, 5).every(x => x === 0) && (g[5] === 0xffff || g[5] === 0)) return g[5] === 0 && g[6] === 0 && g[7] <= 1 ? true : v4Blocked(v4of(g[6], g[7])); // ::, ::1, ::ffff:a.b.c.d, ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every(x => x === 0)) return v4Blocked(v4of(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return v4Blocked(v4of(g[1], g[2])); // 6to4
  if (g[0] === 0x2001 && (g[1] === 0 || g[1] === 0xdb8)) return true; // Teredo, documentation
  return !(g[0] >= 0x2000 && g[0] <= 0x3fff); // only global unicast
}
/** Is this address (v4 dotted, or v6) blocked? Anything that isn't an address is blocked. */
export function ipBlocked(s) { const b = v4(String(s)); if (b) return v4Blocked(b); const g = v6(s); return g ? v6Blocked(g) : true; }
/** Is this host name one we never fetch (internal names)? IP literals go to ipBlocked. */
export function nameBlocked(h) {
  h = String(h || '').toLowerCase().replace(/\.$/, ''); if (!h || !h.includes('.') || h.length > 253) return true;
  if (!/^[a-z0-9.-]+$/.test(h) || h.split('.').some(l => !l || l.length > 63 || l.startsWith('-') || l.endsWith('-'))) return true;
  return BAD_SUFFIX.some(s => h === s || h.endsWith('.' + s));
}
/** A link we may fetch: { url (URL) } or { error }. */
export function checkUrl(s) {
  if (typeof s !== 'string' || s.length > LP.maxUrl) return { error: 'too long' };
  let u; try { u = new URL(s); } catch (e) { return { error: 'not a link' }; }
  if (u.protocol !== 'https:') return { error: 'https only' };
  if (u.username || u.password) return { error: 'no credentials' };
  if (u.port && u.port !== '443') return { error: 'port 443 only' };
  const h = u.hostname;
  if (h.startsWith('[') || v4(h) || /^[0-9.]+$/.test(h)) return ipBlocked(h) ? { error: 'private address' } : { url: u, ip: true };
  if (nameBlocked(h)) return { error: 'internal name' };
  return { url: u };
}
/* DNS over HTTPS: every A and AAAA answer for the name */
async function resolve(env, host, signal) {
  const doh = env.DOH_URL || 'https://cloudflare-dns.com/dns-query', out = [];
  for (const type of ['A', 'AAAA']) {
    const r = await fetch(doh + '?name=' + encodeURIComponent(host) + '&type=' + type, { headers: { accept: 'application/dns-json' }, signal });
    if (!r.ok) throw new Error('dns ' + r.status);
    const j = await r.json(); for (const a of (j && j.Answer) || []) if (a && (a.type === 1 || a.type === 28) && typeof a.data === 'string') out.push(a.data);
  }
  return out;
}
/** Checks a link, its address and every redirect, then reads at most max bytes. { url, type, bytes, cut } or { error }. */
export async function safeFetch(env, link, { accept = 'text/html', max = LP.maxHtml, truncate = true, deadline } = {}) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), Math.max(1, (deadline || Date.now() + LP.timeout) - Date.now()));
  try {
    let cur = link;
    for (let hop = 0; hop <= LP.hops; hop++) {
      const c = checkUrl(cur); if (c.error) return { error: c.error };
      if (!c.ip) { let ips; try { ips = await resolve(env, c.url.hostname, ac.signal); } catch (e) { return { error: 'dns' }; } if (!ips.length) return { error: 'no address' }; if (ips.some(ipBlocked)) return { error: 'private address' }; }
      const r = await fetch(c.url.href, { redirect: 'manual', signal: ac.signal, headers: { 'user-agent': UA, accept } });
      if (r.status >= 300 && r.status < 400) { const loc = r.headers.get('location'); if (r.body) r.body.cancel().catch(() => {}); if (!loc) return { error: 'redirect' }; try { cur = new URL(loc, c.url).href; } catch (e) { return { error: 'redirect' }; } continue; }
      if (!r.ok) { if (r.body) r.body.cancel().catch(() => {}); return { error: 'http ' + r.status }; }
      const type = (r.headers.get('content-type') || '').toLowerCase(), cl = +r.headers.get('content-length');
      if (!truncate && cl > max) { if (r.body) r.body.cancel().catch(() => {}); return { error: 'too big' }; }
      const rd = r.body.getReader(), parts = []; let n = 0, cut = false;
      for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.byteLength; parts.push(value);
        if (n > max) { rd.cancel().catch(() => {}); if (!truncate) return { error: 'too big' }; cut = true; break; } }
      const bytes = new Uint8Array(Math.min(n, max)); let o = 0; for (const p of parts) { const take = Math.min(p.byteLength, bytes.length - o); bytes.set(p.subarray(0, take), o); o += take; if (o >= bytes.length) break; }
      return { url: c.url.href, type, bytes, cut };
    }
    return { error: 'too many redirects' };
  } catch (e) { return { error: ac.signal.aborted ? 'timeout' : 'fetch' }; }
  finally { clearTimeout(t); }
}

/* ---------- what the page says about itself ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
export const decodeEntities = s => String(s).replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8}|#39);/gi, (m, e) => { const k = e.toLowerCase(); if (ENT[k]) return ENT[k];
  const n = k[0] === '#' ? (k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)) : NaN; return n > 31 && n < 0x110000 && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : m; });
const tidy = (s, max) => { const t = decodeEntities(String(s || '')).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim(); return [...t].length > max ? [...t].slice(0, max - 1).join('') + '…' : t; };
/** title, description, site name and picture link from a page's <head> (Open Graph, Twitter cards, then <title>). */
export function parseMeta(html, base) {
  const head = String(html).split(/<\/head>/i)[0], meta = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) { const tag = m[0], at = k => { const r = new RegExp('\\b' + k + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag); return r ? (r[2] ?? r[3] ?? r[4] ?? '') : null; };
    const key = (at('property') || at('name') || '').toLowerCase(), v = at('content'); if (key && v != null && !(key in meta)) meta[key] = v; }
  const tt = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head);
  let image = meta['og:image:secure_url'] || meta['og:image'] || meta['twitter:image'] || meta['twitter:image:src'] || '';
  try { image = image ? new URL(decodeEntities(image).trim(), base).href : ''; } catch (e) { image = ''; } if (!/^https:\/\//.test(image)) image = '';
  let host = ''; try { host = new URL(base).hostname.replace(/^www\./, ''); } catch (e) { }
  return { title: tidy(meta['og:title'] || meta['twitter:title'] || (tt ? tt[1] : ''), 200), descr: tidy(meta['og:description'] || meta['twitter:description'] || meta.description || '', 300), site: tidy(meta['og:site_name'] || host, 80), image };
}
const hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');

/** The cached preview of a link, fetching it when there is none (or it is old). Never throws. The row as stored, or null. */
export async function linkPreview(env, url, now = Date.now()) {
  if (!env.DB || !url) return null;
  try {
    const have = await env.DB.prepare('SELECT * FROM link_previews WHERE url = ?').bind(url).first();
    if (have && now - have.fetched < (have.ok ? LP.okTtl : LP.failTtl)) return have;
    const deadline = now + LP.timeout, page = await safeFetch(env, url, { deadline });
    let row = { url, ok: 0, title: null, descr: null, site: null, image: null, fetched: now };
    if (!page.error && /^(text\/html|application\/xhtml\+xml)/.test(page.type)) {
      const m = parseMeta(new TextDecoder().decode(page.bytes), page.url);
      if (m.title || m.descr) { row = { ...row, ok: 1, title: m.title || null, descr: m.descr || null, site: m.site || null };
        if (m.image && env.FILES) { const im = await safeFetch(env, m.image, { accept: 'image/webp,image/png,image/jpeg', max: LP.maxImg, truncate: false, deadline });
          const sz = !im.error && ((w => w && !w.animated && { ...w, ext: 'webp' })(webpSize(im.bytes)) || pngSize(im.bytes) || jpegSize(im.bytes));
          if (sz && sz.w > 0 && sz.h > 0) { const key = `pub/links/${await hex(m.image)}.${sz.ext}`;
            await env.FILES.put(key, im.bytes, { httpMetadata: { contentType: { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' }[sz.ext], cacheControl: 'public, max-age=31536000, immutable' } }); row.image = key; } } } }
    await env.DB.prepare('INSERT INTO link_previews (url, ok, title, descr, site, image, fetched) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(url) DO UPDATE SET ok = excluded.ok, title = excluded.title, descr = excluded.descr, site = excluded.site, image = excluded.image, fetched = excluded.fetched')
      .bind(row.url, row.ok, row.title, row.descr, row.site, row.image, row.fetched).run();
    return row;
  } catch (e) { return null; }
}
/** What apps get: { url, title, description, site, image } or null. */
export function previewOut(row) {
  if (!row || !row.ok) return null; let host = ''; try { host = new URL(row.url).hostname.replace(/^www\./, ''); } catch (e) { }
  return { url: row.url, title: row.title || '', description: row.descr || '', site: row.site || host, host, image: row.image ? '/v1/' + row.image : null };
}
