// Unit tests for shared/e2e.js. Run: node --test shared/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from './e2e.js';

const flip = (s, at = 20) => { const b = E.unb64u(s); b[Math.min(at, b.length - 1)] ^= 1; return E.b64u(b); };
const mine = (m, dev) => ({ ...m, wrapped: (m.keys.find(k => k.device === dev.id) || {}).wrapped });

async function account(uid, nDevices = 2) {
  const identity = await E.createIdentity(uid), devices = [];
  for (let i = 0; i < nDevices; i++) { const d = await E.createDevice(); devices.push({ keys: d, cert: await E.certifyDevice(identity, d.pub) }); }
  return { uid, identity, devices, list: { uid, identity: identity.pub, devices: devices.map(d => ({ ...d.keys.pub, cert: d.cert })) } };
}

test('helpers: base64url, utf8, ids', () => {
  const b = E.randomBytes(100); assert.deepEqual(E.unb64u(E.b64u(b)), b);
  assert.equal(E.text(E.utf8('héllo ✓')), 'héllo ✓');
  assert.match(E.newId(), /^[A-Za-z0-9_-]{22}$/); assert.notEqual(E.newId(), E.newId());
  assert.throws(() => E.unb64u('a+b/'));
});

test('device keys: export, import, public import', async () => {
  const d = await E.createDevice('dev1', { extractable: true });
  assert.equal(d.id, 'dev1'); assert.equal(E.publicKeys(d).ecdh.d, undefined); assert.equal(E.publicKeys(d).sign.crv, 'P-256');
  const back = await E.importKeys(JSON.parse(JSON.stringify(await E.exportKeys(d))));
  assert.deepEqual(back.pub, d.pub);
  const pub = await E.importPublicKeys(d.pub); assert.equal(pub.ecdh.type, 'public');
  const locked = await E.createDevice(); await assert.rejects(E.exportKeys(locked)); // non-extractable by default
  await assert.rejects(E.importPublicKeys({ id: 'x', ecdh: { kty: 'EC', crv: 'P-256', x: d.pub.ecdh.x, y: d.pub.sign.y }, sign: d.pub.sign })); // not a point on the curve
});

test('device certificates', async () => {
  const a = await account('alice', 1), b = await account('bob', 1), dev = a.devices[0];
  assert.ok(await E.verifyDevice(a.identity.pub, dev.keys.pub, dev.cert));
  assert.equal(await E.verifyDevice(b.identity.pub, dev.keys.pub, dev.cert), false, 'another identity');
  const other = await E.createDevice();
  assert.equal(await E.verifyDevice(a.identity.pub, { ...other.pub, id: dev.keys.id }, dev.cert), false, 'swapped keys');
  assert.equal(await E.verifyDevice(a.identity.pub, dev.keys.pub, 'garbage'), false);
  const r = await E.verifiedRecipients({ members: [a.list, { ...b.list, devices: [{ ...b.list.devices[0], cert: dev.cert }] }, { uid: 'carol', identity: null, devices: [] }] });
  assert.deepEqual(r.recipients.map(x => x.id).sort(), [a.identity.id, dev.keys.id, b.identity.id].sort());
  assert.deepEqual(r.problems.map(p => p.problem).sort(), ['bad-cert', 'no-identity']);
  const rev = await E.verifiedRecipients({ members: [{ ...a.list, devices: [{ ...a.list.devices[0], revoked: 1 }] }] });
  assert.ok(rev.senders.has(dev.keys.id) && !rev.recipients.some(x => x.id === dev.keys.id), 'revoked devices can still be checked but get no new messages');
  assert.equal((await E.verifiedRecipients({ members: [{ ...a.list, uid: 'mallory' }] })).recipients.length, 0, 'identity must match the uid');
});

test('DM: encrypt once, every device of both people (and both identities) decrypts', async () => {
  const a = await account('alice'), b = await account('bob');
  const { recipients } = await E.verifiedRecipients({ members: [a.list, b.list] });
  const from = a.devices[0].keys;
  const m = await E.encryptMessage({ chatId: 'chat1', from, to: recipients, plaintext: 'hello bob' });
  assert.equal(m.keys.length, 6); assert.equal(m.device, from.id); assert.equal(m.kind, 'msg');
  for (const me of [...a.devices.map(d => d.keys), ...b.devices.map(d => d.keys), a.identity, b.identity])
    assert.equal(E.text(await E.decryptMessage({ me, msg: mine(m, me), sender: from.pub })), 'hello bob');
  const bin = await E.encryptMessage({ chatId: 'chat1', from, to: recipients, plaintext: new Uint8Array([0, 1, 2, 255]) });
  assert.deepEqual(await E.decryptMessage({ me: b.identity, msg: mine(bin, b.identity), sender: from.pub }), new Uint8Array([0, 1, 2, 255]));
  const dup = await E.encryptMessage({ chatId: 'c', from, to: [b.identity.pub, b.identity.pub], plaintext: 'x' }); assert.equal(dup.keys.length, 1);
});

test('DM tampering is caught', async () => {
  const a = await account('alice', 1), b = await account('bob', 1), eve = await account('eve', 1);
  const from = a.devices[0].keys, bob = b.devices[0].keys;
  const m = await E.encryptMessage({ chatId: 'chat1', from, to: [bob.pub, from.pub], plaintext: 'secret' });
  const ok = mine(m, bob);
  // wrong device: eve's device can't use bob's wrapped key, and gets no key of her own
  await assert.rejects(E.decryptMessage({ me: eve.devices[0].keys, msg: ok, sender: from.pub }), /Not for this device/);
  await assert.rejects(E.decryptMessage({ me: eve.devices[0].keys, msg: { ...ok, wrapped: undefined }, sender: from.pub }), /Not for this device/);
  // modified ciphertext: the signature no longer matches
  await assert.rejects(E.decryptMessage({ me: bob, msg: { ...ok, ct: flip(ok.ct) }, sender: from.pub }), /Bad signature/);
  // modified wrapped key
  await assert.rejects(E.decryptMessage({ me: bob, msg: { ...ok, wrapped: flip(ok.wrapped, 5) }, sender: from.pub }), /Not for this device/);
  // bad signature / signed by someone else / claimed sender changed
  await assert.rejects(E.decryptMessage({ me: bob, msg: { ...ok, sig: flip(ok.sig) }, sender: from.pub }), /Bad signature/);
  const forged = { ...ok, sig: await E.signMessage(eve.devices[0].keys, ok) };
  await assert.rejects(E.decryptMessage({ me: bob, msg: forged, sender: from.pub }), /Bad signature/);
  await assert.rejects(E.decryptMessage({ me: bob, msg: ok, sender: eve.devices[0].keys.pub }), /Bad signature/);
  // moved to another chat or given another id: signature (and key context) fail
  await assert.rejects(E.decryptMessage({ me: bob, msg: { ...ok, chatId: 'chat2' }, sender: from.pub }), /Bad signature/);
  await assert.rejects(E.decryptMessage({ me: bob, msg: { ...ok, id: E.newId() }, sender: from.pub }), /Bad signature/);
  // kind changed by the server: the content no longer opens
  await assert.rejects(E.decryptMessage({ me: bob, msg: { ...ok, kind: 'skey' }, sender: from.pub }), /damaged/);
  assert.ok(await E.verifyMessage(from.pub, ok)); assert.equal(await E.verifyMessage(from.pub, { ...ok, device: 'x' }), false);
});

test('group sender keys: distribute, encrypt with a counter, decrypt, rotate on removal', async () => {
  const a = await account('alice'), b = await account('bob'), c = await account('carol');
  const all = await E.verifiedRecipients({ members: [a.list, b.list, c.list] });
  const ad = a.devices[0].keys;
  let st = E.createSenderKey({ chatId: 'g1', device: ad });
  assert.equal(st.n, 0); assert.equal(st.device, ad.id);
  const dist = await E.distributeSenderKey({ state: st, from: ad, to: all.recipients });
  assert.equal(dist.kind, 'skey'); assert.equal(dist.skey.keyId, st.keyId); assert.equal(dist.keys.length, 9);
  const carolRec = await E.acceptSenderKey({ me: c.devices[1].keys, msg: mine(dist, c.devices[1].keys), sender: ad.pub });
  const bobRec = await E.acceptSenderKey({ me: b.identity, msg: mine(dist, b.identity), sender: ad.pub });
  const sent = [];
  for (const t of ['one', 'two', 'three']) { const r = await E.groupEncrypt({ state: st, from: ad, plaintext: t }); st = r.state; sent.push(r.msg); }
  assert.deepEqual(sent.map(m => m.skey.n), [0, 1, 2]); assert.equal(st.n, 3);
  for (const m of [...sent].reverse()) assert.ok(['one', 'two', 'three'].includes(E.text(await E.groupDecrypt({ record: carolRec, msg: m, sender: ad.pub })))); // any order
  assert.equal(E.text(await E.groupDecrypt({ record: bobRec, msg: sent[1], sender: ad.pub })), 'two');
  // tampering
  await assert.rejects(E.groupDecrypt({ record: carolRec, msg: { ...sent[0], ct: flip(sent[0].ct) }, sender: ad.pub }), /Bad signature/);
  await assert.rejects(E.groupDecrypt({ record: carolRec, msg: { ...sent[0], skey: { ...sent[0].skey, n: 1 } }, sender: ad.pub }), /damaged/);
  await assert.rejects(E.groupDecrypt({ record: carolRec, msg: { ...sent[0], sig: flip(sent[0].sig) }, sender: ad.pub }), /Bad signature/);
  await assert.rejects(E.groupDecrypt({ record: carolRec, msg: sent[0], sender: b.devices[0].keys.pub }), /Bad signature/);
  await assert.rejects(E.acceptSenderKey({ me: c.devices[0].keys, msg: { ...mine(dist, c.devices[0].keys), skey: { keyId: 'other' } }, sender: ad.pub }), /does not match/);
  await assert.rejects(E.acceptSenderKey({ me: c.devices[0].keys, msg: sent[0], sender: ad.pub }), /Not a sender key/);
  await assert.rejects(E.groupEncrypt({ state: st, from: b.devices[0].keys, plaintext: 'x' }), /another device/);
  // carol is removed: alice rotates and sends the new key to alice + bob only
  const rest = await E.verifiedRecipients({ members: [a.list, b.list] });
  let st2 = E.rotateSenderKey(st); assert.notEqual(st2.keyId, st.keyId); assert.notEqual(st2.seed, st.seed); assert.equal(st2.n, 0);
  const dist2 = await E.distributeSenderKey({ state: st2, from: ad, to: rest.recipients });
  assert.ok(!dist2.keys.some(k => c.list.devices.some(d => d.id === k.device) || k.device === c.identity.id));
  for (const me of [c.devices[0].keys, c.identity]) await assert.rejects(E.acceptSenderKey({ me, msg: mine(dist2, me), sender: ad.pub }), /Not for this device/);
  const { msg: after } = await E.groupEncrypt({ state: st2, from: ad, plaintext: 'after carol left' });
  await assert.rejects(E.groupDecrypt({ record: carolRec, msg: after, sender: ad.pub }), /Unknown sender key/);
  await assert.rejects(E.groupDecrypt({ record: { ...carolRec, keyId: st2.keyId }, msg: after, sender: ad.pub }), /damaged/); // her old seed is useless
  const bobRec2 = await E.acceptSenderKey({ me: b.devices[0].keys, msg: mine(dist2, b.devices[0].keys), sender: ad.pub });
  assert.equal(E.text(await E.groupDecrypt({ record: bobRec2, msg: after, sender: ad.pub })), 'after carol left');
  assert.equal(E.senderKeyExpired(st2), false); assert.ok(E.senderKeyExpired({ ...st2, n: 1000 })); assert.ok(E.senderKeyExpired({ ...st2, created: 0 }));
  await assert.rejects(E.groupDecrypt({ record: { ...bobRec2, n: 5 }, msg: after, sender: ad.pub }), /older/);
});

test('safety number: 60 digits, same both ways, changes with keys', async () => {
  const a = await E.createIdentity('alice'), b = await E.createIdentity('bob'), b2 = await E.createIdentity('bob');
  const s1 = await E.safetyNumber(a.pub, b.pub), s2 = await E.safetyNumber(b.pub, a.pub);
  assert.match(s1, /^\d{60}$/); assert.equal(s1, s2);
  assert.equal(await E.safetyNumber(JSON.parse(JSON.stringify(a.pub)), b.pub), s1, 'stable');
  assert.notEqual(await E.safetyNumber(a.pub, b2.pub), s1, 'a new key gives a new number');
  assert.equal(E.formatSafetyNumber(s1).split(' ').length, 12);
});

test('PIN backup: opens with the right PIN and server secret only', async () => {
  const id = await E.createIdentity('alice');
  const bk = await E.createPinBackup(id, '4821');
  assert.equal(bk.iter, 600000); assert.equal(E.unb64u(bk.secret).length, 32);
  assert.ok(!E.text(E.unb64u(bk.blob)).includes(JSON.stringify((await E.exportKeys(id)).ecdh.d)), 'no private key in the clear');
  assert.equal(await E.pinVerifier('4821', bk.vsalt), bk.verifier, 'the verifier can be recomputed');
  assert.notEqual(await E.pinVerifier('4822', bk.vsalt), bk.verifier);
  const back = await E.openPinBackup('4821', bk); assert.deepEqual(back.pub, id.pub);
  // the restored identity still decrypts what was sent to it
  const d = await E.createDevice(); const m = await E.encryptMessage({ chatId: 'c', from: d, to: [id.pub], plaintext: 'old message' });
  assert.equal(E.text(await E.decryptMessage({ me: back, msg: mine(m, back), sender: d.pub })), 'old message');
  await assert.rejects(E.openPinBackup('0000', bk), /Wrong PIN/);
  await assert.rejects(E.openPinBackup('4821', { ...bk, secret: E.b64u(E.randomBytes(32)) }), /Wrong PIN/, 'the PIN alone is not enough');
  await assert.rejects(E.createPinBackup(id, '12'), /4 to 64/);
  await assert.rejects(E.pinVerifier('', bk.vsalt), /4 to 64/);
  const fast = await E.createPinBackup(id, '999999', { iterations: 1000 }); assert.equal(fast.iter, 1000);
  assert.deepEqual((await E.openPinBackup('999999', fast)).pub, id.pub);
});

test('PIN lockout: ten wrong verifiers lock the backup, even with the right PIN after', async () => {
  // The lockout is enforced by the server (backend/token-server/src/messages.js pinAttempt); this replays it with the real verifiers.
  const { pinAttempt } = await import('../backend/token-server/src/messages.js');
  const id = await E.createIdentity('alice'), bk = await E.createPinBackup(id, '4821', { iterations: 1000 });
  let row = { verifier: bk.verifier, tries: 0, locked: 0 };
  for (let i = 0; i < 9; i++) { const r = pinAttempt(row, await E.pinVerifier(String(1000 + i), bk.vsalt, 1000)); assert.equal(r.ok, false); row = r.row; }
  assert.equal(row.locked, 0); assert.equal(pinAttempt(row, bk.verifier).ok, true, 'the 10th try can still be right');
  const r10 = pinAttempt(row, 'wrong'); assert.equal(r10.row.locked, 1); assert.equal(r10.triesLeft, 0);
  assert.equal(pinAttempt(r10.row, bk.verifier).ok, false, 'locked stays locked');
});

test('attachments: chunked, any size, tampering caught', async () => {
  for (const size of [0, 1, 1000, 3 * 1024 + 7]) {
    const data = E.randomBytes(size), { blob, ref } = await E.encryptAttachment(data, { chunkSize: 1024 });
    assert.equal(ref.size, size); assert.equal(blob.length, size + 16 * Math.max(1, Math.ceil(size / 1024)));
    assert.deepEqual(await E.decryptAttachment(blob, ref), data);
  }
  const big = new Uint8Array(2.5 * 1024 * 1024); for (let i = 0; i < big.length; i += 65536) big.set(E.randomBytes(Math.min(65536, big.length - i)), i);
  const enc = await E.encryptAttachment(big); assert.equal(enc.ref.cs, E.ATTACHMENT_CHUNK);
  assert.deepEqual(await E.decryptAttachment(enc.blob, enc.ref), big);
  const { blob, ref } = await E.encryptAttachment(E.randomBytes(5000), { chunkSize: 1024 });
  const bad = blob.slice(); bad[100] ^= 1;
  await assert.rejects(E.decryptAttachment(bad, ref), /damaged/);
  await assert.rejects(E.decryptAttachment(bad, { ...ref, hash: E.b64u(await E.sha256(bad)) }), /damaged/, 'caught by GCM even if the hash is replaced');
  const swapped = blob.slice(); swapped.set(blob.subarray(0, 1040), 1040); swapped.set(blob.subarray(1040, 2080), 0);
  await assert.rejects(E.decryptAttachment(swapped, { ...ref, hash: E.b64u(await E.sha256(swapped)) }), /damaged/, 'reordered chunks');
  const cut = blob.slice(0, 4 * 1040);
  await assert.rejects(E.decryptAttachment(cut, { ...ref, size: 4 * 1024, hash: E.b64u(await E.sha256(cut)) }), /damaged/, 'cut short (last chunk flag)');
  await assert.rejects(E.decryptAttachment(blob, { ...ref, k: E.b64u(E.randomBytes(32)) }), /damaged/, 'wrong key');
});

test('public channels: signed, not encrypted; a changed message or another device fails (bh-social-tg)', async () => {
  const a = await account('pc', 1), d = a.devices[0].keys, other = await E.createDevice();
  const m = await E.signPlain({ chatId: 'chan1', from: d, plaintext: JSON.stringify({ text: 'hello everyone' }) });
  assert.equal(m.plain, true); assert.equal(E.text(E.unb64u(m.ct)), '{"text":"hello everyone"}');
  assert.equal(JSON.parse(E.text(await E.openPlain({ msg: m, sender: d.pub }))).text, 'hello everyone');
  await assert.rejects(E.openPlain({ msg: { ...m, ct: E.b64u(E.utf8('{"text":"changed"}')) }, sender: d.pub }), /signature/);
  await assert.rejects(E.openPlain({ msg: m, sender: { ...other.pub, id: d.id } }), /signature/);
  await assert.rejects(E.openPlain({ msg: { ...m, chatId: 'chan2' }, sender: d.pub }), /signature/, 'bound to its chat');
});

test('sealForSelf: only the same identity opens it (chat folders, bh-social-tg)', async () => {
  const a = await E.createIdentity('me'), b = await E.createIdentity('you');
  const blob = await E.sealForSelf(a, { folders: [{ name: 'Studio', chats: ['c1'] }] });
  assert.deepEqual(await E.openForSelf(a, blob), { folders: [{ name: 'Studio', chats: ['c1'] }] });
  const restored = await E.importKeys(await E.exportKeys(a), { extractable: true });
  assert.equal((await E.openForSelf(restored, blob)).folders[0].name, 'Studio', 'a device restored from the PIN backup opens it');
  await assert.rejects(E.openForSelf(b, blob), /Damaged/); await assert.rejects(E.openForSelf(a, flip(blob)), /Damaged/);
  assert.ok(!/Studio/.test(E.text(E.unb64u(blob))));
});
