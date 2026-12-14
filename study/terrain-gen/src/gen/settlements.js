// @ts-check
// Settlements and their roads on the terrain (plans/map-generation-plan.md 4.3). Taken over from the game's
// game/src/sim/settlements.js (spec/buildings-and-tech-tree.md#települések-és-utak): the same regions (one settlement
// at most per 1 000 m), the same models and weights, the same road ports, the same A* over (cell, direction, straight
// run) with 5 m tiles, no diagonals and RUN straight tiles between turns. What changes for the terrain:
// - no hills and mountains as models (the terrain makes them, 4.2) and no big forests yet (vegetation, 4.4);
// - a settlement tries several positions in its region and takes the flattest dry one, the coast attracts it; under it
//   the ground is levelled (a pad at the average level, with a soft edge: world.js);
// - a road may not go on water, on a cliff, or on a cell steeper than one level (20%, decision 2026-12-14); every
//   sloping cell costs extra, so the A* looks for gentle ways (passes, valleys);
// - a road whose search fails within the wider boxes is left out (counted in `failed`); bridges come with the rivers.
// Deterministic like the rest of src/gen/ (only the allowed operations).
import footprints from '../../../../game/src/config/footprints.js';
import { rng } from './noise.js';
import { CELL } from './terrain.js';

/** Region side in cells (1 000 m). One settlement at most per region. */
export const REGION = 200;
/** Minimum distance between two settlements, in cells (500 m), edge to edge. */
export const MIN_GAP_CELLS = 100;
/** Straight tiles required between two turns of a road (away from the ports). */
export const RUN = 10;
/** Near a port (Chebyshev distance in cells) the road may turn after any number of tiles. */
export const NEAR = 8;
/** The soft edge of a settlement's levelled pad, in cells. */
export const PAD_EDGE = 10;
const START_CLEAR = 40;
const ROAD_CLEAR = 12;
const ROUTE_MARGIN = 30, ROUTE_MARGIN_WIDE = 48, ROUTE_MARGIN_FAR = 110;
const SPAWN_CHANCE = 0.8;
const LINK_CHANCE = 0.9;
/** Positions tried per region (the flattest dry one wins). */
const SITE_TRIES = 14;
/** Extra A* cost of a sloping road cell (one level between its corners) and of a turn. */
const SLOPE_COST = 2, TURN_COST = 2;
const H_WEIGHT = 2.5;
const WEIGHTS = {
  'village-50-a': 3, 'village-50-b': 3, 'village-100-a': 2, 'village-100-b': 2,
  'town-50-a': 1.6, 'town-50-b': 1.6, 'town-100-a': 1.2, 'town-100-b': 1.2,
  'city-300-a': 0.35, 'city-300-b': 0.35,
};

export const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
export const dirOf = (dx, dz) => (dz < 0 ? 0 : dx > 0 ? 1 : dz > 0 ? 2 : 3);
const dist2 = (x, z) => x * x + z * z;
const TURN_COS = [1, 0, -1, -0];
const TURN_SIN = [-0, -1, -0, 1];
/** Rotates a centre-relative vector by r quarter turns, exactly as the game turns the model (yawOf). */
export function turn(x, z, r) {
  const q = (((r ?? 0) % 4) + 4) % 4, c = TURN_COS[q], s = TURN_SIN[q];
  return { x: x * c + z * s, z: -x * s + z * c };
}

const CANON = { 'road-straight': 0b0101, 'road-curve': 0b0110, 'road-t': 0b1110, 'road-cross': 0b1111, 'road-end': 0b0100 };
/** Road piece and quarter turns for every connection mask. @type {Record<number, { slug: string, r: number }>} */
export const ROAD_TILE = {};
for (const [slug, mask] of Object.entries(CANON)) {
  for (let r = 0; r < 4; r++) {
    let m = 0;
    for (let d = 0; d < 4; d++) {
      if (!(mask & (1 << d))) continue;
      const v = turn(DX[d], DZ[d], r);
      m |= 1 << dirOf(v.x, v.z);
    }
    if (!(m in ROAD_TILE)) ROAD_TILE[m] = { slug, r };
  }
}

const hash = (seed, x, z, salt) => (Math.imul(seed ^ salt, 73856093) ^ Math.imul(x, 19349663) ^ Math.imul(z, 83492791)) >>> 0;

/**
 * @typedef {{ i: number, j: number, dir: number, x: number, z: number }} Port
 * @typedef {{ id: string, slug: string, i: number, j: number, w: number, d: number, r: number, rx: number, rz: number,
 *   ports: Port[], pad: number }} Settlement   pad: the level of its levelled ground
 * @typedef {{ id: string, a: Settlement, b: Settlement, pa: Port, pb: Port, path: { i: number, j: number }[] }} Link
 */

export class SettlementMap {
  /**
   * @param {number} seed
   * @param {{ levelAt: (i: number, j: number) => number }} ground the terrain before the pads
   * @param {{ i: number, j: number }[]} homes
   * @param {(i: number, j: number) => number} [worldLevel] the terrain with the pads (for the roads)
   */
  constructor(seed, ground, homes, worldLevel) {
    this.seed = seed;
    this.ground = ground;
    this.homes = homes;
    this.worldLevel = worldLevel ?? ((i, j) => ground.levelAt(i, j));
    /** @type {Map<string, Settlement | null>} */
    this.regions = new Map();
    /** @type {Map<string, Link | null>} */
    this.links = new Map();
    /** road cells: "i,j" -> connection mask */
    this.roads = new Map();
    this.roadChunks = new Map();
    this.failed = 0;
    /** @type {Link[]} */
    this.paths = [];
  }

  /** The settlement of a region, or null. @returns {Settlement | null} */
  region(rx, rz) {
    const key = `${rx},${rz}`;
    if (this.regions.has(key)) return /** @type {Settlement | null} */ (this.regions.get(key));
    let s = null;
    const r = rng(hash(this.seed, rx, rz, 0x5e771e));
    if (r() < SPAWN_CHANCE) {
      const total = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
      let pick = r() * total, slug = 'village-50-a';
      for (const [k, w] of Object.entries(WEIGHTS)) { pick -= w; if (pick <= 0) { slug = k; break; } }
      const def = footprints.models[slug];
      const rot = Math.floor(r() * 4);
      const w = rot % 2 ? def.d : def.w, d = rot % 2 ? def.w : def.d;
      const inset = MIN_GAP_CELLS / 2;
      const spanI = REGION - 2 * inset - w, spanJ = REGION - 2 * inset - d;
      if (spanI >= 0 && spanJ >= 0) {
        let best = null;
        for (let k = 0; k < SITE_TRIES; k++) {
          const i = rx * REGION + inset + Math.floor(r() * (spanI + 1));
          const j = rz * REGION + inset + Math.floor(r() * (spanJ + 1));
          const nearStart = this.homes.some((h) => i < h.i + START_CLEAR && i + w > h.i - START_CLEAR && j < h.j + START_CLEAR && j + d > h.j - START_CLEAR);
          if (nearStart) continue;
          const site = this.site(i, j, w, d);
          if (site && (!best || site.score < best.score)) best = { i, j, ...site };
        }
        if (best) s = { id: `s${key}`, slug, i: best.i, j: best.j, w, d, r: rot, rx, rz, ports: this.portsOf(slug, best.i, best.j, w, d, rot), pad: best.pad };
      }
    }
    this.regions.set(key, s);
    return s;
  }

  /**
   * How good a spot is for a settlement (smaller is better), or null if it cannot go there: water, a cliff, or more
   * than a quarter of its shorter side (in levels, at least 3) between its highest and lowest corner.
   */
  site(i, j, w, d) {
    const step = Math.max(1, Math.floor(Math.min(w, d) / 4));   // a 5 × 5 sample of the footprint's corners
    let min = Infinity, max = -Infinity, sum = 0, n = 0;
    for (let a = 0; a <= w; a += step) for (let b = 0; b <= d; b += step) {
      const v = this.ground.levelAt(i + a, j + b);
      if (v <= 0) return null;
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v; n++;
    }
    const limit = Math.max(3, Math.floor(Math.min(w, d) / 4));
    if (max - min > limit) return null;
    // the coast attracts settlements: sea within about 600 m of the edge
    let coast = 0;
    for (const [ox, oz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const ci = i + w / 2 + ox * (w / 2 + 120), cj = j + d / 2 + oz * (d / 2 + 120);
      if (this.ground.levelAt(Math.floor(ci), Math.floor(cj)) <= 0) coast = 1;
    }
    const pad = Math.max(1, Math.floor(sum / n + 0.5));
    return { score: (max - min) / limit - coast * 0.6, pad };
  }

  portsOf(slug, i, j, w, d, rot) {
    const cx = (i + w / 2) * CELL, cz = (j + d / 2) * CELL;
    return (footprints.ports[slug] ?? []).map((p) => {
      const pos = turn(p.x, p.z, rot), dir = turn(p.dx, p.dz, rot);
      return {
        i: Math.floor((cx + pos.x + dir.x * CELL / 2) / CELL),
        j: Math.floor((cz + pos.z + dir.z * CELL / 2) / CELL),
        dir: dirOf(dir.x, dir.z),
        x: cx + pos.x, z: cz + pos.z,
      };
    });
  }

  /** Settlements overlapping a cell rectangle. @returns {Settlement[]} */
  settlementsIn(i, j, w, d) {
    const out = [];
    for (let rx = Math.floor(i / REGION); rx <= Math.floor((i + w - 1) / REGION); rx++) {
      for (let rz = Math.floor(j / REGION); rz <= Math.floor((j + d - 1) / REGION); rz++) {
        const s = this.region(rx, rz);
        if (s && i < s.i + s.w && s.i < i + w && j < s.j + s.d && s.j < j + d) out.push(s);
      }
    }
    return out;
  }

  // ---------- roads ----------
  /** Neighbour joined by a road towards +x (axis 0) or +z (axis 1): the next region with a settlement, 1 or 2 away. */
  neighbour(rx, rz, axis) {
    if ((hash(this.seed, rx, rz, axis ? 0x50a7 : 0xea57) % 1000) / 1000 >= LINK_CHANCE) return null;
    for (let k = 1; k <= 2; k++) {
      const s = axis ? this.region(rx, rz + k) : this.region(rx + k, rz);
      if (s) return s;
    }
    return null;
  }

  /** Routes every road that may cross the cell rectangle, up to `budgetMs` (returns false if some are left). */
  ensureArea(i, j, w, d, budgetMs = Infinity) {
    const t0 = performance.now();
    const rx0 = Math.floor(i / REGION) - 2, rx1 = Math.floor((i + w - 1) / REGION) + 1;
    const rz0 = Math.floor(j / REGION) - 2, rz1 = Math.floor((j + d - 1) / REGION) + 1;
    for (let rx = rx0; rx <= rx1; rx++) {
      for (let rz = rz0; rz <= rz1; rz++) {
        if (!this.region(rx, rz)) continue;
        for (const axis of [0, 1]) {
          if (this.links.has(`${rx},${rz},${axis}`)) continue;
          if (performance.now() - t0 > budgetMs) return false;
          this.link(rx, rz, axis);
        }
      }
    }
    return true;
  }

  /** @returns {Link | null} */
  link(rx, rz, axis) {
    const key = `${rx},${rz},${axis}`;
    if (this.links.has(key)) return /** @type {Link | null} */ (this.links.get(key));
    const a = this.region(rx, rz);
    const b = a && this.neighbour(rx, rz, axis);
    const pair = b ? this.portPair(a, b) : null;
    if (!a || !b || !pair) { this.links.set(key, null); return null; }
    const [pa, pb] = pair;
    // the game's long straight runs first (with a small search budget: on hilly ground they rarely fit), then free turns
    const path = this.route(pa, pb, RUN, ROUTE_MARGIN, 40000) ?? this.route(pa, pb, RUN, ROUTE_MARGIN_WIDE, 40000)
      ?? this.route(pa, pb, 1, ROUTE_MARGIN_WIDE) ?? this.route(pa, pb, 1, ROUTE_MARGIN_FAR);
    let link = null;
    if (path) { link = { id: key, a, b, pa, pb, path }; this.addRoad(link); } else this.failed++;
    this.links.set(key, link);
    return link;
  }

  portPair(a, b) {
    let best = null, bestScore = Infinity;
    for (const pa of a.ports) {
      for (const pb of b.ports) {
        const vx = pb.i - pa.i, vz = pb.j - pa.j, len = Math.sqrt(dist2(vx, vz)) || 1;
        const face = DX[pa.dir] * vx / len + DZ[pa.dir] * vz / len - DX[pb.dir] * vx / len - DZ[pb.dir] * vz / len;
        const score = Math.abs(vx) + Math.abs(vz) - 40 * face;
        if (score < bestScore) { bestScore = score; best = [pa, pb]; }
      }
    }
    return best;
  }

  /**
   * A* over (cell, direction, straight run), as in the game. Walls: settlements, the start areas, water, cliffs and
   * cells steeper than one level; a sloping cell costs SLOPE_COST more. Other roads may be crossed.
   * @returns {{ i: number, j: number }[] | null}
   */
  route(pa, pb, run, margin = ROUTE_MARGIN, maxExpanded = 600000) {
    const i0 = Math.min(pa.i, pb.i) - margin, j0 = Math.min(pa.j, pb.j) - margin;
    const W = Math.max(pa.i, pb.i) + margin - i0 + 1, D = Math.max(pa.j, pb.j) + margin - j0 + 1;
    // corner levels of the box, then every cell's state: 0 flat, 1 sloping (one level), 2 wall
    const L = new Int16Array((W + 1) * (D + 1));
    for (let a = 0; a <= W; a++) for (let b = 0; b <= D; b++) L[a * (D + 1) + b] = this.worldLevel(i0 + a, j0 + b);
    const cellState = new Uint8Array(W * D);
    for (let a = 0; a < W; a++) for (let b = 0; b < D; b++) {
      const c00 = L[a * (D + 1) + b], c10 = L[(a + 1) * (D + 1) + b], c01 = L[a * (D + 1) + b + 1], c11 = L[(a + 1) * (D + 1) + b + 1];
      const lo = Math.min(c00, c10, c01, c11), hi = Math.max(c00, c10, c01, c11);
      cellState[a * D + b] = lo <= 0 || hi - lo > 1 ? 2 : hi > lo ? 1 : 0;
    }
    for (const s of this.settlementsIn(i0, j0, W, D)) {
      for (let x = Math.max(s.i, i0); x < Math.min(s.i + s.w, i0 + W); x++) {
        for (let z = Math.max(s.j, j0); z < Math.min(s.j + s.d, j0 + D); z++) cellState[(x - i0) * D + (z - j0)] = 2;
      }
    }
    for (const h of this.homes) {
      for (let x = h.i - ROAD_CLEAR; x <= h.i + ROAD_CLEAR; x++) {
        for (let z = h.j - ROAD_CLEAR; z <= h.j + ROAD_CLEAR; z++) {
          const li = x - i0, lj = z - j0;
          if (li >= 0 && li < W && lj >= 0 && lj < D) cellState[li * D + lj] = 2;
        }
      }
    }
    // the ports themselves stay open (the road has to leave the settlement)
    for (const p of [pa, pb]) { const li = p.i - i0, lj = p.j - j0; if (cellState[li * D + lj] === 2) cellState[li * D + lj] = 1; }
    const R = Math.max(1, run);
    const N = W * D * 4 * R;
    if (N > 12e6) return null;
    const g = new Float32Array(N).fill(Infinity);
    const parent = new Int32Array(N).fill(-1);
    const sid = (li, lj, dir, k) => ((li * D + lj) * 4 + dir) * R + (k - 1);
    const near = (ci, cj) => Math.max(Math.abs(ci - pa.i), Math.abs(cj - pa.j)) <= NEAR
      || Math.max(Math.abs(ci - pb.i), Math.abs(cj - pb.j)) <= NEAR;
    // weighted A* (the slope costs make the plain estimate weak): much faster, the road is at most 2.5 × the best
    const hEst = (ci, cj) => (Math.abs(ci - pb.i) + Math.abs(cj - pb.j)) * H_WEIGHT;
    const heap = new Heap();
    const start = sid(pa.i - i0, pa.j - j0, pa.dir, R);
    g[start] = 0;
    heap.push(start, hEst(pa.i, pa.j), 0);
    let expanded = 0, goal = -1;
    while (heap.size) {
      const cur = heap.pop();
      const k = (cur % R) + 1, dir = Math.floor(cur / R) % 4, cell = Math.floor(cur / R / 4);
      const li = Math.floor(cell / D), lj = cell % D, ci = li + i0, cj = lj + j0;
      if (ci === pb.i && cj === pb.j) { goal = cur; break; }
      if (++expanded > maxExpanded) return null;
      const gc = g[cur];
      const canTurn = k >= R || near(ci, cj);
      for (let t = 0; t < 3; t++) {
        const nd = t === 0 ? dir : t === 1 ? (dir + 1) % 4 : (dir + 3) % 4;
        if (nd !== dir && !canTurn) continue;
        const ni = li + DX[nd], nj = lj + DZ[nd];
        if (ni < 0 || nj < 0 || ni >= W || nj >= D) continue;
        const st = cellState[ni * D + nj];
        if (st === 2) continue;
        const nk = nd === dir ? Math.min(k + 1, R) : 1;
        const ns = sid(ni, nj, nd, nk);
        const ng = gc + 1 + (nd === dir ? 0 : TURN_COST) + st * SLOPE_COST;
        if (ng >= g[ns]) continue;
        g[ns] = ng;
        parent[ns] = cur;
        heap.push(ns, ng + hEst(ni + i0, nj + j0), ng);
      }
    }
    if (goal < 0) return null;
    const path = [];
    for (let s = goal; s >= 0; s = parent[s]) {
      const cell = Math.floor(s / R / 4);
      path.push({ i: Math.floor(cell / D) + i0, j: (cell % D) + j0 });
    }
    return path.reverse();
  }

  /** @param {Link} link */
  addRoad(link) {
    const { path, pa, pb } = link;
    this.paths.push(link);
    const set = (c, dir) => {
      const key = `${c.i},${c.j}`;
      if (!this.roads.has(key)) {
        this.roads.set(key, 0);
        const ck = `${Math.floor(c.i / 16)},${Math.floor(c.j / 16)}`;
        if (!this.roadChunks.has(ck)) this.roadChunks.set(ck, []);
        this.roadChunks.get(ck).push(key);
      }
      this.roads.set(key, /** @type {number} */ (this.roads.get(key)) | (1 << dir));
    };
    set(path[0], (pa.dir + 2) % 4);
    set(path[path.length - 1], (pb.dir + 2) % 4);
    for (let k = 0; k + 1 < path.length; k++) {
      const a = path[k], b = path[k + 1];
      const d = dirOf(b.i - a.i, b.j - a.j);
      set(a, d);
      set(b, (d + 2) % 4);
    }
  }

  /** Road cells already routed in a cell rectangle. @returns {{ i: number, j: number, mask: number }[]} */
  roadsIn(i, j, w, d) {
    const out = [];
    for (let cx = Math.floor(i / 16); cx <= Math.floor((i + w - 1) / 16); cx++) {
      for (let cz = Math.floor(j / 16); cz <= Math.floor((j + d - 1) / 16); cz++) {
        for (const key of this.roadChunks.get(`${cx},${cz}`) ?? []) {
          const [ci, cj] = key.split(',').map(Number);
          if (ci >= i && ci < i + w && cj >= j && cj < j + d) out.push({ i: ci, j: cj, mask: /** @type {number} */ (this.roads.get(key)) });
        }
      }
    }
    return out;
  }
}

/**
 * Binary min-heap of state ids, ordered as the game's Heap (smaller f first; ties go to the larger g), on growable
 * typed arrays without temporary arrays (the game's destructuring swap was most of the routing time here).
 */
export class Heap {
  constructor() { this.n = 0; this.ids = new Int32Array(1024); this.f = new Float64Array(1024); this.g = new Float64Array(1024); }
  get size() { return this.n; }
  grow() {
    const k = this.ids.length * 2;
    const ids = new Int32Array(k), f = new Float64Array(k), g = new Float64Array(k);
    ids.set(this.ids); f.set(this.f); g.set(this.g);
    this.ids = ids; this.f = f; this.g = g;
  }
  push(id, f, g) {
    if (this.n === this.ids.length) this.grow();
    const ids = this.ids, F = this.f, G = this.g;
    let k = this.n++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (!(f < F[p] || (f === F[p] && g > G[p]))) break;
      ids[k] = ids[p]; F[k] = F[p]; G[k] = G[p];
      k = p;
    }
    ids[k] = id; F[k] = f; G[k] = g;
  }
  pop() {
    const ids = this.ids, F = this.f, G = this.g;
    const top = ids[0];
    const n = --this.n;
    if (n === 0) return top;
    const id = ids[n], f = F[n], g = G[n];
    let k = 0;
    for (;;) {
      const l = 2 * k + 1;
      if (l >= n) break;
      let m = l;
      const r = l + 1;
      if (r < n && (F[r] < F[l] || (F[r] === F[l] && G[r] > G[l]))) m = r;
      if (!(F[m] < f || (F[m] === f && G[m] > g))) break;
      ids[k] = ids[m]; F[k] = F[m]; G[k] = G[m];
      k = m;
    }
    ids[k] = id; F[k] = f; G[k] = g;
    return top;
  }
}
