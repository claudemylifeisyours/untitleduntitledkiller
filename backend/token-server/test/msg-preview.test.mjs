// Songs in Messages (owner, Dec 7): the web app's preview text is the one iOS and the desktop send ("Preview · title · artist" and the Store
// link), a received preview of an owned album finds the whole song by release id and title, and a share link shows as a card without the address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mobilePage } from '../src/mobile.js';

const src = [...mobilePage({ apiKey: 'x', authDomain: 'x', projectId: 'demo' }).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0];
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a > 0 && b > a, from); return src.slice(a, b); };
const code = cut('const WM_PREV_S', 'function wmOwnedFullHTML');
const mk = st => new Function('st', 'WM', 'location', 'apiM', 'esc', 'wi', code + '\nreturn { WM_PREV_S, wmPreviewText, wmOwnedFull, WM_SHARE, wmWav };')(st, {}, { origin: 'https://api.example' }, async () => ({}), x => x, () => '');

const st = { cloud: { cols: [{ id: 'c1', srvTok: { rel: 'rel_movie', sealed: false }, tracks: ['t1', 't2'] }], tracks: [{ id: 't1', title: 'Opening' }, { id: 't2', title: 'Second Song' }] } };
const W = mk(st);

test('the preview is 30 seconds and its text matches iOS and the desktop', () => {
  assert.equal(W.WM_PREV_S, 30);
  assert.equal(W.wmPreviewText('Opening', 'Luna Park', 'rel_movie'), 'Preview · Opening · Luna Park\nhttps://api.example/app#/album/rel_movie');
  assert.equal(W.wmPreviewText('Opening', '', 'rel_movie'), 'Preview · Opening\nhttps://api.example/app#/album/rel_movie');
});

test('the WAV of a preview holds exactly the 30 seconds asked for', async () => {
  const sr = 8000, n = 30 * sr, buf = { numberOfChannels: 1, sampleRate: sr, getChannelData: () => new Float32Array(100 * sr) };
  const blob = W.wmWav(buf, 45 * sr, n), dv = new DataView(await blob.arrayBuffer());
  assert.equal(dv.getUint32(40, true) / 2 / sr, 30);
});

test('a received preview of an album you own finds the whole song by release id and title', () => {
  const t = W.wmPreviewText('Second Song', 'Luna Park', 'rel_movie');
  assert.equal(W.wmOwnedFull(t).t.id, 't2');
  assert.equal(W.wmOwnedFull(W.wmPreviewText('Second Song', 'X', 'rel_other')), null);
  assert.equal(W.wmOwnedFull(W.wmPreviewText('Not There', 'X', 'rel_movie')), null);
  assert.equal(W.wmOwnedFull('Opening · Luna Park\nhttps://x/s/abcdefghij12'), null);
});

test('a share link is found and taken out of the text', () => {
  const t = 'Sketch · Me\nhttps://x.example/s/abcdefghij12';
  assert.equal(t.match(W.WM_SHARE)[1], 'abcdefghij12');
  assert.equal(t.replace(W.WM_SHARE, '').trim(), 'Sketch · Me');
});
