// @ts-check
// The industrial buildings of the study (spec/buildings-and-tech-tree.md "Ipari utak", "Teherforgalom"): around every
// home one of each industrial building of the game, on buildable ground, with the industrial roads of the spec: every
// building from its road port to the nearest earlier industrial road or port (at most 60 cells), and the network once
// to the nearest settlement road (the start buildings: at most 400 cells). Deterministic: the seed, the terrain and
// the settlement roads decide; the roads are added to the world's road network like the settlement roads.
import footprints from '../../../../game/src/config/footprints.js';
import { CELL } from './terrain.js';
import { buildProbe } from './buildProbe.js';
import { START_BUILDINGS } from './settlements.js';
import { hash3 } from './noise.js';
import { wasmIndustryNew, wasmIndustryNextRoad, wasmIndustryLinkHome } from './wasm.js';

/** The industrial buildings with a road (spec "Ipari utak"), the big ones first (they need the most room). */
export const INDUSTRY = ['coal-mine', 'uranium-mine', 'loading-warehouse', 'oil-refinery', 'nuclear-plant', 'power-station',
  'oil-drilling-rig', 'uranium-enrichment-plant', 'factory', 'powerplant', 'gas-drilling-rig'];
/** cells: the ring around a home where they go (outside the start area the road search keeps free, inside the sure
 *  flat zone) */
const RING_MIN = 45, RING_MAX = 80, STEP = 3;
/** cells: the spec's reach of a building's road and of a network's road to the settlements (the start buildings') */
const LINK_REACH = 60, START_REACH = 400;
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
const TURN = 2;

/**
 * @typedef {{ slug: string, i: number, j: number, w: number, d: number, home: number, port: { i: number, j: number, dir: number } }} Site
 * @typedef {{ path: { i: number, j: number, level: number }[], pa: { i: number, j: number, dir: number }, pb: { i: number, j: number, dir: number }, industrial: true }} Link
 */

/**
 * The industry of a world: in Rust on the Rust engine (terrain-wasm/src/industry.rs, the same buildings and roads;
 * createIndustryJs is its reference, npm run check compares them).
 * @param {import('./world.js').World} w
 */
export function createIndustry(w) {
  if (!(w.engine === 'wasm' && /** @type {any} */ (w.fields)?.rust)) return createIndustryJs(w);
  const h = /** @type {any} */ (w).wasmHandle;
  const port = (slug) => footprints.ports[slug]?.[0]?.x ?? 0;
  const slugs = [...START_BUILDINGS.map((b) => b.slug), ...INDUSTRY];
  /** @type {Site[]} */
  const sites = [];
  // (until place: the start buildings, as createIndustryJs lists them)
  w.homes.forEach((hm, k) => {
    for (const b of START_BUILDINGS) {
      const fp = footprints.models[b.slug], i = Math.floor(hm.x / CELL) + b.di, j = Math.floor(hm.z / CELL) + b.dj;
      sites.push({ slug: b.slug, i, j, w: fp.w, d: fp.d, home: k, port: { i: Math.floor(((i + fp.w / 2) * CELL + port(b.slug)) / CELL), j: j + fp.d, dir: 2 } });
    }
  });
  const nets = w.homes.map(() => ({ linked: false }));
  function place() {
    const starts = START_BUILDINGS.map((b) => { const fp = footprints.models[b.slug]; return [b.di, b.dj, fp.w, fp.d, port(b.slug)]; });
    const kinds = INDUSTRY.map((slug) => { const fp = footprints.models[slug]; return [fp.w, fp.d, port(slug)]; });
    const list = wasmIndustryNew(h, starts, kinds, w.buildings.all());
    sites.length = 0;
    for (const r of list) {
      const s = { slug: slugs[r.kind], i: r.i, j: r.j, w: r.w, d: r.d, home: r.home, port: { i: r.pi, j: r.pj, dir: 2 } };
      sites.push(s);
      if (r.kind >= START_BUILDINGS.length) w.buildings.add(s.slug, s.i, s.j, s.w, s.d);
    }
  }
  const asLink = (l) => (l ? { ...l, industrial: /** @type {true} */ (true) } : l);
  const nextRoad = () => asLink(wasmIndustryNextRoad(h));
  return {
    sites, nets, place, nextRoad,
    internalRoads() { const out = []; for (let l = nextRoad(); l !== undefined; l = nextRoad()) if (l) out.push(l); return out; },
    linkHome(k) { const l = asLink(wasmIndustryLinkHome(h, k)); if (l) nets[k].linked = true; return l; },
  };
}

/** The industry in JavaScript: the reference of the Rust one. @param {import('./world.js').World} w */
export function createIndustryJs(w) {
  /** @type {Site[]} */
  const sites = [];
  /** per home: the cells of its industrial network (ports and roads) and whether it reaches a settlement road */
  const nets = w.homes.map(() => ({ cells: new Set(), linked: false }));
  const portOf = (slug, i, j, wd, dd) => {
    const p = footprints.ports[slug]?.[0] ?? { x: 0, z: dd * CELL / 2 };
    return { i: Math.floor(((i + wd / 2) * CELL + p.x) / CELL), j: j + dd, dir: 2 };   // (all ports face +z, unturned)
  };
  // the start buildings (registered by the view) come first in every home's order: the earliest ports of its network
  w.homes.forEach((h, k) => {
    for (const b of START_BUILDINGS) {
      const fp = footprints.models[b.slug], i = Math.floor(h.x / CELL) + b.di, j = Math.floor(h.z / CELL) + b.dj;
      sites.push({ slug: b.slug, i, j, w: fp.w, d: fp.d, home: k, port: portOf(b.slug, i, j, fp.w, fp.d) });
    }
  });

  /** Places the industrial buildings of every home (once; after the start buildings are registered). */
  function place() {
    w.homes.forEach((h, k) => {
      const hi = Math.floor(h.x / CELL), hj = Math.floor(h.z / CELL);
      // the candidate centres: a grid in the ring, nearest first, from an angle of the seed
      const cand = [];
      for (let a = -RING_MAX; a <= RING_MAX; a += STEP) for (let b = -RING_MAX; b <= RING_MAX; b += STEP) {
        const r2 = a * a + b * b;
        if (r2 < RING_MIN * RING_MIN || r2 > RING_MAX * RING_MAX) continue;
        cand.push({ a, b, r2, t: hash3(w.seed ^ 0x1d5, hi + a, hj + b) });
      }
      cand.sort((p, q) => p.r2 - q.r2 || p.t - q.t);
      for (const slug of INDUSTRY) {
        const fp = footprints.models[slug];
        for (const c of cand) {
          const i = hi + c.a - (fp.w >> 1), j = hj + c.b - (fp.d >> 1);
          // one free cell around (spec "Pálya"), and the row in front of the port free too
          if (w.buildings.in(i - 1, j - 1, fp.w + 2, fp.d + 3).length) continue;
          if (buildProbe(w, i, j, fp.w, fp.d + 1).reasons.length) continue;
          const port = portOf(slug, i, j, fp.w, fp.d);
          w.buildings.add(slug, i, j, fp.w, fp.d);
          sites.push({ slug, i, j, w: fp.w, d: fp.d, home: k, port });
          break;
        }
      }
    });
  }

  /** Whether a cell can carry an industrial road: dry, no building, settlement or cliff; its level (or null). */
  function cellLevel(i, j) {
    if (w.buildings.in(i, j, 1, 1).length || w.settlements.settlementsIn(i, j, 1, 1).length) return null;
    const c = [w.levelAt(i, j), w.levelAt(i + 1, j), w.levelAt(i, j + 1), w.levelAt(i + 1, j + 1)];
    if (Math.max(...c) - Math.min(...c) > 2) return null;
    if (w.isWater(i, j) || w.isWater(i + 1, j) || w.isWater(i, j + 1) || w.isWater(i + 1, j + 1)) return null;
    return Math.floor((c[0] + c[1] + c[2] + c[3]) / 4 + 0.5);
  }

  /**
   * The cheapest road from a port to any target cell (A* with turns; a step 1, a turn +2, at most one level a cell),
   * in the box of `reach` cells around the port. @returns {Link | null}
   */
  function search(port, isTarget, reach, goal) {
    const i0 = port.i - reach, j0 = port.j - reach, W = 2 * reach + 1;
    const lv = new Map(), level = (i, j) => {
      const key = i * 100003 + j;
      if (!lv.has(key)) lv.set(key, isTarget(i, j) ? roadLevel(i, j) : cellLevel(i, j));
      return lv.get(key);
    };
    const h = goal ? (i, j) => Math.abs(i - goal.i) + Math.abs(j - goal.j) : () => 0;
    const g = new Map(), prev = new Map(), heap = [];
    const push = (s, f) => { heap.push([f, s]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const key = (i, j, d) => ((i - i0) * W + (j - j0)) * 4 + d;
    if (level(port.i, port.j) === null) return null;
    const s0 = key(port.i, port.j, port.dir);
    g.set(s0, 0);
    push(s0, h(port.i, port.j));
    let expanded = 0;
    while (heap.length && expanded++ < 400000) {
      const [, s] = pop(), d = s & 3, cell = s >> 2, i = i0 + Math.floor(cell / W), j = j0 + (cell % W), gs = g.get(s);
      if (isTarget(i, j) && s !== s0) {
        const path = [];
        for (let q = s; q !== undefined; q = prev.get(q)) { const c = q >> 2, ci = i0 + Math.floor(c / W), cj = j0 + (c % W); path.push({ i: ci, j: cj, level: /** @type {number} */ (level(ci, cj)) }); }
        path.reverse();
        const a = path[path.length - 2] ?? path[0], b = path[path.length - 1];
        const din = b.i > a.i ? 1 : b.i < a.i ? 3 : b.j > a.j ? 2 : 0;
        return { path, pa: port, pb: { i: b.i, j: b.j, dir: din }, industrial: true };
      }
      const here = /** @type {number} */ (level(i, j));
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (d + 2) % 4 && s !== s0) continue;
        const ni = i + DX[nd], nj = j + DZ[nd];
        if (ni < i0 || nj < j0 || ni >= i0 + W || nj >= j0 + W) continue;
        const nl = level(ni, nj);
        if (nl === null || Math.abs(nl - here) > 1) continue;
        const ns = key(ni, nj, nd), ng = gs + 1 + (nd === d ? 0 : TURN);
        if (ng >= (g.get(ns) ?? Infinity)) continue;
        g.set(ns, ng); prev.set(ns, s);
        push(ns, ng + h(ni, nj));
      }
    }
    return null;
  }
  /** a road cell's level (settlements.js: the first road sets it); for a port, the ground */
  function roadLevel(i, j) {
    const r = w.settlements.roadsIn(i, j, 1, 1)[0];
    return r ? r.level : cellLevel(i, j) ?? w.levelAt(i, j);
  }

  /** The road of the next building inside its home's network (to the nearest earlier road or port), in the order the
   *  buildings were placed; undefined when every building has had its turn. @returns {Link | null | undefined} */
  let next = 0;
  function nextRoad() {
    if (next >= sites.length) return undefined;
    const s = sites[next++], net = nets[s.home];
    const link = net.cells.size ? search(s.port, (i, j) => net.cells.has(`${i},${j}`), LINK_REACH, null) : null;
    net.cells.add(`${s.port.i},${s.port.j}`);
    if (link) for (const c of link.path) net.cells.add(`${c.i},${c.j}`);
    return link;
  }

  /** The roads inside every home's network at once. @returns {Link[]} */
  function internalRoads() {
    const out = [];
    for (const s of sites) {
      const net = nets[s.home];
      const link = net.cells.size ? search(s.port, (i, j) => net.cells.has(`${i},${j}`), LINK_REACH, null) : null;
      net.cells.add(`${s.port.i},${s.port.j}`);
      if (!link) continue;
      for (const c of link.path) net.cells.add(`${c.i},${c.j}`);
      out.push(link);
    }
    return out;
  }

  /**
   * The road from a home's network to the nearest settlement road, once there is one within START_REACH (settlement
   * roads arrive over time). @returns {Link | null}
   */
  function linkHome(k) {
    const net = nets[k];
    if (net.linked) return null;
    const h = w.homes[k], hi = Math.floor(h.x / CELL), hj = Math.floor(h.z / CELL);
    // the nearest settlement road cell to the home, and the network cell nearest to it
    let best = null, bd = Infinity;
    for (const r of w.settlements.roadsIn(hi - START_REACH, hj - START_REACH, 2 * START_REACH + 1, 2 * START_REACH + 1)) {
      if (net.cells.has(`${r.i},${r.j}`)) continue;
      const dd = Math.abs(r.i - hi) + Math.abs(r.j - hj);
      if (dd < bd) { bd = dd; best = r; }
    }
    if (!best) return null;
    let from = null, fd = Infinity;
    for (const c of net.cells) {
      const [ci, cj] = /** @type {string} */ (c).split(',').map(Number), dd = Math.abs(ci - best.i) + Math.abs(cj - best.j);
      if (dd < fd) { fd = dd; from = { i: ci, j: cj }; }
    }
    if (!from) return null;
    const goal = { i: best.i, j: best.j };
    const isRoad = (i, j) => !net.cells.has(`${i},${j}`) && w.settlements.roadsIn(i, j, 1, 1).length > 0;
    let link = null;
    for (let dir = 0; dir < 4 && !link; dir++) link = search({ i: from.i, j: from.j, dir }, isRoad, Math.min(START_REACH, fd + 40), goal);
    if (!link) return null;
    net.linked = true;
    for (const c of link.path) net.cells.add(`${c.i},${c.j}`);
    return link;
  }

  return { sites, nets, place, nextRoad, internalRoads, linkHome };
}
