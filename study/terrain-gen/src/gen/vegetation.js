// @ts-check
// Vegetation (plans/map-generation-plan.md 4.4): the class of every cell for the simulation, and the scatter of single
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

export const VEG_CLASSES = /** @type {const} */ (['none', 'scrub', 'sparse', 'forest', 'denseForest']);
/** cells: around every home a meadow (the start is free to build on, as today) */
export const CLEAR_RADIUS = 12;
/** cells: the scatter is generated per CHUNK × CHUNK cells */
export const CHUNK = 32;

const B = Object.fromEntries(BIOMES.map((b, k) => [b, k]));

// the elements: family (veg-<family> GLB), variant (its <Variant>_LOD0 / _LOD1 objects), kind, LOD1 or not
/** @type {{ slug: string, name: string, kind: 'tree' | 'bush' | 'ground' | 'rock', lod1: boolean }[]} */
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
])) for (const name of names) { V[name] = VEG_VARIANTS.length; VEG_VARIANTS.push({ slug, name, kind, lod1 }); }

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
// the mountains: blocks (3–5 m) on rocky ground and cliffs; rock columns (9–16 m) in groups where the pillar noise says
const BLOCKS = [V.BlockA, 3, V.BlockB, 2, V.BoulderB, 1];
const PILLARS = [V.PillarA, 3, V.PillarB, 2, V.PillarC, 1];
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
      cls[k] = forestClass(seed, x, z, BIOMES[bi], moist);
    }
    return { cls, biome, lv };
  }

  /** The vegetation class of one cell (0 none … 4 denseForest), for the simulation. */
  const vegAt = (i, j) => classesIn(i, j, 1, 1).cls[0];

  /**
   * The elements of one chunk: per element its variant, position, yaw and scale. Cells with a road (and their
   * neighbours: the road's cut and embankment) and settlement cells get none.
   * @returns {{ v: Uint8Array, p: Float32Array, n: number, cls: Uint8Array }} p: x, y, z, yaw, scale per element
   */
  function scatter(ci, cj) {
    const i0 = ci * CHUNK, j0 = cj * CHUNK;
    const { cls, biome, lv } = classesIn(i0, j0, CHUNK, CHUNK);
    const blocked = new Uint8Array(CHUNK * CHUNK);
    for (const s of w.settlements.settlementsIn(i0, j0, CHUNK, CHUNK)) {
      for (let i = Math.max(i0, s.i); i < Math.min(i0 + CHUNK, s.i + s.w); i++)
        for (let j = Math.max(j0, s.j); j < Math.min(j0 + CHUNK, s.j + s.d); j++) blocked[(i - i0) * CHUNK + (j - j0)] = 1;
    }
    for (const r of w.settlements.roadsIn(i0 - 1, j0 - 1, CHUNK + 2, CHUNK + 2)) {
      for (let i = r.i - 1; i <= r.i + 1; i++) for (let j = r.j - 1; j <= r.j + 1; j++)
        if (i >= i0 && i < i0 + CHUNK && j >= j0 && j < j0 + CHUNK) blocked[(i - i0) * CHUNK + (j - j0)] = 1;
    }
    const vs = [], ps = [];
    for (let a = 0; a < CHUNK; a++) for (let b = 0; b < CHUNK; b++) {
      const k = a * CHUNK + b, bn = BIOMES[biome[k]];
      if (blocked[k] || bn === 'sea' || bn === 'snow') continue;
      const cliff = bn === 'cliff';
      const i = i0 + a, j = j0 + b, c = cls[k];
      const h = hash3(seed ^ 0x5eed, i, j);
      let r = (h >>> 0) / 4294967296, q = 0;
      const next = () => { q++; r = unit(hash3(h, q, 77)); return r; };
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL;
      const moist = w.moistureAt(x, z);
      const lo = Math.min(lv[a * (CHUNK + 1) + b], lv[(a + 1) * (CHUNK + 1) + b], lv[a * (CHUNK + 1) + b + 1], lv[(a + 1) * (CHUNK + 1) + b + 1]);
      const D = DENSITY[c];
      const rocky = bn === 'rock', shore = bn === 'shore';
      // small flower meadows: patches of a 250 m noise on open, low ground
      const bloom = c <= 1 && (bn === 'meadow' || bn === 'woodland' || bn === 'steppe') && fbm(seed + 95, x / 250, z / 250, 2) > 0.66;
      // the mountains: blocks on rocky ground, cliffs and the high conifer belt; columns in groups (a 400 m noise)
      const mountain = rocky || cliff || (bn === 'conifer' && lo > 300);
      const pillars = (rocky || cliff) && fbm(seed + 97, x / 400, z / 400, 2) > 0.6;
      const dens = cliff ? [0, 0, 0, 0, 0.06, pillars ? 0.05 : 0]
        : [D[0], D[1] * (rocky ? 0.4 : 1), bloom ? 2.2 : rocky ? 0.08 : shore ? 0.2 : D[2], D[3] + (rocky ? 0.35 : 0),
          mountain ? (rocky ? 0.07 : 0.02) : 0, pillars ? 0.04 : 0];
      for (let kind = 0; kind < 6; kind++) {
        const n = Math.floor(dens[kind] + next());
        for (let e = 0; e < n; e++) {
          let v;
          if (kind === 0) {
            const tbl = rocky ? TREES.rock : bn === 'conifer' ? (lo > snowLine - 150 ? TREES.high : TREES.conifer)
              : moist > 0.7 ? TREES.wet : bn === 'steppe' ? TREES.steppe : bn === 'meadow' ? TREES.meadow : TREES.woodland;
            v = pick(tbl, next());
          } else if (kind === 1) v = pick(bn === 'conifer' ? BUSHES.conifer : bn === 'steppe' || rocky ? BUSHES.dry : BUSHES.broadleaf, next());
          else if (kind === 2 && bloom) v = pick(FLOWERS, next());
          else if (kind === 2) v = pick(c >= 3 ? (bn === 'conifer' ? GROUND.conifer : GROUND.forest) : bn === 'steppe' || shore ? GROUND.dry : GROUND.open, next());
          else if (kind === 3) v = pick(next() < (rocky ? 0.35 : 0.15) ? ROCKS_BIG : ROCKS_SMALL, next());
          else v = pick(kind === 4 ? BLOCKS : PILLARS, next());
          // jittered in the cell; the trees at a forest's edge (sparse, scrub) are smaller
          const px = (i + 0.1 + 0.8 * next()) * CELL, pz = (j + 0.1 + 0.8 * next()) * CELL;
          const fu = px / CELL - i, fv = pz / CELL - j;
          const ca = lv[a * (CHUNK + 1) + b], cb = lv[(a + 1) * (CHUNK + 1) + b], cc = lv[a * (CHUNK + 1) + b + 1], cd = lv[(a + 1) * (CHUNK + 1) + b + 1];
          const py = (ca + (cb - ca) * fu) * (1 - fv) + (cc + (cd - cc) * fu) * fv;
          const s = (kind === 0 && c <= 2 ? 0.65 : kind === 2 && bloom ? 1.1 : 0.8) + 0.4 * next();
          vs.push(v);
          ps.push(px, py, pz, next() * Math.PI * 2, s);
        }
      }
    }
    return { v: Uint8Array.from(vs), p: Float32Array.from(ps), n: vs.length, cls };
  }

  return { classesIn, vegAt, scatter };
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
