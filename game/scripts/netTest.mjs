// Multiplayer test against the Firebase emulators (plan C, phase 4): `npm run emulators`, then `npm run nettest`.
// Two clients (two Firebase apps, anonymous sign-in) create and join a room, the creator starts it, both send
// commands into the shared log through LedgerDriver, and at the end both simulations must be at the same tick with
// the same state hash. Also checks the database rules: a forged log entry, a join after the start, a second meta.
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, connectAuthEmulator, signInAnonymously } from 'firebase/auth';
import * as D from 'firebase/database';
import { Simulation, newGameState } from '../src/sim/simulation.js';
import { LedgerDriver } from '../src/session/LedgerDriver.js';
import { createRoom, joinRoom, startRoom, playerOrder, RoomError, watchPublicRooms, leaveRoom, setVisibility, sweepRooms, MAX_ROOMS, EMPTY_GRACE_MS } from '../src/net/rooms.js';
import { runLog, tickOf, stateHash } from '../src/sim/replay.js';

const config = {
  apiKey: 'demo-key', projectId: 'turning-green-game', appId: 'demo',
  databaseURL: 'https://turning-green-game-default-rtdb.europe-west1.firebasedatabase.app',
};
let failed = 0;
const check = (ok, label) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${label}`); if (!ok) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function client(name) {
  const app = initializeApp(config, name);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = D.getDatabase(app);
  D.connectDatabaseEmulator(db, '127.0.0.1', 9000);
  const user = (await signInAnonymously(auth)).user;
  let offset = 0;
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { offset = Number(s.val()) || 0; });
  return { app, conn: { D, db, uid: user.uid, serverNow: () => Date.now() + offset } };
}

/** A build command the company can afford on a free place near home (tried on a copy of the game). */
function buildNearHome(sim, player, slug) {
  const home = sim.company(player).p.home;
  for (let r = 6; r < 30; r += 2) for (const [di, dj] of [[r, 0], [0, r], [-r, 0], [0, -r], [r, r], [-r, r]]) {
    const test = new Simulation(structuredClone(sim.state), { viewer: player });
    const cmd = { type: 'build', slug, i: home.i + di, j: home.j + dj };
    if (test.company(player).build(slug, cmd.i, cmd.j).ok) return cmd;
  }
  throw new Error(`no place for ${slug}`);
}

const timeout = setTimeout(() => { console.error('FAIL  timed out (is the emulator running? npm run emulators)'); process.exit(1); }, 120000);
const a = await client('a');
const b = await client('b');
const c = await client('c');
console.log(`clients signed in: ${a.conn.uid.slice(0, 6)}, ${b.conn.uid.slice(0, 6)}, ${c.conn.uid.slice(0, 6)}`);

// Public and private rooms: only public lobbies are listed; any room can be joined with its code.
let listed = [];
const offList = watchPublicRooms(c.conn, (rooms) => { listed = rooms.map((r) => r.code); });
const waitFor = async (cond, ms = 3000) => { for (let t = 0; t < ms && !cond(); t += 50) await sleep(50); return cond(); };
const priv = await createRoom(c.conn, 7, 'private');
const code = await createRoom(a.conn, 424242, 'public');
check(/^[A-Z2-9]{6}$/.test(code), `room created: ${code}`);
check(await waitFor(() => listed.includes(code)), 'the public room is in the list');
check(!listed.includes(priv), 'the private room is not in the list');
let forgedEntry = true;
try { await D.set(D.ref(b.conn.db, `publicRooms/${priv}`), { creator: b.conn.uid, seed: 7, createdAt: D.serverTimestamp() }); } catch { forgedEntry = false; }
check(!forgedEntry, "nobody can list someone else's private room");
await joinRoom(b.conn, priv);
const privPlayers = (await D.get(D.ref(c.conn.db, `rooms/${priv}/players`))).val();
check(!!privPlayers?.[b.conn.uid], 'a private room can be joined with its code');
await setVisibility(c.conn, priv, 'public', 7);
check(await waitFor(() => listed.includes(priv)), 'a room turned public appears in the list');
await leaveRoom(c.conn, priv, true);
check(await waitFor(() => !listed.includes(priv)), 'a room closed by its creator leaves the list');
check((await D.get(D.ref(a.conn.db, `rooms/${priv}/meta`))).val() === null, 'the creator leaving the lobby deletes the room');
let closedJoin = null;
try { await joinRoom(a.conn, priv); } catch (e) { closedJoin = e; }
check(closedJoin?.code === 'noRoom', 'a closed room cannot be joined');
await leaveRoom(b.conn, priv, false);
await joinRoom(b.conn, code);
let forgedMeta = true;
try { await D.set(D.ref(b.conn.db, `rooms/${code}/meta/seed`), 1); } catch { forgedMeta = false; }
check(!forgedMeta, 'a joined player cannot change the room settings');
const room0 = (await D.get(D.ref(a.conn.db, `rooms/${code}`))).val();
const order = playerOrder(room0.meta, room0.players);
check(order[0] === a.conn.uid && order[1] === b.conn.uid, 'player order: creator first');
await startRoom(a.conn, code, order);
const meta = (await D.get(D.ref(a.conn.db, `rooms/${code}/meta`))).val();
check(meta.state === 'running' && typeof meta.startAt === 'number', 'room started with a server start time');
check(await waitFor(() => !listed.includes(code)), 'a started room leaves the list');
offList();
let late = null;
try { await joinRoom(c.conn, code); } catch (e) { late = e; }
check(late instanceof RoomError && late.code === 'started', 'joining after the start is refused');

const game = (conn) => ({ conn, code, seed: meta.seed, order: meta.order, startAt: meta.startAt });
const rejected = { a: [], b: [] };
const simA = new Simulation(newGameState(meta.seed, meta.order), { viewer: a.conn.uid });
const simB = new Simulation(newGameState(meta.seed, meta.order), { viewer: b.conn.uid });
const stale = { a: 0, b: 0 };
const drvA = new LedgerDriver(simA, game(a.conn), { onRejected: (r) => rejected.a.push(r), onStale: () => stale.a++ });
const drvB = new LedgerDriver(simB, game(b.conn), { onRejected: (r) => rejected.b.push(r), onStale: () => stale.b++ });
const pump = setInterval(() => { drvA.update(); drvB.update(); }, 16);
check(drvA.game.startAt === drvB.game.startAt && meta.startAt > Date.now() - 5000, 'same start time in both browsers');
await sleep(Math.max(0, meta.startAt - b.conn.serverNow()) + 200);   // the clock starts START_DELAY_MS after START

let forged = true;
try { await D.set(D.push(D.ref(b.conn.db, `rooms/${code}/log`)), { uid: a.conn.uid, cmd: { type: 'sellAll' }, tick: drvB.clockTick + 10, at: D.serverTimestamp() }); } catch { forged = false; }
check(!forged, 'a log entry in another player\'s name is refused');
let outsider = true;
try { await D.set(D.push(D.ref(c.conn.db, `rooms/${code}/log`)), { uid: c.conn.uid, cmd: { type: 'sellAll' }, tick: drvB.clockTick + 10, at: D.serverTimestamp() }); } catch { outsider = false; }
check(!outsider, 'someone outside the room cannot write to its log');
let past = true;
try { await D.set(D.push(D.ref(b.conn.db, `rooms/${code}/log`)), { uid: b.conn.uid, cmd: { type: 'sellAll' }, tick: Math.max(0, drvB.clockTick - 5), at: D.serverTimestamp() }); } catch { past = false; }
check(!past, 'a command written into the past is refused');

await sleep(300);
const cmdA = buildNearHome(simA, a.conn.uid, 'warehouse');
const cmdB = buildNearHome(simB, b.conn.uid, 'warehouse');
check(drvA.submit(cmdA).pending === true, 'A: build accepted as pending');
check(drvB.submit(cmdB).pending === true, 'B: build accepted as pending');
const foreign = simA.units.find((u) => u.owner === b.conn.uid);
drvA.submit({ type: 'destroy', id: foreign.id });
check(drvA.submit({ type: 'setSpeed', speed: 5 }).reason === 'mpFixedSpeed', 'speed change refused in multiplayer (for now)');
drvA.submit({ type: 'sell', product: 'oil', amount: Infinity });
await sleep(2500);
clearInterval(pump);

// Same tick for both, then compare.
const to = Math.max(tickOf(simA), tickOf(simB)) + 1;
runLog(simA, drvA.log, to);
runLog(simB, drvB.log, to);
const count = (sim, id) => sim.units.filter((u) => u.owner === id && u.slug === 'warehouse').length;
check(count(simA, a.conn.uid) === 2 && count(simA, b.conn.uid) === 2, 'both new warehouses are in A\'s game');
check(count(simB, a.conn.uid) === 2 && count(simB, b.conn.uid) === 2, 'both new warehouses are in B\'s game');
check(simA.units.some((u) => u.id === foreign.id), 'A could not destroy B\'s building');
check(rejected.a.includes('notOwner'), 'A was told why (notOwner)');
check(drvA.log.length === 4 && drvB.log.length === 4, `both logs have the 4 entries (${drvA.log.length}, ${drvB.log.length})`);
check(drvA.log.every((e, k) => e.key === drvB.log[k].key && e.tick === drvB.log[k].tick), 'same entries at the same ticks in both logs');
// B saw its own refused, backdated test write for a moment (the SDK shows writes at once), so only A counts here.
check(stale.a === 0, 'no entry arrived late');
const hA = stateHash(simA), hB = stateHash(simB);
check(hA === hB, `same state hash at tick ${to}: ${hA} / ${hB}`);

// A browser joining later (or restarting) replays the whole log and reaches the same state.
const simLate = new Simulation(newGameState(meta.seed, meta.order), { viewer: b.conn.uid });
const drvLate = new LedgerDriver(simLate, game(b.conn), {});
await sleep(500);
runLog(simLate, drvLate.log, to);
check(stateHash(simLate) === hA, 'a replay from the seed gives the same hash');

// At most MAX_ROOMS rooms at a time: the running game holds a slot, the rest are filled until the next one is refused.
const free = await sweepRooms(c.conn);
check(free.length <= MAX_ROOMS - 1, `the running game holds a slot (${MAX_ROOMS - free.length} in use)`);
const extra = [];
for (let k = 0; k < free.length; k++) extra.push(await createRoom(c.conn, 100 + k, 'private'));
let busy = null;
try { await createRoom(c.conn, 999, 'public'); } catch (e) { busy = e; }
check(busy?.code === 'busy', `room ${MAX_ROOMS + 1} is refused (busy)`);
let stolen = true;
try { await D.set(D.ref(c.conn.db, 'slots/0'), extra[0] ?? 'XXXXXX'); } catch { stolen = false; }
check(!stolen, 'a slot in use cannot be taken');
for (const x of extra) {
  const m = (await D.get(D.ref(c.conn.db, `rooms/${x}/meta`))).val();
  await leaveRoom(c.conn, x, true, m.slot);
}
check((await sweepRooms(c.conn)).length === MAX_ROOMS - 1, 'the deleted lobbies free their slots');

// A running game is deleted once nobody is in it: not while a player is in, not by an outsider.
drvLate.dispose();
check(!!(await D.get(D.ref(a.conn.db, `rooms/${code}/online/${a.conn.uid}`))).val(), 'a player in the game is marked online');
let early = true;
try { await D.remove(D.ref(c.conn.db, `rooms/${code}`)); } catch { early = false; }
check(!early, 'a game with players in it cannot be deleted');
await drvA.leave();
check((await D.get(D.ref(a.conn.db, `rooms/${code}/meta`))).val() !== null, 'the game stays while another player is in it');
await drvB.leave();
await sleep(Math.max(0, meta.startAt + EMPTY_GRACE_MS + 500 - c.conn.serverNow()));
await sweepRooms(c.conn);
check((await D.get(D.ref(c.conn.db, `rooms/${code}/meta`))).val() === null, 'a game everyone left is deleted');
check((await sweepRooms(c.conn)).length === MAX_ROOMS, 'every slot is free again');

for (const d of [drvA, drvB, drvLate]) d.dispose();
clearTimeout(timeout);
await Promise.all([a, b, c].map((x) => deleteApp(x.app)));
console.log(failed ? `${failed} check(s) failed` : 'all multiplayer checks passed');
process.exit(failed ? 1 : 0);
