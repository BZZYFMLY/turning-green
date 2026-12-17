// The study's settlements and roads: the game's layer (game/src/world/terrain/SettlementLayer.js draws them) with the
// study's own road routing. The roads are routed for the whole playing area in workers (routeWorker.js; each takes
// every n-th region, or the next free one from a shared queue) and arrive one by one; every link one worker decides is
// passed on to the others, so none searches it again. (The game routes the map before it starts: src/map/prepareMap.js.)
import { CELL } from '../../../game/src/sim/terrain/v2/terrain.js';
import { SettlementLayer as GameSettlementLayer } from '../../../game/src/world/terrain/SettlementLayer.js';

/** Route workers: as many as the machine has cores to spare (1–4). */
const ROUTE_WORKERS = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));

export class SettlementLayer extends GameSettlementLayer {
  /** @param {import('three').Scene} scene */
  constructor(scene) {
    super(scene);
    this.lastAreaKey = '';
    this.workers = Array.from({ length: ROUTE_WORKERS }, (_, part) => {
      const wk = new Worker(new URL('./routeWorker.js', import.meta.url), { type: 'module' });
      wk.onmessage = (e) => this.onWorker(part, e.data);
      return wk;
    });
    this.parts = [];
  }

  onWorker(part, m) {
    const w = this.world;
    if (!w || m.key !== this.worldKey) return;
    const relay = [];
    for (const en of m.entries) {
      if (this.decided.has(en.id)) continue;
      this.decided.add(en.id);
      if (en.failed) this.workerFailed++;
      if (en.isolated) this.workerIsolated++;
      if (!en.id.endsWith(',r')) relay.push({ id: en.id, data: en.link && { path: en.link.path, pa: en.link.pa, pb: en.link.pb } });
      if (en.link && !w.settlements.links.has(en.link.id)) {
        w.settlements.links.set(en.link.id, en.link);
        w.settlements.addRoad(en.link);
        // the terrain next to the new road is graded (cuts and embankments): rebuild those nodes
        let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
        for (const c of en.link.path) { i0 = Math.min(i0, c.i); j0 = Math.min(j0, c.j); i1 = Math.max(i1, c.i); j1 = Math.max(j1, c.j); }
        this.onRoad?.(i0 - 3, j0 - 3, i1 + 4, j1 + 4, en.link);
      }
    }
    if (relay.length) this.workers.forEach((wk, k) => { if (k !== part) wk.postMessage({ ...this.workerWorld(), relay }); });
    this.parts[part] = { done: m.done, progress: m.progress };
    const ps = this.parts.filter(Boolean);
    this.routing = ps.length < this.workers.length || ps.some((p) => !p.done);
    this.progress = ps.length ? { done: ps.reduce((n, p) => n + p.progress.done, 0), total: ps.reduce((n, p) => n + p.progress.total, 0) } : null;
  }

  /** What a worker needs to build the same world. */
  workerWorld() {
    const w = this.world;
    return { generation: this.generation, seed: w.seed, cfg: w.cfg, size: w.size, engine: w.engine, shared: /** @type {any} */ (w).sharedLevels };
  }

  /** @param {import('../../../game/src/sim/terrain/v2/world.js').World} world */
  setWorld(world) {
    super.setWorld(world);
    this.routing = true;
    this.workerFailed = 0;
    this.workerIsolated = 0;
    this.decided = new Set();
    this.parts = [];
    this.progress = null;
    this.lastAreaKey = '';
    // a new key on every regeneration (also with the same settings): the workers start over and post every road again
    this.generation = (this.generation ?? 0) + 1;
    // the regions handed out one by one to whichever worker is free; without cross-origin isolation every worker
    // takes every n-th region
    this.queue = globalThis.crossOriginIsolated && this.workers.length > 1 ? new SharedArrayBuffer(12) : null;
    this.worldKey = `${this.generation}|${world.seed}|${world.size}|${world.engine}|${JSON.stringify(world.cfg)}`;
  }

  /** Called every frame with the view's target: the routing goes on nearest to the camera first, then the drawing. */
  update(target) {
    const w = this.world;
    if (!w) return;
    const ci = Math.floor(target.x / CELL), cj = Math.floor(target.z / CELL);
    const key = `${Math.floor(target.x / 500)},${Math.floor(target.z / 500)}`;
    // (with the shared queue the order is fixed at the start: the workers must share it, so it does not follow the camera)
    if (key !== this.lastAreaKey && (this.routing || !this.lastAreaKey) && !(this.queue && this.lastAreaKey)) {
      this.lastAreaKey = key;
      const A = w.rules.area, i0 = Math.floor(A.x0 / CELL), j0 = Math.floor(A.z0 / CELL);
      const parts = this.workers.length;
      this.workers.forEach((wk, part) => wk.postMessage({ ...this.workerWorld(),
        i: i0, j: j0, w: Math.ceil(A.x1 / CELL) - i0, d: Math.ceil(A.z1 / CELL) - j0, focus: { i: ci, j: cj }, part, parts, queue: this.queue }));
    }
    super.update(target);
  }
}
