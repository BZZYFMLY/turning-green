// Times the vegetation scatter (plans/done/map-generation-plan.md 4.4) per 32 × 32-cell chunk: npm run bench:veg [seed]
// On the Rust engine's world (levels, lakes, rivers, roads in WebAssembly), the routed area around the first home;
// every chunk twice: cold (its levels not yet cached) and warm. Prints JS and, if the engine has it, Rust.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createWorld } from '../../../game/src/sim/terrain/v2/world.js';
import { initWasmSync } from '../../../game/src/sim/terrain/v2/wasm.js';
import { CONFIG } from '../src/config.js';
import { createVegetation, CHUNK } from '../../../game/src/sim/terrain/v2/vegetation.js';

initWasmSync(readFileSync(fileURLToPath(new URL('../../../game/src/sim/terrain/v2/terrain.wasm', import.meta.url))));
const seed = Number(process.argv[2]) || 645959;
const w = createWorld(seed, CONFIG, 'medium', 'wasm');
const h = w.homes[0];
w.settlements.ensureArea(h.i - 300, h.j - 300, 600, 600);
const c0 = Math.floor((h.i - 256) / CHUNK), c1 = Math.floor((h.j - 256) / CHUNK), N = 16;   // 16 × 16 chunks = 2.6 km square
const chunks = [];
for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) chunks.push([c0 + a, c1 + b]);

function time(fn) {
  let items = 0;
  const t0 = performance.now();
  for (const [ci, cj] of chunks) items += fn(ci, cj).n;
  return { ms: (performance.now() - t0) / chunks.length, items };
}
const veg = createVegetation(w);
const cold = time(veg.scatterJs);   // (the first pass also computes the level blocks)
console.log(`seed ${seed}: ${chunks.length} chunks (2.6 × 2.6 km), ${cold.items} elements; first pass (levels computed too) ${cold.ms.toFixed(2)} ms / chunk`);
if (!veg.scatterRust) { console.log('no Rust scatter (engine)'); process.exit(0); }
// alternating rounds, the best of each (the machine's noise only ever adds time)
const best = { js: Infinity, rust: Infinity };
for (let round = 0; round < 7; round++) {
  best.js = Math.min(best.js, time(veg.scatterJs).ms);
  best.rust = Math.min(best.rust, time(veg.scatterRust).ms);
}
console.log(`JS   ${best.js.toFixed(3)} ms / chunk`);
console.log(`Rust ${best.rust.toFixed(3)} ms / chunk`);
console.log(`Rust is ${(best.js / best.rust).toFixed(2)} × as fast`);
