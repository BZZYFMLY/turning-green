// The same bot game as botGame.mjs, on the production Firebase multiplayer (Auth + Realtime Database), for comparison.
//
// N bots sign in, save a profile, one creates a room, the others join and get READY, the creator starts it, and every
// bot runs the game's own LedgerDriver (game/src/session/LedgerDriver.js) on its own simulation: the log, the clock,
// the day-hash votes and the checkpoints are exactly the game's. The bots play with the same decisions as the
// Cloudflare bots (botBrain.mjs). Every SDK call goes through a thin wrapper that counts the bytes each client
// downloads and uploads (the JSON payload, without protocol overhead) and the writes.
//
// Runs against the Firebase emulators only (the bots sign in with unsigned test tokens, which only the emulator takes):
//   cd game && npm run emulators          (another terminal)
//   node scripts/firebaseBotGame.mjs --players 8 --minutes 60 --speed 1 --seed 4243 --tag A
//
// Writes a summary to stdout and the full result to results/firebase-bot-game-<code>.json.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Simulation, newGameState } from '../../../game/src/sim/simulation.js';
import { LedgerDriver } from '../../../game/src/session/LedgerDriver.js';
import { createRoom, joinRoom, startRoom, setReady, playerOrder } from '../../../game/src/net/rooms.js';
import { saveProfile } from '../../../game/src/net/profile.js';
import { runLog, stateHash, tickOf, TICKS_PER_DAY } from '../../../game/src/sim/replay.js';
import { decide, botTraits, DECIDE_EVERY, pct, round } from './botBrain.mjs';

// The firebase package lives in game/node_modules.
const gameRequire = createRequire(new URL('../../../game/package.json', import.meta.url));
const load = (name) => import(pathToFileURL(gameRequire.resolve(name)).href);
const { initializeApp, deleteApp } = await load('firebase/app');
const { initializeAuth, inMemoryPersistence, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } = await load('firebase/auth');
const RealD = await load('firebase/database');

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]?.startsWith('--') ? 'true' : all[i + 1] ?? 'true']);
  return acc;
}, []));
const PLAYERS = Number(args.players ?? 8);
const MINUTES = Number(args.minutes ?? 60);
const SPEED = Number(args.speed ?? 1);
const SEED = Number(args.seed ?? 4243);
const TAG = String(args.tag ?? 'A').replace(/[^A-Za-z]/g, '').slice(0, 3) || 'A';
const LETTERS = 'abcdefghij';

const config = {
  apiKey: 'demo-key', projectId: 'turning-green-game', appId: 'demo',
  databaseURL: 'https://turning-green-game-default-rtdb.europe-west1.firebasedatabase.app',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const size = (v) => (v === null || v === undefined ? 0 : Buffer.byteLength(JSON.stringify(v)));

/** The database module with every read and write counted for one client. */
function meteredD(stats) {
  const down = (s) => { stats.down += size(s?.val?.()) + (s?.key ? s.key.length : 0); stats.events += 1; };
  const listen = (fn) => (q, cb, ...rest) => fn(q, (s, ...more) => { down(s); return cb(s, ...more); }, ...rest);
  const write = (v) => { stats.up += size(v); stats.writes += 1; };
  return {
    ...RealD,
    onValue: listen(RealD.onValue),
    onChildAdded: listen(RealD.onChildAdded),
    onChildChanged: listen(RealD.onChildChanged),
    onChildRemoved: listen(RealD.onChildRemoved),
    get: async (q) => { const s = await RealD.get(q); down(s); return s; },
    set: (ref, v) => { write(v); return RealD.set(ref, v); },
    update: (ref, v) => { write(v); return RealD.update(ref, v); },
    push: (ref, v) => { if (v !== undefined) write(v); return RealD.push(ref, v); },
    runTransaction: (ref, fn, ...rest) => RealD.runTransaction(ref, (cur) => { const next = fn(cur); write(next); return next; }, ...rest),
  };
}

async function client(name) {
  const app = initializeApp(config, `${name}-${Date.now()}`);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = RealD.getDatabase(app);
  RealD.connectDatabaseEmulator(db, '127.0.0.1', 9000);
  const token = JSON.stringify({ sub: `${name}-${Date.now()}`, email: `${name}-${Date.now()}@example.com`, email_verified: true });
  const user = (await signInWithCredential(auth, GoogleAuthProvider.credential(token))).user;
  const stats = { down: 0, up: 0, events: 0, writes: 0 };
  const D = meteredD(stats);
  let offset = 0;
  RealD.onValue(RealD.ref(db, '.info/serverTimeOffset'), (s) => { offset = Number(s.val()) || 0; });
  let profile = null;
  RealD.onValue(RealD.ref(db, `profiles/${user.uid}`), (s) => { profile = s.val(); });
  const conn = { D, db, uid: user.uid, photo: null, serverNow: () => Date.now() + offset, get profile() { return profile; }, get game() { return null; } };
  return { app, conn, stats, name };
}

async function main() {
  console.log(`firebase emulator: ${PLAYERS} bots, ${MINUTES} min real time at ${SPEED}x (seed ${SEED}, tag ${TAG})`);
  const clients = [];
  for (let k = 0; k < PLAYERS; k++) clients.push(await client(`bot${TAG}${LETTERS[k]}`));
  for (const [k, c] of clients.entries()) await saveProfile(c.conn, { name: `Bot ${TAG} ${LETTERS[k]}`, color: k % 8 });
  for (let t = 0; t < 100 && !clients.every((c) => c.conn.profile); t++) await sleep(50);

  const host = clients[0];
  const code = await createRoom(host.conn, { seed: SEED, visibility: 'private', name: `Bots ${TAG}`, maxPlayers: PLAYERS });
  for (const c of clients.slice(1)) {
    await joinRoom(c.conn, code);
    await setReady(c.conn, code, SEED, true);
  }
  const { D, db } = host.conn;
  const meta0 = (await RealD.get(RealD.ref(db, `rooms/${code}/meta`))).val();
  const players = (await RealD.get(RealD.ref(db, `rooms/${code}/players`))).val();
  const order = playerOrder(meta0, players);
  await startRoom(host.conn, code, order);
  const meta = (await RealD.get(RealD.ref(db, `rooms/${code}/meta`))).val();
  console.log(`room ${code} started, ${order.length} players, start in ${Math.round(meta.startAt - host.conn.serverNow())} ms`);
  void D;

  // Speed: the game changes it by a vote of the players; all bots vote yes at once.
  // A late entry (onStale) or a day this browser lost (onDesync) restarts the game, as in GameScene: here from the seed,
  // with a new driver that reads the whole log again.
  const startDriver = (bot) => {
    bot.drv?.dispose();
    bot.sim = new Simulation(newGameState(meta.seed, meta.order), { viewer: bot.conn.uid });
    bot.drv = new LedgerDriver(bot.sim, { conn: bot.conn, code, seed: meta.seed, order: meta.order, startAt: meta.startAt }, {
      onStale: () => { bot.stale += 1; bot.restart = true; },
      onDesync: (day, hash) => { bot.desync.push({ day, hash }); bot.restart = true; },
      onRejected: (r) => { bot.rejected[r] = (bot.rejected[r] ?? 0) + 1; },
    });
  };
  const bots = clients.map((c, k) => {
    const bot = { ...c, index: k, ...botTraits(meta.seed, k), stale: 0, restarts: 0, desync: [], rejected: {}, cmds: 0 };
    startDriver(bot);
    return bot;
  });
  await sleep(Math.max(0, meta.startAt - host.conn.serverNow()) + 300);
  if (SPEED !== 1) {
    bots[0].drv.propose('speed', SPEED);
    await sleep(1500);
    for (const b of bots.slice(1)) b.drv.vote(true);
  }

  const started = Date.now();
  const end = started + MINUTES * 60_000;
  let nextReport = started + 60_000;
  const perMinuteWrites = [];
  let lastWrites = 0;
  while (Date.now() < end) {
    for (const b of bots) {
      if (b.restart) { b.restart = false; b.restarts += 1; startDriver(b); }
      const before = tickOf(b.sim);
      b.drv.update();
      const now = tickOf(b.sim);
      // The bot's decision moments it passed in this update (usually none or one).
      for (let t = before + 1; t <= now; t++) {
        if (t % DECIDE_EVERY !== b.phase) continue;
        for (const cmd of decide(b.sim, b.conn.uid, b.rand)) {
          const res = b.drv.submit(cmd);
          if (res.ok) b.cmds += 1;
        }
      }
    }
    if (Date.now() >= nextReport) {
      const writes = bots.reduce((s, b) => s + b.stats.writes, 0);
      perMinuteWrites.push(writes - lastWrites);
      lastWrites = writes;
      console.log(`  ${perMinuteWrites.length} min: day ${Math.floor(tickOf(bots[0].sim) / TICKS_PER_DAY)}, writes ${writes} (+${perMinuteWrites.at(-1)}), log ${bots[0].drv.log.length}, down ${(bots.reduce((s, b) => s + b.stats.down, 0) / 1e6).toFixed(2)} MB`);
      nextReport += 60_000;
    }
    await sleep(25);
  }

  // Stop playing, let the last entries arrive, bring everyone to the same tick and compare.
  await sleep(2500);
  for (const b of bots) b.drv.update();
  const finalTick = Math.max(...bots.map((b) => tickOf(b.sim)));
  for (const b of bots) runLog(b.sim, b.drv.log.filter((e) => b.drv.onTime(e)), finalTick);
  const finalHashes = bots.map((b) => stateHash(b.sim));
  const offline = new Simulation(newGameState(meta.seed, meta.order));
  runLog(offline, bots[0].drv.log.filter((e) => bots[0].drv.onTime(e)), finalTick);

  // The day votes the drivers wrote (rooms/{code}/hashes/{day}/{uid}) and what the room stores.
  const hashes = (await RealD.get(RealD.ref(db, `rooms/${code}/hashes`))).val() ?? {};
  const voteDays = Object.keys(hashes).map(Number).sort((a, b) => a - b);
  const agreeDays = voteDays.filter((d) => new Set(Object.values(hashes[d]).map((v) => v.h)).size === 1 && Object.keys(hashes[d]).length === PLAYERS);
  const stored = {};
  for (const part of ['log', 'hashes', 'checkpoints', 'meta', 'players', 'online', 'votes', 'ballots']) {
    stored[part] = size((await RealD.get(RealD.ref(db, `rooms/${code}/${part}`))).val());
  }
  const realMinutes = (Date.now() - started) / 60_000;
  const totalDown = bots.reduce((s, b) => s + b.stats.down, 0);
  const totalUp = bots.reduce((s, b) => s + b.stats.up, 0);
  const totalWrites = bots.reduce((s, b) => s + b.stats.writes, 0);
  const logLen = bots[0].drv.log.length;
  const late = bots[0].drv.log.filter((e) => !bots[0].drv.onTime(e)).length;

  const result = {
    backend: 'firebase-emulator', room: code, players: PLAYERS, speed: SPEED, seed: meta.seed,
    realMinutes: Number(realMinutes.toFixed(2)),
    gameDays: Number((finalTick / TICKS_PER_DAY).toFixed(2)),
    finalTick,
    commands: { sent: bots.reduce((s, b) => s + b.cmds, 0), logEntries: logLen, lateSkipped: late },
    writes: { total: totalWrites, perMinute: perMinuteWrites, perRealHour: Math.round(totalWrites / (realMinutes / 60)) },
    bytes: {
      downloadedTotal: totalDown, uploadedTotal: totalUp, downloadEvents: bots.reduce((s, b) => s + b.stats.events, 0),
      downloadedPerRealHourMB: Number((totalDown / 1e6 / (realMinutes / 60)).toFixed(2)),
      downloadedPerClientPerHourMB: Number((totalDown / 1e6 / (realMinutes / 60) / PLAYERS).toFixed(2)),
      storedByPart: stored,
      storedTotal: Object.values(stored).reduce((s, v) => s + v, 0),
    },
    connections: PLAYERS,
    determinism: {
      voteDays: voteDays.length, voteDaysAllAgree: agreeDays.length,
      finalHashes, offlineHash: stateHash(offline),
      allEqual: new Set([...finalHashes, stateHash(offline)]).size === 1,
      stale: bots.reduce((s, b) => s + b.stale, 0),
      restarts: bots.reduce((s, b) => s + b.restarts, 0),
      desync: bots.flatMap((b) => b.desync),
    },
    rejected: bots.map((b) => b.rejected),
    companies: bots[0].sim.companies.map((c) => ({ id: c.id.slice(0, 6), money: Math.round(c.money), units: c.units.length, out: !!c.out })),
  };
  mkdirSync(new URL('../results/', import.meta.url), { recursive: true });
  writeFileSync(new URL(`../results/firebase-bot-game-${code}.json`, import.meta.url), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));

  for (const b of bots) { b.drv.dispose(); await deleteApp(b.app).catch(() => {}); }
  process.exit(result.determinism.allEqual ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
