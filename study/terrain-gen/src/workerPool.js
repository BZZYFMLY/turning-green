// The view workers (meshWorker.js): each builds the same world as the page and computes, on request, the 3D view's
// terrain nodes and the 2D map's tiles off the main thread. Shared by view3d.js and map2d.js.
const VIEW_WORKERS = 2;

export class WorkerPool {
  constructor(n = VIEW_WORKERS) {
    this.workers = Array.from({ length: n }, () => {
      const wk = new Worker(new URL('./meshWorker.js', import.meta.url), { type: 'module' });
      wk.onmessage = (e) => { const cb = this.waiting.get(e.data.id); this.waiting.delete(e.data.id); cb?.(e.data); };
      return wk;
    });
    /** @type {Map<number, (m: any) => void>} */
    this.waiting = new Map();
    this.next = 0;
    this.id = 0;
    this.key = '';
  }

  /** A new world (a new key every time: answers for the past one are told apart by it). */
  setWorld(t) {
    this.key = `${++this.id}|${t.seed}`;
    const world = { key: this.key, seed: t.seed, cfg: t.cfg, size: t.size, engine: t.engine, shared: t.sharedLevels };
    for (const wk of this.workers) wk.postMessage({ world });
    return this.key;
  }

  /** To every worker (in order with the rest of its messages). */
  broadcast(msg) { for (const wk of this.workers) wk.postMessage({ key: this.key, ...msg }); }

  /** One request to the next worker; the answer comes to the callback. Returns its id. */
  run(msg, cb) {
    const id = ++this.id;
    this.waiting.set(id, cb);
    this.workers[this.next++ % this.workers.length].postMessage({ key: this.key, id, ...msg });
    return id;
  }
}

export const pool = new WorkerPool();
