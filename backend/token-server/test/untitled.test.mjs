// bh-zipimp: reading an Untitled project page (src/untitled.js). untitled.stream could not be reached when this was written, so these
// pages are made up in the shapes such a page could take (Next.js __NEXT_DATA__, the app-router stream, window state, JSON-LD,
// og: tags). The parser is tested against these, not against the live site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUntitled, utUrl, publicHttps, unent } from '../src/untitled.js';

const PAGE = 'https://untitled.stream/library/project/abc123';
const doc = (head, body = '') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
const titles = r => r.tracks.map(t => t.n + ' ' + t.title);

test('links: only https untitled.stream', () => {
  assert.equal(utUrl('https://untitled.stream/library/project/abc'), 'https://untitled.stream/library/project/abc');
  assert.equal(utUrl('  untitled.stream/library/project/abc#x '), 'https://untitled.stream/library/project/abc', 'pasted without https://');
  assert.equal(utUrl('https://www.untitled.stream/library/project/abc'), 'https://www.untitled.stream/library/project/abc');
  for (const bad of ['http://untitled.stream/library/project/abc', 'https://evil.com/library/project/abc', 'https://untitled.stream.evil.com/x', 'https://evil.com/?u=https://untitled.stream/', 'https://user:pw@untitled.stream/x',
    'https://untitled.stream:8443/x', 'file:///etc/passwd', 'javascript:alert(1)', 'ftp://untitled.stream/x', '', null, 'x'.repeat(3000)]) assert.equal(utUrl(bad), null, String(bad).slice(0, 60));
});

test('cover addresses: public https only', () => {
  assert.equal(publicHttps('https://cdn.untitled.stream/c/1.jpg'), 'https://cdn.untitled.stream/c/1.jpg');
  assert.equal(publicHttps('/og/1.png', PAGE), 'https://untitled.stream/og/1.png', 'relative to the page');
  assert.equal(publicHttps('//images.example-cdn.net/a.jpg', PAGE), 'https://images.example-cdn.net/a.jpg');
  for (const bad of ['http://cdn.untitled.stream/c.jpg', 'https://127.0.0.1/a.jpg', 'https://10.0.0.5/a.jpg', 'https://[::1]/a.jpg', 'https://localhost/a.jpg', 'https://metadata.google.internal/a',
    'https://169.254.169.254/latest', 'https://intranet/a.jpg', 'https://printer.local/a.jpg', 'https://a:b@cdn.com/a.jpg', 'https://cdn.com:8080/a.jpg', 'data:image/png;base64,AAAA']) assert.equal(publicHttps(bad), null, bad);
});

test('__NEXT_DATA__: the project, ordered by position, the related list ignored', () => {
  const data = { props: { pageProps: { related: [{ title: 'Another project', cover: 'https://cdn.untitled.stream/x.jpg' }, { title: 'And another' }],
    project: { id: 'p1', title: 'Night Drive', artist: { name: 'Sxteen Ways' }, cover_url: 'https://cdn.untitled.stream/covers/p1.jpg',
      tracks: [{ position: 2, title: 'Second.mp3', duration: 120 }, { position: 1, title: 'First Song', duration: 98 }, { position: 3, title: 'Third (feat. Someone)', duration: 200 }] } } } };
  const r = parseUntitled(doc(`<meta property="og:title" content="Something else"><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`), PAGE);
  assert.equal(r.via, 'json'); assert.equal(r.title, 'Night Drive'); assert.equal(r.artist, 'Sxteen Ways'); assert.equal(r.cover, 'https://cdn.untitled.stream/covers/p1.jpg');
  assert.deepEqual(titles(r), ['1 First Song', '2 Second', '3 Third (feat. Someone)']);
});

test('the Next.js app-router stream (self.__next_f), split over several pushes', () => {
  const payload = '0:["$","div",null,{"children":"hi"}]\n5:' + JSON.stringify({ project: { name: 'Tape One', user: { username: 'mxlo' }, artwork: { url: 'https://files.untitled.stream/a/1.png' }, songs: [{ track: { name: 'Intro' } }, { track: { name: 'Outro' } }] } }) + '\n';
  const a = payload.slice(0, 40), b = payload.slice(40);
  const r = parseUntitled(doc('', `<script>self.__next_f.push([1,${JSON.stringify(a)}])</script><script>self.__next_f.push([1,${JSON.stringify(b)}])</script>`), PAGE);
  assert.equal(r.title, 'Tape One'); assert.equal(r.artist, 'mxlo'); assert.equal(r.cover, 'https://files.untitled.stream/a/1.png');
  assert.deepEqual(titles(r), ['1 Intro', '2 Outro']);
});

test('window state object', () => {
  const st = { page: { data: { title: 'Loose Ends', artist_name: 'June', image: 'https://cdn.untitled.stream/le.webp', items: [{ name: '01 Alpha.wav', n: 1 }, { name: '02 Beta.wav', n: 2 }] } } };
  const r = parseUntitled(doc('', `<script>window.__INITIAL_STATE__ = ${JSON.stringify(st)};</script>`), PAGE);
  assert.equal(r.title, 'Loose Ends'); assert.equal(r.artist, 'June'); assert.deepEqual(titles(r), ['1 01 Alpha', '2 02 Beta']);
});

test('JSON-LD MusicAlbum with an ItemList of tracks', () => {
  const ld = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage', name: 'x' }, { '@type': 'MusicAlbum', name: 'Blue Hour', byArtist: [{ '@type': 'MusicGroup', name: 'Ana' }, { name: 'Bo' }], image: ['https://cdn.untitled.stream/bh.jpg'],
    track: { '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', position: 2, item: { '@type': 'MusicRecording', name: 'Two' } }, { '@type': 'ListItem', position: 1, item: { '@type': 'MusicRecording', name: 'One' } }] } }] };
  const r = parseUntitled(doc(`<script type="application/ld+json">${JSON.stringify(ld)}</script><meta property="og:image" content="https://cdn.untitled.stream/og.jpg">`), PAGE);
  assert.equal(r.via, 'jsonld'); assert.equal(r.title, 'Blue Hour'); assert.equal(r.artist, 'Ana, Bo'); assert.equal(r.cover, 'https://cdn.untitled.stream/bh.jpg'); assert.deepEqual(titles(r), ['1 One', '2 Two']);
});

test('JSON-LD MusicPlaylist with a plain track array', () => {
  const ld = { '@type': 'MusicPlaylist', name: 'Demos', track: [{ '@type': 'MusicRecording', name: 'A' }, { '@type': 'MusicRecording', name: 'B' }] };
  const r = parseUntitled(doc(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`), PAGE);
  assert.deepEqual(titles(r), ['1 A', '2 B']); assert.equal(r.cover, '');
});

test('og: tags only: title, artist from "by", relative image, entities', () => {
  const r = parseUntitled(doc(`<title>ignored</title><meta property="og:title" content="Rock &amp; Roll &#8211; Live by Jo&#39;s Band | Untitled"><meta property="og:image" content="/og/p1.png?v=2&amp;s=1">`), PAGE);
  assert.equal(r.via, 'og'); assert.equal(r.title, 'Rock & Roll – Live'); assert.equal(r.artist, "Jo's Band"); assert.equal(r.cover, 'https://untitled.stream/og/p1.png?v=2&s=1'); assert.deepEqual(r.tracks, []);
});

test('embedded JSON fills in from og: when it lacks a cover', () => {
  const data = { props: { project: { title: 'X', tracks: [{ title: 'a' }, { title: 'b' }] } } };
  const r = parseUntitled(doc(`<meta property="og:image" content="https://cdn.untitled.stream/x.jpg"><meta name="twitter:title" content="X by Y"><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`), PAGE);
  assert.equal(r.cover, 'https://cdn.untitled.stream/x.jpg'); assert.equal(r.artist, 'Y'); assert.deepEqual(titles(r), ['1 a', '2 b']);
});

test('a cover that points inside a network is dropped', () => {
  const r = parseUntitled(doc('<meta property="og:title" content="X"><meta property="og:image" content="https://127.0.0.1/admin.png">'), PAGE);
  assert.equal(r.title, 'X'); assert.equal(r.cover, '');
});

test('nothing to read', () => {
  assert.equal(parseUntitled(doc('<title></title>'), PAGE), null);
  assert.equal(parseUntitled('', PAGE), null);
  assert.equal(parseUntitled(doc('', '<script id="__NEXT_DATA__" type="application/json">{not json</script>'), PAGE), null);
});

test('entities', () => { assert.equal(unent('a &amp; b &lt;3 &#x1F3B5; &bogus; &#99999999;'), 'a & b <3 🎵 &bogus; &#99999999;'); });
