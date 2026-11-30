// Printable sheets for a code pack (src/packs.js): every code as text, a Code 128 barcode and a QR that opens the redeem page, with the album cover, title,
// artist and a line on how to redeem. PDF (A4 or US Letter; an Avery-style label grid, or one card per page) and CSV. No dependencies: the PDF is written here.
import qrcode from './vendor-qrcode.js';

/* ---------- Code 128, subset B (any printable ASCII) ---------- */
export const C128 = ['212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112'];
/* the values of the symbol: start B, the characters, the check digit, stop */
export function code128Values(text) { const v = [104]; for (const ch of String(text)) { const c = ch.charCodeAt(0); if (c < 32 || c > 126) throw new Error('Code 128 B holds printable ASCII only'); v.push(c - 32); } let sum = 104; for (let i = 1; i < v.length; i++) sum += v[i] * i; v.push(sum % 103, 106); return v; }
/* the bars as [start, width] runs in modules (a quiet zone of 10 modules is left by the caller) */
export function code128Bars(text) { const bars = []; let x = 0; for (const val of code128Values(text)) { const w = C128[val]; for (let i = 0; i < w.length; i++) { const n = +w[i]; if (i % 2 === 0) bars.push([x, n]); x += n; } } return { bars, modules: x }; }

/* ---------- QR: rows of runs ---------- */
export function qrRuns(text) { const g = qrcode(0, 'M'); g.addData(text); g.make(); const n = g.getModuleCount(), rows = []; for (let r = 0; r < n; r++) { const runs = []; let c = 0; while (c < n) { if (g.isDark(r, c)) { let e = c; while (e < n && g.isDark(r, e)) e++; runs.push([c, e - c]); c = e; } else c++; } rows.push(runs); } return { n, rows }; }

/* ---------- the PDF writer ---------- */
const enc = new TextEncoder(), f2 = n => (Math.round(n * 100) / 100).toString();
const latin = s => String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\x7e]/g, '?');
const pdfStr = s => '(' + latin(s).replace(/[\\()]/g, m => '\\' + m) + ')';
const bytes = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
async function deflate(u8) { const cs = new CompressionStream('deflate'), w = cs.writable.getWriter(); w.write(u8); w.close(); return new Uint8Array(await new Response(cs.readable).arrayBuffer()); }
async function inflate(u8) { const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter(); w.write(u8); w.close(); return new Uint8Array(await new Response(ds.readable).arrayBuffer()); }
const be = (u, i) => ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0;

/* a cover for the PDF: JPEG goes in as it is; a PNG too (8-bit, grey or RGB), or with its transparency flattened onto white. Anything else leaves the cover out. */
export async function pdfImage(u8) {
  try {
    if (u8[0] === 0xff && u8[1] === 0xd8) { let i = 2; while (i < u8.length - 9) { if (u8[i] !== 0xff) { i++; continue; } const m = u8[i + 1]; if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { const h = (u8[i + 5] << 8) | u8[i + 6], w = (u8[i + 7] << 8) | u8[i + 8], nc = u8[i + 9]; if (nc !== 1 && nc !== 3) return null; return { w, h, cs: nc === 1 ? '/DeviceGray' : '/DeviceRGB', filter: '/DCTDecode', data: u8, extra: '' }; } i += 2 + ((u8[i + 2] << 8) | u8[i + 3]); } return null; }
    if (u8[0] === 0x89 && u8[1] === 0x50) { let p = 8, w = 0, h = 0, depth = 0, ct = 0, il = 0; const idat = [];
      while (p < u8.length) { const len = be(u8, p), t = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]); if (p + 12 + len > u8.length) return null; /* a cut-off file */ if (t === 'IHDR') { w = be(u8, p + 8); h = be(u8, p + 12); depth = u8[p + 16]; ct = u8[p + 17]; il = u8[p + 20]; } else if (t === 'IDAT') idat.push(u8.subarray(p + 8, p + 8 + len)); else if (t === 'IEND') break; p += 12 + len; }
      if (depth !== 8 || il !== 0 || !idat.length || ![0, 2, 6].includes(ct) || w * h > 9e6) return null; const all = new Uint8Array(idat.reduce((a, b) => a + b.length, 0)); let o = 0; for (const b of idat) { all.set(b, o); o += b.length; }
      if (ct !== 6) return { w, h, cs: ct === 0 ? '/DeviceGray' : '/DeviceRGB', filter: '/FlateDecode', data: all, extra: '/DecodeParms << /Predictor 15 /Colors ' + (ct === 0 ? 1 : 3) + ' /BitsPerComponent 8 /Columns ' + w + ' >>' };
      const raw = await inflate(all), bpp = 4, stride = w * bpp, out = new Uint8Array(w * h * 3); let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
      for (let y = 0; y < h; y++) { const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        for (let x = 0; x < stride; x++) { const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0; let v = src[x]; if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; } cur[x] = v & 255; }
        for (let x = 0; x < w; x++) { const al = cur[x * 4 + 3] / 255; for (let k = 0; k < 3; k++) out[(y * w + x) * 3 + k] = Math.round(cur[x * 4 + k] * al + 255 * (1 - al)); } [prev, cur] = [cur, prev]; }
      return { w, h, cs: '/DeviceRGB', filter: '/FlateDecode', data: await deflate(out), extra: '' }; }
  } catch (e) { return null; }
  return null;
}

const concat = parts => { let n = 0; for (const p of parts) n += p.length; const u = new Uint8Array(n); let o = 0; for (const p of parts) { u.set(p, o); o += p.length; } return u; };

/* A document of pages: each page is a string of drawing operators. Fonts: F1 Helvetica, F2 Helvetica-Bold, F3 Courier-Bold. One image (Im1) may be used. */
export async function makePdf(pw, ph, pages, image, title) {
  const objs = [], put = body => { objs.push(body); return objs.length; }, parts = [];
  const fonts = ['Helvetica', 'Helvetica-Bold', 'Courier-Bold'].map(n => put('<< /Type /Font /Subtype /Type1 /BaseFont /' + n + ' /Encoding /WinAnsiEncoding >>'));
  let imgId = 0; if (image) imgId = put({ dict: '<< /Type /XObject /Subtype /Image /Width ' + image.w + ' /Height ' + image.h + ' /ColorSpace ' + image.cs + ' /BitsPerComponent 8 /Filter ' + image.filter + ' ' + image.extra + ' /Length ', data: image.data });
  const pagesId = objs.length + 1 + pages.length * 2; // pages: content then page object, so the Pages object comes after them
  const kids = [];
  for (const ops of pages) { const data = await deflate(enc.encode(ops)), cid = put({ dict: '<< /Filter /FlateDecode /Length ', data }); kids.push(put('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + f2(pw) + ' ' + f2(ph) + '] /Contents ' + cid + ' 0 R /Resources << /Font << /F1 ' + fonts[0] + ' 0 R /F2 ' + fonts[1] + ' 0 R /F3 ' + fonts[2] + ' 0 R >>' + (imgId ? ' /XObject << /Im1 ' + imgId + ' 0 R >>' : '') + ' >> >>')); }
  put('<< /Type /Pages /Kids [' + kids.map(k => k + ' 0 R').join(' ') + '] /Count ' + kids.length + ' >>');
  const cat = put('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>'), info = put('<< /Title ' + pdfStr(title || 'Code pack') + ' /Producer (Compass Music Player) >>');
  let off = 0; const offsets = [], push = u => { parts.push(u); off += u.length; }; push(bytes('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  objs.forEach((b, i) => { offsets.push(off); if (typeof b === 'string') push(bytes((i + 1) + ' 0 obj\n' + b + '\nendobj\n')); else { push(bytes((i + 1) + ' 0 obj\n' + b.dict + b.data.length + ' >>\nstream\n')); push(b.data); push(bytes('\nendstream\nendobj\n')); } });
  const xref = off; push(bytes('xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + cat + ' 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n'));
  return concat(parts);
}

/* ---------- drawing helpers (origin bottom-left, points) ---------- */
const MM = 72 / 25.4, IN = 72;
const rect = (x, y, w, h) => f2(x) + ' ' + f2(y) + ' ' + f2(w) + ' ' + f2(h) + ' re f\n';
const text = (font, size, x, y, s, align, w) => { const k = font === 'F2' ? .56 : font === 'F3' ? .6 : .52, tw = latin(s).length * size * k, tx = align === 'c' ? x - tw / 2 : align === 'r' ? x - tw : x; return 'BT /' + font + ' ' + f2(size) + ' Tf ' + f2(tx) + ' ' + f2(y) + ' Td ' + pdfStr(s) + ' Tj ET\n'; };
function wrap(s, size, font, width, maxLines) { const k = font === 'F2' ? .56 : .52, per = Math.max(4, Math.floor(width / (size * k))), words = latin(s).split(/\s+/).filter(Boolean), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (t.length <= per) cur = t; else { if (cur) lines.push(cur); cur = w.length > per ? w.slice(0, per) : w; } } if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; const l = lines[maxLines - 1]; lines[maxLines - 1] = l.length > per - 3 ? l.slice(0, per - 3) + '...' : l + '...'; } return lines; }
function drawBarcode(code, x, y, w, h) { const { bars, modules } = code128Bars(code), m = w / (modules + 20); let o = ''; for (const [s, n] of bars) o += rect(x + (10 + s) * m, y, n * m, h); return o; }
function drawQr(url, x, y, size) { const { n, rows } = qrRuns(url), m = size / (n + 8); let o = ''; rows.forEach((runs, r) => runs.forEach(([c, len]) => { o += rect(x + (4 + c) * m, y + size - (4 + r + 1) * m, len * m + .02, m + .02); })); return o; } // 4 modules of quiet zone

export const HOW = 'Redeem in Compass Music Player: choose Redeem, then scan the QR or type the code. Works once.';
/* a label (w × h points, origin at its bottom-left): cover, title, artist, code, how to redeem, barcode and QR */
function label(x0, y0, w, h, c, hasImg) {
  const pad = 3 * MM, cv = 22 * MM, qs = 25 * MM; let o = 'q 1 0 0 1 ' + f2(x0) + ' ' + f2(y0) + ' cm 0 g\n';
  if (hasImg) o += 'q ' + f2(cv) + ' 0 0 ' + f2(cv) + ' ' + f2(pad) + ' ' + f2(h - pad - cv) + ' cm /Im1 Do Q\n'; else o += 'q 0.85 g ' + rect(pad, h - pad - cv, cv, cv) + ' Q\n';
  const tx = pad + cv + 3 * MM, tw = w - pad - qs - 2 * MM - tx; let y = h - pad - 8;
  for (const l of wrap(c.title, 8.5, 'F2', tw, 2)) { o += text('F2', 8.5, tx, y, l); y -= 10; }
  for (const l of wrap(c.artist, 7.5, 'F1', tw, 1)) { o += text('F1', 7.5, tx, y, l); y -= 9.5; }
  o += text('F3', 9.5, tx, y - 2, c.code); y -= 13;
  for (const l of wrap(HOW, 5.2, 'F1', tw, 3)) { o += text('F1', 5.2, tx, y, l); y -= 6.2; }
  o += drawQr(c.url, w - pad - qs, h - pad - qs, qs) + drawBarcode(c.code, pad, pad, w - 2 * pad - qs + 2 * MM, 7 * MM) + 'Q\n'; return o;
}
/* a card (the paper's size, the card centred on it): big cover, title, artist, QR, barcode, code, how to redeem */
function card(pw, ph, cw, ch, c, hasImg) {
  const x0 = (pw - cw) / 2, y0 = (ph - ch) / 2, pad = 8 * MM, cv = cw - 2 * pad; let o = 'q 1 0 0 1 ' + f2(x0) + ' ' + f2(y0) + ' cm 0 g 0.5 w 0.6 G 0 0 ' + f2(cw) + ' ' + f2(ch) + ' re S\n', y = ch - pad;
  const img = Math.min(cv, ch * .36); if (hasImg) o += 'q ' + f2(img) + ' 0 0 ' + f2(img) + ' ' + f2((cw - img) / 2) + ' ' + f2(y - img) + ' cm /Im1 Do Q\n'; else o += 'q 0.85 g ' + rect((cw - img) / 2, y - img, img, img) + ' Q\n'; y -= img + 15;
  for (const l of wrap(c.title, 15, 'F2', cw - 2 * pad, 2)) { o += text('F2', 15, cw / 2, y, l, 'c'); y -= 17; } for (const l of wrap(c.artist, 11, 'F1', cw - 2 * pad, 1)) { o += text('F1', 11, cw / 2, y, l, 'c'); y -= 14; }
  const qs = Math.min(36 * MM, y - pad - 62); o += drawQr(c.url, (cw - qs) / 2, y - qs - 2, qs); y -= qs + 14; o += text('F3', 13, cw / 2, y, c.code, 'c'); y -= 10;
  o += drawBarcode(c.code, pad, pad + 38, cw - 2 * pad, 9 * MM); let yy = pad + 28; for (const l of wrap(HOW, 7.5, 'F1', cw - 2 * pad, 3)) { o += text('F1', 7.5, cw / 2, yy, l, 'c'); yy -= 9; } return o + 'Q\n';
}
export const LAYOUTS = {
  a4: { page: [595.28, 841.89], labels: { name: 'Avery L7163 style, 2 × 7 labels of 99.1 × 38.1 mm', cols: 2, rows: 7, w: 99.1 * MM, h: 38.1 * MM, px: 101.6 * MM, py: 38.1 * MM, mx: 4.7 * MM, my: 15.1 * MM }, card: [105 * MM, 148 * MM, 'A6'] },
  letter: { page: [612, 792], labels: { name: 'Avery 5163 style, 2 × 5 labels of 4 × 2 in', cols: 2, rows: 5, w: 4 * IN, h: 2 * IN, px: 4.1875 * IN, py: 2 * IN, mx: .15625 * IN, my: .5 * IN }, card: [4 * IN, 6 * IN, '4 × 6 in'] }
};
export const PDF_MAX = 600; // codes in one PDF file; a bigger pack is downloaded in parts (the CSV holds them all)
/* codes: ['ABCD-EFGH-JKLM', …]; c: { title, artist, origin }; returns the PDF bytes */
export async function packPdf(codes, c, { paper = 'a4', layout = 'labels', image = null } = {}) {
  const L = LAYOUTS[paper] || LAYOUTS.a4, [pw, ph] = L.page, pages = [], mk = k => ({ title: c.title, artist: c.artist, code: k, url: c.origin + '/redeem?code=' + k });
  if (layout === 'cards') { for (const k of codes) pages.push(card(pw, ph, L.card[0], L.card[1], mk(k), !!image)); }
  else { const g = L.labels, per = g.cols * g.rows; for (let i = 0; i < codes.length; i += per) { let o = ''; codes.slice(i, i + per).forEach((k, j) => { const col = j % g.cols, row = Math.floor(j / g.cols); o += label(g.mx + col * g.px, ph - g.my - (row + 1) * g.py, g.w, g.h, mk(k), !!image); }); pages.push(o); } }
  return makePdf(pw, ph, pages.length ? pages : [''], image, c.title + ' codes');
}
export const packCsv = (codes, c) => { const q = v => { let t = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; }; /* a title that starts with = + - or @ is not a formula in a spreadsheet */
  return 'code,redeem_url,album,artist\n' + codes.map(k => [k, c.origin + '/redeem?code=' + k, q(c.title), q(c.artist)].join(',')).join('\n') + '\n'; };
