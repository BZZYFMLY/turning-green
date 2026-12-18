// @ts-check
// Vegetation (plans/done/map-generation-plan.md 4.4): the class of every cell for the simulation, and the scatter of single
// elements (trees, bushes, ground cover, rocks: the veg-* models, 6.4) for the view.
//
// The simulation knows only the class (vegAt): none (meadow), scrub, sparse, forest, denseForest. It comes from the
// landscape type (biome.js), the moisture, the slope and a forest patch noise (groves, clearings, forest edges); no
// tree is ever stored. The scatter is presentation only: per chunk, from the chunk's hash, so it is always the same.
// Deterministic and engine-agnostic: it reads the world's functions only (levels, moisture, water, rivers, homes,
// settlements, roads), so the JS and the Rust engine give the same vegetation.
import { CELL, CLIFF_LEVELS } from './terrain.js';
import { BIOMES, biomeOf } from './biome.js';
import { fbm, hash3, unit } from './noise.js';
import { createFields, inside as inField } from './fields.js';
import { wasmVegScatter, wasmVegVariants, wasmVegClasses } from './wasm.js';

export const VEG_CLASSES = /** @type {const} */ (['none', 'scrub', 'sparse', 'forest', 'denseForest']);
/** cells: around every home a meadow (the start is free to build on, as today) */
export const CLEAR_RADIUS = 12;
/** cells: the scatter is generated per CHUNK × CHUNK cells */
export const CHUNK = 32;

/** metres: the ground level of the set pieces above their origin (plans/done/map-generation-plan.md 6.1 K6) */
const PIECE_GROUND = 0.3;
/** metres: a crop patch's side (veg-crops) */
const CROP_PATCH = 4;
/** cells: no set piece within this of a road or a settlement (they are 10–20 m across) */
const PIECE_CLEAR = 3;

const B = Object.fromEntries(BIOMES.map((b, k) => [b, k]));

// the elements: family (veg-<family> GLB), variant (its <Variant>_LOD0 / _LOD1 objects), kind, LOD1 or not
/** @type {{ slug: string, name: string, kind: 'tree' | 'bush' | 'ground' | 'rock' | 'crop', lod1: boolean, y0: number }[]} */
export const VEG_VARIANTS = [];
const V = {};
for (const [slug, kind, names, lod1] of /** @type {const} */ ([
  ['veg-broadleaf', 'tree', ['Oak', 'Beech', 'Birch', 'Maple', 'Willow', 'Poplar'], true],
  ['veg-conifer', 'tree', ['Spruce', 'ScotsPine', 'Fir', 'Larch', 'DwarfPine'], true],
  ['veg-bush', 'bush', ['Hazel', 'Rosehip', 'Hawthorn', 'Juniper', 'Blueberry'], true],
  ['veg-ground', 'ground', ['FlowersYellow', 'FlowersWhite', 'FlowersPurple', 'TallGrass', 'Fern', 'Moss'], false],
  ['veg-rock', 'rock', ['SmallA', 'SmallB', 'SmallC'], false],
  ['veg-rock', 'rock', ['BoulderA', 'BoulderB', 'FlatRock', 'MossyRock'], true],
  ['veg-rock', 'rock', ['BlockA', 'BlockB', 'PillarA', 'PillarB', 'PillarC'], true],
  ['veg-solitary', 'tree', ['WildPear', 'Acacia', 'Mulberry'], true],
  ['veg-dead', 'tree', ['Snag'], true],
  ['veg-dead', 'rock', ['FallenLog'], true],
  ['veg-dead', 'ground', ['StumpA', 'StumpB'], false],
  ['veg-steppe', 'bush', ['ThornBush', 'Blackthorn'], true],
  ['veg-steppe', 'ground', ['FeatherGrass', 'Wormwood'], false],
  ['veg-wetland', 'bush', ['Reed', 'Cattail', 'WillowShrub'], true],
  ['veg-wetland', 'ground', ['Sedge', 'WaterLily'], false],
  ['veg-alpine', 'bush', ['DwarfPineShrub', 'RockShrub'], true],
  ['veg-alpine', 'ground', ['AlpineGrass'], false],
  ['veg-shore', 'rock', ['Driftwood'], true],
  ['veg-shore', 'ground', ['PebblePatch', 'DuneGrass'], false],
  // the set pieces (6.2, 6.3): their ground level is 0.3 m above their origin (K6)
  ['reeds', 'rock', ['Reeds'], true],
  ['shore-rocks', 'rock', ['ShoreRocks'], true],
  ['rock-outcrop-a', 'rock', ['OutcropA'], true],
  ['rock-outcrop-b', 'rock', ['OutcropB'], true],
  ['boulder-cluster', 'rock', ['Boulders'], true],
  // the waterside pieces (plans/done/map-water-decor-plan.md M7, M11): placed by the water, at its surface, facing it
  // the crops of the farm fields (fields.js): 4 × 4 m patches of rows
  ['veg-crops', 'crop', ['CropWheat', 'CropCorn', 'CropLettuce', 'CropSunflower', 'CropRapeseed', 'CropPotato'], true],
  ['jetty', 'rock', ['Jetty'], true],
  ['lighthouse', 'tree', ['Lighthouse'], true],
])) for (const name of names) {
  V[name] = VEG_VARIANTS.length;
  VEG_VARIANTS.push({ slug, name, kind, lod1, y0: slug.startsWith('veg-') ? 0 : -PIECE_GROUND });
}
/** fields.js CROPS index → the crop patch variant (-1: ploughed, nothing grows) */
const CROP_VARIANT = [V.CropWheat, V.CropCorn, V.CropLettuce, V.CropSunflower, V.CropRapeseed, -1, V.CropPotato];

/** weighted picks: [variant, weight, ...] */
const pick = (list, r) => {
  let sum = 0;
  for (let k = 1; k < list.length; k += 2) sum += list[k];
  let u = r * sum;
  for (let k = 0; k < list.length; k += 2) { u -= list[k + 1]; if (u <= 0) return list[k]; }
  return list[list.length - 2];
};

// the scatter table (4.4): what grows where. Trees by landscape type; the conifer belt goes over to dwarf pine high up.
const TREES = {
  woodland: [V.Oak, 3, V.Beech, 3, V.Maple, 2, V.Birch, 2, V.Poplar, 0.5, V.Spruce, 0.5],
  wet: [V.Willow, 3, V.Poplar, 1, V.Birch, 1, V.Oak, 2, V.Beech, 1],
  meadow: [V.Oak, 3, V.Maple, 2, V.Birch, 2, V.Poplar, 1, V.Willow, 0.5],
  steppe: [V.Oak, 1, V.Poplar, 2, V.Birch, 1],
  conifer: [V.Spruce, 4, V.Fir, 3, V.ScotsPine, 3, V.Larch, 2, V.Birch, 0.5],
  high: [V.DwarfPine, 4, V.ScotsPine, 1, V.Larch, 1],
  rock: [V.DwarfPine, 3, V.ScotsPine, 1],
};
const BUSHES = {
  broadleaf: [V.Hazel, 3, V.Rosehip, 2, V.Hawthorn, 2, V.Juniper, 0.5],
  dry: [V.Juniper, 3, V.Rosehip, 2, V.Hawthorn, 1],
  conifer: [V.Juniper, 2, V.Blueberry, 3, V.Hazel, 0.5],
};
const GROUND = {
  open: [V.FlowersYellow, 2, V.FlowersWhite, 2, V.FlowersPurple, 1.5, V.TallGrass, 4],
  dry: [V.TallGrass, 5, V.FlowersYellow, 1],
  forest: [V.Fern, 4, V.Moss, 2, V.FlowersWhite, 0.5],
  conifer: [V.Moss, 3, V.Fern, 2, V.Blueberry, 1],
};
const ROCKS_SMALL = [V.SmallA, 3, V.SmallB, 2, V.SmallC, 3, V.FlatRock, 1];
const ROCKS_BIG = [V.BoulderA, 2, V.BoulderB, 1, V.FlatRock, 2, V.MossyRock, 2];
// the cliff cells in the 5 × 5 around a cell that make its ground the scree at a wall's foot
const FOOT_CELLS = 3;
// the mountains: blocks (3–5 m) on rocky ground and at the foot of the walls; rock columns (9–16 m) in groups where the pillar noise says
const BLOCKS = [V.BlockA, 3, V.BlockB, 2, V.BoulderB, 1];
const PILLARS = [V.PillarA, 3, V.PillarB, 2, V.PillarC, 1];
/** The flower meadows' noise (a 250 m patch noise): above BLOOM a cell is a flower meadow (its carpet in the view). */
export const bloomAt = (seed, x, z) => fbm(seed + 95, x / 250, z / 250, 2);
export const BLOOM = 0.66;

// the other families (6.4): lone field trees, dead wood in the woods, the dry steppe's shrubs and tufts, the reeds of
// the banks and the lilies of the lake edges, the alpine belt, the beach
const SOLITARY = {
  meadow: [V.WildPear, 3, V.Mulberry, 2, V.Acacia, 1, V.Oak, 2],
  steppe: [V.Acacia, 3, V.WildPear, 2, V.Mulberry, 1],
};
const DEAD = [V.Snag, 2, V.FallenLog, 3, V.StumpA, 2, V.StumpB, 2];
const STEPPE_BUSHES = [V.ThornBush, 3, V.Blackthorn, 2, V.Juniper, 1, V.Rosehip, 1];
const STEPPE_GROUND = [V.FeatherGrass, 3, V.Wormwood, 2, V.TallGrass, 2, V.FlowersYellow, 0.5];
const BANK_GROUND = [V.Reed, 4, V.Sedge, 3, V.Cattail, 2];
const ALPINE_BUSHES = [V.DwarfPineShrub, 3, V.RockShrub, 2, V.Juniper, 1];
const ALPINE_GROUND = [V.AlpineGrass, 4, V.Moss, 1];
const SHORE_GROUND = [V.DuneGrass, 3, V.PebblePatch, 2];
const SHORE_ROCKS = [V.Driftwood, 3, V.SmallA, 1, V.FlatRock, 1];
const FLOWERS = [V.FlowersYellow, 3, V.FlowersWhite, 3, V.FlowersPurple, 3, V.TallGrass, 1];

// expected count per cell (25 m²) by class: trees, bushes, ground cover, rocks
const DENSITY = [
  [0.0, 0.03, 0.35, 0.01],    // none (meadow)
  [0.04, 0.5, 0.3, 0.02],     // scrub
  [0.16, 0.2, 0.3, 0.02],     // sparse
  [0.5, 0.12, 0.35, 0.03],    // forest
  [0.8, 0.08, 0.4, 0.03],     // denseForest
];

/**
 * @param {import('./world.js').World} w
 */
export function createVegetation(w) {
  const seed = w.seed, snowLine = w.cfg.snowLine;
  // the farm fields along the roads: no vegetation on them (fields.js)
  const fields = w.fields ?? createFields(w);
  const homes = w.homes;

  /**
   * The classes and landscape types of the cells i0..i0+cw-1 × j0..j0+cd-1 (row by row, cd per row).
   * @returns {{ cls: Uint8Array, biome: Uint8Array, lv: Int16Array }} lv: the corner levels ((cw + 1) × (cd + 1))
   */
  function classesIn(i0, j0, cw, cd) {
    const lv = w.levelsIn(i0, j0, cw, cd);
    const cls = new Uint8Array(cw * cd), biome = new Uint8Array(cw * cd);
    const x0 = i0 * CELL, z0 = j0 * CELL, x1 = (i0 + cw) * CELL, z1 = (j0 + cd) * CELL;
    const rivers = w.riversIn(x0 - 50, z0 - 50, x1 + 50, z1 + 50).length > 0;
    const lakes = w.lakesIn(x0, z0, x1, z1).length > 0;
    // cleared ground: the farm fields, the settlements, the roads with their banks and the buildings carry no wood
    // (the far canopy reads these classes too: no crowns over a field)
    const fs = fields.fieldsIn(x0, z0, x1, z1);
    const sets = w.settlements.settlementsIn(i0, j0, cw, cd), roads = w.settlements.roadsIn(i0 - 1, j0 - 1, cw + 2, cd + 2);
    const blds = w.buildings?.in(i0, j0, cw, cd) ?? [];
    const cleared = (i, j, x, z) => (fs.length > 0 && fs.some((f) => inField(f, x, z, CELL)))
      || sets.some((s) => i >= s.i && i < s.i + s.w && j >= s.j && j < s.j + s.d)
      || roads.some((r) => Math.abs(r.i - i) <= 1 && Math.abs(r.j - j) <= 1)
      || blds.some((bd) => i >= bd.i && i < bd.i + bd.w && j >= bd.j && j < bd.j + bd.d);
    const nearHomes = homes.filter((h) => h.i > i0 - CLEAR_RADIUS - 1 && h.i < i0 + cw + CLEAR_RADIUS + 1 && h.j > j0 - CLEAR_RADIUS - 1 && h.j < j0 + cd + CLEAR_RADIUS + 1);
    for (let a = 0; a < cw; a++) for (let b = 0; b < cd; b++) {
      const i = i0 + a, j = j0 + b, k = a * cd + b;
      const c0 = lv[a * (cd + 1) + b], c1 = lv[(a + 1) * (cd + 1) + b], c2 = lv[a * (cd + 1) + b + 1], c3 = lv[(a + 1) * (cd + 1) + b + 1];
      const lo = Math.min(c0, c1, c2, c3);
      const steep = Math.max(Math.abs(c0 - c1), Math.abs(c0 - c2), Math.abs(c3 - c1), Math.abs(c3 - c2));
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL;
      // water: the sea (biomeOf), a lake or a river over the cell
      let wet = false;
      if (lakes) wet = w.isWater(i, j) || w.isWater(i + 1, j) || w.isWater(i, j + 1) || w.isWater(i + 1, j + 1);
      if (!wet && rivers) {
        const s = w.riverSurfaceNear(x, z, CELL);
        wet = s !== null && lo < s + 1;
      }
      const moist = w.moistureAt(x, z);
      const bi = B[biomeOf(wet ? 0 : lo, steep, moist, snowLine)];
      biome[k] = bi;
      if (wet || steep > CLIFF_LEVELS) continue;
      if (nearHomes.some((h) => (h.i - i) * (h.i - i) + (h.j - j) * (h.j - j) < CLEAR_RADIUS * CLEAR_RADIUS)) continue;
      if (cleared(i, j, x, z)) continue;
      cls[k] = forestClass(seed, x, z, BIOMES[bi], moist);
    }
    return { cls, biome, lv };
  }

  // the Rust engine: the classes in Rust too (veg.rs classes; this function is its reference, npm run check compares)
  const classesJs = classesIn;
  const classesRust = w.engine === 'wasm' && wasmVegVariants() === VEG_VARIANTS.length
    ? (i0, j0, cw, cd) => wasmVegClasses(w.wasmHandle, i0, j0, cw, cd, snowLine, w.buildings?.in(i0, j0, cw, cd) ?? []) : null;
  const classes = classesRust ?? classesJs;

  /** The vegetation class of one cell (0 none … 4 denseForest), for the simulation. */
  const vegAt = (i, j) => classes(i, j, 1, 1).cls[0];

  /**
   * The elements of one chunk: per element its variant, position, yaw and scale. Cells with a road (and their
   * neighbours: the road's cut and embankment) and settlement cells get none.
   * @returns {{ v: Uint8Array, p: Float32Array, n: number, cls: Uint8Array, meadow?: any, lv?: any }} p: x, y, z, yaw, scale per element
   */
  function scatter(ci, cj) {
    const i0 = ci * CHUNK, j0 = cj * CHUNK;
    const { cls, biome, lv } = classesIn(i0, j0, CHUNK, CHUNK);
    const blocked = new Uint8Array(CHUNK * CHUNK);
    for (const s of w.settlements.settlementsIn(i0, j0, CHUNK, CHUNK)) {
      for (let i = Math.max(i0, s.i); i < Math.min(i0 + CHUNK, s.i + s.w); i++)
        for (let j = Math.max(j0, s.j); j < Math.min(j0 + CHUNK, s.j + s.d); j++) blocked[(i - i0) * CHUNK + (j - j0)] = 1;
    }
    // the buildings standing now (buildings.js: the start ones and the players'): no plant, rock or flower carpet in
    // their cells; built or demolished, the view scatters their chunks again
    for (const bd of w.buildings?.in(i0, j0, CHUNK, CHUNK) ?? [])
      for (let i = Math.max(i0, bd.i); i < Math.min(i0 + CHUNK, bd.i + bd.w); i++)
        for (let j = Math.max(j0, bd.j); j < Math.min(j0 + CHUNK, bd.j + bd.d); j++) blocked[(i - i0) * CHUNK + (j - j0)] = 1;
    for (const r of w.settlements.roadsIn(i0 - 1, j0 - 1, CHUNK + 2, CHUNK + 2)) {
      for (let i = r.i - 1; i <= r.i + 1; i++) for (let j = r.j - 1; j <= r.j + 1; j++)
        if (i >= i0 && i < i0 + CHUNK && j >= j0 && j < j0 + CHUNK) blocked[(i - i0) * CHUNK + (j - j0)] = 1;
    }
    // the cliff cells two cells around the chunk (a wall: more than CLIFF_LEVELS between two corners) and their top,
    // for the scree at the foot of the walls
    const M = CHUNK + 4, wl = w.levelsIn(i0 - 2, j0 - 2, M, M), wtop = new Int16Array(M * M).fill(-32768);
    for (let a = 0; a < M; a++) for (let b = 0; b < M; b++) {
      const c0 = wl[a * (M + 1) + b], c1 = wl[(a + 1) * (M + 1) + b], c2 = wl[a * (M + 1) + b + 1], c3 = wl[(a + 1) * (M + 1) + b + 1];
      if (Math.max(Math.abs(c0 - c1), Math.abs(c0 - c2), Math.abs(c3 - c1), Math.abs(c3 - c2)) > CLIFF_LEVELS) wtop[a * M + b] = Math.max(c0, c1, c2, c3);
    }
    // the banks of the rivers and lakes (reeds), the lake edges (lilies)
    const x0 = i0 * CELL, z0 = j0 * CELL, x1 = (i0 + CHUNK) * CELL, z1 = (j0 + CHUNK) * CELL;
    const riversHere = w.riversIn(x0 - 50, z0 - 50, x1 + 50, z1 + 50).length > 0;
    const lakesHere = w.lakesIn(x0 - 20, z0 - 20, x1 + 20, z1 + 20).length > 0;
    const vs = [], ps = [];
    const meadow = new Uint8Array(CHUNK * CHUNK);
    const fs = fields.fieldsIn(x0, z0, x1, z1);
    if (fs.length) for (let a = 0; a < CHUNK; a++) for (let b = 0; b < CHUNK; b++) {
      const x = (i0 + a + 0.5) * CELL, z = (j0 + b + 0.5) * CELL;
      if (fs.some((f) => inField(f, x, z, CELL))) blocked[a * CHUNK + b] = 1;
    }
    for (let a = 0; a < CHUNK; a++) for (let b = 0; b < CHUNK; b++) {
      const k = a * CHUNK + b, bn = BIOMES[biome[k]];
      if (blocked[k]) continue;
      // a lake's edge: water lilies on the surface, in a cell of water next to the land
      if (bn === 'sea' && lakesHere) { lilies(a, b, vs, ps); continue; }
      // nothing on a cliff (4.4): the wall is drawn there, its blocks and scree lie at its foot
      if (bn === 'sea' || bn === 'snow' || bn === 'cliff') continue;
      const i = i0 + a, j = j0 + b, c = cls[k];
      const h = hash3(seed ^ 0x5eed, i, j);
      let r = (h >>> 0) / 4294967296, q = 0;
      const next = () => { q++; r = unit(hash3(h, q, 77)); return r; };
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL;
      const moist = w.moistureAt(x, z);
      const lo = Math.min(lv[a * (CHUNK + 1) + b], lv[(a + 1) * (CHUNK + 1) + b], lv[a * (CHUNK + 1) + b + 1], lv[(a + 1) * (CHUNK + 1) + b + 1]);
      const D = DENSITY[c];
      // the foot of a wall: at least FOOT_CELLS cliff cells in the 5 × 5 around, one of them reaching 4 m above the cell
      let walls = 0, under = false;
      for (let da = 0; da < 5; da++) for (let db = 0; db < 5; db++) {
        const top = wtop[(a + da) * M + b + db];
        if (top === -32768) continue;
        walls++;
        if (top >= lo + 4) under = true;
      }
      const scree = walls >= FOOT_CELLS && under;
      const rocky = bn === 'rock', shore = bn === 'shore';
      // a bank: a river or a lake within two cells
      let bank = false;
      if (riversHere) { const rs = w.riverSurfaceNear(x, z, 2 * CELL); bank = rs !== null && lo < rs + 2; }
      if (!bank && lakesHere) bank = w.isWater(i - 2, j) || w.isWater(i + 3, j) || w.isWater(i, j - 2) || w.isWater(i, j + 3);
      const alpine = lo > snowLine - 150 && (rocky || bn === 'conifer');
      const dry = bn === 'steppe';
      // small flower meadows: patches of a 250 m noise on open, low ground
      const open = c <= 1 && (bn === 'meadow' || bn === 'woodland' || bn === 'steppe');
      const bloom = open && bloomAt(seed, x, z) > BLOOM;
      if (open && !scree && !bank) meadow[k] = 1;   // where the view may lay a flower carpet
      // the mountains: blocks on rocky ground, at the foot of the walls and in the high conifer belt; columns in groups
      // (a 400 m noise); at the foot of a wall its scree: small rocks and boulders, fewer plants
      const mountain = rocky || scree || (bn === 'conifer' && lo > 300);
      const pillars = (rocky || scree) && fbm(seed + 97, x / 400, z / 400, 2) > 0.6;
      // the set pieces: a reed bed on a flat bank, rocks on the beach, outcrops on the rocky mountain sides, boulder
      // clusters at the foot of the walls and on rocky ground
      const flat = Math.max(Math.abs(lv[a * (CHUNK + 1) + b] - lv[(a + 1) * (CHUNK + 1) + b + 1]), Math.abs(lv[(a + 1) * (CHUNK + 1) + b] - lv[a * (CHUNK + 1) + b + 1])) <= 1;
      // a jetty: on low, flat land with a lake or the sea 2–3 cells away in one of the four directions, built out into
      // it; a lighthouse: on the sea's shore, rarely
      let dock = null;
      if ((bank && lakesHere) || shore) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!w.isWater(i + 2 * di, j + 2 * dj) || !w.isWater(i + 3 * di, j + 3 * dj) || w.isWater(i, j) || w.isWater(i + di, j + dj) && w.isWater(i - di, j - dj)) continue;
        const lake = w.lakeAt((i + 3 * di + 0.5) * CELL, (j + 3 * dj + 0.5) * CELL), surface = lake ? lake.surface : w.levelAt(i + 3 * di, j + 3 * dj) <= 0 ? 0 : null;
        if (surface !== null && lo <= surface + 1.5 && flat) { dock = { di, dj, surface, yaw: di ? -di * Math.PI / 2 : dj > 0 ? Math.PI : 0 }; break; }   // (the model's −Z to the water)
      }
      const seaShore = shore && dock && dock.surface === 0;
      const piece = dock && next() < (seaShore ? 0.25 : 1) ? V.Jetty : seaShore ? V.Lighthouse : bank && flat && c <= 2 ? V.Reeds : shore ? V.ShoreRocks : scree ? V.Boulders
        : rocky ? (next() < 0.6 ? V.Boulders : next() < 0.5 ? V.OutcropA : V.OutcropB) : -1;
      const pieceDens = piece === V.Jetty ? 0.03 : piece === V.Lighthouse ? 0.004 : piece === V.Reeds ? 0.012 : piece === V.ShoreRocks ? 0.01
        : piece === V.Boulders ? (scree ? 0.02 : 0.006) : piece >= 0 ? 0.004 : 0;
      // kinds: 0 trees, 1 bushes, 2 ground cover, 3 rocks, 4 blocks, 5 pillars, 6 lone field trees, 7 dead wood, 8 a set piece
      const dens = scree ? [D[0] * 0.5, D[1] * 0.5, D[2] * 0.4, D[3] + 0.7, 0.08, pillars ? 0.06 : 0, 0, 0]
        : [D[0], D[1] * (rocky ? 0.4 : 1) + (bank ? 0.08 : 0), bank ? 1.1 : bloom ? 0.9 : rocky ? (alpine ? 0.3 : 0.08) : shore ? 0.35 : D[2],
          D[3] + (rocky ? 0.35 : 0) + (shore ? 0.05 : 0), mountain ? (rocky ? 0.07 : 0.02) : 0, pillars ? 0.04 : 0,
          c === 0 && (bn === 'meadow' || dry) && !bank ? 0.006 : 0, c >= 3 && (bn === 'woodland' || bn === 'conifer') ? 0.05 : 0];
      dens.push(pieceDens);
      for (let kind = 0; kind < 9; kind++) {
        let n = Math.floor(dens[kind] + next());
        if (kind === 8 && n && (w.settlements.roadsIn(i - PIECE_CLEAR, j - PIECE_CLEAR, 2 * PIECE_CLEAR + 1, 2 * PIECE_CLEAR + 1).length
          || w.settlements.settlementsIn(i - PIECE_CLEAR, j - PIECE_CLEAR, 2 * PIECE_CLEAR + 1, 2 * PIECE_CLEAR + 1).length)) n = 0;
        for (let e = 0; e < (kind === 8 ? Math.min(n, 1) : n); e++) {   // (one set piece a cell at most)
          let v;
          if (kind === 0) {
            const tbl = rocky ? TREES.rock : bn === 'conifer' ? (lo > snowLine - 150 ? TREES.high : TREES.conifer)
              : moist > 0.7 ? TREES.wet : bn === 'steppe' ? TREES.steppe : bn === 'meadow' ? TREES.meadow : TREES.woodland;
            v = pick(tbl, next());
          } else if (kind === 1) v = bank && next() < 0.7 ? V.WillowShrub : pick(alpine ? ALPINE_BUSHES : bn === 'conifer' ? BUSHES.conifer : dry ? STEPPE_BUSHES : rocky ? BUSHES.dry : BUSHES.broadleaf, next());
          else if (kind === 2 && bank) v = pick(BANK_GROUND, next());
          else if (kind === 2 && bloom) v = pick(FLOWERS, next());
          else if (kind === 2) v = pick(alpine ? ALPINE_GROUND : shore ? SHORE_GROUND : dry ? STEPPE_GROUND : c >= 3 ? (bn === 'conifer' ? GROUND.conifer : GROUND.forest) : GROUND.open, next());
          else if (kind === 3) v = pick(shore ? SHORE_ROCKS : next() < (scree ? 0.4 : rocky ? 0.35 : 0.15) ? ROCKS_BIG : ROCKS_SMALL, next());
          else if (kind === 6) v = pick(dry ? SOLITARY.steppe : SOLITARY.meadow, next());
          else if (kind === 7) v = pick(DEAD, next());
          else if (kind === 8) v = piece;
          else v = pick(kind === 4 ? BLOCKS : PILLARS, next());
          // jittered in the cell; the trees at a forest's edge (sparse, scrub) are smaller
          const px = (i + 0.1 + 0.8 * next()) * CELL, pz = (j + 0.1 + 0.8 * next()) * CELL;
          const fu = px / CELL - i, fv = pz / CELL - j;
          const ca = lv[a * (CHUNK + 1) + b], cb = lv[(a + 1) * (CHUNK + 1) + b], cc = lv[a * (CHUNK + 1) + b + 1], cd = lv[(a + 1) * (CHUNK + 1) + b + 1];
          const py = (ca + (cb - ca) * fu) * (1 - fv) + (cc + (cd - cc) * fu) * fv + VEG_VARIANTS[v].y0;
          const s = (kind === 0 && c <= 2 ? 0.65 : kind === 2 && bloom ? 1.1 : kind === 6 ? 0.9 : 0.8) + 0.4 * next();
          vs.push(v);
          if (v === V.Jetty) {
            // its land end (−7.5 m) 1.5 m from the cell's middle on the land side, pointing at the water (the model's +Y,
            // −Z in the view); its water level (0.22 m) on the drawn water (the surface + 0.35)
            const jx = (i + 0.5) * CELL + dock.di * 6, jz = (j + 0.5) * CELL + dock.dj * 6;
            ps.push(jx, dock.surface + 0.35 - 0.22, jz, dock.yaw, 1);
          } else if (v === V.Lighthouse) ps.push((i + 0.5) * CELL, py, (j + 0.5) * CELL, dock.yaw, 1);
          else ps.push(px, py, pz, next() * Math.PI * 2, s);
        }
      }
    }
    // the farm fields' crops: patches on a 4 m grid of the field (so their rows meet), inside its 3 m headland; each in
    // the chunk of its middle, at 12 cm into the ground (the soil plate and ridges stay under the field's ground mesh, also on a slope)
    for (const f of fs) {
      const v = CROP_VARIANT[f.crop];
      if (v < 0) continue;
      const nu = Math.floor((f.len - 6) / CROP_PATCH), nv = Math.floor((f.wid - 6) / CROP_PATCH / 2) * 2;   // (even: the rows on the field's row lines, fields.js CROPS)
      for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
        const u = (a - nu / 2 + 0.5) * CROP_PATCH, w2 = (b - nv / 2 + 0.5) * CROP_PATCH;
        const px = f.x + f.ux * u - f.uz * w2, pz = f.z + f.uz * u + f.ux * w2;
        const ca = Math.floor(px / CELL) - i0, cb = Math.floor(pz / CELL) - j0;
        if (ca < 0 || cb < 0 || ca >= CHUNK || cb >= CHUNK) continue;
        const fu = px / CELL - (i0 + ca), fv = pz / CELL - (j0 + cb);
        const q0 = lv[ca * (CHUNK + 1) + cb], q1 = lv[(ca + 1) * (CHUNK + 1) + cb], q2 = lv[ca * (CHUNK + 1) + cb + 1], q3 = lv[(ca + 1) * (CHUNK + 1) + cb + 1];
        vs.push(v);
        ps.push(px, (q0 + (q1 - q0) * fu) * (1 - fv) + (q2 + (q3 - q2) * fu) * fv - 0.12, pz, f.yaw, 1);
      }
    }
    return { v: Uint8Array.from(vs), p: Float32Array.from(ps), n: vs.length, cls, meadow, lv };

    /** Water lilies in a lake cell (a, b) of the chunk next to the land, on the lake's surface. */
    function lilies(a, b, vs, ps) {
      const i = i0 + a, j = j0 + b, x = (i + 0.5) * CELL, z = (j + 0.5) * CELL;
      const lake = w.lakeAt(x, z);
      if (!lake || !(w.isWater(i, j) && w.isWater(i + 1, j) && w.isWater(i, j + 1) && w.isWater(i + 1, j + 1))) return;
      if (w.isWater(i - 1, j) && w.isWater(i + 2, j) && w.isWater(i, j - 1) && w.isWater(i, j + 2)) return;   // not at the edge
      const h = hash3(seed ^ 0x1117, i, j);
      let r = (h >>> 0) / 4294967296, q = 0;
      const next = () => { q++; r = unit(hash3(h, q, 79)); return r; };
      const n = Math.floor(0.3 + next());
      for (let e = 0; e < n; e++) {
        vs.push(V.WaterLily);
        ps.push((i + 0.2 + 0.6 * next()) * CELL, lake.surface, (j + 0.2 + 0.6 * next()) * CELL, next() * Math.PI * 2, 0.8 + 0.5 * next());
      }
    }
  }

  // on the Rust engine the scatter runs in Rust (terrain-wasm/src/veg.rs: the same elements, `npm run check` compares
  // them); the farm fields and the buildings of the chunk are passed in. scatterJs stays for comparing and measuring.
  const rust = w.engine === 'wasm' && wasmVegVariants() === VEG_VARIANTS.length;
  const scatterRust = (ci, cj) => {
    const i0 = ci * CHUNK, j0 = cj * CHUNK;   // (its farm fields: the world's, in Rust)
    return wasmVegScatter(w.wasmHandle, ci, cj, snowLine, w.buildings?.in(i0, j0, CHUNK, CHUNK) ?? [], CHUNK);
  };
  return { classesIn: classes, classesJs, classesRust, vegAt, scatter: rust ? scatterRust : scatter, scatterJs: scatter, scatterRust: rust ? scatterRust : null, fields };
}

/**
 * The class the forest patch noise gives a point of a landscape type (no water, cliff or home check): groves and
 * clearings (700 m) with a ragged edge (160 m); moist ground is more wooded. The terrain colours use it too
 * (meshBuild.js, terrain-wasm/src/mesh.rs: the forest floor under the trees).
 * @param {number} seed @param {number} x @param {number} z @param {string} biome @param {number} moist
 */
export function forestClass(seed, x, z, biome, moist) {
  const T = THRESH[biome];
  if (!T) return 0;
  const f = fbm(seed + 91, x / 700, z / 700, 3) + 0.25 * (fbm(seed + 92, x / 160, z / 160, 2) - 0.5) + (moist - 0.5) * 0.2;
  let c = 0;
  for (let q = 0; q < T.length; q++) if (f > T[q]) c = q + 1;
  return c;
}
/** how far the ground goes over to the forest floor colour, per class */
export const FLOOR_TINT = [0, 0.15, 0.3, 0.55, 0.75];
/** the forest floor: under conifers, under the others */
export const FLOOR_COLOR = { conifer: [50, 72, 42], other: [62, 90, 44] };

// forest patch thresholds per landscape type: above the q-th value the class is q + 1 (scrub, sparse, forest, dense)
/** @type {Record<string, number[]>} */
const THRESH = {
  woodland: [0.37, 0.43, 0.5, 0.6],
  conifer: [0.34, 0.4, 0.48, 0.58],
  meadow: [0.5, 0.57, 0.64, 0.74],
  steppe: [0.56, 0.68],
  rock: [0.6],
  shore: [0.66],
};
