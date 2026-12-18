// @ts-check
// Rooms in the Realtime Database (plans/multiplayer-plan-firebase-only.md, 5.; spec/new-game.md#többjátékos-fül):
//   rooms/{code}/meta          = { creator, seed, visibility: 'public' | 'private', state: 'lobby' | 'running' | 'closed',
//                                  createdAt, name, maxPlayers, worldSize, mapVersion, order?: [uid], startAt? }
//     worldSize: the map's size (config/worldSizes.js), the creator changes it in the lobby as the seed; mapVersion: the
//     map generation (sim/terrain/map.js MAP_VERSION), fixed: a game of another generation refuses the room
//     (plans/done/terrain-integration-plan.md 5.)
//     name: the room's name (1–24 characters, no vulgar words); maxPlayers: 2–8, set when the room is created
//     startAt: the server time (ms) of tick 0, written as a plain number a few seconds after START (the rules check
//     it against the server's clock); never a server timestamp, whose local estimate differs in the creator's browser
//   rooms/{code}/players/{uid} = { joinedAt, name, color, seat, mapVersion, photo?, ready? }   name: "Name#1234" and colour
//     index from the player's profile; ready: "seed:worldSize" of the room (readyKey), written when the player's map is
//     ready and the player says READY, so a new seed or size takes everyone's READY back; seat: see seats
//   rooms/{code}/seats/{n}     = uid: n < maxPlayers. A player joins by taking a free seat in the same write, so the
//     rules hold the room's size (2026-12-12); a seat whose holder is no longer in the room is free again
//   rooms/{code}/kicked/{uid}  = true: the creator sent the player away; the player cannot join again
//   rooms/{code}/online/{uid}  = true while the player's browser is in the running game (removed on disconnect)
//   rooms/{code}/next          = the code of the lobby the players of a finished game play on in (PLAY AGAIN TOGETHER,
//                                  2026-12-17): written once, by a player of the room who created that lobby
//   publicRooms/{code}         = { creator, seed, worldSize, mapVersion, createdAt, name, creatorName, maxPlayers, running? }   the list of public rooms:
//                                  lobbies (also full ones: watched) and, since 2026-12-17, running games (running: true, to
//                                  watch); an entry goes when the room turns private, the creator closes it or the room is deleted
//   slots/{0..MAX_ROOMS-1}     = room code: at most MAX_ROOMS rooms at a time (2026-12-08). Read one by one: the
//                                  rules hide the slot of a live private room, so its code stays secret (2026-12-12).
//                                  A room takes a free slot when it is created (meta.slot); a slot is free when
//                                  it is empty or its room is empty (isEmptyRoom). An empty room is deleted: by the last player leaving it,
//                                  by the creator leaving the lobby, otherwise by the next browser that sweeps the
//                                  slots (opening the MULTIPLAYER tab, creating a room). The rules use the same test.
// The room code is the room's key: 6 characters without the easily confused ones (0/O, 1/I/L). Every room, public
// or private, can be joined with its code; only the public ones are listed.
// The rules (database.rules.json) let only the creator change the meta and the list entry, and only in the lobby.
// Closing a browser tab in the lobby leaves the room (onDisconnect); the creator's tab deletes it.
import { MAX_PLAYERS, MAP_VERSION } from '../sim/simulation.js';
import { DEFAULT_WORLD_SIZE, WORLD_SIZES } from '../config/worldSizes.js';
import { withTimeout } from './connection.js';
import { fullName } from './profile.js';
import { isProfane } from './profanity.js';

import { randomCode, parseCode, CODE_LENGTH, roomLink } from './roomLink.js';
import { randomSeed } from '../state/seed.js';

export { parseCode, CODE_LENGTH, roomLink };

/** @typedef {'public' | 'private'} Visibility */

/** Thrown with a code the screens translate (S.newGameScreen.errors). */
export class RoomError extends Error {
  /** @param {'noRoom' | 'started' | 'full' | 'failed' | 'busy' | 'noProfile' | 'kicked' | 'oldMap' | 'newMap'} code */
  constructor(code) { super(code); this.code = code; }
}

/**
 * Most rooms at a time (slots/0..MAX_ROOMS-1); database.rules.json allows the same slots. Firebase (Spark: 100
 * connections at a time) 10; the Cloudflare server (the CrazyGames package, the project owner's decision of
 * 2026-12-17) 20: the rules allow slots 10..19 only to a Cloudflare token (auth.token.server).
 */
export const MAX_ROOMS = /** @type {any} */ (import.meta).env?.VITE_NET_BACKEND === 'cloudflare' ? 20 : 10;
/** A running game nobody is in is empty this long after its start (the players' browsers open it meanwhile). */
export const EMPTY_GRACE_MS = 30000;
/** A lobby not started for this long is abandoned (its creator's tab died before it could leave). */
export const LOBBY_MAX_AGE_MS = 3600000;

/**
 * A room nobody uses any more (its slot is free, anyone may delete it): no meta, closed, a lobby without players
 * or older than LOBBY_MAX_AGE_MS, or a running game no browser has been in for EMPTY_GRACE_MS after its start. Same test as database.rules.json.
 * @param {any} meta @param {object | null} players @param {object | null} online @param {number} now server time
 */
export function isEmptyRoom(meta, players, online, now) {
  if (!meta || meta.state === 'closed') return true;
  if (meta.state === 'lobby') return !players || Number(meta.createdAt) < now - LOBBY_MAX_AGE_MS;
  if (meta.state === 'running') return !online && Number(meta.startAt) < now - EMPTY_GRACE_MS;
  return false;
}

/** Deletes a room with its list entry and slot (the rules allow it for an empty room, or the creator's lobby). */
function deleteRoom(net, code, slot) {
  const { D, db } = net;
  const changes = { [`rooms/${code}`]: null, [`publicRooms/${code}`]: null };
  if (typeof slot === 'string') changes[`slots/${slot}`] = null;
  return D.update(D.ref(db), changes);
}

/** Reads a room's meta, players and online browsers. */
async function readRoom(net, code) {
  const { D, db } = net;
  const [m, p, o] = await withTimeout(Promise.all(['meta', 'players', 'online'].map((k) => D.get(D.ref(db, `rooms/${code}/${k}`)))));
  return { meta: m.val(), players: p.val(), online: o.val() };
}

/**
 * Deletes the empty rooms of the slots and returns the free slots. The running game the player can return to is
 * kept (rememberedGame): its player is about to enter it again.
 * @param {import('./connection.js').Connection} net @param {string | null} [keep] a room code not to delete
 * @returns {Promise<string[]>}
 */
export async function sweepRooms(net, keep = rememberedGame(net)) {
  const { D, db } = net;
  const free = [];
  await Promise.all(Array.from({ length: MAX_ROOMS }, async (_, n) => {
    const slot = String(n);
    // A slot is read one by one: the rules hide the code of a live private room (its slot is simply in use).
    /** @type {any} */
    let code;
    try { code = (await withTimeout(D.get(D.ref(db, `slots/${slot}`)))).val(); } catch (e) {
      if (String(e?.message).includes('timeout')) throw e;
      return;
    }
    if (typeof code !== 'string') { free.push(slot); return; }
    if (code === keep) return;
    const r = await readRoom(net, code);
    if (!isEmptyRoom(r.meta, r.players, r.online, net.serverNow())) return;
    await deleteRoom(net, code, slot).catch(() => {});
    free.push(slot);
  }));
  return free;
}

/** Deletes the room if nobody uses it any more (after leaving it). */
export async function deleteIfEmpty(net, code) {
  const r = await readRoom(net, code).catch(() => null);
  if (r && isEmptyRoom(r.meta, r.players, r.online, net.serverNow())) await deleteRoom(net, code, r.meta?.slot).catch(() => {});
}

/** The seat this browser holds in a lobby, by room code: freed when it leaves. @type {Map<string, number>} */
const mySeats = new Map();

/**
 * Joins a lobby in a free seat: the player's entry and the seat in one write (the rules refuse a taken seat, so another
 * is tried). RoomError 'full' without a free seat. @param {any} entry playerEntry @param {any} meta
 */
async function takeSeat(net, code, entry, meta) {
  const { D, db, uid } = net;
  const [p, s] = await withTimeout(Promise.all([D.get(D.ref(db, `rooms/${code}/players`)), D.get(D.ref(db, `rooms/${code}/seats`))]));
  const players = p.val() ?? {}, seats = s.val() ?? {};
  for (let n = 0; n < roomSize(meta); n++) {
    const holder = seats[n];
    if (typeof holder === 'string' && holder !== uid && players[holder]) continue;
    try {
      await withTimeout(D.update(D.ref(db, `rooms/${code}`), { [`players/${uid}`]: { ...entry, seat: n }, [`seats/${n}`]: uid }));
      mySeats.set(code, n);
      return;
    } catch (e) {
      if (String(e?.message).includes('timeout')) throw e;
      // Somebody took the seat meanwhile: the next one.
    }
  }
  throw new RoomError('full');
}

/**
 * This player's entry in a room: when it joined, its name#tag and colour (net/profile.js).
 * RoomError 'noProfile' before the player chose a name. @param {import('./connection.js').Connection} net
 */
function playerEntry(net) {
  const p = net.profile;
  if (!p) throw new RoomError('noProfile');
  const entry = { joinedAt: net.D.serverTimestamp(), name: fullName(p), color: p.color, mapVersion: MAP_VERSION };
  return net.photo ? { ...entry, photo: net.photo } : entry;
}

/** A room has 2–8 places (spec/new-game.md#belépve); a quick game makes a room of QUICK_PLAYERS. */
export const MIN_PLAYERS = 2;
export const QUICK_PLAYERS = 4;
export const ROOM_NAME_MAX = 24;

/** The room's place count: what its meta says, MAX_PLAYERS for rooms made before it was set. @param {any} meta */
export const roomSize = (meta) => (Number.isInteger(meta?.maxPlayers) ? meta.maxPlayers : MAX_PLAYERS);

/** Why a room name cannot be used: 'empty', 'long', 'profane', or null. @param {string} name */
export function roomNameProblem(name) {
  const n = String(name ?? '').trim();
  if (!n) return 'empty';
  if (n.length > ROOM_NAME_MAX) return 'long';
  return isProfane(n) ? 'profane' : null;
}

/** The list entry of a public room. @param {any} meta */
const listEntry = (net, meta) => ({
  creator: net.uid, seed: meta.seed,
  ...(meta.worldSize ? { worldSize: meta.worldSize } : {}), ...(Number.isInteger(meta.mapVersion) ? { mapVersion: meta.mapVersion } : {}),
  createdAt: net.D.serverTimestamp(), name: meta.name, maxPlayers: roomSize(meta),
  creatorName: net.profile ? fullName(net.profile) : '',
});

/**
 * @typedef {{ seed: number, visibility: Visibility, name: string, maxPlayers?: number,
 *   worldSize?: import('../config/worldSizes.js').WorldSize }} RoomSettings
 */

/**
 * Creates a room with a free code in a free slot and joins it. RoomError 'busy': MAX_ROOMS rooms are in use.
 * @param {import('./connection.js').Connection} net @param {RoomSettings} settings
 * @returns {Promise<string>} the room code
 */
export async function createRoom(net, settings) {
  const { D, db, uid } = net;
  const entry = playerEntry(net);
  const { seed, visibility } = settings;
  const worldSize = settings.worldSize && WORLD_SIZES[settings.worldSize] ? settings.worldSize : DEFAULT_WORLD_SIZE;
  const name = String(settings.name).trim().slice(0, ROOM_NAME_MAX);
  const maxPlayers = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.round(settings.maxPlayers ?? MAX_PLAYERS)));
  for (let attempt = 0; attempt < 5; attempt++) {
    const free = await sweepRooms(net);
    if (!free.length) throw new RoomError('busy');
    const slot = free[Math.floor(Math.random() * free.length)];
    const code = randomCode();
    const meta = { creator: uid, seed, visibility, state: 'lobby', createdAt: D.serverTimestamp(), slot, name, maxPlayers, worldSize, mapVersion: MAP_VERSION };
    // The rules allow creating a meta only where none exists and only with a free slot: a taken code or a slot
    // another browser took meanwhile is refused, then another is tried.
    try { await withTimeout(D.update(D.ref(db), { [`slots/${slot}`]: code, [`rooms/${code}/meta`]: meta })); } catch (e) {
      if (String(e?.message).includes('timeout')) throw e;
      continue;
    }
    await takeSeat(net, code, entry, meta);
    if (visibility === 'public') await withTimeout(D.set(D.ref(db, `publicRooms/${code}`), listEntry(net, meta)));
    return code;
  }
  throw new RoomError('failed');
}

/**
 * Joins a room that is still a lobby, public or private. A running game is entered again by one of its players, as
 * long as the room exists; anybody else watches it as a spectator (2026-12-17, spec/multiplayer.md#nézőmód): reads
 * the room, writes nothing, takes no seat. A full lobby is watched the same way (2026-12-17): the spectator sees
 * the lobby and enters the game as a spectator when it starts.
 * @param {import('./connection.js').Connection} net @param {string} code
 * @returns {Promise<{ meta: any, spectator: boolean, lobby?: boolean } | null>} null: in the lobby as a player;
 *   lobby: watching a full lobby; else a running game to enter
 */
export async function joinRoom(net, code) {
  const { D, db, uid } = net;
  const [metaSnap, playersSnap, kickedSnap] = await withTimeout(Promise.all([
    D.get(D.ref(db, `rooms/${code}/meta`)), D.get(D.ref(db, `rooms/${code}/players`)), D.get(D.ref(db, `rooms/${code}/kicked/${uid}`)),
  ]));
  const meta = metaSnap.val(), players = playersSnap.val() ?? {};
  if (!meta || meta.state === 'closed') throw new RoomError('noRoom');
  // a room of another map generation: its players' maps differ from this game's
  if (meta.mapVersion !== MAP_VERSION) throw new RoomError(Number(meta.mapVersion) > MAP_VERSION ? 'newMap' : 'oldMap');
  if (kickedSnap.val()) throw new RoomError('kicked');
  if (players[uid] && meta.state === 'lobby') {
    if (Number.isInteger(players[uid].seat)) mySeats.set(code, players[uid].seat);
    return null;
  }
  if (meta.state === 'running' && Array.isArray(meta.order)) return { meta, spectator: !meta.order.includes(uid) };
  if (meta.state !== 'lobby') throw new RoomError('started');
  if (Object.keys(players).length >= roomSize(meta)) return { meta, spectator: true, lobby: true };
  try {
    await takeSeat(net, code, playerEntry(net), meta);
  } catch (e) {
    // The last seat went meanwhile: watch the lobby instead.
    if (e instanceof RoomError && e.code === 'full') return { meta, spectator: true, lobby: true };
    throw e;
  }
  return null;
}

// ---------- PLAY AGAIN TOGETHER (2026-12-17, spec/multiplayer.md#a-játék-vége-új-játék-együtt) ----------

/**
 * After the end of a game: the first player who asks creates a new lobby (the old room's name, size and visibility,
 * a new random seed) and writes its code to rooms/{old}/next; everybody after joins that lobby. Two players asking at
 * once: the rules keep the first code, the other deletes its own lobby and joins that one.
 * @param {import('./connection.js').Connection} net @param {string} code the finished game's room
 * @returns {Promise<string>} the lobby's code
 */
export async function playAgain(net, code) {
  const { D, db } = net;
  const nextRef = D.ref(db, `rooms/${code}/next`);
  const joinNext = async (next) => {
    if (await joinRoom(net, next)) throw new RoomError('started');
    return next;
  };
  const existing = (await withTimeout(D.get(nextRef))).val();
  if (typeof existing === 'string') return joinNext(existing);
  const meta = (await withTimeout(D.get(D.ref(db, `rooms/${code}/meta`)))).val();
  if (!meta) throw new RoomError('noRoom');
  const fresh = await createRoom(net, {
    seed: randomSeed(), visibility: meta.visibility === 'public' ? 'public' : 'private',
    name: String(meta.name ?? '').trim() || 'Turnin\' Green', maxPlayers: roomSize(meta), worldSize: meta.worldSize,
  });
  try {
    await withTimeout(D.set(nextRef, fresh));
    return fresh;
  } catch (e) {
    if (String(e?.message).includes('timeout')) throw e;
    // Another player was first: this lobby goes, the players meet in that one.
    const slot = (await D.get(D.ref(db, `rooms/${fresh}/meta/slot`)).catch(() => null))?.val();
    await leaveRoom(net, fresh, true, slot);
    const winner = (await withTimeout(D.get(nextRef))).val();
    if (typeof winner !== 'string') throw new RoomError('failed');
    return joinNext(winner);
  }
}

/**
 * Follows the lobby the players of a finished game play on in (rooms/{code}/next).
 * @param {(next: string | null) => void} onChange @returns {() => void} stops following
 */
export function watchNext(net, code, onChange) {
  const { D, db } = net;
  return D.onValue(D.ref(db, `rooms/${code}/next`), (s) => { const v = s.val(); onChange(typeof v === 'string' ? v : null); });
}

// ---------- returning to a running game ----------
// The player's private node remembers the room of its running game (private/{uid}/game, readable by the player only:
// a public profile would tell anybody which game a player is in), so the game can be returned to
// from any browser signed in with the same Google account: after reloading the page, losing the connection or on
// another computer, also after KILÉPÉS A FŐMENÜBE (2026-12-11); only the end of the game forgets it. The room must still exist: an empty game
// (isEmptyRoom) is deleted by the next browser that sweeps the slots, except the one its player remembers.

/** The room code of the running game the player can return to, if any. @param {import('./connection.js').Connection} net */
export const rememberedGame = (net) => net.game ?? null;

/** The player entered a running game. @param {import('./connection.js').Connection} net @param {string} code */
export function rememberGame(net, code) {
  if (net.game === code) return Promise.resolve();
  return net.D.set(net.D.ref(net.db, `private/${net.uid}/game`), code).catch(() => {});
}

/** The game ended (or is gone): it is not offered any more. @param {import('./connection.js').Connection} net */
export function forgetGame(net) {
  return net.D.remove(net.D.ref(net.db, `private/${net.uid}/game`)).catch(() => {});
}

/**
 * The running game the player can return to: its code and meta, or null (and then it is forgotten).
 * @param {import('./connection.js').Connection} net
 * @returns {Promise<{ code: string, meta: any } | null>}
 */
export async function findMyGame(net) {
  const code = rememberedGame(net);
  if (!code) return null;
  const r = await readRoom(net, code);
  // An empty room not deleted yet can still be entered: being in it again keeps it.
  const ok = r.meta?.state === 'running' && Array.isArray(r.meta.order) && r.meta.order.includes(net.uid);
  if (!ok) { forgetGame(net); return null; }
  return { code, meta: r.meta };
}

/** What leaving a lobby writes: the creator deletes the room (with its list entry and slot), the others leave it. */
const leaveChanges = (net, code, creator, slot) => (creator
  ? { [`rooms/${code}`]: null, [`publicRooms/${code}`]: null, ...(typeof slot === 'string' ? { [`slots/${slot}`]: null } : {}) }
  : { [`rooms/${code}/players/${net.uid}`]: null, ...(mySeats.has(code) ? { [`rooms/${code}/seats/${mySeats.get(code)}`]: null } : {}) });

/**
 * Leaves a lobby. The creator deletes the room: it leaves the list and the others are sent back.
 * (A started game is left with leaveGame: the company keeps running.)
 * @param {import('./connection.js').Connection} net @param {string} code @param {boolean} creator @param {string} [slot]
 */
export function leaveRoom(net, code, creator, slot) {
  const { D, db } = net;
  return D.update(D.ref(db), leaveChanges(net, code, creator, slot)).catch(() => {});
}

/**
 * While in a lobby: if this browser tab closes or loses the connection, the server does what leaveRoom would.
 * The operations are queued on the paths they change, never on a common parent such as the root: an onDisconnect
 * cancel() drops everything queued at or below its location, and on the root that took the page's presence
 * (status/{uid}/{page}) with it, which then stayed in the database after the tab closed.
 * The creator's three removals are separate operations; the rules allow each on its own, in any order.
 * @returns {() => void} cancels it (the game started)
 */
export function leaveOnDisconnect(net, code, creator, slot) {
  const { D, db } = net;
  const ods = [];
  if (creator) {
    for (const path of [`rooms/${code}`, `publicRooms/${code}`, ...(typeof slot === 'string' ? [`slots/${slot}`] : [])]) {
      const od = D.onDisconnect(D.ref(db, path));
      od.remove().catch(() => {});
      ods.push(od);
    }
  } else {
    // Under the room: the player and its seat go together.
    const od = D.onDisconnect(D.ref(db, `rooms/${code}`));
    const prefix = `rooms/${code}/`;
    const changes = Object.fromEntries(Object.entries(leaveChanges(net, code, creator, slot)).map(([k, v]) => [k.slice(prefix.length), v]));
    od.update(changes).catch(() => {});
    ods.push(od);
  }
  return () => { for (const od of ods) od.cancel().catch(() => {}); };
}

/**
 * In a running game: marks this browser as in the room (rooms/{code}/online/{uid}) while it is connected; the
 * server removes the mark when the tab closes or the connection drops.
 * @returns {() => void} stops following the connection (the mark stays until leaveGame or a disconnect)
 */
export function markOnline(net, code) {
  const { D, db, uid } = net;
  const ref = D.ref(db, `rooms/${code}/online/${uid}`);
  return D.onValue(D.ref(db, '.info/connected'), (s) => {
    if (s.val() !== true) return;
    D.onDisconnect(ref).remove().then(() => D.set(ref, true)).catch(() => {});
  });
}

/** Leaves a running game (KILÉPÉS): removes the online mark, and the room if nobody is in it any more. */
export async function leaveGame(net, code) {
  const { D, db, uid } = net;
  const ref = D.ref(db, `rooms/${code}/online/${uid}`);
  await D.onDisconnect(ref).cancel().catch(() => {});
  await withTimeout(D.remove(ref)).catch(() => {});
  await deleteIfEmpty(net, code);
}

/** The creator makes a lobby public (listed) or private (code only). @param {Visibility} visibility @param {any} meta */
export function setVisibility(net, code, visibility, meta) {
  const { D, db } = net;
  return withTimeout(D.update(D.ref(db), {
    [`rooms/${code}/meta/visibility`]: visibility,
    [`publicRooms/${code}`]: visibility === 'public' ? listEntry(net, meta) : null,
  }));
}

/** What a player's READY names: the room's seed and world size (the map the player prepared). @param {any} meta */
export const readyKey = (meta) => `${meta?.seed}:${meta?.worldSize}`;

/** This player is READY for the room's map (or not). @param {any} meta @param {boolean} ready */
export function setReady(net, code, meta, ready) {
  const { D, db, uid } = net;
  return withTimeout(D.set(D.ref(db, `rooms/${code}/players/${uid}/ready`), ready ? readyKey(meta) : null));
}

/** A player is READY for the room's current seed and world size. @param {any} meta @param {any} player */
export const isReady = (meta, player) => player?.ready === readyKey(meta);

/**
 * The creator changes the map's size in the lobby (everyone's READY goes with it, readyKey).
 * @param {import('../config/worldSizes.js').WorldSize} worldSize @param {any} meta
 */
export function setWorldSize(net, code, worldSize, meta) {
  const { D, db } = net;
  if (!WORLD_SIZES[worldSize]) return Promise.reject(new Error('invalid world size'));
  return withTimeout(D.update(D.ref(db), {
    [`rooms/${code}/meta/worldSize`]: worldSize,
    ...(meta?.visibility === 'public' ? { [`publicRooms/${code}/worldSize`]: worldSize } : {}),
  }));
}

/** The creator sends a player away from the lobby; the player cannot join again. @param {string} who */
export async function kickPlayer(net, code, who) {
  const { D, db } = net;
  const seat = (await withTimeout(D.get(D.ref(db, `rooms/${code}/players/${who}/seat`)))).val();
  return withTimeout(D.update(D.ref(db), {
    [`rooms/${code}/players/${who}`]: null, [`rooms/${code}/kicked/${who}`]: true,
    ...(Number.isInteger(seat) ? { [`rooms/${code}/seats/${seat}`]: null } : {}),
  }));
}

/**
 * The creator can start: at least MIN_PLAYERS players, and every other player READY for the current seed.
 * @param {any} meta @param {Record<string, any> | null} players
 */
export function canStart(meta, players) {
  const ids = Object.keys(players ?? {});
  return ids.length >= MIN_PLAYERS && ids.every((id) => id === meta?.creator || isReady(meta, players?.[id]));
}

/**
 * QUICK GAME: joins the public lobby that has waited longest and has a free place; if there is none, creates a
 * public room of QUICK_PLAYERS with a random seed. @param {import('./connection.js').Connection} net
 * @param {{ name: string, seed: number, worldSize?: import('../config/worldSizes.js').WorldSize }} fresh the settings of a new room
 * @returns {Promise<string>} the room code (its lobby)
 */
export async function quickGame(net, fresh) {
  const { D, db } = net;
  const list = (await withTimeout(D.get(D.query(D.ref(db, 'publicRooms'), D.orderByChild('createdAt'), D.limitToLast(LIST_LIMIT))))).val() ?? {};
  const oldest = Object.entries(list).filter(([, v]) => v?.running !== true && v?.mapVersion === MAP_VERSION).sort(([, a], [, b]) => Number(a?.createdAt) - Number(b?.createdAt)).map(([code]) => code);
  for (const code of oldest) {
    try {
      if (!(await joinRoom(net, code))) return code;
    } catch { /* full, started or gone meanwhile: the next one */ }
  }
  return createRoom(net, { ...fresh, visibility: 'public', maxPlayers: QUICK_PLAYERS });
}

/**
 * Players of a room in joining order, the creator first. This order is the game's player order (newGameState).
 * @param {any} meta @param {Record<string, { joinedAt?: number }> | null} players
 */
export function playerOrder(meta, players) {
  const ids = Object.keys(players ?? {});
  const at = (id) => Number(players?.[id]?.joinedAt) || 0;
  return ids.sort((a, b) => (a === meta?.creator ? -1 : b === meta?.creator ? 1 : at(a) - at(b) || (a < b ? -1 : 1))).slice(0, MAX_PLAYERS);
}

/** Time between START and tick 0: every browser in the room opens the game in it. */
export const START_DELAY_MS = 3000;

/**
 * The creator starts the game: the order is fixed, the clock starts a moment later. A public room stays in the list as
 * a running game (spectators, spec/multiplayer.md#nézőmód). @param {boolean} [isPublic]
 */
export function startRoom(net, code, order, isPublic = false) {
  const { D, db } = net;
  const startAt = Math.round(net.serverNow() + START_DELAY_MS);
  return withTimeout(D.update(D.ref(db), {
    [`rooms/${code}/meta/state`]: 'running',
    [`rooms/${code}/meta/order`]: order,
    [`rooms/${code}/meta/startAt`]: startAt,
    ...(isPublic ? { [`publicRooms/${code}/running`]: true } : { [`publicRooms/${code}`]: null }),
  }));
}

/**
 * Follows a room's meta and players. @returns {() => void} stops following
 * @param {import('./connection.js').Connection} net @param {string} code
 * @param {(meta: any, players: Record<string, any> | null) => void} onChange
 */
export function watchRoom(net, code, onChange) {
  const { D, db } = net;
  let meta = null, players = null, gotMeta = false, gotPlayers = false;
  const fire = () => { if (gotMeta && gotPlayers) onChange(meta, players); };
  const offMeta = D.onValue(D.ref(db, `rooms/${code}/meta`), (s) => { meta = s.val(); gotMeta = true; fire(); });
  const offPlayers = D.onValue(D.ref(db, `rooms/${code}/players`), (s) => { players = s.val(); gotPlayers = true; fire(); });
  return () => { offMeta(); offPlayers(); };
}

/** @typedef {{ code: string, seed: number, worldSize: string, createdAt: number, players: number, name: string, creatorName: string, maxPlayers: number, running: boolean }} PublicRoom */

/** Most rooms the list shows (the newest). */
export const LIST_LIMIT = 50;

/**
 * Follows the public rooms, newest first, with their player counts: lobbies with a free seat (join), full lobbies and
 * running games (watch).
 * @param {import('./connection.js').Connection} net @param {(rooms: PublicRoom[]) => void} onChange
 * @returns {() => void} stops following
 */
export function watchPublicRooms(net, onChange) {
  const { D, db } = net;
  /** @type {Map<string, { seed: number, worldSize: string, createdAt: number, name: string, creatorName: string, maxPlayers: number, running: boolean }>} */
  let entries = new Map();
  /** @type {Map<string, { players: number, off: () => void }>} player counts, one listener per listed room */
  const counts = new Map();
  const fire = () => {
    const rooms = [...entries].map(([code, e]) => ({ code, ...e, players: counts.get(code)?.players ?? 0 }))
      .filter((r) => r.players > 0)
      .sort((a, b) => b.createdAt - a.createdAt || (a.code < b.code ? -1 : 1));
    onChange(rooms);
  };
  const q = D.query(D.ref(db, 'publicRooms'), D.orderByChild('createdAt'), D.limitToLast(LIST_LIMIT));
  const offList = D.onValue(q, (s) => {
    entries = new Map();
    s.forEach((c) => {
      const v = c.val();
      // only the rooms of this game's map generation (an older game's rooms cannot be joined)
      if (c.key && v && typeof v.seed === 'number' && v.mapVersion === MAP_VERSION) {
        entries.set(c.key, {
          seed: v.seed, worldSize: WORLD_SIZES[v.worldSize] ? v.worldSize : DEFAULT_WORLD_SIZE, createdAt: Number(v.createdAt) || 0, name: typeof v.name === 'string' ? v.name : '',
          creatorName: typeof v.creatorName === 'string' ? v.creatorName : '', maxPlayers: roomSize(v), running: v.running === true,
        });
      }
    });
    for (const [code, c] of counts) if (!entries.has(code)) { c.off(); counts.delete(code); }
    for (const code of entries.keys()) {
      if (counts.has(code)) continue;
      const entry = { players: 0, off: () => {} };
      counts.set(code, entry);
      entry.off = D.onValue(D.ref(db, `rooms/${code}/players`), (p) => { entry.players = p.size; fire(); });
    }
    fire();
  });
  return () => { offList(); for (const c of counts.values()) c.off(); counts.clear(); };
}
