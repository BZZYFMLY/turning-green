// Times the Rust / WebAssembly engine stage by stage and prints a fingerprint of every stage's output, so two builds
// of the module can be compared (the same fingerprints: the same bits; the times: which one is faster).
//   npm run bench:wasm [-- path/to/terrain.wasm] [rounds]
// Stages: 1 M corner levels (rawGrid), 200 k single points (rawAt) and approximate points (rawApprox), the whole road
// network of the small playing area (seeds 1, 2, 3, 8: block levels, settlements, A*), 3D view nodes graded to those
// roads (fine and coarse; routing not timed), map tiles, the vegetation scatter of 64 chunks. Each stage on a fresh world, best of rounds.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTerrain } from '../../../game/src/sim/terrain/v2/terrain.js';
import { createWorld } from '../../../game/src/sim/terrain/v2/world.js';
import { initWasmSync, wasmRoadAdd, wasmNodeArrays } from '../../../game/src/sim/terrain/v2/wasm.js';
import { computeTileArrays } from '../../../game/src/world/terrain/mapTile.js';
import { createVegetation, CHUNK } from '../../../game/src/sim/terrain/v2/vegetation.js';
import { CONFIG } from '../src/config.js';

const file = process.argv[2] && !/^\d+$/.test(process.argv[2]) ? process.argv[2] : fileURLToPath(new URL('../../../game/src/sim/terrain/v2/terrain.wasm', import.meta.url));
const rounds = Number(process.argv.find((a, k) => k >= 2 && /^\d+$/.test(a))) || 3;
initWasmSync(readFileSync(file));

/** FNV-1a over the bytes of typed arrays / numbers. */
function fnv() {
  let h = 0x811c9dc5;
  const add = (/** @type {ArrayBufferView} */ v) => {
    const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    for (let k = 0; k < b.length; k++) h = Math.imul(h ^ b[k], 0x01000193);
  };
  return { add, num: (/** @type {number} */ x) => add(new Float64Array([x])), get: () => (h >>> 0).toString(16).padStart(8, '0') };
}

const stages = {
  rawGrid() {
    const f = fnv();
    for (const seed of [1, 2]) {
      const t = createTerrain(seed, CONFIG, 'medium', 'wasm');
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) f.add(t.rawGrid(a * 128 - 200, b * 128 - 200, 127, 127));
    }
    return f.get();   // 2 seeds × 16 boxes × 129² ≈ 0.53 M corners
  },
  rawAt() {
    const f = fnv();
    const t = createTerrain(3, CONFIG, 'medium', 'wasm');
    for (let k = 0; k < 100000; k++) f.num(t.rawAt((k % 400) * 7.3 - 900, Math.floor(k / 400) * 9.1 - 700));
    return f.get();
  },
  rawApprox() {
    const f = fnv();
    const t = createTerrain(4, CONFIG, 'medium', 'wasm');
    for (let k = 0; k < 100000; k++) f.num(t.rawApprox((k % 400) * 40 - 4000, Math.floor(k / 400) * 40 - 3000));
    return f.get();
  },
  roads() {
    const f = fnv();
    for (const seed of [1, 2, 3, 8]) {
      const w = createWorld(seed, CONFIG, 'small', 'wasm');
      const A = w.rules.area;
      const i0 = Math.floor(A.x0 / 5), j0 = Math.floor(A.z0 / 5);
      w.settlements.ensureArea(i0, j0, Math.ceil(A.x1 / 5) - i0, Math.ceil(A.z1 / 5) - j0);
      for (const l of w.settlements.paths) for (const c of l.path) f.add(new Int32Array([c.i, c.j, c.level]));
    }
    return f.get();
  },
  ...(() => {
    // the nodes and the tiles on one routed world (its routing is not timed)
    const world = () => {
      const w = createWorld(1, CONFIG, 'medium', 'wasm');
      w.settlements.ensureArea(-150, -150, 600, 600);
      for (const l of w.settlements.paths) wasmRoadAdd(w.wasmHandle, l);
      w.settlements.paths.forEach((l) => w.settlements.addRoad(l));
      return w;
    };
    return {
      nodes: {
        setup: world,
        run(w) {
          const f = fnv();
          for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
            const n = wasmNodeArrays(w.wasmHandle, a * 32 - 32, b * 32 - 32, 32);
            f.add(n.pos); f.add(n.nor); f.add(n.col);
          }
          for (const [i, j, c] of [[0, 0, 512], [-512, 512, 512], [512, -512, 256], [-1024, 0, 1024]]) {
            const n = wasmNodeArrays(w.wasmHandle, i, j, c);
            f.add(n.pos); f.add(n.nor); f.add(n.col);
          }
          return f.get();
        },
      },
      tiles: {
        setup: world,
        run(w) {
          const f = fnv();
          for (const [mpp, tx, tz] of [[5, 0, 0], [5, 1, 0], [10, 0, 0], [10, -1, 1], [22.5, 1, -1], [45, 0, 0], [113.90625, 0, 0]]) {
            const t = computeTileArrays(w, mpp, tx, tz);
            f.add(t.heights); f.add(t.rgba);
          }
          return f.get();
        },
      },
    };
  })(),
  veg: {
    setup() {
      const w = createWorld(645959, CONFIG, 'medium', 'wasm');
      const h = w.homes[0];
      w.settlements.ensureArea(h.i - 200, h.j - 200, 400, 400);
      return { w, veg: createVegetation(w), c0: Math.floor((h.i - 128) / CHUNK), c1: Math.floor((h.j - 128) / CHUNK) };
    },
    run({ veg, c0, c1 }) {
      const f = fnv();
      for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
        const r = veg.scatterRust(c0 + a, c1 + b);
        f.add(r.v); f.add(r.p);
      }
      return f.get();
    },
  },
};

const only = process.env.STAGES ? process.env.STAGES.split(',') : null;
const out = {};
for (const [name, st] of Object.entries(stages)) {
  if (only && !only.includes(name)) continue;
  let best = Infinity, sig = '';
  for (let r = 0; r < rounds; r++) {
    // a fresh world each round for the stages that build it (the caches would make later rounds cheaper)
    const ctx = typeof st === 'function' ? null : st.setup();
    const t0 = performance.now();
    sig = typeof st === 'function' ? st() : st.run(ctx);
    best = Math.min(best, performance.now() - t0);
  }
  out[name] = { ms: Math.round(best), sig };
  console.log(`${name.padEnd(10)} ${String(Math.round(best)).padStart(6)} ms  ${sig}`);
}
if (process.env.JSON_OUT) (await import('node:fs')).writeFileSync(process.env.JSON_OUT, JSON.stringify(out));
