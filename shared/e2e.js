// Compass end-to-end encryption for messages (DMs and groups). One ES module, WebCrypto only, no dependencies:
// runs unchanged in Electron's page, in browsers, in Node 22 (tests) and in the Cloudflare worker (it only checks signatures).
// Design: docs/plan-messaging.md.
//
// Keys
//   identity  one per account: ECDH P-256 + ECDSA P-256, id "@<uid>". It certifies the account's devices, gives the safety
//             number, and is a recipient of every message so a new device that restores it from the PIN backup can read history.
//   device    one per install: ECDH P-256 + ECDSA P-256, id = random. Private keys never leave the device unencrypted.
//   A key set looks like { id, ecdh: CryptoKeyPair, sign: CryptoKeyPair, pub: { id, ecdh: JWK, sign: JWK } }.
//   Public key sets ({ id, ecdh: JWK, sign: JWK }) are what the server stores and hands out.
//
// Messages (DMs, sender-key distributions, groups without sender keys)
//   a random AES-256-GCM content key encrypts the message once; per recipient device (and identity) the key is wrapped with
//   AES-KW under HKDF-SHA-256(ECDH(sender device, recipient), info = [chat, message, sender device, recipient device]).
//   Every message is signed by the sender device over (chat id, message id, sender device, SHA-256 of the ciphertext).
// Groups
//   each member device has a sender key (a random seed). Message n of that key uses HKDF(seed, [chat, device, keyId, n]).
//   The seed is sent to every member device as a normal wrapped message (kind "skey"). It is replaced when anyone leaves or
//   is removed, or when a device joins, so ex-members can't read new messages and new members can't read old ones.

const subtle = globalThis.crypto.subtle;
const V = 'compass-e2e-v1';
const enc = new TextEncoder(), dec = new TextDecoder();

/* ---------- small helpers ---------- */
export const utf8 = s => enc.encode(String(s));
export const text = b => dec.decode(b);
export function b64u(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(s) {
  s = String(s); if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('Bad base64url');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); /* a plain loop: Uint8Array.from with a callback is ~6x slower on big attachments */
  return out;
}
export const randomBytes = n => globalThis.crypto.getRandomValues(new Uint8Array(n));
/** A random id (22 characters, base64url), used for messages, devices and sender keys. */
export const newId = () => b64u(randomBytes(16));
const bytes = x => x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x) : ArrayBuffer.isView(x) ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : utf8(x);
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const ctx = (...parts) => utf8(JSON.stringify([V, ...parts]));
export const sha256 = async data => new Uint8Array(await subtle.digest('SHA-256', bytes(data)));
const pubOnly = j => ({ kty: j.kty, crv: j.crv, x: j.x, y: j.y });
const canon = j => `${j.crv}.${j.x}.${j.y}`;
const ECDH = { name: 'ECDH', namedCurve: 'P-256' }, ECDSA = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };

const importCache = new Map(); // public JWK -> CryptoKey (public keys are looked up again and again)
async function importPub(jwkOrKey, kind) {
  if (!jwkOrKey) throw new Error('Missing public key');
  if (typeof CryptoKey !== 'undefined' && jwkOrKey instanceof CryptoKey) return jwkOrKey;
  const k = kind + ':' + canon(jwkOrKey); let key = importCache.get(k);
  if (!key) {
    key = await subtle.importKey('jwk', pubOnly(jwkOrKey), kind === 'ecdh' ? ECDH : ECDSA, true, kind === 'ecdh' ? [] : ['verify']);
    if (importCache.size > 2000) importCache.clear(); importCache.set(k, key);
  }
  return key;
}

/* ---------- device and identity keys ---------- */
/** Make a key set. extractable: false keeps the private keys inside WebCrypto (store the CryptoKeys in IndexedDB). */
export async function createKeys(id = newId(), { extractable = false } = {}) {
  const ecdh = await subtle.generateKey(ECDH, extractable, ['deriveBits']);
  const sign = await subtle.generateKey(ECDSA, extractable, ['sign', 'verify']);
  return { id, ecdh, sign, pub: { id, ecdh: pubOnly(await subtle.exportKey('jwk', ecdh.publicKey)), sign: pubOnly(await subtle.exportKey('jwk', sign.publicKey)) } };
}
/** A device key set (non-extractable by default). */
export const createDevice = (id = newId(), opts = {}) => createKeys(id, opts);
/** The account identity. Always extractable, because it goes into the PIN backup. */
export const createIdentity = uid => createKeys('@' + uid, { extractable: true });
/** Public half of a key set: { id, ecdh: JWK, sign: JWK }. */
export const publicKeys = keys => keys.pub;
/** Private key set as JSON (JWK). Throws for non-extractable keys. */
export async function exportKeys(keys) {
  return { id: keys.id, ecdh: await subtle.exportKey('jwk', keys.ecdh.privateKey), sign: await subtle.exportKey('jwk', keys.sign.privateKey) };
}
/** Back from exportKeys. */
export async function importKeys(obj, { extractable = false } = {}) {
  const strip = ({ key_ops, ext, ...j }) => j;
  const ecdhPriv = await subtle.importKey('jwk', strip(obj.ecdh), ECDH, extractable, ['deriveBits']);
  const signPriv = await subtle.importKey('jwk', strip(obj.sign), ECDSA, extractable, ['sign']);
  const pub = { id: obj.id, ecdh: pubOnly(obj.ecdh), sign: pubOnly(obj.sign) };
  return { id: obj.id, ecdh: { privateKey: ecdhPriv, publicKey: await importPub(pub.ecdh, 'ecdh') }, sign: { privateKey: signPriv, publicKey: await importPub(pub.sign, 'sign') }, pub };
}
/** Import a published key set; validates the curve points. */
export async function importPublicKeys(pub) {
  return { id: pub.id, ecdh: await importPub(pub.ecdh, 'ecdh'), sign: await importPub(pub.sign, 'sign') };
}

const signBytes = async (keys, data) => b64u(await subtle.sign(SIG, keys.sign.privateKey, data));
const verifyBytes = async (signPub, sig, data) => { try { return await subtle.verify(SIG, await importPub(signPub, 'sign'), unb64u(sig), data); } catch (e) { return false; } };

/** The identity signs a device's public keys; contacts accept a device only with this signature. */
export const certifyDevice = (identity, devicePub) => signBytes(identity, ctx('device', identity.id, devicePub.id, canon(devicePub.ecdh), canon(devicePub.sign)));
/** Check a device certificate against the account identity. */
export const verifyDevice = (identityPub, devicePub, cert) => verifyBytes(identityPub.sign, cert, ctx('device', identityPub.id, devicePub.id, canon(devicePub.ecdh), canon(devicePub.sign)));

/**
 * Turn the server's member key list ({ members: [{ uid, identity, devices: [{ id, ecdh, sign, cert, revoked }] }] })
 * into who to encrypt to. Devices whose certificate doesn't check out are left out and listed in `problems`.
 * Returns { recipients: [pub...] (identities + active devices), senders: Map(deviceId -> pub, incl. revoked + identities), problems }.
 */
export async function verifiedRecipients(list) {
  const recipients = [], senders = new Map(), problems = [];
  for (const m of (list && list.members) || []) {
    if (!m.identity) { problems.push({ uid: m.uid, problem: 'no-identity' }); continue; }
    if (m.identity.id !== '@' + m.uid) { problems.push({ uid: m.uid, problem: 'identity-id' }); continue; }
    recipients.push(m.identity); senders.set(m.identity.id, m.identity);
    for (const d of m.devices || []) {
      if (!(await verifyDevice(m.identity, d, d.cert))) { problems.push({ uid: m.uid, device: d.id, problem: 'bad-cert' }); continue; }
      senders.set(d.id, d); if (!d.revoked) recipients.push(d);
    }
  }
  return { recipients, senders, problems };
}

/* ---------- wrapping a content key per device ---------- */
async function kek(myKeys, theirEcdhPub, info, usage) {
  const shared = await subtle.deriveBits({ name: 'ECDH', public: await importPub(theirEcdhPub, 'ecdh') }, myKeys.ecdh.privateKey, 256);
  const base = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8(V + ':wrap'), info }, base, { name: 'AES-KW', length: 256 }, false, [usage]);
}
const wrapInfo = (chatId, msgId, from, to) => ctx('wrap', chatId, msgId, from, to);
const aad = m => ctx('msg', m.chatId, m.id, m.kind || 'msg', m.device, m.skey ? m.skey.keyId : null, m.skey ? m.skey.n ?? null : null);
const sigData = async m => ctx('sig', m.chatId, m.id, m.device, b64u(await sha256(unb64u(m.ct))));

async function sealWith(key, m, plaintext) {
  const iv = randomBytes(12);
  return b64u(concat(iv, new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(m) }, key, bytes(plaintext)))));
}
async function openWith(key, m) {
  const raw = unb64u(m.ct); if (raw.length < 28) throw new Error('Message is damaged');
  try { return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: aad(m) }, key, raw.subarray(12))); }
  catch (e) { throw new Error('Message is damaged'); }
}

/** Signature over (chat id, message id, sender device, SHA-256 of the ciphertext). */
export const signMessage = async (device, m) => signBytes(device, await sigData(m));
/** Check a message signature with the sender device's public keys ({ id, sign }). */
export async function verifyMessage(senderPub, m) {
  if (!senderPub || !m || senderPub.id !== m.device || typeof m.sig !== 'string' || typeof m.ct !== 'string') return false;
  try { return await verifyBytes(senderPub.sign, m.sig, await sigData(m)); } catch (e) { return false; }
}

/**
 * Encrypt once for many devices.
 * from: the sender's device key set. to: recipient public key sets ({ id, ecdh }), identities included.
 * Returns the envelope the server stores: { id, chatId, kind, device, ct, sig, keys: [{ device, wrapped }] }.
 */
export async function encryptMessage({ chatId, id = newId(), kind = 'msg', from, to, plaintext }) {
  if (!chatId || !from || !Array.isArray(to)) throw new Error('chatId, from and to are needed');
  const ck = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const m = { id, chatId, kind, device: from.id };
  m.ct = await sealWith(ck, m, plaintext);
  m.sig = await signMessage(from, m);
  const seen = new Set(); m.keys = [];
  for (const r of to) {
    if (seen.has(r.id)) continue; seen.add(r.id);
    const w = await kek(from, r.ecdh, wrapInfo(chatId, id, from.id, r.id), 'wrapKey');
    m.keys.push({ device: r.id, wrapped: b64u(await subtle.wrapKey('raw', ck, w, 'AES-KW')) });
  }
  return m;
}

/**
 * Decrypt a message on one device (or with the identity, for history on a new device).
 * me: my key set. msg: { id, chatId, kind, device, ct, sig, wrapped } (wrapped = my row). sender: the sender device's public keys.
 * Throws on a bad signature, a key not meant for me, or a changed ciphertext. Returns the plaintext bytes.
 */
export async function decryptMessage({ me, msg, sender }) {
  if (!(await verifyMessage(sender, msg))) throw new Error('Bad signature');
  if (!msg.wrapped) throw new Error('Not for this device');
  let ck;
  try {
    const w = await kek(me, sender.ecdh, wrapInfo(msg.chatId, msg.id, msg.device, me.id), 'unwrapKey');
    ck = await subtle.unwrapKey('raw', unb64u(msg.wrapped), w, 'AES-KW', { name: 'AES-GCM' }, false, ['decrypt']);
  } catch (e) { throw new Error('Not for this device'); }
  return openWith(ck, msg);
}

/* ---------- group sender keys ---------- */
/** A new sender key for my device in a group (private state; keep it on the device). */
export function createSenderKey({ chatId, device }) {
  return { v: 1, chatId, device: typeof device === 'string' ? device : device.id, keyId: newId(), seed: b64u(randomBytes(32)), n: 0, created: Date.now() };
}
/** Rotate: a fresh key for the same chat and device. Call when anyone leaves or is removed, or the server answers 409. */
export const rotateSenderKey = state => createSenderKey({ chatId: state.chatId, device: state.device });
/** Time to replace a key anyway (limits how much one leaked key exposes). */
export const senderKeyExpired = (state, { maxMessages = 1000, maxAgeMs = 7 * 864e5 } = {}) => state.n >= maxMessages || Date.now() - state.created >= maxAgeMs;
async function chainKey(rec, n) {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new Error('Bad counter');
  const base = await subtle.importKey('raw', unb64u(rec.seed), 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8(V + ':skey'), info: ctx('skey', rec.chatId, rec.device, rec.keyId, n) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/**
 * Send my sender key to every member device (a normal wrapped message of kind "skey").
 * Returns the envelope plus skey: { keyId } so the server knows which key it carries.
 */
export async function distributeSenderKey({ state, from, to, id }) {
  if (from.id !== state.device) throw new Error('This sender key belongs to another device');
  const m = await encryptMessage({ chatId: state.chatId, id, kind: 'skey', from, to, plaintext: JSON.stringify({ chatId: state.chatId, device: state.device, keyId: state.keyId, seed: state.seed, n: state.n, created: state.created }) });
  return { ...m, skey: { keyId: state.keyId } };
}
/** Receive a sender key: decrypts a "skey" message and returns the record used by groupDecrypt. */
export async function acceptSenderKey({ me, msg, sender }) {
  if (msg.kind !== 'skey') throw new Error('Not a sender key');
  const rec = JSON.parse(text(await decryptMessage({ me, msg: { ...msg, skey: null }, sender }))); // the key id in the clear is checked below
  if (rec.chatId !== msg.chatId || rec.device !== msg.device || (msg.skey && msg.skey.keyId !== rec.keyId)) throw new Error('Sender key does not match its message');
  return { v: 1, chatId: rec.chatId, device: rec.device, keyId: rec.keyId, seed: rec.seed, n: rec.n };
}
/** Encrypt a group message with my sender key. Returns { state (counter moved on), msg }. */
export async function groupEncrypt({ state, from, id = newId(), kind = 'msg', plaintext }) {
  if (from.id !== state.device) throw new Error('This sender key belongs to another device');
  const m = { id, chatId: state.chatId, kind, device: state.device, skey: { keyId: state.keyId, n: state.n } };
  m.ct = await sealWith(await chainKey(state, state.n), m, plaintext);
  m.sig = await signMessage(from, m);
  return { state: { ...state, n: state.n + 1 }, msg: m };
}
/** Decrypt a group message with the sender's key record (from acceptSenderKey). */
export async function groupDecrypt({ record, msg, sender }) {
  if (!(await verifyMessage(sender, msg))) throw new Error('Bad signature');
  if (!msg.skey || msg.skey.keyId !== record.keyId || msg.device !== record.device || msg.chatId !== record.chatId) throw new Error('Unknown sender key');
  if (msg.skey.n < (record.n || 0)) throw new Error('Message is older than this sender key');
  return openWith(await chainKey(record, msg.skey.n), msg);
}

/* ---------- safety number ---------- */
async function halfNumber(pub) {
  const keyBytes = concat(unb64u(pub.sign.x), unb64u(pub.sign.y), unb64u(pub.ecdh.x), unb64u(pub.ecdh.y));
  let h = concat(utf8(V + ':safety'), utf8(pub.id), keyBytes);
  for (let i = 0; i < 1024; i++) h = new Uint8Array(await subtle.digest('SHA-512', concat(h, keyBytes)));
  let out = '';
  for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 5; j++) v = v * 256 + h[i * 5 + j]; out += String(v % 100000).padStart(5, '0'); }
  return out;
}
/** 60 digits from both identity public keys; the same on both phones whichever order they are given in. */
export async function safetyNumber(identityA, identityB) {
  const [a, b] = [await halfNumber(identityA), await halfNumber(identityB)];
  return a < b ? a + b : b + a;
}
/** "12345 67890 ..." for display. */
export const formatSafetyNumber = s => s.match(/.{1,5}/g).join(' ');

/* ---------- PIN backup of the identity ---------- */
export const PIN_ITERATIONS = 600000;
const pinOk = pin => typeof pin === 'string' && pin.length >= 4 && pin.length <= 64;
async function pbkdf(material, salt, iter, usage) {
  const base = await subtle.importKey('raw', material, 'PBKDF2', false, usage === 'bits' ? ['deriveBits'] : ['deriveKey']);
  const p = { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter };
  return usage === 'bits' ? new Uint8Array(await subtle.deriveBits(p, base, 256)) : subtle.deriveKey(p, base, { name: 'AES-GCM', length: 256 }, false, [usage]);
}
/** What the client sends to prove it knows the PIN. Uses its own salt (vsalt), so it says nothing about the backup key. */
export async function pinVerifier(pin, vsalt, iter = PIN_ITERATIONS) {
  if (!pinOk(pin)) throw new Error('PIN must be 4 to 64 characters');
  return b64u(await pbkdf(concat(utf8(V + ':pin-verifier:'), utf8(pin)), unb64u(vsalt), iter, 'bits'));
}
/**
 * Encrypt the identity under PBKDF2(PIN + 32-byte server secret, salt). Returns the body for PUT /v1/msg/backup:
 * { blob, secret, verifier, vsalt, iter }. The server keeps the secret and gives it back only after a verifier check.
 */
export async function createPinBackup(identity, pin, { iterations = PIN_ITERATIONS } = {}) {
  if (!pinOk(pin)) throw new Error('PIN must be 4 to 64 characters');
  const secret = randomBytes(32), salt = randomBytes(16), vsalt = randomBytes(16), iv = randomBytes(12);
  const key = await pbkdf(concat(utf8(pin), secret), salt, iterations, 'encrypt');
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ctx('backup', identity.id) }, key, utf8(JSON.stringify(await exportKeys(identity))));
  const blob = b64u(utf8(JSON.stringify({ v: 1, id: identity.id, salt: b64u(salt), iv: b64u(iv), iter: iterations, ct: b64u(ct) })));
  return { blob, secret: b64u(secret), verifier: await pinVerifier(pin, b64u(vsalt), iterations), vsalt: b64u(vsalt), iter: iterations };
}
/** Open the backup with the PIN and the secret the server released. Throws "Wrong PIN". */
export async function openPinBackup(pin, { blob, secret }) {
  const b = JSON.parse(text(unb64u(blob)));
  try {
    const key = await pbkdf(concat(utf8(pin), unb64u(secret)), unb64u(b.salt), b.iter, 'decrypt');
    const raw = await subtle.decrypt({ name: 'AES-GCM', iv: unb64u(b.iv), additionalData: ctx('backup', b.id) }, key, unb64u(b.ct));
    return importKeys(JSON.parse(text(new Uint8Array(raw))), { extractable: true });
  } catch (e) { throw new Error('Wrong PIN'); }
}

/* ---------- public channels (bh-social-tg): signed, not encrypted ---------- */
/**
 * A public channel is not end-to-end encrypted: anyone can join it by its @handle, so encrypting would hide nothing from whoever
 * runs the server. Its messages are still signed by the sender's device, so nobody can change them or post as someone else.
 * Returns the envelope for POST .../messages: { id, chatId, kind, device, ct (the plaintext, base64url), sig, plain: true }.
 */
export async function signPlain({ chatId, id = newId(), kind = 'msg', from, plaintext }) {
  if (!chatId || !from) throw new Error('chatId and from are needed');
  const m = { id, chatId, kind, device: from.id, ct: b64u(bytes(plaintext)), plain: true };
  m.sig = await signMessage(from, m);
  return m;
}
/** Check a public channel message's signature and return its plaintext bytes. Throws on a bad signature. */
export async function openPlain({ msg, sender }) {
  if (!(await verifyMessage(sender, msg))) throw new Error('Bad signature');
  return unb64u(msg.ct);
}

/* ---------- private notes to yourself (bh-social-tg: chat folders) ---------- */
/* Only holders of the account identity (every device of the account, via the PIN backup) can make this key:
   ECDH(identity, identity) through HKDF. The server stores the result as an opaque blob. */
async function selfKey(identity, usage) {
  const shared = await subtle.deriveBits({ name: 'ECDH', public: await importPub(identity.pub.ecdh, 'ecdh') }, identity.ecdh.privateKey, 256);
  const base = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8(V + ':self'), info: ctx('self', identity.id) }, base, { name: 'AES-GCM', length: 256 }, false, [usage]);
}
/** Encrypt something (JSON) for yourself only. Returns a base64url string. */
export async function sealForSelf(identity, value) {
  const iv = randomBytes(12), ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ctx('self', identity.id) }, await selfKey(identity, 'encrypt'), utf8(JSON.stringify(value)));
  return b64u(concat(iv, new Uint8Array(ct)));
}
/** Back from sealForSelf. Throws if it was changed or made by another identity. */
export async function openForSelf(identity, blob) {
  const raw = unb64u(blob); if (raw.length < 28) throw new Error('Damaged');
  try { return JSON.parse(text(new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: ctx('self', identity.id) }, await selfKey(identity, 'decrypt'), raw.subarray(12))))); }
  catch (e) { throw new Error('Damaged'); }
}

/* ---------- attachments ---------- */
export const ATTACHMENT_CHUNK = 1 << 20;
const chunkIv = i => { const iv = new Uint8Array(12); new DataView(iv.buffer).setUint32(8, i); return iv; };
const chunkAad = (i, last) => ctx('att', i, last ? 1 : 0);
/**
 * Encrypt a file in chunks (AES-256-GCM, a fresh key per file). Returns { blob, ref }: upload the blob,
 * and put ref ({ k, size, cs, hash }) inside the encrypted message.
 */
export async function encryptAttachment(data, { chunkSize = ATTACHMENT_CHUNK } = {}) {
  const src = bytes(data), raw = randomBytes(32), key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const n = Math.max(1, Math.ceil(src.length / chunkSize)), out = new Uint8Array(src.length + 16 * n);
  for (let i = 0, o = 0; i < n; i++) {
    const part = src.subarray(i * chunkSize, Math.min(src.length, (i + 1) * chunkSize));
    const c = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: chunkIv(i), additionalData: chunkAad(i, i === n - 1) }, key, part));
    out.set(c, o); o += c.length;
  }
  return { blob: out, ref: { k: b64u(raw), size: src.length, cs: chunkSize, hash: b64u(await sha256(out)) } };
}
/** Decrypt a downloaded blob with the ref from the message. Throws if anything was changed, cut short or reordered. */
export async function decryptAttachment(blob, ref) {
  const src = bytes(blob), n = Math.max(1, Math.ceil(ref.size / ref.cs));
  if (src.length !== ref.size + 16 * n || b64u(await sha256(src)) !== ref.hash) throw new Error('Attachment is damaged');
  const key = await subtle.importKey('raw', unb64u(ref.k), 'AES-GCM', false, ['decrypt']), out = new Uint8Array(ref.size);
  for (let i = 0, o = 0; i < n; i++) {
    const len = Math.min(ref.cs, ref.size - i * ref.cs) + 16, part = src.subarray(o + 16 * i, o + 16 * i + len);
    let p; try { p = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: chunkIv(i), additionalData: chunkAad(i, i === n - 1) }, key, part)); } catch (e) { throw new Error('Attachment is damaged'); }
    out.set(p, o); o += p.length;
  }
  return out;
}
