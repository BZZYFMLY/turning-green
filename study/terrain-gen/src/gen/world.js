// @ts-check
// The map of a seed: the terrain (terrain.js) with the settlements' levelled pads (settlements.js), and their roads.
// Everything else reads this: rawAt / levelAt / heightAt here already include the pads (plans/map-generation-plan.md
// 4.3: "a település alatt a terep puha átmenettel szintbe kerül").
import { createTerrain, CELL } from './terrain.js';
import { SettlementMap, PAD_EDGE } from './settlements.js';
import { smoothstep } from './noise.js';
import { CONFIG } from './config.js';
import { wasmBlock, wasmWorldRaw, wasmShareBlocks, wasmFields } from './wasm.js';
import { attachSharedLevels } from './sharedLevels.js';
import { createFields } from './fields.js';
import { createBuildings } from './buildings.js';

/**
 * @param {number} seed
 * @param {typeof CONFIG} [cfg]
 * @param {import('../../../../game/src/config/worldSizes.js').WorldSize} [size]
 * @param {'js' | 'wasm'} [engine] the heights and the road search in JavaScript or in Rust (wasm.js)
 */
export function createWorld(seed, cfg = CONFIG, size = 'medium', engine = 'js') {
  const t = createTerrain(seed, cfg, size, engine);
  /** @type {SettlementMap} */
  let settlements;
  const edge = PAD_EDGE * CELL;

  /** The pads of the given settlements on the height h at (x, z): the pad level on a settlement, blending back to the
   *  terrain over PAD_EDGE cells (the nearest pad wins; a tie goes to the smaller id, so the order does not matter). */
  function padBlend(x, z, h, list) {
    let out = h, bestW = 1, bestId = '';
    for (const s of list) {
      const x0 = s.i * CELL, z0 = s.j * CELL, x1 = (s.i + s.w) * CELL, z1 = (s.j + s.d) * CELL;
      const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= edge) continue;
      const w = smoothstep(0, edge, d);
      if (w < bestW || (w === bestW && s.id < bestId)) { bestW = w; bestId = s.id; out = s.pad + (h - s.pad) * w; }
    }
    return out;
  }
  const padsNear = (x, z) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    return settlements.settlementsIn(i - PAD_EDGE, j - PAD_EDGE, 2 * PAD_EDGE + 1, 2 * PAD_EDGE + 1);
  };
  // the Rust engine keeps the settlements, the pads and the level blocks itself (terrain-wasm/src/world.rs)
  const wasm = t.engine === 'wasm';
  /** Height in metres with the pads (exact: the levels come from it). */
  const rawAt = wasm ? (x, z) => wasmWorldRaw(t.wasmHandle, x, z, false) : (x, z) => padBlend(x, z, t.rawAt(x, z), padsNear(x, z));
  /** An approximate height with the pads, for far, coarse drawing only. */
  const rawApprox = wasm ? (x, z) => wasmWorldRaw(t.wasmHandle, x, z, true) : (x, z) => padBlend(x, z, t.rawApprox(x, z), padsNear(x, z));

  // levels are kept per block of BLOCK × BLOCK corners, computed at once (the terrain lattice of the block once)
  const BLOCK = 64, blocks = new Map();
  /** the level blocks shared with the page's other threads (sharedLevels.js), if any */
  let shared = null;
  /** Shares the level blocks through a store of sharedLevels.js (the same for every thread of the page). */
  function shareLevels(desc) {
    shared = attachSharedLevels(desc);
    if (wasm) wasmShareBlocks(t.wasmHandle, shared);
  }
  const A = t.rules.area;
  let outside = 0;
  const inArea = (bi, bj) => (bi + 1) * BLOCK * CELL > A.x0 && bi * BLOCK * CELL < A.x1 && (bj + 1) * BLOCK * CELL > A.z0 && bj * BLOCK * CELL < A.z1;
  function block(bi, bj) {
    const key = bi * 1048576 + bj;
    let arr = blocks.get(key);
    if (arr) return arr;
    const i0 = bi * BLOCK, j0 = bj * BLOCK;
    if (wasm) arr = wasmBlock(t.wasmHandle, bi, bj);   // (Rust reads and writes the shared blocks itself)
    else {
      const got = shared?.get(bi, bj);
      if (got) arr = got.slice();
      else { arr = jsBlock(i0, j0); shared?.put(bi, bj, arr); }
    }
    // inside the playing area the levels stay (it is bounded: medium about 2 500 blocks); outside, a few are kept
    if (!inArea(bi, bj)) {
      /** @type {any} */ (arr).out = true;
      if (++outside > 400) { for (const [k, v] of blocks) if (/** @type {any} */ (v).out) blocks.delete(k); outside = 0; }
    }
    blocks.set(key, arr);
    return arr;
  }
  function jsBlock(i0, j0) {
    const raw = t.rawGrid(i0, j0, BLOCK - 1, BLOCK - 1);
    const list = settlements.settlementsIn(i0 - PAD_EDGE - 1, j0 - PAD_EDGE - 1, BLOCK + 2 * PAD_EDGE + 2, BLOCK + 2 * PAD_EDGE + 2);
    const arr = new Int16Array(BLOCK * BLOCK);
    for (let a = 0; a < BLOCK; a++) for (let b = 0; b < BLOCK; b++) {
      const h = raw[a * BLOCK + b];
      arr[a * BLOCK + b] = Math.floor((list.length ? padBlend((i0 + a) * CELL, (j0 + b) * CELL, h, list) : h) + 0.5);
    }
    return arr;
  }
  function levelAt(i, j) {
    const bi = Math.floor(i / BLOCK), bj = Math.floor(j / BLOCK);
    return block(bi, bj)[(i - bi * BLOCK) * BLOCK + (j - bj * BLOCK)];
  }
  /** The levels of the corners i0..i0+w × j0..j0+d at once ((w + 1) × (d + 1), row by row): the bulk API. */
  function levelsIn(i0, j0, w, d) {
    const out = new Int16Array((w + 1) * (d + 1));
    for (let bi = Math.floor(i0 / BLOCK); bi <= Math.floor((i0 + w) / BLOCK); bi++) {
      for (let bj = Math.floor(j0 / BLOCK); bj <= Math.floor((j0 + d) / BLOCK); bj++) {
        const arr = block(bi, bj);
        const a0 = Math.max(i0, bi * BLOCK), a1 = Math.min(i0 + w, bi * BLOCK + BLOCK - 1);
        const b0 = Math.max(j0, bj * BLOCK), b1 = Math.min(j0 + d, bj * BLOCK + BLOCK - 1);
        for (let a = a0; a <= a1; a++) {
          const src = (a - bi * BLOCK) * BLOCK - bj * BLOCK, dst = (a - i0) * (d + 1) - j0;
          for (let b = b0; b <= b1; b++) out[dst + b] = arr[src + b];
        }
      }
    }
    return out;
  }
  function heightAt(x, z) {
    const fi = x / CELL, fj = z / CELL, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const a = levelAt(i, j), b = levelAt(i + 1, j), c = levelAt(i, j + 1), d = levelAt(i + 1, j + 1);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }

  settlements = new SettlementMap(t.seed, t, t.homes, levelAt, levelsIn);
  /** One corner's level without the block cache (for scattered single queries such as the hash). */
  const levelOne = (i, j) => Math.floor(rawAt(i * CELL, j * CELL) + 0.5);
  /** Whether a corner is under water (sea or lake), with the world's levels. */
  const isWater = (i, j) => t.isWater(i, j, levelAt(i, j));
  const world = { ...t, terrain: t, settlements, rawAt, rawApprox, levelAt, levelsIn, levelOne, heightAt, isWater, shareLevels,
    /** @type {any} the shared store's description, when the page made one (main.js) */ sharedLevels: null,
    /** @type {any} the farm fields along the roads (fields.js): not buildable, the crops on them */ fields: null,
    /** the buildings standing on the map (buildings.js): built and demolished during the game */ buildings: createBuildings() };
  // the Rust engine: the fields in Rust (fields.rs; fields.js is its reference, npm run check compares them)
  world.fields = engine === 'wasm' ? wasmFields(t.wasmHandle, cfg.fieldChance ?? 0.85) : createFields(world);
  return world;
}

/** @typedef {ReturnType<typeof createWorld>} World */
