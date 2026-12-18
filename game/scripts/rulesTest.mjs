// The database rules, node by node (plan C, phase 10): `npm run emulators`, then `npm run rulestest`.
// For every top-level node and every room child it checks who may read and write it, and that a stranger, a player
// of another room or a client that is not signed in may not (database.rules.json). A guest (anonymous account) may
// do what a Google account may (decision 2026-12-16). Then the account deletion (net/account.js):
// everything of the player goes, the friends' side too, and the Auth account.
// netTest.mjs checks the flows (rooms, log, votes, friends …); this one is the systematic refusal matrix.
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, connectAuthEmulator, signInAnonymously, signInWithCredential, GoogleAuthProvider, deleteUser } from 'firebase/auth';
import * as D from 'firebase/database';
import { Simulation, newGameState } from '../src/sim/simulation.js';
import { createRoom, joinRoom, startRoom, leaveRoom, leaveGame, rememberGame } from '../src/net/rooms.js';
import { sendChat } from '../src/net/chat.js';
import { saveProfile, handleKey } from '../src/net/profile.js';
import { REQUEST_GAP_MS, sendFriendRequest, acceptFriend, blockPlayer, removeFriend } from '../src/net/friends.js';
import { writeCloudSave } from '../src/net/cloudSaves.js';
import { sendInvite } from '../src/net/invites.js';
import { accountDataPaths, eraseAccountData } from '../src/net/account.js';
import { useFlatTerrain } from './terrainNode.js';
// the economy and the network do not depend on the terrain: a flat, empty map (sim/terrain/flatTerrain.js)
useFlatTerrain();

const config = {
  apiKey: 'demo-key', projectId: 'turning-green-game', appId: 'demo',
  databaseURL: 'https://turning-green-game-default-rtdb.europe-west1.firebasedatabase.app',
};

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}`); if (!ok) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A signed-in client: Google on the emulator (an unsigned test token), or anonymous (a guest). */
async function client(name, { google = true, picture: pic = '' } = {}) {
  const app = initializeApp(config, `${name}-${Date.now()}`);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = D.getDatabase(app);
  D.connectDatabaseEmulator(db, '127.0.0.1', 9000);
  const id = `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const picture = pic || `https://lh3.googleusercontent.com/a/rules-${id}`;
  const token = JSON.stringify({ sub: id, email: `${id}@example.com`, email_verified: true, picture });
  const user = google ? (await signInWithCredential(auth, GoogleAuthProvider.credential(token))).user : (await signInAnonymously(auth)).user;
  let offset = 0;
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { offset = Number(s.val()) || 0; });
  /** @type {any} */
  let profile = null;
  D.onValue(D.ref(db, `profiles/${user.uid}`), (s) => { profile = s.val(); });
  /** @type {string | null} */
  let game = null;
  if (google) D.onValue(D.ref(db, `private/${user.uid}/game`), (s) => { game = s.val(); });
  return { app, auth, picture, conn: { D, db, uid: user.uid, photo: null, serverNow: () => Date.now() + offset, get profile() { return profile; }, get game() { return game; } } };
}

/** True if the operation is allowed. */
const can = async (fn) => { try { await fn(); return true; } catch { return false; } };
const r = (cl, p) => D.ref(cl.conn.db, p);
const read = (cl, p) => D.get(r(cl, p));
const set = (cl, p, v) => D.set(r(cl, p), v);
const now = D.serverTimestamp();
/** A page's key under status/{uid} (a push key: 20 characters). */
const CONN = 'c0000000000000000000';
const waitFor = async (cond, ms = 3000) => { for (let t = 0; t < ms && !cond(); t += 50) await sleep(50); return cond(); };

const timeout = setTimeout(() => { console.error('FAIL  timed out (is the emulator running? npm run emulators)'); process.exit(1); }, 120000);
// a: room creator, b: player of a's room, s: a stranger (signed in, in no room), anon: an anonymous account.
const [a, b, s, anon] = await Promise.all([client('a'), client('b'), client('s'), client('anon', { google: false })]);
const [pa, pb] = await Promise.all([saveProfile(a.conn, { name: 'Rules A', color: 0 }), saveProfile(b.conn, { name: 'Rules B', color: 1 })]);
await saveProfile(s.conn, { name: 'Rules S', color: 2 });
await waitFor(() => a.conn.profile && b.conn.profile && s.conn.profile);
const A = a.conn.uid, B = b.conn.uid, X = s.conn.uid;

// ── The root, guests and clients that are not signed in ─────────────────────────────────────────────────────────
check(!(await can(() => read(a, '/'))) && !(await can(() => set(a, 'other', 1))), 'root: nobody reads or writes the whole database, nor an unknown node');
for (const p of ['publicRooms', `profiles/${A}`, `handles/${handleKey('Rules A', pa.tag)}`]) {
  check(await can(() => read(anon, p)), `guest: reads ${p.split('/')[0]}`);
}
check(await can(() => set(anon, `status/${anon.conn.uid}/${CONN}`, { state: 'online', at: now })), 'guest: writes its own status');
for (const p of [`saves/${anon.conn.uid}`, `saveStates/${anon.conn.uid}`, `friends/${anon.conn.uid}`, `friendRequests/${anon.conn.uid}`, `sentRequests/${anon.conn.uid}`, `invites/${anon.conn.uid}`]) {
  check(!(await can(() => read(anon, p))), `guest: no ${p.split('/')[0]} (cannot read)`);
}
check(!(await can(() => set(anon, `friendRequests/${A}/${anon.conn.uid}`, { at: now }))), 'guest: cannot send a friend request');
check(!(await can(() => set(anon, `requestAt/${anon.conn.uid}`, now))), 'guest: no request timer');
{
  const nobody = initializeApp(config, `nobody-${Date.now()}`);
  const nobodyDb = D.getDatabase(nobody);
  D.connectDatabaseEmulator(nobodyDb, '127.0.0.1', 9000);
  for (const p of ['publicRooms', 'slots/0', `profiles/${A}`]) {
    check(!(await can(() => D.get(D.ref(nobodyDb, p)))), `not signed in: cannot read ${p.split('/')[0]}`);
  }
  check(!(await can(() => D.set(D.ref(nobodyDb, `status/x/${CONN}`), { state: 'online', at: now }))), 'not signed in: cannot write a status');
  await deleteApp(nobody);
}

// ── profiles, handles ───────────────────────────────────────────────────────────────────────────────────────────
check(await can(() => read(s, `profiles/${A}`)), 'profiles: a signed-in player reads any profile (names in rooms and lists)');
check(!(await can(() => set(s, `profiles/${A}/color`, 3))), "profiles: nobody writes another player's profile");
check(!(await can(() => set(a, `profiles/${A}/admin`, true))), 'profiles: no unknown field');
check(!(await can(() => set(a, `profiles/${A}/game`, 'ABCDEF'))), 'profiles: the running game is not kept in the public profile');
check(await can(() => set(a, `private/${A}/game`, 'ABCDEF')) && await can(() => read(a, `private/${A}`)), 'private: the player writes and reads the own running game');
check(!(await can(() => read(s, `private/${A}`))) && !(await can(() => read(s, `private/${A}/game`))), "private: nobody else reads which game a player is in");
check(!(await can(() => set(s, `private/${A}/game`, 'ZZZZZZ'))), "private: nobody writes another player's game");
check(!(await can(() => set(a, `private/${A}/game`, 'TOOLONG1'))) && !(await can(() => set(a, `private/${A}/extra`, 1))), 'private: game is a room code (6 characters), no unknown field');
await set(a, `private/${A}/game`, null);
check(!(await can(() => set(a, `profiles/${A}/photo`, 'https://evil.example.com/x.png'))), 'profiles: only a Google picture');
check(!(await can(() => set(a, `profiles/${A}/photo`, b.picture))), 'profiles: only the own Google picture (the one of the sign-in token), not any googleusercontent.com image');
check(await can(() => set(a, `profiles/${A}/photo`, a.picture)), "profiles: the own Google picture is accepted");
check(!(await can(() => set(a, `profiles/${A}/photo`, 'https://images.crazygames.com/userportal/avatars/4.png'))), "profiles: a CrazyGames avatar that is not the account's own is refused");
{
  // The CrazyGames package: the server puts the CrazyGames avatar in the token's picture (server/auth.js).
  const cg = await client('rules-cg', { picture: 'https://images.crazygames.com/userportal/avatars/16.png' });
  await saveProfile(cg.conn, { name: 'Rules CG', color: 2 });
  check(await can(() => set(cg, `profiles/${cg.conn.uid}/photo`, cg.picture)), "profiles: the own CrazyGames avatar (the token's picture) is accepted");
  check(!(await can(() => set(cg, `profiles/${cg.conn.uid}/photo`, 'https://images.crazygames.com/userportal/avatars/4.png'))), 'profiles: another CrazyGames avatar is refused');
  await deleteApp(cg.app);
}
check(!(await can(() => set(s, `handles/${handleKey('Someone', '0001')}`, X))), "handles: a name#tag only together with the own profile's name#tag (no squatting)");
check(!(await can(() => D.remove(r(s, `handles/${handleKey('Rules A', pa.tag)}`)))), "handles: nobody removes another player's name#tag");
check(!(await can(() => set(s, 'handles/free_0001', A))), 'handles: nobody claims a name#tag for another player');
{
  // A vulgar name is refused by the rules too (a short list of stems), not only by the name picker.
  // A fresh tag each run: the emulator keeps the handles of earlier runs.
  const tag = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  let cur = { name: s.conn.profile.name, tag: s.conn.profile.tag };
  // A rename writes the new name#tag and releases the old one in the same write.
  const rename = async (name, { release = true } = {}) => {
    const ok = await can(() => D.update(D.ref(s.conn.db), {
      ...(release ? { [`handles/${handleKey(cur.name, cur.tag)}`]: null } : {}),
      [`handles/${handleKey(name, tag)}`]: X, [`profiles/${X}/name`]: name, [`profiles/${X}/tag`]: tag,
    }));
    if (ok) cur = { name, tag };
    return ok;
  };
  check(!(await rename('Fuck Me')) && !(await rename('KURVA')) && !(await rename('Köcsög')), 'profiles: a vulgar name is refused (any case, accented)');
  check(!(await rename('\u0421ilent')) && !(await rename('Rules\u202ES')) && !(await rename('Rules\u200BS')), 'profiles: no look-alike letters of another script, no invisible or direction-changing character');
  check(!(await rename('Two  spaces')) && !(await rename(' Lead')) && !(await rename('Trail ')), 'profiles: single spaces only, none at the ends');
  check(!(await rename(`Kept S${tag}`, { release: false })), 'profiles: a rename releases the old name#tag in the same write');
  check(await rename(`Rules S${tag}`) && await rename(`Öröm Ű${tag}`) && await rename(`Rules S${tag}`), 'profiles: an ordinary name is accepted (Hungarian accents too)');
  check(!(await can(() => set(s, `profiles/${X}`, null))), 'profiles: the profile goes only together with its name#tag');
}

// ── saves, saveStates ───────────────────────────────────────────────────────────────────────────────────────────
const solo = new Simulation(newGameState(7));
const saveId = await writeCloudSave(a.conn, null, 'Rules save', solo.snapshot(), { day: 0, money: solo.money, co2: 0 });
check(!(await can(() => read(s, `saves/${A}`))) && !(await can(() => read(s, `saveStates/${A}/${saveId}`))), "saves: nobody reads another player's saves");
check(!(await can(() => set(s, `saves/${A}/${saveId}/name`, 'x'))) && !(await can(() => D.remove(r(s, `saveStates/${A}/${saveId}`)))), "saves: nobody changes or removes another player's save");
check(!(await can(() => set(a, `saveStates/${A}/s10`, '{}'))) && !(await can(() => set(a, `saveStates/${A}/x1`, '{}'))), 'saves: only the places s0–s9');
check(!(await can(() => set(a, `saveStates/${A}/s9`, '{}'))), 'saves: a state needs its list entry (same write)');

// ── status, blocks, friendRequests, sentRequests, friends, invites ─────────────────────────────────────────────
check(await can(() => set(a, `status/${A}/${CONN}`, { state: 'online', at: now })), 'status: the player writes the entry of a page');
check(!(await can(() => set(a, `status/${A}`, { state: 'online', at: now }))), 'status: not one entry for the player, one per page');
check(!(await can(() => set(a, `status/${A}/short`, { state: 'online', at: now }))), 'status: a page entry has a push key');
check(!(await can(() => set(s, `status/${A}/${CONN}`, { state: 'game', at: now }))), "status: nobody writes another player's status");
check(!(await can(() => set(a, `status/${A}/${CONN}`, { state: 'away', at: now }))), 'status: only online, lobby or game');
check(!(await can(() => set(s, `status/${A}`, null))), "status: nobody removes another player's status");
check(!(await can(() => read(s, `status/${A}`))), 'status: a stranger cannot read it');
check(!(await can(() => set(s, `blocks/${A}/${X}`, true))) && !(await can(() => read(s, `blocks/${A}`))), "blocks: nobody writes or reads another player's blocks");
check(!(await can(() => set(a, `blocks/${A}/${A}`, true))), 'blocks: nobody blocks themselves');
check(!(await can(() => set(s, `friendRequests/${B}/${A}`, { at: now }))), 'friendRequests: nobody sends a request in another name');
check(!(await can(() => set(a, `friendRequests/${A}/${A}`, { at: now }))), 'friendRequests: no request to oneself');
check(!(await can(() => set(s, `friends/${A}/${B}`, { since: now }))), 'friends: a stranger cannot make two players friends');
check(!(await can(() => read(s, `friends/${A}`))), "friends: nobody reads another player's friends");
check(!(await can(() => set(s, `sentRequests/${A}/${B}`, { at: now }))), 'sentRequests: nobody writes a sent copy in another name');
check(!(await can(() => read(s, `invites/${A}`))), "invites: nobody reads another player's invites");
{
  // A friendship needs the pending request removed in the same write, so a request kept back cannot bring it back.
  await sendFriendRequest(a.conn, `${s.conn.profile.name}#${s.conn.profile.tag}`);
  check(!(await can(() => D.update(D.ref(s.conn.db), { [`friends/${X}/${A}`]: { since: now }, [`friends/${A}/${X}`]: { since: now } }))), 'friends: accepting removes the request in the same write');
  await acceptFriend(s.conn, A);
  check((await read(a, `friends/${A}/${X}`)).exists(), 'friends: accepting the request makes them friends');
  check(!(await can(() => set(s, `friends/${X}/${A}`, null))), 'friends: one side alone cannot be removed (no one-sided friendship)');
  await removeFriend(a.conn, X);
  check(!(await can(() => set(s, `friends/${A}/${X}`, { since: now }))), 'friends: a removed friend cannot write the friendship back');
  // Friend requests: at most one every 5 s per sender, held by the rules (requestAt), not only by the client.
  const ask = (to, at = true) => can(() => D.update(D.ref(s.conn.db), {
    [`friendRequests/${to}/${X}`]: { at: now }, [`sentRequests/${X}/${to}`]: { at: now }, ...(at ? { [`requestAt/${X}`]: now } : {}),
  }));
  check(!(await ask(B, false)), 'friendRequests: a request needs the sender\'s request time in the same write');
  check(await ask(B) && !(await ask(A)), 'friendRequests: one request every 5 seconds');
  await D.update(D.ref(s.conn.db), { [`friendRequests/${B}/${X}`]: null, [`sentRequests/${X}/${B}`]: null });
}

// ── rooms: a lobby of a (b in it), then a running game ──────────────────────────────────────────────────────────
const lobby = await createRoom(a.conn, { seed: 777, visibility: 'public', name: 'Rules lobby', maxPlayers: 4 });
await joinRoom(b.conn, lobby);
const lobbyMeta = (await read(a, `rooms/${lobby}/meta`)).val();
check(await can(() => read(s, `rooms/${lobby}`)) && await can(() => read(s, 'publicRooms')), 'rooms: a signed-in player reads rooms and the public list');
check(!(await can(() => set(s, `publicRooms/${lobby}/name`, 'Hijacked'))), "publicRooms: nobody changes another player's list entry");
check(!(await can(() => D.remove(r(s, `publicRooms/${lobby}`)))), 'publicRooms: nobody removes the entry of a live lobby');
check(!(await can(() => set(a, `publicRooms/${lobby}/extra`, 1))), 'publicRooms: no unknown field');
check(!(await can(() => set(s, `publicRooms/ZZZZZZ`, { creator: X, seed: 1, createdAt: now }))), 'publicRooms: no entry without its room');
check(!(await can(() => set(s, `rooms/${lobby}/meta/name`, 'Hijacked'))), "meta: nobody changes another player's room");
check(!(await can(() => set(a, `rooms/${lobby}/meta/maxPlayers`, 8))), 'meta: the size is fixed once the room exists');
check(!(await can(() => set(a, `rooms/${lobby}/meta/name`, 'Kurva szoba'))) && !(await can(() => set(a, `rooms/${lobby}/meta/name`, 'FUCK room'))), 'meta: a vulgar room name is refused');
check(!(await can(() => set(a, `publicRooms/${lobby}/name`, 'Geci szoba'))), 'publicRooms: a vulgar room name is refused');
check(await can(() => set(a, `rooms/${lobby}/meta/name`, 'Zöld völgy')) && await can(() => set(a, `publicRooms/${lobby}/name`, 'Zöld völgy')), 'meta, publicRooms: an ordinary room name is accepted');
check(!(await can(() => set(a, `rooms/${lobby}/meta/creator`, B))), 'meta: the creator cannot hand the room over');
check(!(await can(() => set(s, 'rooms/QQQQQQ/meta', { ...lobbyMeta, creator: X, createdAt: now, slot: lobbyMeta.slot }))), 'meta: no new room without its own slot');
check(!(await can(() => D.remove(r(s, `rooms/${lobby}`)))), 'rooms: a stranger cannot delete a lobby with players');
check(!(await can(() => set(s, `rooms/${lobby}/players/${B}/color`, 5))), "players: nobody changes another player's entry");
check(!(await can(() => set(b, `rooms/${lobby}/players/${B}/admin`, true))), 'players: no unknown field');
check(!(await can(() => set(b, `rooms/${lobby}/players/${B}/name`, 'x'))), 'players: the name is name#tag (8–21 characters)');
{
  // The room's size: a new player takes a free seat below maxPlayers (4 here) in the same write.
  await waitFor(() => s.conn.profile?.name?.startsWith('Rules S'));
  const entry = (seat) => ({ joinedAt: now, name: `${s.conn.profile.name}#${s.conn.profile.tag}`, color: 2, seat });
  check(!(await can(() => set(s, `rooms/${lobby}/players/${X}`, { ...entry(0), seat: undefined }))), 'players: a new player needs a seat');
  check(!(await can(() => D.update(r(s, `rooms/${lobby}`), { [`players/${X}`]: entry(0), 'seats/0': X }))), 'seats: a seat held by a player of the room cannot be taken');
  check(!(await can(() => D.update(r(s, `rooms/${lobby}`), { [`players/${X}`]: entry(4), 'seats/4': X }))), 'seats: no seat beyond the room size');
  await joinRoom(s.conn, lobby);
  check((await read(s, `rooms/${lobby}/players/${X}/seat`)).val() === 2 && (await read(s, `rooms/${lobby}/seats/2`)).val() === X, 'seats: joining takes the first free seat');
  await leaveRoom(s.conn, lobby, false);
  check((await read(s, `rooms/${lobby}/seats/2`)).val() === null && !(await read(s, `rooms/${lobby}/players/${X}`)).exists(), 'seats: leaving frees the seat');
}
check(!(await can(() => set(b, `rooms/${lobby}/players/${B}/photo`, a.picture))) && await can(() => set(b, `rooms/${lobby}/players/${B}/photo`, b.picture)), 'players: only the own Google picture');
check(!(await can(() => set(b, `rooms/${lobby}/players/${B}/name`, `Rules A#${pa.tag}`))), "players: nobody takes another player's name#tag");
check(!(await can(() => set(b, `rooms/${lobby}/players/${B}/name`, 'Kurva B#1234'))), 'players: the name is the one of the profile');
check(await can(() => set(b, `rooms/${lobby}/players/${B}/name`, `Rules B#${pb.tag}`)), 'players: the own name#tag is accepted');
check(!(await can(() => set(a, `publicRooms/${lobby}/creatorName`, `Rules B#${pb.tag}`))), "publicRooms: the creator's name is the one of the profile");
check(!(await can(() => set(b, `rooms/${lobby}/kicked/${A}`, true))), 'kicked: only the creator removes players');
check(!(await can(() => set(a, `rooms/${lobby}/kicked/${A}`, true))), 'kicked: the creator cannot remove themselves');
check(!(await can(() => set(a, `rooms/${lobby}/log/x`, { uid: A, cmd: { type: 'build' }, tick: 1, at: now }))), 'log: nothing is written before the start');
check(!(await can(() => set(a, `rooms/${lobby}/voteSeq`, { k: 0, at: now }))), 'votes: no vote before the start');
check(!(await can(() => set(s, `rooms/${lobby}/chat/x`, { uid: X, body: 'hi', at: now, }))), 'chat: someone outside the room cannot write');
check(!(await can(() => set(s, `rooms/${lobby}/chatAt/${A}`, now))), "chatAt: nobody writes another player's last message time");
check(!(await can(() => set(s, `invites/${B}/${A}`, { code: lobby, at: now }))), 'invites: nobody invites in another name');
check(!(await can(() => set(s, `slots/0`, lobby))) && !(await can(() => set(a, 'slots/x', lobby))), 'slots: no slot for a room of another player, nor outside 0–9');
check(!(await can(() => read(s, 'slots'))) && (await read(s, `slots/${lobbyMeta.slot}`)).val() === lobby, "slots: not readable together; a public room's slot is");
{
  const hidden = await createRoom(b.conn, { seed: 5, visibility: 'private', name: 'Rules private', maxPlayers: 2 });
  const hiddenSlot = (await read(b, `rooms/${hidden}/meta`)).val().slot;
  check(!(await can(() => read(s, `slots/${hiddenSlot}`))), "slots: the code of a live private room cannot be read from its slot");
  await leaveRoom(b.conn, hidden, true, hiddenSlot);
}
{
  // The chat allows one message per write: a write with more messages is refused, even with a fresh chatAt.
  const burst = { [`chat/zz1`]: { uid: B, body: 'one', at: now }, [`chat/zz2`]: { uid: B, body: 'two', at: now }, [`chatAt/${B}`]: { at: now, id: 'zz1' } };
  check(!(await can(() => D.update(r(b, `rooms/${lobby}`), burst))), 'chat: several messages in one write are refused');
  check(await can(() => sendChat(b.conn, lobby, 'hello')), 'chat: a player sends one message');
  check(!(await can(() => sendChat(b.conn, lobby, 'again'))), 'chat: one message a second');
}

await startRoom(a.conn, lobby, [A, B]);
const game = lobby;
check(!(await can(() => set(s, `rooms/${game}/players/${X}`, { joinedAt: now, name: 'Rules S#0000', color: 2 }))), 'players: nobody joins a running game');
check(!(await can(() => set(a, `rooms/${game}/meta/seed`, 1))), 'meta: the settings are fixed once the game runs');
// a log entry goes with the player's logAt (one command a tick, plans/backend-security-fix-plan.md 2.)
const logWrite = (cl, uid, key, entry) => D.update(r(cl, `rooms/${game}`), { [`log/${key}`]: entry, [`logAt/${uid}`]: { tick: entry.tick, id: key } });
check(!(await can(() => set(a, `rooms/${game}/log/e0`, { uid: A, cmd: { type: 'build' }, tick: 1, at: now }))), 'log: an entry without its logAt is refused');
check(await can(() => logWrite(a, A, 'e1', { uid: A, cmd: { type: 'build', slug: 'warehouse', i: 1, j: 2 }, tick: 1, at: now })), 'log: a player writes their own entry');
check(!(await can(() => logWrite(a, A, 'e3', { uid: A, cmd: { type: 'build' }, tick: 1, at: now }))), 'log: one command a tick per player');
check(!(await can(() => logWrite(a, A, 'e4', { uid: A, cmd: { type: 'build', junk: 'x' }, tick: 5, at: now }))), 'log: no unknown command field');
check(!(await can(() => logWrite(a, A, 'e5', { uid: A, cmd: { type: 'build', slug: 'x'.repeat(41) }, tick: 6, at: now }))), 'log: a command field is short');
check(!(await can(() => logWrite(a, A, 'e6', { uid: A, cmd: { type: 'hack' }, tick: 7, at: now }))), 'log: only known command types');
check(!(await can(() => logWrite(a, A, 'e7', { uid: A, cmd: { type: 'build' }, tick: 10000000, at: now }))), 'log: not further ahead than the room can be');
check(!(await can(() => D.update(r(b, `rooms/${game}`), { [`logAt/${A}`]: { tick: 50, id: 'e8' }, 'log/e8': { uid: A, cmd: { type: 'build' }, tick: 50, at: now } }))), "log: nobody writes another player's logAt");
check(!(await can(() => set(a, `rooms/${game}/log/e1`, { uid: A, cmd: { type: 'sell' }, tick: 1, at: now }))), 'log: an entry cannot be changed');
check(!(await can(() => D.remove(r(b, `rooms/${game}/log/e1`)))), 'log: an entry cannot be removed');
check(!(await can(() => logWrite(a, A, 'e2', { uid: A, cmd: { type: 'build' }, tick: -1, at: now }))), 'log: the tick is a whole number ≥ 0');
check(!(await can(() => set(b, `rooms/${game}/online/${A}`, true))) && !(await can(() => set(s, `rooms/${game}/online/${X}`, true))), 'online: only the player marks themselves, and only a player of the room');
check(!(await can(() => set(b, `rooms/${game}/hashes/1/${A}`, { h: 'x', m: 1 }))), "hashes: nobody votes in another player's name");
check(await can(() => set(a, `rooms/${game}/hashes/1/${A}`, { h: 'abc', m: 5 })) && !(await can(() => set(a, `rooms/${game}/hashes/1/${A}`, { h: 'def', m: 5 }))), 'hashes: a day vote is written once');
check(!(await can(() => set(b, `rooms/${game}/checkpoints/1`, { hash: 'abc', tick: 1200, state: '{}' }))), "checkpoints: only with the writer's own hash of the day");
check(!(await can(() => set(a, `rooms/${game}/hashes/x1/${A}`, { h: 'abc', m: 5 }))) && !(await can(() => set(a, `rooms/${game}/hashes/01/${A}`, { h: 'abc', m: 5 }))), 'hashes: the key is a day number');
await set(a, `rooms/${game}/hashes/0/${A}`, { h: 'abc', m: 5 });
await set(a, `rooms/${game}/hashes/2/${A}`, { h: 'abc', m: 5 });
check(!(await can(() => set(a, `rooms/${game}/checkpoints/1`, { hash: 'abc', tick: 1100, state: '{}' }))), "checkpoints: the key is the tick's day (tick = day × 1200)");
check(!(await can(() => set(a, `rooms/${game}/checkpoints/2`, { hash: 'abc', tick: 2400, state: '{}' }))), 'checkpoints: not further than the room can be at 5× speed');
check(!(await can(() => set(a, `rooms/${game}/checkpoints/0`, { hash: 'abc', tick: 0, state: 'x'.repeat(250001) }))), 'checkpoints: at most 250 000 characters');
{
  // The room's clock starts at startAt (a few seconds after START): the first day is reachable from then on.
  const startAt = (await read(a, `rooms/${game}/meta/startAt`)).val();
  await waitFor(() => a.conn.serverNow() > startAt + 200, 20000);
}
check(await can(() => set(a, `rooms/${game}/checkpoints/1`, { hash: 'abc', tick: 1200, state: '{}' })), "checkpoints: a day's checkpoint is accepted from a player with that hash");
check(!(await can(() => set(a, `rooms/${game}/voteSeq`, { k: 3, at: now }))), 'votes: the vote numbers go one by one');
check(!(await can(() => D.update(r(b, `rooms/${game}`), { voteSeq: { k: 0, at: now }, 'votes/0': { by: A, kind: 'speed', value: 2, n: 2, at: now } }))), 'votes: nobody proposes in another name');
check(!(await can(() => D.update(r(b, `rooms/${game}`), { voteSeq: { k: 0, at: now }, 'votes/0': { by: B, kind: 'speed', value: 3, n: 2, at: now } }))), 'votes: only 1×, 2× or 5×');
check(!(await can(() => set(b, `rooms/${game}/ballots/0/${A}`, { yes: true, at: now }))), "ballots: nobody votes in another player's name");
check(!(await can(() => set(b, `rooms/${game}/outs/12/by`, A))), 'outs: no partial elimination record');
check(!(await can(() => set(b, `rooms/${game}/outs/12`, { by: A, players: { [B]: true }, n: 2, at: now }))), 'outs: nobody opens it in another name');
check(!(await can(() => set(b, `rooms/${game}/outBallots/12/${A}`, { yes: true, at: now }))), "outBallots: nobody votes in another player's name");
check(!(await can(() => D.remove(r(s, `rooms/${game}`)))), 'rooms: a running game with players in it cannot be deleted');
await Promise.all([leaveGame(a.conn, game), leaveGame(b.conn, game)]);

// ── Account deletion: d has a profile, a friend (e), a request sent (to f), one received (from g), a block,
// a cloud save, a status, an invite sent to e and one received from e, and a running game it remembers.
{
  const [d, e, f, g] = await Promise.all([client('d'), client('e'), client('f'), client('g')]);
  const [pd, pe, pf, pg] = await Promise.all([d, e, f, g].map((cl, k) => saveProfile(cl.conn, { name: `Del ${'DEFG'[k]}`, color: k })));
  await waitFor(() => [d, e, f, g].every((cl) => cl.conn.profile));
  const Dd = d.conn.uid, E = e.conn.uid, F = f.conn.uid, G = g.conn.uid;
  await sendFriendRequest(d.conn, `${pe.name}#${pe.tag}`);
  await acceptFriend(e.conn, Dd);
  await sleep(REQUEST_GAP_MS);
  await sendFriendRequest(d.conn, `${pf.name}#${pf.tag}`);
  await sendFriendRequest(g.conn, `${pd.name}#${pd.tag}`);
  await blockPlayer(d.conn, X);
  await writeCloudSave(d.conn, null, 'Törlendő', solo.snapshot(), { day: 0, money: solo.money, co2: 0 });
  await set(d, `status/${Dd}/${CONN}`, { state: 'online', at: now });
  const room = await createRoom(e.conn, { seed: 31, visibility: 'private', name: 'Del room', maxPlayers: 2 });
  await joinRoom(d.conn, room);
  await sendInvite(d.conn, E, room);
  await sendInvite(e.conn, Dd, room);
  await startRoom(e.conn, room, [E, Dd]);
  await rememberGame(d.conn, room);
  await set(d, `rooms/${room}/online/${Dd}`, true);
  await waitFor(() => d.conn.game === room);

  const paths = accountDataPaths(Dd, { profile: d.conn.profile, friends: { [E]: {} }, requests: { [G]: {} }, sent: { [F]: {} }, blocks: { [X]: true }, invites: { [E]: {} } });
  check(paths[`friends/${E}/${Dd}`] === null && paths[`sentRequests/${G}/${Dd}`] === null && paths[`friendRequests/${F}/${Dd}`] === null && paths[`handles/${handleKey(pd.name, pd.tag)}`] === null, 'delete: the paths cover both sides of friendships and requests');
  await eraseAccountData(d.conn);
  const gone = async (cl, p) => (await read(cl, p)).val() === null;
  const own = ['profiles', 'private', 'requestAt', 'saves', 'saveStates', 'status', 'friends', 'friendRequests', 'sentRequests', 'blocks', 'invites'];
  const left = [];
  for (const n of own) if (!(await gone(d, `${n}/${Dd}`))) left.push(n);
  check(left.length === 0, `delete: nothing of the player is left${left.length ? ` (left: ${left.join(', ')})` : ''}`);
  check(await gone(s, `handles/${handleKey(pd.name, pd.tag)}`), 'delete: the name#tag is free again');
  check(await gone(e, `friends/${E}/${Dd}`) && await gone(e, `invites/${E}/${Dd}`), "delete: the friend's side and the invite sent to them are gone");
  check(await gone(f, `friendRequests/${F}/${Dd}`) && await gone(g, `sentRequests/${G}/${Dd}`), 'delete: the requests sent and received are gone on the other side');
  check(await gone(e, `rooms/${room}/online/${Dd}`), 'delete: the running game is left');
  await deleteUser(d.auth.currentUser);
  check(d.auth.currentUser === null, 'delete: the sign-in account is deleted');
  check(!(await can(() => set(s, `profiles/${Dd}`, { name: 'Ghost', tag: '0000', color: 0 }))), "delete: nobody takes over the deleted player's profile");
  await leaveGame(e.conn, room);
  await Promise.all([d, e, f, g].map((cl) => deleteApp(cl.app)));
}

// Tidy up: the test lobby/game of a and b is left (the sweep of the next client deletes it); cloud saves removed.
await D.remove(r(a, `saves/${A}/${saveId}`)).catch(() => {});
await D.remove(r(a, `saveStates/${A}/${saveId}`)).catch(() => {});
await leaveRoom(a.conn, lobby, true, lobbyMeta.slot).catch(() => {});
clearTimeout(timeout);
await Promise.all([a, b, s, anon].map((x) => deleteApp(x.app)));
console.log(failed ? `${failed} check(s) failed` : 'all rules checks passed');
process.exit(failed ? 1 : 0);
