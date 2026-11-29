// node --test desktop/test/untitled-win.test.js : the Untitled window's link checks and the support file (desktop/untitled-win.js)
const test = require('node:test'), assert = require('node:assert');
const U = require('../untitled-win')._test;

test('links: https untitled.stream only', () => {
  assert.equal(U.utUrl('untitled.stream/library/project/abc#x'), 'https://untitled.stream/library/project/abc');
  assert.equal(U.utUrl('https://www.untitled.stream/library/project/abc'), 'https://www.untitled.stream/library/project/abc');
  for (const bad of ['http://untitled.stream/x', 'https://untitled.stream.evil.com/x', 'https://evil.com/?u=https://untitled.stream/', 'https://a:b@untitled.stream/x', 'https://untitled.stream:8443/x', 'file:///etc/passwd', 'javascript:alert(1)', '', null])
    assert.equal(U.utUrl(bad), null, String(bad));
});
test('the window only goes to Untitled and sign-in services', () => {
  for (const ok of ['https://untitled.stream/library', 'https://api.untitled.stream/x', 'https://accounts.google.com/o/oauth2', 'https://appleid.apple.com/auth', 'https://x.firebaseapp.com/__/auth/handler']) assert.equal(U.navOk(ok), true, ok);
  for (const bad of ['http://untitled.stream/', 'https://evil.com/', 'https://untitled.stream.evil.com/', 'https://accounts.google.com.evil.com/', 'file:///c:/x', 'https://127.0.0.1/']) assert.equal(U.navOk(bad), false, bad);
});
test('cover addresses: public https only', () => {
  assert.equal(U.coverOk('https://cdn.untitled.stream/c.jpg'), true);
  for (const bad of ['http://cdn.untitled.stream/c.jpg', 'https://127.0.0.1/c.jpg', 'https://localhost/c.jpg', 'https://printer.local/c.jpg', 'https://[::1]/c.jpg', 'https://a:b@cdn.com/c.jpg']) assert.equal(U.coverOk(bad), false, bad);
});
test('addresses lose their queries; the support file keeps titles only', () => {
  assert.equal(U.noQuery('https://api.untitled.stream/v1/p/abc?token=secret#h'), 'https://api.untitled.stream/v1/p/abc');
  const me = { name: 'Owner Person', email: 'owner@example.com', display_name: 'Owner P' };
  const d = U.details({ page: 'https://untitled.stream/library/project/abc?x=1', phase: 'found', res: { title: 'Night Drive', artist: 'Owner Person', tracks: [{ n: 1, title: 'One' }], cover: 'https://cdn.untitled.stream/c.jpg?sig=1', via: 'api' },
    dom: { title: 'Night Drive | Untitled', ogTitle: '', h1: 'Night Drive', ogImage: '', imgs: [], rows: [{ s: 9, n: 1, sig: 'LI.row|', dur: 1, titles: ['One'] }], scripts: [] },
    cap: [{ url: 'https://api.untitled.stream/v1/projects/abc?token=t', status: 200, mime: 'application/json', json: { project: { title: 'Night Drive', notes: 'private', owner: me, tracks: [{ title: 'One', url: 'https://x/a.mp3?sig=s' }], 'owner@example.com': { name: 'x' } }, user: me } }] }, 'https://untitled.stream/library/project/abc');
  const txt = JSON.stringify(d);
  assert.doesNotMatch(txt, /owner@example|Owner P|private|token|sig=|\?/);
  const k = d.responses[0].keys;
  assert.equal(k.project.title, 'string: Night Drive'); assert.equal(k.project.notes, 'string'); assert.equal(k.project.owner.name, 'string'); assert.equal(k.user.name, 'string');
  assert.deepEqual(k.project.tracks.titles, ['One']); assert.equal(k.project.tracks.of.url, 'string');
  assert.equal(d.responses[0].url, 'https://api.untitled.stream/v1/projects/abc');
});
