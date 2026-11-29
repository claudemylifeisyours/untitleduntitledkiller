// The offline rhyme dictionary (shared/rhyme.js + shared/rhyme-data.js). Run: node --test shared/rhyme.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { RHYME_DATA } from './rhyme-data.js';
import { rhymeLoad, rhymes, syllables, lineSyllables, cleanWord } from './rhyme.js';
rhymeLoad(RHYME_DATA);

test('the dictionary is small', () => { assert.ok(RHYME_DATA.length < 120000, 'size ' + RHYME_DATA.length); });
test('exact rhymes', () => {
  const r = rhymes('love'); assert.ok(r.rhymes.includes('above') && r.rhymes.includes('dove') && r.rhymes.includes('of') || r.rhymes.includes('above'), r.rhymes.slice(0, 12).join());
  assert.ok(!r.rhymes.includes('love') && !r.guessed && r.syl === 1);
  assert.ok(rhymes('night').rhymes.includes('light') && rhymes('night').rhymes.includes('fight') && rhymes('time').rhymes.includes('crime'));
  assert.ok(rhymes('Money').rhymes.includes('honey') || rhymes('money').rhymes.includes('sunny'), rhymes('money').rhymes.slice(0, 10).join());
});
test('near rhymes: the same vowel, a cousin of the last consonant', () => {
  const r = rhymes('time'); assert.ok(r.near.includes('mine') || r.near.includes('line'), r.near.slice(0, 20).join()); assert.ok(r.near.every(w => !r.rhymes.includes(w)));
});
test('long words with no exact rhyme offer words that end on the same last syllable', () => { const r = rhymes('beautiful'); assert.equal(r.rhymes.length, 0); assert.ok(r.ends.length > 0, 'ends'); });
test('words that are not in the dictionary are matched by how they end', () => {
  const r = rhymes('zxflight'); assert.equal(r.guessed, true); assert.ok(r.rhymes.includes('light') || r.rhymes.includes('night'), r.rhymes.slice(0, 8).join());
  assert.equal(rhymes('').rhymes.length, 0); assert.equal(cleanWord("Runnin'"), 'running'); assert.ok(rhymes("flowin'").rhymes.length > 0);
});
test('syllables: exact for known words, a good guess for the rest', () => {
  assert.equal(syllables('beautiful'), 3); assert.equal(syllables('love'), 1); assert.equal(syllables('fire'), 2); assert.equal(syllables('radio'), 3); assert.equal(syllables('xyzzyqa'), 3);
  assert.equal(lineSyllables("I've been running through the night"), 7); assert.equal(lineSyllables(''), 0);
});
test('selecting something that is not a word gives nothing, not an error', () => { assert.deepEqual(rhymes('1234').rhymes, []); assert.deepEqual(rhymes('!!!').near, []); });
