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

const D = 'd'.repeat(32), E = 'e'.repeat(32);
const reg = (device, phone, topic = T) => post({ topic, action: 'register', device, phone });

test('a number belongs to one device, and a device needs one to start', async () => {
  assert.deepEqual(await post({ topic: T, action: 'start', minutes: 30, device: D }), { status: 200, ok: false, register: true });
  assert.equal((await reg(D, '98765 43210', U)).ok, false, 'needs a real sticker');
  assert.equal((await reg(D, '98765 43210')).phone, '+919876543210');
  assert.equal((await reg(D, '+91 9876543210')).ok, true, 'saving again is fine');
  assert.equal((await reg(E, '09876543210')).ok, false, 'same number, second device');
  assert.equal((await reg(D, '9876543211')).ok, false, 'second number, same device');
  assert.equal((await reg(E, '12345')).status, 400);
  assert.equal((await reg(E, '9876543211')).ok, true);
});
test('the number shows only while the machine is in use, and forgetting removes it', async () => {
  await post({ topic: T, action: 'start', minutes: 30, device: D });
  const { id, phone } = (await get(T)).machines[T];
  assert.equal(phone, '+919876543210');
  await post({ topic: T, action: 'forget', device: D });
  assert.equal((await get(T)).machines[T].phone, null);
  await post({ topic: T, action: 'free', run: id });
  sent.length = 0;
  assert.equal((await reg(D, '9876543210')).ok, true, 'free to register again');
  assert.ok(!JSON.stringify((await db.query('SELECT * FROM people')).rows).includes(D), 'raw device id is not stored');
});
test('two people start at once: one wins, then freeing notifies once', async () => {
  const both = await Promise.all([post({ topic: T, action: 'start', minutes: 47, device: D }), post({ topic: T, action: 'start', minutes: 30, device: E })]);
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
  await post({ topic: T, action: 'start', minutes: 30, device: D });
  assert.equal((await post({ topic: T, action: 'free', run: 'old' })).ok, false);
  assert.ok((await get(T)).machines[T]);
});
test('unknown machines and bad input change nothing', async () => {
  assert.equal((await post({ topic: U, action: 'start', minutes: 30, device: D })).ok, false);
  assert.deepEqual((await get(`${U},junk'--`)).machines, {});
  for (const b of ['', 'null', '{', { topic: T }, { topic: 'x', action: 'free' }, ...[0, -5, 1.5, 241, '30', null].map((minutes) => ({ topic: T, action: 'start', minutes, device: D })), 'x'.repeat(600)]) assert.equal((await post(b)).status, 400);
});
test('the public board shows status but no numbers, ids or topics', async () => {
  await db.query('UPDATE machines SET run_id = NULL');
  await post({ topic: T, action: 'start', minutes: 30, device: D });
  const res = await handle(new Request('http://x/')), text = await res.text(), { now, board } = JSON.parse(text);
  assert.ok(Math.abs(board['Floor 1, Machine 1'] - now - 1800) < 5);
  assert.deepEqual(Object.keys(JSON.parse(text)), ['now', 'board']);
  assert.ok(!text.includes('98765') && !text.includes('ww-'));
});
