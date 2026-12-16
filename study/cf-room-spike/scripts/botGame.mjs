// A longer bot game through the Room Durable Object (plans/crazygames-cloudflare-alternative.md 6.3/C and 6.2/2).
//
// N bots join one room. Each runs its own copy of the production simulation (game/src/sim, not copied), fed only by the
// command log the room sends out, and plays with the decisions of game/scripts/detBot.js on its own view of the game:
// sellAll, unlock, build around its home, setOff, setReserve. The room gives every command its order and tick.
// At the end of every game day every bot takes the state hash; they must all agree. At the end a late observer joins,
// gets the whole log, replays it from the seed and must reach the same hash, and the log is replayed offline as well.
//
//   node scripts/botGame.mjs --server wss://tg-cf-room-spike.<account>.workers.dev --players 5 --minutes 15 --speed 5
//   node scripts/botGame.mjs --server ws://localhost:5191 --minutes 2 --speed 10      (local: npm run dev)
//
// Writes a summary to stdout and the full result to results/bot-game-<room>.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { newGameState } from '../../../game/src/sim/simulation.js';
import { restore, runLog, stateHash, tickOf, TICKS_PER_DAY } from '../../../game/src/sim/replay.js';
import { decide, botTraits, DECIDE_EVERY, pct, round } from './botBrain.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]?.startsWith('--') ? 'true' : all[i + 1] ?? 'true']);
  return acc;
}, []));
const SERVER = args.server ?? 'ws://localhost:5191';
const PLAYERS = Number(args.players ?? 5);
const MINUTES = Number(args.minutes ?? 15);
const SPEED = Number(args.speed ?? 5);
const SEED = Number(args.seed ?? 4242);
const ROOM = (args.room ?? `B${Math.random().toString(36).slice(2, 7)}`).toUpperCase();
const PING_EVERY_MS = 5000;
const CHAOS = args.chaos === 'true'; // test of the reconnect: every 15 s one bot's connection is cut

const IDS = Array.from({ length: PLAYERS }, (_, k) => `p${k + 1}`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One connection to the room, with its own simulation driven by the room's log. */
class Bot {
  constructor(player, index, { observer = false } = {}) {
    this.player = player; // p1..pN, or null for the observer
    this.observer = observer;
    Object.assign(this, botTraits(SEED, index)); // rand, phase: the bots decide at different moments, like players
    this.sim = restore(newGameState(SEED, IDS));
    this.seats = new Map(); // room uid -> player id, from the 'seat' entries of the log
    this.pending = []; // log entries not applied yet, in the room's order
    this.all = []; // every entry, for the offline replay
    this.lastSeq = 0;
    this.dayHashes = {};
    this.stats = {
      sent: 0, cmds: 0, dropped: 0, pings: 0, rtt: [], margins: [], late: 0, stale: 0, resyncs: 0,
      reconnects: 0, downMs: 0, closes: {}, errors: {}, results: { ok: 0, refused: 0 },
    };
    this.offsets = [];
    this.finished = false;
    this.lastHeard = Date.now();
  }

  /** Opens the connection; resolves at the room's welcome. After a drop it connects again by itself. */
  connect() {
    return new Promise((resolve, reject) => {
      const url = new URL(`${SERVER}/ws`);
      url.searchParams.set('room', ROOM);
      url.searchParams.set('name', this.player ?? 'observer');
      url.searchParams.set('speed', String(SPEED));
      const ws = new WebSocket(url);
      this.ws = ws;
      let welcomed = false;
      ws.onerror = () => { if (!welcomed) reject(new Error(`${this.player ?? 'observer'}: connection failed`)); };
      ws.onclose = (e) => {
        this.stats.closes[e.code] = (this.stats.closes[e.code] ?? 0) + 1;
        if (welcomed && !this.finished && ws === this.ws) this.reconnect();
      };
      ws.onmessage = (e) => {
        this.lastHeard = Date.now();
        const m = JSON.parse(e.data);
        if (m.t === 'welcome') {
          welcomed = true;
          this.welcome = m;
          this.offsets.push([Infinity, m.serverNow - Date.now()]);
          for (const entry of m.log) this.receive(entry, false);
          // A new connection has a new uid in the room: take the seat again.
          if (this.player && this.seated !== undefined) this.send({ t: 'cmd', cmd: { type: 'seat', player: this.player } });
          resolve();
        } else if (m.t === 'cmd') this.receive(m, true);
        else if (m.t === 'pong') {
          const rtt = Date.now() - m.c;
          this.stats.rtt.push(rtt);
          this.offsets.push([rtt, m.s - (m.c + rtt / 2)]);
        } else if (m.t === 'stats') this.lastStats = m;
        else if (m.t === 'error') this.stats.errors[m.reason] = (this.stats.errors[m.reason] ?? 0) + 1;
      };
    });
  }

  /** Tries again every 2 s until it is back (a full room may still count the dead socket for a while). */
  async reconnect() {
    if (this.reconnecting) return;
    this.reconnecting = true;
    const down = Date.now();
    this.stats.reconnects += 1;
    while (!this.finished) {
      await sleep(2000);
      try {
        await this.connect();
        break;
      } catch {
        // try again
      }
    }
    this.stats.downMs += Date.now() - down;
    this.reconnecting = false;
  }

  /** Heartbeat: nothing from the room for 15 s (pongs come every 5 s) means a dead connection, e.g. a network drop. */
  watchdog() {
    if (this.finished || this.reconnecting || Date.now() - this.lastHeard < 15_000) return;
    this.stats.closes.silent = (this.stats.closes.silent ?? 0) + 1;
    const dead = this.ws;
    dead.onclose = null;
    dead.onmessage = null;
    try { dead.close(4001, 'silent'); } catch { /* gone */ }
    this.reconnect();
  }

  send(msg) {
    if (this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    this.stats.sent += 1;
    return true;
  }

  offset() {
    return this.offsets.reduce((best, s) => (s[0] < best[0] ? s : best))[1];
  }

  /** The room's current tick, from the estimated server clock. */
  roomTick() {
    const { startedAt, tickMs, speed } = this.welcome;
    return Math.floor(((Date.now() + this.offset() - startedAt) * speed) / tickMs);
  }

  receive(entry, live) {
    if (entry.seq <= this.lastSeq) return; // already here (the welcome after a reconnect repeats the log)
    this.lastSeq = entry.seq;
    if (entry.cmd?.type === 'seat' && IDS.includes(entry.cmd.player)) this.seats.set(entry.uid, entry.cmd.player);
    const e = { tick: entry.tick, cmd: entry.cmd, uid: this.seats.get(entry.uid) ?? entry.uid, seq: entry.seq };
    this.all.push(e);
    if (live) {
      const { startedAt, tickMs, speed } = this.welcome;
      const margin = startedAt + (entry.tick * tickMs) / speed - (Date.now() + this.offset());
      this.stats.margins.push(margin);
      if (margin < 0) this.stats.late += 1;
    }
    // An entry for a tick this simulation already ran: the game restarts from a checkpoint (onStale); here from the
    // seed, replaying the whole log.
    if (entry.tick <= tickOf(this.sim)) {
      this.stats.stale += 1;
      this.needsResync = true;
    } else this.pending.push(e);
  }

  resync() {
    this.needsResync = false;
    this.stats.resyncs += 1;
    const to = tickOf(this.sim);
    this.sim = restore(newGameState(SEED, IDS));
    const log = this.all.filter((e) => e.cmd?.type !== 'seat');
    runLog(this.sim, log, to, { onTick: (t) => { if (t % TICKS_PER_DAY === 0) this.dayHashes[t / TICKS_PER_DAY] = stateHash(this.sim); } });
    this.pending = log.filter((e) => e.tick > to);
  }

  /** Runs the simulation up to the room's tick, applying the log, and plays at this bot's moments. */
  advance() {
    if (this.needsResync) this.resync();
    const to = this.roomTick();
    if (to <= tickOf(this.sim)) return;
    runLog(this.sim, this.pending, to, {
      onResult: (_e, res) => { if (res.ok) this.stats.results.ok += 1; else this.stats.results.refused += 1; },
      onTick: (t) => {
        if (t % TICKS_PER_DAY === 0) this.dayHashes[t / TICKS_PER_DAY] = stateHash(this.sim);
        if (!this.observer && this.seated && t % DECIDE_EVERY === this.phase) {
          for (const cmd of decide(this.sim, this.player, this.rand)) {
            if (this.send({ t: 'cmd', cmd })) this.stats.cmds += 1;
            else this.stats.dropped += 1;
          }
        }
      },
    });
    const done = tickOf(this.sim);
    this.pending = this.pending.filter((e) => e.tick > done);
  }

  ping() {
    this.send({ t: 'ping', id: this.stats.pings++, c: Date.now() });
  }
}

async function main() {
  console.log(`room ${ROOM} on ${SERVER}: ${PLAYERS} bots, ${MINUTES} min real time at ${SPEED}x (seed ${SEED})`);
  const bots = IDS.map((id, k) => new Bot(id, k));
  for (const b of bots) await b.connect();
  for (const b of bots) b.send({ t: 'cmd', cmd: { type: 'seat', player: b.player } });
  await sleep(300);
  for (const b of bots) b.seated = true;
  const { doColo, workerColo, speed, delayTicks } = bots[0].welcome;
  console.log(`worker ${workerColo}, DO ${doColo}, speed ${speed}x, K = ${delayTicks} ticks`);

  const started = Date.now();
  const end = started + MINUTES * 60_000;
  const perMinute = [];
  let lastSent = 0;
  let nextPing = 0;
  let nextChaos = Date.now() + 15_000;
  let nextReport = started + 60_000;
  while (Date.now() < end) {
    for (const b of bots) b.advance();
    for (const b of bots) b.watchdog();
    if (CHAOS && Date.now() >= nextChaos) {
      const victim = bots[Math.floor(Math.random() * bots.length)];
      victim.ws.close(4000, 'chaos');
      nextChaos = Date.now() + 15_000;
    }
    if (Date.now() >= nextPing) {
      for (const b of bots) b.ping();
      nextPing = Date.now() + PING_EVERY_MS;
    }
    if (Date.now() >= nextReport) {
      const sent = bots.reduce((s, b) => s + b.stats.sent, 0);
      perMinute.push(sent - lastSent);
      lastSent = sent;
      const day = Math.floor(tickOf(bots[0].sim) / TICKS_PER_DAY);
      console.log(`  ${perMinute.length} min: day ${day}, ${sent} messages so far (${perMinute.at(-1)} in the last minute), log ${bots[0].all.length} entries`);
      nextReport += 60_000;
    }
    await sleep(25);
  }

  // Stop playing, let the last commands arrive and run past their tick.
  for (const b of bots) b.seated = false;
  await sleep(2500);
  for (const b of bots) b.advance();
  // Every bot to the same tick: the furthest one's (the others are at most a tick or two behind).
  const finalTick = Math.max(...bots.map((b) => tickOf(b.sim)));
  for (const b of bots) {
    runLog(b.sim, b.pending, finalTick, { onTick: (t) => { if (t % TICKS_PER_DAY === 0) b.dayHashes[t / TICKS_PER_DAY] = stateHash(b.sim); } });
  }

  // The players leave (a full room of 8 has no seat for a 9th), then a late observer joins: it gets the whole log in
  // its welcome and replays it from the seed up to the bots' tick.
  for (const b of bots) { b.finished = true; b.ws.close(1000, 'done'); }
  await sleep(500);
  const observer = new Bot(null, PLAYERS, { observer: true });
  await observer.connect();
  observer.send({ t: 'stats' });
  await sleep(1000);
  runLog(observer.sim, observer.pending, finalTick, {
    onTick: (t) => { if (t % TICKS_PER_DAY === 0) observer.dayHashes[t / TICKS_PER_DAY] = stateHash(observer.sim); },
  });

  // Offline replay of bot 1's log (with the seats resolved) from the seed: the log alone is the game.
  const offline = restore(newGameState(SEED, IDS));
  runLog(offline, bots[0].all.filter((e) => e.cmd?.type !== 'seat'), finalTick);

  const realMinutes = (Date.now() - started) / 60_000;
  const days = Object.keys(bots[0].dayHashes).map(Number).sort((a, b) => a - b);
  const dayAgree = days.filter((d) => bots.every((b) => b.dayHashes[d] === bots[0].dayHashes[d]) && observer.dayHashes[d] === bots[0].dayHashes[d]);
  const allRtt = bots.flatMap((b) => b.stats.rtt);
  const allMargins = bots.flatMap((b) => b.stats.margins);
  const cmds = bots.reduce((s, b) => s + b.stats.cmds, 0);
  const sent = bots.reduce((s, b) => s + b.stats.sent, 0);
  const finalHashes = bots.map((b) => (tickOf(b.sim) === finalTick ? stateHash(b.sim) : `(tick ${tickOf(b.sim)})`));
  const companies = bots[0].sim.companies.map((c) => ({ id: c.id, money: Math.round(c.money), units: c.units.length, out: !!c.out }));

  const result = {
    room: ROOM, server: SERVER, players: PLAYERS, speed, seed: SEED, doColo, workerColo, delayTicks,
    realMinutes: Number(realMinutes.toFixed(2)),
    gameDays: Number((finalTick / TICKS_PER_DAY).toFixed(2)),
    finalTick,
    commands: { sent: cmds, logEntries: bots[0].all.length, applied: bots[0].stats.results.ok, refusedBySim: bots[0].stats.results.refused },
    messages: { incomingTotal: sent + observer.stats.sent, perMinute, perMinuteAvg: Number((sent / realMinutes).toFixed(1)) },
    sqlRows: { written: bots[0].all.length, perRealHour: Math.round(bots[0].all.length / (realMinutes / 60)), perGameDay: Number((bots[0].all.length / (finalTick / TICKS_PER_DAY)).toFixed(1)) },
    serverStats: observer.lastStats ?? null,
    latency: { rttP50: round(pct(allRtt, 50)), rttP95: round(pct(allRtt, 95)), marginP5: round(pct(allMargins, 5)), marginP50: round(pct(allMargins, 50)), late: bots.reduce((s, b) => s + b.stats.late, 0), stale: bots.reduce((s, b) => s + b.stats.stale, 0) },
    errors: bots.map((b) => b.stats.errors),
    network: {
      reconnects: bots.reduce((s, b) => s + b.stats.reconnects, 0),
      downSeconds: Math.round(bots.reduce((s, b) => s + b.stats.downMs, 0) / 1000),
      droppedCommands: bots.reduce((s, b) => s + b.stats.dropped, 0),
      resyncs: bots.reduce((s, b) => s + b.stats.resyncs, 0),
      closes: bots.map((b) => b.stats.closes),
    },
    determinism: {
      days: days.length,
      daysAllAgree: dayAgree.length,
      finalHashes,
      observerHash: stateHash(observer.sim),
      offlineHash: stateHash(offline),
      allEqual: new Set([...finalHashes, stateHash(observer.sim), stateHash(offline)]).size === 1,
    },
    companies,
  };

  mkdirSync(new URL('../results/', import.meta.url), { recursive: true });
  writeFileSync(new URL(`../results/bot-game-${ROOM}.json`, import.meta.url), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
  observer.finished = true;
  observer.ws.close(1000, 'done');
  await sleep(300);
  process.exit(result.determinism.allEqual ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
