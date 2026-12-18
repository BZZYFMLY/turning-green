// Road routing off the main thread (plans/done/terrain-integration-plan.md 4.; the study's routeWorker.js): the worker
// builds the same world from the seed (the generator is deterministic), routes its share of the playing area's
// regions (every parts-th, or with a shared queue the next free one) in slices, and posts every decided link back.
// The page passes each worker's links on to the others (relay), so none searches a link twice.
import { initWasm } from '../sim/terrain/v2/wasm.js';
import { createMapWorld, routeArea } from '../sim/terrain/map.js';
import wasmUrl from '../sim/terrain/v2/terrain.wasm?url';

let world = null, area = null, posted = 0, job = 0;

onmessage = async (e) => {
  const m = e.data;
  if (m.relay) { for (const r of m.relay) world?.settlements.accept(r.id, r.data); return; }
  if (m.start) {
    const mine = ++job;
    if (m.engine === 'wasm') await initWasm(() => fetch(wasmUrl));
    world = createMapWorld(m.seed, m.size, m.engine);
    if (m.shared) world.shareLevels(m.shared);
    const a = routeArea(world);
    area = { ...a, part: m.part, parts: m.parts, queue: m.queue ? new Int32Array(m.queue) : null };
    posted = 0;
    setTimeout(() => work(mine), 0);
  }
};

function work(mine) {
  if (mine !== job || !world) return;
  const sm = world.settlements;
  const done = sm.ensureArea(area.i, area.j, area.w, area.d, 30, null, area.part, area.parts, area.queue);
  const entries = sm.log.slice(posted).map((en) => ({
    id: en.id, failed: !!en.failed, isolated: !!en.isolated,
    data: en.link ? {
      b: [en.link.b.rx, en.link.b.rz],
      pa: { i: en.link.pa.i, j: en.link.pa.j, dir: en.link.pa.dir }, pb: { i: en.link.pb.i, j: en.link.pb.j, dir: en.link.pb.dir },
      path: en.link.path.map((c) => ({ i: c.i, j: c.j, level: c.level, kind: c.kind ?? 0 })),
    } : null,
  }));
  posted = sm.log.length;
  postMessage({ job: mine, entries, done, progress: sm.progress });
  if (!done) setTimeout(() => work(mine), sm.waiting ? 15 : 0);
}
