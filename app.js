import { FLOORS, MAX_MINUTES, MINUTES, cleanPhone, parseHash, stateOf, topicFor } from './core.js';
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
  if (!place) {
    const { now: at, board } = await call(API);
    skew = at - Date.now() / 1000;
    for (const m of machines) m.run = board[name(m)] ? { end: board[name(m)] } : null;
    return;
  }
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

// Browser storage is what makes a number belong to one device.
const stored = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
let draft = '';
const register = (m) => act(async () => {
  if (!cleanPhone(draft)) return 'Enter a 10 digit mobile number. For other countries start with + and the code.';
  let device = stored('device');
  if (!device) {
    device = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('device', device); } catch { return 'This browser is not saving data. Open the page outside private mode.'; }
  }
  const { ok, phone } = await send({ topic: m.topic, action: 'register', device, phone: draft });
  if (!ok) return 'That number is already in use on another phone. Remove it there first.';
  localStorage.setItem('phone', phone);
  draft = '';
  return 'Number saved on this phone.';
});

const forget = (m) => act(async () => {
  if (!confirm('Remove your number from this site?')) return '';
  await send({ topic: m.topic, action: 'forget', device: stored('device') });
  localStorage.removeItem('phone');
  await load();
  return 'Your number was removed.';
});

const start = (m, minutes) => act(async () => {
  const { ok, register: unknown } = await send({ topic: m.topic, action: 'start', minutes, device: stored('device') });
  await load();
  if (unknown) { localStorage.removeItem('phone'); return 'Please save your number again.'; }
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

function phoneForm(m) {
  const input = el('input', { id: 'phone', type: 'tel', autocomplete: 'tel', required: true, value: draft, oninput: () => { draft = input.value; } });
  return el('form', { onsubmit: (e) => { e.preventDefault(); register(m); } },
    el('label', { htmlFor: 'phone', textContent: 'Your phone number' }),
    input, el('button', { className: 'main', textContent: 'Save and continue' }),
    el('p', { className: 'small', textContent: 'You do this once. While you are using a machine, anyone who has scanned a sticker can see your number, so they can call you. It works on this phone only.' }));
}

function drawMachine(m) {
  const { s, text } = status(m);
  const box = el('section', {}, el('p', { className: `state ${s}`, textContent: text }));
  const own = stored('phone');
  if (s === 'free' && !own) box.append(phoneForm(m));
  else if (s === 'free') {
    box.append(el('p', { className: 'small', textContent: 'Starting a wash? Pick how long it takes.' }),
      el('div', { className: 'times' }, ...MINUTES.map((n) => el('button', { className: 'main', textContent: `${n} min`, onclick: () => start(m, n) }))), customTime(m),
      el('button', { textContent: `Remove my number (${own})`, onclick: () => forget(m) }));
  } else {
    if (m.run.phone === own && own) box.append(el('p', { textContent: 'You are using this machine.' }));
    else if (m.run.phone) box.append(el('a', { className: 'btn', href: `tel:${m.run.phone}`, textContent: `Used by ${m.run.phone}. Tap to call` }));
    if (s === 'busy') box.append(el('p', { className: 'small', textContent: `${Math.ceil((m.run.end - now()) / 60)} min left` }));
    box.append(el('button', { className: s === 'done' ? 'main' : '', textContent: 'The machine is empty now', onclick: () => free(m) }),
      el('a', { className: 'btn', href: `${NTFY}/${m.topic}`, target: '_blank', rel: 'noopener', textContent: 'Notify me when it is free' }),
      el('p', { className: 'small', textContent: 'Opens ntfy, a free notification app. Tap Subscribe there, no account needed.' }));
  }
  box.append(el('a', { className: 'btn', href: `https://wa.me/?text=${encodeURIComponent(`${name(m)}: ${text}`)}`, target: '_blank', rel: 'noopener', textContent: 'Share status on WhatsApp' }));
  app.replaceChildren(el('h1', { textContent: name(m) }), box,
    el('section', {}, el('h2', { textContent: `Also on floor ${m.floor}` }), ...machines.filter((x) => x.floor === m.floor && x !== m).map(row)), el('a', { className: 'btn', href: `#${place.key}`, textContent: 'See all floors' }));
}

// Without a sticker the board is read only, so rows are not links.
function row(m) {
  const { s, text } = status(m);
  return el(place ? 'a' : 'div', { className: 'row', ...(place && { href: `#${place.key}.${m.floor}.${m.machine}` }) },
    el('span', { textContent: `Machine ${m.machine}` }), el('b', { className: s, textContent: text }));
}

function drawAll() {
  app.replaceChildren(el('h1', { textContent: 'Washing machines' }), ...FLOORS.map((_, i) => el('section', {}, el('h2', { textContent: `Floor ${i + 1}` }),
    ...machines.filter((m) => m.floor === i + 1).map(row))), ...(place ? [] : [el('p', { className: 'small', textContent: 'To start a wash or mark a machine empty, scan the QR sticker on it.' })]));
}

function draw() {
  if (!machines) return;
  const m = machines.find((x) => x.floor === place?.floor && x.machine === place.machine);
  if (m) drawMachine(m); else drawAll();
}

const refresh = async () => {
  if (busy || document.hidden || !machines) return;
  try { await load(); note.textContent = ''; if (![...app.querySelectorAll('input')].some((i) => i.value)) draw(); } // keep what is being typed
  catch (e) { note.textContent = (e instanceof TypeError ? 'No connection.' : e.message) + ' What you see may be old.'; }
};

async function open() {
  let saved = null;
  try { saved = localStorage.getItem('key'); } catch { /* private window */ }
  place = parseHash(location.hash) ?? (location.hash ? null : saved && parseHash(`#${saved}`));
  if (place) try { localStorage.setItem('key', place.key); } catch { /* private window */ }
  machines = await Promise.all(FLOORS.flatMap((n, i) => Array.from({ length: n }, async (_, j) => ({ floor: i + 1, machine: j + 1, run: null, topic: place && await topicFor(place.key, i + 1, j + 1) }))));
  try { await load(); note.textContent = ''; draw(); }
  catch (e) { app.replaceChildren(el('h1', { textContent: 'Washing machines' }), el('button', { textContent: 'Try again', onclick: open })); note.textContent = e instanceof TypeError ? 'No connection. Check your internet.' : e.message; }
}
addEventListener('hashchange', open);
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 60_000);
open();
