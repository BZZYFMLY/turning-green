// Times the industry (game/src/sim/terrain/v2/industry.js, terrain-wasm/src/industry.rs) on the Rust engine: placing one of each
// industrial building around every home, their roads, the links to the settlement roads; JavaScript against Rust,
// and whether both give the same: npm run bench:industry [seed]
import { readFileSync } from 'node:fs';
import { createWorld } from '../../../game/src/sim/terrain/v2/world.js';
import { initWasmSync } from '../../../game/src/sim/terrain/v2/wasm.js';
import { CONFIG } from '../src/config.js';
import { createIndustry, createIndustryJs } from '../../../game/src/sim/terrain/v2/industry.js';
import { START_BUILDINGS } from '../../../game/src/sim/terrain/v2/settlements.js';
initWasmSync(readFileSync(new URL('../../../game/src/sim/terrain/v2/terrain.wasm', import.meta.url)));
const seed = Number(process.argv[2]) || 1;
const run = (make) => {
  const w = createWorld(seed, CONFIG, 'medium', 'wasm');
  for (const h of w.homes) for (const b of START_BUILDINGS) w.buildings.add(b.slug, h.i + b.di, h.j + b.dj, b.w, b.d);
  for (const h of w.homes) w.settlements.ensureArea(h.i - 250, h.j - 250, 500, 500);
  const ind = make(w);
  let t0 = performance.now();
  ind.place();
  const tp = performance.now() - t0;
  const roads = [];
  t0 = performance.now();
  for (let l = ind.nextRoad(); l !== undefined; l = ind.nextRoad()) if (l) { roads.push(l); w.settlements.addRoad(l); }
  const tr = performance.now() - t0;
  t0 = performance.now();
  w.homes.forEach((_, k) => { const l = ind.linkHome(k); if (l) { roads.push(l); w.settlements.addRoad(l); } });
  const tl = performance.now() - t0;
  const sig = JSON.stringify([ind.sites.map((s) => [s.slug, s.i, s.j, s.port.i, s.port.j]), roads.map((l) => [l.pa, l.pb, l.path])]);
  return { sig, tp, tr, tl, n: ind.sites.length, roads: roads.length, linked: ind.nets.filter((n) => n.linked).length };
};
const a = run(createIndustryJs), b = run(createIndustry);
console.log(`seed ${seed}: ${a.n} buildings, ${a.roads} roads, ${a.linked} linked; JS place ${a.tp.toFixed(0)} ms roads ${a.tr.toFixed(0)} ms links ${a.tl.toFixed(0)} ms; Rust place ${b.tp.toFixed(0)} ms roads ${b.tr.toFixed(0)} ms links ${b.tl.toFixed(0)} ms; ${a.sig === b.sig ? 'JS = Rust' : 'DIFFERENT'}`);
if (a.sig !== b.sig) { for (let k = 0; k < a.sig.length; k++) if (a.sig[k] !== b.sig[k]) { console.log(a.sig.slice(k - 200, k + 100)); console.log(b.sig.slice(k - 200, k + 100)); break; } }
