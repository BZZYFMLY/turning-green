// @ts-check
// Deterministic decorations of the infinite map (spec/buildings-and-tech-tree.md#pálya).
// The map is split into chunks; each chunk's forests, lakes and fields come from the save's seed,
// so a save only stores the seed and the ids of the decorations built over.
import { DECORATIONS } from '../config/buildings.js';

export const CHUNK = 16;               // cells per chunk side
const CLEAR_RADIUS = 12;               // no decoration this close to a player's home (start area)
const WEIGHTS = { forest: 3, 'tree-field': 3, 'bush-field': 3, lake: 1.5 };

/** Small seeded PRNG (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (seed, x, z) => (Math.imul(seed ^ 0x9e3779b9, 73856093) ^ Math.imul(x, 19349663) ^ Math.imul(z, 83492791)) >>> 0;

/**
 * @typedef {{ id: string, slug: string, i: number, j: number, w: number, d: number, r: number }} Decoration   r: quarter
 *   turns (0..3, 0/90/180/270°), from its own hash so the placements stay those of older saves
 */

export class DecorMap {
  /**
   * @param {number} seed
   * @param {(i: number, j: number, w: number, d: number) => boolean} [blocked] cells taken by settlements and roads
   * @param {{ i: number, j: number }[]} [homes] the players' start areas (single player: the origin)
   */
  constructor(seed, blocked = () => false, homes = [{ i: 0, j: 0 }]) {
    this.seed = seed;
    this.blocked = blocked;
    this.homes = homes;
    /** @type {Map<string, Decoration[]>} */
    this.chunks = new Map();
  }

  /** @returns {Decoration[]} */
  chunk(cx, cz) {
    const key = `${cx},${cz}`;
    let list = this.chunks.get(key);
    if (list) return list;
    list = [];
    const r = rng(hash(this.seed, cx, cz));
    const total = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
    const tries = 4 + Math.floor(r() * 5);   // 4..8 (was 2..5; denser map approved 2026-12-06)
    for (let k = 0; k < tries; k++) {
      let pick = r() * total, slug = 'forest';
      for (const [s, w] of Object.entries(WEIGHTS)) { pick -= w; if (pick <= 0) { slug = s; break; } }
      const def = DECORATIONS.find((d) => d.slug === slug);
      const i = cx * CHUNK + Math.floor(r() * (CHUNK - def.w + 1));
      const j = cz * CHUNK + Math.floor(r() * (CHUNK - def.d + 1));
      if (this.homes.some((h) => Math.abs(i + def.w / 2 - h.i) < CLEAR_RADIUS && Math.abs(j + def.d / 2 - h.j) < CLEAR_RADIUS)) continue;
      if (list.some((o) => i < o.i + o.w && o.i < i + def.w && j < o.j + o.d && o.j < j + def.d)) continue;
      if (this.blocked(i, j, def.w, def.d)) continue;   // no forest or lake on a settlement or a road
      const turns = Math.floor(rng(hash(this.seed ^ 0x7a11, i, j))() * 4);
      list.push({ id: `${cx},${cz},${k}`, slug, i, j, w: def.w, d: def.d, r: turns });
    }
    this.chunks.set(key, list);
    return list;
  }

  /**
   * Forgets the cached chunks farther than `keep` chunks from chunk (cx, cz), once the cache holds more than twice the
   * kept area: exploring the infinite map would otherwise grow it without end. A forgotten chunk comes back identical
   * on its next use (a chunk is a pure function of the seed; the roads it avoids are routed before it is drawn).
   */
  trim(cx, cz, keep) {
    const side = 2 * keep + 1;
    if (this.chunks.size <= 2 * side * side) return;
    for (const key of this.chunks.keys()) {
      const [x, z] = key.split(',').map(Number);
      if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) > keep) this.chunks.delete(key);
    }
  }

  /** Decorations overlapping a cell rectangle (they never cross chunk borders). */
  inRect(i, j, w, d) {
    const out = [];
    const c0x = Math.floor(i / CHUNK), c1x = Math.floor((i + w - 1) / CHUNK);
    const c0z = Math.floor(j / CHUNK), c1z = Math.floor((j + d - 1) / CHUNK);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        for (const o of this.chunk(cx, cz)) {
          if (i < o.i + o.w && o.i < i + w && j < o.j + o.d && o.j < j + d) out.push(o);
        }
      }
    }
    return out;
  }
}
