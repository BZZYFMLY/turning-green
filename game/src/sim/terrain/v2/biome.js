// @ts-check
// Landscape types (plans/done/map-generation-plan.md 4.2): from the level, the steepness, the moisture and the snow line.
// Deterministic like the rest of src/gen/ (the simulation's biomeAt uses the fixed summer snow line).
import { CLIFF_LEVELS } from './terrain.js';

export const BIOMES = /** @type {const} */ (['sea', 'shore', 'meadow', 'steppe', 'woodland', 'conifer', 'rock', 'snow', 'cliff']);

/**
 * @param {number} level whole metres
 * @param {number} steep the largest level difference to a neighbouring corner, per cell
 * @param {number} moisture 0..1
 * @param {number} snowLine metres
 * @returns {typeof BIOMES[number]}
 */
export function biomeOf(level, steep, moisture, snowLine) {
  if (level <= 0) return 'sea';
  if (steep > CLIFF_LEVELS) return 'cliff';
  if (level >= snowLine) return steep >= 3 ? 'rock' : 'snow';
  if (steep >= 3) return 'rock';
  if (level <= 2) return 'shore';
  if (level >= 260) return 'conifer';
  if (moisture < 0.42 && level < 150) return 'steppe';
  if (moisture > 0.56 || level >= 120) return 'woodland';
  return 'meadow';
}
