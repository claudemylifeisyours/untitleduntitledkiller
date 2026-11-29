// bh-zipimp: Match to an Untitled link matches songs by title in two pages, the desktop page (index.html) and the web app
// (src/mobile.js, inside a template literal). These checks run both copies on the same titles, so they stay the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mobilePage } from '../src/mobile.js';

const block = (src, name) => { const a = src.indexOf('const utFold = '), b = src.indexOf('return { map, extra:', a), e = src.indexOf('\n}', b);
  assert.ok(a > 0 && b > a && e > b, name + ' has the Untitled matching block'); return src.slice(a, e + 2); };
const load = src => new Function('colTracks', 'dispTitle', block(src, 'page') + '\nreturn { utK1, utK2, utK3, utMatch };')(c => c.songs, t => t.title + (t.feat ? ' (feat. ' + t.feat + ')' : ''));
const desk = load(readFileSync(new URL('../../../index.html', import.meta.url), 'utf8'));
const web = load([...mobilePage({ apiKey: 'x', authDomain: 'x', projectId: 'demo' }).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0]);

const SONGS = ['Intro', 'Second Song', 'Third', 'Bonus One', 'Bonus Two', 'Bonus Three', 'Café del Mar', "Don't Stop", '7 rings', 'Rock & Roll'].map((title, i) => ({ id: 't' + i, title }));
const UT = ['Third (v2)', 'intro', 'Bonus One - master', 'SECOND SONG feat. Guest', 'Not On This Project', 'Bonus Twoo', 'CAFE DEL MAR [Final Mix]', 'dont stop (prod. Someone)', '7 Rings', 'Rock and Roll_v3', '01 - Bonus Three.wav'].map((title, i) => ({ n: i + 1, title }));

test('both pages match the same way', () => {
  const a = desk.utMatch({ songs: SONGS }, UT), b = web.utMatch({ songs: SONGS }, UT);
  assert.deepEqual(a, b);
});

test('matching ignores case, punctuation, accents, feat. parts, version tags and track numbers', () => {
  const r = desk.utMatch({ songs: SONGS }, UT), by = Object.fromEntries(r.map.map(m => [m.title, m.tid && SONGS.find(s => s.id === m.tid).title + (m.close ? ' ~' : '')]));
  assert.deepEqual(by, { 'Third (v2)': 'Third', intro: 'Intro', 'Bonus One - master': 'Bonus One', 'SECOND SONG feat. Guest': 'Second Song', 'Not On This Project': null, 'Bonus Twoo': 'Bonus Two ~',
    'CAFE DEL MAR [Final Mix]': 'Café del Mar', 'dont stop (prod. Someone)': "Don't Stop", '7 Rings': '7 rings', 'Rock and Roll_v3': 'Rock & Roll', '01 - Bonus Three.wav': 'Bonus Three' });
  assert.deepEqual(r.extra, []);
});

test('a song is matched once; leftovers on either side stay unmatched', () => {
  const r = web.utMatch({ songs: [{ id: 'a', title: 'Same' }, { id: 'b', title: 'Other thing' }] }, [{ n: 1, title: 'same' }, { n: 2, title: 'Same (demo)' }]);
  assert.deepEqual(r.map.map(m => m.tid), ['a', null]); assert.deepEqual(r.extra, ['b']);
});

test('keys', () => {
  for (const K of [desk, web]) {
    assert.equal(K.utK1('Song (feat. A & B)'), 'song'); assert.equal(K.utK1('Song ft. A'), 'song'); assert.equal(K.utK2('Song (Final Master v3)'), 'song');
    assert.equal(K.utK2('03. Song - v2'), 'song'); assert.equal(K.utK2('Song (Remix)'), 'song remix', 'a remix is a different song'); assert.equal(K.utK3('So ng'), 'song');
  }
});
