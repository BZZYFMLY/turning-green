// Client of the Cloudflare room spike: joins a room over WebSocket, measures latency and keeps the
// room's command log. Two tabs (or two machines) in the same room must show the same log hash.

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// The page talks to the Worker on its own origin; ?server=wss://… points it at another one.
const serverBase = params.get('server') ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;

$('room').value = (params.get('room') ?? randomRoomCode()).toUpperCase();
$('name').value = localStorage.getItem('cfSpikeName') ?? '';
$('loc').value = params.get('loc') ?? '';

let ws = null;
let state = null; // set by 'welcome'
let timers = [];

function randomRoomCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 5 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
}

function setStatus(text, kind = '') {
  $('status').textContent = text;
  $('status').className = `status ${kind}`;
}

function fill(dl, rows) {
  dl.replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    return [dt, dd];
  }));
}

function percentile(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

const ms = (v) => (v === null ? '–' : `${Math.round(v)} ms`);
const stat = (arr) => (arr.length ? `p50 ${ms(percentile(arr, 50))} · p95 ${ms(percentile(arr, 95))} · n=${arr.length}` : '–');
const keepLast = (arr, v, n = 200) => { arr.push(v); if (arr.length > n) arr.shift(); };

// FNV-1a over the log in order: the same log gives the same hash in every browser.
function fnv(hash, text) {
  let h = hash;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function connect(event) {
  event.preventDefault();
  if (ws) return;
  const room = $('room').value.trim().toUpperCase();
  const name = $('name').value.trim();
  localStorage.setItem('cfSpikeName', name);
  const url = new URL(`${serverBase}/ws`);
  url.searchParams.set('room', room);
  if (name) url.searchParams.set('name', name);
  if ($('loc').value) url.searchParams.set('loc', $('loc').value);

  const share = new URL(location.href);
  share.search = '';
  share.searchParams.set('room', room);
  if (params.get('server')) share.searchParams.set('server', params.get('server'));
  $('share').innerHTML = `Meghívó link: <a href="${share}" target="_blank">${share}</a>`;

  setStatus('Kapcsolódás…');
  const t0 = performance.now();
  ws = new WebSocket(url);
  ws.onopen = () => setStatus(`Kapcsolódva (${Math.round(performance.now() - t0)} ms).`, 'ok');
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = (e) => {
    setStatus(`A kapcsolat bezárult (${e.code}${e.reason ? `: ${e.reason}` : ''}).`, e.code === 1000 ? '' : 'err');
    teardown();
  };
  ws.onerror = () => setStatus('Kapcsolódási hiba (fut a Worker?).', 'err');
  setButtons(true);
}

function teardown() {
  timers.forEach(clearInterval);
  timers = [];
  ws = null;
  $('auto').checked = false;
  setButtons(false);
}

function setButtons(connected) {
  $('connect').disabled = connected;
  $('disconnect').disabled = !connected;
  for (const id of ['send', 'auto', 'stats']) $(id).disabled = !connected;
}

function send(msg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function onMessage(m) {
  switch (m.t) {
    case 'welcome':
      state = {
        ...m,
        members: [],
        log: [],
        hash: 0x811c9dc5,
        offsets: [], // [rtt, offset] samples; the lowest-rtt one estimates the server clock
        rtt: [],
        bounce: [],
        margins: [],
        late: 0,
        errors: 0,
        sent: 0,
        lastStats: null,
      };
      for (const entry of m.log) addEntry(entry, false);
      timers.push(setInterval(() => send({ t: 'ping', id: crypto.randomUUID(), c: performance.timeOrigin + performance.now() }), 1000));
      timers.push(setInterval(() => {
        if (state.members.length > 1) send({ t: 'bounce', id: crypto.randomUUID(), c: performance.now() });
      }, 1000));
      timers.push(setInterval(() => { if ($('auto').checked) sendCommand(); }, 200));
      break;

    case 'members':
      if (state) state.members = m.members;
      break;

    case 'pong': {
      const now = performance.timeOrigin + performance.now();
      const rtt = now - m.c;
      keepLast(state.rtt, rtt);
      keepLast(state.offsets, [rtt, m.s - (m.c + rtt / 2)], 30);
      break;
    }

    case 'bounce': // someone measures the way to us: send it straight back
      send({ t: 'bounced', id: m.id, to: m.from, c: m.c });
      break;

    case 'bounced':
      keepLast(state.bounce, (performance.now() - m.c) / 2);
      break;

    case 'cmd':
      addEntry(m, true);
      break;

    case 'stats':
      state.lastStats = m;
      break;

    case 'error':
      if (state) state.errors += 1;
      setStatus(`Szerverhiba: ${m.reason}`, 'err');
      break;
  }
  render();
}

function serverOffset() {
  if (!state.offsets.length) return null;
  return state.offsets.reduce((best, s) => (s[0] < best[0] ? s : best))[1];
}

function addEntry(entry, live) {
  state.hash = fnv(state.hash, `${entry.seq}|${entry.tick}|${entry.uid}|${JSON.stringify(entry.cmd)};`);
  const offset = serverOffset();
  let margin = null;
  if (live && offset !== null) {
    const serverNow = performance.timeOrigin + performance.now() + offset;
    margin = state.startedAt + (entry.tick * state.tickMs) / state.speed - serverNow;
    keepLast(state.margins, margin);
    if (margin < 0) state.late += 1;
  }
  state.log.push({ ...entry, margin });
}

function sendCommand() {
  state.sent += 1;
  send({ t: 'cmd', cmd: { type: 'build', kind: 'wind-turbine', x: Math.floor(Math.random() * 64), y: Math.floor(Math.random() * 64) } });
}

function render() {
  if (!state) return;
  fill($('conn'), [
    ['Szoba', `${state.room} (${state.speed}× sebesség)`],
    ['Az én uid-om', `${state.uid} (${state.name})`],
    ['Worker colo', state.workerColo],
    ['Durable Object colo', state.doColo],
    ['Szerveróra eltérése', serverOffset() === null ? '–' : ms(serverOffset())],
  ]);
  $('members').replaceChildren(...state.members.map((p) => {
    const li = document.createElement('li');
    li.textContent = `${p.name} · ${p.uid} · ${p.workerColo}${p.uid === state.uid ? ' (én)' : ''}`;
    return li;
  }));
  fill($('latency'), [
    ['Kliens ↔ DO (oda-vissza)', stat(state.rtt)],
    ['Kliens → DO → másik kliens', state.members.length > 1 ? stat(state.bounce) : 'egyedül vagy a szobában'],
    ['Tartalék a tickig', stat(state.margins)],
    ['Késve érkezett', String(state.late)],
  ]);
  const s = state.lastStats;
  fill($('ledger'), [
    ['Bejegyzések', String(state.log.length)],
    ['Napló-hash', state.hash.toString(16).padStart(8, '0')],
    ['Elküldött parancs', String(state.sent)],
    ['Hibaüzenet', String(state.errors)],
    ['Szerver (utolsó lekérés)', s ? `${s.logRows} sor · ${(s.dbBytes / 1024).toFixed(1)} KB · ${s.members} tag` : '–'],
  ]);
  $('log').replaceChildren(...state.log.slice(-100).reverse().map((e) => {
    const li = document.createElement('li');
    li.value = e.seq;
    li.textContent = `tick ${e.tick} · ${e.uid} · ${e.cmd?.type ?? '?'} (${e.cmd?.x},${e.cmd?.y})${e.margin === null ? '' : ` · ${ms(e.margin)}`}`;
    if (e.margin !== null && e.margin < 0) li.className = 'late';
    else if (e.uid === state.uid) li.className = 'mine';
    return li;
  }));
}

$('join').addEventListener('submit', connect);
$('disconnect').addEventListener('click', () => ws?.close(1000, 'bye'));
$('send').addEventListener('click', sendCommand);
$('stats').addEventListener('click', () => send({ t: 'stats' }));
