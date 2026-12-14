// @ts-check
// The players' homes, exactly as game/src/sim/simulation.js homesFor() places them (BALANCE.homeSpacing = 1000,
// homeJitter = 100 cells): copied so the generator stays a standalone module. Keep the two in step.
import { rng } from './noise.js';

export const HOME_SPACING = 1000;
export const HOME_JITTER = 100;
export const MAX_PLAYERS = 8;

/**
 * @param {number} seed @param {number} n
 * @returns {{ i: number, j: number }[]} cells
 */
export function homesFor(seed, n) {
  const r = rng(seed ^ 0x40e5);
  const S = HOME_SPACING, J = HOME_JITTER;
  const at = (c) => { const x = Math.floor(r() * (J + 1)); return c ? c * S + (c - 1) * J + x : -x; };
  const cells = [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [2, 1], [0, 2], [1, 2]];
  return cells.slice(0, n).map(([ci, cj], k) => (k === 0 ? { i: 0, j: 0 } : { i: at(ci), j: at(cj) }));
}
