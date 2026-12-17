// @ts-check
// A flat, empty map with the Terrain interface (Terrain.js): level ground everywhere, no water, settlement, road,
// field or vegetation, no edge. For the rule tests that are not about the terrain (scripts/simulate.js, economy.js,
// netTest.mjs): their buildings stand where they always stood and cost what they always cost.
import { CELL } from './v2/terrain.js';
import { homesFor } from './v2/homes.js';
import { WORLD_SIZES } from '../../config/worldSizes.js';
import { MAP_VERSION } from './map.js';
import { portsOf } from './ports.js';

export const FLAT_LEVEL = 10;

export class FlatTerrain {
  /** @param {number} seed @param {import('../../config/worldSizes.js').WorldSize} [size] */
  constructor(seed, size = 'medium') {
    const ws = WORLD_SIZES[size] ?? WORLD_SIZES.medium;
    this.seed = seed | 0;
    this.size = size;
    this.engine = 'flat';
    this.mapVersion = MAP_VERSION;
    this.area = { i0: -1e9, j0: -1e9, i1: 1e9, j1: 1e9 };
    this.homes = homesFor(this.seed, 8, ws.homeSpacing, ws.homeJitter).map((h) => ({ x: h.i * CELL, z: h.j * CELL, i: h.i, j: h.j }));
  }
  levelAt() { return FLAT_LEVEL; }
  levelsIn(i0, j0, w, d) { return new Int16Array((w + 1) * (d + 1)).fill(FLAT_LEVEL); }
  heightAt() { return FLAT_LEVEL; }
  cellSlope() { return 0; }
  waterAt() { return false; }
  cliffAt() { return false; }
  biomeAt() { return 'meadow'; }
  vegAt() { return 'none'; }
  roadAt() { return null; }
  roadsIn() { return []; }
  settlementAt() { return null; }
  settlementsIn() { return []; }
  fieldAt() { return null; }
  inPlayArea() { return true; }
  portsOf(slug, i, j, w, d, rot) { return portsOf(slug, i, j, w, d, rot); }
  hash() { return { hash: 'flat', links: 0, roadCells: 0 }; }
}
