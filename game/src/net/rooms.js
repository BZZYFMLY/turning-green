// @ts-check
// Rooms in the Realtime Database (plans/multiplayer-plan-firebase-only.md, 5.; spec/new-game.md#többjátékos-fül):
//   rooms/{code}/meta          = { creator, seed, visibility: 'public' | 'private', state: 'lobby' | 'running' | 'closed',
//                                  createdAt, order?: [uid], startAt? }
//     startAt: the server time (ms) of tick 0, written as a plain number a few seconds after START (the rules check
//     it against the server's clock); never a server timestamp, whose local estimate differs in the creator's browser
//   rooms/{code}/players/{uid} = { joinedAt }
//   publicRooms/{code}         = { creator, seed, createdAt }   the list of open public rooms: only lobbies; an entry
//                                  goes when the game starts, the room turns private or the creator closes it
// The room code is the room's key: 6 characters without the easily confused ones (0/O, 1/I/L). Every room, public
// or private, can be joined with its code; only the public ones are listed.
// The rules (database.rules.json) let only the creator change the meta and the list entry, and only in the lobby.
// Closing a browser tab in the lobby leaves the room (onDisconnect); the creator's tab closes it.
import { MAX_PLAYERS } from '../sim/simulation.js';
import { withTimeout } from './connection.js';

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
  /** @param {'noRoom' | 'started' | 'full' | 'failed'} code */
  constructor(code) { super(code); this.code = code; }
}

/** The list entry of a public room. */
const listEntry = (net, seed) => ({ creator: net.uid, seed, createdAt: net.D.serverTimestamp() });

/**
 * Creates a room with a free code and joins it.
 * @param {import('./connection.js').Connection} net @param {number} seed @param {Visibility} visibility
 * @returns {Promise<string>} the room code
 */
export async function createRoom(net, seed, visibility) {
  const { D, db, uid } = net;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    const meta = { creator: uid, seed, visibility, state: 'lobby', createdAt: D.serverTimestamp() };
    // The rules allow creating a meta only where none exists: a taken code is refused, then another is tried.
    try { await withTimeout(D.set(D.ref(db, `rooms/${code}/meta`), meta)); } catch (e) {
      if (String(e?.message).includes('timeout')) throw e;
      continue;
    }
    await withTimeout(D.set(D.ref(db, `rooms/${code}/players/${uid}`), { joinedAt: D.serverTimestamp() }));
    if (visibility === 'public') await withTimeout(D.set(D.ref(db, `publicRooms/${code}`), listEntry(net, seed)));
    return code;
  }
  throw new RoomError('failed');
}

/** Joins a room that is still a lobby, public or private. @param {import('./connection.js').Connection} net @param {string} code */
export async function joinRoom(net, code) {
  const { D, db, uid } = net;
  const [metaSnap, playersSnap] = await withTimeout(Promise.all([D.get(D.ref(db, `rooms/${code}/meta`)), D.get(D.ref(db, `rooms/${code}/players`))]));
  const meta = metaSnap.val(), players = playersSnap.val() ?? {};
  if (!meta || meta.state === 'closed') throw new RoomError('noRoom');
  if (players[uid] && meta.state === 'lobby') return;
  if (meta.state !== 'lobby') throw new RoomError('started');
  if (Object.keys(players).length >= MAX_PLAYERS) throw new RoomError('full');
  await withTimeout(D.set(D.ref(db, `rooms/${code}/players/${uid}`), { joinedAt: D.serverTimestamp() }));
}

/**
 * Leaves a lobby. The creator closes the room: it leaves the list and the others are sent back.
 * (A started game is not left this way: the company keeps running.)
 * @param {import('./connection.js').Connection} net @param {string} code @param {boolean} creator
 */
export function leaveRoom(net, code, creator) {
  const { D, db, uid } = net;
  const changes = creator
    ? { [`rooms/${code}/meta/state`]: 'closed', [`publicRooms/${code}`]: null, [`rooms/${code}/players/${uid}`]: null }
    : { [`rooms/${code}/players/${uid}`]: null };
  return D.update(D.ref(db), changes).catch(() => {});
}

/**
 * While in a lobby: if this browser tab closes or loses the connection, the server does what leaveRoom would.
 * @returns {() => void} cancels it (the game started)
 */
export function leaveOnDisconnect(net, code, creator) {
  const { D, db, uid } = net;
  const od = D.onDisconnect(D.ref(db));
  od.update(creator
    ? { [`rooms/${code}/meta/state`]: 'closed', [`publicRooms/${code}`]: null, [`rooms/${code}/players/${uid}`]: null }
    : { [`rooms/${code}/players/${uid}`]: null }).catch(() => {});
  return () => { od.cancel().catch(() => {}); };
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
