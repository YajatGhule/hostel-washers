// Pure logic, shared by the page and the tests.
export const FLOORS = [2, 2, 3];
export const MINUTES = [30, 60, 90];
export const MAX_MINUTES = 240;
export const validMinutes = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_MINUTES;

/** "#key.3.2" -> {key, floor, machine}; "#key" -> {key}. Null if malformed or not a real machine. */
export function parseHash(hash) {
  const m = /^#([A-Za-z0-9_-]{16,64})(?:\.(\d)\.(\d))?$/.exec(hash);
  if (!m) return null;
  if (!m[2]) return { key: m[1] };
  const floor = +m[2], machine = +m[3];
  return machine >= 1 && machine <= (FLOORS[floor - 1] ?? 0) ? { key: m[1], floor, machine } : null;
}

/** The ntfy topic is a hash of the key on the sticker, so it cannot be worked out from this public code. */
export async function topicFor(key, floor, machine) {
  const bytes = new TextEncoder().encode(`${key}|${floor}|${machine}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'ww-' + [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const stateOf = (run, now) => (!run ? 'free' : now < run.end ? 'busy' : 'done');

/** "098765 43210" or "+91 98765-43210" -> "+919876543210"; other countries need the +code. Null if it is not a number. */
export function cleanPhone(text) {
  const s = String(text).replace(/[\s().-]/g, '');
  const indian = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(s);
  if (indian) return `+91${indian[1]}`;
  return /^\+(?!91)[1-9]\d{7,14}$/.test(s) ? s : null;
}
