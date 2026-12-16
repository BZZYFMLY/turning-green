// Abuse test for plan 6.3/D: what a hostile client can do to a room, and what it costs.
// Run it before and after a protection change and compare (results/abuse-<label>.json):
//   node scripts/abuse.mjs --server wss://tg-cf-room-spike.<account>.workers.dev --label before
// Scenarios:
//   origin   - a foreign site's Origin, an allowed CG Origin, and no Origin at all (a non-browser client)
//   flood    - one socket sends commands far over the per-connection limit
//   big      - a command over the size limit
//   full     - a 9th member in a room of 8
//   cycle    - reconnect cycling: short connections to new rooms, each with a burst of commands
//   connect  - many new connections (and new rooms) from one address in a short time
import { writeFileSync, mkdirSync } from 'node:fs';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const SERVER = (args.server ?? 'ws://localhost:5191').replace(/\/$/, '');
const LABEL = args.label ?? 'run';
const FLOOD_PER_SEC = Number(args.floodRate ?? 200);
const FLOOD_SECONDS = Number(args.floodSeconds ?? 10);
const CONNECTS = Number(args.connects ?? 100);
const CG_ORIGIN = 'https://tg-connection-probe.game-files.crazygames.com';

const rand = (n) => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Opens a socket and resolves once it is open (with the welcome) or has failed/closed.
function open(room, { origin, wait = 5000 } = {}) {
  return new Promise((resolve) => {
    const headers = origin ? { Origin: origin } : {};
    const ws = new WebSocket(`${SERVER}/ws?room=${room}&name=abuse`, { headers });
    const r = { ws, opened: false, welcome: false, closeCode: null, error: null, msgs: [] };
    const timer = setTimeout(() => resolve(r), wait);
    ws.onopen = () => { r.opened = true; };
    ws.onerror = (e) => { r.error = e.message ?? 'error'; };
    ws.onclose = (e) => { r.closeCode = e.code; clearTimeout(timer); resolve(r); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      r.msgs.push(m);
      if (m.t === 'welcome') { r.welcome = true; clearTimeout(timer); resolve(r); }
    };
  });
}

function close(r) {
  try { r.ws.close(1000); } catch { /* already closed */ }
}

async function origins() {
  const out = {};
  for (const [name, origin] of [['foreign', 'https://evil.example'], ['crazygames', CG_ORIGIN], ['none', null]]) {
    const r = await open(`AB${rand(6)}`, { origin });
    out[name] = { origin, connected: r.welcome, closeCode: r.closeCode, error: r.error };
    close(r);
  }
  return out;
}

async function flood() {
  const room = `AB${rand(6)}`;
  const r = await open(room, { origin: CG_ORIGIN });
  if (!r.welcome) return { error: 'could not connect' };
  const counts = { sent: 0, accepted: 0, rateLimited: 0, otherErrors: 0 };
  r.ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'cmd') counts.accepted++;
    else if (m.t === 'error' && m.reason === 'rate-limited') counts.rateLimited++;
    else if (m.t === 'error') counts.otherErrors++;
  };
  const started = Date.now();
  const total = FLOOD_PER_SEC * FLOOD_SECONDS;
  const batch = Math.max(1, Math.round(FLOOD_PER_SEC / 20)); // 20 batches a second
  while (counts.sent < total && r.ws.readyState === WebSocket.OPEN) {
    for (let i = 0; i < batch && counts.sent < total; i++) {
      r.ws.send(JSON.stringify({ t: 'cmd', cmd: { type: 'noop', n: counts.sent } }));
      counts.sent++;
    }
    await sleep(50);
  }
  await sleep(1500);
  const closedByServer = r.ws.readyState !== WebSocket.OPEN;
  counts.seconds = Math.round((Date.now() - started) / 100) / 10;
  counts.closedByServer = closedByServer;
  counts.closeCode = r.closeCode;
  // How many rows the flood left in the room's log (a fresh observer asks).
  const obs = await open(room, { origin: CG_ORIGIN });
  counts.logRowsAfter = obs.msgs.find((m) => m.t === 'welcome')?.log?.length ?? null;
  close(obs);
  close(r);
  return counts;
}

async function big() {
  const r = await open(`AB${rand(6)}`, { origin: CG_ORIGIN });
  const reply = new Promise((resolve) => {
    r.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'error' || m.t === 'cmd') resolve(m); // skip the member list
    };
    setTimeout(() => resolve(null), 3000);
  });
  r.ws.send(JSON.stringify({ t: 'cmd', cmd: { type: 'x', pad: 'x'.repeat(2000) } }));
  const m = await reply;
  close(r);
  return { reply: m?.t === 'error' ? m.reason : m?.t ?? 'none' };
}

async function full() {
  const room = `AB${rand(6)}`;
  const members = [];
  for (let i = 0; i < 8; i++) members.push(await open(room, { origin: CG_ORIGIN }));
  const ninth = await open(room, { origin: CG_ORIGIN });
  const result = {
    first8Connected: members.filter((m) => m.welcome).length,
    ninthConnected: ninth.welcome,
    ninthError: ninth.msgs.find((m) => m.t === 'error')?.reason ?? null,
    ninthCloseCode: ninth.closeCode,
  };
  for (const m of [...members, ninth]) close(m);
  return result;
}

async function connect() {
  const started = Date.now();
  const results = await Promise.all(
    Array.from({ length: CONNECTS }, async (_, i) => {
      await sleep(i * 20); // CONNECTS in about CONNECTS*20 ms
      return open(`AB${rand(6)}`, { origin: CG_ORIGIN, wait: 8000 });
    }),
  );
  const r = {
    attempted: CONNECTS,
    connected: results.filter((x) => x.welcome).length,
    refused: results.filter((x) => !x.welcome).length,
    seconds: Math.round((Date.now() - started) / 100) / 10,
  };
  results.forEach(close);
  return r;
}

// Reconnect cycling: many short connections, each to a new room, each sending a burst of commands.
async function cycle() {
  const CONNS = Number(args.cycleConns ?? 20);
  const PER = Number(args.cyclePer ?? 15);
  let sent = 0;
  let accepted = 0;
  let refusedConnects = 0;
  const started = Date.now();
  for (let i = 0; i < CONNS; i++) {
    const r = await open(`AB${rand(6)}`, { origin: CG_ORIGIN });
    if (!r.welcome) {
      refusedConnects++;
      continue;
    }
    r.ws.onmessage = (e) => {
      if (JSON.parse(e.data).t === 'cmd') accepted++;
    };
    for (let k = 0; k < PER; k++) {
      r.ws.send(JSON.stringify({ t: 'cmd', cmd: { type: 'noop', k } }));
      sent++;
    }
    await sleep(700);
    close(r);
  }
  return { connections: CONNS, sent, accepted, refusedConnects, seconds: Math.round((Date.now() - started) / 100) / 10 };
}

const report = { label: LABEL, server: SERVER, startedAt: new Date().toISOString() };
const only = args.only ? args.only.split(',') : null; // e.g. --only connect
for (const [name, fn] of Object.entries({ origins, big, full, flood, cycle, connect })) {
  if (only && !only.includes(name)) continue;
  process.stdout.write(`${name}… `);
  report[name] = await fn();
  console.log(JSON.stringify(report[name]));
}
report.endedAt = new Date().toISOString();
mkdirSync(new URL('../results/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../results/abuse-${LABEL}.json`, import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
process.exit(0);
