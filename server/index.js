import pg from 'pg';
import { createHandler } from './handler.js';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
pool.on('error', (e) => console.error('idle connection dropped:', e.message));

const notify = async (topic, title) => {
  try {
    await fetch(`https://ntfy.sh/${topic}`, { method: 'POST', body: 'Free now', headers: { Title: title, Priority: '4' }, signal: AbortSignal.timeout(5000) });
  } catch (e) { console.error('notification failed:', e.message); }
};

export default { fetch: createHandler(async (sql, params) => (await pool.query(sql, params)).rows, notify) };
