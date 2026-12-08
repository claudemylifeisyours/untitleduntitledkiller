// Minimal streaming store-only ZIP writer: local headers + data descriptors, CRC32, central directory, ZIP64 past 4 GB. Never buffers a file.
const fs = require('fs');
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crcUp = (c, b) => { for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return c >>> 0; };
const M32 = 0xFFFFFFFF, u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }, u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const dosOf = t => { const d = new Date(t || Date.now()), y = Math.max(1980, d.getFullYear()); return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]; };
function badName(n) { return typeof n !== 'string' || !n || /^[\\/]|^[a-zA-Z]:|\0/.test(n) || n.split(/[\\/]/).some(p => p === '..'); }

function create(file, o = {}) {
  const out = fs.createWriteStream(file, { flags: 'wx' }), ents = []; let pos = 0, err = null; out.on('error', e => { err = e; });
  const put = async b => { if (err) throw err; pos += b.length; if (!out.write(b)) await new Promise((r, j) => { const ok = () => { out.off('error', bad); r(); }, bad = e => { out.off('drain', ok); j(e); }; out.once('drain', ok); out.once('error', bad); }); };
  // add(name, readable, size?): size is the expected byte count (picks ZIP64 headers up front when >= 4 GB)
  async function add(name, src, size = 0, mtime) {
    if (badName(name)) throw new Error('bad path in version'); const nb = Buffer.from(name, 'utf8'), z64 = size >= M32, [t, d] = dosOf(mtime), off = pos;
    const ex = z64 ? Buffer.concat([u16(1), u16(16), u64(0), u64(0)]) : Buffer.alloc(0);
    await put(Buffer.concat([u32(0x04034b50), u16(z64 ? 45 : 20), u16(0x0808), u16(0), u16(t), u16(d), u32(0), u32(z64 ? M32 : 0), u32(z64 ? M32 : 0), u16(nb.length), u16(ex.length), nb, ex]));
    let crc = M32, n = 0; for await (const c of src) { crc = crcUp(crc, c); n += c.length; await put(c); } crc = (crc ^ M32) >>> 0;
    const big = z64 || n >= M32; await put(Buffer.concat([u32(0x08074b50), u32(crc), big ? Buffer.concat([u64(n), u64(n)]) : Buffer.concat([u32(n), u32(n)])]));
    ents.push({ nb, crc, n, off, t, d, z64: big });
  }
  async function finish() {
    const cd = pos; for (const e of ents) { const need = e.z64 || e.off >= M32;
      const ex = need ? Buffer.concat([u16(1), u16((e.z64 ? 16 : 0) + (e.off >= M32 ? 8 : 0)), ...(e.z64 ? [u64(e.n), u64(e.n)] : []), ...(e.off >= M32 ? [u64(e.off)] : [])]) : Buffer.alloc(0);
      await put(Buffer.concat([u32(0x02014b50), u16(45), u16(need ? 45 : 20), u16(0x0808), u16(0), u16(e.t), u16(e.d), u32(e.crc), u32(e.z64 ? M32 : e.n), u32(e.z64 ? M32 : e.n), u16(e.nb.length), u16(ex.length), u16(0), u16(0), u16(0), u32(0), u32(e.off >= M32 ? M32 : e.off), e.nb, ex])); }
    const sz = pos - cd, w64 = ents.length > 0xFFFF || cd >= M32 || sz >= M32;
    if (w64) { const at = pos; await put(Buffer.concat([u32(0x06064b50), u64(44), u16(45), u16(45), u32(0), u32(0), u64(ents.length), u64(ents.length), u64(sz), u64(cd), u32(0x07064b50), u32(0), u64(at), u32(1)])); }
    await put(Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(w64 ? 0xFFFF : ents.length), u16(w64 ? 0xFFFF : ents.length), u32(w64 ? M32 : sz), u32(w64 ? M32 : cd), u16(0)]));
    await new Promise((r, j) => { out.once('error', j); out.end(r); });
  }
  const abort = () => { try { out.destroy(); } catch (e) { } };
  return { add, finish, abort };
}
module.exports = { create, badName };
