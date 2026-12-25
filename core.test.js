import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPhone, parseHash, stateOf, topicFor } from './core.js';

test('free, busy, then done with clothes inside', () => {
  assert.equal(stateOf(null, 0), 'free');
  assert.equal(stateOf({ end: 100 }, 99), 'busy');
  assert.equal(stateOf({ end: 100 }, 100), 'done');
});
test('only real machines are accepted', () => {
  const k = 'abcdefghijklmnop';
  assert.deepEqual(parseHash(`#${k}.3.3`), { key: k, floor: 3, machine: 3 });
  assert.deepEqual(parseHash(`#${k}`), { key: k });
  for (const bad of ['', '#short.1.1', `#${k}.1.3`, `#${k}.4.1`, `#${k}.1.0`, `#${k}.0.1`]) assert.equal(parseHash(bad), null);
});
test('every machine has its own topic', async () => {
  const t = new Set(await Promise.all([[1, 1], [1, 2], [3, 3]].map(([f, m]) => topicFor('abcdefghijklmnop', f, m))));
  assert.equal(t.size, 3);
});

test('phone numbers are cleaned, and nonsense is refused', () => {
  for (const s of ['9876543210', '098765 43210', '+91 98765-43210', '919876543210']) assert.equal(cleanPhone(s), '+919876543210');
  assert.equal(cleanPhone('+44 7911 123456'), '+447911123456');
  for (const s of ['', '12345', '1234567890', '+91 12345', 'abc', '9876543210x', null]) assert.equal(cleanPhone(s), null);
});
