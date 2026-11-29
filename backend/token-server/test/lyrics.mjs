// Songwriting (src/lyrics.js, migration 030): the worker in Miniflare with the LyricRoom Durable Object. Real clients (shared/lyrics.js) edit one sheet
// over WebSockets and over plain HTTP: at once, offline and merged back, with view/comment/edit access, comments, suggestions, versions, presence,
// voice memos, reports and takedown. Run: node test/lyrics.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { LyricDoc } from '../../../shared/lyrics.js';
import { checkOp, projectLyricsRole, lyricsAccess, COLLAB_LEVEL_TO_ROLE } from '../src/lyrics.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', LYRICS: 'LyricRoom' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
for (const u of ['alice', 'bob', 'carol', 'dave', 'erin']) await db.prepare('INSERT INTO profiles (uid, handle, name, joined, updated) VALUES (?, ?, ?, 0, 0)').bind(u, u, u[0].toUpperCase() + u.slice(1)).run();

let fails = 0, n = 0; const ok = (name, v, extra) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 700)); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await wait(20); } return false; };
const api = async (as, path, { method, body, raw, headers = {} } = {}) => {
  const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), ...(raw === undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; return { s: r.status, j: ct.includes('json') ? await r.json() : await r.text(), h: r.headers };
};
const U = n => n + ':' + n + '@example.com', A = U('alice'), B = U('bob'), C = U('carol'), D = U('dave'), E = U('erin'), ADMIN = 'adm:admin@example.com';

/* a real client: a LyricDoc, a WebSocket and an outbox, as the phone and desktop pages use them */
let siteN = 0;
class Peer {
  constructor(as, id) { this.as = as; this.id = id; this.site = 'p' + (++siteN) + 'x'; this.doc = new LyricDoc(this.site); this.ws = null; this.got = []; this.errors = []; this.peers = new Map(); this.role = null; this.kicked = null; this.acks = 0; }
  async connect(offlineState) {
    const t = await api(this.as, `/v1/lyrics/${this.id}/ws-ticket`, { body: {} }); if (t.s !== 200) { this.status = t.s; return false; }
    const r = await mf.dispatchFetch('http://x' + t.j.url, { headers: { upgrade: 'websocket' } }); if (r.status !== 101) { this.status = r.status; return false; }
    this.ws = r.webSocket; this.ws.accept(); this.ws.addEventListener('message', e => this.on(JSON.parse(e.data))); this.ws.addEventListener('close', () => { this.closed = true; });
    this.ws.send(JSON.stringify({ t: 'join', site: this.site, state: offlineState ? this.doc.toJSON() : undefined })); return until(() => this.role !== null);
  }
  on(m) { this.got.push(m);
    if (m.t === 'hello') { this.doc.merge(m.state); this.role = m.role; this.you = m.you; this.hello = m; for (const p of m.peers) this.peers.set(p.site, p); }
    else if (m.t === 'ops') this.doc.applyAll(m.ops); else if (m.t === 'pr') this.peers.set(m.site, m); else if (m.t === 'left') this.peers.delete(m.site);
    else if (m.t === 'error') this.errors.push(m); else if (m.t === 'ack') this.acks++; else if (m.t === 'kick') this.kicked = m.reason; else if (m.t === 'role') this.role = m.role; }
  edit(fn, send = true) { const ops = fn(this.doc); if (send && this.ws && !this.closed) this.ws.send(JSON.stringify({ t: 'ops', ops, ref: 'r' })); return ops; }
  send(m) { this.ws.send(JSON.stringify(m)); }
  close() { try { this.ws.close(1000, 'bye'); } catch (e) { } }
  txt(k = 's:' + this.sec) { return this.doc.text(k); }
}

/* ---------- signed out, strangers, switch ---------- */
ok('signed out: list is refused', (await api(null, '/v1/lyrics')).s === 401);
ok('signed out: create is refused', (await api(null, '/v1/lyrics', { body: {} })).s === 401);
ok('signed out: a socket without a ticket is refused', (await mf.dispatchFetch('http://x/v1/lyrics/abcdefghijklmn/ws', { headers: { upgrade: 'websocket' } })).status === 401);

/* ---------- create, list, link to a song ---------- */
const c1 = await api(A, '/v1/lyrics', { body: { title: 'Night Drive', folder: 'Singles', tags: ['Dark', 'dark', 'club'], text: 'first line\nsecond line' } });
const ID = c1.j.doc && c1.j.doc.id;
ok('create: a sheet with a first section and the text', c1.s === 200 && /^[a-z0-9]{14}$/.test(ID) && c1.j.doc.role === 'owner' && c1.j.doc.title === 'Night Drive' && c1.j.doc.tags.join() === 'dark,club' && c1.j.doc.preview.startsWith('first line'), c1);
const full = await api(A, '/v1/lyrics/' + ID); const seed = LyricDoc.from(full.j.state, 'x'); const SEC = seed.sections()[0].id;
ok('open: owner gets the document and the live seq', full.s === 200 && seed.sections().length === 1 && seed.text('s:' + SEC) === 'first line\nsecond line' && full.j.role === 'owner', full.j);
ok('sec: a stranger sees nothing, and the same as a sheet that does not exist', (await api(B, '/v1/lyrics/' + ID)).s === 404 && (await api(B, '/v1/lyrics/zzzzzzzzzzzzzz')).s === 404);
ok('sec: a stranger cannot get a socket ticket, share, delete or save a version', (await api(B, `/v1/lyrics/${ID}/ws-ticket`, { body: {} })).s === 404 && (await api(B, `/v1/lyrics/${ID}/shares`, { body: { who: '@carol', role: 'view' } })).s === 404 && (await api(B, '/v1/lyrics/' + ID, { method: 'DELETE' })).s === 404 && (await api(B, `/v1/lyrics/${ID}/versions`, { body: { name: 'x' } })).s === 404);
const fs1 = await api(A, '/v1/lyrics/for-song', { body: { song: 't-100', project: 'p-9', title: 'Night Drive (lyrics)' } }), fs2 = await api(A, '/v1/lyrics/for-song', { body: { song: 't-100', project: 'p-9' } }), fs3 = await api(A, '/v1/lyrics/for-song', { body: { song: 't-100', version: 'v2' } });
ok('for-song: made once, then found; another version is another sheet', fs1.j.created === true && fs2.j.created === false && fs2.j.doc.id === fs1.j.doc.id && fs3.j.created === true && fs3.j.doc.id !== fs1.j.doc.id && fs1.j.doc.project === 'p-9' && fs1.j.doc.song === 't-100', [fs1.j, fs2.j]);
ok('for-song: a bad song id is refused', (await api(A, '/v1/lyrics/for-song', { body: { song: '../x' } })).s === 400);
const l1 = await api(A, '/v1/lyrics?song=t-100'), l2 = await api(A, '/v1/lyrics?q=night'), l3 = await api(A, '/v1/lyrics?folder=Singles');
ok('list: by song, by search and by folder; nothing but a short preview', l1.j.docs.length === 2 && l2.j.docs.length === 2 && l2.j.docs.some(d => d.id === ID) && l3.j.docs.length === 1 && l3.j.folders.join() === 'Singles' && !('state' in l1.j.docs[0]), [l1.j, l3.j]);
ok('list: nobody else sees these', (await api(B, '/v1/lyrics')).j.docs.length === 0);
const mv = await api(A, `/v1/lyrics/${ID}/meta`, { body: { title: 'Night Drive v2', project: 'p-9', song: 't-200', version: 'v1', folder: '', tags: ['x'] } });
ok('meta: owner assigns the sheet to a project and song', mv.s === 200 && mv.j.doc.song === 't-200' && mv.j.doc.project === 'p-9' && mv.j.doc.title === 'Night Drive v2' && mv.j.doc.folder === '', mv.j);
ok('meta: a bad project id is cleared, not stored', (await api(A, `/v1/lyrics/${ID}/meta`, { body: { project: '<script>' } })).j.doc.project === '');
await api(A, `/v1/lyrics/${ID}/meta`, { body: { project: 'p-9', song: 't-100', version: '', title: 'Night Drive' } });

/* ---------- sharing and access ---------- */
ok('share: only an existing @name, and a real role', (await api(A, `/v1/lyrics/${ID}/shares`, { body: { who: '@nobody', role: 'edit' } })).s === 404 && (await api(A, `/v1/lyrics/${ID}/shares`, { body: { who: '@bob', role: 'admin' } })).s === 400);
for (const [who, role] of [['bob', 'edit'], ['carol', 'comment'], ['dave', 'view']]) ok('share: ' + who + ' gets ' + role, (await api(A, `/v1/lyrics/${ID}/shares`, { body: { who: '@' + who, role } })).s === 200);
ok('share: it shows in their list with their role and the owner', (await api(B, '/v1/lyrics')).j.docs[0].role === 'edit' && (await api(C, '/v1/lyrics')).j.docs[0].ownerHandle === 'alice');
ok('share: the list of shares is owner only', (await api(A, `/v1/lyrics/${ID}/shares`)).j.shares.length === 3 && (await api(B, `/v1/lyrics/${ID}/shares`)).s === 403);
ok('share: editors cannot share, delete, change meta or the link', (await api(B, `/v1/lyrics/${ID}/shares`, { body: { who: '@erin', role: 'edit' } })).s === 403 && (await api(B, '/v1/lyrics/' + ID, { method: 'DELETE' })).s === 403 && (await api(B, `/v1/lyrics/${ID}/meta`, { body: { title: 'hijack' } })).s === 403 && (await api(B, `/v1/lyrics/${ID}/link`, { body: { role: 'edit' } })).s === 403);
ok('hook: Lyrics & notes levels map to access, and the project hook is there for group projects', COLLAB_LEVEL_TO_ROLE.contribute === 'comment' && COLLAB_LEVEL_TO_ROLE.hidden === null && (await projectLyricsRole({}, { project: 'p' }, 'u')) === null && typeof lyricsAccess === 'function');

/* ---------- two clients at once ---------- */
const pa = new Peer(A, ID), pb = new Peer(B, ID); pa.sec = pb.sec = SEC;
ok('live: owner and editor connect and get their access', await pa.connect() && await pb.connect() && pa.role === 'owner' && pb.role === 'edit' && pa.txt() === 'first line\nsecond line', [pa.status, pb.status]);
ok('live: hello carries a colour and the name, and the peers', pa.you.name === 'Alice' && /^#/.test(pa.you.color) && pb.hello.peers.length === 1 && pb.hello.peers[0].name === 'Alice');
pa.edit(d => d.insert('s:' + SEC, 10, ' ONE')); pb.edit(d => d.insert('s:' + SEC, 10, ' TWO')); // the same spot, at the same moment
ok('live: two people typing at the same place both converge', await until(() => pa.txt() === pb.txt() && /ONE/.test(pa.txt()) && /TWO/.test(pa.txt())), [pa.txt(), pb.txt()]);
for (let i = 0; i < 20; i++) { pa.edit(d => d.insert('s:' + SEC, 0, 'a' + i)); pb.edit(d => d.insert('s:' + SEC, d.text('s:' + SEC).length, 'b' + i)); if (i % 3 === 0) pb.edit(d => d.remove('s:' + SEC, 2, 1)); }
ok('live: a burst of typing and deleting from both ends converges', await until(() => pa.txt() === pb.txt() && pa.acks >= 20 && pb.acks >= 20 && pa.doc.pending.length === 0), [pa.txt().length, pb.txt().length]);
const srv = LyricDoc.from((await api(A, '/v1/lyrics/' + ID)).j.state, 'x'); ok('live: the server holds the same text', srv.text('s:' + SEC) === pa.txt());
pa.edit(d => d.addSection('Chorus', SEC, 'chor01').ops); await until(() => pb.doc.sections().length === 2); pb.edit(d => d.renameSection('chor01', 'Hook')); pb.edit(d => d.insert('s:chor01', 0, 'sing it loud'));
ok('live: sections add, rename and carry text across', await until(() => pa.doc.sections()[1].name === 'Hook' && pa.doc.text('s:chor01') === 'sing it loud'));
pa.edit(d => d.moveSection('chor01', '')); ok('live: reordering sections reaches the other client', await until(() => pb.doc.sections()[0].id === 'chor01'));

/* ---------- presence ---------- */
pb.send({ t: 'pr', k: 's:' + SEC, a: pb.doc.idAt('s:' + SEC, 3), b: pb.doc.idAt('s:' + SEC, 7) });
ok('presence: the other cursor arrives with name, colour and where', await until(() => { const p = pa.peers.get(pb.site); return p && p.name === 'Bob' && /^#/.test(p.color) && p.k === 's:' + SEC && /@/.test(p.a) && /@/.test(p.b); }), [...pa.peers.values()]);
pb.send({ t: 'pr', k: 'evil', a: '<x>', b: '' }); await wait(100); ok('presence: junk is cleaned, not passed on', ![...pa.peers.values()].some(p => p.k === 'evil' || p.a === '<x>'));

/* ---------- permissions ---------- */
const pc = new Peer(C, ID), pd = new Peer(D, ID); pc.sec = pd.sec = SEC; await pc.connect(); await pd.connect(); await wait(100);
const before = pa.txt(); pd.edit(d => d.insert('s:' + SEC, 0, 'VIEWER'), true); pc.edit(d => d.insert('s:' + SEC, 0, 'COMMENTER'), true); await wait(200);
ok('perm: a viewer and a commenter cannot change the text, and are told', pa.txt() === before && pd.errors.length > 0 && pc.errors.length > 0 && /only view/.test(pd.errors[0].error) && /comment and suggest/.test(pc.errors[0].error), [pd.errors, pc.errors]);

pd.doc.site = 'dd'; pc.doc.site = 'cc'; pd.edit(d => d.set('sn:' + SEC, 'Nope')); pc.edit(d => d.set('sn:' + SEC, 'Nope')); pc.edit(d => d.set('gs:abcd', { st: 'accepted' })); pc.edit(d => d.set('info', { mood: 'x' })); await wait(150);
ok('perm: no renaming, no suggestion status, no info for them', pa.doc.sections().find(s => s.id === SEC).name !== 'Nope' && pa.doc.get('info') === undefined && pa.doc.get('gs:abcd') === undefined);
const pa0 = pa.doc.sections().length; pc.edit(d => d.addSection('Evil', null, 'evl001').ops); await wait(100); ok('perm: a commenter cannot add a section', pa.doc.sections().length === pa0);
/* the commenter's local copy has diverged (its own rejected edits): a fresh view of the sheet for the next checks */
for (const p of [pc, pd]) { p.close(); } await wait(80); const pc2 = new Peer(C, ID), pd2 = new Peer(D, ID); pc2.sec = pd2.sec = SEC; await pc2.connect(); await pd2.connect();

ok('perm: a viewer sees the sheet exactly as the others do', pd2.txt() === pa.txt() && pd2.role === 'view');
/* ---------- comments, replies, resolve ---------- */
const [ca, cb] = pa.doc.rangeIds('s:' + SEC, 0, 5);
pc2.edit(d => d.set('c:cmt00001', { k: 's:' + SEC, a: ca, b: cb, q: 'first', tx: 'Love this opening', by: 'alice', nm: 'Alice', at: 1 })); // tries to pose as alice
ok('comments: a commenter comments; the author and name are the server\'s, not the client\'s', await until(() => pa.doc.get('c:cmt00001')) && pa.doc.get('c:cmt00001').by === 'carol' && pa.doc.get('c:cmt00001').nm === 'Carol' && pa.doc.get('c:cmt00001').at > 1000, pa.doc.get('c:cmt00001'));
pa.edit(d => d.set('p:cmt00001.rep00001', { tx: 'Thanks, keeping it' })); pb.edit(d => d.set('p:cmt00001.rep00002', { tx: 'Maybe shorter?' }));
ok('comments: replies from the owner and an editor', await until(() => pc2.doc.get('p:cmt00001.rep00001') && pc2.doc.get('p:cmt00001.rep00002')) && pc2.doc.get('p:cmt00001.rep00002').nm === 'Bob');
pd2.edit(d => d.set('c:cmt00009', { k: 's:' + SEC, a: '', b: '', tx: 'viewer comment' })); await wait(120); ok('comments: a viewer cannot comment', pa.doc.get('c:cmt00009') === undefined);
pa.edit(d => d.set('cr:cmt00001', { r: true })); ok('comments: resolve (anyone who can comment)', await until(() => pb.doc.get('cr:cmt00001') && pb.doc.get('cr:cmt00001').r === true && pb.doc.get('cr:cmt00001').by === 'alice'));
pb.edit(d => d.set('c:cmt00001', null)); await wait(120); ok('comments: an editor cannot delete someone else\'s comment', pa.doc.get('c:cmt00001') !== null && pa.doc.get('c:cmt00001').by === 'carol');
pb.edit(d => d.set('c:cmt00001', { tx: 'rewritten by bob' })); await wait(120); ok('comments: nor rewrite it', pa.doc.get('c:cmt00001').tx === 'Love this opening');
pc2.edit(d => d.set('c:cmt00001', { tx: 'Love this opening!!' })); ok('comments: the author edits her own', await until(() => pa.doc.get('c:cmt00001').tx === 'Love this opening!!' && pa.doc.get('c:cmt00001').ed > 0));
pa.edit(d => d.set('p:cmt00001.rep00002', null)); ok('comments: the owner deletes any reply', await until(() => pc2.doc.get('p:cmt00001.rep00002') === null));
pc2.edit(d => d.set('p:nope00001.rep00005', { tx: 'orphan' })); await wait(100); ok('comments: no reply to a comment that does not exist', pa.doc.get('p:nope00001.rep00005') === undefined);

/* ---------- suggestions ---------- */
const T = () => pa.doc.text('s:' + SEC), pos = T().indexOf('second'), [sa, sb] = pa.doc.rangeIds('s:' + SEC, pos, pos + 6);
pc2.edit(d => d.set('g:sug00001', { k: 's:' + SEC, a: sa, b: sb, o: sb, ins: '2nd', q: 'second' }));
ok('suggest: a commenter suggests a replacement; the text is not changed', await until(() => pa.doc.get('g:sug00001')) && T().includes('second') && pa.doc.get('g:sug00001').by === 'carol');
pd2.edit(d => d.set('g:sug00002', { k: 's:' + SEC, a: sa, b: sb, o: sb, ins: 'x' })); await wait(100); ok('suggest: a viewer cannot suggest', pa.doc.get('g:sug00002') === undefined);
pc2.send({ t: 'acc', gid: 'sug00001', ok: true, ref: 'a1' }); await wait(150); ok('suggest: the person who suggested cannot accept it', T().includes('second') && pc2.errors.some(e => /edit/.test(e.error)), pc2.errors.slice(-1));
pb.send({ t: 'acc', gid: 'sug00001', ok: true, ref: 'a2' }); pa.send({ t: 'acc', gid: 'sug00001', ok: true, ref: 'a3' });
ok('suggest: accepted by an editor, once, even if two press Accept at the same moment', await until(() => !pa.doc.text('s:' + SEC).includes('second') && pa.doc.get('gs:sug00001')) && (T().match(/2nd/g) || []).length === 1 && await until(() => pb.txt() === T() && pc2.doc.text('s:' + SEC) === T()), T());
ok('suggest: the second Accept is told it is already decided', await until(() => [...pa.errors, ...pb.errors].some(e => /already decided/.test(e.error))));
const [ra, rb] = pa.doc.rangeIds('s:' + SEC, 0, 4); pc2.edit(d => d.set('g:sug00003', { k: 's:' + SEC, a: ra, b: rb, o: rb, ins: 'DEL' })); await until(() => pa.doc.get('g:sug00003')); const t0 = T(); pa.send({ t: 'acc', gid: 'sug00003', ok: false });
ok('suggest: rejecting leaves the text alone and records the decision', await until(() => pb.doc.get('gs:sug00003') && pb.doc.get('gs:sug00003').st === 'rejected') && T() === t0);

/* ---------- offline: edits on a phone with no signal, merged when it is back ---------- */
pb.close(); await wait(100);
pb.edit(d => d.insert('s:' + SEC, 0, '[offline bob] '), false); pb.edit(d => d.insert('s:chor01', 3, ' BOB-HOOK'), false); pb.edit(d => d.set('sn:chor01', 'Hook (bob)'), false);
pa.edit(d => d.insert('s:' + SEC, T().length, ' [alice kept typing]')); pa.edit(d => d.set('sn:chor01', 'Hook (alice)')); await wait(150);
const pb2 = new Peer(B, ID); pb2.sec = SEC; pb2.doc = pb.doc; pb2.doc.site = pb2.site;
ok('offline: reconnecting sends what the server lacks', await pb2.connect(true) && pb2.hello.merged > 0, pb2.hello && pb2.hello.merged);
ok('offline: both sides end with everything, in the same order', await until(() => pa.txt() === pb2.txt() && pa.doc.text('s:chor01') === pb2.doc.text('s:chor01') && /^\[offline bob\] /.test(pa.txt()) && /alice kept typing\]$/.test(pa.txt()) && pa.doc.text('s:chor01').includes('BOB-HOOK')), [pa.txt(), pb2.txt()]);
ok('offline: the renamed section is last write wins, the same everywhere', await until(() => pa.doc.sections().find(s => s.id === 'chor01').name === pb2.doc.sections().find(s => s.id === 'chor01').name));
pb2.close(); pb2.closed = true;
/* plain HTTP: the desktop app. It sends changes with a cursor and polls. */
const hdoc = new LyricDoc('httpbob'); const sy0 = await api(B, `/v1/lyrics/${ID}/sync`, { body: { site: 'httpbob', since: -1 } }); hdoc.merge(sy0.j.state); let hsince = sy0.j.seq;
ok('http: the first sync returns the whole sheet', sy0.s === 200 && hdoc.text('s:' + SEC) === pa.txt() && sy0.j.role === 'edit', sy0.s);
const hops = hdoc.insert('s:' + SEC, 0, '(desktop) '); const r1 = await api(B, `/v1/lyrics/${ID}/sync`, { body: { site: 'httpbob', since: hsince, ops: hops, pr: { k: 's:' + SEC, a: '', b: '' } } });
ok('http: its change reaches the socket clients', r1.s === 200 && await until(() => /^\(desktop\) /.test(pa.txt())));
hsince = r1.j.seq; const waitP = api(B, `/v1/lyrics/${ID}/sync`, { body: { site: 'httpbob', since: hsince, wait: 8 } }); await wait(150); const t1 = Date.now(); pa.edit(d => d.insert('s:' + SEC, 0, '!'));
const wr = await waitP; hdoc.applyAll(wr.j.ops || []); ok('http: a held poll wakes with the others\' change at once', (wr.j.ops || []).length > 0 && hdoc.text('s:' + SEC) === pa.txt() && Date.now() - t1 < 4000, wr.j);
ok('http: it also sees the other cursors (peers)', wr.j.peers.some(p => p.name === 'Alice'));
ok('http: a viewer\'s changes are refused over HTTP too', (await api(D, `/v1/lyrics/${ID}/sync`, { body: { site: 'httpdan', since: -1, ops: new LyricDoc('httpdan').insert('s:' + SEC, 0, 'zz') } })).j.rejected === 1);
ok('http: a bad site id is refused', (await api(B, `/v1/lyrics/${ID}/sync`, { body: { site: '<<', since: -1 } })).s === 400);
const offl = new LyricDoc('httpbob'); offl.merge(hdoc.toJSON()); const offOps = offl.insert('s:' + SEC, 0, 'offline-http '); const sOff = await api(B, `/v1/lyrics/${ID}/sync`, { body: { site: 'httpbob2', since: -1, state: offl.toJSON() } });
ok('http: coming back with a whole offline copy merges it and answers with the full sheet', sOff.s === 200 && sOff.j.merged > 0 && LyricDoc.from(sOff.j.state, 'x').text('s:' + SEC).startsWith('offline-http ') && offOps.length === 1 && await until(() => /^offline-http /.test(pa.txt())));

/* ---------- versions, restore ---------- */
const keepText = pa.txt(), keepSecs = pa.doc.sections().length;
const v1 = await api(B, `/v1/lyrics/${ID}/versions`, { body: { name: 'Before the bridge' } });
ok('versions: an editor saves a named version', v1.s === 200 && v1.j.name === 'Before the bridge' && /^[a-z0-9]{12}$/.test(v1.j.id), v1.j);
ok('versions: a viewer cannot', (await api(D, `/v1/lyrics/${ID}/versions`, { body: { name: 'no' } })).s === 403);
pa.edit(d => d.setText('s:' + SEC, 'completely different words')); pa.edit(d => d.removeSection('chor01')); pa.edit(d => d.insert('notes', 0, 'a note')); await wait(100);
const vl = await api(D, `/v1/lyrics/${ID}/versions`); ok('versions: anyone with access sees the list, newest first', vl.s === 200 && vl.j.versions[0].id === v1.j.id && vl.j.versions[0].by === 'Bob' && vl.j.versions[0].name === 'Before the bridge', vl.j);
const vd = await api(D, `/v1/lyrics/${ID}/versions/${v1.j.id}`); ok('versions: one version has the sections and text as they were', vd.s === 200 && vd.j.snap.secs.length === keepSecs && vd.j.snap.secs.some(s => s.text === keepText), vd.j.snap && vd.j.snap.secs.map(s => s.text));
ok('restore: refused for a commenter', (await api(C, `/v1/lyrics/${ID}/versions/${v1.j.id}/restore`, { body: {} })).s === 403);
const rs = await api(B, `/v1/lyrics/${ID}/versions/${v1.j.id}/restore`, { body: {} });
ok('restore: an editor restores; everyone connected sees the old text and the removed section back', rs.s === 200 && await until(() => pa.txt() === keepText && pa.doc.sections().length === keepSecs && pc2.doc.text('s:' + SEC) === keepText && pa.doc.text('notes') === ''), [rs.j, pa.txt()]);
const vl2 = await api(A, `/v1/lyrics/${ID}/versions`); ok('restore: today\'s text is kept first as "Before restoring"', vl2.j.versions.some(v => v.name === 'Before restoring' && v.auto));
ok('versions: renaming one', (await api(A, `/v1/lyrics/${ID}/versions/${vl2.j.versions.find(v => v.auto).id}/name`, { body: { name: 'Draft 2' } })).s === 200 && (await api(A, `/v1/lyrics/${ID}/versions`)).j.versions.some(v => v.name === 'Draft 2' && !v.auto));
ok('versions: ids from another sheet are not found', (await api(A, `/v1/lyrics/${fs1.j.doc.id}/versions/${v1.j.id}`)).s === 404);
for (const p of [pa, pb, pc2, pd2]) p.close(); await wait(400);
const row = await db.prepare('SELECT state, bytes, chars, secs, preview FROM lyric_docs WHERE id = ?').bind(ID).first(); const stored = LyricDoc.from(JSON.parse(row.state), 'x');
ok('storage: when the last person leaves the sheet is written to D1, with counts', stored.text('s:' + SEC) === keepText && row.secs === keepSecs && row.bytes === row.state.length && row.chars > 10 && row.preview.length > 0, [row.secs, row.bytes]);
ok('storage: the stored copy keeps the comments, suggestions and their decisions', stored.get('c:cmt00001') && stored.get('gs:sug00001').st === 'accepted' && stored.get('gs:sug00003').st === 'rejected');
const reopen = await api(A, '/v1/lyrics/' + ID); ok('storage: a fresh open after everyone left returns the same', LyricDoc.from(reopen.j.state, 'x').text('s:' + SEC) === keepText);

/* ---------- link sharing, removing access ---------- */
ok('link: a stranger with the address but no link access gets nothing', (await api(E, '/v1/lyrics/' + ID)).s === 404);
ok('link: only valid roles', (await api(A, `/v1/lyrics/${ID}/link`, { body: { role: 'owner' } })).s === 400);
await api(A, `/v1/lyrics/${ID}/link`, { body: { role: 'comment' } }); const lk1 = await api(E, '/v1/lyrics/' + ID); ok('link: anyone signed in with the link gets the chosen access', lk1.s === 200 && lk1.j.role === 'comment');
const pe = new Peer(E, ID); pe.sec = SEC; await pe.connect(); ok('link: and it works on the live connection', pe.role === 'comment');
await api(A, `/v1/lyrics/${ID}/link`, { body: { role: '' } }); ok('link: turning it off kicks those who came in by it', await until(() => pe.kicked !== null && pe.closed), pe.kicked);
await api(A, `/v1/lyrics/${ID}/link`, { body: { role: 'view' } });
const pb3 = new Peer(B, ID); pb3.sec = SEC; await pb3.connect(); ok('link: a higher personal share beats a lower link', pb3.role === 'edit');
await api(A, `/v1/lyrics/${ID}/shares/remove`, { body: { uid: 'bob' } }); ok('share: removing a person drops them to the link access on the open socket', await until(() => pb3.role === 'view'));
await api(A, `/v1/lyrics/${ID}/link`, { body: { role: '' } }); ok('share: ...and then off the sheet when the link is off too', await until(() => pb3.kicked !== null) && (await api(B, '/v1/lyrics/' + ID)).s === 404);
await api(A, `/v1/lyrics/${ID}/shares`, { body: { who: '@bob', role: 'edit' } });

/* ---------- unit: the checks ---------- */
{ const d = new LyricDoc('srv'); const ctx = r => ({ uid: 'u', name: 'U', role: r });
  ok('unit: ops from a clock far in the future are refused', checkOp({ t: 'set', k: 'sn:abc', v: 'x', ts: 9e9, s: 'a' }, ctx('owner'), d) === null && checkOp({ t: 'set', k: 'sn:abc', v: 'x', ts: 5, s: 'a' }, ctx('owner'), d) !== null);
  ok('unit: nobody but the server writes a suggestion status', checkOp({ t: 'set', k: 'gs:abcd', v: {}, ts: 1, s: 'a' }, ctx('owner'), d) === null);
  ok('unit: text changes need edit', checkOp({ t: 'i', k: 'notes', id: '1@a', o: '', s: 'x' }, ctx('comment'), d) === null && checkOp({ t: 'i', k: 'notes', id: '1@a', o: '', s: 'x' }, ctx('edit'), d) !== null); }

/* ---------- voice memos ---------- */
const audio = new Uint8Array(5000).fill(7);
const mp = await api(B, `/v1/lyrics/${ID}/memo/mem0001abc`, { method: 'PUT', raw: audio, headers: { 'content-type': 'audio/webm' } });
ok('memo: an editor uploads a take', mp.s === 200 && mp.j.size === 5000, mp);
ok('memo: a viewer and a commenter cannot upload', (await api(D, `/v1/lyrics/${ID}/memo/mem0002abc`, { method: 'PUT', raw: audio, headers: { 'content-type': 'audio/webm' } })).s === 403 && (await api(C, `/v1/lyrics/${ID}/memo/mem0002abc`, { method: 'PUT', raw: audio, headers: { 'content-type': 'audio/webm' } })).s === 403);
ok('memo: only audio, and not too big', (await api(B, `/v1/lyrics/${ID}/memo/mem0003abc`, { method: 'PUT', raw: audio, headers: { 'content-type': 'text/html' } })).s === 400 && (await api(B, `/v1/lyrics/${ID}/memo/mem0003abc`, { method: 'PUT', raw: new Uint8Array(3 * 1024 * 1024 + 1), headers: { 'content-type': 'audio/webm' } })).s === 413);
const mg = await api(D, `/v1/lyrics/${ID}/memo/mem0001abc`); ok('memo: a viewer can listen, served as audio only', mg.s === 200 && mg.h.get('content-type') === 'audio/webm' && /sandbox/.test(mg.h.get('content-security-policy')) && mg.j.length === 5000);
ok('memo: a stranger cannot', (await api(E, `/v1/lyrics/${ID}/memo/mem0001abc`)).s === 404);
const mvm = await api(B, `/v1/lyrics/${ID}/memo/mem0001abc/delete`, { body: {} }); ok('memo: delete removes the file and the count', mvm.s === 200 && (await api(A, `/v1/lyrics/${ID}/memo/mem0001abc`)).s === 404 && (await db.prepare('SELECT COUNT(*) n FROM lyric_memos').first()).n === 0);
await api(B, `/v1/lyrics/${ID}/memo/mem0009abc`, { method: 'PUT', raw: audio, headers: { 'content-type': 'audio/mp4' } });

/* ---------- export ---------- */
const ex = await api(D, `/v1/lyrics/${ID}/export`); ok('export: plain text for anyone with access', ex.s === 200 && /\[Verse 1\]/.test(ex.j) && ex.j.includes(keepText.slice(0, 10)) && /text\/plain/.test(ex.h.get('content-type')), ex.j.slice(0, 60));

/* ---------- reports, admin ---------- */
const rp = await api(B, `/v1/lyrics/${ID}/report`, { body: { reason: 'Copied from a song' } }); ok('report: someone with access reports a sheet; the owner and strangers cannot', rp.s === 200 && (await api(A, `/v1/lyrics/${ID}/report`, { body: { reason: 'myself' } })).s === 400 && (await api(E, `/v1/lyrics/${ID}/report`, { body: { reason: 'x' } })).s === 404);
ok('admin: everything is admin only', (await api(A, '/v1/admin/lyrics')).s === 403 && (await api(A, '/v1/admin/lyrics/reports')).s === 403 && (await api(null, '/v1/admin/lyrics')).s === 401);
const st = await api(ADMIN, '/v1/admin/lyrics');
ok('admin: counts, storage, docs per user, and not a word of anyone\'s writing', st.s === 200 && st.j.docs === 3 && st.j.users === 1 && st.j.bytes > 0 && st.j.memos === 1 && st.j.memoBytes === 5000 && st.j.shares === 3 && st.j.assigned === 3 && st.j.perUser[0].handle === 'alice' && st.j.perUser[0].docs === 3 && st.j.reportsOpen === 1 && st.j.enabled === true && !/night|first line|verse|offline/i.test(JSON.stringify(st.j)), st.j);
const rl = await api(ADMIN, '/v1/admin/lyrics/reports'); ok('admin: the report list names sheet, owner, reporter and reason', rl.j.reports.length === 1 && rl.j.reports[0].doc === ID && rl.j.reports[0].reporterHandle === 'bob' && rl.j.reports[0].ownerHandle === 'alice' && rl.j.reports[0].reason === 'Copied from a song');
const rt = await api(ADMIN, `/v1/admin/lyrics/reports/${rl.j.reports[0].id}/text`); ok('admin: the text of a reported sheet can be read (and is audited)', rt.s === 200 && rt.j.text.includes(keepText.slice(0, 10)) && (await db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action = 'lyrics.read'").first()).n === 1, rt.j);
ok('admin: there is no way to read a sheet that has no report', (await api(ADMIN, `/v1/admin/lyrics/${fs1.j.doc.id}/text`)).s === 404 && (await api(ADMIN, '/v1/admin/lyrics/reports/9999/text')).s === 404);
const pf = new Peer(A, ID); pf.sec = SEC; await pf.connect();
const td = await api(ADMIN, `/v1/admin/lyrics/${ID}/takedown`, { body: { reason: 'Copyright' } });
ok('admin: take down kicks everyone out and closes the report', td.s === 200 && await until(() => pf.kicked !== null) && (await api(ADMIN, '/v1/admin/lyrics/reports')).j.reports[0].status === 'actioned', pf.kicked);
const gone = await api(A, '/v1/lyrics/' + ID); ok('admin: the owner and others get "taken down" with the reason, not the text', gone.s === 410 && gone.j.down === true && gone.j.reason === 'Copyright' && !gone.j.state && (await api(B, '/v1/lyrics/' + ID)).s === 410);
ok('admin: a taken down sheet is not in the lists and gives no socket', (await api(A, '/v1/lyrics')).j.docs.every(d => d.id !== ID) && (await api(B, '/v1/lyrics')).j.docs.length === 0 && !(await new Peer(A, ID).connect()));
ok('admin: counted as down', (await api(ADMIN, '/v1/admin/lyrics')).j.down === 1);
await api(ADMIN, `/v1/admin/lyrics/${ID}/restore`, { body: {} }); ok('admin: put back', (await api(A, '/v1/lyrics/' + ID)).s === 200);
await api(B, `/v1/lyrics/${ID}/report`, { body: { reason: 'again' } }); const rl2 = await api(ADMIN, '/v1/admin/lyrics/reports'); const open = rl2.j.reports.find(r => r.status === 'open');
ok('admin: dismiss a report', (await api(ADMIN, `/v1/admin/lyrics/reports/${open.id}/dismiss`, { body: { note: 'fine' } })).s === 200 && (await api(ADMIN, '/v1/admin/lyrics')).j.reportsOpen === 0);
ok('admin: the audit log records takedown, restore and dismiss', (await db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action IN ('lyrics.takedown','lyrics.restore','lyrics.dismiss')").first()).n === 3);

/* ---------- limits and the switch ---------- */
await api(ADMIN, '/v1/admin/lyrics/settings', { body: { maxDocs: 3 } }); const lim = await api(A, '/v1/lyrics', { body: { title: 'one too many' } }); ok('admin: the per-person limit', lim.s === 429 && /limit of 3/.test(lim.j.error), lim.j); await api(ADMIN, '/v1/admin/lyrics/settings', { body: { maxDocs: 300 } });
await api(ADMIN, '/v1/admin/lyrics/settings', { body: { linkOn: false } }); ok('admin: links can be turned off for everyone', (await api(A, `/v1/lyrics/${ID}/link`, { body: { role: 'view' } })).s === 403); await api(ADMIN, '/v1/admin/lyrics/settings', { body: { linkOn: true } });
await api(ADMIN, '/v1/admin/lyrics/settings', { body: { enabled: false } }); ok('admin: Songwriting can be switched off for everyone', (await api(A, '/v1/lyrics')).s === 503 && (await api(ADMIN, '/v1/admin/lyrics')).j.enabled === false);
await api(ADMIN, '/v1/admin/lyrics/settings', { body: { enabled: true } }); ok('admin: ...and on again', (await api(A, '/v1/lyrics')).s === 200);

/* ---------- delete ---------- */
const del = await api(A, '/v1/lyrics/' + ID, { method: 'DELETE' });
ok('delete: the owner deletes; versions, shares, memos, reports and files go too', del.s === 200 && (await api(A, '/v1/lyrics/' + ID)).s === 404 && (await db.prepare('SELECT (SELECT COUNT(*) FROM lyric_versions WHERE doc = ?) + (SELECT COUNT(*) FROM lyric_shares WHERE doc = ?) + (SELECT COUNT(*) FROM lyric_memos WHERE doc = ?) + (SELECT COUNT(*) FROM lyric_reports WHERE doc = ?) n').bind(ID, ID, ID, ID).first()).n === 0 && (await R2.list({ prefix: 'lyrics/' + ID })).objects.length === 0);

console.log(`\n${n - fails}/${n} passed`); await mf.dispose(); process.exit(fails ? 1 : 0);
