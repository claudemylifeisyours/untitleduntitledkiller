// Songs that exist only on the user's computer (phone/web app src/mobile.js and desktop index.html):
// the "Only on <computer>. Not in your cloud." message, "Get cloud storage" instead of "Request from computer" when the cloud is full,
// and no offline saving of songs that only play through the computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mobilePage } from '../src/mobile.js';

const web = [...mobilePage({ apiKey: 'x', authDomain: 'x', projectId: 'demo' }).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0];
const desk = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
const fn = (src, name) => { const a = src.indexOf('function ' + name + '('); assert.ok(a > 0, name); let d = 0; for (let j = src.indexOf('{', a); j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) return src.slice(a, j + 1); } };
const load = (HUB, st) => new Function('HUB', 'st', fn(web, 'onlyOnMsg') + '\n' + fn(web, 'cloudFullNow') + '\nreturn { onlyOnMsg, cloudFullNow };')(HUB, st);

test('message names the computer, else says your computer', () => {
  const dev = o => Object.assign({ kind: 'desktop', online: true, lastSeen: 1 }, o);
  assert.equal(load({ snap: { devices: [dev({ name: 'Studio PC' })] } }, {}).onlyOnMsg(), 'Only on Studio PC. Not in your cloud.');
  assert.equal(load({ snap: { devices: [dev({ name: 'Old Mac', online: false }), dev({ name: 'Studio PC' })] } }, {}).onlyOnMsg(), 'Only on Studio PC. Not in your cloud.', 'online first');
  assert.equal(load({ snap: { devices: [dev({ name: 'Me', self: true })] } }, {}).onlyOnMsg(), 'Only on your computer. Not in your cloud.');
  assert.equal(load({ snap: null }, {}).onlyOnMsg(), 'Only on your computer. Not in your cloud.');
  assert.doesNotMatch(load({ snap: null }, {}).onlyOnMsg(), /download/i);
});

test('cloud full: bytes at the limit, or uploads ended', () => {
  const f = i => load({}, { cinfo: i }).cloudFullNow();
  assert.equal(f(undefined), false);
  assert.equal(f({ bytes: 1, limit: 5e9, canUpload: true }), false);
  assert.equal(f({ bytes: 5e9, limit: 5e9, canUpload: true }), true);
  assert.equal(f({ bytes: 1, limit: 5e9, canUpload: false }), true);
});

test('web page: no stale wording, full cloud shows Get cloud storage, offline saving only for cloud songs', () => {
  assert.doesNotMatch(web, /have not been uploaded to the cloud|are on your computer only/);
  assert.equal((web.match(/id="getcs">Get cloud storage/g) || []).length, 2, 'both project pages');
  assert.match(web, /T = \(T \|\| colTracks\(c\)\)\.filter\(t => \(st\.have \|\| \{\}\)\[tkey\(t\)\] !== false\)/, 'relayed songs are never saved');
  /* owner: project rows have no download key any more; offline saving is the page key and the song menu */
  assert.match(web, /if \(cloudFullNow\(\)\) return getStorageSheet\(\)/, 'a stale Request from computer button is stopped too');
  assert.match(web, /plays first/, 'the partial-play note still exists');
});

test('desktop page: a full cloud is marked and stops; no request is written', () => {
  const a = desk.indexOf('if (cloudIsFull()) { Reflect.deleteProperty(c, \'dlWant\')'), b = desk.indexOf('c.dlWant = Date.now()', a);
  assert.ok(a > 0 && b > a, 'full check comes before the request is written');
  assert.match(desk, /if \(full\) col\(id\)\.cloudFull = Date\.now\(\)/);
  const line = desk.match(/const cloudIsFull = .*?\}; (?=\/\*)/)[0];
  const run = info => new Function('S', line + '\nreturn cloudIsFull();')({ cloud: { info } });
  assert.equal(run({ bytes: 5e9, limit: 5e9 }), true);
  assert.equal(run({ bytes: 1, limit: 5e9 }), false);
  assert.equal(run({ canUpload: false }), true);
});
