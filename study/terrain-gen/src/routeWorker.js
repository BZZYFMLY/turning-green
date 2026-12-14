// Road routing off the main thread: a road search takes 10–500 ms on hilly ground, which would make the 3D view stutter.
// The worker builds the same world from the seed and the tuning (the generator is deterministic, so its settlements
// and levels are the same as the page's), routes the roads of the requested area one by one, and posts each one back.
import { createWorld } from './gen/world.js';

let world = null, worldKey = '', area = null, token = 0;

onmessage = (e) => {
  const { seed, cfg, i, j, w, d } = e.data;
  const key = `${seed}|${JSON.stringify(cfg)}`;
  if (key !== worldKey) { world = createWorld(seed, cfg); worldKey = key; }
  area = { i, j, w, d };
  const mine = ++token;
  setTimeout(() => work(mine), 0);
};

function work(mine) {
  if (mine !== token || !world) return;
  const sm = world.settlements, before = sm.paths.length;
  const done = sm.ensureArea(area.i, area.j, area.w, area.d, 30);
  for (const l of sm.paths.slice(before)) postMessage({ key: worldKey, link: { id: l.id, path: l.path, pa: { dir: l.pa.dir }, pb: { dir: l.pb.dir } } });
  postMessage({ key: worldKey, failed: sm.failed, done });
  if (!done) setTimeout(() => work(mine), 0);
}
