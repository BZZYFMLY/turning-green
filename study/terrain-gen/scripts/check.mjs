// Self-check of the terrain generator (plans/map-generation-plan.md 3.2, Önellenőrzés): `npm run check [seeds]`.
// For every seed (default 100) it checks the rules the game's `npm run simulate` will check later, then prints the
// level hash of seeds 1–5 for the Node ↔ browser comparison (the study page shows the hash of its seed).
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTerrain, levelHash, CLIFF_LEVELS } from '../src/gen/terrain.js';
import { createWorld } from '../src/gen/world.js';
import { CONFIG } from '../src/gen/config.js';
import { MAPGEN } from '../../../game/src/config/mapgen.js';

const SEEDS = Number(process.argv[2]) || 100;
const ROAD_SEEDS = Math.min(SEEDS, 20);
const GEN_DIR = fileURLToPath(new URL('../src/gen/', import.meta.url));
const failures = [];
const fail = (seed, msg) => { if (failures.length < 40) failures.push(`seed ${seed}: ${msg}`); else failures.length++; };

// 1. no browser-dependent maths in src/gen/ (the rule of game/scripts/determinism.js)
const FORBIDDEN = /Math\.(sin|cos|tan|asin|acos|atan2?|sinh|cosh|tanh|exp|expm1|log|log1p|log2|log10|pow|cbrt|hypot)\b|\*\*/;
for (const f of readdirSync(GEN_DIR)) {
  // comments out (kept line by line, so the line numbers stay right)
  const code = readFileSync(GEN_DIR + f, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/.*$/gm, '');
  code.split('\n').forEach((line, n) => {
    if (FORBIDDEN.test(line)) failures.push(`src/gen/${f}:${n + 1}: forbidden maths: ${line.trim()}`);
  });
}

// 0. the game's copy of the tuning (game/src/config/mapgen.js, written by SAVE) holds the same values
if (JSON.stringify(MAPGEN) !== JSON.stringify(CONFIG)) failures.push('game/src/config/mapgen.js differs from src/gen/config.js: press SAVE in the study');

const t0 = performance.now();
let settlementCount = 0, roadCount = 0, roadFails = 0, routeMs = 0;
for (let s = 1; s <= SEEDS; s++) {
  const t = createTerrain(s);
  // 2. the guarantee zone of every home (120 cells): land, no cliff, gentle (≤ 1 level per cell)
  const zoneCells = Math.floor(CONFIG.homeZone / 5);
  for (const h of t.homes) {
    let worst = 0, water = 0;
    for (let di = -zoneCells; di <= zoneCells; di += 3) for (let dj = -zoneCells; dj <= zoneCells; dj += 3) {
      if (di * di + dj * dj > zoneCells * zoneCells) continue;
      const i = h.i + di, j = h.j + dj, a = t.levelAt(i, j);
      if (a <= 0) water++;
      worst = Math.max(worst, Math.abs(a - t.levelAt(i + 1, j)), Math.abs(a - t.levelAt(i, j + 1)));
    }
    if (water) fail(s, `home ${h.i},${h.j}: ${water} water corners in the guarantee zone`);
    if (worst > 1) fail(s, `home ${h.i},${h.j}: a slope of ${worst} levels per cell in the guarantee zone`);
  }
  // 3. a mountain (level ≥ 150) 2–6 km from every home, none closer than 2 km
  t.homes.forEach((h, k) => {
    let near = 0, tooClose = 0;
    for (let a = 0; a < 32; a++) {
      const ang = (a / 32) * Math.PI * 2;
      for (let r = 250; r <= CONFIG.mountainNear; r += 250) {
        const v = t.rawAt(h.x + Math.cos(ang) * r, h.z + Math.sin(ang) * r);
        if (v >= 150) { if (r < 2000) tooClose = Math.max(tooClose, v); else near = Math.max(near, v); }
      }
    }
    if (!near) fail(s, `home ${k}: no mountain 2–6 km away`);
    if (tooClose) fail(s, `home ${k}: ${Math.round(tooClose)} m high ground closer than 2 km`);
  });
  // 4. no level above the highest peak; cliffs exist only outside the guarantee zones (sampled)
  for (let a = -60; a <= 60; a++) for (let b = -60; b <= 60; b++) {
    const i = a * 211 + 1000, j = b * 197 + 1000, v = t.levelAt(i, j);
    if (v > CONFIG.maxPeak) fail(s, `level ${v} above maxPeak at ${i},${j}`);
  }
  // 5. settlements and roads around the first home (3 × 3 km, the first ROAD_SEEDS seeds: routing is slow): settlements on dry, not too steep ground; every road cell
  //    on land, at most one level between its corners, never inside a settlement (plan 4.3)
  if (s > ROAD_SEEDS) continue;
  const w = createWorld(s);
  const sm = w.settlements;
  const r0 = performance.now();
  sm.ensureArea(-150, -150, 600, 600);
  routeMs += performance.now() - r0;
  for (const st of sm.settlementsIn(-150, -150, 600, 600)) {
    settlementCount++;
    if (st.pad <= 0) fail(s, `settlement ${st.id} below the sea level`);
    if (w.levelAt(st.i + (st.w >> 1), st.j + (st.d >> 1)) !== st.pad) fail(s, `settlement ${st.id}: the pad is not level`);
  }
  for (const c of sm.roadsIn(-600, -600, 1400, 1400)) {
    roadCount++;
    const v = [w.levelAt(c.i, c.j), w.levelAt(c.i + 1, c.j), w.levelAt(c.i, c.j + 1), w.levelAt(c.i + 1, c.j + 1)];
    if (Math.min(...v) <= 0) fail(s, `road cell ${c.i},${c.j} on water`);
    if (Math.max(...v) - Math.min(...v) > 1) fail(s, `road cell ${c.i},${c.j} steeper than one level (${v.join(',')})`);
    if (sm.settlementsIn(c.i, c.j, 1, 1).length) fail(s, `road cell ${c.i},${c.j} inside a settlement`);
  }
  roadFails += sm.failed;
}
const ms = performance.now() - t0;

// 6. determinism: the hash of seeds 1–5 (compare with the study page, Determinizmus panel)
const hashes = [1, 2, 3, 4, 5].map((s) => `${s}:${levelHash(createWorld(s))}`).join('  ');
const again = [1, 2, 3, 4, 5].map((s) => `${s}:${levelHash(createWorld(s))}`).join('  ');
if (hashes !== again) failures.push('two generations of the same seed differ');

console.log(`terrain-gen check: ${SEEDS} seeds in ${(ms / 1000).toFixed(1)} s, cliff threshold ${CLIFF_LEVELS} levels`);
console.log(`settlements ${settlementCount}, road cells ${roadCount}, roads not found ${roadFails}, routing ${(routeMs / 1000).toFixed(1)} s`);
console.log(`level hashes  ${hashes}`);
if (failures.length) {
  console.log(`FAILED (${failures.length}):\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('OK');
