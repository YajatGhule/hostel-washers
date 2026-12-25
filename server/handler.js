import { validMinutes } from '../core.js';

// Only topics already in the table exist, so strangers cannot add rows or guess a machine.
const TOPIC = /^ww-[0-9a-f]{32}$/;
const CORS = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
const reply = (body, status = 200) => Response.json(body, { status, headers: CORS });

/** query(sql, params) -> rows; notify(topic, title) tells subscribers and must not throw. */
export const createHandler = (query, notify) => async (request) => {
  try {
    if (request.method === 'GET') {
      const topics = (new URL(request.url).searchParams.get('t') ?? '').split(',').filter((t) => TOPIC.test(t)).slice(0, 40);
      const rows = await query('SELECT topic, run_id, extract(epoch from ends_at)::float8 AS ends FROM machines WHERE topic = ANY($1)', [topics]);
      return reply({ now: Date.now() / 1000, machines: Object.fromEntries(rows.map((r) => [r.topic, r.run_id ? { id: r.run_id, end: r.ends } : null])) });
    }
    if (request.method !== 'POST') return reply({ error: 'Not allowed' }, 405);
    const text = await request.text();
    let body;
    try { body = text.length < 500 ? JSON.parse(text) : null; } catch { body = null; }
    if (!TOPIC.test(body?.topic)) return reply({ error: 'Bad request' }, 400);
    if (body.action === 'start') {
      if (!validMinutes(body.minutes)) return reply({ error: 'Bad request' }, 400);
      // One statement, so of two people starting at once only one gets a row back.
      const rows = await query(`UPDATE machines SET run_id = gen_random_uuid()::text, ends_at = now() + $2::int * interval '1 minute'
        WHERE topic = $1 AND run_id IS NULL RETURNING run_id`, [body.topic, body.minutes]);
      return reply({ ok: rows.length === 1 });
    }
    if (body.action === 'free') {
      // Names the wash being ended, so an old page cannot free a wash that started later.
      const rows = await query('UPDATE machines SET run_id = NULL, ends_at = NULL WHERE topic = $1 AND run_id = $2 RETURNING label', [body.topic, String(body.run)]);
      if (rows.length) await notify(body.topic, rows[0].label);
      return reply({ ok: rows.length === 1 });
    }
    return reply({ error: 'Bad request' }, 400);
  } catch (e) {
    console.error('request failed:', e.message);
    return reply({ error: 'The status service had a problem. Try again.' }, 500);
  }
};
