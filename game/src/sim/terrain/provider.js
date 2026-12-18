// @ts-check
// Where the Simulation gets the map of a seed and world size (plans/done/terrain-integration-plan.md 3.2). The map is
// prepared before the game (src/map/prepareMap.js in the browser, scripts/terrainNode.js in Node): routing it takes
// seconds, so the Simulation never makes it itself, it asks the provider for the ready one.

/** @typedef {import('./Terrain.js').Terrain | import('./flatTerrain.js').FlatTerrain} GameTerrain */

/** @type {((seed: number, size: import('../../config/worldSizes.js').WorldSize) => GameTerrain | null) | null} */
let provider = null;

/** Sets the function that answers the ready map of a seed and world size (null: none ready). */
export function setTerrainProvider(fn) { provider = fn; }

/**
 * The ready map of a seed and world size; throws if none was prepared.
 * @param {number} seed @param {import('../../config/worldSizes.js').WorldSize} size @returns {GameTerrain}
 */
export function terrainFor(seed, size) {
  const t = provider?.(seed, size) ?? null;
  if (!t) throw new Error(`the map of seed ${seed} (${size}) is not prepared`);
  return t;
}
