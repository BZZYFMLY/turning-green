// @ts-check
// Checkpoints of a running game (plans/multiplayer-plan-firebase-only.md, 4.8):
//   rooms/{code}/checkpoints/{day} = { hash, tick, state }
//     state: the game state as canonical JSON text (sim/replay.js canonicalJson), so hash53(state) === hash;
//     tick: the tick the state is at (after that tick's commands).
// A browser whose day hash is the valid one (session/consensus.js decideDay) uploads that day's state; the rules let
// a player write a checkpoint only once, and only with the hash the same player voted for that day. Nobody has to
// trust the writer: a reader takes a checkpoint only if its text has the stored hash and that hash is the valid one
// of the day's votes. A browser that differs from the majority restores the day's checkpoint; a browser that returns
// to the game, or restarts after a late log entry, starts from the latest checkpoint instead of the seed.
import { hash53 } from '../sim/replay.js';
import { decideDay } from '../session/consensus.js';
import { withTimeout } from './connection.js';

/** @typedef {{ day: number, tick: number, state: string, hash: string }} Checkpoint */

/** A checkpoint as stored, if its text has its hash. @param {any} v @param {number} day @returns {Checkpoint | null} */
function parse(v, day) {
  if (!v || typeof v.state !== 'string' || typeof v.hash !== 'string' || !Number.isInteger(v.tick)) return null;
  return hash53(v.state) === v.hash ? { day, tick: v.tick, state: v.state, hash: v.hash } : null;
}

/**
 * Uploads a day's state unless the day already has a checkpoint (the first writer wins; the rules refuse the rest).
 * @param {import('./connection.js').Connection} net @param {string} code @param {number} day
 * @param {{ hash: string, tick: number, state: string }} cp
 */
export async function writeCheckpoint(net, code, day, cp) {
  const { D, db } = net;
  const ref = D.ref(db, `rooms/${code}/checkpoints/${day}`);
  if ((await withTimeout(D.get(ref))).exists()) return false;
  await withTimeout(D.set(ref, cp));
  return true;
}

/**
 * Waits for a day's checkpoint with the given (valid) hash. null after ms milliseconds, or if the day's checkpoint
 * has another hash (somebody else's state got there first: it is never overwritten).
 * @param {import('./connection.js').Connection} net @param {string} code @param {number} day @param {string} hash
 * @returns {Promise<Checkpoint | null>}
 */
export function awaitCheckpoint(net, code, day, hash, ms = 30000) {
  const { D, db } = net;
  return new Promise((resolve) => {
    let done = false;
    const finish = (/** @type {Checkpoint | null} */ cp) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      off();
      resolve(cp);
    };
    const timer = setTimeout(() => finish(null), ms);
    const off = D.onValue(D.ref(db, `rooms/${code}/checkpoints/${day}`), (s) => {
      if (!s.exists()) return;
      const cp = parse(s.val(), day);
      finish(cp && cp.hash === hash ? cp : null);
    }, () => finish(null));
  });
}

/**
 * The latest checkpoint before a tick whose hash is the valid one of its day's votes, or null (start from the seed).
 * @param {import('./connection.js').Connection} net @param {string} code @param {string[]} order
 * @param {number} [beforeTick] only checkpoints with a smaller tick (default: any)
 * @returns {Promise<Checkpoint | null>}
 */
export async function latestCheckpoint(net, code, order, beforeTick = Number.MAX_SAFE_INTEGER) {
  const { D, db } = net;
  const q = D.query(D.ref(db, `rooms/${code}/checkpoints`), D.orderByChild('tick'), D.endAt(beforeTick - 1), D.limitToLast(3));
  const snap = await withTimeout(D.get(q));
  /** @type {Checkpoint[]} */
  const found = [];
  snap.forEach((c) => {
    const cp = parse(c.val(), Number(c.key));
    if (cp && Number.isInteger(cp.day) && cp.tick < beforeTick) found.push(cp);
  });
  for (const cp of found.sort((a, b) => b.tick - a.tick)) {
    const votes = (await withTimeout(D.get(D.ref(db, `rooms/${code}/hashes/${cp.day}`)))).val();
    if (decideDay(votes, order)?.hash === cp.hash) return cp;
  }
  return null;
}
