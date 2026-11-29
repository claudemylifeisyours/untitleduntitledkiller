// Compass Songwriting: rhyme help that runs entirely on the device (no AI, no network). One ES module; the dictionary is shared/rhyme-data.js.
// rhymes('time') -> { rhymes: [...], near: [...], syl: 1 }; syllables(word); lineSyllables(line).
// Data format (see backend/token-server/scripts/make-rhyme-data.mjs): one line per rhyme sound, "KEY|words of 1 syllable/of 2/of 3/of 4 or more".
// KEY is the sounds from the last stressed vowel to the end, one letter each: vowels lower case, consonants upper case.
// Exact rhyme = same KEY. Near rhyme = same vowels with consonants of the same family (nasals, stops, hissing sounds, liquids), e.g. time / mine / rhyme.
const FAMILY = { M: 'n', N: 'n', Q: 'n', P: 's', B: 's', T: 's', D: 's', K: 's', G: 's', C: 's', J: 's', F: 'f', V: 'f', Y: 'f', E: 'f', S: 'f', Z: 'f', X: 'f', U: 'f', H: 'f', L: 'l', R: 'l', W: 'l', I: 'l' };
let IDX = null;
export function rhymeLoad(data) {
  const keys = new Map(), word = new Map(), near = new Map(), tails = new Map();
  for (const line of String(data).split('\n')) {
    const bar = line.indexOf('|'); if (bar < 1) continue; const key = line.slice(0, bar), bySyl = line.slice(bar + 1).split('/').map(x => x ? x.split(' ') : []);
    keys.set(key, bySyl); const nk = key.replace(/[A-Z]/g, c => FAMILY[c] || 'f'); let g = near.get(nk); if (!g) near.set(nk, g = []); g.push(key);
    bySyl.forEach((ws, i) => { for (const w of ws) { if (!word.has(w)) word.set(w, { key, syl: i + 1 }); const t = tailOf(w); if (t) { let a = tails.get(t); if (!a) tails.set(t, a = []); a.push(w); } } });
  }
  IDX = { keys, word, near, tails }; return IDX;
}
const tailOf = w => { const m = /[aeiouy]+[^aeiouy]*$/.exec(w.replace(/'/g, '')); return m ? m[0] : ''; };
const need = () => { if (!IDX) throw new Error('rhymeLoad(RHYME_DATA) first'); return IDX; };
export const rhymeReady = () => !!IDX;
/* a spelling for lookup: lower case, letters and apostrophes, "runnin'" read as "running" */
export function cleanWord(w) { w = String(w || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z']/g, ''); if (/in'$/.test(w)) w = w.slice(0, -1) + 'g'; return w.replace(/^'+|'+$/g, ''); }
/* how many syllables: exact for a word in the dictionary, else a spelling rule that is right for most English */
export function syllables(word) {
  const w = cleanWord(word); if (!w) return 0; if (IDX) { const e = IDX.word.get(w); if (e) return e.syl; }
  let s = w.replace(/'/g, ''); if (s.length <= 3) return 1;
  s = s.replace(/[^laeiouy]e$/, m => m[0]).replace(/[^td]ed$/, m => m[0]).replace(/^y/, ''); const g = s.match(/[aeiouy]+/g); return Math.max(1, g ? g.length : 1);
}
export const lineSyllables = line => (String(line || '').match(/[A-Za-z‘’']+/g) || []).reduce((n, w) => n + syllables(w), 0);
/* rhymes and near rhymes for a word. guessed = it is not in the dictionary, so the sound was worked out from its spelling */
export function rhymes(word, { max = 60 } = {}) {
  const I = need(), w = cleanWord(word), out = { word: w, syl: 0, key: '', guessed: false, rhymes: [], near: [], ends: [] }; if (!w) return out;
  const e = I.word.get(w); out.syl = syllables(w);
  const pick = (groups, skip) => { const lists = groups.map(g => g.flat()), res = []; for (let i = 0; res.length < max && lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length && l[i] !== skip && !res.includes(l[i])) { res.push(l[i]); if (res.length >= max) break; } return res; };
  if (e) {
    out.key = e.key; out.rhymes = pick([I.keys.get(e.key)], w);
    const nk = e.key.replace(/[A-Z]/g, c => FAMILY[c] || 'f'), others = (I.near.get(nk) || []).filter(k => k !== e.key); out.near = pick(others.map(k => I.keys.get(k)), w).filter(x => !out.rhymes.includes(x));
    const lv = k => { const m = /[a-o][^a-o]*$/.exec(k); return m ? m[0] : ''; }, tail = lv(e.key); out.ends = [];
    if (e.key.replace(/[A-Z]/g, '').length > 1 && tail) { const sib = [...I.keys].filter(([k]) => k !== e.key && lv(k) === tail).map(([, g]) => g); out.ends = pick(sib, w).filter(x => !out.rhymes.includes(x)).slice(0, max); } // multi-syllable words: words that end on the same last syllable
    if (out.near.length < 8) { const nuc = e.key[0], sib = [...I.keys].filter(([k]) => k[0] === nuc && k !== e.key && k.length <= e.key.length + 1 && !others.includes(k)).map(([, g]) => g); for (const x of pick(sib.slice(0, 60), w)) if (out.near.length < max && !out.near.includes(x) && !out.rhymes.includes(x)) out.near.push(x); }
  } else { // not in the dictionary: words that end the same way on paper
    out.guessed = true; let t = tailOf(w), list = I.tails.get(t) || []; if (list.length < 5 && t.length > 2) list = list.concat(I.tails.get(t.replace(/^[aeiouy]+/, '')) || []);
    out.rhymes = [...new Set(list)].filter(x => x !== w).slice(0, max); if (out.rhymes.length) { const k = I.word.get(out.rhymes[0]); out.key = k ? k.key : ''; }
  }
  return out;
}
