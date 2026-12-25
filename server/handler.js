import { createHash } from 'node:crypto';
import { cleanPhone, validMinutes } from '../core.js';

// Only topics already in the table exist, so strangers cannot add rows or guess a machine.
const TOPIC = /^ww-[0-9a-f]{32}$/;
const DEVICE = /^[0-9a-f]{32}$/;
const CORS = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
const reply = (body, status = 200) => Response.json(body, { status, headers: CORS });

/** query(sql, params) -> rows; notify(topic, title) tells subscribers and must not throw. */
export const createHandler = (query, notify) => async (request) => {
  try {
    if (request.method === 'GET') {
      if (!new URL(request.url).searchParams.has('t')) {
        // The public board: anyone can read it, so no phone numbers, run ids or topics.
        const rows = await query('SELECT label, extract(epoch from ends_at)::float8 AS ends FROM machines', []);
        return reply({ now: Date.now() / 1000, board: Object.fromEntries(rows.map((r) => [r.label, r.ends])) });
      }
      const topics = (new URL(request.url).searchParams.get('t') ?? '').split(',').filter((t) => TOPIC.test(t)).slice(0, 40);
      const rows = await query('SELECT topic, run_id, extract(epoch from ends_at)::float8 AS ends, phone FROM machines LEFT JOIN people USING (device) WHERE topic = ANY($1)', [topics]);
      return reply({ now: Date.now() / 1000, machines: Object.fromEntries(rows.map((r) => [r.topic, r.run_id ? { id: r.run_id, end: r.ends, phone: r.phone } : null])) });
    }
    if (request.method !== 'POST') return reply({ error: 'Not allowed' }, 405);
    const text = await request.text();
    let body;
    try { body = text.length < 500 ? JSON.parse(text) : null; } catch { body = null; }
    if (!TOPIC.test(body?.topic)) return reply({ error: 'Bad request' }, 400);
    const device = DEVICE.test(body.device) ? createHash('sha256').update(body.device).digest('hex') : null;
    if (body.action === 'register') {
      const phone = cleanPhone(body.phone);
      if (!device || !phone) return reply({ error: 'That phone number does not look right.' }, 400);
      // Needs a real machine, so only someone who has scanned a sticker can save a number.
      const rows = await query(`INSERT INTO people (device, phone) SELECT $1, $2 WHERE EXISTS (SELECT 1 FROM machines WHERE topic = $3)
        ON CONFLICT DO NOTHING RETURNING phone`, [device, phone, body.topic]);
      if (rows.length) return reply({ ok: true, phone });
      const mine = await query('SELECT 1 FROM people WHERE device = $1 AND phone = $2', [device, phone]);
      return reply({ ok: mine.length === 1, phone });
    }
    if (body.action === 'forget') {
      await query('DELETE FROM people WHERE device = $1', [device]);
      return reply({ ok: true });
    }
    if (body.action === 'start') {
      if (!device || !validMinutes(body.minutes)) return reply({ error: 'Bad request' }, 400);
      // One statement, so of two people starting at once only one gets a row back.
      const rows = await query(`UPDATE machines SET run_id = gen_random_uuid()::text, ends_at = now() + $2::int * interval '1 minute', device = $3
        WHERE topic = $1 AND run_id IS NULL AND EXISTS (SELECT 1 FROM people WHERE device = $3) RETURNING run_id`, [body.topic, body.minutes, device]);
      if (rows.length) return reply({ ok: true });
      const known = await query('SELECT 1 FROM people WHERE device = $1', [device]);
      return reply({ ok: false, register: known.length === 0 });
    }
    if (body.action === 'free') {
      // Names the wash being ended, so an old page cannot free a wash that started later.
      const rows = await query('UPDATE machines SET run_id = NULL, ends_at = NULL, device = NULL WHERE topic = $1 AND run_id = $2 RETURNING label', [body.topic, String(body.run)]);
      if (rows.length) await notify(body.topic, rows[0].label);
      return reply({ ok: rows.length === 1 });
    }
    return reply({ error: 'Bad request' }, 400);
  } catch (e) {
    console.error('request failed:', e.message);
    return reply({ error: 'The status service had a problem. Try again.' }, 500);
  }
};
