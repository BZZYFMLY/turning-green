// @ts-check
// The game's map from the terrain generator (plans/done/terrain-integration-plan.md 3., 4.): the world of a seed, its road
// network routed over the whole playing area, and the decided links as plain data (cache, workers, tests).
// Pure and deterministic; runs in Node too. The browser's preparation (workers, cache, the engine's loading) is
// src/map/prepareMap.js; it uses these functions.
//
// Determinism: every link is a function of the seed (the road search does not read the roads already laid), but a
// road cell shared by two roads gets the level of the road laid first (settlements.js addRoad). Workers decide the
// links in any order, so the game never keeps their order: installLinks lays every road again in the order of its id.
import { createWorld } from './v2/world.js';
import { CELL } from './v2/terrain.js';
import { ROAD_KIND } from './v2/settlements.js';
import { MAPGEN } from '../../config/mapgen.js';

/** The map generation of this game version: v2 = sim/terrain/v2 (frozen once released; a new map is v3). */
export const MAP_VERSION = 2;
/** @typedef {import('../../config/worldSizes.js').WorldSize} WorldSize */
/** @typedef {'js' | 'wasm'} Engine */
/** @typedef {import('./v2/world.js').World} World */
/**
 * A decided link: the road between two settlements, or null (no road: no neighbour, or the search failed).
 * id: "rx,rz,axis" (axis 0 / 1: to the next region; "r": the rescue link of a settlement no own link reached).
 * @typedef {{ id: string, failed?: boolean, isolated?: boolean,
 *   data: null | { b: [number, number], pa: { i: number, j: number, dir: number }, pb: { i: number, j: number, dir: number },
 *     path: { i: number, j: number, level: number, kind: number }[] } }} LinkEntry
 */

/**
 * The world of a seed with the game's tuning (no roads yet).
 * @param {number} seed @param {WorldSize} size @param {Engine} engine
 */
export function createMapWorld(seed, size, engine) {
  return createWorld(seed | 0, { ...MAPGEN }, size, engine);
}

/** The playing area in cells, as the road search takes it (the study's settlementLayer.js). @param {World} w */
export function routeArea(w) {
  const A = w.rules.area, i = Math.floor(A.x0 / CELL), j = Math.floor(A.z0 / CELL);
  return { i, j, w: Math.ceil(A.x1 / CELL) - i, d: Math.ceil(A.z1 / CELL) - j };
}

/**
 * Routes the whole playing area in this thread (Node, tests, the fallback without workers). Seconds.
 * @param {World} w
 */
export function routeAll(w) {
  const a = routeArea(w);
  w.settlements.ensureArea(a.i, a.j, a.w, a.d);
  return w;
}

/** Compares two link ids in the fixed order ("rx,rz,axis", numbers first, the rescue "r" after the axes). */
export function compareIds(p, q) {
  const a = p.split(','), b = q.split(',');
  for (let k = 0; k < 3; k++) {
    if (a[k] === b[k]) continue;
    const x = a[k] === 'r' ? 9 : Number(a[k]), y = b[k] === 'r' ? 9 : Number(b[k]);
    return x - y;
  }
  return 0;
}

/**
 * Every link decided in a world (a routed one, or one a worker routed part of), as plain data in the order of the ids.
 * @param {World} w @returns {LinkEntry[]}
 */
export function exportLinks(w) {
  const sm = w.settlements, out = [];
  const flags = new Map(sm.log.map((e) => [e.id, e]));
  for (const [id, link] of sm.links) {
    const f = flags.get(id);
    /** @type {LinkEntry} */
    const e = { id, data: link ? {
      b: [link.b.rx, link.b.rz],
      pa: { i: link.pa.i, j: link.pa.j, dir: link.pa.dir }, pb: { i: link.pb.i, j: link.pb.j, dir: link.pb.dir },
      path: link.path.map((c) => ({ i: c.i, j: c.j, level: c.level, kind: c.kind ?? ROAD_KIND.surface })),
    } : null };
    if (f?.failed) e.failed = true;
    if (f?.isolated) e.isolated = true;
    out.push(e);
  }
  return out.sort((p, q) => compareIds(p.id, q.id));
}

/**
 * Lays the decided links into a world that has none yet, in the order of their ids (the same road levels whoever
 * decided them and in whatever order). The farm fields follow the roads, so they are made again afterwards.
 * @param {World} w @param {LinkEntry[]} entries
 */
export function installLinks(w, entries) {
  const sm = w.settlements;
  if (sm.links.size) throw new Error('installLinks: the world has links already');
  const sorted = [...entries].sort((p, q) => compareIds(p.id, q.id));
  for (const e of sorted) {
    if (e.failed) sm.failed++;
    if (e.isolated) sm.isolated++;
    if (!e.data) { sm.links.set(e.id, null); continue; }
    const [rx, rz] = e.id.split(',').map(Number);
    const a = sm.region(rx, rz), b = sm.region(e.data.b[0], e.data.b[1]);
    if (!a || !b) throw new Error(`installLinks: ${e.id} joins no settlement (another map?)`);
    const link = { id: e.id, a, b, pa: portOf(a, e.data.pa), pb: portOf(b, e.data.pb), path: e.data.path };
    sm.links.set(e.id, link);
    sm.addRoad(link);
  }
  /** @type {any} */ (w).routed = true;
  return w;
}

/** The settlement's own port object at a place (the link keeps a reference to it, as the road search does). */
function portOf(s, p) {
  return s.ports.find((o) => o.i === p.i && o.j === p.j && o.dir === p.dir) ?? { ...p };
}

/**
 * The fingerprint of a routed map: the settlements of the playing area, every link and every road cell (level, kind,
 * connections). Two players with the same hash have the same map.
 * @param {World} w
 */
export function mapHash(w) {
  let h = 0x811c9dc5;
  const word = (v) => { h = Math.imul(h ^ (v & 0xffff), 0x01000193); h = Math.imul(h ^ ((v >>> 16) & 0xffff), 0x01000193); };
  const text = (s) => { for (let k = 0; k < s.length; k++) word(s.charCodeAt(k)); };
  const a = routeArea(w);
  for (const s of w.settlements.settlementsIn(a.i, a.j, a.w, a.d).sort((p, q) => (p.id < q.id ? -1 : 1))) {
    text(s.id); text(s.slug); word(s.i); word(s.j); word(s.w); word(s.d); word(s.r); word(s.pad);
  }
  for (const e of exportLinks(w)) {
    text(e.id); word(e.failed ? 1 : 0); word(e.isolated ? 1 : 0);
    if (e.data) for (const c of e.data.path) { word(c.i); word(c.j); word(c.level); word(c.kind); }
  }
  const cells = w.settlements.roadsIn(a.i, a.j, a.w, a.d, true).sort((p, q) => p.i - q.i || p.j - q.j);
  for (const c of cells) { word(c.i); word(c.j); word(c.mask); word(c.level); word(c.kind); }
  return { hash: (h >>> 0).toString(16).padStart(8, '0'), links: w.settlements.links.size, roadCells: cells.length };
}

/**
 * The world routed in `parts` pieces as the browser's route workers do (each takes every parts-th region, or the next
 * free one from a shared queue), every link one part decides passed on to the others; then the links laid in their
 * order. In one thread, step by step: for the test that the network does not depend on the number of workers
 * (plans/done/terrain-integration-plan.md 3.7).
 * @param {number} seed @param {WorldSize} size @param {Engine} engine @param {number} parts @param {boolean} queued
 */
export function routeInParts(seed, size, engine, parts, queued) {
  const worlds = Array.from({ length: parts }, () => createMapWorld(seed, size, engine));
  const queue = queued ? new Int32Array(new SharedArrayBuffer(12)) : null;
  const a = routeArea(worlds[0]);
  const posted = worlds.map(() => 0), done = worlds.map(() => false);
  for (let round = 0; done.some((d) => !d); round++) {
    if (round > 1e6) throw new Error('routeInParts: no progress');
    for (let k = 0; k < parts; k++) {
      if (done[k]) continue;
      const sm = worlds[k].settlements;
      // a small budget, as the workers' slices: the parts take turns
      done[k] = sm.ensureArea(a.i, a.j, a.w, a.d, 30, null, k, parts, queue);
      const fresh = sm.log.slice(posted[k]);
      posted[k] = sm.log.length;
      for (const en of fresh) {
        if (en.id.endsWith(',r')) continue;   // the rescues are not passed on (the study's routeWorker.js)
        const data = en.link && { path: en.link.path, pa: en.link.pa, pb: en.link.pb };
        worlds.forEach((o, m) => { if (m !== k) o.settlements.accept(en.id, data); });
      }
    }
  }
  return mergeLinks(worlds.map(exportLinks));
}

/** The union of several parts' decided links (the same id decided twice is the same link). @param {LinkEntry[][]} lists */
export function mergeLinks(lists) {
  const byId = new Map();
  for (const list of lists) for (const e of list) {
    const have = byId.get(e.id);
    // a relayed link carries no flags and, if relayed as null, no data: the deciding part's entry wins
    if (!have || (!have.data && e.data) || (e.failed && !have.failed) || (e.isolated && !have.isolated)) byId.set(e.id, e);
  }
  return [...byId.values()].sort((p, q) => compareIds(p.id, q.id));
}

/**
 * The decided links in a compact form for the cache and for posting between threads: the paths in one Int32Array
 * (i, j, level, kind per cell), the rest small plain data.
 * @param {LinkEntry[]} entries
 */
export function packLinks(entries) {
  let n = 0;
  for (const e of entries) if (e.data) n += e.data.path.length * 4;
  const cells = new Int32Array(n);
  let k = 0;
  const meta = entries.map((e) => {
    if (!e.data) return { id: e.id, failed: !!e.failed, isolated: !!e.isolated, d: null };
    const d = e.data, at = k;
    for (const c of d.path) { cells[k++] = c.i; cells[k++] = c.j; cells[k++] = c.level; cells[k++] = c.kind; }
    return { id: e.id, failed: !!e.failed, isolated: !!e.isolated, d: { b: d.b, pa: d.pa, pb: d.pb, at, n: d.path.length } };
  });
  return { meta, cells };
}

/** @param {ReturnType<typeof packLinks>} packed @returns {LinkEntry[]} */
export function unpackLinks(packed) {
  const { meta, cells } = packed;
  return meta.map((m) => {
    /** @type {LinkEntry} */
    const e = { id: m.id, data: null };
    if (m.failed) e.failed = true;
    if (m.isolated) e.isolated = true;
    if (m.d) {
      const path = [];
      for (let k = m.d.at, end = m.d.at + m.d.n * 4; k < end; k += 4) path.push({ i: cells[k], j: cells[k + 1], level: cells[k + 2], kind: cells[k + 3] });
      e.data = { b: m.d.b, pa: m.d.pa, pb: m.d.pb, path };
    }
    return e;
  });
}

/**
 * The finished map of a seed in this thread: routed, then laid again from its links (the order of the ids).
 * @param {number} seed @param {WorldSize} size @param {Engine} engine
 */
export function buildMapSync(seed, size, engine) {
  const links = exportLinks(routeAll(createMapWorld(seed, size, engine)));
  return installLinks(createMapWorld(seed, size, engine), links);
}
