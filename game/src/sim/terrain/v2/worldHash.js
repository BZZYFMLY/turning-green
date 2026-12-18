// The map's fingerprint for the cross-engine check (plans/done/map-generation-plan.md 3.2: "the level and water hashes are
// the same in Node and in the browsers, Chrome and Firefox, for 100 seeds"; scripts/browserHash.mjs). Every number is
// hashed by its exact bits (a float that differs in its last bit changes the hash), so two engines or two JavaScript
// engines agree only if they compute the very same map.
import { createWorld } from './world.js';
import { CONFIG } from './config.js';

const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);

/** FNV-1a over 32-bit words. */
class Hash {
  constructor() { this.h = 0x811c9dc5; }
  word(v) { this.h = Math.imul(this.h ^ (v & 0xffff), 0x01000193); this.h = Math.imul(this.h ^ (v >>> 16), 0x01000193); }
  num(x) { f64[0] = x; this.word(u32[0]); this.word(u32[1]); }
  get hex() { return (this.h >>> 0).toString(16).padStart(8, '0'); }
}

/**
 * The fingerprint of a seed's map with one engine: the corner levels and the water on a wide grid of sample points,
 * the homes, the lakes and the rivers of the playing area (the settlements and roads are left out: routing takes
 * seconds a seed; `npm run check` compares them between the engines).
 * @param {number} seed @param {'js' | 'wasm'} engine @param {string} [size]
 */
export function worldHash(seed, engine, size = 'medium', cfg = CONFIG) {
  const w = createWorld(seed, { ...cfg }, /** @type {any} */ (size), engine);
  const levels = new Hash(), water = new Hash(), homes = new Hash(), lakes = new Hash(), rivers = new Hash();
  // a 121 × 121 grid every ~150 m, over the playing area and beyond it (the coarse backdrop is the same generator)
  for (let a = -60; a <= 60; a++) for (let b = -60; b <= 60; b++) {
    const i = a * 31 + 13, j = b * 29 - 7, lv = w.levelOne(i, j) | 0;
    levels.word(lv);
    water.word(w.terrain.isWater(i, j, lv) ? 1 : 0);
  }
  for (const h of w.homes) { homes.num(h.x); homes.num(h.z); }
  const A = w.rules.area;
  for (const l of w.lakesIn(A.x0, A.z0, A.x1, A.z1)) for (const v of [l.x, l.z, l.r, l.surface, l.depth, l.scale]) lakes.num(v);
  let nRivers = 0;
  for (const r of w.rivers()) { nRivers++; for (let k = 0; k < r.pts.length; k++) rivers.num(r.pts[k]); }
  const all = new Hash();
  for (const p of [levels, water, homes, lakes, rivers]) all.word(p.h >>> 0);
  return { seed, engine, levels: levels.hex, water: water.hex, homes: homes.hex, lakes: lakes.hex, rivers: rivers.hex, nRivers, all: all.hex };
}
