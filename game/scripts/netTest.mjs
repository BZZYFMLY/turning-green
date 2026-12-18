// Multiplayer test against the Firebase emulators (plan C, phase 4): `npm run emulators`, then `npm run nettest`.
// Two clients (two Firebase apps, anonymous sign-in) create and join a room, the creator starts it, both send
// commands into the shared log through LedgerDriver, and at the end both simulations must be at the same tick with
// the same state hash. Also checks the database rules: a forged log entry, a join after the start, a second meta.
// Checkpoints (phase 4): the majority rule, a desynced client restoring the valid state of a day, and a player
// returning to the running game from the latest checkpoint.
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, connectAuthEmulator, signInAnonymously, signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
// NET_BACKEND=cloudflare: the same checks against the Cloudflare build's server (`npm run dev:cf`, then
// `npm run nettest:cf`; plans/dual-deploy-plan.md): its database client has the firebase/database API.
const cloudflare = process.env.NET_BACKEND === 'cloudflare' || process.argv.includes('--cloudflare');
const CF_SERVER = process.env.CF_SERVER ?? 'http://localhost:5173';
const D = /** @type {typeof import('firebase/database')} */ (cloudflare ? await import('../src/net/cf/database.js') : await import('firebase/database'));
import { Simulation, newGameState, MAP_VERSION } from '../src/sim/simulation.js';
import { BALANCE } from '../src/config/balance.js';
import { LedgerDriver } from '../src/session/LedgerDriver.js';
import { proposeVote, castBallot } from '../src/net/votes.js';
import { VOTE_GAP_MS, buildTimeline, tickAt, OUT_VOTE_MS, APPLY_MS } from '../src/session/timeline.js';
import { proposeOut, castOutBallot } from '../src/net/votes.js';
import { sendChat, watchChat } from '../src/net/chat.js';
import { starProfanity, isProfane } from '../src/net/profanity.js';
import { playAgain } from '../src/net/rooms.js';
import { createRoom, joinRoom, startRoom, playerOrder, RoomError, watchPublicRooms, leaveRoom, setVisibility, sweepRooms, MAX_ROOMS, EMPTY_GRACE_MS, setReady, setWorldSize, isReady, canStart, kickPlayer, quickGame, roomNameProblem, QUICK_PLAYERS, leaveOnDisconnect } from '../src/net/rooms.js';
import { parseCode, roomLink } from '../src/net/roomLink.js';
import { runLog, tickOf, stateHash, canonicalJson, hash53, TICKS_PER_DAY } from '../src/sim/replay.js';
import { decideDay } from '../src/session/consensus.js';
import { awaitCheckpoint, latestCheckpoint } from '../src/net/checkpoints.js';
import { rememberGame, forgetGame } from '../src/net/rooms.js';
import { saveProfile, nameProblem, handleKey, nameFromCrazyGames, CG_NAME_MAX } from '../src/net/profile.js';
import { rosterColors } from '../src/ui/players.js';
import { safePhoto, PRESENCE_TTL_MS } from '../src/net/connection.js';
import { sendInvite, removeInvite, watchInvites } from '../src/net/invites.js';
import { REQUEST_GAP_MS, sendFriendRequest, cancelFriendRequest, acceptFriend, declineFriend, removeFriend, blockPlayer, unblockPlayer, watchFriends, parseHandle, presenceOf } from '../src/net/friends.js';
import { writeCloudSave, loadCloudSave, removeCloudSave, watchCloudSaves, saveNameProblem, MAX_CLOUD_SAVES } from '../src/net/cloudSaves.js';
import { useFlatTerrain } from './terrainNode.js';
// the economy and the network do not depend on the terrain: a flat, empty map (sim/terrain/flatTerrain.js)
useFlatTerrain();

const config = {
  apiKey: 'demo-key', projectId: 'turning-green-game', appId: 'demo',
  databaseURL: 'https://turning-green-game-default-rtdb.europe-west1.firebasedatabase.app',
};
let failed = 0;
const check = (ok, label) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${label}`); if (!ok) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** True if the database refuses the operation. */
const refusedRead = async (fn) => { try { await fn(); return false; } catch { return true; } };

// Eliminations (phase 9), without the network: with 3 players the simulation stops at the tick a company goes out;
// the clock stands at that tick until the vote; CONTINUE runs it on, END (or a tie) ends the game there.
{
  const sim = new Simulation(newGameState(77, ['p1', 'p2', 'p3']), { viewer: 'p1' });
  runLog(sim, [], 50);
  sim.company('p3').setCo2Percent(BALANCE.co2Lethal + 1);
  const stoppedAt = runLog(sim, [], 200, { stopAtHalt: true });
  check(sim.halt?.tick === 51 && stoppedAt === 51 && sim.company('p3').out && !sim.ended, 'an elimination stops the game at its tick (2 players left)');
  const again = new Simulation(newGameState(77, ['p1', 'p2', 'p3']), { viewer: 'p2' });
  runLog(again, [], 50);
  again.company('p3').setCo2Percent(BALANCE.co2Lethal + 1);
  check(runLog(again, [], 200, { stopAtHalt: true }) === 51 && stateHash(again) === stateHash(sim), 'every browser stops at the same tick with the same state');
  sim.halt = null;
  runLog(sim, [], 60);
  check(tickOf(sim) === 60 && !sim.ended, 'after CONTINUE the game runs on');
  let over = null;
  sim.on('gameover', (e) => { over = e; });
  sim.endByVote();
  check(sim.ended && over?.vote === true, 'END: the game is over for everyone');
  const duo = new Simulation(newGameState(77, ['p1', 'p2']), { viewer: 'p1' });
  duo.company('p2').setCo2Percent(BALANCE.co2Lethal + 1);
  runLog(duo, [], 5, { stopAtHalt: true });
  check(duo.ended && !duo.halt, 'with one player left the game ends without a vote');
  // The clock: 1× from t=0; the elimination at tick 51 holds it from 5100 ms.
  const out = (ballots, at = 9000) => [{ tick: 51, vote: { by: 'p1', players: { p3: true }, n: 2, at }, ballots }];
  let tl = buildTimeline(0, [], [], 12000, out({}));
  check(tickAt(tl.segments, 5099) === 50 && tickAt(tl.segments, 5100) === 51 && tickAt(tl.segments, 30000) === 51 && tl.outs[0].verdict === null, 'the clock stands at the elimination tick while the vote is open');
  tl = buildTimeline(0, [], [], 12000, out({ p1: { yes: true, at: 10000 }, p2: { yes: true, at: 11000 } }));
  check(tl.outs[0].verdict?.passed && tickAt(tl.segments, 11000 + APPLY_MS) === 51 && tickAt(tl.segments, 11000 + APPLY_MS + 1000) === 61 && !tl.ended, 'CONTINUE: the clock runs on after the decision');
  tl = buildTimeline(0, [], [], 12000, out({ p1: { yes: true, at: 10000 }, p2: { yes: false, at: 11000 } }));
  check(tl.ended?.tick === 51 && tickAt(tl.segments, 60000) === 51, 'a tie ends the game at the elimination tick');
  tl = buildTimeline(0, [], [], 9000 + OUT_VOTE_MS + 1, out({}));
  check(tl.outs[0].verdict?.passed === true, 'a missing ballot counts as CONTINUE at the deadline');
  const speed = [{ by: 'p1', kind: 'speed', value: 5, n: 2, at: 1000 }];
  tl = buildTimeline(0, speed, [{ p1: { yes: true, at: 1000 }, p2: { yes: true, at: 1200 } }], 12000, [{ tick: 150, vote: { by: 'p1', players: { p3: true }, n: 2, at: 4000 }, ballots: {} }]);
  // 5× from 2700 ms at tick 27: tick 150 is reached at 2700 + 123 * 20 = 5160 ms.
  check(tickAt(tl.segments, 5159) === 149 && tickAt(tl.segments, 5160) === 150 && tickAt(tl.segments, 8000) === 150, 'the elimination tick is found at any speed');
}

/**
 * A signed-in client. Google on the emulator: it takes an unsigned test token. google false: an anonymous account (a guest),
 * which the rules must refuse everywhere.
 */
async function client(name, { google = true } = {}) {
  if (cloudflare) return cfClient(name, { guest: !google });
  const app = initializeApp(config, name);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = D.getDatabase(app);
  D.connectDatabaseEmulator(db, '127.0.0.1', 9000);
  const token = JSON.stringify({ sub: `${name}-${Date.now()}`, email: `${name}-${Date.now()}@example.com`, email_verified: true, picture: `https://lh3.googleusercontent.com/a/test-${name}=s96-c` });
  const user = google
    ? (await signInWithCredential(auth, GoogleAuthProvider.credential(token))).user
    : (await signInAnonymously(auth)).user;
  let offset = 0;
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { offset = Number(s.val()) || 0; });
  /** @type {any} */
  let profile = null;
  D.onValue(D.ref(db, `profiles/${user.uid}`), (s) => { profile = s.val(); });
  /** @type {string | null} */
  let game = null;
  if (google) D.onValue(D.ref(db, `private/${user.uid}/game`), (s) => { game = s.val(); });
  return { app, conn: { D, db, uid: user.uid, guest: !google, photo: safePhoto(user.photoURL), serverNow: () => Date.now() + offset, get profile() { return profile; }, get game() { return game; } } };
}

/**
 * A player of the Cloudflare server (server/auth.js) on a connection of its own: a test account (as a CrazyGames
 * account; only the local dev server makes them) or a guest. @param {string} name @param {{ guest?: boolean }} [o]
 */
async function cfClient(name, { guest = false } = {}) {
  const res = await fetch(`${CF_SERVER}/api/${guest ? 'guest' : 'test-account'}`, { method: 'POST' });
  if (!res.ok) throw new Error(`sign-in: ${res.status} (is the server running? npm run dev:cf)`);
  const { uid, token } = await res.json();
  const db = /** @type {any} */ (D).getDatabase(null, CF_SERVER, `${name}-${uid}`);
  db.setToken(token);
  const conn = /** @type {any} */ ({ D, db, uid, guest, photo: null, serverNow: () => db.serverNow() });
  /** @type {any} */
  let profile = null;
  /** @type {string | null} */
  let game = null;
  D.onValue(D.ref(db, `profiles/${uid}`), (s) => { profile = s.val(); });
  D.onValue(D.ref(db, `private/${uid}/game`), (s) => { game = s.val(); });
  Object.defineProperties(conn, { profile: { get: () => profile }, game: { get: () => game } });
  return { app: null, conn };
}

/**
 * A WebSocket to the Cloudflare server without the SDK: sends a message and waits for the answer with its id.
 * The token goes in the first message ({ t: 'auth' }), or in the address as an older client sends it (legacy).
 */
async function rawClient({ legacy = false, token: given = undefined } = {}) {
  const { uid, token } = given !== undefined ? { uid: null, token: given } : await (await fetch(`${CF_SERVER}/api/guest`, { method: 'POST' })).json();
  const ws = new WebSocket(`${CF_SERVER.replace(/^http/, 'ws')}/db${legacy ? `?token=${encodeURIComponent(token)}` : ''}`);
  const waiting = new Map();
  /** @type {any} */
  let first = null;
  const closed = new Promise((ok) => { ws.onclose = (ev) => ok(ev.code); });
  const hello = new Promise((ok) => { ws.onmessage = (ev) => { const m = JSON.parse(String(ev.data)); if (!first) { first = m; ok(m); } const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m); } }; });
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  if (!legacy && token !== null) ws.send(JSON.stringify({ t: 'auth', token }));
  return {
    uid, ws, hello, closed,
    ask: (msg) => new Promise((ok) => { waiting.set(msg.id, ok); ws.send(JSON.stringify(msg)); setTimeout(() => { if (waiting.delete(msg.id)) ok(null); }, 3000); }),
    close: () => ws.close(),
  };
}

/** Closes a client's connection. @param {{ app: any, conn: any }} cl */
const closeClient = (cl) => (cloudflare ? (D.goOffline(cl.conn.db), Promise.resolve()) : deleteApp(cl.app));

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

// The majority rule of the day hashes (session/consensus.js), without the network.
{
  const v = (h, m) => ({ h, m });
  const o4 = ['c', 'x', 'y', 'z'];
  check(decideDay({ c: v('A', 1), x: v('B', 1), y: v('B', 1) }, o4)?.hash === 'B', 'majority: the hash most players have wins');
  const two = decideDay({ c: v('A', 9), x: v('B', 1) }, ['c', 'x']);
  check(two?.hash === 'A' && two.disputed, "two players: the creator's state wins (disputed)");
  check(decideDay({ c: v('A', 9), x: v('A', 9), y: v('B', 5), z: v('B', 5) }, o4)?.hash === 'B', '2–2: the smaller median money wins');
  check(decideDay({ c: v('A', 5), x: v('A', 5), y: v('B', 5), z: v('B', 5) }, o4)?.hash === 'A', "2–2 with equal medians: the creator's state");
  check(decideDay({ q: v('A', 1) }, o4) === null, 'only the players of the room vote');
}

const timeout = setTimeout(() => { console.error(`FAIL  timed out (${cloudflare ? 'is the server running? npm run dev:cf' : 'is the emulator running? npm run emulators'})`); process.exit(1); }, 220000);
const a = await client('a');
const b = await client('b');
const c = await client('c');
console.log(`clients signed in: ${a.conn.uid.slice(0, 6)}, ${b.conn.uid.slice(0, 6)}, ${c.conn.uid.slice(0, 6)}`);

// Profiles (phase 5): name#tag and colour; only Google accounts; a vulgar name cannot be chosen.
check(nameProblem('kurva') === 'profane' && nameProblem('Fuck3r') === 'profane' && nameProblem('Anna') === null, 'a vulgar name is refused');
{
  // The chat's two-language filter: inflected, compound, disguised and spaced-out forms; ordinary words stay.
  const vulgar = ['kibaszott', 'seggfej', 'szarság', 'faszfej', 'köcsög', 'motherfucker', 'bullshit', 'Fuuuck', 'k u r v a', 'f.u.c.k', 'SZAAAR', 'kúúrva', 'picsába'];
  const plain = ['császár', 'szarvas', 'egység', 'segéd', 'fagyi', 'fagott', 'cocktail', 'knight', 'faszén', 'spinát', 'class', 'as', 'title', 'Dickens', 'fosszilis', 'szoptatás', 'Scunthorpe'];
  check(vulgar.every((w) => starProfanity(w) !== w), 'chat filter: vulgar English and Hungarian forms are starred');
  check(plain.every((w) => starProfanity(w) === w && !isProfane(w)), 'chat filter: ordinary words that contain a stem are left alone');
  check(starProfanity('ez egy k u r v a jó játék') === 'ez egy * * * * * jó játék', 'chat filter: letters written apart are starred together');
  // The whole-word list (net/badWords.js, from CrazyGames' list): whole words only, ordinary words and the game's
  // own texts pass.
  check(['pain in the ass', 'you are an a$$', 'horny', 'scumbag', 'anal sex', 'whitey'].every(isProfane), "chat filter: CrazyGames' list, whole words");
  check(['assassin', 'class', 'the horde is coming', 'annál', 'a 4 fős szoba', 'szénigény', 'ugyanígy', 'hátránya', 'analysis'].every((w) => !isProfane(w)), "chat filter: CrazyGames' list does not catch parts of words");
  check(isProfane('nigger') && isProfane('tranny'), 'chat filter: the stems still catch slurs');
}
check(nameProblem('ab') === 'short' && nameProblem('a.b.c') === 'chars', 'too short or invalid characters are refused');
let noProfileRoom = null;
try { await createRoom(c.conn, { seed: 1, visibility: 'private', name: 'Test room' }); } catch (e) { noProfileRoom = e; }
check(noProfileRoom?.code === 'noProfile', 'a room needs a player name first');
const pa = await saveProfile(a.conn, { name: 'Anna', color: 0 });
const pb = await saveProfile(b.conn, { name: 'Bence', color: 0 });   // the same colour as Anna: the room gives him another
await saveProfile(c.conn, { name: 'Cili', color: 2 });
check(/^[0-9]{4}$/.test(pa.tag) && pb.name === 'Bence', `profiles saved: Anna#${pa.tag}, Bence#${pb.tag}`);
const waitFor0 = async (cond, ms = 3000) => { for (let t = 0; t < ms && !cond(); t += 50) await sleep(50); return cond(); };
check(await waitFor0(() => a.conn.profile?.name === 'Anna' && b.conn.profile && c.conn.profile), 'the clients follow their profiles');
let stolenHandle = true;
try { await D.set(D.ref(c.conn.db, `handles/${handleKey('Anna', pa.tag)}`), c.conn.uid); } catch { stolenHandle = false; }
check(!stolenHandle, "nobody can take another player's name#tag");
let unhandled = true;
try { await D.set(D.ref(c.conn.db, `profiles/${c.conn.uid}`), { name: 'Zed', tag: '0000', color: 1 }); } catch { unhandled = false; }
check(!unhandled, 'a profile needs its own name#tag entry');
const renamed = await saveProfile(c.conn, { name: 'Cecília', color: 2 });
check(renamed.name === 'Cecília' && (await D.get(D.ref(a.conn.db, `handles/${handleKey('Cili', renamed.tag)}`))).val() === null, 'renaming frees the old name#tag');
// CrazyGames usernames (the CrazyGames package, 2026-12-17): 6–20 characters, the period becomes "_"; the rules take 20.
check(nameFromCrazyGames('SingingCheese.TLNU') === 'SingingCheese_TLNU' && nameFromCrazyGames('ab') === null, 'a CrazyGames username becomes a player name');
const cgName = await saveProfile(c.conn, { name: 'Abcdefghij_klmnopqrs', color: 2, max: CG_NAME_MAX });
check(cgName.name.length === 20, 'a 20-character CrazyGames name is saved');
check(await refusedRead(() => saveProfile(c.conn, { name: 'Abcdefghij_klmnopqrst', color: 2, max: 21 })), 'a name over 20 characters is refused by the rules');
await saveProfile(c.conn, { name: 'Cecília', color: 2 });
// Guests (decisions 2026-12-16): Firebase's anonymous accounts and the Cloudflare server's guests choose a name and
// play in rooms, but have no friends, invites or cloud saves; a client that is not signed in cannot do anything.
{
  const anon = await client('anon', { google: false });
  const guest = await saveProfile(anon.conn, { name: 'Vendeg', color: 1 }).catch(() => null);
  check(guest?.name === 'Vendeg', 'a guest chooses a player name');
  check(!(await refusedRead(() => D.get(D.ref(anon.conn.db, 'slots/0')))), 'a guest reads the rooms');
  const G = anon.conn.uid;
  check(await refusedRead(() => D.set(D.ref(anon.conn.db, `saves/${G}/s0`), { name: 'x', at: D.serverTimestamp() })), 'a guest has no cloud saves');
  check(await refusedRead(() => D.set(D.ref(anon.conn.db, `friendRequests/${a.conn.uid}/${G}`), { at: D.serverTimestamp() })), 'a guest cannot send a friend request');
  check(await refusedRead(() => D.get(D.ref(anon.conn.db, `invites/${G}`))), 'a guest has no invites');
  check(await refusedRead(() => D.get(D.ref(anon.conn.db, `friends/${G}`))), 'a guest has no friends list');
  await closeClient(anon);
}
if (cloudflare) {
  // A connection needs a valid token (server/auth.js).
  const forged = await new Promise((resolve) => {
    const ws = new WebSocket(`${CF_SERVER.replace(/^http/, 'ws')}/db?token=guest.g-forged0000000.9999999999.AAAA`);
    ws.onopen = () => { ws.close(); resolve(false); };
    ws.onerror = () => resolve(true);
  });
  check(forged, 'a forged token cannot connect');
  // A raw client that bypasses the SDK (plans/backend-security-fix-plan.md 1., 8.): reserved and forbidden keys are
  // refused, the server answers and stays up, and the rules still hold afterwards.
  // the token is not in the address (plan 6.): the first message signs in, an older client's address still works
  const raw = await rawClient();
  check((await raw.hello)?.t === 'hello' && (await raw.hello).uid === raw.uid, 'a token in the first message signs in');
  const old = await rawClient({ legacy: true });
  check((await old.hello)?.uid === old.uid, "an older client's token in the address still signs in");
  old.close();
  const bad = await rawClient({ token: 'guest.g-abcdefghijklmnop.99999999999.AAAA' });
  check((await bad.hello)?.t === 'denied' && (await bad.closed) === 4001, 'a wrong token is refused and the connection closed');
  const silent = await rawClient({ token: null });
  check((await Promise.race([silent.closed, sleep(8000).then(() => 'open')])) === 4001, 'a connection without a token is closed after 5 s');
  const who = await fetch(`${CF_SERVER}/api/whoami`, { method: 'POST', body: JSON.stringify({ token: 'x' }) });
  check(who.status === 401, 'whoami takes the token in the body');
  const g = await (await fetch(`${CF_SERVER}/api/guest`, { method: 'POST' })).json();
  const renewed = await (await fetch(`${CF_SERVER}/api/guest/renew`, { method: 'POST', body: JSON.stringify({ token: g.token }) })).json();
  const exp = (t) => Number(t.split('.')[2]);
  check(renewed.uid === g.uid && renewed.token !== undefined && exp(renewed.token) >= exp(g.token) && exp(g.token) < Date.now() / 1000 + 91 * 86400, 'a guest token lasts 90 days and is renewed with the same identity');
  check((await fetch(`${CF_SERVER}/api/guest/renew`, { method: 'POST', body: JSON.stringify({ token: 'test.t-x.y' }) })).status === 401, 'only a guest token is renewed');
  const answers = [];
  for (const [n, msg] of [
    [1, { t: 'w', changes: { '__proto__/read': { k: 'lit', v: true } } }],
    [2, { t: 'w', changes: { 'constructor/prototype/write': { k: 'lit', v: true } } }],
    [3, { t: 'w', changes: JSON.parse(`{"status/${raw.uid}/c0000000000000000000": {"__proto__": {"read": {"k": "lit", "v": true}}, "state": "online"}}`) }],
    [4, { t: 'get', path: 'constructor/x' }],
    [5, { t: 'on', path: '__proto__' }],
    [6, { t: 'od', op: 'set', path: '__proto__/write', value: { k: 'lit', v: true } }],
    [7, { t: 'od', op: 'update', path: `status/${raw.uid}`, value: JSON.parse('{"__proto__": 1}') }],
  ]) answers.push(await raw.ask({ ...msg, id: n }));
  check(answers.every((m) => m && m.error && m.error !== 'internal'), `reserved and forbidden keys are refused, the server answers (${answers.map((m) => m?.error ?? 'none').join(',')})`);
  check(await refusedRead(() => D.get(D.ref(b.conn.db, `saves/${a.conn.uid}`))), "and the rules still hold: no reading another player's saves");
  check((await raw.ask({ t: 'ping', id: 99 }))?.t === 'r', 'the connection lives on');
  // onDisconnect: at most 32 operations a connection, 16 kB each (plan 4.)
  const ods = [];
  for (let n = 0; n < 33; n++) ods.push(await raw.ask({ t: 'od', id: 100 + n, op: 'set', path: `status/${raw.uid}/c000000000000000000${n % 10}`, value: null }));
  check(ods.slice(0, 32).every((m) => m && !m.error) && ods[32]?.error === 'too-many-ops', `at most 32 onDisconnect operations a connection (${ods.map((m) => m?.error ?? '-').slice(30).join(',')})`);
  check((await raw.ask({ t: 'od', id: 140, op: 'cancel', path: `status/${raw.uid}` }))?.error === undefined && (await raw.ask({ t: 'od', id: 141, op: 'set', path: `status/${raw.uid}/x`, value: 'x'.repeat(17000) }))?.error === 'too-large', 'an onDisconnect value is at most 16 kB');
  raw.close();
} else {
  const nobody = initializeApp(config, 'nobody');
  const nobodyDb = D.getDatabase(nobody);
  D.connectDatabaseEmulator(nobodyDb, '127.0.0.1', 9000);
  check(await refusedRead(() => D.get(D.ref(nobodyDb, 'slots/0'))), 'a client that is not signed in cannot read the rooms');
  await deleteApp(nobody);
}

// Friends (phase 8): request by name#tag, accept, decline, remove, block; the state only for friends.
{
  const handleOf = (cl) => `${cl.conn.profile.name}#${cl.conn.profile.tag}`;
  const refused = async (fn) => { try { await fn(); return false; } catch { return true; } };
  check(parseHandle('Anna#1234')?.tag === '1234' && parseHandle('Anna') === null && parseHandle('#1234') === null, 'name#tag is read from the text');
  // Each page has its own entry under status/{uid}: B has one in a game and one in the menus (another tab).
  await D.set(D.ref(a.conn.db, `status/${a.conn.uid}/aaaaaaaaaaaaaaaaaaaa`), { state: 'online', at: D.serverTimestamp() });
  await D.set(D.ref(b.conn.db, `status/${b.conn.uid}/bbbbbbbbbbbbbbbbbbb1`), { state: 'online', at: D.serverTimestamp() });
  await D.set(D.ref(b.conn.db, `status/${b.conn.uid}/bbbbbbbbbbbbbbbbbbb2`), { state: 'game', at: D.serverTimestamp() });
  check(presenceOf(null) === 'offline' && presenceOf({ x: { state: 'online' }, y: { state: 'lobby' } }) === 'lobby' && presenceOf({ state: 'game', at: 1 }) === 'offline', "a player's state is the highest of its pages (an old single entry is offline)");
  check(presenceOf({ x: { state: 'game', at: 1000 - PRESENCE_TTL_MS - 1 }, y: { state: 'online', at: 1000 } }, 1000) === 'online'
    && presenceOf({ x: { state: 'game', at: 5 } }, 5 + PRESENCE_TTL_MS + 1) === 'offline', 'an entry not refreshed within the time limit does not count (stale)');
  check(await refused(() => D.get(D.ref(b.conn.db, `status/${a.conn.uid}`))), "a stranger cannot see a player's state");
  check(await refused(() => D.set(D.ref(b.conn.db, `friends/${b.conn.uid}/${a.conn.uid}`), { since: D.serverTimestamp() })), 'no friendship without a request');
  let notFound = null;
  try { await sendFriendRequest(a.conn, 'Senki#0000'); } catch (e) { notFound = e; }
  check(notFound?.code === 'notFound', 'an unknown name#tag is told');
  let self = null;
  try { await sendFriendRequest(a.conn, handleOf(a)); } catch (e) { self = e; }
  check(self?.code === 'self', 'nobody can befriend themselves');
  check(await sendFriendRequest(a.conn, handleOf(b)) === 'sent', 'A sends B a request');
  /** @type {any} */
  let seenB = null;
  const offB = watchFriends(b.conn, (d) => { seenB = d; });
  const until = async (cond) => { for (let t = 0; t < 3000 && !cond(); t += 50) await sleep(50); return cond(); };
  check(await until(() => seenB?.requests.length === 1 && seenB.requests[0].profile?.name === 'Anna'), "B sees A's request with A's name");
  /** @type {any} */
  let seenA = null, seenC = null;
  const offA = watchFriends(a.conn, (d) => { seenA = d; });
  const offC = watchFriends(c.conn, (d) => { seenC = d; });
  check(await until(() => seenA?.sent.length === 1 && seenA.sent[0].profile?.name === 'Bence'), 'A sees its sent request to B');
  check(await refused(() => D.get(D.ref(b.conn.db, `sentRequests/${a.conn.uid}`))), "nobody else can read A's sent requests");
  check(await refused(() => D.set(D.ref(c.conn.db, `sentRequests/${c.conn.uid}/${a.conn.uid}`), { at: D.serverTimestamp() })), 'no sent copy without a request');
  check(await refused(() => D.get(D.ref(c.conn.db, `friendRequests/${b.conn.uid}`))), "nobody else can read B's requests");
  check(await refused(() => D.set(D.ref(c.conn.db, `friends/${c.conn.uid}/${b.conn.uid}`), { since: D.serverTimestamp() })), "C cannot use A's request to befriend B");
  await acceptFriend(b.conn, a.conn.uid);
  check(await until(() => seenB?.friends.length === 1 && seenB.requests.length === 0 && seenB.friends[0].state === 'online'), "B accepted: A is B's friend, A's state is seen");
  check(await until(() => seenA?.sent.length === 0 && seenA.friends.length === 1), "accepted: the request leaves A's sent list");
  check(presenceOf((await D.get(D.ref(a.conn.db, `status/${b.conn.uid}`))).val()) === 'game', "A sees B's state (in a game, from B's two pages)");
  await D.set(D.ref(b.conn.db, `status/${b.conn.uid}/bbbbbbbbbbbbbbbbbbb2`), null);
  check(await until(() => seenA?.friends[0]?.state === 'online'), "B closes the game's page: A sees B online from the other page, not offline");
  let already = null;
  try { await sendFriendRequest(a.conn, handleOf(b)); } catch (e) { already = e; }
  check(already?.code === 'already', 'a second request to a friend is told');
  await removeFriend(a.conn, b.conn.uid);
  check(await until(() => seenB?.friends.length === 0) && await refused(() => D.get(D.ref(a.conn.db, `status/${b.conn.uid}`))), 'removed on both sides; the state is hidden again');
  // C asks B; B declines; C asks again; B blocks C: C cannot ask any more.
  await sendFriendRequest(c.conn, handleOf(b));
  check(await until(() => seenB?.requests.length === 1), 'C sends B a request');
  let tooSoon = null;
  try { await sendFriendRequest(c.conn, handleOf(a)); } catch (e) { tooSoon = e; }
  check(tooSoon?.code === 'wait', 'the next request is too soon: wait a few seconds');
  check(await until(() => seenC?.sent.length === 1), 'C sees its sent request');
  await cancelFriendRequest(c.conn, b.conn.uid);
  check(await until(() => seenB?.requests.length === 0 && seenC?.sent.length === 0), 'C takes the request back: B no longer has it');
  await sleep(REQUEST_GAP_MS);
  await sendFriendRequest(c.conn, handleOf(b));
  await until(() => seenB?.requests.length === 1);
  await declineFriend(b.conn, c.conn.uid);
  check(await until(() => seenB?.requests.length === 0 && seenC?.sent.length === 0), "B declines it: it leaves C's sent list too");
  await sleep(REQUEST_GAP_MS);
  await sendFriendRequest(c.conn, handleOf(b));
  await until(() => seenB?.requests.length === 1);
  await blockPlayer(b.conn, c.conn.uid);
  check(await until(() => seenB?.requests.length === 0 && seenB.blocked.length === 1), 'B blocks C: the request is gone, C is in the blocked list');
  check((await D.get(D.ref(b.conn.db, `invites/${b.conn.uid}`))).val() === null, 'blocking leaves no invite between them');
  let blocked = null;
  await sleep(REQUEST_GAP_MS);
  try { await sendFriendRequest(c.conn, handleOf(b)); } catch (e) { blocked = e; }
  check(blocked?.code === 'refused', 'a blocked player cannot send a request');
  // Both ask each other: the second request accepts the first.
  await unblockPlayer(b.conn, c.conn.uid);
  await sendFriendRequest(b.conn, handleOf(c));
  await sleep(REQUEST_GAP_MS);
  check(await sendFriendRequest(c.conn, handleOf(b)) === 'accepted' && await until(() => seenB?.friends.length === 1 && seenB.blocked.length === 0), 'asking someone who asked us accepts their request');
  await removeFriend(c.conn, b.conn.uid);
  offB();
  offA();
  offC();
  await D.set(D.ref(a.conn.db, `status/${a.conn.uid}`), null);
  await D.set(D.ref(b.conn.db, `status/${b.conn.uid}`), null);
  check(await refusedRead(() => D.set(D.ref(a.conn.db, `status/${a.conn.uid}`), { state: 'online', at: D.serverTimestamp() })), 'the state is written per page, not as one entry');
}

// Cloud saves (phase 5): at most 10 named single-player saves of the account; only the owner reads them.
{
  const solo = new Simulation(newGameState(424242));
  for (let k = 0; k < 30; k++) solo.step(0.1);
  const info = { day: solo.day, money: solo.money, co2: solo.co2Percent };
  check(saveNameProblem('') === 'name' && saveNameProblem('x'.repeat(41)) === 'name' && saveNameProblem('Szar játék') === 'profane' && saveNameProblem('Játék – 3. nap') === null, 'save names: empty, too long and vulgar are refused');
  const id = await writeCloudSave(a.conn, null, 'Első játék', solo.snapshot(), info);
  const loaded = await loadCloudSave(a.conn, id);
  check(stateHash(new Simulation(loaded)) === stateHash(solo), `a cloud save loads back the same game (${id})`);
  /** @type {any} */
  let list = null;
  const offList = watchCloudSaves(a.conn, (l) => { list = l; });
  const waitList = async (cond) => { for (let t = 0; t < 3000 && !(list && cond(list)); t += 50) await sleep(50); return !!(list && cond(list)); };
  check(await waitList((l) => l.length === 1 && l[0].name === 'Első játék' && l[0].seed === 424242 && l[0].savedAt > 0), 'the list shows the name, seed and time');
  check(list?.[0]?.mapVersion === MAP_VERSION && list?.[0]?.worldSize === solo.state.worldSize, 'the list shows the map version and the world size');
  let foreign = true;
  try { await D.get(D.ref(b.conn.db, `saveStates/${a.conn.uid}/${id}`)); } catch { foreign = false; }
  check(!foreign, "nobody can read another player's cloud save");
  let foreignWrite = true;
  try { await D.set(D.ref(b.conn.db, `saves/${a.conn.uid}/s5`), { name: 'x', day: 0, money: 0, co2: 0, savedAt: 0 }); } catch { foreignWrite = false; }
  check(!foreignWrite, "nobody can write another player's saves");
  let metaOnly = true;
  try { await D.set(D.ref(a.conn.db, `saves/${a.conn.uid}/s9`), { name: 'x', day: 0, money: 0, co2: 0, savedAt: 0 }); } catch { metaOnly = false; }
  check(!metaOnly, 'a list entry needs its saved game');
  let eleventh = true;
  try { await D.update(D.ref(a.conn.db), { [`saves/${a.conn.uid}/s10`]: { name: 'x', day: 0, money: 0, co2: 0, savedAt: 0 }, [`saveStates/${a.conn.uid}/s10`]: '{}' }); } catch { eleventh = false; }
  check(!eleventh, 'no place beyond the ten');
  for (let k = 1; k < MAX_CLOUD_SAVES; k++) await writeCloudSave(a.conn, null, `Mentés ${k}`, solo.snapshot(), info);
  let full = null;
  try { await writeCloudSave(a.conn, null, 'Tizenegyedik', solo.snapshot(), info); } catch (e) { full = e; }
  check(full?.code === 'full', 'the eleventh save is refused (list full)');
  await writeCloudSave(a.conn, id, 'Felülírva', solo.snapshot(), info);
  check(await waitList((l) => l.length === MAX_CLOUD_SAVES && l[0].name === 'Felülírva'), 'overwriting keeps the place and comes first (newest)');
  for (const k of Array.from({ length: MAX_CLOUD_SAVES }, (_, n) => `s${n}`)) await removeCloudSave(a.conn, k);
  check(await waitList((l) => l.length === 0) && (await D.get(D.ref(a.conn.db, `saveStates/${a.conn.uid}`))).val() === null, 'removed saves leave nothing behind');
  offList();
}

// Public and private rooms: only public lobbies are listed; any room can be joined with its code.
let listed = [];
/** @type {import('../src/net/rooms.js').PublicRoom[]} */
let listedRooms = [];
const offList = watchPublicRooms(c.conn, (rooms) => { listedRooms = rooms; listed = rooms.map((r) => r.code); });
const waitFor = async (cond, ms = 3000) => { for (let t = 0; t < ms && !cond(); t += 50) await sleep(50); return cond(); };
// Closing the tab in a lobby (onDisconnect): the lobby's operations are queued on their own paths, so cancelling them
// at the start of the game does not cancel the removal of the page's status entry (it stayed in the database).
{
  const gone = await createRoom(c.conn, { seed: 5, visibility: 'public', name: 'Test room' });
  await joinRoom(b.conn, gone);
  const slot = (await D.get(D.ref(c.conn.db, `rooms/${gone}/meta/slot`))).val();
  const page = (cl, key) => {
    const ref = D.ref(cl.conn.db, `status/${cl.conn.uid}/${key}`);
    return D.onDisconnect(ref).remove().then(() => D.set(ref, { state: 'lobby', at: D.serverTimestamp() }));
  };
  await page(b, 'bbbbbbbbbbbbbbbbbbb9');
  await page(c, 'cccccccccccccccccccc');
  const stopB = leaveOnDisconnect(b.conn, gone, false);
  leaveOnDisconnect(c.conn, gone, true, typeof slot === 'string' ? slot : undefined);
  stopB();   // B's game would start here
  await sleep(300);
  const offline = async (cl) => { D.goOffline(cl.conn.db); await sleep(400); D.goOnline(cl.conn.db); await sleep(400); };
  await offline(b);
  check((await D.get(D.ref(c.conn.db, `rooms/${gone}/players/${b.conn.uid}`))).exists(), 'a cancelled lobby onDisconnect does not leave the room');
  check(!(await D.get(D.ref(b.conn.db, `status/${b.conn.uid}/bbbbbbbbbbbbbbbbbbb9`))).exists(), "…but the page's status entry is still removed on disconnect");
  await offline(c);
  check(!(await D.get(D.ref(b.conn.db, `rooms/${gone}/meta`))).exists() && !(await D.get(D.ref(b.conn.db, `publicRooms/${gone}`))).exists(), "the creator's tab closing deletes the room and its list entry");
  check(typeof slot !== 'string' || !(await D.get(D.ref(b.conn.db, `slots/${slot}`))).exists(), "…and frees its slot");
  check(!(await D.get(D.ref(c.conn.db, `status/${c.conn.uid}/cccccccccccccccccccc`))).exists(), "…and the creator's status entry goes too");
}
const priv = await createRoom(c.conn, { seed: 7, visibility: 'private', name: 'Test room' });
const code = await createRoom(a.conn, { seed: 424242, visibility: 'public', name: 'Test room' });
check(/^[A-Z2-9]{6}$/.test(code), `room created: ${code}`);
check(await waitFor(() => listed.includes(code)), 'the public room is in the list');
check(!listed.includes(priv), 'the private room is not in the list');
let forgedEntry = true;
try { await D.set(D.ref(b.conn.db, `publicRooms/${priv}`), { creator: b.conn.uid, seed: 7, createdAt: D.serverTimestamp() }); } catch { forgedEntry = false; }
check(!forgedEntry, "nobody can list someone else's private room");
await joinRoom(b.conn, priv);
const privPlayers = (await D.get(D.ref(c.conn.db, `rooms/${priv}/players`))).val();
check(!!privPlayers?.[b.conn.uid], 'a private room can be joined with its code');
await setVisibility(c.conn, priv, 'public', (await D.get(D.ref(c.conn.db, `rooms/${priv}/meta`))).val());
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
check(room0.players[a.conn.uid]?.name === `Anna#${pa.tag}` && room0.players[b.conn.uid]?.color === 0, "the room shows the players' names and colours");
const colors = rosterColors(order, room0.players);
check(colors.get(a.conn.uid) === 0 && colors.get(b.conn.uid) === 1, 'the same colour twice: the later player gets the first free one');
let fakeName = true;
try { await D.set(D.ref(b.conn.db, `rooms/${code}/players/${b.conn.uid}/name`), 'x'); } catch { fakeName = false; }
check(!fakeName, 'a player entry needs a proper name');
// Google pictures exist only on Firebase (the Cloudflare build has CrazyGames and guest accounts).
if (!cloudflare) check(room0.players[a.conn.uid]?.photo === a.conn.photo && !!a.conn.photo, "the room shows the players' Google pictures");
let fakePhoto = true;
try { await D.set(D.ref(b.conn.db, `rooms/${code}/players/${b.conn.uid}/photo`), 'https://evil.example.com/x.png'); } catch { fakePhoto = false; }
check(!fakePhoto && safePhoto('https://evil.example.com/x.png') === null, 'only a Google profile picture is accepted');
// Invites: a player of the room invites a friend (phase 6 part).
{
  await sendFriendRequest(a.conn, `${c.conn.profile.name}#${c.conn.profile.tag}`);
  await acceptFriend(c.conn, a.conn.uid);
  await sendInvite(a.conn, c.conn.uid, code);
  /** @type {any} */
  let got = null;
  const offInv = watchInvites(c.conn, (l) => { got = l; });
  for (let t = 0; t < 3000 && !got?.length; t += 50) await sleep(50);
  check(got?.[0]?.from === a.conn.uid && got[0].code === code, 'C receives the invite of A (a friend in the room)');
  let strangerInvite = true;
  try { await sendInvite(b.conn, c.conn.uid, code); } catch { strangerInvite = false; }
  check(!strangerInvite, 'only a friend can invite');
  let wrongRoom = true;
  try { await sendInvite(a.conn, c.conn.uid, 'ZZZZZZ'); } catch { wrongRoom = false; }
  check(!wrongRoom, 'an invite only to a room the sender is in');
  let peek = true;
  try { await D.get(D.ref(b.conn.db, `invites/${c.conn.uid}`)); } catch { peek = false; }
  check(!peek, "nobody else can read C's invites");
  await removeInvite(c.conn, a.conn.uid);
  for (let t = 0; t < 3000 && got?.length; t += 50) await sleep(50);
  check(got?.length === 0, 'C removes (declines) the invite');
  offInv();
  await removeFriend(a.conn, c.conn.uid);
}
// CrazyGames friends (cgFriends/, the CrazyGames package): listed by the account itself, they let the friend see the
// state and invite without a friend request; a block ends both. Firebase has no CrazyGames accounts: a Google
// account cannot write the list.
if (cloudflare) {
  const ref = (cl, path) => D.ref(cl.conn.db, path);
  check(await refusedRead(() => D.set(ref(a, `cgFriends/${b.conn.uid}`), { [a.conn.uid]: 'A' })), "nobody writes another's CrazyGames friends");
  check(await refusedRead(() => D.set(ref(c, `cgFriends/${c.conn.uid}/${c.conn.uid}`), 'C')), 'oneself is no CrazyGames friend');
  check(await refusedRead(() => D.set(ref(c, `cgFriends/${c.conn.uid}/bad`), 'x')), 'a CrazyGames friend needs an account id');
  await D.set(ref(c, `cgFriends/${c.conn.uid}`), { [a.conn.uid]: 'A' });
  check(!(await refusedRead(() => D.get(ref(a, `status/${c.conn.uid}`)))), "a CrazyGames friend sees the player's state");
  check(await refusedRead(() => D.get(ref(b, `status/${c.conn.uid}`))), 'others do not');
  await sendInvite(a.conn, c.conn.uid, code);
  check((await D.get(ref(c, `invites/${c.conn.uid}/${a.conn.uid}`))).val()?.code === code, 'a CrazyGames friend can invite without a friend request');
  let strangerInvite = true;
  try { await sendInvite(b.conn, c.conn.uid, code); } catch { strangerInvite = false; }
  check(!strangerInvite, 'a stranger still cannot invite');
  await removeInvite(c.conn, a.conn.uid);
  // a follow of the friend's state ends when the access ends (plan 5.: the server checks follows again)
  let followCancelled = false;
  const stopFollow = D.onValue(ref(a, `status/${c.conn.uid}`), () => {}, () => { followCancelled = true; });
  await sleep(300);
  await D.set(ref(c, `blocks/${c.conn.uid}/${a.conn.uid}`), true);
  check(await refusedRead(() => D.get(ref(a, `status/${c.conn.uid}`))), 'a blocked CrazyGames friend no longer sees the state');
  for (let k = 0; k < 20 && !followCancelled; k++) await sleep(100);
  check(followCancelled, 'and their follow of the state is ended');
  stopFollow();
  let blockedInvite = true;
  try { await sendInvite(a.conn, c.conn.uid, code); } catch { blockedInvite = false; }
  check(!blockedInvite, 'nor invites');
  await D.set(ref(c, `blocks/${c.conn.uid}/${a.conn.uid}`), null);
  await D.set(ref(c, `cgFriends/${c.conn.uid}`), null);
} else {
  check(await refusedRead(() => D.set(D.ref(a.conn.db, `cgFriends/${a.conn.uid}`), { [b.conn.uid]: 'B' })), 'a Google account has no CrazyGames friends');
}
// Lobby (phase 6): room name and size, READY, removing a player, at least 2 players, quick game, links.
{
  const ref = (conn, path) => D.ref(conn.db, `rooms/${code}/${path}`);
  const m0 = (await D.get(ref(a.conn, 'meta'))).val();
  const entry0 = (await D.get(D.ref(a.conn.db, `publicRooms/${code}`))).val();
  check(m0.name === 'Test room' && m0.maxPlayers === 8 && entry0?.name === 'Test room' && entry0?.creatorName === `Anna#${pa.tag}`, 'the room and its list entry have a name, a size and the creator');
  check(roomNameProblem('  ') === 'empty' && roomNameProblem('x'.repeat(25)) === 'long' && roomNameProblem('kurva szoba') === 'profane' && roomNameProblem('Zöld völgy') === null, 'room names: empty, too long and vulgar ones are refused');
  check(parseCode(new URL(roomLink(code), 'https://x.test/').searchParams.get('room') ?? '') === code, 'the room link carries the code');
  check(m0.mapVersion === MAP_VERSION && m0.worldSize === 'medium' && entry0?.mapVersion === MAP_VERSION && entry0?.worldSize === 'medium',
    'the room and its list entry carry the map version and the world size');
  await setReady(b.conn, code, m0, true);
  let p = (await D.get(ref(a.conn, 'players'))).val();
  check(p[b.conn.uid]?.mapVersion === MAP_VERSION, 'a player joins with the map version');
  check(isReady(m0, p[b.conn.uid]) && canStart(m0, p), 'B is READY: the creator can start');
  let wrongReady = true;
  try { await D.set(ref(b.conn, `players/${b.conn.uid}/ready`), `${m0.seed + 1}:${m0.worldSize}`); } catch { wrongReady = false; }
  check(!wrongReady, 'READY only for the current seed');
  let oldReady = true;
  try { await D.set(ref(b.conn, `players/${b.conn.uid}/ready`), m0.seed); } catch { oldReady = false; }
  check(!oldReady, 'READY as a bare seed (an old client) is refused in a room with a map version');
  // The creator changes the world size: B's READY no longer counts, then B says READY again for the new map.
  let otherSize = true;
  try { await setWorldSize(b.conn, code, 'tiny', m0); } catch { otherSize = false; }
  check(!otherSize, 'only the creator changes the world size');
  let badSize = true;
  try { await D.set(ref(a.conn, 'meta/worldSize'), 'huge'); } catch { badSize = false; }
  check(!badSize, 'an unknown world size is refused');
  let newVersion = true;
  try { await D.set(ref(a.conn, 'meta/mapVersion'), MAP_VERSION + 1); } catch { newVersion = false; }
  check(!newVersion, 'the map version cannot change');
  await setWorldSize(a.conn, code, 'tiny', m0);
  const mTiny = (await D.get(ref(a.conn, 'meta'))).val();
  p = (await D.get(ref(a.conn, 'players'))).val();
  check(mTiny.worldSize === 'tiny' && (await D.get(D.ref(a.conn.db, `publicRooms/${code}/worldSize`))).val() === 'tiny', 'the creator changes the world size (also in the list)');
  check(!isReady(mTiny, p[b.conn.uid]) && !canStart(mTiny, p), 'a new world size takes READY back');
  await setReady(b.conn, code, mTiny, true);
  await setWorldSize(a.conn, code, 'medium', mTiny);
  const m1 = (await D.get(ref(a.conn, 'meta'))).val();
  await setReady(b.conn, code, m1, true);
  // A client of another map generation (no or another mapVersion) cannot join the room.
  let oldJoin = true;
  try { await D.update(D.ref(c.conn.db, `rooms/${code}`), { [`players/${c.conn.uid}`]: { joinedAt: D.serverTimestamp(), name: `${c.conn.profile.name}#${c.conn.profile.tag}`, color: 2, seat: 7 }, 'seats/7': c.conn.uid }); } catch { oldJoin = false; }
  check(!oldJoin, 'a player without the map version (an old client) cannot join a new room');
  let wrongVersion = true;
  try { await D.update(D.ref(c.conn.db, `rooms/${code}`), { [`players/${c.conn.uid}`]: { joinedAt: D.serverTimestamp(), name: `${c.conn.profile.name}#${c.conn.profile.tag}`, color: 2, seat: 7, mapVersion: MAP_VERSION + 1 }, 'seats/7': c.conn.uid }); } catch { wrongVersion = false; }
  check(!wrongVersion, 'a player of another map version cannot join');
  // A small room: two places, removing a player, one player cannot start.
  const small = await createRoom(c.conn, { seed: 3, visibility: 'private', name: 'Kicsi', maxPlayers: 2 });
  await joinRoom(a.conn, small);
  // A full lobby is watched (2026-12-17, spec/multiplayer.md#nézőmód): no seat, no player entry.
  const watched = await joinRoom(b.conn, small);
  const smallPlayers = (await D.get(D.ref(c.conn.db, `rooms/${small}/players`))).val() ?? {};
  check(watched?.lobby === true && watched.spectator === true && Object.keys(smallPlayers).length === 2 && !smallPlayers[b.conn.uid],
    'a room of 2 is full with 2 players: a third one watches the lobby without a seat');
  // The same for a guest and a public room: the full public lobby is listed, and the guest watches it.
  {
    const pub = await createRoom(c.conn, { seed: 4, visibility: 'public', name: 'Tele', maxPlayers: 2 });
    await joinRoom(a.conn, pub);
    const g = await client('watcher', { google: false });
    await saveProfile(g.conn, { name: 'Guest', color: 3 }).catch(() => null);
    /** @type {any[]} */
    let seen = [];
    const off = watchPublicRooms(g.conn, (rooms) => { seen = rooms; });
    check(await waitFor(() => seen.some((r) => r.code === pub && r.players === 2 && r.maxPlayers === 2)), 'a guest sees a full public lobby in the list');
    off();
    const gw = await joinRoom(g.conn, pub).catch((e) => e);
    check(gw?.lobby === true && gw.spectator === true, `a guest watches a full public lobby (${gw?.code ?? JSON.stringify(gw)})`);
    const gWatch = await D.get(D.ref(g.conn.db, `rooms/${pub}/players`)).then((x) => Object.keys(x.val() ?? {}).length).catch(() => -1);
    check(gWatch === 2, 'the watching guest reads the lobby');
    await closeClient(g);
    await leaveRoom(c.conn, pub, true, (await D.get(D.ref(c.conn.db, `rooms/${pub}/meta`))).val().slot);
  }
  let selfKick = true;
  try { await kickPlayer(a.conn, small, c.conn.uid); } catch { selfKick = false; }
  check(!selfKick, 'only the creator removes players');
  await kickPlayer(c.conn, small, a.conn.uid);
  check(!(await D.get(D.ref(c.conn.db, `rooms/${small}/players/${a.conn.uid}`))).val(), 'the creator removes a player');
  let back = null;
  try { await joinRoom(a.conn, small); } catch (e) { back = e; }
  check(back?.code === 'kicked', 'a removed player cannot join again');
  let alone = true;
  try { await startRoom(c.conn, small, [c.conn.uid]); } catch { alone = false; }
  check(!alone, 'a game cannot start with one player');
  await leaveRoom(c.conn, small, true, (await D.get(D.ref(c.conn.db, `rooms/${small}/meta/slot`))).val());
  // Quick game: the public lobby waiting longest; with none, a new public room of 4. Lobbies of someone testing in a
  // browser meanwhile may be older: then quick game goes there, the test leaves it again and skips the second part.
  const others = Object.keys((await D.get(D.ref(c.conn.db, 'publicRooms'))).val() ?? {}).filter((k) => k !== code);
  const quick1 = await quickGame(c.conn, { name: 'Gyors', seed: 11 });
  check(quick1 === code || others.includes(quick1), 'quick game joins an open public lobby');
  await leaveRoom(c.conn, quick1, false);
  check(!(await D.get(D.ref(a.conn.db, `rooms/${quick1}/players/${c.conn.uid}`))).val(), 'C left the lobby again');
  if (others.length) console.log(`  --  quick game making a new room: skipped (${others.length} other public lobby is open)`);
  else {
    await setVisibility(a.conn, code, 'private', m1);
    await waitFor(() => !listed.includes(code));   // C's own copy of the list follows (quick game reads it)
    const quick2 = await quickGame(c.conn, { name: 'Gyors', seed: 11 });
    const qm = (await D.get(D.ref(c.conn.db, `rooms/${quick2}/meta`))).val();
    check(quick2 !== code && qm?.maxPlayers === QUICK_PLAYERS && qm.visibility === 'public' && qm.creator === c.conn.uid, 'quick game without an open lobby makes a public room of 4');
    if (qm?.creator === c.conn.uid) await leaveRoom(c.conn, quick2, true, qm.slot);
    else await leaveRoom(c.conn, quick2, false);
    await setVisibility(a.conn, code, 'public', m1);
  }
}
await startRoom(a.conn, code, order, true);
const meta = (await D.get(D.ref(a.conn.db, `rooms/${code}/meta`))).val();
check(meta.state === 'running' && typeof meta.startAt === 'number', 'room started with a server start time');
check(await waitFor(() => listedRooms.some((r) => r.code === code && r.running)), 'a started public room stays in the list as a running game (to watch)');
let forgedRunning = true;
try { await D.set(D.ref(c.conn.db, `publicRooms/${code}/running`), true); } catch { forgedRunning = false; }
check(!forgedRunning, "only the creator marks the list entry as running");
offList();
// After the start an outsider can only watch (spectator mode, 2026-12-17): no seat, no player entry.
const late = await joinRoom(c.conn, code);
check(late?.spectator === true && late.meta.state === 'running', 'joining after the start makes a spectator');
check(!(await D.get(D.ref(c.conn.db, `rooms/${code}/players/${c.conn.uid}`))).val(), 'a spectator takes no place in the room');

const game = (conn) => ({ conn, code, seed: meta.seed, order: meta.order, startAt: meta.startAt });
const rejected = { a: [], b: [] };
const simA = new Simulation(newGameState(meta.seed, meta.order), { viewer: a.conn.uid });
const simB = new Simulation(newGameState(meta.seed, meta.order), { viewer: b.conn.uid });
const stale = { a: 0, b: 0 };
/** @type {{ a: { day: number, hash: string }[], b: { day: number, hash: string }[] }} */
const desync = { a: [], b: [] };
const drvA = new LedgerDriver(simA, game(a.conn), { onRejected: (r) => rejected.a.push(r), onStale: () => stale.a++, onDesync: (day, hash) => desync.a.push({ day, hash }) });
const drvB = new LedgerDriver(simB, game(b.conn), { onRejected: (r) => rejected.b.push(r), onStale: () => stale.b++, onDesync: (day, hash) => desync.b.push({ day, hash }) });
const pump = setInterval(() => { drvA.update(); drvB.update(); }, 16);
check(drvA.game.startAt === drvB.game.startAt && meta.startAt > Date.now() - 5000, 'same start time in both browsers');
await sleep(Math.max(0, meta.startAt - b.conn.serverNow()) + 200);   // the clock starts START_DELAY_MS after START

let forged = true;
/** A log entry with its logAt (the rules check them together). */
const logEntry = (cl, entry) => { const key = D.push(D.ref(cl.conn.db, `rooms/${code}/log`)).key; return D.update(D.ref(cl.conn.db, `rooms/${code}`), { [`log/${key}`]: entry, [`logAt/${cl.conn.uid}`]: { tick: entry.tick, id: key } }).then(() => key); };
try { await logEntry(b, { uid: a.conn.uid, cmd: { type: 'sellAll' }, tick: drvB.clockTick + 10, at: D.serverTimestamp() }); } catch { forged = false; }
check(!forged, 'a log entry in another player\'s name is refused');
let outsider = true;
try { await logEntry(c, { uid: c.conn.uid, cmd: { type: 'sellAll' }, tick: drvB.clockTick + 10, at: D.serverTimestamp() }); } catch { outsider = false; }
check(!outsider, 'someone outside the room cannot write to its log');
// A command written into the past is stored, but every browser skips it (its tick is behind the clock at its `at`).
await sleep(600);   // past tick 1: the drivers read the log from tick 1
const pastRef = { key: await logEntry(b, { uid: b.conn.uid, cmd: { type: 'sellAll' }, tick: drvB.clockTick - 1, at: D.serverTimestamp() }) };

await sleep(300);
const cmdA = buildNearHome(simA, a.conn.uid, 'warehouse');
const cmdB = buildNearHome(simB, b.conn.uid, 'warehouse');
check(drvA.submit(cmdA).pending === true, 'A: build accepted as pending');
check(drvB.submit(cmdB).pending === true, 'B: build accepted as pending');
const foreign = simA.units.find((u) => u.owner === b.conn.uid);
drvA.submit({ type: 'destroy', id: foreign.id });
drvA.submit({ type: 'sell', product: 'oil', amount: Infinity });
await sleep(2500);
clearInterval(pump);

// Same tick for both, then compare.
const to = Math.max(tickOf(simA), tickOf(simB)) + 1;
const counted = (drv) => drv.log.filter((e) => drv.onTime(e));
runLog(simA, counted(drvA), to);
runLog(simB, counted(drvB), to);
const count = (sim, id) => sim.units.filter((u) => u.owner === id && u.slug === 'warehouse').length;
check(count(simA, a.conn.uid) === 2 && count(simA, b.conn.uid) === 2, 'both new warehouses are in A\'s game');
check(count(simB, a.conn.uid) === 2 && count(simB, b.conn.uid) === 2, 'both new warehouses are in B\'s game');
check(simA.units.some((u) => u.id === foreign.id), 'A could not destroy B\'s building');
check(rejected.a.includes('notOwner'), 'A was told why (notOwner)');
check(drvA.log.length === 5 && drvB.log.length === 5, `both logs have the 5 entries (${drvA.log.length}, ${drvB.log.length})`);
const pastA = drvA.log.find((e) => e.key === pastRef.key), pastB = drvB.log.find((e) => e.key === pastRef.key);
check(!!pastA && !drvA.onTime(pastA) && !!pastB && !drvB.onTime(pastB), 'a command written into the past is skipped by every browser');
check(drvA.log.every((e, k) => e.key === drvB.log[k].key && e.tick === drvB.log[k].tick), 'same entries at the same ticks in both logs');
check(stale.a === 0 && stale.b === 0, 'no replay was needed');
const hA = stateHash(simA), hB = stateHash(simB);
check(hA === hB, `same state hash at tick ${to}: ${hA} / ${hB}`);

// A browser joining later (or restarting) replays the whole log and reaches the same state.
const simLate = new Simulation(newGameState(meta.seed, meta.order), { viewer: b.conn.uid });
const drvLate = new LedgerDriver(simLate, game(b.conn), {});
await sleep(500);
runLog(simLate, counted(drvLate), to);
check(stateHash(simLate) === hA, 'a replay from the seed gives the same hash');

// Checkpoints. The end of a game day is two real minutes away, so the test runs both browsers to the end of day 1
// (tick TICKS_PER_DAY; the rules accept a checkpoint only at its day's tick) and ends the day by hand.
// B's state is spoiled first: with two players the creator's (A's) state is valid, A uploads it, B restores it.
const dayEnd = TICKS_PER_DAY;
runLog(simA, counted(drvA), dayEnd);
runLog(simB, counted(drvB), dayEnd);
const hDay = stateHash(simA);
check(stateHash(simB) === hDay, `same state hash at the end of day 1 (tick ${dayEnd})`);
const fineB = stateHash(simB);
simB.company(b.conn.uid).p.money += 1;
check(stateHash(simB) !== fineB, "B's state is spoiled on purpose");
let badVote = true;
try { await D.set(D.ref(b.conn.db, `rooms/${code}/hashes/9/${b.conn.uid}`), 'abc'); } catch { badVote = false; }
check(!badVote, 'a day vote without { h, m } is refused');
drvA.dayHash(1);
drvB.dayHash(1);
check(await waitFor(() => desync.b.length === 1, 8000), 'B is told that its day differs from the valid state');
check(desync.a.length === 0, 'A (the creator, valid state) is not');
const cp = desync.b[0] ? await awaitCheckpoint(b.conn, code, 1, desync.b[0].hash, 10000) : null;
check(!!cp && cp.hash === hDay && cp.tick === dayEnd, 'A uploaded the checkpoint of the valid state; it checks out');
let overwrite = true;
try { await D.set(D.ref(b.conn.db, `rooms/${code}/checkpoints/1`), { hash: hash53('x'), tick: 1, state: 'x' }); } catch { overwrite = false; }
check(!overwrite, 'a checkpoint cannot be overwritten');
let unvoted = true;
try { await D.set(D.ref(b.conn.db, `rooms/${code}/checkpoints/2`), { hash: hDay, tick: 2 * dayEnd, state: canonicalJson(simA.state) }); } catch { unvoted = false; }
check(!unvoted, 'a checkpoint needs the same hash from its writer for that day');
let outsiderCp = true;
try { await D.set(D.ref(c.conn.db, `rooms/${code}/checkpoints/3`), { hash: hDay, tick: 3 * dayEnd, state: canonicalJson(simA.state) }); } catch { outsiderCp = false; }
check(!outsiderCp, 'someone outside the room cannot write a checkpoint');
const restored = cp ? new Simulation(JSON.parse(cp.state), { viewer: b.conn.uid }) : null;
check(!!restored && stateHash(restored) === hDay && tickOf(restored) === dayEnd, "B restored from the checkpoint has A's state");
const latest = await latestCheckpoint(c.conn, code, meta.order);
check(latest?.day === 1, 'the latest valid checkpoint is found');
check((await latestCheckpoint(c.conn, code, meta.order, dayEnd)) === null, 'no checkpoint before it: start from the seed');
// A tab in the background does not run and votes late: the others wait for every player in the room.
const before = desync.b.length;
drvB.dayHash(4);
await sleep(1500);
check(desync.b.length === before, "B does not decide alone while A is in the room");
drvA.dayHash(4);
check(await waitFor(() => desync.b.length === before + 1, 8000), "A's later vote decides the day: B differs");

// B reloads its tab and returns to the running game: only the game the tab remembers, from the latest checkpoint,
// reading only the log after it.
await forgetGame(b.conn);
await waitFor(() => !b.conn.game);
const notRemembered = await joinRoom(b.conn, code);
check(notRemembered?.spectator === false, 'a player of the game enters it as a player, also with the code');
await rememberGame(b.conn, code);
check(await waitFor(() => b.conn.game === code), "the running game is remembered in the player's private node");
check(await refusedRead(() => D.get(D.ref(c.conn.db, `private/${b.conn.uid}/game`))) && !(await D.get(D.ref(c.conn.db, `profiles/${b.conn.uid}`))).val()?.game, "nobody else can see which game the player is in");
const back = await joinRoom(b.conn, code);
check(back?.meta.state === 'running' && !back.spectator, 'the remembered game can be entered again');
const stranger = await joinRoom(c.conn, code);
check(stranger?.spectator === true, 'someone who is not a player of the game enters it as a spectator');
// The spectator runs the same log but writes nothing: no commands, no online mark, no day hash.
const drvSpec = new LedgerDriver(new Simulation(newGameState(meta.seed, meta.order), { viewer: meta.order[0] }), { ...game(c.conn), spectator: true }, {});
await waitFor(() => drvSpec.ready, 3000);
check(drvSpec.ready && drvSpec.submit({ type: 'sell', product: 'oil', amount: 1 }).reason === 'spectator' && drvSpec.propose('pause', true).reason === 'spectator', 'a spectator reads the game but cannot give commands or propose votes');
drvSpec.dayHash(9999);
await sleep(500);
check(!(await D.get(D.ref(c.conn.db, `rooms/${code}/online/${c.conn.uid}`))).val() && !(await D.get(D.ref(c.conn.db, `rooms/${code}/hashes/9999/${c.conn.uid}`))).val(), 'a spectator is not marked online and writes no day hash');
check(await refusedRead(() => D.set(D.ref(c.conn.db, `rooms/${code}/online/${c.conn.uid}`), true)), 'the rules refuse the online mark of a spectator');
drvSpec.dispose();
await forgetGame(b.conn);
const simBack = new Simulation(JSON.parse(latest?.state ?? canonicalJson(simA.state)), { viewer: b.conn.uid });
const drvBack = new LedgerDriver(simBack, game(b.conn), {});
await waitFor(() => drvBack.ready, 3000);
check(drvBack.ready && drvBack.log.length === 0, 'the returning browser reads only the log after the checkpoint');
check(drvA.submit({ type: 'sell', product: 'oil', amount: 1 }).pending === true, 'A: a command after B returned');
const pump2 = setInterval(() => { drvA.update(); drvBack.update(); }, 16);
await sleep(2500);
clearInterval(pump2);
const to2 = Math.max(tickOf(simA), tickOf(simBack)) + 1;
runLog(simA, counted(drvA), to2);
runLog(simBack, counted(drvBack), to2);
check(drvBack.log.length === 1, `the returning browser got the new command (${drvBack.log.length})`);
check(stateHash(simBack) === stateHash(simA), `the returning browser has the same hash at tick ${to2}`);

// Speed and pause votes (spec/multiplayer.md#idő-sebesség-szünet): A and B (returned) are in the game.
{
  const refusedV = async (fn) => { try { await fn(); return false; } catch { return true; } };
  const pump3 = setInterval(() => { drvA.update(); drvBack.update(); }, 16);
  check(drvA.submit({ type: 'setSpeed', speed: 1 }).reason === 'voteSame', 'a vote for the speed the game already has is refused');
  check(drvA.submit({ type: 'setSpeed', speed: 5 }).pending === true, 'A proposes 5× speed');
  await waitFor(() => drvBack.openVote?.vote.value === 5);
  const open = drvBack.openVote;
  check(open?.vote.n === 2 && open.yes === 1 && open.mine === null, "B sees A's proposal with A's yes, 2 voters");
  check(drvA.submit({ type: 'togglePause' }).reason === 'voteBusy', 'one vote at a time');
  check(await refusedV(() => castBallot(c.conn, code, 0, false)), 'someone outside the room cannot vote');
  check(await refusedV(() => castBallot(a.conn, code, 0, false)), 'nobody votes twice');
  check(drvA.clock.speed === 1, 'still 1× while the vote is open (1 of 2 is not a majority)');
  drvBack.vote(true);
  await waitFor(() => drvA.clock.speed === 5 && drvBack.clock.speed === 5, 4000);
  check(drvA.clock.speed === 5 && drvBack.clock.speed === 5 && drvA.timelineKey === drvBack.timelineKey, 'B voted yes: both browsers run at 5× from the same moment');
  const t1 = drvA.clockTick;
  await sleep(1000);
  check(drvA.clockTick - t1 >= 45, `the clock runs 5× fast (${drvA.clockTick - t1} ticks in 1 s)`);
  check(await refusedV(() => proposeVote(b.conn, code, 1, { kind: 'pause', value: true, n: 2 })), 'the next vote is refused until the gap is over');
  check(drvA.submit({ type: 'sell', product: 'oil', amount: 1 }).pending === true, 'A: a command at 5×');
  await sleep(VOTE_GAP_MS - 1000);
  // A pause vote where B votes no: 1–1 is a tie, the game goes on.
  check(drvBack.submit({ type: 'togglePause' }).pending === true, 'B proposes a pause');
  await waitFor(() => drvA.openVote?.vote.kind === 'pause');
  drvA.vote(false);
  await waitFor(() => drvA.timeline.verdicts[1] && drvBack.timeline.verdicts[1], 4000);
  check(drvA.timeline.verdicts[1]?.passed === false && drvBack.timeline.verdicts[1]?.passed === false && !drvA.clock.paused, 'A voted no: a tie fails, the game is not paused');
  await sleep(500);
  clearInterval(pump3);
  const to3 = Math.max(tickOf(simA), tickOf(simBack)) + 1;
  runLog(simA, counted(drvA), to3);
  runLog(simBack, counted(drvBack), to3);
  check(stateHash(simBack) === stateHash(simA), `same hash after the votes at tick ${to3}`);

  // Room chat: only the players, one message a second, at most 200 characters, vulgar words starred when shown.
  let seen = [];
  const offChat = watchChat(b.conn, code, (list) => { seen = list; });
  await sendChat(a.conn, code, '  hello   there  ');
  check(await waitFor(() => seen.length === 1 && seen[0].body === 'hello there' && seen[0].uid === a.conn.uid), 'B gets A\'s chat message (one line, trimmed)');
  check(await refusedV(() => sendChat(a.conn, code, 'again')), 'a second message within a second is refused');
  check(await refusedV(() => sendChat(c.conn, code, 'hi')), 'someone outside the room cannot write to its chat');
  await sleep(1100);
  check(await refusedV(() => D.set(D.ref(a.conn.db, `rooms/${code}/chat/x`), { uid: a.conn.uid, body: 'x'.repeat(201), at: D.serverTimestamp() })), 'a message over 200 characters is refused');
  await sendChat(b.conn, code, 'te kurva');
  check(await waitFor(() => seen.length === 2 && seen[1].body === 'te *****'), 'a vulgar word is starred when shown');
  // B blocks A: A's messages are not shown to B any more; unblocked, they are back.
  await blockPlayer(b.conn, a.conn.uid);
  check(await waitFor(() => seen.length === 1 && seen[0].uid === b.conn.uid), "a blocked player's messages are hidden");
  await unblockPlayer(b.conn, a.conn.uid);
  check(await waitFor(() => seen.length === 2), "unblocked: the player's messages are shown again");
  offChat();
}
// Elimination votes (phase 9): only the room's players open one, once per tick, and vote once.
{
  const refusedO = async (fn) => { try { await fn(); return false; } catch { return true; } };
  const t = 99999999;   // a tick the test game never reaches
  check(await refusedO(() => proposeOut(c.conn, code, t, { players: [a.conn.uid], n: 1 })), 'someone outside the room cannot open an elimination vote');
  await proposeOut(a.conn, code, t, { players: [b.conn.uid], n: 1 });
  check(await refusedO(() => proposeOut(b.conn, code, t, { players: [b.conn.uid], n: 1 })), 'an elimination vote is opened only once');
  check(await refusedO(() => proposeOut(a.conn, code, t + 1, { players: [c.conn.uid], n: 1 })), 'only players of the room can be out');
  check(await refusedO(() => castOutBallot(c.conn, code, t, true)), 'someone outside the room cannot vote on it');
  await castOutBallot(a.conn, code, t, true);
  check(await refusedO(() => castOutBallot(a.conn, code, t, false)), 'one ballot per player');
  check(await refusedO(() => castOutBallot(a.conn, code, t + 2, true)), 'no ballot without an elimination');
}
drvBack.dispose();

// At most MAX_ROOMS rooms at a time: the running game holds a slot, the rest are filled until the next one is refused.
const free = await sweepRooms(c.conn);
check(free.length <= MAX_ROOMS - 1, `the running game holds a slot (${MAX_ROOMS - free.length} in use)`);
const extra = [];
for (let k = 0; k < free.length; k++) extra.push(await createRoom(c.conn, { seed: 100 + k, visibility: 'private', name: 'Test room' }));
let busy = null;
try { await createRoom(c.conn, { seed: 999, visibility: 'public', name: 'Test room' }); } catch (e) { busy = e; }
check(busy?.code === 'busy', `room ${MAX_ROOMS + 1} is refused (busy)`);
let stolen = true;
try { await D.set(D.ref(c.conn.db, 'slots/0'), extra[0] ?? 'XXXXXX'); } catch { stolen = false; }
check(!stolen, 'a slot in use cannot be taken');
for (const x of extra) {
  const m = (await D.get(D.ref(c.conn.db, `rooms/${x}/meta`))).val();
  await leaveRoom(c.conn, x, true, m.slot);
}
check((await sweepRooms(c.conn)).length === MAX_ROOMS - 1, 'the deleted lobbies free their slots');
// The Cloudflare server has 20 slots (CrazyGames), Firebase 10: the rules allow slots 10..19 only to a Cloudflare token.
if (cloudflare) check(!(await refusedRead(() => D.get(D.ref(c.conn.db, 'slots/15')))), 'the Cloudflare server has slots 10..19');
else check(await refusedRead(() => D.get(D.ref(c.conn.db, 'slots/15'))), 'Firebase has 10 slots only');
check(await refusedRead(() => D.get(D.ref(c.conn.db, 'slots/20'))), 'no slot 20');

// PLAY AGAIN TOGETHER (2026-12-17): the first player creates the next lobby and writes its code once; the others join it.
check(await refusedRead(() => D.set(D.ref(c.conn.db, `rooms/${code}/next`), 'ABCDEF')), 'someone outside the room cannot set the next lobby');
const nextA = await playAgain(a.conn, code);
check(typeof nextA === 'string' && (await D.get(D.ref(a.conn.db, `rooms/${code}/next`))).val() === nextA, 'the first player creates the next lobby');
const nextMeta = (await D.get(D.ref(a.conn.db, `rooms/${nextA}/meta`))).val();
check(nextMeta?.state === 'lobby' && nextMeta.name === meta.name && nextMeta.maxPlayers === meta.maxPlayers, 'the next lobby has the old room\'s name and size');
const nextB = await playAgain(b.conn, code);
check(nextB === nextA && !!(await D.get(D.ref(b.conn.db, `rooms/${nextA}/players/${b.conn.uid}`))).val(), 'the second player joins the same lobby');
const otherLobby = await createRoom(b.conn, { seed: 5, visibility: 'private', name: 'Test room' });
check(await refusedRead(() => D.set(D.ref(b.conn.db, `rooms/${code}/next`), otherLobby)), 'the next lobby is written only once');
await leaveRoom(b.conn, otherLobby, true, (await D.get(D.ref(b.conn.db, `rooms/${otherLobby}/meta`))).val().slot);
await leaveRoom(a.conn, nextA, true, nextMeta.slot);
check((await sweepRooms(c.conn)).length === MAX_ROOMS - 1, 'the next lobby frees its slot when closed');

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
await Promise.all([a, b, c].map(closeClient));
console.log(failed ? `${failed} check(s) failed` : 'all multiplayer checks passed');
process.exit(failed ? 1 : 0);
