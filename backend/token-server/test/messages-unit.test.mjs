// Unit tests for the parts of src/messages.js that don't need the worker: the live fan-out (ChatHub, which the
// ChatRoom Durable Object wraps) and the PIN lockout rule. Run: node --test test/messages-unit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChatHub, pinAttempt, MAX_PIN_TRIES } from '../src/messages.js';

function room(...metas) {
  const socks = metas.map(meta => ({ meta, sent: [], closed: null, send(d) { if (this.closed) throw new Error('closed'); this.sent.push(JSON.parse(d)); }, close(code) { this.closed = code; } }));
  let t = 0; const hub = new ChatHub({ sockets: () => socks.filter(s => !s.closed), meta: s => s.meta, now: () => t });
  return { hub, socks, tick: ms => { t += ms; } };
}

test('publish reaches every socket except the device that caused it', () => {
  const { hub, socks } = room({ uid: 'a', device: 'a1' }, { uid: 'a', device: 'a2' }, { uid: 'b', device: 'b1' });
  assert.equal(hub.publish({ t: 'message', id: 'm1', except: 'a1' }), 2);
  assert.deepEqual(socks.map(s => s.sent.length), [0, 1, 1]);
  assert.equal(socks[1].sent[0].except, undefined, 'the except field is not sent');
  assert.equal(hub.publish({ t: 'read', uid: 'b', seq: 3 }), 3);
});

test('kick closes only that member\'s sockets', () => {
  const { hub, socks } = room({ uid: 'a', device: 'a1' }, { uid: 'c', device: 'c1' }, { uid: 'c', device: 'c2' });
  assert.equal(hub.publish({ t: 'kick', uid: 'c' }), 2);
  assert.deepEqual(socks.map(s => s.closed), [null, 4003, 4003]);
  assert.equal(hub.publish({ t: 'message' }), 1, 'kicked sockets get nothing more');
});

test('client messages: ping, typing (throttled), junk ignored', () => {
  const { hub, socks, tick } = room({ uid: 'a', device: 'a1', chatId: 'c' }, { uid: 'b', device: 'b1', chatId: 'c' });
  hub.receive(socks[0], JSON.stringify({ t: 'ping' })); assert.equal(socks[0].sent.at(-1).t, 'pong');
  hub.receive(socks[0], JSON.stringify({ t: 'typing' })); hub.receive(socks[0], JSON.stringify({ t: 'typing' }));
  assert.equal(socks[1].sent.filter(e => e.t === 'typing').length, 1, 'one typing event per 2 seconds');
  assert.equal(socks[0].sent.filter(e => e.t === 'typing').length, 0, 'not echoed back');
  assert.deepEqual(socks[1].sent.at(-1), { t: 'typing', chatId: 'c', uid: 'a' });
  tick(2001); hub.receive(socks[0], JSON.stringify({ t: 'typing' })); assert.equal(socks[1].sent.filter(e => e.t === 'typing').length, 2);
  const before = socks[1].sent.length;
  for (const junk of ['not json', 'x'.repeat(2000), JSON.stringify({ t: 'message', id: 'fake' }), new Uint8Array(3)]) hub.receive(socks[0], junk);
  assert.equal(socks[1].sent.length, before, 'clients cannot inject other events');
});

test('PIN lockout rule', () => {
  let row = { verifier: 'v', tries: 0, locked: 0 };
  for (let i = 1; i < MAX_PIN_TRIES; i++) { const r = pinAttempt(row, 'x'); assert.equal(r.ok, false); assert.equal(r.triesLeft, MAX_PIN_TRIES - i); row = r.row; }
  const good = pinAttempt(row, 'v'); assert.equal(good.ok, true); assert.equal(good.row.tries, 0, 'a right PIN resets the count');
  const last = pinAttempt(row, 'x'); assert.equal(last.locked, true); assert.equal(last.row.locked, 1);
  assert.equal(pinAttempt(last.row, 'v').ok, false); assert.equal(pinAttempt({ verifier: 'v', tries: MAX_PIN_TRIES, locked: 0 }, 'v').ok, false);
  assert.equal(pinAttempt({ verifier: 'v', tries: 0, locked: 0 }, 'vv').ok, false, 'length differences are wrong too');
});
