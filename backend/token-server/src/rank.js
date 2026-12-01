// "For you": Compass's own feed ranker (bh-social2). Pure functions only: no database, no clock, no randomness, so the same
// candidates at the same moment always come out in the same order (stable paging), and every rule is unit-tested
// (test/rank.test.mjs). src/posts.js gathers the candidates and their numbers; this file only scores and mixes them.
//
// Written from scratch from the ideas X has described in public (candidates from in and out of your network, an engagement
// score weighted by how much each action says, author affinity, time decay, author diversity, an in/out mix). No code from
// X's "the-algorithm" repository is used: it is AGPL-licensed, and copying it would oblige Compass to publish its server.
//
// A candidate: { id, author, created, likes, replies, plays, saves, reposts, quotes, song, pics, release, rel, proof, aff, own }
//   rel   'friend' | 'following' | 'out' (out of network) | 'self'
//   fof   how many of the people the viewer follows follow this author, who the viewer doesn't follow (out of network)
//   proof how many people the viewer follows liked, replied to, played, saved, reposted or quoted it (out-of-network evidence)
//   aff   the viewer's own past actions on this author's posts: { likes, replies, plays, saves, reposts, quotes }
//
// Reposts and quote posts (bh-social-x, 025) count as engagement:
//   W.repost = 2   a repost puts the post in front of the reposter's followers: more than a like, less than a reply;
//   W.quote  = 3   a quote is a post of its own about this one, as much as a reply.
// and as affinity: AFF.repost = 0.4 and AFF.quote = 0.5 for each of your own reposts and quotes of an author (inside AFF.cap).
// A repost or quote by someone you follow is also network evidence (proof) that brings an out-of-network post in; such a post
// then says "<name> reposted" instead of "Suggested for you" (src/posts.js).
// Nothing here is logged or stored: the numbers live for one request.

/** Weights of one action on a post. Replies and library saves say more than a like; a counted play (30 s heard) a bit less. */
export const W = Object.freeze({ like: 1, reply: 3, save: 4, play: 0.75, repost: 2, quote: 3 });
/** Affinity: what each of your own past actions on an author's posts adds (capped), and the boost a relation gives. */
export const AFF = Object.freeze({ like: 0.2, reply: 0.5, play: 0.1, save: 0.6, repost: 0.4, quote: 0.5, cap: 2, friend: 2, following: 1.4, out: 1, self: 1, proof: 0.25, proofCap: 4, fof: 0.35, fofCap: 4 });
/** Recency: a post loses half its weight every HALF_LIFE_H hours. */
export const HALF_LIFE_H = 8;
/** Media: song posts first (it's a music app), then pictures, then an album card. */
export const MEDIA = Object.freeze({ song: 1.3, pics: 1.1, release: 1.05 });
/** Mixing: no more than MAX_RUN posts in a row from one author; each further post by the same author counts AUTHOR_FADE less;
    about IN_SHARE of the feed from people you follow; at most OWN_MAX of your own posts. */
export const MAX_RUN = 2, AUTHOR_FADE = 0.75, IN_SHARE = 0.5, OWN_MAX = 2;

const n0 = v => (Number.isFinite(+v) && +v > 0 ? +v : 0);
/** How much people engaged: 1 + log2(1 + weighted actions). The log keeps one viral post from drowning out everything else. */
export function engagement(c) {
  const sum = W.like * n0(c.likes) + W.reply * n0(c.replies) + W.save * n0(c.saves) + W.play * n0(c.plays) + W.repost * n0(c.reposts) + W.quote * n0(c.quotes);
  return 1 + Math.log2(1 + sum);
}
/** Your affinity to the author, from 1 (none) up to (1 + AFF.cap) × the relation boost × social proof (out of network). */
export function affinity(c) {
  const a = c.aff || {}, own = Math.min(AFF.cap, AFF.like * n0(a.likes) + AFF.reply * n0(a.replies) + AFF.play * n0(a.plays) + AFF.save * n0(a.saves) + AFF.repost * n0(a.reposts) + AFF.quote * n0(a.quotes));
  const relB = AFF[c.rel] || 1, proof = c.rel === 'out' ? 1 + AFF.proof * Math.min(AFF.proofCap, n0(c.proof)) : 1;
  const fof = c.rel === 'out' ? 1 + AFF.fof * Math.min(AFF.fofCap, n0(c.fof)) : 1; // 038: followed by people you follow
  return (1 + own) * relB * proof * fof;
}
/** 0.5 ^ (age in hours / half-life). A post from the future (clock skew) counts as new. */
export function decay(created, now, halfLifeH = HALF_LIFE_H) { const h = Math.max(0, (now - created) / 3600e3); return Math.pow(0.5, h / halfLifeH); }
export function media(c) { return c.song ? MEDIA.song : c.pics ? MEDIA.pics : c.release ? MEDIA.release : 1; }
/** The score: engagement × affinity × recency × media. */
export function score(c, now) { return engagement(c) * affinity(c) * decay(c.created, now) * media(c); }

/** Highest score first; ties by newer, then by id, so the order never depends on how the database happened to return rows. */
export const byScore = (a, b) => b.score - a.score || b.created - a.created || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Drop posts the viewer must not get: blocked or muted authors (either way, as sets of author ids), and duplicates. */
export function filterOut(cands, { blocked = new Set(), muted = new Set() } = {}) {
  const seen = new Set(), out = [];
  for (const c of cands) { if (!c || seen.has(c.id) || blocked.has(c.author) || muted.has(c.author)) continue; seen.add(c.id); out.push(c); }
  return out;
}
/** Each author's 2nd, 3rd, ... post counts AUTHOR_FADE, AUTHOR_FADE², ... of its score (scores must be set, list sorted). */
export function fadeAuthors(list) {
  const n = new Map();
  for (const c of list) { const k = n.get(c.author) || 0; c.score *= Math.pow(AUTHOR_FADE, k); n.set(c.author, k + 1); }
  return list.sort(byScore);
}
/**
 * Mix in-network (friends, following, you) and out-of-network posts into one list: at each place the side that is behind its
 * share goes next, the best post of that side that doesn't make a run of more than maxRun posts by one author. When only one
 * side has posts left it carries on alone; when every post left would break the run rule, the best one goes anyway.
 */
export function mix(inList, outList, { inShare = IN_SHARE, maxRun = MAX_RUN } = {}) {
  const A = [...inList], B = [...outList], res = []; let nIn = 0, last = null, run = 0;
  const pickFrom = L => L.findIndex(c => !(c.author === last && run >= maxRun));
  while (A.length || B.length) {
    const wantIn = nIn < Math.ceil((res.length + 1) * inShare);
    let L = wantIn ? (A.length ? A : B) : (B.length ? B : A), i = pickFrom(L);
    if (i < 0) { const O = L === A ? B : A, j = pickFrom(O); if (j >= 0) { L = O; i = j; } else i = 0; }
    const [c] = L.splice(i, 1); if (L === A) nIn++;
    run = c.author === last ? run + 1 : 1; last = c.author; res.push(c);
  }
  return res;
}
/** The whole "For you" list for one moment: filter, score, keep the first OWN_MAX own posts, fade repeated authors, mix. */
export function rankForYou(cands, now, opt = {}) {
  const list = filterOut(cands, opt).map(c => ({ ...c, score: score(c, now) })).sort(byScore);
  let own = 0; const kept = list.filter(c => !(c.rel === 'self' && ++own > OWN_MAX));
  fadeAuthors(kept);
  return mix(kept.filter(c => c.rel !== 'out'), kept.filter(c => c.rel === 'out'), opt);
}
/** Cursor for a ranked list: the moment it was ranked for and how far the reader is. "<moment>.<offset>" */
export const rankCursor = (moment, offset) => moment + '.' + offset;
export function readRankCursor(s, now, maxAge = 6 * 3600e3) {
  const m = /^(\d{13})\.(\d{1,4})$/.exec(String(s || '')); if (!m) return null;
  const moment = +m[1], offset = +m[2]; if (moment > now + 60e3 || moment < now - maxAge) return null; return { moment, offset };
}
