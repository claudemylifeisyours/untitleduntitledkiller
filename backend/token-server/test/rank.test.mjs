// Unit tests for the "For you" ranker (src/rank.js) and the pure parts of search (src/search.js). Run: node --test test/rank.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { W, AFF, HALF_LIFE_H, MEDIA, MAX_RUN, OWN_MAX, engagement, affinity, decay, media, score, filterOut, fadeAuthors, mix, rankForYou, rankCursor, readRankCursor, byScore } from '../src/rank.js';
import { cleanQuery, likeOf, rankUsers } from '../src/search.js';

const NOW = Date.UTC(2026, 10, 26, 12);
const H = 3600e3;
const post = (id, author, o = {}) => ({ id, author, created: NOW - (o.ageH ?? 1) * H, likes: 0, replies: 0, plays: 0, saves: 0, rel: 'following', aff: {}, proof: 0, ...o });

test('weights: replies and library saves count more than likes; plays a bit less', () => {
  assert.ok(W.reply > W.like && W.save > W.like && W.play < W.like);
  const like = engagement({ likes: 1 }), reply = engagement({ replies: 1 }), save = engagement({ saves: 1 }), play = engagement({ plays: 1 });
  assert.ok(reply > like && save > reply && play < like, JSON.stringify({ like, reply, save, play }));
  assert.equal(engagement({}), 1, 'no engagement still scores (by affinity and recency)');
  assert.equal(engagement({ likes: -5, replies: 'x' }), 1, 'junk counts are zero');
});
test('weights: the log keeps one viral post from drowning everything', () => {
  assert.ok(engagement({ likes: 1000 }) < 12 * engagement({ likes: 1 }));
  assert.ok(engagement({ likes: 1000 }) > engagement({ likes: 100 }), 'but more is still more');
});
test('affinity: friends above following above out of network; your own likes and replies raise it, capped', () => {
  assert.ok(affinity({ rel: 'friend' }) > affinity({ rel: 'following' }) && affinity({ rel: 'following' }) > affinity({ rel: 'out' }));
  assert.equal(affinity({ rel: 'friend' }), AFF.friend);
  assert.ok(affinity({ rel: 'following', aff: { replies: 1 } }) > affinity({ rel: 'following', aff: { likes: 1 } }));
  assert.equal(affinity({ rel: 'out', aff: { likes: 999, replies: 999 } }), 1 + AFF.cap, 'capped');
  assert.ok(affinity({ rel: 'out', proof: 2 }) > affinity({ rel: 'out' }), 'out of network: people you follow engaged');
  assert.equal(affinity({ rel: 'out', proof: 100 }), 1 + AFF.proof * AFF.proofCap, 'social proof is capped');
  assert.equal(affinity({ rel: 'following', proof: 5 }), affinity({ rel: 'following' }), 'proof only matters out of network');
});
test('decay: half every half-life, never above 1', () => {
  assert.equal(decay(NOW, NOW), 1);
  assert.ok(Math.abs(decay(NOW - HALF_LIFE_H * H, NOW) - 0.5) < 1e-12);
  assert.ok(Math.abs(decay(NOW - 2 * HALF_LIFE_H * H, NOW) - 0.25) < 1e-12);
  assert.equal(decay(NOW + 5 * H, NOW), 1, 'a post from the future counts as new');
});
test('media: song posts get the biggest boost', () => {
  assert.equal(media({ song: true, pics: true }), MEDIA.song); assert.equal(media({ pics: true }), MEDIA.pics); assert.equal(media({ release: true }), MEDIA.release); assert.equal(media({}), 1);
  assert.ok(score(post('a', 'x', { song: true }), NOW) > score(post('b', 'y'), NOW));
});
test('score: a fresh post beats an old one with the same numbers; engagement can beat recency', () => {
  assert.ok(score(post('a', 'x', { ageH: 1 }), NOW) > score(post('b', 'x', { ageH: 20 }), NOW));
  assert.ok(score(post('a', 'x', { ageH: 6, likes: 40, replies: 10 }), NOW) > score(post('b', 'x', { ageH: 1 }), NOW));
});
test('blocks and mutes: filtered out, duplicates dropped', () => {
  const L = filterOut([post('1', 'a'), post('2', 'blk'), post('3', 'mut'), post('1', 'a'), null, post('4', 'b')], { blocked: new Set(['blk']), muted: new Set(['mut']) });
  assert.deepEqual(L.map(c => c.id), ['1', '4']);
  const R = rankForYou([post('1', 'a'), post('2', 'blk', { likes: 99 })], NOW, { blocked: new Set(['blk']) });
  assert.deepEqual(R.map(c => c.id), ['1'], 'the ranker never returns a blocked author');
});
test('diversity: one author\'s later posts fade', () => {
  const L = [post('1', 'a'), post('2', 'a'), post('3', 'b', { ageH: 3 })].map(c => ({ ...c, score: score(c, NOW) })).sort(byScore);
  fadeAuthors(L); assert.deepEqual(L.map(c => c.id), ['1', '3', '2']);
});
test('diversity: no more than MAX_RUN posts in a row from one author', () => {
  const ins = ['1', '2', '3', '4', '5'].map((id, i) => ({ ...post(id, 'a', { ageH: i }), score: 10 - i })), other = [{ ...post('9', 'b'), score: 1 }];
  const out = mix(ins, [], { inShare: 1, maxRun: MAX_RUN }); assert.equal(out.length, 5, 'one author only: nothing is lost');
  const out2 = mix([...ins, { ...post('8', 'c'), score: 0.5 }], other, { inShare: 1, maxRun: 2 });
  let run = 1, worst = 1; for (let i = 1; i < out2.length; i++) { run = out2[i].author === out2[i - 1].author ? run + 1 : 1; if (i < 4) worst = Math.max(worst, run); }
  assert.ok(worst <= 2, out2.map(c => c.author).join(''));
  assert.deepEqual(out2.slice(0, 4).map(c => c.author), ['a', 'a', 'c', 'a'], 'the next best other author breaks the run');
});
test('mixing: about half in-network, half out, each side in its own order', () => {
  const ins = Array.from({ length: 10 }, (_, i) => ({ ...post('i' + i, 'in' + i), score: 100 - i })), outs = Array.from({ length: 10 }, (_, i) => ({ ...post('o' + i, 'out' + i, { rel: 'out' }), score: 50 - i }));
  const m = mix(ins, outs); assert.equal(m.length, 20);
  for (let k = 2; k <= 20; k += 2) { const nIn = m.slice(0, k).filter(c => c.id[0] === 'i').length; assert.ok(Math.abs(nIn - k / 2) <= 1, `first ${k}: ${nIn} in-network`); }
  assert.deepEqual(m.filter(c => c.id[0] === 'i').map(c => c.id), ins.map(c => c.id)); assert.deepEqual(m.filter(c => c.id[0] === 'o').map(c => c.id), outs.map(c => c.id));
  assert.deepEqual(mix([], outs).map(c => c.id), outs.map(c => c.id), 'nobody followed yet: out of network only');
  assert.equal(new Set(m.map(c => c.id)).size, 20, 'no duplicates');
});
test('own posts: only the first few', () => {
  const R = rankForYou([1, 2, 3, 4].map(i => post('s' + i, 'me', { rel: 'self', ageH: i })).concat([post('x', 'a')]), NOW);
  assert.equal(R.filter(c => c.rel === 'self').length, OWN_MAX); assert.ok(R.some(c => c.id === 'x'));
});
test('deterministic: the same candidates at the same moment give the same order, whatever order they came in', () => {
  const C = Array.from({ length: 60 }, (_, i) => post('p' + String(i).padStart(2, '0'), 'u' + (i % 7), { ageH: i % 13, likes: (i * 7) % 5, replies: i % 3, rel: i % 3 === 0 ? 'out' : i % 3 === 1 ? 'friend' : 'following', song: i % 5 === 0 }));
  const a = rankForYou(C, NOW).map(c => c.id), b = rankForYou([...C].reverse(), NOW).map(c => c.id);
  assert.deepEqual(a, b); assert.equal(a.length, 60); assert.equal(new Set(a).size, 60);
  assert.notDeepEqual(rankForYou(C, NOW + 30 * H).map(c => c.id), [], 'a later moment still ranks');
});
test('cursor: moment and offset, refused when too old or from the future', () => {
  const c = rankCursor(NOW, 40); assert.deepEqual(readRankCursor(c, NOW + 60e3), { moment: NOW, offset: 40 });
  assert.equal(readRankCursor(c, NOW + 7 * H), null); assert.equal(readRankCursor(rankCursor(NOW + 3600e3, 0), NOW), null);
  for (const bad of ['', 'x', '123.4', NOW + '.', NOW + '.99999', NOW + '-20']) assert.equal(readRankCursor(bad, NOW), null, bad);
});
test('search: queries are tidied and capped, LIKE wildcards are literal', () => {
  assert.deepEqual(cleanQuery('  @Bob  '), { q: '@Bob', at: true, term: 'bob' });
  assert.deepEqual(cleanQuery('late   nights'), { q: 'late nights', at: false, term: 'late nights' });
  assert.ok(cleanQuery('x'.repeat(61)).error); assert.ok(cleanQuery('a\u0007').error); assert.equal(cleanQuery(null).term, '');
  assert.equal(likeOf('50%_off\\'), '%50\\%\\_off\\\\%'); assert.equal(likeOf('bo', true), 'bo%');
});
test('search: exact handle, then friends, then following, then followers', () => {
  const R = rankUsers([
    { handle: 'bobby', followers: 900 }, { handle: 'bob_fan', followers: 2, following: 'ok' }, { handle: 'xbob', name: 'Bob X', followers: 5, friend: true, following: 'ok' },
    { handle: 'bob', followers: 1 }, { handle: 'abob', followers: 50 }, { handle: 'bobcat', followers: 10 }], 'bob');
  assert.deepEqual(R.map(x => x.handle), ['bob', 'xbob', 'bob_fan', 'bobby', 'bobcat', 'abob']);
});

test('circle (038): an out-of-network author followed by people you follow gets a boost, capped; in-network posts are not touched', () => {
  const none = affinity(post('a', 'x', { rel: 'out' })), one = affinity(post('a', 'x', { rel: 'out', fof: 1 })), many = affinity(post('a', 'x', { rel: 'out', fof: 3 })), huge = affinity(post('a', 'x', { rel: 'out', fof: 99 }));
  assert.ok(one > none && many > one && huge === affinity(post('a', 'x', { rel: 'out', fof: AFF.fofCap })), JSON.stringify({ none, one, many, huge }));
  assert.equal(affinity(post('a', 'x', { rel: 'following', fof: 5 })), affinity(post('a', 'x', { rel: 'following' })));
  const R = rankForYou([post('n', 'x', { rel: 'out', likes: 1 }), post('c', 'y', { rel: 'out', likes: 1, fof: 3 })], NOW);
  assert.equal(R[0].id, 'c', 'the circle post comes first');
});
