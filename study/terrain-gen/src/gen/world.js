// @ts-check
// The map of a seed: the terrain (terrain.js) with the settlements' levelled pads (settlements.js), and their roads.
// Everything else reads this: rawAt / levelAt / heightAt here already include the pads (plans/map-generation-plan.md
// 4.3: "a település alatt a terep puha átmenettel szintbe kerül").
import { createTerrain, CELL } from './terrain.js';
import { SettlementMap, PAD_EDGE } from './settlements.js';
import { smoothstep } from './noise.js';
import { CONFIG } from './config.js';

/**
 * @param {number} seed
 * @param {typeof CONFIG} [cfg]
 */
export function createWorld(seed, cfg = CONFIG) {
  const t = createTerrain(seed, cfg);
  /** @type {SettlementMap} */
  let settlements;
  const edge = PAD_EDGE * CELL;

  /** Height in metres with the pads: the pad level on a settlement, blending back to the terrain over PAD_EDGE cells. */
  function rawAt(x, z) {
    const h = t.rawAt(x, z);
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    let out = h, bestW = 1;
    for (const s of settlements.settlementsIn(i - PAD_EDGE, j - PAD_EDGE, 2 * PAD_EDGE + 1, 2 * PAD_EDGE + 1)) {
      const x0 = s.i * CELL, z0 = s.j * CELL, x1 = (s.i + s.w) * CELL, z1 = (s.j + s.d) * CELL;
      const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= edge) continue;
      const w = smoothstep(0, edge, d);
      if (w < bestW) { bestW = w; out = s.pad + (h - s.pad) * w; }
    }
    return out;
  }
  // levels are cached per block of BLOCK × BLOCK corners (the road search and the checks ask for the same ones often)
  const BLOCK = 64, blocks = new Map();
  function levelAt(i, j) {
    const bi = Math.floor(i / BLOCK), bj = Math.floor(j / BLOCK), key = bi * 1048576 + bj;
    let arr = blocks.get(key);
    if (!arr) {
      arr = new Int16Array(BLOCK * BLOCK);
      for (let a = 0; a < BLOCK; a++) for (let b = 0; b < BLOCK; b++) arr[a * BLOCK + b] = Math.floor(rawAt((bi * BLOCK + a) * CELL, (bj * BLOCK + b) * CELL) + 0.5);
      if (blocks.size > 3000) blocks.clear();
      blocks.set(key, arr);
    }
    return arr[(i - bi * BLOCK) * BLOCK + (j - bj * BLOCK)];
  }
  function heightAt(x, z) {
    const fi = x / CELL, fj = z / CELL, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const a = levelAt(i, j), b = levelAt(i + 1, j), c = levelAt(i, j + 1), d = levelAt(i + 1, j + 1);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }

  settlements = new SettlementMap(t.seed, t, t.homes, levelAt);
  /** One corner's level without the block cache (for scattered single queries such as the hash). */
  const levelOne = (i, j) => Math.floor(rawAt(i * CELL, j * CELL) + 0.5);
  return { ...t, terrain: t, settlements, rawAt, levelAt, levelOne, heightAt };
}

/** @typedef {ReturnType<typeof createWorld>} World */
