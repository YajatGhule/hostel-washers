// Pure logic, shared by the page and the tests.
export const FLOORS = [2, 2, 3];
export const MINUTES = [30, 45, 60, 90];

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

/** Replays one machine's messages, oldest first. Times come from the ntfy server, not from phones. */
export function replay(messages) {
  let run = null;
  for (const m of [...messages].sort((a, b) => a.time - b.time)) {
    const tags = m.tags ?? [];
    if (tags.includes('ww-free')) run = null;
    else if (tags.includes('ww-start')) {
      const minutes = MINUTES.find((n) => tags.includes(`m${n}`));
      // Two people starting at once: the first one wins.
      if (minutes && !(run && m.time < run.end)) run = { id: m.id, end: m.time + minutes * 60 };
    }
  }
  return run;
}

export const stateOf = (run, now) => (!run ? 'free' : now < run.end ? 'busy' : 'done');
