// @ts-check
// Rooms in the Realtime Database (plans/multiplayer-plan-firebase-only.md, 5.; spec/new-game.md#többjátékos-fül):
//   rooms/{code}/meta          = { creator, seed, visibility: 'public' | 'private', state: 'lobby' | 'running' | 'closed',
//                                  createdAt, order?: [uid], startAt? }
//     startAt: the server time (ms) of tick 0, written as a plain number a few seconds after START (the rules check
//     it against the server's clock); never a server timestamp, whose local estimate differs in the creator's browser
//   rooms/{code}/players/{uid} = { joinedAt, name, color }   name: "Name#1234" and colour index from the player's profile
//   rooms/{code}/online/{uid}  = true while the player's browser is in the running game (removed on disconnect)
//   publicRooms/{code}         = { creator, seed, createdAt }   the list of open public rooms: only lobbies; an entry
//                                  goes when the game starts, the room turns private or the creator closes it
//   slots/{0..9}               = room code: at most MAX_ROOMS rooms at a time (2026-12-08). A room takes a free slot
//                                  when it is created (meta.slot); a slot is free when it is empty or its room is
//                                  empty (isEmptyRoom). An empty room is deleted: by the last player leaving it,
//                                  by the creator leaving the lobby, otherwise by the next browser that sweeps the
//                                  slots (opening the MULTIPLAYER tab, creating a room). The rules use the same test.
// The room code is the room's key: 6 characters without the easily confused ones (0/O, 1/I/L). Every room, public
// or private, can be joined with its code; only the public ones are listed.
// The rules (database.rules.json) let only the creator change the meta and the list entry, and only in the lobby.
// Closing a browser tab in the lobby leaves the room (onDisconnect); the creator's tab deletes it.
import { MAX_PLAYERS } from '../sim/simulation.js';
import { withTimeout } from './connection.js';
import { fullName } from './profile.js';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

/** @typedef {'public' | 'private'} Visibility */

const randomCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');

/** Upper case, without spaces; null if it cannot be a room code. @param {string} text */
export function parseCode(text) {
  const t = String(text).toUpperCase().replace(/[\s-]/g, '');
  return t.length === CODE_LENGTH && [...t].every((ch) => CODE_CHARS.includes(ch)) ? t : null;
}

/** Thrown with a code the screens translate (S.newGameScreen.errors). */
export class RoomError extends Error {
  /** @param {'noRoom' | 'started' | 'full' | 'failed' | 'busy' | 'noProfile'} code */
  constructor(code) { super(code); this.code = code; }
}

/** Most rooms at a time (slots/0..MAX_ROOMS-1); database.rules.json allows the same slots. */
export const MAX_ROOMS = 10;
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
  const slots = (await withTimeout(D.get(D.ref(db, 'slots')))).val() ?? {};
  const free = [];
  await Promise.all(Array.from({ length: MAX_ROOMS }, async (_, n) => {
    const slot = String(n), code = slots[slot];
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

/**
 * This player's entry in a room: when it joined, its name#tag and colour (net/profile.js).
 * RoomError 'noProfile' before the player chose a name. @param {import('./connection.js').Connection} net
 */
function playerEntry(net) {
  const p = net.profile;
  if (!p) throw new RoomError('noProfile');
  const entry = { joinedAt: net.D.serverTimestamp(), name: fullName(p), color: p.color };
  return net.photo ? { ...entry, photo: net.photo } : entry;
}

/** The list entry of a public room. */
const listEntry = (net, seed) => ({ creator: net.uid, seed, createdAt: net.D.serverTimestamp() });

/**
 * Creates a room with a free code in a free slot and joins it. RoomError 'busy': MAX_ROOMS rooms are in use.
 * @param {import('./connection.js').Connection} net @param {number} seed @param {Visibility} visibility
 * @returns {Promise<string>} the room code
 */
export async function createRoom(net, seed, visibility) {
  const { D, db, uid } = net;
  const entry = playerEntry(net);
  for (let attempt = 0; attempt < 5; attempt++) {
    const free = await sweepRooms(net);
    if (!free.length) throw new RoomError('busy');
    const slot = free[Math.floor(Math.random() * free.length)];
    const code = randomCode();
    const meta = { creator: uid, seed, visibility, state: 'lobby', createdAt: D.serverTimestamp(), slot };
    // The rules allow creating a meta only where none exists and only with a free slot: a taken code or a slot
    // another browser took meanwhile is refused, then another is tried.
    try { await withTimeout(D.update(D.ref(db), { [`slots/${slot}`]: code, [`rooms/${code}/meta`]: meta })); } catch (e) {
      if (String(e?.message).includes('timeout')) throw e;
      continue;
    }
    await withTimeout(D.set(D.ref(db, `rooms/${code}/players/${uid}`), entry));
    if (visibility === 'public') await withTimeout(D.set(D.ref(db, `publicRooms/${code}`), listEntry(net, seed)));
    return code;
  }
  throw new RoomError('failed');
}

/**
 * Joins a room that is still a lobby, public or private. A running game is entered again only by one of its players,
 * and only the game the player's profile remembers (rememberGame): after KILÉPÉS (quitting) there is no way back.
 * @param {import('./connection.js').Connection} net @param {string} code
 * @returns {Promise<any>} null: in the lobby; the room's meta: a running game to return to (returnToGame)
 */
export async function joinRoom(net, code) {
  const { D, db, uid } = net;
  const [metaSnap, playersSnap] = await withTimeout(Promise.all([D.get(D.ref(db, `rooms/${code}/meta`)), D.get(D.ref(db, `rooms/${code}/players`))]));
  const meta = metaSnap.val(), players = playersSnap.val() ?? {};
  if (!meta || meta.state === 'closed') throw new RoomError('noRoom');
  if (players[uid] && meta.state === 'lobby') return null;
  if (meta.state === 'running' && rememberedGame(net) === code && Array.isArray(meta.order) && meta.order.includes(uid)) return meta;
  if (meta.state !== 'lobby') throw new RoomError('started');
  if (Object.keys(players).length >= MAX_PLAYERS) throw new RoomError('full');
  await withTimeout(D.set(D.ref(db, `rooms/${code}/players/${uid}`), playerEntry(net)));
  return null;
}

// ---------- returning to a running game ----------
// The player's profile remembers the room of its running game (profiles/{uid}/game), so the game can be returned to
// from any browser signed in with the same Google account: after reloading the page, losing the connection or on
// another computer. KILÉPÉS A FŐMENÜBE forgets it, so quitting stays final. The room must still exist: an empty game
// (isEmptyRoom) is deleted by the next browser that sweeps the slots, except the one its player remembers.

/** The room code of the running game the player can return to, if any. @param {import('./connection.js').Connection} net */
export const rememberedGame = (net) => net.profile?.game ?? null;

/** The player entered a running game. @param {import('./connection.js').Connection} net @param {string} code */
export function rememberGame(net, code) {
  if (net.profile?.game === code) return Promise.resolve();
  return net.D.set(net.D.ref(net.db, `profiles/${net.uid}/game`), code).catch(() => {});
}

/** The player left the game for good (or the game is gone). @param {import('./connection.js').Connection} net */
export function forgetGame(net) {
  return net.D.remove(net.D.ref(net.db, `profiles/${net.uid}/game`)).catch(() => {});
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
  : { [`rooms/${code}/players/${net.uid}`]: null });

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
 * @returns {() => void} cancels it (the game started)
 */
export function leaveOnDisconnect(net, code, creator, slot) {
  const { D, db } = net;
  const od = D.onDisconnect(D.ref(db));
  od.update(leaveChanges(net, code, creator, slot)).catch(() => {});
  return () => { od.cancel().catch(() => {}); };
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

/** Leaves a running game for good: removes the online mark, and the room if nobody is in it any more. */
export async function leaveGame(net, code) {
  const { D, db, uid } = net;
  const ref = D.ref(db, `rooms/${code}/online/${uid}`);
  await D.onDisconnect(ref).cancel().catch(() => {});
  await withTimeout(D.remove(ref)).catch(() => {});
  await deleteIfEmpty(net, code);
}

/** The creator makes a lobby public (listed) or private (code only). @param {Visibility} visibility */
export function setVisibility(net, code, visibility, seed) {
  const { D, db } = net;
  return withTimeout(D.update(D.ref(db), {
    [`rooms/${code}/meta/visibility`]: visibility,
    [`publicRooms/${code}`]: visibility === 'public' ? listEntry(net, seed) : null,
  }));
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

/** The creator starts the game: the order is fixed, the room leaves the list, the clock starts a moment later. */
export function startRoom(net, code, order) {
  const { D, db } = net;
  const startAt = Math.round(net.serverNow() + START_DELAY_MS);
  return withTimeout(D.update(D.ref(db), {
    [`rooms/${code}/meta/state`]: 'running',
    [`rooms/${code}/meta/order`]: order,
    [`rooms/${code}/meta/startAt`]: startAt,
    [`publicRooms/${code}`]: null,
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

/** @typedef {{ code: string, seed: number, createdAt: number, players: number }} PublicRoom */

/** Most rooms the list shows (the newest). */
export const LIST_LIMIT = 50;

/**
 * Follows the open public rooms, newest first, with their player counts; full rooms are left out.
 * @param {import('./connection.js').Connection} net @param {(rooms: PublicRoom[]) => void} onChange
 * @returns {() => void} stops following
 */
export function watchPublicRooms(net, onChange) {
  const { D, db } = net;
  /** @type {Map<string, { seed: number, createdAt: number }>} */
  let entries = new Map();
  /** @type {Map<string, { players: number, off: () => void }>} player counts, one listener per listed room */
  const counts = new Map();
  const fire = () => {
    const rooms = [...entries].map(([code, e]) => ({ code, seed: e.seed, createdAt: e.createdAt, players: counts.get(code)?.players ?? 0 }))
      .filter((r) => r.players > 0 && r.players < MAX_PLAYERS)
      .sort((a, b) => b.createdAt - a.createdAt || (a.code < b.code ? -1 : 1));
    onChange(rooms);
  };
  const q = D.query(D.ref(db, 'publicRooms'), D.orderByChild('createdAt'), D.limitToLast(LIST_LIMIT));
  const offList = D.onValue(q, (s) => {
    entries = new Map();
    s.forEach((c) => {
      const v = c.val();
      if (c.key && v && typeof v.seed === 'number') entries.set(c.key, { seed: v.seed, createdAt: Number(v.createdAt) || 0 });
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
