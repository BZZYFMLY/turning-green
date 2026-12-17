// Road routing off the main thread: a road search takes 10–500 ms on hilly ground, which would make the 3D view stutter.
// The worker builds the same world from the seed and the tuning (the generator is deterministic, so its settlements
// and levels are the same as the page's), routes the roads of the requested area (the whole playing area, nearest to
// the camera first) one by one, and posts each one back. Several workers share an area (part / parts: every parts-th
// region, or with a shared queue the next region nobody took yet); the page passes each one's links on to the others
// (relay), so none searches a link twice.
// With the Rust engine (engine: 'wasm') the worker loads its own copy of the WebAssembly module first.
import { createWorld } from '../../../game/src/sim/terrain/v2/world.js';
import { initWasm } from '../../../game/src/sim/terrain/v2/wasm.js';
import wasmUrl from '../../../game/src/sim/terrain/v2/terrain.wasm?url';

let world = null, worldKey = '', area = null, token = 0, posted = 0;

onmessage = async (e) => {
  const m = e.data;
  const key = `${m.generation}|${m.seed}|${m.size}|${m.engine}|${JSON.stringify(m.cfg)}`;
  if (m.engine === 'wasm') await initWasm(() => fetch(wasmUrl));
  if (key !== worldKey) {
    world = createWorld(m.seed, m.cfg, m.size, m.engine);
    if (m.shared) world.shareLevels(m.shared);   // the level blocks shared with the page and the other workers
    worldKey = key; posted = 0;
  }
  if (m.relay) { for (const r of m.relay) world.settlements.accept(r.id, r.data); return; }
  area = { i: m.i, j: m.j, w: m.w, d: m.d, focus: m.focus, part: m.part ?? 0, parts: m.parts ?? 1, queue: m.queue ? new Int32Array(m.queue) : null };
  const mine = ++token;
  setTimeout(() => work(mine), 0);
};

function work(mine) {
  if (mine !== token || !world) return;
  const sm = world.settlements;
  const done = sm.ensureArea(area.i, area.j, area.w, area.d, 30, area.focus, area.part, area.parts, area.queue);
  const entries = sm.log.slice(posted).map((e) => ({
    id: e.id, failed: !!e.failed, isolated: !!e.isolated,
    link: e.link ? { id: e.link.id, path: e.link.path, pa: { dir: e.link.pa.dir }, pb: { dir: e.link.pb.dir } } : null,
  }));
  posted = sm.log.length;
  postMessage({ key: worldKey, entries, done, progress: sm.progress });
  // (waiting for the other workers' links: a little later)
  if (!done) setTimeout(() => work(mine), sm.waiting ? 15 : 0);
}
