import { FLOORS, MAX_MINUTES, MINUTES, parseHash, stateOf, topicFor } from './core.js';
import { API } from './config.js';

const NTFY = 'https://ntfy.sh';
const app = document.getElementById('app');
const note = document.getElementById('note');
let place, machines, busy = false;
let skew = 0; // server clock minus this phone's clock, in seconds
const now = () => Date.now() / 1000 + skew;

const clock = (s) => new Date(s * 1000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const name = (m) => `Floor ${m.floor}, Machine ${m.machine}`;
const status = (m) => {
  const s = stateOf(m.run, now());
  return { s, text: { free: 'Free', busy: `In use until ${m.run && clock(m.run.end)}`, done: 'Done, clothes still inside' }[s] };
};
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

async function call(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'The status service is not answering. Try again in a minute.');
  return data;
}

async function load() {
  const data = await call(`${API}?t=${machines.map((m) => m.topic).join(',')}`);
  skew = data.now - Date.now() / 1000;
  if (!machines.every((m) => m.topic in data.machines)) throw new Error('This sticker is not recognised.');
  for (const m of machines) m.run = data.machines[m.topic];
}

const send = (body) => call(API, { method: 'POST', body: JSON.stringify(body) });

async function act(fn) {
  if (busy) return;
  busy = true;
  app.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try { note.textContent = (await fn()) ?? ''; }
  catch (e) { note.textContent = e instanceof TypeError ? 'No connection. Check your internet.' : e.message; }
  busy = false;
  draw();
}

const start = (m, minutes) => act(async () => {
  const { ok } = await send({ topic: m.topic, action: 'start', minutes });
  await load();
  return ok ? 'Started. Scan again when you take your clothes out.' : 'Someone else just started this machine.';
});

const free = (m) => act(async () => {
  if (stateOf(m.run, now()) === 'busy' && !confirm('The timer is still running. Is the machine really empty?')) return '';
  const { ok } = await send({ topic: m.topic, action: 'free', run: m.run.id });
  await load();
  return ok ? 'Thanks. Everyone waiting has been notified.' : 'Someone already updated this machine.';
});

function customTime(m) {
  // The browser checks the limits and shows its own message.
  const input = el('input', { id: 'custom', type: 'number', inputMode: 'numeric', min: 1, max: MAX_MINUTES, step: 1, required: true, placeholder: '1 to ' + MAX_MINUTES });
  return el('form', { onsubmit: (e) => { e.preventDefault(); start(m, input.valueAsNumber); } },
    el('label', { htmlFor: 'custom', className: 'small', textContent: 'Or set your own time, in minutes' }),
    el('div', { className: 'custom' }, input, el('button', { textContent: 'Start' })));
}

function drawMachine(m) {
  const { s, text } = status(m);
  const box = el('section', {}, el('p', { className: `state ${s}`, textContent: text }));
  if (s === 'free') {
    box.append(el('p', { className: 'small', textContent: 'Starting a wash? Pick how long it takes.' }),
      el('div', { className: 'times' }, ...MINUTES.map((n) => el('button', { className: 'main', textContent: `${n} min`, onclick: () => start(m, n) }))), customTime(m));
  } else {
    if (s === 'busy') box.append(el('p', { className: 'small', textContent: `${Math.ceil((m.run.end - now()) / 60)} min left` }));
    box.append(el('button', { className: s === 'done' ? 'main' : '', textContent: 'The machine is empty now', onclick: () => free(m) }),
      el('a', { className: 'btn', href: `${NTFY}/${m.topic}`, target: '_blank', rel: 'noopener', textContent: 'Notify me when it is free' }),
      el('p', { className: 'small', textContent: 'Opens ntfy, a free notification app. Tap Subscribe there, no account needed.' }));
  }
  box.append(el('a', { className: 'btn', href: `https://wa.me/?text=${encodeURIComponent(`${name(m)}: ${text}`)}`, target: '_blank', rel: 'noopener', textContent: 'Share status on WhatsApp' }));
  app.replaceChildren(el('h1', { textContent: name(m) }), box, el('a', { className: 'btn', href: `#${place.key}`, textContent: 'See all machines' }));
}

function drawAll() {
  app.replaceChildren(el('h1', { textContent: 'Washing machines' }), ...FLOORS.map((_, i) => el('section', {}, el('h2', { textContent: `Floor ${i + 1}` }),
    ...machines.filter((m) => m.floor === i + 1).map((m) => {
      const { s, text } = status(m);
      return el('a', { className: 'row', href: `#${place.key}.${m.floor}.${m.machine}` }, el('span', { textContent: `Machine ${m.machine}` }), el('b', { className: s, textContent: text }));
    }))));
}

function draw() {
  if (!machines) return;
  const m = machines.find((x) => x.floor === place.floor && x.machine === place.machine);
  if (m) drawMachine(m); else drawAll();
}

const refresh = async () => {
  if (busy || document.hidden || !machines) return;
  try { await load(); note.textContent = ''; if (!document.getElementById('custom')?.value) draw(); } // keep a half-typed time
  catch (e) { note.textContent = (e instanceof TypeError ? 'No connection.' : e.message) + ' What you see may be old.'; }
};

async function open() {
  let saved = null;
  try { saved = localStorage.getItem('key'); } catch { /* private window */ }
  place = parseHash(location.hash) ?? (location.hash ? null : saved && parseHash(`#${saved}`));
  if (!place) {
    machines = null;
    app.replaceChildren(el('h1', { textContent: 'Washing machines' }), el('p', { textContent: 'Scan the QR sticker on any washing machine to begin.' }));
    return;
  }
  try { localStorage.setItem('key', place.key); } catch { /* private window */ }
  machines = await Promise.all(FLOORS.flatMap((n, i) => Array.from({ length: n }, async (_, j) => ({ floor: i + 1, machine: j + 1, run: null, topic: await topicFor(place.key, i + 1, j + 1) }))));
  try { await load(); note.textContent = ''; draw(); }
  catch (e) { app.replaceChildren(el('h1', { textContent: 'Washing machines' }), el('button', { textContent: 'Try again', onclick: open })); note.textContent = e instanceof TypeError ? 'No connection. Check your internet.' : e.message; }
}
addEventListener('hashchange', open);
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 60_000);
open();
