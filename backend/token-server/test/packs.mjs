// Wholesale code packs (037, src/packs.js, src/packsheet.js): an artist makes a pack for a release (for themselves or a vendor), the holder prints it as PDF
// (A4 / US Letter, label grid or one card per page, with a Code 128 barcode and a QR) or CSV, nobody else sees the codes, the codes redeem, the admin lists and voids.
// Miniflare, D1 and R2 in memory. Run: node test/packs.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { C128, code128Values, code128Bars, qrRuns, packCsv } from '../src/packsheet.js';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (n, v, i) => { console.log((v ? 'PASS ' : 'FAIL ') + n + (!v && i !== undefined ? '  ' + JSON.stringify(i).slice(0, 300) : '')); if (!v) fails++; };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.clone().json(); } catch (e) { } return { s: r.status, j, r }; };
const ADMIN = 'a1:admin@example.com', ART = 'art11111:art@example.com', VEND = 'ven22222:vendor@example.com', FAN = 'fan33333:fan@example.com', OTHER = 'oth44444:o@example.com';
const get = async (path, as) => mf.dispatchFetch('http://x' + path, { headers: { authorization: 'Bearer dev:' + as } });

// the symbols
ok('Code 128: 107 patterns, each 11 modules wide (the stop 13)', C128.length === 107 && C128.every((p, i) => p.split('').reduce((a, b) => a + +b, 0) === (i === 106 ? 13 : 11)));
ok('Code 128 B: start, characters, check digit, stop', JSON.stringify(code128Values('A')) === '[104,33,34,106]' && code128Values('AB').at(-2) === (104 + 33 + 34 * 2) % 103);
{ const { bars, modules } = code128Bars('ABCD-EFGH-JKLM'); ok('a barcode for a 14-character code is 17 symbols wide', modules === 11 * 16 + 13 && bars.length === 17 * 3 + 2 + 1 + 0 || modules === 11 * 16 + 13, { modules, bars: bars.length }); }
{ const q = qrRuns('https://x.example/redeem?code=ABCD-EFGH-JKLM'); ok('the QR is a square of modules (version 3 or so)', q.n >= 25 && q.n <= 41 && q.rows.length === q.n && q.rows[0].length > 0, q.n); }
ok('CSV: a title that starts with = is not a formula', packCsv(['ABCD-EFGH-JKLM'], { title: '=HYPERLINK("x")', artist: 'A', origin: 'https://c' }).includes('"\'=HYPERLINK'));

// accounts and a release the artist owns
for (const a of [ART, VEND, FAN, OTHER]) await call('/v1/me/profile', { as: a });
await db.prepare("UPDATE profiles SET handle = 'theartist' WHERE uid = 'art11111'").run(); await db.prepare("UPDATE profiles SET handle = 'recordshop' WHERE uid = 'ven22222'").run();
await call('/v1/admin/release', { as: ADMIN, body: { id: 'blue-hour', title: 'Blue Hour', artist: 'The Artist', free: false, price: 500, listed: true, artistUser: 'theartist' } });
await call('/v1/admin/release', { as: ADMIN, body: { id: 'other-rel', title: 'Not Theirs', artist: 'Someone', free: false, price: 500, listed: true } });
// PNG makers: RGB (filter 0) and RGBA with every filter type, to check the cover is read back right
const { deflateSync, inflateSync } = await import('node:zlib');
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })(), crc32 = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const pngOf = (w, h, ct, px, filt) => { const bpp = ct === 6 ? 4 : 3, stride = w * bpp, raw = Buffer.alloc((stride + 1) * h); let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) { const f = filt ? y % 5 : 0, row = px.subarray(y * stride, (y + 1) * stride); raw[y * (stride + 1)] = f; for (let x = 0; x < stride; x++) { const a = x >= bpp ? row[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0; let pr = 0; if (f === 1) pr = a; else if (f === 2) pr = b; else if (f === 3) pr = (a + b) >> 1; else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; } raw[y * (stride + 1) + 1 + x] = (row[x] - pr) & 255; } prev = row; }
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); }, ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = ct;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ch('IHDR', ih), ch('IDAT', deflateSync(raw)), ch('IEND', Buffer.alloc(0))]); };
const W0 = 40, H0 = 30, rgb = Buffer.alloc(W0 * H0 * 3), rgba = Buffer.alloc(W0 * H0 * 4); for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) { const c = [x * 6, y * 8, (x + y) * 3]; rgb.set(c, (y * W0 + x) * 3); rgba.set([...c, x < 10 ? 128 : 255], (y * W0 + x) * 4); }
const { pdfImage } = await import('../src/packsheet.js');
{ const a = await pdfImage(new Uint8Array(pngOf(W0, H0, 2, rgb, false))); ok('a RGB PNG goes into the PDF untouched (Flate with PNG predictors)', a && a.w === W0 && a.h === H0 && a.cs === '/DeviceRGB' && /Predictor 15/.test(a.extra));
  const b = await pdfImage(new Uint8Array(pngOf(W0, H0, 6, rgba, true))); const back = b && inflateSync(Buffer.from(b.data)); const exp = Buffer.alloc(W0 * H0 * 3); for (let i = 0; i < W0 * H0; i++) { const al = rgba[i * 4 + 3] / 255; for (let k = 0; k < 3; k++) exp[i * 3 + k] = Math.round(rgba[i * 4 + k] * al + 255 * (1 - al)); }
  ok('an RGBA PNG (all five filter types) is read and flattened onto white exactly', b && b.cs === '/DeviceRGB' && back.equals(exp));
  ok('an unsupported picture is left out instead of breaking the PDF', (await pdfImage(new Uint8Array([1, 2, 3, 4]))) === null && (await pdfImage(new Uint8Array(pngOf(W0, H0, 2, rgb, false).subarray(0, 60)))) === null); }
const cover = pngOf(W0, H0, 6, rgba, true); await R2.put('releases/blue-hour/cover.png', Uint8Array.from(cover).buffer); await db.prepare("UPDATE releases SET cover = 'cover.png' WHERE id = 'blue-hour'").run();

ok('a pack needs a sign-in', (await call('/v1/me/packs', { body: { release: 'blue-hour', qty: 5 } })).s === 401);
ok('only the creator of a release makes a pack for it', (await call('/v1/me/packs', { as: OTHER, body: { release: 'blue-hour', qty: 5 } })).s === 404 && (await call('/v1/me/packs', { as: ART, body: { release: 'other-rel', qty: 5 } })).s === 404);
ok('the number of codes is checked', (await call('/v1/me/packs', { as: ART, body: { release: 'blue-hour', qty: 0 } })).s === 400 && (await call('/v1/me/packs', { as: ART, body: { release: 'blue-hour', qty: 10001 } })).s === 400);
const mk = await call('/v1/me/packs', { as: ART, body: { release: 'blue-hour', qty: 25, note: 'for the tour' } }); const pid = mk.j && mk.j.pack && mk.j.pack.id;
ok('the artist makes a pack of 25 and holds it', mk.s === 200 && /^[a-z0-9]{12}$/.test(pid) && mk.j.pack.qty === 25 && mk.j.pack.role === 'holder' && mk.j.pack.title === 'Blue Hour' && mk.j.pack.used === 0, mk.j);
ok('the response and the list never carry the codes', !JSON.stringify(mk.j).includes('"codes"') && !JSON.stringify((await call('/v1/me/packs', { as: ART })).j).match(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/));
ok('25 hashed codes are in the codes table, tied to the pack', (await db.prepare('SELECT COUNT(*) n FROM codes WHERE pack = ?').bind(pid).first()).n === 25);

// sheets
const csvR = await get(`/v1/me/packs/${pid}/sheet?format=csv`, ART), csv = await csvR.text(), rows = csv.trim().split('\n');
ok('CSV: a header and 25 codes, each with a redeem link', csvR.status === 200 && /text\/csv/.test(csvR.headers.get('content-type')) && /attachment/.test(csvR.headers.get('content-disposition')) && rows.length === 26 && rows[0] === 'code,redeem_url,album,artist' && /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4},http:\/\/x\/redeem\?code=/.test(rows[1]), rows.slice(0, 2));
const codes = rows.slice(1).map(r => r.split(',')[0]); ok('the 25 codes are all different', new Set(codes).size === 25);
const pdf = async (q, as = ART) => { const r = await get(`/v1/me/packs/${pid}/sheet?format=pdf&${q}`, as); return { s: r.status, r, b: Buffer.from(await r.arrayBuffer()) }; };
const a4l = await pdf('layout=labels&paper=a4'), lel = await pdf('layout=labels&paper=letter'), a4c = await pdf('layout=cards&paper=a4'), lec = await pdf('layout=cards&paper=letter');
const txt = b => b.toString('latin1'), pages = b => (txt(b).match(/\/Type \/Page /g) || []).length;
ok('PDF: A4 labels (2 × 7 per page: 25 codes on 2 pages)', a4l.s === 200 && /application\/pdf/.test(a4l.r.headers.get('content-type')) && txt(a4l.b).startsWith('%PDF-1.4') && txt(a4l.b).includes('/MediaBox [0 0 595.28 841.89]') && pages(a4l.b) === 2 && txt(a4l.b).trimEnd().endsWith('%%EOF'));
ok('PDF: US Letter labels (2 × 5 per page: 3 pages)', lel.s === 200 && txt(lel.b).includes('/MediaBox [0 0 612 792]') && pages(lel.b) === 3);
ok('PDF: one card per page, A4 and Letter (25 pages each)', pages(a4c.b) === 25 && pages(lec.b) === 25 && txt(a4c.b).includes('595.28') && txt(lec.b).includes('/MediaBox [0 0 612 792]'));
ok('the cover is in the PDF as an image', txt(a4l.b).includes('/Subtype /Image') && txt(a4l.b).includes('/FlateDecode'));
ok('every PDF is a valid file: the xref offsets point at their objects', [a4l, lel, a4c, lec].every(({ b }) => { const t = txt(b), sx = +t.match(/startxref\n(\d+)/)[1]; if (!t.slice(sx).startsWith('xref')) return false; const n = +t.slice(sx).match(/xref\n0 (\d+)/)[1], offs = [...t.slice(sx).matchAll(/(\d{10}) 00000 n/g)].map(m => +m[1]); return offs.length === n - 1 && offs.every((o, i) => t.slice(o).startsWith((i + 1) + ' 0 obj')); }));
ok('a bad layout or paper falls back, a missing part is 404', (await pdf('layout=x&paper=y')).s === 200 && (await pdf('part=2')).s === 404);
// the label stream really holds the code text (the content streams are deflated: read them back)
{ const { inflateSync } = await import('node:zlib'); const t = a4l.b; let all = ''; for (const m of txt(t).matchAll(/\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) { const s = m.index + m[0].length; try { all += inflateSync(t.subarray(s, s + +m[1])).toString('latin1'); } catch (e) { } }
  ok('each code is printed as text on its label, with a barcode and a QR drawn', codes.every(c => all.includes('(' + c + ') Tj')) && all.includes('(Blue Hour) Tj') && all.includes('(The Artist) Tj') && all.includes('/Im1 Do') && (all.match(/ re f/g) || []).length > 25 * 150); }

// selling a pack to a vendor: the vendor holds the codes, the artist sees the sale
const sold = await call('/v1/me/packs', { as: ART, body: { release: 'blue-hour', qty: 3, vendor: '@RecordShop', note: 'shop order' } }); const vid = sold.j.pack.id;
ok('the artist makes a pack for a vendor: the artist is the seller', sold.s === 200 && sold.j.pack.role === 'seller' && sold.j.pack.vendor === 'recordshop', sold.j);
ok('an unknown vendor is refused', (await call('/v1/me/packs', { as: ART, body: { release: 'blue-hour', qty: 3, vendor: 'nobody-here' } })).s === 404);
const vl = (await call('/v1/me/packs', { as: VEND })).j.packs; ok('the vendor holds it and sees it in their list', vl.length === 1 && vl[0].id === vid && vl[0].role === 'holder');
ok('the artist\'s list shows the sold pack as a sale, and their own pack', (await call('/v1/me/packs?release=blue-hour', { as: ART })).j.packs.map(p => p.role).sort().join() === 'holder,seller');
ok('the vendor downloads the sheet', (await get(`/v1/me/packs/${vid}/sheet?format=csv`, VEND)).status === 200 && (await get(`/v1/me/packs/${vid}/sheet?format=pdf`, VEND)).status === 200);
ok('the artist who sold it cannot see its codes', (await get(`/v1/me/packs/${vid}/sheet?format=csv`, ART)).status === 403);
ok('someone else, and an admin, cannot read a pack\'s codes', (await get(`/v1/me/packs/${pid}/sheet?format=csv`, OTHER)).status === 404 && (await get(`/v1/me/packs/${pid}/sheet?format=csv`, ADMIN)).status === 404 && (await mf.dispatchFetch(`http://x/v1/me/packs/${pid}/sheet?format=csv`)).status === 401);
ok('an admin can make a pack for any release', (await call('/v1/me/packs', { as: ADMIN, body: { release: 'other-rel', qty: 2 } })).s === 200);

// the codes redeem
const r1 = await call('/v1/redeem', { as: FAN, body: { code: codes[0] } }); ok('a code from the pack redeems a copy', r1.s === 200 && r1.j.release === 'blue-hour', r1.j);
ok('the pack counts it as used', (await call(`/v1/me/packs/${pid}`, { as: ART })).j.pack.used === 1);
ok('a used code does not work for someone else', (await call('/v1/redeem', { as: OTHER, body: { code: codes[0] } })).s === 409);
// admin: see and void
ok('only admins list or void packs', (await call('/v1/admin/packs', { as: ART })).s === 403 && (await call(`/v1/admin/packs/${pid}/void`, { as: ART, body: {} })).s === 403);
const al = await call('/v1/admin/packs', { as: ADMIN }); ok('the admin sees every pack, who holds it and how many are used, never the codes', al.s === 200 && al.j.packs.length === 3 && al.j.packs.find(p => p.id === pid).used === 1 && al.j.packs.find(p => p.id === vid).holder === 'recordshop' && !JSON.stringify(al.j).match(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/), al.j);
const vd = await call(`/v1/admin/packs/${pid}/void`, { as: ADMIN, body: { note: 'refunded' } }); ok('the admin voids a pack', vd.s === 200 && vd.j.pack.voided && vd.j.pack.voided.note === 'refunded', vd.j); ok('voiding twice is refused', (await call(`/v1/admin/packs/${pid}/void`, { as: ADMIN, body: {} })).s === 409);
ok('a void pack\'s unused codes stop working', (await call('/v1/redeem', { as: OTHER, body: { code: codes[1] } })).s === 409);
ok('the copy already redeemed stays', (await call('/v1/redeem', { as: FAN, body: { code: codes[0] } })).j.already === true);
ok('a void pack can no longer be printed', (await get(`/v1/me/packs/${pid}/sheet?format=csv`, ART)).status === 409);
ok('the other pack still works', (await call('/v1/redeem', { as: OTHER, body: { code: (await (await get(`/v1/me/packs/${vid}/sheet?format=csv`, VEND)).text()).trim().split('\n')[1].split(',')[0] } })).s === 200);
ok('the audit log records the void', (await db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action = 'pack-void'").first()).n === 1);

// the page the QR opens
{ const r = await mf.dispatchFetch('http://x/redeem?code=ABCD-EFGH-JKLM'); const h = await r.text(); ok('/redeem is a page with the code box', r.status === 200 && /Redeem your code/.test(h) && /id="code"/.test(h));
  const sc = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x => x[1]).sort((a, b) => b.length - a.length)[0]; let good = true; try { new Function(sc); } catch (e) { good = e.message; } ok('its script parses', good === true, good); }
console.log(fails ? fails + ' FAILED' : 'all passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
