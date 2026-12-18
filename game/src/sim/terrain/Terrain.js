// @ts-check
// The terrain as the simulation and the 3D world see it (plans/done/terrain-integration-plan.md 3.2): one object over the
// generator's routed world (map.js), in cells (5 m) and corner levels (1 level = 1 m). Read-only: what changes during a
// game (buildings, levelled pads, cleared vegetation) is in the game state, not here.
// Cell (i, j) spans the corners (i, j)..(i + 1, j + 1).
import { CELL, CLIFF_LEVELS } from './v2/terrain.js';
import { BIOMES } from './v2/biome.js';
import { VEG_CLASSES, createVegetation } from './v2/vegetation.js';
import { inside as insideField } from './v2/fields.js';
import { buildProbe } from './v2/buildProbe.js';
import { MAP_VERSION, routeArea, mapHash } from './map.js';
import { portsOf } from './ports.js';

export { CELL, CLIFF_LEVELS, MAP_VERSION };

export class Terrain {
  /**
   * @param {import('./map.js').World} world a routed world (map.js routeAll or installLinks)
   * @param {{ size: import('./map.js').WorldSize, engine: import('./map.js').Engine, links?: import('./map.js').LinkEntry[] }} info
   *   links: the installed links (the view's mesh workers build the same world from them)
   */
  constructor(world, info) {
    this.world = world;
    this.seed = world.seed;
    this.size = info.size;
    this.engine = info.engine;
    this.mapVersion = MAP_VERSION;
    /** the playing area in cells: [i0, i1) × [j0, j1) */
    const a = routeArea(world);
    this.area = { i0: a.i, j0: a.j, i1: a.i + a.w, j1: a.j + a.d };
    /** the homes' places (the generator's, in metres and cells) */
    this.homes = world.homes.map((h) => ({ x: h.x, z: h.z, i: Math.floor(h.x / CELL), j: Math.floor(h.z / CELL) }));
    this.veg = createVegetation(world);
    /** @type {import('./map.js').LinkEntry[] | null} */
    this.links = info.links ?? null;
  }

  /** The corner level (whole metres; the sea is 0). */
  levelAt(i, j) { return this.world.levelAt(i, j); }
  /** The corner levels of the corners i0..i0+w × j0..j0+d ((w + 1) × (d + 1), row by row). */
  levelsIn(i0, j0, w, d) { return this.world.levelsIn(i0, j0, w, d); }
  /** The height in metres at a point (bilinear between the corner levels). */
  heightAt(x, z) { return this.world.heightAt(x, z); }

  /** The level span of a cell: its highest corner minus its lowest. */
  cellSlope(i, j) {
    const a = this.levelAt(i, j), b = this.levelAt(i + 1, j), c = this.levelAt(i, j + 1), d = this.levelAt(i + 1, j + 1);
    return Math.max(a, b, c, d) - Math.min(a, b, c, d);
  }

  /** Whether a cell is water (sea, lake or river): any of its corners under water. */
  waterAt(i, j) {
    const w = this.world;
    return w.isWater(i, j) || w.isWater(i + 1, j) || w.isWater(i, j + 1) || w.isWater(i + 1, j + 1);
  }

  /** Whether a cell is a cliff: a corner more than CLIFF_LEVELS above another. */
  cliffAt(i, j) { return this.cellSlope(i, j) > CLIFF_LEVELS; }

  /** The landscape type of a cell (biome.js BIOMES). */
  biomeAt(i, j) { return BIOMES[this.veg.classesIn(i, j, 1, 1).biome[0]]; }
  /** The vegetation class of a cell (vegetation.js VEG_CLASSES: none, scrub, sparse, forest, denseForest). */
  vegAt(i, j) { return VEG_CLASSES[this.veg.vegAt(i, j)]; }

  /** The road on a cell (also under the ground, kind ROAD_KIND.tunnel), or null. */
  roadAt(i, j) { return this.world.settlements.roadsIn(i, j, 1, 1, true)[0] ?? null; }
  /** The road cells of a rectangle (the surface only, unless `all`). */
  roadsIn(i, j, w, d, all = false) { return this.world.settlements.roadsIn(i, j, w, d, all); }
  /** The settlement on a cell, or null. */
  settlementAt(i, j) { return this.world.settlements.settlementsIn(i, j, 1, 1)[0] ?? null; }
  /** The settlements of a rectangle. */
  settlementsIn(i, j, w, d) { return this.world.settlements.settlementsIn(i, j, w, d); }
  /** The farm field over a cell's middle, or null (not buildable). */
  fieldAt(i, j) {
    const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL;
    return this.world.fields.fieldsIn(x, z, x, z).find((f) => insideField(f, x, z)) ?? null;
  }
  /** The road ports of a placed model in world cells (ports.js). */
  portsOf(slug, i, j, w, d, rot) { return portsOf(slug, i, j, w, d, rot); }

  /** Whether a cell is inside the playing area. */
  inPlayArea(i, j) { const a = this.area; return i >= a.i0 && i < a.i1 && j >= a.j0 && j < a.j1; }

  /** The build test of a footprint (v2/buildProbe.js): base level, earthwork, price, CO₂, or why not. */
  probe(i, j, w, d) { return buildProbe(this.world, i, j, w, d); }

  /** The map's fingerprint (map.js mapHash). */
  hash() { return mapHash(this.world); }
}
