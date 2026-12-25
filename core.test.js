import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, replay, stateOf, topicFor } from './core.js';
const start = (id, time, m = 'm30') => ({ id, time, tags: ['ww-start', m] });
const free = (time) => ({ id: 'f', time, tags: ['ww-free'] });

test('free, busy, done with clothes inside, free again', () => {
  assert.equal(stateOf(replay([]), 0), 'free');
  const run = replay([start('a', 1000)]);
  assert.equal(stateOf(run, 1000 + 1799), 'busy');
  assert.equal(stateOf(run, 1000 + 1800), 'done');
  assert.equal(replay([free(2000), start('a', 1000)]), null);
});
test('the first of two people to start wins, a later wash replaces a finished one', () => {
  assert.equal(replay([start('a', 1000), start('b', 1001)]).id, 'a');
  assert.equal(replay([start('a', 1000), start('b', 9000)]).id, 'b');
});
test('unknown messages and made-up durations are ignored', () => {
  assert.equal(replay([start('a', 1, 'm9999'), { id: 'x', time: 2 }]), null);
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
