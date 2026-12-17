// @ts-check
// Player commands: the only way the screens change the game (plans/multiplayer-plan-firebase-only.md, 2. fázis).
// A command is a plain, JSON-serializable object. Single player applies it at once (LocalDriver); in multiplayer it
// goes into the room's command log and every browser applies it at the same tick, so this module must stay
// deterministic and renderer-independent (it runs in Node and in a Web Worker too).
// Commands from the network are not trusted: parseCommand checks the shape, the Simulation checks the rules.
import { DEF } from '../config/buildings.js';
import { PRODUCT } from '../config/products.js';
import { BALANCE } from '../config/balance.js';

/**
 * @typedef {{ type: 'build', slug: string, i: number, j: number, r?: number, host?: number }
 *   | { type: 'destroy', id: number }
 *   | { type: 'unlock', slug: string }
 *   | { type: 'sell', product: string, amount: number }
 *   | { type: 'sellAll' }
 *   | { type: 'dispose', product: string, amount: number }
 *   | { type: 'setReserve', product: string, minutes: number }
 *   | { type: 'setOff', id: number, off: boolean }
 *   | { type: 'setSpeed', speed: number }
 *   | { type: 'togglePause' }} Command
 * @typedef {{ ok: boolean, reason?: string, pending?: boolean, [k: string]: any }} CommandResult
 *   pending: accepted, but applied later (multiplayer: at its tick in the command log)
 */

export const COMMAND_TYPES = /** @type {const} */ (['build', 'destroy', 'unlock', 'sell', 'sellAll', 'dispose', 'setReserve', 'setOff', 'setSpeed', 'togglePause']);

const isInt = (v) => Number.isInteger(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isSlug = (v) => typeof v === 'string' && !!DEF[v];
const isProduct = (v) => typeof v === 'string' && !!PRODUCT[v];
/** A cell coordinate: whole number in a generous range (the map is endless, players start config/worldSizes.js homeSpacing cells apart). */
const isCell = (v) => isInt(v) && Math.abs(v) <= 1e6;
const isId = (v) => isInt(v) && v > 0;
/** Amounts: Infinity is allowed (sell everything above the reserve). */
const isAmount = (v) => typeof v === 'number' && v >= 0 && !Number.isNaN(v);

/**
 * Checks the shape of a command (e.g. one read from the network) and returns a clean copy with only the known fields,
 * or null if it is not a valid command. It does not check the game rules: the Simulation does that when applying it.
 * @param {any} c
 * @returns {Command | null}
 */
export function parseCommand(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  switch (c.type) {
    case 'build': {
      if (!isSlug(c.slug) || !isCell(c.i) || !isCell(c.j)) return null;
      /** @type {Command} */
      const out = { type: 'build', slug: c.slug, i: c.i, j: c.j };
      if (c.r !== undefined) { if (![0, 1, 2, 3].includes(c.r)) return null; out.r = c.r; }
      if (c.host !== undefined) { if (!isId(c.host)) return null; out.host = c.host; }
      return out;
    }
    case 'destroy': return isId(c.id) ? { type: 'destroy', id: c.id } : null;
    case 'unlock': return isSlug(c.slug) ? { type: 'unlock', slug: c.slug } : null;
    case 'sell':
    case 'dispose':
      return isProduct(c.product) && isAmount(c.amount) ? { type: c.type, product: c.product, amount: c.amount } : null;
    case 'sellAll': return { type: 'sellAll' };
    case 'setReserve': return isProduct(c.product) && isNum(c.minutes) ? { type: 'setReserve', product: c.product, minutes: c.minutes } : null;
    case 'setOff': return isId(c.id) && typeof c.off === 'boolean' ? { type: 'setOff', id: c.id, off: c.off } : null;
    case 'setSpeed': return BALANCE.speeds.includes(c.speed) ? { type: 'setSpeed', speed: c.speed } : null;
    case 'togglePause': return { type: 'togglePause' };
    default: return null;
  }
}

/** Commands that act on a company (the others are the shared speed and pause, which become votes in multiplayer). */
const COMPANY_COMMANDS = new Set(['build', 'destroy', 'unlock', 'sell', 'sellAll', 'dispose', 'setReserve', 'setOff']);

/**
 * Applies a command of a player to the simulation and returns the simulation's own result. A company command acts
 * on the player's own company only; a player who is out can no longer change anything.
 * @param {import('./simulation.js').Simulation} sim
 * @param {Command} cmd a command that passed parseCommand
 * @param {string} [player] who gave it (default: the viewer, i.e. single player)
 * @returns {CommandResult}
 */
export function applyCommand(sim, cmd, player = sim.viewer) {
  const c = sim.company(player);
  if (!c) return { ok: false, reason: 'noPlayer' };
  if (COMPANY_COMMANDS.has(cmd.type) && c.out) return { ok: false, reason: 'out' };
  switch (cmd.type) {
    case 'build': return c.build(cmd.slug, cmd.i, cmd.j, { r: cmd.r, host: cmd.host });
    case 'destroy': return c.destroy(cmd.id);
    case 'unlock': return c.unlock(cmd.slug);
    case 'sell': return c.sell(cmd.product, cmd.amount);
    case 'sellAll': return c.sellAll();
    case 'dispose': return c.dispose(cmd.product, cmd.amount);
    case 'setReserve': c.setReserve(cmd.product, cmd.minutes); return { ok: true };
    case 'setOff': return c.setOff(cmd.id, cmd.off);
    case 'setSpeed': sim.setSpeed(cmd.speed); return { ok: true };
    case 'togglePause': sim.togglePause(); return { ok: true };
    default: return { ok: false, reason: 'unknownCommand' };
  }
}
