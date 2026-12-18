// @ts-check
// Rivers (plans/done/map-generation-plan.md 4.2, method A: a coarse river graph). Pure and deterministic.
//
// The river domain is the playing area and RIVER_MARGIN around it. On its RIVER_G metre grid the heights (before the
// lakes and the fine steps) drain by a priority flood from the sea (and the domain's edge): every node gets the
// neighbour it drains into, and water always finds the lowest way out of a hollow. The sources are high nodes in the
// mountains (at most one per SOURCE_CELL square, with the chance cfg.riverChance, at least cfg.riverSourceMin high)
// whose drainage reaches the sea; a river follows the drainage from its source to the sea, and the rivers join where
// their ways meet (a tree). The water surface is a whole level per node: 2 m under the ground, never higher than any
// node upstream, so a river never flows upwards: where the ground rises (a saddle on the way out of a hollow) it is cut
// into a gorge. The rivers keep away from the guarantee zones.
//
// Every river is drawn as a smoothed polyline (Chaikin) through its nodes, shifted by a little noise (meanders); along
// it the water is at least MIN_WATER wide (every cross-section holds a cell corner) with a BANK on both sides, and it
// widens downstream. Around it the ground is cut into a valley and held up as a low levee, so the water stays in its bed.
import { hash3, rng, unit } from './noise.js';

export const RIVER_G = 100;          // m: the drainage grid
export const RIVER_MARGIN = 8000;    // m: the river domain reaches this far beyond the playing area
const SOURCE_CELL = 3000;            // m: at most one source in a square of this side
const JITTER = 35;                   // m: the nodes are shifted by up to this much (the same for every river through one)
export const RIVER_BANK = 2.5;       // m: the bank on both sides of the water (half a cell)
const MIN_WATER = 7.5;               // m: the narrowest water (wider than 5√2 m: a corner in every cross-section)
export const MAX_WATER = 160;        // m: the widest
const WIDEN = 0.006;                 // m of water per m of river above (the longest way from a source)
const LEVEE = 10;                    // m: beyond the bank the ground is held 1 m above the water this far
const LEVEE_FALL = 0.4;              // m / m: then the held-up ground falls back to the terrain
const VALLEY_SLOPE = 0.8;            // m / m: the valley sides above the bank (4 levels per cell: no cliff)
export const RIVER_REACH = 150;      // m beyond the bank: how far the valley and the levee change the ground
const TILE = 200;                    // m: the river pieces near a point are looked up per tile of this size
const HOME_CLEAR = 150;              // m beyond the guarantee zone and its band: no river node there
const STRIDE = 4;                    // per polyline point: x, z, surface, half water width

/** 8 neighbours in a fixed order (the flood is the same in every engine). */
const NB = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];

/**
 * @typedef {{ id: number, pts: Float64Array, x0: number, z0: number, x1: number, z1: number }} River
 *   a smoothed polyline: per point x, z, the water surface (interpolated: its floor is the level), the half water width
 */

/**
 * @param {{ seed: number, cfg: any, area: { x0: number, z0: number, x1: number, z1: number },
 *   ground: (x: number, z: number) => number, homeDist: (x: number, z: number) => number }} o
 *   ground: the height before the lakes and the fine steps; homeDist: metres to the nearest home
 */
export function createRivers({ seed, cfg, area, ground, homeDist }) {
  /** @type {{ rivers: River[], tiles: Map<number, Int32Array>, nodes: number } | null} */
  let built = null;

  function build() {
    const G = RIVER_G;
    const gi0 = Math.floor((area.x0 - RIVER_MARGIN) / G), gj0 = Math.floor((area.z0 - RIVER_MARGIN) / G);
    const W = Math.floor((area.x1 + RIVER_MARGIN) / G) - gi0 + 1, D = Math.floor((area.z1 + RIVER_MARGIN) / G) - gj0 + 1;
    const N = W * D;
    const hgt = new Float64Array(N), blocked = new Uint8Array(N);
    const clear = cfg.homeZone + cfg.homeBand + HOME_CLEAR;
    for (let a = 0; a < W; a++) for (let b = 0; b < D; b++) {
      const x = (gi0 + a) * G, z = (gj0 + b) * G, n = a * D + b;
      hgt[n] = ground(x, z);
      if (homeDist(x, z) < clear) blocked[n] = 1;
    }
    // the priority flood: from the sea and the edge, always the lowest spill level first
    const down = new Int32Array(N).fill(-1), seen = new Uint8Array(N), sea = new Uint8Array(N), order = new Int32Array(N);
    const heap = new FloodHeap(N);
    let no = 0;
    for (let a = 0; a < W; a++) for (let b = 0; b < D; b++) {
      const n = a * D + b;
      if (blocked[n]) continue;
      const wet = hgt[n] <= 0;
      if (wet || a === 0 || b === 0 || a === W - 1 || b === D - 1) { seen[n] = 1; sea[n] = wet ? 1 : 0; heap.push(hgt[n], n); }
    }
    while (heap.size) {
      const k = heap.topKey(), n = heap.pop();
      order[no++] = n;
      const a = Math.floor(n / D), b = n - a * D;
      for (let q = 0; q < 8; q++) {
        const na = a + NB[q][0], nb = b + NB[q][1];
        if (na < 0 || nb < 0 || na >= W || nb >= D) continue;
        const m = na * D + nb;
        if (seen[m] || blocked[m]) continue;
        seen[m] = 1; down[m] = n; sea[m] = sea[n];
        heap.push(hgt[m] > k ? hgt[m] : k, m);
      }
    }
    // the sources and their ways to the sea
    const cnt = new Int32Array(N);
    /** @type {number[][]} */
    const traces = [];
    const cx0 = Math.floor(gi0 * G / SOURCE_CELL), cx1 = Math.floor((gi0 + W - 1) * G / SOURCE_CELL);
    const cz0 = Math.floor(gj0 * G / SOURCE_CELL), cz1 = Math.floor((gj0 + D - 1) * G / SOURCE_CELL);
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
      const r = rng(hash3(seed ^ 0x51ce, cx, cz));
      if (r() >= cfg.riverChance) continue;
      let best = -1, bh = -Infinity;
      const a0 = Math.max(0, Math.ceil(cx * SOURCE_CELL / G) - gi0), a1 = Math.min(W, Math.ceil((cx + 1) * SOURCE_CELL / G) - gi0);
      const b0 = Math.max(0, Math.ceil(cz * SOURCE_CELL / G) - gj0), b1 = Math.min(D, Math.ceil((cz + 1) * SOURCE_CELL / G) - gj0);
      for (let a = a0; a < a1; a++) for (let b = b0; b < b1; b++) {
        const n = a * D + b;
        if (seen[n] && sea[n] && hgt[n] >= cfg.riverSourceMin && hgt[n] > bh) { best = n; bh = hgt[n]; }
      }
      if (best < 0) continue;
      const path = [];
      for (let n = best; n >= 0; n = down[n]) { path.push(n); cnt[n]++; if (hgt[n] <= 0) break; }
      traces.push(path);
    }
    // the length of river above every node (the longest way up to a source): the water widens downstream
    const len = new Float64Array(N);
    for (let p = no - 1; p >= 0; p--) {
      const n = order[p], m = down[n];
      if (!cnt[n] || m < 0) continue;
      const diag = Math.floor(n / D) !== Math.floor(m / D) && n - Math.floor(n / D) * D !== m - Math.floor(m / D) * D;
      const v = len[n] + (diag ? G * 1.4142135623730951 : G);
      if (v > len[m]) len[m] = v;
    }
    // the water surface: a whole level 2 m under the ground, never above a node upstream, never under the sea
    const surf = new Float64Array(N);
    for (let n = 0; n < N; n++) if (cnt[n]) { const v = Math.floor(hgt[n] - 2); surf[n] = v > 0 ? v : 0; }
    for (let p = no - 1; p >= 0; p--) {
      const n = order[p], m = down[n];
      if (cnt[n] && m >= 0 && cnt[m] && surf[n] < surf[m]) surf[m] = surf[n];
    }
    // the polylines: every trace up to the first node an earlier one took, and one node on (they overlap there)
    const used = new Uint8Array(N);
    /** @type {River[]} */
    const rivers = [];
    for (const path of traces) {
      const nodes = [];
      for (const n of path) {
        nodes.push(n);
        if (used[n]) { if (down[n] >= 0) nodes.push(down[n]); break; }
        used[n] = 1;
      }
      if (nodes.length < 2) continue;
      let pts = new Float64Array(nodes.length * STRIDE);
      nodes.forEach((n, k) => {
        const a = Math.floor(n / D), b = n - a * D, gi = gi0 + a, gj = gj0 + b;
        pts[k * STRIDE] = gi * G + (unit(hash3(seed ^ 0x71e, gi, gj)) - 0.5) * 2 * JITTER;
        pts[k * STRIDE + 1] = gj * G + (unit(hash3(seed ^ 0x72e, gi, gj)) - 0.5) * 2 * JITTER;
        pts[k * STRIDE + 2] = surf[n];
        const w = MIN_WATER + len[n] * WIDEN + 3 * (cnt[n] - 1);
        pts[k * STRIDE + 3] = (w < MAX_WATER ? w : MAX_WATER) / 2;
      });
      for (let it = 0; it < 3; it++) pts = chaikin(pts);
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let k = 0; k < pts.length; k += STRIDE) {
        if (pts[k] < x0) x0 = pts[k];
        if (pts[k] > x1) x1 = pts[k];
        if (pts[k + 1] < z0) z0 = pts[k + 1];
        if (pts[k + 1] > z1) z1 = pts[k + 1];
      }
      rivers.push({ id: rivers.length, pts, x0, z0, x1, z1 });
    }
    // the tile index: per tile the (river, segment) pairs whose reach touches it, in river and segment order
    /** @type {Map<number, number[]>} */
    const lists = new Map();
    for (const rv of rivers) {
      const p = rv.pts, n = p.length / STRIDE;
      for (let k = 0; k + 1 < n; k++) {
        const o = k * STRIDE, q = o + STRIDE;
        const reach = (p[o + 3] > p[q + 3] ? p[o + 3] : p[q + 3]) + RIVER_BANK + RIVER_REACH;
        const tx0 = Math.floor(((p[o] < p[q] ? p[o] : p[q]) - reach) / TILE), tx1 = Math.floor(((p[o] > p[q] ? p[o] : p[q]) + reach) / TILE);
        const tz0 = Math.floor(((p[o + 1] < p[q + 1] ? p[o + 1] : p[q + 1]) - reach) / TILE), tz1 = Math.floor(((p[o + 1] > p[q + 1] ? p[o + 1] : p[q + 1]) + reach) / TILE);
        for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
          const key = tileKey(tx, tz);
          let l = lists.get(key);
          if (!l) { l = []; lists.set(key, l); }
          l.push(rv.id, k);
        }
      }
    }
    /** @type {Map<number, Int32Array>} */
    const tiles = new Map();
    for (const [k, l] of lists) tiles.set(k, Int32Array.from(l));
    return { rivers, tiles, nodes: N };
  }
  const get = () => (built ??= build());

  // the nearest piece of every river near a point: [river, distance, surface (float), half width] per river
  const near = new Float64Array(64 * 4);
  /** @returns {number} how many rivers (their entries in `near`) */
  function nearest(x, z) {
    const { rivers, tiles } = get();
    const list = tiles.get(tileKey(Math.floor(x / TILE), Math.floor(z / TILE)));
    if (!list) return 0;
    let count = 0, cur = -1, bd = Infinity, bs = 0, bw = 0;
    for (let e = 0; e <= list.length; e += 2) {
      const id = e < list.length ? list[e] : -2;
      if (id !== cur) {
        if (cur >= 0 && count < 64) { const o = count * 4; near[o] = cur; near[o + 1] = Math.sqrt(bd); near[o + 2] = bs; near[o + 3] = bw; count++; }
        cur = id; bd = Infinity;
        if (id < 0) break;
      }
      const p = rivers[id].pts, o = list[e + 1] * STRIDE, q = o + STRIDE;
      const vx = p[q] - p[o], vz = p[q + 1] - p[o + 1], len2 = vx * vx + vz * vz;
      let t = len2 > 0 ? ((x - p[o]) * vx + (z - p[o + 1]) * vz) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = p[o] + vx * t - x, dz = p[o + 1] + vz * t - z, d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; bs = p[o + 2] + (p[q + 2] - p[o + 2]) * t; bw = p[o + 3] + (p[q + 3] - p[o + 3]) * t; }
    }
    return count;
  }

  /** The rivers on the height h at a point: the bed under the water, the bank, the valley and the levee. */
  function carve(x, z, h) {
    if (cfg.riverChance <= 0) return h;
    const n = nearest(x, z);
    if (!n) return h;
    let wet = Infinity, cap = Infinity, floor = -Infinity;
    for (let k = 0; k < n; k++) {
      const o = k * 4, d = near[o + 1], S = Math.floor(near[o + 2]), hw = near[o + 3];
      if (d < hw) {
        const u = d / hw, bed = S - 1 - 1.5 * (1 - u * u);   // 1 m under the surface at the edge, 2.5 m in the middle
        if (bed < wet) wet = bed;
        continue;
      }
      const out = d - hw - RIVER_BANK;
      if (out >= RIVER_REACH) continue;
      const c = S + 1 + (out > 0 ? out * VALLEY_SLOPE : 0);
      if (c < cap) cap = c;
      if (S > 1) {
        const f = S + 1 - (out > LEVEE ? (out - LEVEE) * LEVEE_FALL : 0);
        if (f > floor) floor = f;
      }
    }
    if (wet < Infinity) return h < wet ? h : wet;
    if (h > cap) h = cap;
    if (h < floor) h = floor;
    return h;
  }

  /** The water level of the river a point is in (its water, not the bank), or null. */
  function surfaceAt(x, z) {
    if (cfg.riverChance <= 0) return null;
    const n = nearest(x, z);
    let s = -Infinity;
    for (let k = 0; k < n; k++) {
      const o = k * 4;
      if (near[o + 1] < near[o + 3]) { const S = Math.floor(near[o + 2]); if (S > s) s = S; }
    }
    return s === -Infinity ? null : s;
  }

  /**
   * The water level of a river whose water comes within `extra` metres of a point, or null (for the coarse view
   * meshes: there the corners are far apart, and the ground next to a river is drawn under its water, so the water does
   * not break up into dashes between them).
   */
  function surfaceNear(x, z, extra) {
    if (cfg.riverChance <= 0) return null;
    const n = nearest(x, z);
    let s = -Infinity;
    for (let k = 0; k < n; k++) {
      const o = k * 4;
      if (near[o + 1] < near[o + 3] + extra) { const S = Math.floor(near[o + 2]); if (S > s) s = S; }
    }
    return s === -Infinity ? null : s;
  }

  /** Whether any river's water or bank comes closer to a point than r metres. */
  function within(x, z, r) {
    if (cfg.riverChance <= 0) return false;
    const { rivers } = get();
    for (const rv of rivers) {
      if (x < rv.x0 - r - 20 || x > rv.x1 + r + 20 || z < rv.z0 - r - 20 || z > rv.z1 + r + 20) continue;
      const p = rv.pts;
      for (let k = 0; k < p.length; k += STRIDE) {
        const dx = p[k] - x, dz = p[k + 1] - z, R = r + p[k + 3] + RIVER_BANK;
        if (dx * dx + dz * dz < R * R) return true;
      }
    }
    return false;
  }

  /** The rivers whose polyline (with its reach) touches a box. @returns {River[]} */
  function riversIn(x0, z0, x1, z1) {
    if (cfg.riverChance <= 0) return [];
    const R = MAX_WATER / 2 + RIVER_BANK + RIVER_REACH;
    return get().rivers.filter((r) => r.x0 - R < x1 && r.x1 + R > x0 && r.z0 - R < z1 && r.z1 + R > z0);
  }

  return { carve, surfaceAt, surfaceNear, within, riversIn, all: () => (cfg.riverChance <= 0 ? [] : get().rivers), STRIDE };
}

const tileKey = (tx, tz) => (tx + 32768) * 65536 + (tz + 32768);

/** One Chaikin step on a polyline of STRIDE values per point; the ends stay. */
function chaikin(p) {
  const n = p.length / STRIDE, out = new Float64Array((2 * (n - 1) + 2) * STRIDE);
  let w = 0;
  for (let c = 0; c < STRIDE; c++) out[c] = p[c];
  w = STRIDE;
  for (let k = 0; k + 1 < n; k++) {
    const o = k * STRIDE, q = o + STRIDE;
    for (let c = 0; c < STRIDE; c++) out[w + c] = p[o + c] * 0.75 + p[q + c] * 0.25;
    w += STRIDE;
    for (let c = 0; c < STRIDE; c++) out[w + c] = p[o + c] * 0.25 + p[q + c] * 0.75;
    w += STRIDE;
  }
  for (let c = 0; c < STRIDE; c++) out[w + c] = p[(n - 1) * STRIDE + c];
  return out;
}

/** Min-heap of node ids by key (ties: the smaller id first), on typed arrays. */
class FloodHeap {
  constructor(cap) { this.keys = new Float64Array(cap); this.ids = new Int32Array(cap); this.size = 0; }
  less(i, j) { const a = this.keys[i], b = this.keys[j]; return a < b || (a === b && this.ids[i] < this.ids[j]); }
  swap(i, j) {
    const k = this.keys[i]; this.keys[i] = this.keys[j]; this.keys[j] = k;
    const d = this.ids[i]; this.ids[i] = this.ids[j]; this.ids[j] = d;
  }
  push(key, id) {
    let i = this.size++;
    this.keys[i] = key; this.ids[i] = id;
    while (i > 0) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; this.swap(i, p); i = p; }
  }
  topKey() { return this.keys[0]; }
  pop() {
    const top = this.ids[0];
    this.size--;
    if (this.size > 0) {
      this.keys[0] = this.keys[this.size]; this.ids[0] = this.ids[this.size];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < this.size && this.less(l, m)) m = l;
        if (r < this.size && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m); i = m;
      }
    }
    return top;
  }
}
