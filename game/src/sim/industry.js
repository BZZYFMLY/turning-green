// @ts-check
// Industrial roads (spec/buildings-and-tech-tree.md#települések-és-utak, "Ipari utak"): the production and storage
// buildings get a road from their RoadPort (footprints.ports, read from the models) to the nearest earlier industrial
// road or building port, and every connected industrial network gets one road to the nearest settlement road.
//
// The roads are a pure function of the placed buildings, in their placement order (state.buildings), so the save
// stores nothing new: they are rebuilt on load, on build and on destroy. Each building is routed with only itself and
// the buildings before it as walls, over the map of the seed (sim/terrain: water, settlements, farm fields and slopes
// are walls, a road climbs at most one level a cell, the woods cost more), so a new building never moves an earlier
// road. A later building cannot stand on an earlier road (roads block building).
import { footprintOf } from '../config/buildings.js';
import { isAttachment } from '../config/attachments.js';

const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
const dirOf = (dx, dz) => (dz < 0 ? 0 : dx > 0 ? 1 : dz > 0 ? 2 : 3);

/** Buildings that get a road and truck traffic (approved 2026-12-07: production and storage buildings). */
export const INDUSTRIAL = new Set([
  'coal-mine', 'oil-pumpjack', 'gas-drilling-rig', 'oil-drilling-rig', 'uranium-mine', 'oil-refinery', 'factory',
  'uranium-enrichment-plant', 'warehouse', 'loading-warehouse', 'powerplant', 'power-station', 'nuclear-plant',
]);
/** Farthest connection to an earlier industrial road or building port, in cells (300 m). */
export const LINK_RANGE = 60;
/** Farthest connection of an industrial network to a settlement road, in cells (600 m). */
export const ROAD_RANGE = 120;
/**
 * A starter building (state.buildings[].starter) with no settlement road within ROAD_RANGE looks up to this far
 * (2 km): every player's start is linked to the road network, wherever the seed put the settlements (2026-12-08:
 * in multiplayer the other starts were often left without a road). The search area is fitted to the nearest road
 * (+ START_ROAD_MARGIN for detours), so a far road costs one search, not several growing ones.
 */
export const START_ROAD_MAX = 400;
const START_ROAD_MARGIN = 40;
/** Route costs: a step, a turn on top of it; a wooded cell adds its own cost (the map's cell rule). */
const STEP = 1, TURN = 2;
/** A cell no road may take (cellInfo). */
const WALL = -32768;
const key = (i, j) => `${i},${j}`;

/**
 * The map as the industrial roads need it (sim/terrain/roadMap.js).
 * @typedef {object} RoadMap
 * @property {(slug: string, i: number, j: number, w: number, d: number, rot: number) => Port[]} portsOf
 * @property {(i: number, j: number, w: number, d: number) => { i: number, j: number, level?: number }[]} roadsIn  settlement roads
 * @property {(i: number, j: number) => { level: number, cost: number } | null} cell  a cell a road may take (its level
 *   and extra cost), or null
 * @typedef {{ i: number, j: number, dir: number, x: number, z: number }} Port   cell just outside the building,
 *   outward direction, and the road end on the footprint edge (world metres)
 * @typedef {{ id: string, unit: number, cells: { i: number, j: number }[], to: { unit?: number, road?: boolean } }} IndustryLink
 */

export class IndustryRoads {
  /** @param {RoadMap} map the settlement roads (connection targets) and the cells a road may take */
  constructor(map) {
    this.map = map;
    /** road cells: "i,j" -> connection mask (bit = 1 << dir) */
    this.roads = new Map();
    /** road cells: "i,j" -> the road's level there (the first road to a cell sets it) */
    this.roadLevel = new Map();
    /** ports of every industrial building, by unit id @type {Map<number, Port[]>} */
    this.ports = new Map();
    /** port cell "i,j" -> unit id */
    this.portCell = new Map();
    /** @type {IndustryLink[]} */
    this.links = [];
    /** bumped on every change, so the views know when to refresh */
    this.version = 0;
    this.rebuild([]);
  }

  /** Ports of a placed building in world cells (turned with it), [] if it has none. */
  portsOf(p) {
    const s = footprintOf(p.slug, p.r ?? 0);
    return this.map.portsOf(p.slug, p.i, p.j, s.w, s.d, p.r ?? 0);
  }

  /**
   * Recomputes every industrial road from the placed buildings.
   * @param {{ id: number, slug: string, i: number, j: number, r?: number, starter?: boolean }[]} buildings in placement order
   */
  rebuild(buildings) {
    this.roads = new Map();
    this.roadLevel = new Map();
    this.ports = new Map();
    this.portCell = new Map();
    this.links = [];
    /** buildings routed so far (attachments excluded), in placement order */
    this.solid = [];
    /** cells a route may end on: earlier industrial road cells and ports -> unit id */
    this.net = new Map();
    /** port cell -> its port, for the connection into the building */
    this.portAt = new Map();
    /** connected networks (union-find over unit ids) and the ones joined to a settlement road */
    this.parent = new Map();
    this.linked = new Set();
    for (const p of buildings) this.route1(p);
    this.version++;
  }

  /**
   * A building placed after all the others: only its own roads are routed (the earlier ones never move).
   * @param {{ id: number, slug: string, i: number, j: number, r?: number }} p
   */
  append(p) {
    this.route1(p);
    this.version++;
  }

  /** Routes the roads of the next building in placement order. */
  route1(p) {
    if (isAttachment(p.slug)) return;
    this.solid.push(p);
    if (!INDUSTRIAL.has(p.slug)) return;
    const { net, portAt, parent, linked } = this;
    const find = (u) => { while (parent.get(u) !== u) u = parent.get(u); return u; };
    const union = (a, b) => {
      const ra = find(a), rb = find(b);
      if (ra === rb) return;
      parent.set(rb, ra);
      if (linked.has(rb)) linked.add(ra);
    };
    const ports = this.portsOf(p);
    this.ports.set(p.id, ports);
    parent.set(p.id, p.id);
    const before = this.solid;   // this building and the ones placed before it
    const usable = ports.filter((q) => !before.some((o) => inRect(o, q.i, q.j)));
    if (!usable.length) return;
    // 1. to the nearest earlier industrial road or building port
    if (net.size) {
      const hit = this.route(usable, before, (k) => net.has(k), LINK_RANGE);
      if (hit) {
        const end = hit.cells[hit.cells.length - 1];
        const to = /** @type {number} */ (net.get(key(end.i, end.j)));
        this.add(hit, p.id, { unit: to }, portAt.get(key(end.i, end.j)), net);
        union(to, p.id);
      }
    }
    for (const q of usable) {
      const k = key(q.i, q.j);
      if (!net.has(k)) net.set(k, p.id);
      portAt.set(k, q);
      this.portCell.set(k, p.id);
    }
    // 2. the network to the nearest settlement road, once (a starter building looks farther if it must)
    if (!linked.has(find(p.id))) {
      const linkWithin = (range) => {
        const area = boxOf(usable, range);
        const towns = new Set(this.map.roadsIn(area.i, area.j, area.w, area.d).map((r) => key(r.i, r.j)));
        const hit = towns.size ? this.route(usable, before, (k) => towns.has(k), range) : null;
        if (!hit) return false;
        this.add(hit, p.id, { road: true }, undefined, net);
        linked.add(find(p.id));
        return true;
      };
      if (!linkWithin(ROAD_RANGE) && p.starter) this.farRanges(usable).some(linkWithin);
    }
  }

  /**
   * Search ranges of a starter building that found no settlement road within ROAD_RANGE: one fitted to the nearest
   * settlement road, then START_ROAD_MAX ([] if there is none that close).
   * @param {Port[]} ports @returns {number[]}
   */
  farRanges(ports) {
    const area = boxOf(ports, START_ROAD_MAX);
    let nearest = Infinity;
    for (const r of this.map.roadsIn(area.i, area.j, area.w, area.d)) {
      for (const q of ports) nearest = Math.min(nearest, Math.max(Math.abs(r.i - q.i), Math.abs(r.j - q.j)));
    }
    if (nearest === Infinity) return [];
    const fitted = Math.min(START_ROAD_MAX, nearest + START_ROAD_MARGIN);
    return fitted < START_ROAD_MAX ? [fitted, START_ROAD_MAX] : [START_ROAD_MAX];
  }

  /**
   * Saves a route as road cells: into the building at its port, along the cells, and into the building it ends at.
   * @param {{ cells: { i: number, j: number, level: number }[], start: Port }} hit
   * @param {number} unit @param {{ unit?: number, road?: boolean }} to @param {Port | undefined} endPort
   * @param {Map<string, number>} net
   */
  add(hit, unit, to, endPort, net) {
    const { cells, start } = hit;
    const set = (c, dir) => this.roads.set(key(c.i, c.j), (this.roads.get(key(c.i, c.j)) ?? 0) | (1 << dir));
    set(cells[0], (start.dir + 2) % 4);
    if (endPort) set(cells[cells.length - 1], (endPort.dir + 2) % 4);
    for (let k = 0; k + 1 < cells.length; k++) {
      const d = dirOf(cells[k + 1].i - cells[k].i, cells[k + 1].j - cells[k].j);
      set(cells[k], d);
      set(cells[k + 1], (d + 2) % 4);
    }
    for (const c of cells) {
      if (!net.has(key(c.i, c.j))) net.set(key(c.i, c.j), unit);
      if (!this.roadLevel.has(key(c.i, c.j))) this.roadLevel.set(key(c.i, c.j), c.level);
    }
    this.links.push({ id: `i${unit}-${this.links.length}`, unit, cells, to });
  }

  /**
   * Cheapest road from any of the ports to a goal cell (Dijkstra over cell and direction; a turn and a wooded cell
   * cost extra, a step climbs at most one level). Buildings and the map's walls (water, settlements, fields, steep
   * cells) block it; settlement roads may be crossed (on their own level).
   * @param {Port[]} ports @param {{ slug: string, i: number, j: number, r?: number }[]} buildings obstacles
   * @param {(k: string) => boolean} isGoal @param {number} range cells around the ports
   * @returns {{ cells: { i: number, j: number, level: number }[], start: Port } | null}
   */
  route(ports, buildings, isGoal, range) {
    const { i: i0, j: j0, w: W, d: D } = boxOf(ports, range);
    const built = new Uint8Array(W * D);
    for (const p of buildings) {
      const s = footprintOf(p.slug, p.r ?? 0);
      for (let x = Math.max(p.i, i0); x < Math.min(p.i + s.w, i0 + W); x++) {
        for (let z = Math.max(p.j, j0); z < Math.min(p.j + s.d, j0 + D); z++) built[(x - i0) * D + (z - j0)] = 1;
      }
    }
    // the map's cells, asked when the search first reaches them (a far search touches only a small part of its box)
    const level = new Int16Array(W * D).fill(-32767), extra = new Uint8Array(W * D);
    const towns = new Map(this.map.roadsIn(i0, j0, W, D).map((r) => [key(r.i, r.j), r.level]));
    const info = (li, lj) => {
      const k = li * D + lj;
      if (level[k] !== -32767) return level[k];
      let lv = WALL;
      if (!built[k]) {
        const town = towns.get(key(li + i0, lj + j0));
        const c = this.map.cell(li + i0, lj + j0);
        if (town !== undefined) lv = town ?? c?.level ?? WALL;
        else if (c) { lv = c.level; extra[k] = c.cost; }
      }
      level[k] = lv;
      return lv;
    };

    const N = W * D * 4;
    const cost = new Float64Array(N).fill(Infinity);
    const from = new Int32Array(N).fill(-1);
    const heap = new MinHeap();
    /** @type {Map<number, Port>} */
    const startOf = new Map();
    for (const q of ports) {
      const li = q.i - i0, lj = q.j - j0;
      if (info(li, lj) === WALL) continue;
      const s = (li * D + lj) * 4 + q.dir;
      if (cost[s] <= 0) continue;
      cost[s] = 0;
      startOf.set(s, q);
      heap.push(s, 0);
    }
    let goal = -1;
    while (heap.size) {
      const [s, c] = heap.pop();
      if (c > cost[s]) continue;
      const cell = s >> 2, dir = s & 3, li = Math.floor(cell / D), lj = cell % D;
      if (isGoal(key(li + i0, lj + j0))) { goal = s; break; }
      const here = level[cell];
      for (const nd of [dir, (dir + 1) % 4, (dir + 3) % 4]) {
        const ni = li + DX[nd], nj = lj + DZ[nd];
        if (ni < 0 || nj < 0 || ni >= W || nj >= D) continue;
        const nl = info(ni, nj);
        if (nl === WALL || Math.abs(nl - here) > 1) continue;
        const ns = (ni * D + nj) * 4 + nd;
        const nc = c + STEP + (nd === dir ? 0 : TURN) + extra[ni * D + nj];
        if (nc < cost[ns]) { cost[ns] = nc; from[ns] = s; heap.push(ns, nc); }
      }
    }
    if (goal < 0) return null;
    const cells = [];
    const at = (st) => { const ci = Math.floor((st >> 2) / D), cj = (st >> 2) % D; return { i: ci + i0, j: cj + j0, level: level[ci * D + cj] }; };
    let s = goal;
    for (; from[s] >= 0; s = from[s]) cells.push(at(s));
    cells.push(at(s));
    return { cells: cells.reverse(), start: /** @type {Port} */ (startOf.get(s)) };
  }

  /** True if an industrial road lies on any cell of the rectangle (player buildings cannot go there). */
  blockedRect(i, j, w, d) {
    for (let x = i; x < i + w; x++) for (let z = j; z < j + d; z++) if (this.roads.has(key(x, z))) return true;
    return false;
  }

  /** Industrial road cells in a cell rectangle. @returns {{ i: number, j: number, mask: number, level: number }[]} */
  roadsIn(i, j, w, d) {
    const out = [];
    for (const [k, mask] of this.roads) {
      const [ci, cj] = k.split(',').map(Number);
      if (ci >= i && ci < i + w && cj >= j && cj < j + d) out.push({ i: ci, j: cj, mask, level: /** @type {number} */ (this.roadLevel.get(k)) });
    }
    return out;
  }
}

/** Does a placed building (attachments excluded by the caller) cover the cell? */
function inRect(p, i, j) {
  const s = footprintOf(p.slug, p.r ?? 0);
  return i >= p.i && i < p.i + s.w && j >= p.j && j < p.j + s.d;
}

/** Cell box around the ports, `range` cells on every side. */
function boxOf(ports, range) {
  const i0 = Math.min(...ports.map((q) => q.i)) - range, j0 = Math.min(...ports.map((q) => q.j)) - range;
  const i1 = Math.max(...ports.map((q) => q.i)) + range, j1 = Math.max(...ports.map((q) => q.j)) + range;
  return { i: i0, j: j0, w: i1 - i0 + 1, d: j1 - j0 + 1 };
}

/** Binary min-heap of (state, cost); equal costs pop in state-id order, so routes are deterministic. */
class MinHeap {
  constructor() { /** @type {number[]} */ this.s = []; /** @type {number[]} */ this.c = []; }
  get size() { return this.s.length; }
  less(a, b) { return this.c[a] < this.c[b] || (this.c[a] === this.c[b] && this.s[a] < this.s[b]); }
  swap(a, b) { [this.s[a], this.s[b]] = [this.s[b], this.s[a]]; [this.c[a], this.c[b]] = [this.c[b], this.c[a]]; }
  push(s, c) {
    this.s.push(s); this.c.push(c);
    let k = this.s.length - 1;
    while (k > 0) { const p = (k - 1) >> 1; if (!this.less(k, p)) break; this.swap(k, p); k = p; }
  }
  /** @returns {[number, number]} */
  pop() {
    const top = /** @type {[number, number]} */ ([this.s[0], this.c[0]]);
    this.swap(0, this.s.length - 1);
    this.s.pop(); this.c.pop();
    let k = 0;
    for (;;) {
      const l = 2 * k + 1, r = l + 1;
      let m = k;
      if (l < this.s.length && this.less(l, m)) m = l;
      if (r < this.s.length && this.less(r, m)) m = r;
      if (m === k) break;
      this.swap(k, m); k = m;
    }
    return top;
  }
}
