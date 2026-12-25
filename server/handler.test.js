import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { createHandler } from './handler.js';

const T = 'ww-' + 'a'.repeat(32), U = 'ww-' + 'b'.repeat(32);
const db = new PGlite();
await db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
await db.query('INSERT INTO machines (topic, label) VALUES ($1, $2)', [T, 'Floor 1, Machine 1']);
const sent = [];
const handle = createHandler(async (q, p) => (await db.query(q, p)).rows, async (...a) => { sent.push(a); });
const post = async (b) => { const r = await handle(new Request('http://x/', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) })); return { status: r.status, ...(await r.json()) }; };
const get = async (t) => (await handle(new Request(`http://x/?t=${t}`))).json();

test('two people start at once: one wins, then freeing notifies once', async () => {
  const both = await Promise.all([post({ topic: T, action: 'start', minutes: 47 }), post({ topic: T, action: 'start', minutes: 30 })]);
  assert.deepEqual(both.map((r) => r.ok).sort(), [false, true]);
  const { now, machines } = await get(T);
  const left = (machines[T].end - now) / 60;
  assert.ok(Math.abs(left - 47) < 0.1 || Math.abs(left - 30) < 0.1);
  const run = machines[T].id;
  const frees = await Promise.all([post({ topic: T, action: 'free', run }), post({ topic: T, action: 'free', run })]);
  assert.deepEqual(frees.map((r) => r.ok).sort(), [false, true]);
  assert.deepEqual(sent, [[T, 'Floor 1, Machine 1']]);
  assert.equal((await get(T)).machines[T], null);
});
test('an old page cannot free a later wash', async () => {
  await post({ topic: T, action: 'start', minutes: 30 });
  assert.equal((await post({ topic: T, action: 'free', run: 'old' })).ok, false);
  assert.ok((await get(T)).machines[T]);
});
test('unknown machines and bad input change nothing', async () => {
  assert.equal((await post({ topic: U, action: 'start', minutes: 30 })).ok, false);
  assert.deepEqual((await get(`${U},junk'--`)).machines, {});
  for (const b of ['', 'null', '{', { topic: T }, { topic: 'x', action: 'free' }, ...[0, -5, 1.5, 241, '30', null].map((minutes) => ({ topic: T, action: 'start', minutes })), 'x'.repeat(600)]) assert.equal((await post(b)).status, 400);
});
