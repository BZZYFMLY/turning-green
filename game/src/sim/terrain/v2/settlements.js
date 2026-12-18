// @ts-check
// Settlements and their roads on the terrain (plans/done/map-generation-plan.md 4.3). Taken over from the game's
// game/src/sim/settlements.js (spec/buildings-and-tech-tree.md#települések-és-utak): the same regions (one settlement
// at most per 1 000 m), the same models and weights, the same road ports, the same A* over (cell, direction, straight
// run) with 5 m tiles, no diagonals and RUN straight tiles between turns. What changes for the terrain:
// - no hills and mountains as models (the terrain makes them, 4.2) and no big forests yet (vegetation, 4.4);
// - a settlement tries several positions in its region and takes the flattest dry one, the coast attracts it; under it
//   the ground is levelled (a pad at the average level, with a soft edge: world.js);
// - a road has its own level on every cell, changing at most one level per cell (20%, decision 2026-12-14); across the
//   slope cuts and embankments (up to CUT_BIG levels) take it, their earthwork costs in the A*, so serpentines come
//   by themselves; no road on water or on a cliff, but over a river on a bridge (straight, with ramps, high enough
//   for the ships);
// - a road whose search fails is left out (counted in `failed`), but every settlement gets on the network: if none of
//   its links found a road, a rescue link goes to the nearest settlement (`rescue`); bridges come with the rivers.
// Deterministic like the rest of src/gen/ (only the allowed operations).
import footprints from '../../../config/footprints.js';
import { rng } from './noise.js';
import { CELL } from './terrain.js';
import { wasmGridRoute, wasmWorldInit, wasmRegion, wasmLink, wasmRescue, wasmAccept, wasmDrain, wasmEnsure, wasmRoadAdd, wasmRoadCount, wasmRoadCorners, wasmRoadsIn } from './wasm.js';

/** Region side in cells (1 000 m). One settlement at most per region. */
export const REGION = 200;
/** Minimum distance between two settlements, in cells (500 m), edge to edge. */
export const MIN_GAP_CELLS = 100;
/** Straight tiles required between two turns of a road (away from the ports). */
export const RUN = 10;
/** Near a port (Chebyshev distance in cells) the road may turn after any number of tiles. */
export const NEAR = 8;
/** The soft edge of a settlement's levelled pad, in cells. */
/** Metres (in lake distance) from a lake's shore line that roads and settlements keep free: its bank and rim. */
export const LAKE_BANK = 40;
export const PAD_EDGE = 10;
/**
 * The start buildings of every home (the game's start, plan 4.3): slug, footprint w × d cells, and the offset of its
 * first cell from the home's cell (floor(x / CELL), floor(z / CELL)). The view places them and
 * registers them in world.buildings (buildings.js), like any building the players put up later.
 */
export const START_BUILDINGS = /** @type {const} */ ([
  { slug: 'oil-pumpjack', w: 1, d: 3, di: 3, dj: -1 },
  { slug: 'warehouse', w: 3, d: 5, di: -5, dj: -2 },
]);
const START_CLEAR = 40;
const ROAD_CLEAR = 12;
const ROUTE_MARGIN = 30, ROUTE_MARGIN_WIDE = 48, ROUTE_MARGIN_FAR = 110, ROUTE_MARGIN_LONG = 300;
const SPAWN_CHANCE = 0.8;
const LINK_CHANCE = 0.9;
/** Positions tried per region (the flattest dry one wins). */
const SITE_TRIES = 14;
/**
 * The A* step costs (plan 4.6: one table, so a new kind of step is a new row, not new code). A step to the next cell
 * costs 1; on top of it:
 * - slope: a sloping road cell (one level between its ends);
 * - turn: a turn;
 * - earth: per earthwork unit (one corner one level off the road level);
 * - bridge: per raised cell of a bridge (its ramps and its deck);
 * - tunnel: per cell under the ground; portal: once per tunnel (its two portals). Tunnels only with cfg.tunnels.
 * The Rust engine gets the same table (terrain-wasm/src/route.rs ROAD_COSTS; npm run check compares the roads).
 */
export const ROAD_COSTS = Object.freeze({ slope: 2, turn: 2, earth: 0.5, bridge: 6, tunnel: 1.5, portal: 40 });
// tunnels (plan 4.6): straight and level through the ground, at least TUNNEL_MIN cells under the ground (more than
// `cut` levels of it over the road on every one), TUNNEL_COVER levels of it at the deepest (a mountain, not a cut),
// at most TUNNEL_MAX cells (1.5 km); never under water, a settlement or out of the playing area (cliffs are fine)
// (its cells under less than PORTAL_COVER levels of ground, cliffs aside, stay on the surface: a cut before the portal)
export const TUNNEL_MIN = 4, TUNNEL_COVER = 12, TUNNEL_MAX = 300, PORTAL_COVER = 5;
const SLOPE_COST = ROAD_COSTS.slope, TURN_COST = ROAD_COSTS.turn, EARTH_COST = ROAD_COSTS.earth;
/**
 * The kind of a road cell (plan 4.6): on the ground, on a bridge, later in a tunnel. The drawing, the traffic and the
 * save read it from the road, they do not work it out from the heights.
 */
export const ROAD_KIND = Object.freeze({ surface: 0, bridge: 1, tunnel: 2 });
const CLIFF_SPAN = 4;            // a cell with more than this between its corners is a cliff: no road (plan 4.5)
const CUT_SMALL = 1, CUT_BIG = 4;   // the road may lie this many levels below / above the cell's centre level
const CUT_DEEP = 8, CLIFF_DEEP = 16; // the last chance of a settlement: a cut up to 8 m deep, through rock bands
const H_WEIGHT = 2.5;
// bridges (plans/done/map-generation-plan.md 4.2, 6.1): a road crosses a river straight, in one step of the A*: a ramp up
// over at most RAMP_MAX free cells (one level per cell), the deck flat over the river cells (wall 2 in grid(), at most
// BRIDGE_MAX) at least BRIDGE_CLEAR levels over the highest water, so ships pass under it (about 6 m under the beam),
// then a ramp down to the first cell where the road may lie again; BRIDGE_COST per raised cell
export const BRIDGE_MAX = 60, BRIDGE_COST = ROAD_COSTS.bridge, BRIDGE_CLEAR = 7, RAMP_MAX = 12;
/** The levels a ramp has climbed s cells from its foot, one level per g cells (the first at once): ceil(s / g). */
export const rampUp = (s, g) => Math.floor((s + g - 1) / g);
/**
 * The steepest road (cfg.roadMaxGrade, in %: 5..35; plan 4.3): a leaky bucket in quarter levels. A step of |dl| levels
 * puts 4·|dl| in it (at most `C` there), every cell lets `rate` = grade / 5 out; a state carries what is left in it
 * (0..E-1). So a road climbs `rate` quarter levels per cell on average (20 %: one level per cell, 35 %: 2-2-2-1 levels
 * over 4 cells), at most `m` levels in one cell (2 above 20 %). The bridges' ramps: one level per `g` cells (never
 * steeper than the grade, at most 20 %). At 20 % the bucket is always empty (E = 1): the roads of before.
 * @param {number} grade
 */
export function gradeRule(grade) {
  const rate = Math.max(1, Math.round(grade / 5)), m = Math.ceil(rate / 4), C = 4 * (m - 1) + rate + 3, g = Math.ceil(4 / rate);
  let E = 1;
  for (let grew = true; grew;) {
    grew = false;
    for (let e = 0; e < E; e++) for (let dl = 0; dl <= m; dl++) {
      const d = e + 4 * dl;
      if (d <= C && d - rate + 1 > E) { E = d - rate + 1; grew = true; }
    }
  }
  return { rate, m, C, E, g };
}
/** What is left in the bucket (gradeRule) after a ramp of v cells, one level per g cells, from an empty one. */
export function rampDebt(v, g, rate) {
  let e = 0;
  for (let s = 1; s <= v; s++) e = Math.max(0, e + ((s - 1) % g === 0 ? 4 : 0) - rate);
  return e;
}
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
 * @typedef {{ id: string, a: Settlement, b: Settlement, pa: Port, pb: Port, path: RoadCell[] }} Link
 * @typedef {{ i: number, j: number, level: number, kind?: number }} RoadCell  kind: ROAD_KIND (missing: surface)
 */

export class SettlementMap {
  /**
   * @param {number} seed
   * @param {any} ground the terrain before the pads (terrain.js: levelAt, lakesIn, isWater, rivers, engine, ...)
   * @param {{ i: number, j: number }[]} homes
   * @param {(i: number, j: number) => number} [worldLevel] the terrain with the pads (for the roads)
   * @param {any} [worldLevels] the boxes of world levels at once (world.js levelsIn)
   */
  constructor(seed, ground, homes, worldLevel, worldLevels) {
    this.seed = seed;
    /** @type {any} the shared-queue state of ensureQueued */
    this.queued = null;
    this.ground = ground;
    this.homes = homes;
    this.worldLevel = worldLevel ?? ((i, j) => ground.levelAt(i, j));
    /** the levels of a box of corners at once ((w + 1) × (d + 1), row by row), if the world offers it */
    this.worldLevels = worldLevels ?? null;
    // the playing area in cells (terrain rules.area): settlements and roads only inside it (decision 2026-12-14)
    const A = ground.rules?.area;
    this.area = A ? { i0: Math.ceil(A.x0 / CELL), j0: Math.ceil(A.z0 / CELL), i1: Math.floor(A.x1 / CELL), j1: Math.floor(A.z1 / CELL) }
      : { i0: -Infinity, j0: -Infinity, i1: Infinity, j1: Infinity };
    /** @type {Map<string, Settlement | null>} */
    this.regions = new Map();
    /** @type {Map<string, Link | null>} */
    this.links = new Map();
    /** road cells: "i,j" -> connection mask */
    this.roads = new Map();
    this.roadChunks = new Map();
    this.failed = 0;
    /** settlements no road could reach, not even the rescue link (an island: bridges come later) */
    this.isolated = 0;
    /** road cells: "i,j" -> the road's level there (the first road to a cell sets it) */
    this.roadLevel = new Map();
    /** road cells: "i,j" -> its ROAD_KIND (the first road to a cell sets it, like the level) */
    this.roadKind = new Map();
    /** @type {Link[]} */
    this.paths = [];
    /** the links decided here, in order (for the route workers: what to post back) */
    this.log = [];
    // the Rust engine places the settlements and routes the links itself (terrain-wasm/src/world.rs, the same steps):
    // this map keeps a copy of what it decided, so everything that reads it works the same
    this.wasm = ground.engine === 'wasm' ? ground.wasmHandle : null;
    if (this.wasm !== null) {
      const models = Object.entries(WEIGHTS).map(([slug, weight]) => ({ ...footprints.models[slug], weight, ports: footprints.ports[slug] ?? [] }));
      const big = 1e9, a = this.area;
      wasmWorldInit(this.wasm, models, homes, { i0: Math.max(-big, a.i0), j0: Math.max(-big, a.j0), i1: Math.min(big, a.i1), j1: Math.min(big, a.j1) });
      // the road cells live in Rust too (addRoad, roadCorners, roadsIn): here only their count
      const h = this.wasm;
      this.roads = /** @type {any} */ ({ get size() { return wasmRoadCount(h); } });
    }
  }

  /** The Rust engine's settlement of a region, as this map keeps it. */
  wasmRegion(rx, rz) {
    const r = wasmRegion(this.wasm, rx, rz);
    if (!r) return null;
    const slug = Object.keys(WEIGHTS)[r.m];
    return { id: `s${rx},${rz}`, slug, i: r.i, j: r.j, w: r.w, d: r.d, r: r.r, rx, rz, ports: this.portsOf(slug, r.i, r.j, r.w, r.d, r.r), pad: r.pad };
  }

  /** What the Rust engine decided since the last call: kept here as link() and rescue() would keep it. */
  wasmDrain() {
    for (const e of wasmDrain(this.wasm)) {
      const id = e.axis === 2 ? `${e.rx},${e.rz},r` : `${e.rx},${e.rz},${e.axis}`;
      let link = null;
      if (e.path) {
        const a = /** @type {Settlement} */ (this.region(e.a[0], e.a[1])), b = /** @type {Settlement} */ (this.region(e.b[0], e.b[1]));
        link = { id, a, b, pa: a.ports[e.pa], pb: b.ports[e.pb], path: e.path };
        this.addRoad(link);
      }
      this.links.set(id, link);
      if (e.axis === 2) { if (e.flag) this.isolated++; this.log.push({ id, link, isolated: e.flag }); }
      else { if (e.flag) this.failed++; this.log.push({ id, link, failed: e.flag }); }
    }
  }

  /** The settlement of a region, or null. @returns {Settlement | null} */
  region(rx, rz) {
    const key = `${rx},${rz}`;
    if (this.regions.has(key)) return /** @type {Settlement | null} */ (this.regions.get(key));
    if (this.wasm !== null) { const w = this.wasmRegion(rx, rz); this.regions.set(key, w); return w; }
    let s = null;
    const A = this.area;
    if ((rx + 1) * REGION <= A.i0 || rx * REGION >= A.i1 || (rz + 1) * REGION <= A.j0 || rz * REGION >= A.j1) {
      this.regions.set(key, null);   // outside the playing area: nothing is generated there
      return null;
    }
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
          if (i < A.i0 || j < A.j0 || i + w > A.i1 || j + d > A.j1) continue;   // the whole footprint in the area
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
    // not on a lake's bank: the pad and its blend (PAD_EDGE) keep out of the lake and its kept-free bank
    if (this.ground.lakesIn) {
      const m = (PAD_EDGE + 2) * CELL;
      for (const l of this.ground.lakesIn(i * CELL - m, j * CELL - m, (i + w) * CELL + m, (j + d) * CELL + m)) {
        for (let a = -PAD_EDGE - 2; a <= w + PAD_EDGE + 2; a += 3) for (let b = -PAD_EDGE - 2; b <= d + PAD_EDGE + 2; b += 3) {
          if ((this.ground.lakeS(l, (i + a) * CELL, (j + b) * CELL) - 1) * l.r < LAKE_BANK) return null;
        }
      }
    }
    let min = Infinity, max = -Infinity, sum = 0, n = 0;
    for (let a = 0; a <= w; a += step) for (let b = 0; b <= d; b += step) {
      const v = this.ground.levelAt(i + a, j + b);
      if (this.ground.isWater ? this.ground.isWater(i + a, j + b, v) : v <= 0) return null;   // sea or lake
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
  /**
   * @param {Int32Array | null} [queue] shared by the route workers (a SharedArrayBuffer): instead of every parts-th
   *   region, each worker takes the next region nobody took yet (queue[0]: the links, queue[1]: the rescues, queue[2]:
   *   the regions whose links are done), so a worker that got the long searches does not hold back the rest. Every
   *   worker must use the same order (the same focus).
   */
  ensureArea(i, j, w, d, budgetMs = Infinity, focus = null, part = 0, parts = 1, queue = null) {
    // the Rust engine: the same order, parts and phases in world.rs (ensure_area); kept here what it decided
    if (this.wasm !== null) {
      const r = wasmEnsure(this.wasm, i, j, w, d, budgetMs, focus, part, parts, queue);
      this.wasmDrain();
      this.progress = r.progress;
      this.waiting = r.waiting;
      return r.done;
    }
    const t0 = performance.now();   // det-ok: only the routing budget (stops early, the next call goes on)
    // only the part inside the playing area
    const A = this.area;
    const ci0 = Math.max(i, A.i0), cj0 = Math.max(j, A.j0), ci1 = Math.min(i + w, A.i1), cj1 = Math.min(j + d, A.j1);
    if (ci1 <= ci0 || cj1 <= cj0) return true;
    i = ci0; j = cj0; w = ci1 - ci0; d = cj1 - cj0;
    const rx0 = Math.floor(i / REGION) - 2, rx1 = Math.floor((i + w - 1) / REGION) + 1;
    const rz0 = Math.floor(j / REGION) - 2, rz1 = Math.floor((j + d - 1) / REGION) + 1;
    // the regions from the focus (the camera; default the middle of the area) outwards, so the roads near the camera
    // come first (the result does not depend on the order: every link is a function of the seed)
    const mx = (focus ? focus.i : i + w / 2) / REGION, mz = (focus ? focus.j : j + d / 2) / REGION, order = [];
    for (let rx = rx0; rx <= rx1; rx++) for (let rz = rz0; rz <= rz1; rz++) order.push([rx, rz, dist2(rx + 0.5 - mx, rz + 0.5 - mz)]);
    order.sort((a, b) => a[2] - b[2]);
    if (queue) return this.ensureQueued(order, rx0, rz0, t0, budgetMs, parts, queue);
    // several route workers share the work: this one takes every parts-th region of the order (part of them)
    const mineOnly = order.filter((_, k) => k % parts === part);
    /** how far: the steps of this part done (the links of every region, then the rescues) and all of them */
    this.progress = { done: 0, total: mineOnly.length * 2 };
    // first the links of every region, then the rescues: a rescue needs the links of the region's neighbours, which
    // by then are known (in the other workers' parts too, posted on by the page)
    for (const [rx, rz] of mineOnly) {
      if (this.region(rx, rz)) {
        for (const axis of [0, 1]) {
          if (this.links.has(`${rx},${rz},${axis}`)) continue;
          if (performance.now() - t0 > budgetMs) return false;   // det-ok: budget
          this.link(rx, rz, axis);
        }
      }
      this.progress.done++;
    }
    for (const [rx, rz] of mineOnly) {
      const s = this.region(rx, rz);
      if (s && rx > rx0 && rz > rz0 && !this.links.has(`${rx},${rz},r`)) {
        if (performance.now() - t0 > budgetMs) return false;   // det-ok: budget
        this.rescue(s);
      }
      this.progress.done++;
    }
    return true;
  }

  /**
   * ensureArea with a shared queue: the regions of the order taken one by one (Atomics.add), the links of all first,
   * then the rescues. A region taken but not finished in this call (the budget ran out) is finished in the next one.
   */
  ensureQueued(order, rx0, rz0, t0, budgetMs, parts, queue) {
    const q = this.queued ??= { phase: 0, claim: -1, done: 0 };
    // (this worker's share of the total, so the page's sum over the workers is the whole)
    this.progress = { done: q.done, total: (order.length * 2) / parts };
    this.waiting = false;
    const rx1 = order.reduce((m, o) => Math.max(m, o[0]), rx0), rz1 = order.reduce((m, o) => Math.max(m, o[1]), rz0);
    for (;;) {
      // the rescues only when every region's links are done (in any worker) and here: otherwise a rescue would search
      // the missing links again (the same roads: only the time is lost); until then this worker waits (waiting)
      if (q.phase === 1 && q.claim < 0 && Atomics.load(queue, 2) < order.length) { this.waiting = true; return false; }
      if (q.claim < 0) q.claim = Atomics.add(queue, q.phase, 1);
      if (q.claim >= order.length) {
        if (q.phase === 1) { q.claim = -1; return true; }
        q.phase = 1; q.claim = -1; continue;
      }
      const [rx, rz] = order[q.claim];
      if (q.phase === 0) {
        if (this.region(rx, rz)) {
          for (const axis of [0, 1]) {
            if (this.links.has(`${rx},${rz},${axis}`)) continue;
            if (performance.now() - t0 > budgetMs) return false;   // det-ok: budget
            this.link(rx, rz, axis);
          }
        }
      } else {
        const s = this.region(rx, rz);
        if (s && rx > rx0 && rz > rz0 && !this.links.has(`${rx},${rz},r`)) {
          // the links it reads, as far as other workers decide them: not here yet (on the way from the page)
          const need = [[rx, rz, 0], [rx, rz, 1], [rx - 1, rz, 0], [rx, rz - 1, 1], [rx - 2, rz, 0], [rx, rz - 2, 1]];
          if (need.some(([x, z, a]) => x >= rx0 && z >= rz0 && x <= rx1 && z <= rz1 && !this.links.has(`${x},${z},${a}`) && this.region(x, z))) { this.waiting = true; return false; }
          if (performance.now() - t0 > budgetMs) return false;   // det-ok: budget
          this.rescue(s);
        }
      }
      if (q.phase === 0) Atomics.add(queue, 2, 1);
      q.claim = -1;
      this.progress.done = ++q.done;
    }
  }

  /**
   * A link decided elsewhere (another route worker): kept so this one does not search it again. Only the parts the
   * search needs (its settlements and path); it is not added to this map's roads.
   * @param {string} id "rx,rz,axis" @param {{ path: { i: number, j: number, level: number }[], pa: any, pb: any } | null} data
   */
  accept(id, data) {
    if (this.links.has(id)) return;
    const [rx, rz, axis] = id.split(',').map(Number);
    if (this.wasm !== null) {
      const a = data && this.region(rx, rz);
      // (the ports by their direction: a relayed link carries only that; Rust needs only the path and the ends)
      const at = (ports, p) => Math.max(0, ports.findIndex((o) => o.dir === p.dir && (p.i === undefined || (o.i === p.i && o.j === p.j))));
      wasmAccept(this.wasm, rx, rz, axis, data && a ? { pa: at(a.ports, data.pa), pb: at(this.neighbour(rx, rz, axis)?.ports ?? [], data.pb), path: data.path } : null);
    }
    if (!data) { this.links.set(id, null); return; }
    const a = this.region(rx, rz), b = a && this.neighbour(rx, rz, axis);
    this.links.set(id, a && b ? { id, a, b, pa: data.pa, pb: data.pb, path: data.path } : null);
  }

  /** @returns {Link | null} */
  link(rx, rz, axis) {
    const key = `${rx},${rz},${axis}`;
    if (this.links.has(key)) return /** @type {Link | null} */ (this.links.get(key));
    if (this.wasm !== null) { wasmLink(this.wasm, rx, rz, axis); this.wasmDrain(); return /** @type {Link | null} */ (this.links.get(key)); }
    const a = this.region(rx, rz);
    const b = a && this.neighbour(rx, rz, axis);
    const pair = b ? this.portPair(a, b) : null;
    if (!a || !b || !pair) { this.links.set(key, null); this.log.push({ id: key, link: null, failed: false }); return null; }
    const [pa, pb] = pair;
    // the game's long straight runs first (with a small search budget: on hilly ground they rarely fit), then free turns
    const path = this.findPath(pa, pb);
    let link = null;
    if (path) { link = { id: key, a, b, pa, pb, path }; this.addRoad(link); } else this.failed++;
    this.links.set(key, link);
    this.log.push({ id: key, link, failed: !link });
    return link;
  }

  /**
   * The road between two ports: the game's long straight runs with little earthwork first (with a small search
   * budget: on hilly ground they rarely fit), then free turns, deeper cuts and embankments, and wider boxes
   * (serpentines on the mountainsides).
   */
  findPath(pa, pb, last = false) {
    // the road on the cells' own level first (no cuts: the small, fast search), cuts and embankments after
    const first = this.route(pa, pb, RUN, ROUTE_MARGIN, 40000, 0);
    if (first) return first;
    // water or cliffs all around: no search helps
    if (!this.reachable(pa, pb, ROUTE_MARGIN_FAR)) return last ? this.longRoute(pa, pb) : null;
    return this.route(pa, pb, RUN, ROUTE_MARGIN_WIDE, 40000, 0)
      ?? this.route(pa, pb, 1, ROUTE_MARGIN_WIDE, 300000, CUT_SMALL)
      ?? this.route(pa, pb, 1, ROUTE_MARGIN_FAR, 500000, CUT_BIG)
      // the long way (over a mountain) only when it is the settlement's last chance to get on the network
      ?? (last ? this.longRoute(pa, pb) : null);
  }

  /**
   * The last chance of a settlement (a remote one, over a mountain): the search without directions in a wide box,
   * with the usual cuts first, then deep ones through the rock bands of the terraced areas. Seconds, but rare.
   */
  longRoute(pa, pb) {
    if (!this.reachable(pa, pb, ROUTE_MARGIN_LONG)) return null;
    return this.route(pa, pb, 1, ROUTE_MARGIN_LONG, 30000000, CUT_BIG, CLIFF_SPAN, true)
      ?? this.route(pa, pb, 1, ROUTE_MARGIN_LONG, 30000000, CUT_DEEP, CLIFF_DEEP, true);
  }

  /**
   * Every settlement is on the road network: if none of its links (its own two and the ones from the regions
   * before it) found a road, it gets one more, to the nearest settlement a road can reach. A function of the seed
   * only, like every link (no order dependence).
   * @param {Settlement} s
   */
  rescue(s) {
    const key = `${s.rx},${s.rz},r`;
    if (this.links.has(key)) return this.links.get(key);
    if (this.wasm !== null) { wasmRescue(this.wasm, s.rx, s.rz); this.wasmDrain(); return this.links.get(key); }
    const mine = [this.link(s.rx, s.rz, 0), this.link(s.rx, s.rz, 1)];
    for (let k = 1; k <= 2; k++) mine.push(this.link(s.rx - k, s.rz, 0), this.link(s.rx, s.rz - k, 1));
    let link = null, isolated = false;
    if (!mine.some((l) => l && (l.a === s || l.b === s))) {
      const others = [];
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const o = (dx || dz) ? this.region(s.rx + dx, s.rz + dz) : null;
        if (o) others.push(o);
      }
      const cx = s.i + s.w / 2, cz = s.j + s.d / 2;
      const d2 = (o) => dist2(o.i + o.w / 2 - cx, o.j + o.d / 2 - cz);
      others.sort((a, b) => d2(a) - d2(b) || (a.id < b.id ? -1 : 1));
      for (const o of others.slice(0, 4)) {
        const pair = this.portPair(s, o);
        const path = pair && this.findPath(pair[0], pair[1], true);
        if (path) { link = { id: key, a: s, b: o, pa: pair[0], pb: pair[1], path }; this.addRoad(link); break; }
      }
      if (!link) { this.isolated++; isolated = true; }
    }
    this.links.set(key, link);
    this.log.push({ id: key, link, isolated });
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
   * The search box around two ports: its corner levels, every cell's centre level and its walls (water, cliffs,
   * settlements, the start areas; the ports stay open).
   */
  /** The search box around two ports and its corner levels. */
  box(pa, pb, margin) {
    const i0 = Math.min(pa.i, pb.i) - margin, j0 = Math.min(pa.j, pb.j) - margin;
    const W = Math.max(pa.i, pb.i) + margin - i0 + 1, D = Math.max(pa.j, pb.j) + margin - j0 + 1;
    let L;
    if (this.worldLevels) L = this.worldLevels(i0, j0, W, D);
    else {
      L = new Int16Array((W + 1) * (D + 1));
      for (let a = 0; a <= W; a++) for (let b = 0; b <= D; b++) L[a * (D + 1) + b] = this.worldLevel(i0 + a, j0 + b);
    }
    return { i0, j0, W, D, L };
  }

  /**
   * The Rust engine: the grid (walls) and the search or the flood fill in WebAssembly, the same rules as grid(),
   * reachable() and route() (terrain-wasm/src/route.rs).
   */
  wasmSearch(mode, pa, pb, margin, cliffSpan, run = 1, cut = 0, noDir = false, maxExpanded = 0) {
    const box = this.box(pa, pb, margin);
    return wasmGridRoute(this.ground.wasmHandle, mode, box, this.settlementsIn(box.i0, box.j0, box.W, box.D), this.homes, this.area, pa, pb,
      { cliffSpan, roadClear: ROAD_CLEAR, lakeBank: LAKE_BANK, run, cut, noDir, maxExpanded, near: NEAR, slope: SLOPE_COST, turn: TURN_COST, earth: EARTH_COST, bridge: BRIDGE_COST, hWeight: H_WEIGHT,
        tunnels: this.tunnels, tunnel: ROAD_COSTS.tunnel, portal: ROAD_COSTS.portal, grade: Math.round(this.maxGrade) });
  }

  /** Whether this world's roads may go through tunnels (cfg.tunnels: the study's switch). */
  get tunnels() { return !!this.ground.cfg?.tunnels; }
  /** The steepest road in % (cfg.roadMaxGrade: 5..35, 20: one level per cell; gradeRule). */
  get maxGrade() { return this.ground.cfg?.roadMaxGrade ?? 20; }

  grid(pa, pb, margin, cliffSpan = CLIFF_SPAN) {
    // corner levels of the box, then per cell: the centre level, the corners (for the earthwork) and walls; with the
    // tunnels a cliff is a wall of its own (3): no road on it, but a tunnel may go under it
    const cliffWall = this.tunnels ? 3 : 1;
    const { i0, j0, W, D, L } = this.box(pa, pb, margin);
    const centre = new Int16Array(W * D);
    const wall = new Uint8Array(W * D);
    const corner = (a, b, q) => L[(a + (q & 1)) * (D + 1) + b + (q >> 1)];
    for (let a = 0; a < W; a++) for (let b = 0; b < D; b++) {
      const c00 = corner(a, b, 0), c10 = corner(a, b, 1), c01 = corner(a, b, 2), c11 = corner(a, b, 3);
      const lo = Math.min(c00, c10, c01, c11), hi = Math.max(c00, c10, c01, c11);
      centre[a * D + b] = Math.floor((c00 + c10 + c01 + c11) / 4 + 0.5);
      if (lo <= 0) wall[a * D + b] = 1;
      else if (hi - lo > cliffSpan) wall[a * D + b] = cliffWall;
    }
    // a river cell (the water under the corners, under the centre's surface): wall 2, crossed only on a bridge;
    // wtop: its water surface level
    const wtop = new Int16Array(W * D);
    if (this.ground.riversIn && this.ground.riversIn(i0 * CELL, j0 * CELL, (i0 + W) * CELL, (j0 + D) * CELL).length) {
      for (let a = 0; a < W; a++) for (let b = 0; b < D; b++) {
        const k = a * D + b;
        if (wall[k]) continue;
        const sf = this.ground.riverSurfaceAt((i0 + a + 0.5) * CELL, (j0 + b + 0.5) * CELL);
        if (sf === null || sf === undefined) continue;
        const top = Math.floor(sf);
        if (Math.min(corner(a, b, 0), corner(a, b, 1), corner(a, b, 2), corner(a, b, 3)) < top) { wall[k] = 2; wtop[k] = top; }
      }
    }
    for (const s of this.settlementsIn(i0, j0, W, D)) {
      for (let x = Math.max(s.i, i0); x < Math.min(s.i + s.w, i0 + W); x++) {
        for (let z = Math.max(s.j, j0); z < Math.min(s.j + s.d, j0 + D); z++) wall[(x - i0) * D + (z - j0)] = 1;
      }
    }
    // no road in a lake or on its bank: a road there may be cut below the water level (LAKE_BANK: the bank kept free)
    const lakes = this.ground.lakesIn ? this.ground.lakesIn(i0 * CELL, j0 * CELL, (i0 + W) * CELL, (j0 + D) * CELL) : [];
    for (const l of lakes) {
      const R = l.r * 1.4 + LAKE_BANK * 2;
      const a0 = Math.max(0, Math.floor((l.x - R) / CELL) - i0), a1 = Math.min(W - 1, Math.floor((l.x + R) / CELL) - i0);
      const b0 = Math.max(0, Math.floor((l.z - R) / CELL) - j0), b1 = Math.min(D - 1, Math.floor((l.z + R) / CELL) - j0);
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
        if (!wall[a * D + b] && (this.ground.lakeS(l, (i0 + a + 0.5) * CELL, (j0 + b + 0.5) * CELL) - 1) * l.r < LAKE_BANK) wall[a * D + b] = 1;
      }
    }
    // no road leaves the playing area
    const A = this.area;
    for (let a = 0; a < W; a++) for (let b = 0; b < D; b++) {
      const x = i0 + a, z = j0 + b;
      if (x < A.i0 || z < A.j0 || x >= A.i1 || z >= A.j1) wall[a * D + b] = 1;
    }
    for (const h of this.homes) {
      for (let x = h.i - ROAD_CLEAR; x <= h.i + ROAD_CLEAR; x++) {
        for (let z = h.j - ROAD_CLEAR; z <= h.j + ROAD_CLEAR; z++) {
          const li = x - i0, lj = z - j0;
          if (li >= 0 && li < W && lj >= 0 && lj < D) wall[li * D + lj] = 1;
        }
      }
    }
    // the ports themselves stay open (the road has to leave the settlement)
    for (const p of [pa, pb]) wall[(p.i - i0) * D + (p.j - j0)] = 0;
    return { i0, j0, W, D, L, centre, wall, wtop };
  }

  /** Whether pb can be reached from pa through cells that are not walls (a cheap flood fill before the A*). */
  reachable(pa, pb, margin) {
    if (this.ground.engine === 'wasm') return /** @type {boolean} */ (this.wasmSearch(1, pa, pb, margin, CLIFF_SPAN));
    const { i0, j0, W, D, wall } = this.grid(pa, pb, margin);
    const seen = new Uint8Array(W * D), queue = new Int32Array(W * D);
    const start = (pa.i - i0) * D + (pa.j - j0), goal = (pb.i - i0) * D + (pb.j - j0);
    let head = 0, tail = 0;
    queue[tail++] = start; seen[start] = 1;
    while (head < tail) {
      const c = queue[head++];
      if (c === goal) return true;
      const a = Math.floor(c / D), b = c % D;
      for (let d = 0; d < 4; d++) {
        const na = a + DX[d], nb = b + DZ[d];
        if (na < 0 || nb < 0 || na >= W || nb >= D) continue;
        const n = na * D + nb;
        if (seen[n] || wall[n] === 1) continue;   // (a river may be bridged)
        seen[n] = 1; queue[tail++] = n;
      }
    }
    return false;
  }

  /**
   * A* over (cell, direction, straight run, road level), as in the game plus the road's own level (plan 4.3).
   * The road has its own level on every cell: it changes at most one level per cell (20%), and stays within `cut`
   * levels of the cell's centre level: the difference is earthwork (cut or embankment, its slope drawn by the view).
   * Walls: water, cliffs (more than CLIFF_SPAN levels in a cell), settlements, the start areas. Costs: a step, a turn,
   * a level change, and the earthwork (the sum of |corner − road level|). Other roads may be crossed.
   * Every cell of the road says its kind (ROAD_KIND): the deck over the river cells is a bridge, the rest surface.
   * @returns {RoadCell[] | null}
   */
  route(pa, pb, run, margin = ROUTE_MARGIN, maxExpanded = 600000, cut = CUT_SMALL, cliffSpan = CLIFF_SPAN, noDir = false) {
    // the Rust engine: the grid and the same search in WebAssembly (the same road; terrain-wasm/src/route.rs)
    if (this.ground.engine === 'wasm') return /** @type {any} */ (this.wasmSearch(0, pa, pb, margin, cliffSpan, run, cut, noDir, maxExpanded));
    const { i0, j0, W, D, L, centre, wall, wtop } = this.grid(pa, pb, margin, cliffSpan);
    const tunnels = this.tunnels;
    // the steepest road (gradeRule): a state also carries what is left in the grade's bucket (0..E-1); at 20 % E is 1
    // and the states are those of before
    const { rate, m: MS, C: CAP, E, g: G } = gradeRule(this.maxGrade);
    // without directions (the long last-chance roads): 4 × fewer states, no turn cost, any step at any time
    const DIRS = noDir ? 1 : 4;
    const corner = (a, b, q) => L[(a + (q & 1)) * (D + 1) + b + (q >> 1)];
    const R = Math.max(1, run), O = 2 * cut + 1;
    const N = W * D * DIRS * R * E * O;
    if (N > 2e9) return null;
    // (small searches use dense arrays, the big ones a Map: with the road levels a dense array would be too big)
    const dense = N <= 16e6;
    const gArr = dense ? new Float32Array(N).fill(Infinity) : null, pArr = dense ? new Int32Array(N).fill(-1) : null;
    const gMap = dense ? null : new Map(), pMap = dense ? null : new Map();
    const getG = dense ? (s) => gArr[s] : (s) => gMap.get(s) ?? Infinity;
    const setG = dense ? (s, v, p) => { gArr[s] = v; pArr[s] = p; } : (s, v, p) => { gMap.set(s, v); pMap.set(s, p); };
    const getP = dense ? (s) => pArr[s] : (s) => pMap.get(s) ?? -1;
    const sid = (cell, dir, k, e, o) => (((cell * DIRS + (noDir ? 0 : dir)) * R + (k - 1)) * E + e) * O + o;
    const near = (ci, cj) => Math.max(Math.abs(ci - pa.i), Math.abs(cj - pa.j)) <= NEAR
      || Math.max(Math.abs(ci - pb.i), Math.abs(cj - pb.j)) <= NEAR;
    const goalLevel = centre[(pb.i - i0) * D + (pb.j - j0)];
    // weighted A* (the costs make the plain estimate weak): much faster, the road is at most H_WEIGHT × the best
    const hEst = (ci, cj, lvl) => Math.max(Math.abs(ci - pb.i) + Math.abs(cj - pb.j), (Math.abs(lvl - goalLevel) * 4) / rate) * H_WEIGHT;
    const earth = (cell, lvl) => {
      const a = Math.floor(cell / D), b = cell % D;
      return Math.abs(corner(a, b, 0) - lvl) + Math.abs(corner(a, b, 1) - lvl) + Math.abs(corner(a, b, 2) - lvl) + Math.abs(corner(a, b, 3) - lvl);
    };
    // the free cells straight ahead before a river cell, per direction (a bridge starts at most RAMP_MAX before it)
    const NONE = 32767;
    let hasRiver = false;
    for (let c = 0; c < W * D; c++) if (wall[c] === 2) { hasRiver = true; break; }
    const toRiver = hasRiver ? [0, 1, 2, 3].map(() => new Int16Array(W * D)) : [];
    for (let d = 0; d < (hasRiver ? 4 : 0); d++) {
      const T = toRiver[d];
      const as = DX[d] > 0 ? W - 1 : 0, ae = DX[d] > 0 ? -1 : W, ad = DX[d] > 0 ? -1 : 1;
      const bs = DZ[d] > 0 ? D - 1 : 0, be = DZ[d] > 0 ? -1 : D, bd = DZ[d] > 0 ? -1 : 1;
      for (let a = as; a !== ae; a += ad) for (let b = bs; b !== be; b += bd) {
        const na = a + DX[d], nb = b + DZ[d];
        let v = NONE;
        if (na >= 0 && nb >= 0 && na < W && nb < D) {
          const n = na * D + nb;
          if (wall[n] === 2) v = 0;
          else if (wall[n] === 0 && T[n] < NONE) v = T[n] + 1;
        }
        T[a * D + b] = v;
      }
    }
    const heap = new Heap();
    const startCell = (pa.i - i0) * D + (pa.j - j0);
    const start = sid(startCell, pa.dir, R, 0, cut);
    setG(start, 0, -1);
    heap.push(start, hEst(pa.i, pa.j, centre[startCell]), 0);
    let expanded = 0, goal = -1;
    while (heap.size) {
      const cur = heap.pop();
      const o = cur % O, rest0 = (cur - o) / O, wait = rest0 % E, rest = (rest0 - wait) / E, k = (rest % R) + 1, rest2 = Math.floor(rest / R);
      const dir = rest2 % DIRS, cell = Math.floor(rest2 / DIRS);
      const li = Math.floor(cell / D), lj = cell % D, ci = li + i0, cj = lj + j0;
      if (ci === pb.i && cj === pb.j) { goal = cur; break; }
      if (++expanded > maxExpanded) return null;
      const gc = getG(cur);
      const lvl = centre[cell] + o - cut;
      const canTurn = k >= R || near(ci, cj);
      for (let t = 0; t < (noDir ? 4 : 3); t++) {
        const nd = noDir ? t : t === 0 ? dir : t === 1 ? (dir + 1) % 4 : (dir + 3) % 4;
        if (!noDir && nd !== dir && !canTurn) continue;
        const ni = li + DX[nd], nj = lj + DZ[nd];
        if (ni < 0 || nj < 0 || ni >= W || nj >= D) continue;
        const nc = ni * D + nj;
        if (hasRiver && wait === 0 && toRiver[nd][cell] <= RAMP_MAX * G) bridge: {
          // a bridge from here: the ramp up (u free cells), the river (m cells), the ramp down to the landing cell;
          // the ramps one level per G cells (rampUp, rampDown), as steep as the roads
          const u = toRiver[nd][cell];
          let ca = li + DX[nd] * (u + 1), cb = lj + DZ[nd] * (u + 1), m = 0, top = -NONE;
          while (ca >= 0 && cb >= 0 && ca < W && cb < D && wall[ca * D + cb] === 2) {
            if (wtop[ca * D + cb] > top) top = wtop[ca * D + cb];
            if (++m > BRIDGE_MAX) break bridge;
            ca += DX[nd]; cb += DZ[nd];
          }
          const P = Math.max(top + BRIDGE_CLEAR, lvl);
          if (lvl + rampUp(u, G) < P) break bridge;
          // before the ramp down the road is level for at least G - 1 cells (the deck, and the ramp up past its top)
          if (G > 1 && (P > lvl ? u - (P - lvl - 1) * G - 1 : G - 1 + u) + m < G - 1) break bridge;
          for (let s = 1; s <= u; s++) {
            const x = (li + DX[nd] * s) * D + lj + DZ[nd] * s;
            if (Math.min(lvl + rampUp(s, G), P) - centre[x] + cut < 0) break bridge;
          }
          let v = 1, e = -1, nl = 0;
          for (; v <= RAMP_MAX * G; v++, ca += DX[nd], cb += DZ[nd]) {
            if (ca < 0 || cb < 0 || ca >= W || cb >= D) break bridge;
            const c = ca * D + cb;
            if (wall[c]) break bridge;
            const no = P - rampUp(v, G) - centre[c] + cut;
            if (no < 0) break bridge;
            if (no < O) { e = c; nl = P - rampUp(v, G); break; }
          }
          if (e < 0) break bridge;
          const n = u + m + v;
          const ns = sid(e, nd, nd === dir ? Math.min(k + n, R) : Math.min(n, R), rampDebt(v, G, rate), nl - centre[e] + cut);
          const ng = gc + n + BRIDGE_COST * (n - 1) + (noDir || nd === dir ? 0 : TURN_COST) + EARTH_COST * earth(e, nl);
          if (ng < getG(ns)) {
            setG(ns, ng, cur);
            heap.push(ns, ng + hEst(ca + i0, cb + j0, nl), ng);
          }
        }
        if (tunnels) tunnel: {
          // a tunnel from here: straight on at this level while the ground is over the road's reach (cliffs too), to
          // the first cell where the road may lie on it again (the exit)
          let ca = li + DX[nd], cb = lj + DZ[nd], m = 0, cover = 0;
          while (ca >= 0 && cb >= 0 && ca < W && cb < D) {
            const c = ca * D + cb;
            if (wall[c] === 1 || wall[c] === 2) break tunnel;
            const over = centre[c] - lvl;
            if (over <= cut) break;
            if (over > cover) cover = over;
            if (++m > TUNNEL_MAX) break tunnel;
            ca += DX[nd]; cb += DZ[nd];
          }
          if (m < TUNNEL_MIN || cover < TUNNEL_COVER || ca < 0 || cb < 0 || ca >= W || cb >= D) break tunnel;
          const e = ca * D + cb;
          if (wall[e]) break tunnel;
          const no = lvl - centre[e] + cut;
          if (no < 0 || no >= O) break tunnel;
          const n = m + 1;
          const ns = sid(e, nd, nd === dir ? Math.min(k + n, R) : Math.min(n, R), Math.max(0, wait - rate * n), no);
          const ng = gc + n + ROAD_COSTS.tunnel * m + ROAD_COSTS.portal + (noDir || nd === dir ? 0 : TURN_COST) + EARTH_COST * earth(e, lvl);
          if (ng < getG(ns)) {
            setG(ns, ng, cur);
            heap.push(ns, ng + hEst(ca + i0, cb + j0, lvl), ng);
          }
        }
        if (wall[nc]) continue;
        const nk = nd === dir ? Math.min(k + 1, R) : 1;
        for (let dl = -MS; dl <= MS; dl++) {
          const bucket = wait + 4 * Math.abs(dl);
          if (bucket > CAP) continue;   // (steeper than the grade)
          const nl = lvl + dl, no = nl - centre[nc] + cut;
          if (no < 0 || no >= O) continue;
          const ns = sid(nc, nd, nk, Math.max(0, bucket - rate), no);
          const ng = gc + 1 + (noDir || nd === dir ? 0 : TURN_COST) + (dl ? SLOPE_COST * Math.abs(dl) : 0) + EARTH_COST * earth(nc, nl);
          if (ng >= getG(ns)) continue;
          setG(ns, ng, cur);
          heap.push(ns, ng + hEst(ni + i0, nj + j0, nl), ng);
        }
      }
    }
    if (goal < 0) return null;
    const path = [];
    for (let s = goal; s >= 0; s = getP(s)) {
      const o = s % O, cell = Math.floor((s - o) / O / E / R / DIRS);
      path.push({ i: Math.floor(cell / D) + i0, j: (cell % D) + j0, level: centre[cell] + o - cut, kind: ROAD_KIND.surface });
    }
    path.reverse();
    // the bridges filled in: ramp up, the deck over the river, ramp down (as the search built them); a step over cells
    // without a river is a tunnel: level, under the ground
    const out = [];
    for (let k = 0; k < path.length; k++) {
      const b = path[k];
      if (k > 0) {
        const a = path[k - 1], n = Math.abs(b.i - a.i) + Math.abs(b.j - a.j);
        const di = Math.sign(b.i - a.i), dj = Math.sign(b.j - a.j);
        let top = -NONE, r0 = -1, r1 = -1;
        for (let s = 1; s < n; s++) {
          const c = (a.i + di * s - i0) * D + (a.j + dj * s - j0);
          if (wall[c] === 2) { if (wtop[c] > top) top = wtop[c]; if (r0 < 0) r0 = s; r1 = s; }
        }
        if (r0 < 0) {
          for (let s = 1; s < n; s++) {
            const c = (a.i + di * s - i0) * D + (a.j + dj * s - j0);
            const deep = centre[c] - a.level >= PORTAL_COVER || wall[c] === 3;
            out.push({ i: a.i + di * s, j: a.j + dj * s, level: a.level, kind: deep ? ROAD_KIND.tunnel : ROAD_KIND.surface });
          }
          out.push(b);
          continue;
        }
        const P = Math.max(top + BRIDGE_CLEAR, a.level);
        for (let s = 1; s < n; s++) {
          const c = (a.i + di * s - i0) * D + (a.j + dj * s - j0);
          out.push({ i: a.i + di * s, j: a.j + dj * s, level: s < r0 ? Math.min(a.level + rampUp(s, G), P) : s <= r1 ? P : P - rampUp(s - r1, G),
            kind: wall[c] === 2 ? ROAD_KIND.bridge : ROAD_KIND.surface });
        }
      }
      out.push(b);
    }
    return out;
  }

  /** @param {Link} link */
  addRoad(link) {
    const { path, pa, pb } = link;
    this.paths.push(link);
    if (this.wasm !== null) { wasmRoadAdd(this.wasm, link); return; }
    const set = (c, dir) => {
      const key = `${c.i},${c.j}`;
      if (!this.roadLevel.has(key)) { this.roadLevel.set(key, c.level); this.roadKind.set(key, c.kind ?? ROAD_KIND.surface); }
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

  /** A road cell's ROAD_KIND, or null if no road. */
  roadKindAt(i, j) {
    if (this.wasm !== null) { const r = wasmRoadsIn(this.wasm, i, j, 1, 1, true)[0]; return r ? r.kind : null; }
    return this.roadKind.get(`${i},${j}`) ?? null;
  }

  /**
   * The heights of a road cell's four corners (NW, NE, SW, SE) for drawing: its own level, averaged at every corner
   * with the levels of the road cells it connects to there, so the tiles form a continuous ramp. Null if no road on
   * the surface there (a tunnel cell is not on the surface: the ground is not graded to it).
   * @returns {[number, number, number, number] | null}
   */
  roadCorners(i, j) {
    if (this.wasm !== null) return wasmRoadCorners(this.wasm, i, j);
    const key = `${i},${j}`;
    const lv = this.roadLevel.get(key);
    if (lv === undefined || this.roadKind.get(key) === ROAD_KIND.tunnel) return null;
    const mask = /** @type {number} */ (this.roads.get(key));
    const side = (dir) => (mask & (1 << dir) ? this.roadLevel.get(`${i + DX[dir]},${j + DZ[dir]}`) : undefined);
    const n = side(0), e = side(1), so = side(2), w = side(3);
    const avg = (p, q) => { let sum = lv, k = 1; if (p !== undefined) { sum += p; k++; } if (q !== undefined) { sum += q; k++; } return sum / k; };
    return [avg(n, w), avg(n, e), avg(so, w), avg(so, e)];
  }

  /**
   * Road cells already routed in a cell rectangle. The occupancy has two layers (plan 4.6): by default only the
   * surface (on the ground and on bridges: what takes the place of a building, a field or a tree); `all` adds the
   * cells under the ground (tunnels: a building may later stand over them).
   * @returns {{ i: number, j: number, mask: number, level: number, kind: number }[]}
   */
  roadsIn(i, j, w, d, all = false) {
    if (this.wasm !== null) return wasmRoadsIn(this.wasm, i, j, w, d, all);
    const out = [];
    for (let cx = Math.floor(i / 16); cx <= Math.floor((i + w - 1) / 16); cx++) {
      for (let cz = Math.floor(j / 16); cz <= Math.floor((j + d - 1) / 16); cz++) {
        for (const key of this.roadChunks.get(`${cx},${cz}`) ?? []) {
          const [ci, cj] = key.split(',').map(Number);
          if (ci < i || ci >= i + w || cj < j || cj >= j + d) continue;
          const kind = /** @type {number} */ (this.roadKind.get(key));
          if (kind === ROAD_KIND.tunnel && !all) continue;
          out.push({ i: ci, j: cj, mask: /** @type {number} */ (this.roads.get(key)), level: /** @type {number} */ (this.roadLevel.get(key)), kind });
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
