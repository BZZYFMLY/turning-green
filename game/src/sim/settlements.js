// @ts-check
// Settlements (villages, towns, cities) and the roads between them on the infinite map
// (spec/buildings-and-tech-tree.md#települések-és-utak). Everything is a pure function of the save's seed, so a
// save stores nothing new: settlements are spawned per region, roads are routed between neighbouring settlements
// on demand (lazily, the first time an area is looked at) and cached for the session.
//
// Rules (approved by the user, 2026-12-07):
// - two settlements never come closer than 500 m (MIN_GAP_CELLS, edge to edge),
// - roads start at the settlements' road ports (RoadPort_* empties of the models, read by scripts/footprints.js),
// - roads are made of 5 m tiles and run only horizontally / vertically (no diagonals),
// - every straight stretch between two turns is at least RUN tiles long, except near a connection point
//   (within NEAR cells of a port), where the road may turn more often.
import footprints from '../config/footprints.js';
import terrainRows from '../config/terrain.js';
import { DEF } from '../config/buildings.js';
import { rng } from './decor.js';

/** Region side in cells (1 000 m). One settlement at most per region. */
export const REGION = 200;
/** Minimum distance between two settlements, in cells (500 m), edge to edge. */
export const MIN_GAP_CELLS = 100;
/** Straight tiles required between two turns of a road (away from the ports). */
export const RUN = 10;
/** Near a port (Chebyshev distance in cells) the road may turn after any number of tiles. */
export const NEAR = 8;
/** No settlement within this many cells of a player's home (the start area; single player: the origin). */
const START_CLEAR = 40;
/** No road within this many cells of a player's home (the starting buildings). */
const ROAD_CLEAR = 12;
/** Extra cells around the two ports that a road may use for its detours; the wider box is the fallback when a big
 * forest (40 cells) is in the way. */
const ROUTE_MARGIN = 30, ROUTE_MARGIN_WIDE = 48;
/** Chance that a region holds a settlement, and that two neighbouring settlements are joined by a road. */
const SPAWN_CHANCE = 0.8;
const LINK_CHANCE = 0.9;
/** Spawn weights: villages are the most common, towns less, cities rare. */
const WEIGHTS = {
  'village-50-a': 3, 'village-50-b': 3, 'village-100-a': 2, 'village-100-b': 2,
  'town-50-a': 1.6, 'town-50-b': 1.6, 'town-100-a': 1.2, 'town-100-b': 1.2,
  'city-300-a': 0.35, 'city-300-b': 0.35,
};
const CELL = footprints.cell;
/** Big forests per region (1 000 m): how many may be tried, and their weights. */
const FOREST_TRIES = 3;
const FOREST_CHANCE = 0.55;
const FOREST_WEIGHTS = { 'forest-100': 2, 'forest-200': 1 };
/** Free cells around a settlement (its streets leave through here) and between two forests. */
const FOREST_GAP_SETTLEMENT = 14, FOREST_GAP = 4;
/** Landforms (hills 500 m, mountains 1 000 m): one per block of LANDFORM_BLOCK cells (2 000 m), with their weights and
 * the positions tried inside the block (only the start area and older saves' buildings can be in the way). */
export const LANDFORM_BLOCK = 400;
const LANDFORM_TRIES = 40;
const LANDFORM_WEIGHTS = { 'hill-500-a': 1, 'hill-500-b': 1, 'mountain-1000-a': 1, 'mountain-1000-b': 1 };

/** Directions: 0 N (-z), 1 E (+x), 2 S (+z), 3 W (-x); bit = 1 << dir. */
export const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
export const dirOf = (dx, dz) => (dz < 0 ? 0 : dx > 0 ? 1 : dz > 0 ? 2 : 3);

/** Squared length of (x, z): exact operations only (Math.hypot may differ between browsers). */
const dist2 = (x, z) => x * x + z * z;
const TURN_COS = [1, 0, -1, -0];
const TURN_SIN = [-0, -1, -0, 1];
/** Rotates a centre-relative vector (x, z) by r quarter turns, exactly as the renderer turns the model (yawOf). */
export function turn(x, z, r) {
  // Exactly Math.round(Math.cos(yawOf(r))) and Math.round(Math.sin(yawOf(r))), signed zeros included, as a table:
  // no trigonometry, so every browser gets the same bits (plans/multiplayer-plan-firebase-only.md, 4.2).
  const q = (((r ?? 0) % 4) + 4) % 4, c = TURN_COS[q], s = TURN_SIN[q];
  return { x: x * c + z * s, z: -x * s + z * c };
}

/** Road piece and quarter turns for every connection mask (canonical masks of the road-* models, turned). */
const CANON = { 'road-straight': 0b0101, 'road-curve': 0b0110, 'road-t': 0b1110, 'road-cross': 0b1111, 'road-end': 0b0100 };
/** @type {Record<number, { slug: string, r: number }>} */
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
 * @typedef {{ i: number, j: number, dir: number, x: number, z: number }} Port   cell just outside the settlement,
 *   outward direction, and the road end on the settlement's edge (world metres)
 * @typedef {{ id: string, slug: string, i: number, j: number, w: number, d: number, r: number, rx: number, rz: number,
 *   ports: Port[], forest?: boolean, landform?: boolean }} Settlement   a big forest (forest: true) or a hill or
 *   mountain (landform: true) is a Settlement without ports
 * @typedef {{ id: string, a: Settlement, b: Settlement, pa: Port, pb: Port, path: { i: number, j: number }[],
 *   box?: { i0: number, i1: number, j0: number, j1: number } }} Link   box: cell bounds of the path (set by addRoad)
 *   a routed road from port pa of a to port pb of b, cell by cell
 * @typedef {{ nodes: { x: number, z: number }[], adj: number[][], portNode: number[], centre: number }} Streets
 */

export class SettlementMap {
  /**
   * @param {number} seed
   * @param {(i: number, j: number, w: number, d: number) => boolean} [veto] true: a settlement may not spawn there
   *   (older saves: player buildings already stand on the spot)
   * @param {{ i: number, j: number }[]} [homes] the players' start areas (single player: the origin)
   */
  constructor(seed, veto = () => false, homes = [{ i: 0, j: 0 }]) {
    this.seed = seed;
    this.veto = veto;
    this.homes = homes;
    /** @type {Map<string, Settlement | null>} */
    this.regions = new Map();
    /** settlements before the hills and mountains: "rx,rz" -> Settlement | null */
    this.candidates = new Map();
    /** routed links: "rx,rz,axis" -> Link, or null (no road there) */
    this.links = new Map();
    /** big forests per region: "rx,rz" -> Settlement[] */
    this.forests = new Map();
    /** hills and mountains per block: "bx,bz" -> Settlement | null */
    this.landforms = new Map();
    /** street graphs of the settlements, by id */
    this.streetCache = new Map();
    /** road cells: "i,j" -> connection mask */
    this.roads = new Map();
    /** road cells per 16-cell chunk, for area queries: "cx,cz" -> ["i,j", ...] */
    this.roadChunks = new Map();
    this.failed = 0;
    /** every routed link, in routing order (traffic picks its roads from here) @type {Link[]} */
    this.paths = [];
  }

  // ---------- settlements ----------
  /** The settlement of a region, or null (none drawn, or a hill or mountain is there). @returns {Settlement | null} */
  region(rx, rz) {
    const key = `${rx},${rz}`;
    if (this.regions.has(key)) return /** @type {Settlement | null} */ (this.regions.get(key));
    let s = this.candidate(rx, rz);
    const g = FOREST_GAP_SETTLEMENT;
    if (s && this.landformsIn(s.i - g, s.j - g, s.w + 2 * g, s.d + 2 * g).length) s = null;
    this.regions.set(key, s);
    return s;
  }

  /** The settlement a region would have without hills and mountains (they are placed around these). */
  candidate(rx, rz) {
    const key = `${rx},${rz}`;
    if (this.candidates.has(key)) return /** @type {Settlement | null} */ (this.candidates.get(key));
    let s = null;
    const r = rng(hash(this.seed, rx, rz, 0x5e771e));
    if (r() < SPAWN_CHANCE) {
      const total = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
      let pick = r() * total, slug = 'village-50-a';
      for (const [k, w] of Object.entries(WEIGHTS)) { pick -= w; if (pick <= 0) { slug = k; break; } }
      const def = DEF[slug];
      const rot = Math.floor(r() * 4);
      const w = rot % 2 ? def.d : def.w, d = rot % 2 ? def.w : def.d;
      // Half the minimum gap stays free on every side of the region, so two regions' settlements are >= 500 m apart.
      const inset = MIN_GAP_CELLS / 2;
      const spanI = REGION - 2 * inset - w, spanJ = REGION - 2 * inset - d;
      if (spanI >= 0 && spanJ >= 0) {
        const i = rx * REGION + inset + Math.floor(r() * (spanI + 1));
        const j = rz * REGION + inset + Math.floor(r() * (spanJ + 1));
        const nearStart = this.homes.some((h) => i < h.i + START_CLEAR && i + w > h.i - START_CLEAR && j < h.j + START_CLEAR && j + d > h.j - START_CLEAR);
        if (!nearStart && !this.veto(i, j, w, d)) s = { id: `s${key}`, slug, i, j, w, d, r: rot, rx, rz, ports: this.portsOf(slug, i, j, w, d, rot) };
      }
    }
    this.candidates.set(key, s);
    return s;
  }

  /** World ports of a placed settlement: the cell just outside each road end, with the outward direction. */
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

  /** Settlements overlapping a cell rectangle (regions are generated on demand). @returns {Settlement[]} */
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

  /** Big forests of a region: up to FOREST_TRIES, clear of the settlement, the start area and each other. */
  forestsOf(rx, rz) {
    const key = `${rx},${rz}`;
    let list = this.forests.get(key);
    if (list) return list;
    list = [];
    const s = this.region(rx, rz);
    const r = rng(hash(this.seed, rx, rz, 0xf02e57));
    const total = Object.values(FOREST_WEIGHTS).reduce((a, b) => a + b, 0);
    for (let k = 0; k < FOREST_TRIES; k++) {
      if (r() >= FOREST_CHANCE) continue;
      let pick = r() * total, slug = 'forest-100';
      for (const [n, w] of Object.entries(FOREST_WEIGHTS)) { pick -= w; if (pick <= 0) { slug = n; break; } }
      const w = DEF[slug].w, d = DEF[slug].d, rot = Math.floor(r() * 4);
      const i = rx * REGION + 2 + Math.floor(r() * (REGION - 4 - w));
      const j = rz * REGION + 2 + Math.floor(r() * (REGION - 4 - d));
      const hit = (o, g) => i < o.i + o.w + g && o.i < i + w + g && j < o.j + o.d + g && o.j < j + d + g;
      if (s && hit(s, FOREST_GAP_SETTLEMENT)) continue;
      if (this.homes.some((h) => hit({ i: h.i - START_CLEAR, j: h.j - START_CLEAR, w: 2 * START_CLEAR, d: 2 * START_CLEAR }, 0))) continue;
      if (list.some((o) => hit(o, FOREST_GAP)) || this.veto(i, j, w, d)) continue;
      if (this.corridors(rx, rz).some((c) => hit(c, 0))) continue;
      if (this.landformsIn(i - FOREST_GAP, j - FOREST_GAP, w + 2 * FOREST_GAP, d + 2 * FOREST_GAP).length) continue;
      list.push({ id: `f${key},${k}`, slug, i, j, w, d, r: rot, rx, rz, ports: [], forest: true });
    }
    this.forests.set(key, list);
    return list;
  }

  /**
   * The hill or mountain of a block (LANDFORM_BLOCK cells), or null. It is placed before the settlements: of
   * LANDFORM_TRIES seeded positions it takes the one that covers the fewest candidate settlements (with the
   * FOREST_GAP_SETTLEMENT gap); those do not spawn, and two settlements whose road would cross it are not joined
   * (see neighbour). Clear of the start area and of older saves' buildings.
   * @returns {Settlement | null}
   */
  landform(bx, bz) {
    const key = `${bx},${bz}`;
    if (this.landforms.has(key)) return /** @type {Settlement | null} */ (this.landforms.get(key));
    const r = rng(hash(this.seed, bx, bz, 0x1a9df0));
    const total = Object.values(LANDFORM_WEIGHTS).reduce((a, b) => a + b, 0);
    let pick = r() * total, first = 'hill-500-a';
    for (const [n, w] of Object.entries(LANDFORM_WEIGHTS)) { pick -= w; if (pick <= 0) { first = n; break; } }
    const rot = Math.floor(r() * 4);
    let found = null, best = Infinity;
    for (const slug of [first]) {
      const w = DEF[slug].w, d = DEF[slug].d;
      for (let k = 0; k < LANDFORM_TRIES && best > 0; k++) {
        const i = bx * LANDFORM_BLOCK + 2 + Math.floor(r() * (LANDFORM_BLOCK - 4 - w));
        const j = bz * LANDFORM_BLOCK + 2 + Math.floor(r() * (LANDFORM_BLOCK - 4 - d));
        const hit = (o, g) => i < o.i + o.w + g && o.i < i + w + g && j < o.j + o.d + g && o.j < j + d + g;
        const clear = START_CLEAR + FOREST_GAP_SETTLEMENT;
        if (this.homes.some((h) => hit({ i: h.i - clear, j: h.j - clear, w: 2 * clear, d: 2 * clear }, 0)) || this.veto(i, j, w, d)) continue;
        let lost = 0;
        for (let rx = Math.floor((i - FOREST_GAP_SETTLEMENT) / REGION); rx <= Math.floor((i + w + FOREST_GAP_SETTLEMENT) / REGION); rx++) {
          for (let rz = Math.floor((j - FOREST_GAP_SETTLEMENT) / REGION); rz <= Math.floor((j + d + FOREST_GAP_SETTLEMENT) / REGION); rz++) {
            const c = this.candidate(rx, rz);
            if (c && hit(c, FOREST_GAP_SETTLEMENT)) lost++;
          }
        }
        if (lost >= best) continue;
        best = lost;
        found = { id: `l${key}`, slug, i, j, w, d, r: rot, rx: Math.floor(i / REGION), rz: Math.floor(j / REGION), ports: [], landform: true };
      }
    }
    this.landforms.set(key, found);
    return found;
  }

  /** Hills and mountains overlapping a cell rectangle. @returns {Settlement[]} */
  landformsIn(i, j, w, d) {
    const out = [];
    for (let bx = Math.floor(i / LANDFORM_BLOCK); bx <= Math.floor((i + w - 1) / LANDFORM_BLOCK); bx++) {
      for (let bz = Math.floor(j / LANDFORM_BLOCK); bz <= Math.floor((j + d - 1) / LANDFORM_BLOCK); bz++) {
        const l = this.landform(bx, bz);
        if (l && i < l.i + l.w && l.i < i + w && j < l.j + l.d && l.j < j + d) out.push(l);
      }
    }
    return out;
  }

  /**
   * Strips that big forests leave free in a region: both L-shaped (one turn) ways between the two ports of every road
   * that may cross the region, 25 cells wide. Roads are then routed quickly around nothing but settlements (a forest in
   * the way made the A* search up to a hundred times longer). Depends only on the regions, never on routing.
   */
  corridors(rx, rz) {
    const out = [];
    const strip = (i1, j1, i2, j2) => ({ i: Math.min(i1, i2) - 12, j: Math.min(j1, j2) - 12, w: Math.abs(i2 - i1) + 25, d: Math.abs(j2 - j1) + 25 });
    for (const axis of [0, 1]) {
      for (let k = 0; k <= 2; k++) {
        const sx = axis ? rx : rx - k, sz = axis ? rz - k : rz;
        const a = this.region(sx, sz), b = a && this.neighbour(sx, sz, axis);
        const pair = b ? this.portPair(a, b) : null;
        if (!pair) continue;
        const [pa, pb] = pair;
        out.push(strip(pa.i, pa.j, pb.i, pa.j), strip(pb.i, pa.j, pb.i, pb.j), strip(pa.i, pa.j, pa.i, pb.j), strip(pa.i, pb.j, pb.i, pb.j));
      }
    }
    return out;
  }

  /** Settlements, big forests, hills and mountains overlapping a cell rectangle. @returns {Settlement[]} */
  featuresIn(i, j, w, d) {
    const out = [...this.settlementsIn(i, j, w, d), ...this.landformsIn(i, j, w, d)];
    for (let rx = Math.floor(i / REGION); rx <= Math.floor((i + w - 1) / REGION); rx++) {
      for (let rz = Math.floor(j / REGION); rz <= Math.floor((j + d - 1) / REGION); rz++) {
        for (const f of this.forestsOf(rx, rz)) if (i < f.i + f.w && f.i < i + w && j < f.j + f.d && f.j < j + d) out.push(f);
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
      if (!s) continue;
      // no road across a hill or mountain: one of the two L-shaped (one turn) ways between the ports must be clear
      const a = this.region(rx, rz), pair = a && this.portPair(a, s);
      if (pair) {
        const [pa, pb] = pair, m = 3;
        const blocked = (i1, j1, i2, j2) => this.landformsIn(Math.min(i1, i2) - m, Math.min(j1, j2) - m,
          Math.abs(i2 - i1) + 2 * m + 1, Math.abs(j2 - j1) + 2 * m + 1).length > 0;
        const viaX = blocked(pa.i, pa.j, pb.i, pa.j) || blocked(pb.i, pa.j, pb.i, pb.j);
        const viaZ = blocked(pa.i, pa.j, pa.i, pb.j) || blocked(pa.i, pb.j, pb.i, pb.j);
        if (viaX && viaZ) return null;
      }
      return s;
    }
    return null;
  }

  /** Routes every road that may cross the cell rectangle (they are cached, so this is cheap after the first call). */
  ensureArea(i, j, w, d) {
    const rx0 = Math.floor(i / REGION) - 2, rx1 = Math.floor((i + w - 1) / REGION) + 1;
    const rz0 = Math.floor(j / REGION) - 2, rz1 = Math.floor((j + d - 1) / REGION) + 1;
    for (let rx = rx0; rx <= rx1; rx++) {
      for (let rz = rz0; rz <= rz1; rz++) {
        if (!this.region(rx, rz)) continue;
        for (const axis of [0, 1]) this.link(rx, rz, axis, { i, j, w, d });
      }
    }
  }

  /**
   * The road from the settlement of region (rx, rz) to its neighbour along an axis, routed on first use and cached.
   * With an area, a road whose search box cannot reach the area is left for later (returns undefined).
   * @param {{ i: number, j: number, w: number, d: number }} [area]
   * @returns {Link | null | undefined}
   */
  link(rx, rz, axis, area) {
    const key = `${rx},${rz},${axis}`;
    if (this.links.has(key)) return this.links.get(key);
    const a = this.region(rx, rz);
    const b = a && this.neighbour(rx, rz, axis);
    const pair = b ? this.portPair(a, b) : null;
    if (!a || !b || !pair) { this.links.set(key, null); return null; }
    const [pa, pb] = pair;
    if (area) {
      const bi0 = Math.min(pa.i, pb.i) - ROUTE_MARGIN_WIDE, bi1 = Math.max(pa.i, pb.i) + ROUTE_MARGIN_WIDE;
      const bj0 = Math.min(pa.j, pb.j) - ROUTE_MARGIN_WIDE, bj1 = Math.max(pa.j, pb.j) + ROUTE_MARGIN_WIDE;
      if (bi1 < area.i || bi0 >= area.i + area.w || bj1 < area.j || bj0 >= area.j + area.d) return undefined;
    }
    const path = this.route(pa, pb, RUN) ?? this.route(pa, pb, RUN, ROUTE_MARGIN_WIDE) ?? this.route(pa, pb, 1, ROUTE_MARGIN_WIDE);
    let link = null;
    if (path) { link = { id: key, a, b, pa, pb, path }; this.addRoad(link); } else this.failed++;
    this.links.set(key, link);
    return link;
  }

  /** Every road that starts or ends at a settlement (routing the missing ones). @returns {Link[]} */
  linksOf(s) {
    const out = [];
    for (const axis of [0, 1]) {
      const own = this.link(s.rx, s.rz, axis);
      if (own) out.push(own);
      for (let k = 1; k <= 2; k++) {
        const rx = axis ? s.rx : s.rx - k, rz = axis ? s.rz - k : s.rz;
        if (!this.region(rx, rz)) continue;
        const l = this.link(rx, rz, axis);
        if (l && l.b === s) out.push(l);
        break;   // the nearest settlement on that side is the only one that may link to s
      }
    }
    return out;
  }

  /**
   * The street graph of a settlement in world metres (street centrelines of the model, footprints.streets, turned
   * and placed): nodes at street ends and crossings, the node of every port and the node nearest the centre.
   * @returns {Streets}
   */
  streets(s) {
    let g = this.streetCache.get(s.id);
    if (g) return g;
    const cx = (s.i + s.w / 2) * CELL, cz = (s.j + s.d / 2) * CELL;
    const segs = (footprints.streets[s.slug] ?? []).map(([x0, z0, x1, z1]) => {
      const a = turn(x0, z0, s.r), b = turn(x1, z1, s.r);
      return [cx + a.x, cz + a.z, cx + b.x, cz + b.z];
    });
    /** @type {{ x: number, z: number }[]} */
    const nodes = [];
    const nodeAt = (x, z) => {
      let k = nodes.findIndex((n) => Math.abs(n.x - x) < 0.6 && Math.abs(n.z - z) < 0.6);
      if (k < 0) { k = nodes.length; nodes.push({ x, z }); }
      return k;
    };
    const onSeg = segs.map(() => /** @type {number[]} */ ([]));
    segs.forEach((g1, a) => {
      onSeg[a].push(nodeAt(g1[0], g1[1]), nodeAt(g1[2], g1[3]));
      segs.forEach((g2, b) => {
        if (b <= a) return;
        const h1 = Math.abs(g1[1] - g1[3]) < 0.01, h2 = Math.abs(g2[1] - g2[3]) < 0.01;
        if (h1 === h2) return;
        const [h, v] = h1 ? [g1, g2] : [g2, g1];
        const x = v[0], z = h[1];
        const inH = x >= Math.min(h[0], h[2]) - 0.6 && x <= Math.max(h[0], h[2]) + 0.6;
        const inV = z >= Math.min(v[1], v[3]) - 0.6 && z <= Math.max(v[1], v[3]) + 0.6;
        if (inH && inV) { const k = nodeAt(x, z); onSeg[a].push(k); onSeg[b].push(k); }
      });
    });
    const adj = nodes.map(() => /** @type {number[]} */ ([]));
    segs.forEach((g1, a) => {
      const horiz = Math.abs(g1[1] - g1[3]) < 0.01;
      const list = [...new Set(onSeg[a])].sort((p, q) => (horiz ? nodes[p].x - nodes[q].x : nodes[p].z - nodes[q].z));
      for (let k = 0; k + 1 < list.length; k++) { adj[list[k]].push(list[k + 1]); adj[list[k + 1]].push(list[k]); }
    });
    const nearest = (x, z) => nodes.reduce((best, n, k) => (dist2(n.x - x, n.z - z) < dist2(nodes[best].x - x, nodes[best].z - z) ? k : best), 0);
    g = { nodes, adj, portNode: s.ports.map((p) => nearest(p.x, p.z)), centre: nearest(cx, cz) };
    this.streetCache.set(s.id, g);
    return g;
  }

  /** Shortest street route between two nodes of a settlement (Dijkstra on the small street graph): node list. */
  streetRoute(g, from, to) {
    const dist = g.nodes.map(() => Infinity), prev = g.nodes.map(() => -1), done = g.nodes.map(() => false);
    dist[from] = 0;
    for (;;) {
      let u = -1;
      for (let k = 0; k < dist.length; k++) if (!done[k] && dist[k] < Infinity && (u < 0 || dist[k] < dist[u])) u = k;
      if (u < 0 || u === to) break;
      done[u] = true;
      for (const v of g.adj[u]) {
        const nd = dist[u] + Math.sqrt(dist2(g.nodes[u].x - g.nodes[v].x, g.nodes[u].z - g.nodes[v].z));
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
      }
    }
    if (dist[to] === Infinity) return [from, to];
    const out = [];
    for (let k = to; k >= 0; k = prev[k]) out.push(k);
    return out.reverse();
  }

  /** The two ports that face each other best (short distance, pointing towards the other settlement). */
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
   * A* over (cell, direction, straight run). Moves: straight on, or a 90° turn when the current straight run is at
   * least `run` tiles long or the cell is near one of the two ports. No U-turns, no diagonals. Settlements and the
   * start area are walls; other roads may be crossed (they become T junctions or crossroads).
   * @returns {{ i: number, j: number }[] | null}
   */
  route(pa, pb, run, margin = ROUTE_MARGIN) {
    const i0 = Math.min(pa.i, pb.i) - margin, j0 = Math.min(pa.j, pb.j) - margin;
    const W = Math.max(pa.i, pb.i) + margin - i0 + 1, D = Math.max(pa.j, pb.j) + margin - j0 + 1;
    const blocked = new Uint8Array(W * D);
    for (const s of this.featuresIn(i0, j0, W, D)) {
      for (let x = Math.max(s.i, i0); x < Math.min(s.i + s.w, i0 + W); x++) {
        for (let z = Math.max(s.j, j0); z < Math.min(s.j + s.d, j0 + D); z++) blocked[(x - i0) * D + (z - j0)] = 1;
      }
    }
    for (const h of this.homes) {
      for (let x = h.i - ROAD_CLEAR; x <= h.i + ROAD_CLEAR; x++) {
        for (let z = h.j - ROAD_CLEAR; z <= h.j + ROAD_CLEAR; z++) {
          const li = x - i0, lj = z - j0;
          if (li >= 0 && li < W && lj >= 0 && lj < D) blocked[li * D + lj] = 1;
        }
      }
    }
    const R = Math.max(1, run);
    const N = W * D * 4 * R;
    const g = new Float32Array(N).fill(Infinity);
    const parent = new Int32Array(N).fill(-1);
    const sid = (li, lj, dir, k) => ((li * D + lj) * 4 + dir) * R + (k - 1);
    const near = (ci, cj) => Math.max(Math.abs(ci - pa.i), Math.abs(cj - pa.j)) <= NEAR
      || Math.max(Math.abs(ci - pb.i), Math.abs(cj - pb.j)) <= NEAR;
    const hEst = (ci, cj) => Math.abs(ci - pb.i) + Math.abs(cj - pb.j);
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
      if (++expanded > 400000) return null;
      const gc = g[cur];
      const canTurn = k >= R || near(ci, cj);
      for (const nd of [dir, (dir + 1) % 4, (dir + 3) % 4]) {
        if (nd !== dir && !canTurn) continue;
        const ni = li + DX[nd], nj = lj + DZ[nd];
        if (ni < 0 || nj < 0 || ni >= W || nj >= D || blocked[ni * D + nj]) continue;
        const nk = nd === dir ? Math.min(k + 1, R) : 1;
        const ns = sid(ni, nj, nd, nk);
        const ng = gc + 1 + (nd === dir ? 0 : 2);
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
    let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
    for (const c of path) { i0 = Math.min(i0, c.i); i1 = Math.max(i1, c.i); j0 = Math.min(j0, c.j); j1 = Math.max(j1, c.j); }
    link.box = { i0, i1, j0, j1 };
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
    set(path[0], (pa.dir + 2) % 4);                       // into the settlement's own road
    set(path[path.length - 1], (pb.dir + 2) % 4);
    for (let k = 0; k + 1 < path.length; k++) {
      const a = path[k], b = path[k + 1];
      const d = dirOf(b.i - a.i, b.j - a.j);
      set(a, d);
      set(b, (d + 2) % 4);
    }
  }

  /** Road cells in a cell rectangle (routes them first). @returns {{ i: number, j: number, mask: number }[]} */
  roadsIn(i, j, w, d) {
    this.ensureArea(i, j, w, d);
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

  /**
   * Ground of a hill or mountain at a cell: null if it is a slope or something stands there, else the height (m)
   * of its highest ground above the map's 0.3 m level. Cells outside the landform give 0.
   * @param {Settlement} l
   */
  landformCell(l, i, j) {
    const t = terrainOf(l.slug);
    if (!t) return null;
    const cx = (l.i + l.w / 2) * CELL, cz = (l.j + l.d / 2) * CELL;
    const p = turn((i + 0.5) * CELL - cx, (j + 0.5) * CELL - cz, (4 - l.r) % 4);   // back into the unturned model
    const col = Math.floor(p.x / CELL + t.w / 2), row = Math.floor(p.z / CELL + t.d / 2);
    if (col < 0 || row < 0 || col >= t.w || row >= t.d) return 0;
    const v = t.cells[row * t.w + col];
    return v === 255 ? null : v / 100;
  }

  /**
   * True if the map's small decorations (forest, lake, fields) may not go on the rectangle: a settlement, a big forest
   * or a road is there, or a hill or mountain whose cells there are not all flat and free.
   */
  decorBlocked(i, j, w, d) {
    for (const f of this.featuresIn(i, j, w, d)) {
      if (!f.landform) return true;
      for (let x = i; x < i + w; x++) for (let z = j; z < j + d; z++) if (this.landformCell(f, x, z) === null) return true;
    }
    return this.roadsIn(i, j, w, d).length > 0;
  }

  /** How high (m) a small decoration has to be lifted to sit on a hill's or mountain's flat ground there (0 off them). */
  decorLift(i, j, w, d) {
    let lift = 0;
    for (const l of this.landformsIn(i, j, w, d)) {
      for (let x = i; x < i + w; x++) for (let z = j; z < j + d; z++) lift = Math.max(lift, (this.landformCell(l, x, z) ?? 0) + 0.02);
    }
    return lift;
  }

  /** True if a settlement, a big forest, a hill, a mountain or a road lies on any cell of the rectangle (player buildings cannot go there). */
  blockedRect(i, j, w, d) {
    if (this.featuresIn(i, j, w, d).length) return true;
    return this.roadsIn(i, j, w, d).length > 0;
  }

  /** Height (m) of the settlement covering a world point, 0 if none (camera collision). */
  heightAt(x, z) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    const s = this.featuresIn(i, j, 1, 1)[0];
    return s ? DEF[s.slug].h : 0;
  }
}

/** Decoded cell terrain of a hill or mountain model: 255 = blocked, else cm above the rim. */
const TERRAIN = new Map();
/** @returns {{ w: number, d: number, cells: Uint8Array } | null} */
function terrainOf(slug) {
  if (TERRAIN.has(slug)) return TERRAIN.get(slug);
  const t = /** @type {Record<string, { w: number, d: number, rows: string[] }>} */ (terrainRows)[slug];
  let out = null;
  if (t) {
    const cells = new Uint8Array(t.w * t.d).fill(255);
    t.rows.forEach((row, r) => {
      let c = 0;
      for (const [, ch, n] of row.matchAll(/([a-z#])(\d+)/g)) {
        const v = ch === '#' ? 255 : ch.charCodeAt(0) - 97;
        for (let k = 0; k < Number(n); k++) cells[r * t.w + c++] = v;
      }
    });
    out = { w: t.w, d: t.d, cells };
  }
  TERRAIN.set(slug, out);
  return out;
}

/** Binary min-heap of state ids; ties go to the larger g (deeper nodes first), which keeps A* narrow on open ground. */
export class Heap {
  constructor() { this.ids = []; this.f = []; this.g = []; }
  get size() { return this.ids.length; }
  less(a, b) { return this.f[a] < this.f[b] || (this.f[a] === this.f[b] && this.g[a] > this.g[b]); }
  swap(a, b) {
    [this.ids[a], this.ids[b]] = [this.ids[b], this.ids[a]];
    [this.f[a], this.f[b]] = [this.f[b], this.f[a]];
    [this.g[a], this.g[b]] = [this.g[b], this.g[a]];
  }
  push(id, f, g) {
    this.ids.push(id); this.f.push(f); this.g.push(g);
    let k = this.ids.length - 1;
    while (k > 0) { const p = (k - 1) >> 1; if (!this.less(k, p)) break; this.swap(k, p); k = p; }
  }
  pop() {
    const top = this.ids[0];
    const last = this.ids.length - 1;
    this.swap(0, last);
    this.ids.pop(); this.f.pop(); this.g.pop();
    let k = 0;
    for (;;) {
      const l = 2 * k + 1, r = l + 1;
      let m = k;
      if (l < this.ids.length && this.less(l, m)) m = l;
      if (r < this.ids.length && this.less(r, m)) m = r;
      if (m === k) break;
      this.swap(k, m); k = m;
    }
    return top;
  }
}
