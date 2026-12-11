// @ts-check
// Deterministic replay of a command log and the state hash (plans/multiplayer-plan-firebase-only.md, 4.4 and 4.8).
// In multiplayer every browser builds the same Simulation from the room's seed and runs the same command log tick by
// tick; the hash of the state at the end of each game day is compared between the players (majority check).
// Renderer-independent: runs in Node (scripts/determinism.js), in the page and in a Web Worker.
import { Simulation } from './simulation.js';
import { parseCommand, applyCommand } from './commands.js';
import { BALANCE } from '../config/balance.js';

/** Seconds of game time per tick: one fixed logic step. */
export const TICK = BALANCE.simStep;
/** Ticks per game day. */
export const TICKS_PER_DAY = Math.round(BALANCE.secondsPerDay / TICK);

/**
 * @typedef {{ tick: number, cmd: import('./commands.js').Command, uid?: string }} LogEntry   uid: the player who gave the command (missing: the viewer)
 *   tick: the tick the command is applied in (after that tick's logic step); entries of one tick keep their order
 */

/** JSON with the object keys sorted at every level, so equal states give equal text in every engine. */
export function canonicalJson(value) {
  return JSON.stringify(value, (_k, v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = v[k];
    return out;
  });
}

/**
 * 53-bit string hash (cyrb53): only Math.imul, xor and shifts, so it is the same everywhere.
 * Not cryptographic: it spots a state that differs, it does not stop a determined forger (the majority does).
 * @returns {string} 14 hex digits
 */
export function hash53(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hi = (h2 >>> 0) & 0x1fffff, lo = h1 >>> 0;
  return hi.toString(16).padStart(6, '0') + lo.toString(16).padStart(8, '0');
}

/** Hash of the saved game state of a simulation (what a checkpoint stores). */
export function stateHash(sim) {
  return hash53(canonicalJson(sim.state));
}

/** Tick count of a simulation's game time (the time only ever moves in whole ticks in multiplayer). */
export function tickOf(sim) {
  return Math.round(sim.state.elapsed / TICK);
}

/**
 * Runs a simulation from its current tick up to (and including) `toTick`: each tick is one logic step, then the
 * log's commands of that tick in their order. Invalid commands (bad shape or against the rules) change nothing,
 * exactly as in every other browser.
 * @param {Simulation} sim
 * @param {LogEntry[]} log sorted by tick (entries before the current tick are skipped)
 * @param {number} toTick
 * @param {{ onTick?: (tick: number) => void, onResult?: (entry: LogEntry, result: import('./commands.js').CommandResult) => void,
 *   stopAtHalt?: boolean }} [hooks]  stopAtHalt: stop after the tick where the game waits for an elimination vote
 *   (sim.halt); a run without it goes on (the halt changes no state)
 * @returns {number} the tick it stopped at
 */
export function runLog(sim, log, toTick, hooks = {}) {
  let t = tickOf(sim);
  let k = 0;
  while (k < log.length && log[k].tick <= t) k++;
  while (t < toTick) {
    t++;
    sim.step(TICK);
    while (k < log.length && log[k].tick === t) {
      const entry = log[k++];
      const cmd = parseCommand(entry.cmd);
      const res = cmd ? applyCommand(sim, cmd, entry.uid ?? sim.viewer) : { ok: false, reason: 'invalidCommand' };
      hooks.onResult?.(entry, res);
    }
    hooks.onTick?.(t);
    if (hooks.stopAtHalt && sim.halt?.tick === t) break;
  }
  return t;
}

/**
 * A simulation restored from a saved state (a checkpoint), ready to continue the log.
 * @param {import('./simulation.js').GameState} state
 */
export function restore(state) {
  return new Simulation(structuredClone(state));
}
