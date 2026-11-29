// bh-contrast: the contrast guard runs in three pages. The phone app and the share page import it from src/inkguard.js; the
// desktop page (index.html, one file) carries the same function word for word. These checks keep the copies the same and the
// pages wired up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inkGuard, inkGuardJS } from '../src/inkguard.js';
import { mobilePage } from '../src/mobile.js';

const START = '/* inkguard:start (the same function as backend/token-server/src/inkguard.js) */\n', END = '/* inkguard:end */';

test('the desktop page carries the same contrast guard', () => {
  const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
  const a = html.indexOf(START), b = html.indexOf(END, a);
  assert.ok(a > 0 && b > a, 'index.html has the inkguard block');
  assert.equal(html.slice(a + START.length, b).trim(), inkGuard.toString().trim(), 'index.html and src/inkguard.js differ: copy the function across');
  assert.match(html, /const INK = inkGuard\(\{/, 'the desktop page starts the guard');
});

test('the guard is plain page script', () => {
  assert.ok(inkGuardJS.startsWith('var inkGuard = function inkGuard(opt) {'));
  assert.doesNotThrow(() => new Function(inkGuardJS + '\nreturn inkGuard;'));
  assert.ok(!/<\/script/i.test(inkGuardJS), 'no closing script tag inside');
});

test('the phone app includes and starts the guard', () => {
  const page = mobilePage({ apiKey: 'x', authDomain: 'x', projectId: 'demo' });
  assert.ok(page.includes('function inkGuard(opt)'));
  assert.match(page, /var INK = inkGuard\(\{ layers: '\.pw-wash'/);
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  scripts.forEach(s => assert.doesNotThrow(() => new Function(s), 'the page script parses'));
});
