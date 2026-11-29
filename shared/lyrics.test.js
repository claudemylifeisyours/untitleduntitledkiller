// The lyric document's merge rules (shared/lyrics.js). Run: node --test shared/lyrics.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { LyricDoc, between, cleanOp } from './lyrics.js';

const rnd = (seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)(7);
const same = (...ds) => { const t = ds.map(d => JSON.stringify(d.snapshot())); for (const x of t) assert.equal(x, t[0]); };

test('typing at the same spot, at once, ends the same everywhere', () => {
  const a = new LyricDoc('a'), b = new LyricDoc('b'), s = a.addSection('Verse', null, 'v1'); b.applyAll(s.ops);
  const base = a.insert('s:v1', 0, 'hello'); b.applyAll(base);
  const oa = a.insert('s:v1', 5, ' world'), ob = b.insert('s:v1', 5, ' there');
  a.applyAll(ob); b.applyAll(oa);
  assert.equal(a.text('s:v1'), b.text('s:v1')); assert.match(a.text('s:v1'), /^hello( world there| there world)$/);
});
test('deleting while someone types next to it', () => {
  const a = new LyricDoc('a'), b = new LyricDoc('b'); a.addSection('V', null, 'v1'); b.applyAll(a.apply ? a.opsSince({}) : []);
  const o1 = a.insert('s:v1', 0, 'abcdef'); b.applyAll(o1);
  const da = a.remove('s:v1', 2, 2), ib = b.insert('s:v1', 3, 'XY'); a.applyAll(ib); b.applyAll(da);
  assert.equal(a.text('s:v1'), 'abXYef'); assert.equal(b.text('s:v1'), 'abXYef');
});
test('ops arrive twice or out of order: same result', () => {
  const a = new LyricDoc('a'); const ops = [...a.addSection('V', null, 'v1').ops, ...a.insert('s:v1', 0, 'one'), ...a.insert('s:v1', 3, ' two'), ...a.remove('s:v1', 0, 2)];
  const b = new LyricDoc('b'); for (const o of [...ops].reverse()) b.apply(o); b.applyAll(ops); b.applyAll(ops);
  assert.equal(b.text('s:v1'), a.text('s:v1')); assert.equal(b.pending.length, 0);
});
test('fuzz: three replicas, random edits, random delivery order, always converge', () => {
  for (let round = 0; round < 40; round++) {
    const D = ['a', 'b', 'c'].map(s => new LyricDoc(s)); const log = [[], [], []]; const first = D[0].addSection('V', null, 'v1'); for (const d of D.slice(1)) d.applyAll(first.ops);
    for (let step = 0; step < 60; step++) {
      const i = Math.floor(rnd() * 3), d = D[i], len = d.text('s:v1').length, r = rnd(); let ops;
      if (r < .55 || !len) ops = d.insert('s:v1', Math.floor(rnd() * (len + 1)), 'abcxyz\n äö😀'.slice(0, 1 + Math.floor(rnd() * 3)).repeat(1 + Math.floor(rnd() * 2)));
      else if (r < .85) ops = d.remove('s:v1', Math.floor(rnd() * len), 1 + Math.floor(rnd() * 3));
      else ops = d.setText('s:v1', d.text('s:v1').toUpperCase().slice(0, Math.max(0, len - 1)));
      for (let j = 0; j < 3; j++) if (j !== i) log[j].push(...ops.map(o => JSON.parse(JSON.stringify(o))));
      if (rnd() < .3) for (let j = 0; j < 3; j++) { const q = log[j].splice(0, log[j].length).sort(() => rnd() - .5); D[j].applyAll(q); } // deliver everything, shuffled
    }
    for (let j = 0; j < 3; j++) { const q = log[j].splice(0).sort(() => rnd() - .5); D[j].applyAll(q); }
    assert.equal(D[1].text('s:v1'), D[0].text('s:v1')); assert.equal(D[2].text('s:v1'), D[0].text('s:v1')); assert.equal(D[0].pending.length + D[1].pending.length + D[2].pending.length, 0);
  }
});
test('offline: both sides keep typing, then merge states in either order', () => {
  const a = new LyricDoc('a'), b = new LyricDoc('b'); const f = a.addSection('Chorus', null, 'c1'); b.applyAll(f.ops); b.applyAll(a.insert('s:c1', 0, 'line one\nline two'));
  const ao = [...a.insert('s:c1', 8, ' (A)'), ...a.remove('s:c1', 0, 1), ...a.renameSection('c1', 'Hook')], bo = [...b.insert('s:c1', 17, '\nline three'), ...b.insert('s:c1', 5, '!'), ...b.renameSection('c1', 'Chorus 2')];
  const sa = JSON.stringify(a.toJSON()), sb = JSON.stringify(b.toJSON());
  const m1 = LyricDoc.from(JSON.parse(sa), 'm1'); m1.merge(JSON.parse(sb)); const m2 = LyricDoc.from(JSON.parse(sb), 'm2'); m2.merge(JSON.parse(sa));
  same(m1, m2); assert.match(m1.text('s:c1'), /ine one!? \(A\)|\(A\)/); assert.ok(m1.text('s:c1').includes('line three')); assert.ok(m1.text('s:c1').includes('(A)'));
  // the same through ops: what each side lacks
  const a2 = LyricDoc.from(JSON.parse(sa), 'a'), b2 = LyricDoc.from(JSON.parse(sb), 'b');
  const toB = a2.opsSince(b2.toJSON()), toA = b2.opsSince(a2.toJSON()); a2.applyAll(toA); b2.applyAll(toB); same(a2, b2, m1);
  assert.equal(ao.length > 0 && bo.length > 0, true);
});
test('opsSince fuzz: replicas that diverged are brought level by the missing ops only', () => {
  for (let round = 0; round < 25; round++) {
    const a = new LyricDoc('a'), b = new LyricDoc('b'); b.applyAll(a.addSection('V', null, 'v1').ops); b.applyAll(a.insert('s:v1', 0, 'shared text here'));
    for (const d of [a, b]) for (let i = 0; i < 12; i++) { const len = d.text('s:v1').length; if (rnd() < .6 || !len) d.insert('s:v1', Math.floor(rnd() * (len + 1)), 'qrs'.slice(0, 1 + Math.floor(rnd() * 3))); else d.remove('s:v1', Math.floor(rnd() * len), 1 + Math.floor(rnd() * 4)); }
    const A = JSON.parse(JSON.stringify(a.toJSON())), B = JSON.parse(JSON.stringify(b.toJSON()));
    a.applyAll(JSON.parse(JSON.stringify(b.opsSince(A)))); b.applyAll(JSON.parse(JSON.stringify(a.opsSince(B)))); assert.equal(a.text('s:v1'), b.text('s:v1'));
  }
});
test('state survives a round trip and stays small for typed text', () => {
  const a = new LyricDoc('a'); a.addSection('V', null, 'v1'); a.insert('s:v1', 0, 'x'.repeat(2000)); a.remove('s:v1', 10, 5); const j = a.toJSON();
  assert.ok(j.seqs['s:v1'].length <= 4, 'run-length segments: ' + j.seqs['s:v1'].length); const b = LyricDoc.from(JSON.parse(JSON.stringify(j)), 'b'); assert.equal(b.text('s:v1'), a.text('s:v1')); assert.ok(JSON.stringify(j).length < 2400);
});
test('sections: add between, rename, reorder, remove', () => {
  const d = new LyricDoc('a'); const a = d.addSection('Intro', null, 'aaa'), b = d.addSection('Chorus', null, 'bbb'), m = d.addSection('Verse', 'aaa', 'ccc');
  assert.deepEqual(d.sections().map(s => s.name), ['Intro', 'Verse', 'Chorus']);
  d.moveSection('bbb', ''); assert.deepEqual(d.sections().map(s => s.id), ['bbb', 'aaa', 'ccc']); d.renameSection('aaa', 'Pre'); d.removeSection('ccc'); assert.deepEqual(d.sections().map(s => s.name), ['Chorus', 'Pre']);
  assert.ok(a.ops.length && b.ops.length && m.ops.length);
});
test('anchors follow their characters', () => {
  const d = new LyricDoc('a'); d.addSection('V', null, 'v1'); d.insert('s:v1', 0, 'one two three'); const [a, b] = d.rangeIds('s:v1', 4, 7); d.insert('s:v1', 0, 'zero '); assert.deepEqual(d.rangeOf('s:v1', a, b), [9, 12]);
  d.remove('s:v1', 9, 3); const r = d.rangeOf('s:v1', a, b); assert.equal(r[0], r[1]);
});
test('line anchors: the line that ends at a newline', () => {
  const d = new LyricDoc('a'); d.addSection('V', null, 'v1'); d.insert('s:v1', 0, 'first\nsecond\nthird'); const a1 = d.lineAnchor('s:v1', 2), a3 = d.lineAnchor('s:v1', 14);
  assert.deepEqual(d.lineRange('s:v1', a1), [0, 5]); assert.equal(a3, ''); assert.deepEqual(d.lineRange('s:v1', a3), [13, 18]); d.insert('s:v1', 0, 'zero\n'); assert.deepEqual(d.lineRange('s:v1', a1), [5, 10]);
});
test('restoreOps brings a snapshot back, including a removed section and the order', () => {
  const d = new LyricDoc('a'); d.addSection('Verse', null, 'v1'); d.addSection('Chorus', null, 'c1'); d.insert('s:v1', 0, 'old verse'); d.insert('s:c1', 0, 'old chorus'); d.insert('notes', 0, 'notes!'); const snap = d.snapshot();
  d.setText('s:v1', 'brand new'); d.removeSection('c1'); d.moveSection('v1', 'c1'); d.setText('notes', ''); d.addSection('Bridge', null, 'b1');
  const ops = d.restoreOps(snap); assert.ok(ops.length); assert.deepEqual(d.snapshot(), snap);
  const e = new LyricDoc('e'); e.merge(d.toJSON()); assert.deepEqual(e.snapshot(), snap);
});
test('cleanOp refuses malformed ops', () => {
  assert.equal(cleanOp({ t: 'i', k: 'evil', id: '1@a', o: '', s: 'x' }), null); assert.equal(cleanOp({ t: 'i', k: 'notes', id: 'x', o: '', s: 'x' }), null); assert.equal(cleanOp({ t: 'x', k: 'notes', r: [['1@a', -1]] }), null);
  assert.equal(cleanOp({ t: 'set', k: '__proto__', v: 1, ts: 1, s: 'a' }), null); assert.equal(cleanOp({ t: 'set', k: 'c:abcd', v: 'x'.repeat(7000), ts: 1, s: 'a' }), null); assert.equal(cleanOp({ t: 'zap' }), null);
  assert.deepEqual(cleanOp({ t: 'i', k: 'notes', id: '3@a', o: '', s: 'hi', extra: 1 }), { t: 'i', k: 'notes', id: '3@a', o: '', s: 'hi' });
});
