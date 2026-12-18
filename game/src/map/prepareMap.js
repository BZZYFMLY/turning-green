// @ts-check
// The map's preparation before a game (plans/done/terrain-integration-plan.md 4.): the engine (WASM, or the JavaScript
// fallback), the road network of the whole playing area from the cache or routed in workers, then the world laid from
// the links in the order of their ids (sim/terrain/map.js), so every player gets the very same map.
import { loadEngine } from './engine.js';
import { getMap, putMap } from './mapCache.js';
import { createSharedLevels } from '../sim/terrain/v2/sharedLevels.js';
import { MAP_VERSION, createMapWorld, routeArea, installLinks, mergeLinks, exportLinks, packLinks, unpackLinks } from '../sim/terrain/map.js';
import { Terrain } from '../sim/terrain/Terrain.js';
import { setTerrainProvider } from '../sim/terrain/provider.js';

/** @typedef {import('../sim/terrain/map.js').WorldSize} WorldSize */
/** @typedef {{ phase: 'engine' | 'cache' | 'roads' | 'world', done: number, total: number }} Progress */

/** The last prepared map (a reload of the same game, a return to the room) and the one being prepared. */
let last = /** @type {{ key: string, terrain: Terrain } | null} */ (null);
let pending = /** @type {{ key: string, promise: Promise<Terrain>, listeners: Set<(p: Progress) => void> } | null} */ (null);

export const mapKey = (seed, size) => `v${MAP_VERSION}|${seed | 0}|${size}`;

/**
 * The map of a seed and world size, ready for a game. Asking again for the same map while it is being prepared waits
 * for the same work (the lobby starts it, the game scene takes it over).
 * @param {number} seed @param {WorldSize} size @param {(p: Progress) => void} [onProgress]
 * @returns {Promise<Terrain>}
 */
export function prepareMap(seed, size, onProgress) {
  const key = mapKey(seed, size);
  if (last?.key === key) { onProgress?.({ phase: 'world', done: 1, total: 1 }); return Promise.resolve(last.terrain); }
  if (pending?.key === key) { if (onProgress) pending.listeners.add(onProgress); return pending.promise; }
  const listeners = new Set(onProgress ? [onProgress] : []);
  const report = (p) => { for (const fn of listeners) fn(p); };
  const promise = build(seed, size, report).then((terrain) => {
    last = { key, terrain };
    if (pending?.key === key) pending = null;
    return terrain;
  }, (e) => { if (pending?.key === key) pending = null; throw e; });
  pending = { key, promise, listeners };
  return promise;
}

/** The prepared map if it is ready (else null). @param {number} seed @param {WorldSize} size */
export function preparedMap(seed, size) { return last?.key === mapKey(seed, size) ? last.terrain : null; }
// the Simulation takes the prepared map from here (a restore, a replay in the page)
setTerrainProvider(preparedMap);

/** @param {number} seed @param {WorldSize} size @param {(p: Progress) => void} report */
async function build(seed, size, report) {
  report({ phase: 'engine', done: 0, total: 1 });
  const engine = await loadEngine();
  const key = mapKey(seed, size);
  report({ phase: 'cache', done: 0, total: 1 });
  let links = null;
  const cached = await getMap(key).catch(() => null);
  if (cached) { try { links = unpackLinks(cached); } catch { links = null; } }
  if (!links) {
    links = await routeInWorkers(seed, size, engine, report).catch((e) => {
      console.warn('terrain: routing in workers failed, routing here', e);
      return routeHere(seed, size, engine, report);
    });
    putMap(key, packLinks(links)).catch(() => {});
  }
  report({ phase: 'world', done: 0, total: 1 });
  await frame();
  let world;
  try { world = installLinks(createMapWorld(seed, size, engine), links); } catch (e) {
    if (!cached) throw e;
    // a cache from another build of the same version: route again
    console.warn('terrain: the cached map does not fit, routing again', e);
    links = await routeInWorkers(seed, size, engine, report);
    putMap(key, packLinks(links)).catch(() => {});
    world = installLinks(createMapWorld(seed, size, engine), links);
  }
  report({ phase: 'world', done: 1, total: 1 });
  return new Terrain(world, { size, engine, links });
}

const frame = () => new Promise((r) => setTimeout(r, 0));

/** How many route workers: the cores but one, 1..4. */
function workerCount() {
  const n = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2;
  return Math.max(1, Math.min(4, n - 1));
}

/**
 * The playing area's roads in route workers; resolves with every decided link.
 * @param {number} seed @param {WorldSize} size @param {'js' | 'wasm'} engine @param {(p: Progress) => void} report
 * @returns {Promise<import('../sim/terrain/map.js').LinkEntry[]>}
 */
function routeInWorkers(seed, size, engine, report) {
  return new Promise((resolve, reject) => {
    const parts = workerCount();
    // the shared queue and level blocks only with cross-origin isolation (not on GitHub Pages or in CrazyGames' frame)
    const isolated = !!globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
    const queue = isolated && parts > 1 ? new SharedArrayBuffer(12) : null;
    const shared = isolated ? createSharedLevels(createMapWorld(seed, size, 'js').settlements.area) : null;
    const decided = new Map();
    const state = Array.from({ length: parts }, () => ({ done: false, progress: { done: 0, total: 1 } }));
    let finished = false;
    const workers = Array.from({ length: parts }, (_, part) => {
      const wk = new Worker(new URL('./routeWorker.js', import.meta.url), { type: 'module' });
      wk.onerror = (e) => { if (!finished) { finished = true; workers.forEach((w) => w.terminate()); reject(e); } };
      wk.onmessage = (e) => {
        if (finished) return;
        const m = e.data, relay = [];
        for (const en of m.entries) {
          const have = decided.get(en.id);
          if (!have || (en.data && !have.data)) decided.set(en.id, en);
          if (!en.id.endsWith(',r')) relay.push({ id: en.id, data: en.data && { path: en.data.path, pa: en.data.pa, pb: en.data.pb } });
        }
        if (relay.length) workers.forEach((w, k) => { if (k !== part) w.postMessage({ relay }); });
        state[part] = { done: m.done, progress: m.progress };
        const done = state.reduce((n, s) => n + s.progress.done, 0), total = state.reduce((n, s) => n + s.progress.total, 0);
        report({ phase: 'roads', done, total });
        if (state.every((s) => s.done)) {
          finished = true;
          workers.forEach((w) => w.terminate());
          resolve(mergeLinks([[...decided.values()]]));
        }
      };
      return wk;
    });
    workers.forEach((wk, part) => wk.postMessage({ start: true, seed, size, engine, part, parts, queue, shared }));
  });
}

/**
 * The fallback without workers: routed in this thread in slices, so the page still draws its progress.
 * @param {number} seed @param {WorldSize} size @param {'js' | 'wasm'} engine @param {(p: Progress) => void} report
 */
async function routeHere(seed, size, engine, report) {
  const w = createMapWorld(seed, size, engine), a = routeArea(w), sm = w.settlements;
  while (!sm.ensureArea(a.i, a.j, a.w, a.d, 40)) {
    report({ phase: 'roads', done: sm.progress?.done ?? 0, total: sm.progress?.total ?? 1 });
    await frame();
  }
  return exportLinks(w);
}
