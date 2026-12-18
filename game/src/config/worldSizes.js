// @ts-check
// World sizes (plans/done/map-generation-plan.md 4.7, decision 2026-12-14): the size sets how far apart the players'
// homes are; the camera may go half that far from the nearest home, so the homes' areas just meet.
// Values are proposals until playtested. Medium is the flat map's spacing (1000 / 100 cells).
// Used by study/terrain-gen/ now; the game reads it when the terrain generator moves into game/src/sim/ (plan 8.).

/** @typedef {'tiny' | 'small' | 'medium' | 'large'} WorldSize */

/** @type {Record<WorldSize, { homeSpacing: number, homeJitter: number }>} cells (5 m) */
export const WORLD_SIZES = {
  tiny: { homeSpacing: 400, homeJitter: 40 },      // 2 km between homes
  small: { homeSpacing: 700, homeJitter: 70 },     // 3.5 km
  medium: { homeSpacing: 1000, homeJitter: 100 },  // 5 km (today's game)
  large: { homeSpacing: 1400, homeJitter: 140 },   // 7 km
};

/** @type {WorldSize} */
export const DEFAULT_WORLD_SIZE = 'medium';
