// Self-check of the terrain generator (plans/done/map-generation-plan.md 3.2, Önellenőrzés): `npm run check [seeds]`.
// For every seed (default 100) it checks the rules the game's `npm run simulate` will check later, then prints the
// level hash of seeds 1–5 for the Node ↔ browser comparison (the study page shows the hash of its seed).
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTerrain, levelHash, CLIFF_LEVELS, lakeReach, LAKE_DAM, HOME_WARP } from '../../../game/src/sim/terrain/v2/terrain.js';
import { createWorld } from '../../../game/src/sim/terrain/v2/world.js';
import { initWasmSync, wasmRoadAdd } from '../../../game/src/sim/terrain/v2/wasm.js';
import { buildNodeArrays } from '../../../game/src/world/terrain/meshBuild.js';
import { computeTileArrays } from '../../../game/src/world/terrain/mapTile.js';
import { LAKE_BANK, BRIDGE_CLEAR, RAMP_MAX, START_BUILDINGS, ROAD_KIND, TUNNEL_MAX, PORTAL_COVER, gradeRule } from '../../../game/src/sim/terrain/v2/settlements.js';
import { createIndustry, createIndustryJs } from '../../../game/src/sim/terrain/v2/industry.js';
import { createBuildings } from '../../../game/src/sim/terrain/v2/buildings.js';
import { CONFIG } from '../src/config.js';
import { buildProbe, buildProbeJs } from '../../../game/src/sim/terrain/v2/buildProbe.js';
import { createVegetation, VEG_VARIANTS, CHUNK } from '../../../game/src/sim/terrain/v2/vegetation.js';
import { bounds as fieldBounds, inside as inField, overlapsBox, overlapsField } from '../../../game/src/sim/terrain/v2/fields.js';

const SEEDS = Number(process.argv[2]) || 100;
const ROAD_SEEDS = Math.min(SEEDS, 20);
const WASM_ROAD_SEEDS = Math.min(SEEDS, 5);
let fieldCount = 0, industryCount = 0;
let jsRouteMs = 0, wasmRouteMs = 0, meshCompared = 0, tilesCompared = 0, wasmCompared = 0;
let vegItems = 0, vegTrees = 0, vegChunks = 0;
// the Rust engine (game/src/sim/terrain/v2/terrain.wasm, built from study/terrain-wasm by npm run build:wasm)
initWasmSync(readFileSync(fileURLToPath(new URL('../../../game/src/sim/terrain/v2/terrain.wasm', import.meta.url))));
const GEN_DIR = fileURLToPath(new URL('../../../game/src/sim/terrain/v2/', import.meta.url));
const failures = [];
const fail = (seed, msg) => { if (failures.length < 40) failures.push(`seed ${seed}: ${msg}`); else failures.length++; };

// 1. no browser-dependent maths in game/src/sim/terrain/v2/ (the rule of game/scripts/determinism.js)
const FORBIDDEN = /Math\.(sin|cos|tan|asin|acos|atan2?|sinh|cosh|tanh|exp|expm1|log|log1p|log2|log10|pow|cbrt|hypot)\b|\*\*/;
for (const f of readdirSync(GEN_DIR).filter((n) => n.endsWith('.js'))) {
  // comments out (kept line by line, so the line numbers stay right)
  const code = readFileSync(GEN_DIR + f, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/.*$/gm, '');
  code.split('\n').forEach((line, n) => {
    if (FORBIDDEN.test(line)) failures.push(`game/src/sim/terrain/v2/${f}:${n + 1}: forbidden maths: ${line.trim()}`);
  });
}


const t0 = performance.now();
let bridgeCount = 0, bridgeCells = 0, tunnelCount = 0, tunnelCells = 0;
let lakeCount = 0, riverCount = 0, riverKm = 0, settlementCount = 0, roadCount = 0, roadFails = 0, routeMs = 0, unlinked = 0, isolated = 0;
const SIZES = ['medium', 'tiny', 'small', 'large'];
const OTHER_SIZE_SEEDS = Math.min(SEEDS, 10);
for (let s = 1; s <= SEEDS; s++) {
  for (const size of SIZES) {
    if (size !== 'medium' && s > OTHER_SIZE_SEEDS) continue;
    const t = createTerrain(s, CONFIG, /** @type {any} */ (size));
    const tag = size === 'medium' ? s : `${s} (${size})`;
    // 2. the guarantee zone of every home: land, no cliff, gentle (≤ 1 level per cell), surely to homeZone − HOME_WARP
    //    (80 cells; its edge is irregular beyond that)
    const zoneCells = Math.floor((CONFIG.homeZone - HOME_WARP) / 5);
    for (const h of t.homes) {
      let worst = 0, water = 0;
      for (let di = -zoneCells; di <= zoneCells; di += 3) for (let dj = -zoneCells; dj <= zoneCells; dj += 3) {
        if (di * di + dj * dj > zoneCells * zoneCells) continue;
        const i = h.i + di, j = h.j + dj, a = t.levelAt(i, j);
        if (t.isWater(i, j, a)) water++;
        worst = Math.max(worst, Math.abs(a - t.levelAt(i + 1, j)), Math.abs(a - t.levelAt(i, j + 1)));
      }
      if (water) fail(tag, `home ${h.i},${h.j}: ${water} water corners in the guarantee zone`);
      if (worst > 1) fail(tag, `home ${h.i},${h.j}: a slope of ${worst} levels per cell in the guarantee zone`);
    }
    // 3. a mountain (level ≥ 150) within mountainNear of every home (medium 6 km), none closer than mountainFree (2 km)
    const R = t.rules;
    t.homes.forEach((h, k) => {
      let near = 0, tooClose = 0;
      for (let a = 0; a < 32; a++) {
        const ang = (a / 32) * Math.PI * 2;
        for (let r = 250; r <= R.mountainNear; r += 250) {
          const v = t.rawAt(h.x + Math.cos(ang) * r, h.z + Math.sin(ang) * r);
          if (v >= 150) { if (r < R.mountainFree) tooClose = Math.max(tooClose, v); else near = Math.max(near, v); }
        }
      }
      if (!near) fail(tag, `home ${k}: no mountain ${R.mountainFree}–${R.mountainNear} m away`);
      if (tooClose) fail(tag, `home ${k}: ${Math.round(tooClose)} m high ground closer than ${R.mountainFree} m`);
    });
    // 3b. lakes (4.2): every lake in the playing area holds water at its middle, above the sea, out of the zones
    const A = t.rules.area;
    for (const l of t.lakesIn(A.x0, A.z0, A.x1, A.z1)) {
      lakeCount++;
      const i = Math.floor(l.x / 5), j = Math.floor(l.z / 5);
      if (l.surface <= 0) fail(tag, `lake ${l.id}: surface ${l.surface} not above the sea`);
      if (!t.isWater(i, j)) fail(tag, `lake ${l.id}: no water at its middle (level ${t.levelAt(i, j)}, surface ${l.surface})`);
      // a hollow: inside the shore line every corner is water, on the rim (LAKE_DAM past it) every corner is above it
      const R = lakeReach(l.r);
      for (let a = Math.floor((l.x - R) / 5); a <= Math.floor((l.x + R) / 5); a += 2) {
        for (let b = Math.floor((l.z - R) / 5); b <= Math.floor((l.z + R) / 5); b += 2) {
          const d = (t.lakeS(l, a * 5, b * 5) - 1) * l.r;
          if (d > LAKE_DAM) continue;
          const lv = t.levelAt(a, b);
          if (d < 0 && lv >= l.surface) fail(tag, `lake ${l.id}: dry bed at ${a},${b} (level ${lv}, surface ${l.surface})`);
          if (d >= 0 && lv <= l.surface) fail(tag, `lake ${l.id}: the rim is open at ${a},${b} (level ${lv}, surface ${l.surface})`);
        }
      }
      for (const h of t.homes) if (Math.hypot(h.x - l.x, h.z - l.z) < CONFIG.homeZone + l.r) fail(tag, `lake ${l.id} in the guarantee zone of ${h.i},${h.j}`);
    }
    // 3c. rivers (4.2, method A): from a source in the mountains to the sea, the water never rising; along the whole
    //     course a water corner in every cross-section (at least a cell of water), the bank and the next corners dry
    for (const r of t.riversIn(A.x0, A.z0, A.x1, A.z1)) {
      riverCount++;
      const p = r.pts, n = p.length / 4;
      if (p[2] < CONFIG.riverSourceMin - 3) fail(tag, `river ${r.id}: its source is at ${p[2]} m, not in the mountains`);
      const end = n * 4 - 4;
      if (t.levelAt(Math.floor(p[end] / 5 + 0.5), Math.floor(p[end + 1] / 5 + 0.5)) > 0 && !t.isWater(Math.floor(p[end] / 5 + 0.5), Math.floor(p[end + 1] / 5 + 0.5))) {
        fail(tag, `river ${r.id}: it ends on land at ${Math.round(p[end])},${Math.round(p[end + 1])}`);
      }
      for (let k = 1; k < n; k++) {
        riverKm += Math.hypot(p[k * 4] - p[k * 4 - 4], p[k * 4 + 1] - p[k * 4 - 3]) / 1000;
        if (Math.floor(p[k * 4 + 2]) > Math.floor(p[k * 4 - 2])) fail(tag, `river ${r.id} rises at ${Math.round(p[k * 4])},${Math.round(p[k * 4 + 1])}`);
      }
      // inside the playing area: the cross-sections (every 4th point)
      for (let k = 0; k < n; k += 4) {
        const x = p[k * 4], z = p[k * 4 + 1];
        if (x < A.x0 || x > A.x1 || z < A.z0 || z > A.z1) continue;
        const i = Math.floor(x / 5), j = Math.floor(z / 5);
        let wet = false;
        for (let a = -1; a <= 2 && !wet; a++) for (let b = -1; b <= 2; b++) if (t.isWater(i + a, j + b)) { wet = true; break; }
        if (!wet) fail(tag, `river ${r.id}: no water corner at ${Math.round(x)},${Math.round(z)}`);
      }
    }
    // 4. no level above the highest peak (sampled)
    for (let a = -60; a <= 60; a++) for (let b = -60; b <= 60; b++) {
      const i = a * 211 + 1000, j = b * 197 + 1000, v = t.levelAt(i, j);
      if (v > CONFIG.maxPeak) fail(tag, `level ${v} above maxPeak at ${i},${j}`);
    }
  }
  // 5. settlements and roads around the first home (3 × 3 km, the first ROAD_SEEDS seeds: routing is slow):
  //    settlements on a dry, level pad and all on the road network; every road on land, off cliffs and settlements,
  //    its level at most one level per cell from the next one (20%) and at most 4 levels from the ground, 8 in the
  //    deep cuts of a remote settlement's last-chance road (plan 4.3)
  if (s > ROAD_SEEDS) continue;
  const w = createWorld(s);
  const sm = w.settlements;
  const r0 = performance.now();
  sm.ensureArea(-150, -150, 600, 600);
  const jsMs = performance.now() - r0;
  routeMs += jsMs;
  const linked = new Set();
  for (const l of sm.paths) { linked.add(l.a.id); linked.add(l.b.id); }
  for (const st of sm.settlementsIn(-50, -50, 400, 400)) {
    settlementCount++;
    if (st.pad <= 0) fail(s, `settlement ${st.id} below the sea level`);
    const lk = w.lakeAt((st.i + st.w / 2) * 5, (st.j + st.d / 2) * 5);
    if (lk && st.pad < lk.surface) fail(s, `settlement ${st.id} in the lake ${lk.id}`);
    if (w.levelAt(st.i + (st.w >> 1), st.j + (st.d >> 1)) !== st.pad) fail(s, `settlement ${st.id}: the pad is not level`);
    if (!linked.has(st.id)) { unlinked++; if (sm.isolated === 0) fail(s, `settlement ${st.id} is not on the road network`); }
  }
  for (const l of sm.paths) {
    let onBridge = false, tunnelRun = 0, bucket = 0;
    const grade = gradeRule(sm.maxGrade);
    // the bridge cells of this road: next to them (RAMP_MAX cells) the ramps may run high over the ground
    const deck = l.path.map((c) => {
      const sf = w.riverSurfaceAt ? w.riverSurfaceAt((c.i + 0.5) * 5, (c.j + 0.5) * 5) : null;
      return sf !== null && sf !== undefined
        && Math.min(w.levelAt(c.i, c.j), w.levelAt(c.i + 1, c.j), w.levelAt(c.i, c.j + 1), w.levelAt(c.i + 1, c.j + 1)) < Math.floor(sf);
    });
    const ramp = (k) => deck.some((b, q) => b && Math.abs(q - k) <= RAMP_MAX);
    l.path.forEach((c, k) => {
      roadCount++;
      // the steepest road (cfg.roadMaxGrade, gradeRule): its bucket never overflows, ramps of bridges too
      if (k > 0) {
        const d = bucket + 4 * Math.abs(c.level - l.path[k - 1].level);
        if (d > grade.C) fail(s, `road ${l.id} steeper than ${sm.maxGrade}% at ${c.i},${c.j}`);
        bucket = Math.max(0, d - grade.rate);
      }
      const v = [w.levelAt(c.i, c.j), w.levelAt(c.i + 1, c.j), w.levelAt(c.i, c.j + 1), w.levelAt(c.i + 1, c.j + 1)];
      const lo = Math.min(...v), hi = Math.max(...v), centre = Math.floor((v[0] + v[1] + v[2] + v[3]) / 4 + 0.5);
      const port = k === 0 || k === l.path.length - 1;
      // a bridge cell (over a river, settlements.js grid() wall 2): straight, its deck over the water
      const sf = w.riverSurfaceAt ? w.riverSurfaceAt((c.i + 0.5) * 5, (c.j + 0.5) * 5) : null;
      const bridge = sf !== null && sf !== undefined && lo < Math.floor(sf);
      // its kind (plan 4.6): set by the road search, the same as this test (the drawing reads the kind)
      if (bridge !== (c.kind === ROAD_KIND.bridge)) fail(s, `road cell ${c.i},${c.j}: kind ${c.kind}, but ${bridge ? '' : 'not '}over a river`);
      if (bridge) {
        bridgeCells++;
        if (!onBridge) bridgeCount++;
        if (c.level < Math.floor(sf) + BRIDGE_CLEAR) fail(s, `bridge cell ${c.i},${c.j}: the deck ${c.level} is not ${BRIDGE_CLEAR} over the water ${Math.floor(sf)}`);
        const a = l.path[k - 1], b = l.path[k + 1];
        if (!a || !b || a.i - c.i !== c.i - b.i || a.j - c.j !== c.j - b.j) fail(s, `bridge cell ${c.i},${c.j} is not straight`);
      }
      onBridge = bridge;
      if (bridge) return;
      // a tunnel cell (plan 4.6): level with the cells before it, PORTAL_COVER under the ground (or under a cliff), in
      // a straight run of at most TUNNEL_MAX cells; never under water or a settlement
      if (c.kind === ROAD_KIND.tunnel) {
        if (!tunnelRun) tunnelCount++;
        tunnelRun++; tunnelCells++;
        const a = l.path[k - 1], b = l.path[k + 1];
        if (!a || !b || a.i - c.i !== c.i - b.i || a.j - c.j !== c.j - b.j || a.level !== c.level) fail(s, `tunnel cell ${c.i},${c.j} is not straight and level`);
        if (centre - c.level < PORTAL_COVER && hi - lo <= 4) fail(s, `tunnel cell ${c.i},${c.j} is not under the ground (${centre} over ${c.level})`);
        if (lo <= 0 || w.isWater(c.i, c.j) || sm.settlementsIn(c.i, c.j, 1, 1).length) fail(s, `tunnel cell ${c.i},${c.j} under water or a settlement`);
        if (tunnelRun > TUNNEL_MAX) fail(s, `road ${l.id}: a tunnel longer than ${TUNNEL_MAX} cells`);
        return;
      }
      tunnelRun = 0;
      if (lo <= 0) fail(s, `road cell ${c.i},${c.j} on the sea`);
      for (const lake of w.lakesIn(c.i * 5, c.j * 5, c.i * 5 + 5, c.j * 5 + 5)) {
        if ((w.lakeS(lake, (c.i + 0.5) * 5, (c.j + 0.5) * 5) - 1) * lake.r < LAKE_BANK) fail(s, `road cell ${c.i},${c.j} in the lake ${lake.id} or on its bank`);
      }
      // (a deep cut through a rock band is allowed only as a settlement's last chance: 8 m, 16 levels in a cell)
      if (!port && hi - lo > 16) fail(s, `road cell ${c.i},${c.j} on a cliff (${v.join(',')})`);
      if (Math.abs(c.level - centre) > 8 && !ramp(k)) fail(s, `road cell ${c.i},${c.j}: ${c.level} is ${c.level - centre} levels off the ground`);
      if (k > 0 && Math.abs(c.level - l.path[k - 1].level) > grade.m) fail(s, `road ${l.id} climbs more than ${grade.m} level(s) per cell at ${c.i},${c.j}`);
      if (!port && sm.settlementsIn(c.i, c.j, 1, 1).length) fail(s, `road cell ${c.i},${c.j} inside a settlement`);
    });
  }
  // the start buildings of every home (a pumpjack and a warehouse, view3d.js) can be built where they stand (4.3)
  for (const h of w.homes) {
    for (const [slug, bw, bd, dx, dz] of [['oil-pumpjack', 1, 3, 3, -1], ['warehouse', 3, 5, -5, -2]]) {
      const p = buildProbe(w, Math.floor(h.x / 5) + dx, Math.floor(h.z / 5) + dz, bw, bd);
      if (p.reasons.length) fail(s, `home ${h.i},${h.j}: the start ${slug} cannot be built (${p.reasons.join(', ')})`);
    }
  }
  isolated += sm.isolated;
  roadFails += sm.failed;

  // 5b. the Rust engine (study/terrain-wasm) finds the same roads, the A* in WebAssembly
  if (s <= WASM_ROAD_SEEDS) {
    const ww = createWorld(s, CONFIG, 'medium', 'wasm');
    const r1 = performance.now();
    ww.settlements.ensureArea(-150, -150, 600, 600);
    wasmRouteMs += performance.now() - r1;
    jsRouteMs += jsMs;
    if (JSON.stringify(ww.settlements.paths.map((l) => l.path)) !== JSON.stringify(sm.paths.map((l) => l.path))) {
      fail(s, 'the Rust engine routes different roads');
    }
    // the same settlements, the same levels with their pads, the same map tiles (terrain-wasm/src/world.rs)
    if (JSON.stringify(ww.settlements.settlementsIn(-150, -150, 600, 600)) !== JSON.stringify(sm.settlementsIn(-150, -150, 600, 600))) {
      fail(s, 'the Rust engine places different settlements');
    }
    const LJ = w.levelsIn(-150, -150, 600, 600), LW = ww.levelsIn(-150, -150, 600, 600);
    if (LJ.some((v, k) => v !== LW[k])) fail(s, 'the Rust engine gives different levels (with the pads)');
    wasmCompared += LJ.length;
    for (const [mpp, tx, tz] of [[10, 0, 0], [22.5, 1, -1], [113.90625, 0, 0]]) {
      const X = computeTileArrays(w, mpp, tx, tz), Y = computeTileArrays(ww, mpp, tx, tz);
      for (const k of ['heights', 'rgba', 'kind', 'biomeIx']) {
        if (X[k].some((v, q) => !Object.is(v, Y[k][q]))) { fail(s, `the Rust engine draws the map tile ${mpp}:${tx}:${tz} differently (${k})`); break; }
      }
      tilesCompared++;
    }
    // and draws the same 3D view nodes (graded to these roads, with the pads): fine ones at settlements, coarse ones
    for (const l of sm.paths) wasmRoadAdd(ww.wasmHandle, l);
    ww.settlements.paths.forEach((l) => ww.settlements.addRoad(l));
    const nodes = [[0, 0, 512], [-512, 512, 128], [2048, 0, 256]];
    for (const st of sm.settlementsIn(-150, -150, 600, 600).slice(0, 4)) nodes.push([Math.floor(st.i / 32) * 32, Math.floor(st.j / 32) * 32, 32], [Math.floor(st.i / 64) * 64, Math.floor(st.j / 64) * 64, 64]);
    // and a node on a cliff wall (the cliff marks, the scree), if there is one near the first home
    const hi = w.homes[0].i, hj = w.homes[0].j;
    cliffSearch: for (let a = -800; a <= 800; a += 8) for (let b = -800; b <= 800; b += 8) {
      if (Math.abs(w.levelAt(hi + a + 1, hj + b) - w.levelAt(hi + a, hj + b)) > CLIFF_LEVELS) {
        nodes.push([Math.floor((hi + a) / 32) * 32, Math.floor((hj + b) / 32) * 32, 32], [Math.floor((hi + a) / 64) * 64, Math.floor((hj + b) / 64) * 64, 64]);
        break cliffSearch;
      }
    }
    for (const [i, j, c] of nodes) {
      const A = buildNodeArrays(w, i, j, c), B = buildNodeArrays(ww, i, j, c);
      for (const k of ['pos', 'nor', 'col', 'rock']) {
        if (A[k].some((v, q) => v !== B[k][q])) { fail(s, `the Rust engine draws the node ${c}:${i}:${j} differently (${k})`); break; }
      }
      meshCompared++;
    }
    // 5c'. the farm fields (fields.js) of the routed area: the same in both engines; each on dry, gentle land, clear of
    //      roads and settlements, its long side along the road, none overlapping another; not buildable; only its
    //      crops grow on it
    {
      const FA = [-150 * 5, -150 * 5, 450 * 5, 450 * 5];
      const fj = w.fields.fieldsIn(...FA), fw = ww.fields.fieldsIn(...FA);
      if (fj.map((f) => f.id).join() !== fw.map((f) => f.id).join()) fail(s, 'the Rust engine lays the farm fields differently');
      const vj2 = createVegetation(w);
      for (const f of fj) {
        fieldCount++;
        if (f.len < 200 || f.len > 500 || f.wid < 100 || f.wid > 200 || f.wid >= f.len) fail(s, `field ${f.id}: ${f.len} × ${f.wid} m`);
        const [x0, z0, x1, z1] = fieldBounds(f);
        const i0 = Math.floor(x0 / 5), j0 = Math.floor(z0 / 5), i1 = Math.floor(x1 / 5), j1 = Math.floor(z1 / 5);
        for (const r of sm.roadsIn(i0, j0, i1 - i0 + 1, j1 - j0 + 1)) if (inField(f, (r.i + 0.5) * 5, (r.j + 0.5) * 5)) fail(s, `field ${f.id}: a road through it at ${r.i},${r.j}`);
        if (sm.settlementsIn(i0, j0, i1 - i0 + 1, j1 - j0 + 1).some((t) => overlapsBox(f, t.i * 5, t.j * 5, (t.i + t.w) * 5, (t.j + t.d) * 5))) fail(s, `field ${f.id}: on a settlement`);
        // a road along its long side: on the near side, GAP..GAP + 15 m out, over most of its length
        let along = 0;
        for (let u = -f.len / 2 + 10; u <= f.len / 2 - 10; u += 20) {
          let hit = false;
          for (const sd of [-1, 1]) for (let o = 10; o <= 35 && !hit; o += 5) {
            const x = f.x + f.ux * u - f.uz * sd * (f.wid / 2 + o), z = f.z + f.uz * u + f.ux * sd * (f.wid / 2 + o);
            if (sm.roadsIn(Math.floor(x / 5) - 1, Math.floor(z / 5) - 1, 3, 3).length) hit = true;
          }
          if (hit) along++;
        }
        if (along < 0.5 * Math.floor((f.len - 20) / 20 + 1)) fail(s, `field ${f.id}: no road along its long side (${along})`);
        for (const o of fj) if (o !== f && overlapsBox(f, ...fieldBounds(o)) && overlapsField(f, o)) fail(s, `fields ${f.id} and ${o.id} overlap`);
        const ci = Math.floor(f.x / 5), cj = Math.floor(f.z / 5);
        if (!buildProbe(w, ci - 2, cj - 2, 4, 4).reasons.includes('mezőgazdasági terület')) fail(s, `field ${f.id}: buildable`);
        const X = vj2.scatter(Math.floor(ci / CHUNK), Math.floor(cj / CHUNK));
        for (let k = 0; k < X.n; k++) {
          if (VEG_VARIANTS[X.v[k]].kind !== 'crop' && inField(f, X.p[k * 5], X.p[k * 5 + 2], -1)) fail(s, `field ${f.id}: a ${VEG_VARIANTS[X.v[k]].name} on it`);
        }
      }
    }
    // 5d'. a building (buildings.js) clears its cells of vegetation; demolished, the chunk is as before
    {
      const vb = createVegetation(w), ci = Math.floor(w.homes[0].i / CHUNK) + 2, cj = Math.floor(w.homes[0].j / CHUNK);
      const before = vb.scatter(ci, cj), bi = ci * CHUNK + 6, bj = cj * CHUNK + 6;
      const id = w.buildings.add('test', bi, bj, 12, 9);
      const mid = vb.scatter(ci, cj);
      for (let k = 0; k < mid.n; k++) {
        const i = Math.floor(mid.p[k * 5] / 5), j = Math.floor(mid.p[k * 5 + 2] / 5);
        if (i >= bi && i < bi + 12 && j >= bj && j < bj + 9) { fail(s, `a ${VEG_VARIANTS[mid.v[k]].name} inside a building at ${i},${j}`); break; }
      }
      if (!buildProbe(w, bi + 2, bj + 2, 2, 2).reasons.includes('épület')) fail(s, 'the build probe accepts a cell of a building');
      w.buildings.remove(id);
      const after = vb.scatter(ci, cj);
      if (after.n !== before.n || after.p.some((v, k) => v !== before.p[k])) fail(s, 'the vegetation does not come back after a demolition');
    }
    // 5e. the rest of the generation in Rust: the vegetation classes of single cells and boxes (veg.rs classes), the
    //     build probe (probe.rs) and the industry (industry.rs: buildings around every home, their roads) give the
    //     same as the JavaScript (the JS engine's world against the Rust engine's)
    {
      const cj = createVegetation(w), cw = createVegetation(ww), h0 = w.homes[0];
      let bad = 0;
      for (let a = -150; a < 150 && !bad; a += 7) for (let b = -150; b < 150; b += 7) {
        const A = cj.classesIn(h0.i + a, h0.j + b, 1, 1), B = cw.classesIn(h0.i + a, h0.j + b, 1, 1);
        if (A.cls[0] !== B.cls[0] || A.biome[0] !== B.biome[0]) { fail(s, `the Rust classes differ at ${h0.i + a},${h0.j + b}`); bad++; break; }
      }
      for (let a = -150; a < 150 && !bad; a += 9) for (let b = -150; b < 150; b += 11) {
        const i = h0.i + a, j = h0.j + b, bw = 1 + ((a + b) & 7), bd = 1 + ((a * 3) & 7);
        if (JSON.stringify(buildProbeJs(w, i, j, bw, bd)) !== JSON.stringify(buildProbe(ww, i, j, bw, bd))) { fail(s, `the Rust build probe differs at ${i},${j} (${bw} × ${bd})`); bad++; break; }
      }
      const industry = (world, make) => {
        const v = { ...world, buildings: createBuildings() };
        for (const h of v.homes) for (const b of START_BUILDINGS) v.buildings.add(b.slug, h.i + b.di, h.j + b.dj, b.w, b.d);
        const ind = make(v), roads = [];
        ind.place();
        for (let l = ind.nextRoad(); l !== undefined; l = ind.nextRoad()) if (l) roads.push(l);
        v.homes.forEach((_, k) => { const l = ind.linkHome(k); if (l) roads.push(l); });
        return { ind, sig: JSON.stringify([ind.sites.map((t) => [t.slug, t.i, t.j, t.port.i, t.port.j]), roads.map((l) => [l.pa.i, l.pa.j, l.pa.dir, l.pb.i, l.pb.j, l.pb.dir, l.path])]) };
      };
      const ij = industry(w, createIndustryJs), iw = industry(ww, createIndustry);
      if (ij.sig !== iw.sig) fail(s, 'the Rust industry places other buildings or lays other roads');
      if (ij.ind.sites.length !== w.homes.length * 13) fail(s, `only ${ij.ind.sites.length} industrial buildings around ${w.homes.length} homes`);
      industryCount += iw.ind.sites.length;
    }
    // 5d. vegetation (4.4): the Rust engine scatters the same elements; none on a road (or next to it), in a
    //     settlement, in the water or on a cliff
    const vj = createVegetation(w), vw = createVegetation(ww);
    const c0 = Math.floor(w.homes[0].i / CHUNK) - 3, c1 = Math.floor(w.homes[0].j / CHUNK) - 3;
    for (let a = 0; a < 7; a++) for (let b = 0; b < 7; b++) {
      const X = vj.scatter(c0 + a, c1 + b), Y = vw.scatter(c0 + a, c1 + b);
      if (X.n !== Y.n || X.v.some((v, k) => v !== Y.v[k]) || X.p.some((v, k) => v !== Y.p[k])) fail(s, `the Rust engine scatters the chunk ${c0 + a},${c1 + b} differently`);
      vegChunks++;
      vegItems += X.n;
      for (let k = 0; k < X.n; k++) {
        const x = X.p[k * 5], z = X.p[k * 5 + 2], i = Math.floor(x / 5), j = Math.floor(z / 5);
        if (VEG_VARIANTS[X.v[k]].kind === 'tree') vegTrees++;
        if (sm.roadsIn(i - 1, j - 1, 3, 3).length) fail(s, `a ${VEG_VARIANTS[X.v[k]].name} on or next to a road at ${i},${j}`);
        if (sm.settlementsIn(i, j, 1, 1).length) fail(s, `a ${VEG_VARIANTS[X.v[k]].name} in a settlement at ${i},${j}`);
        const lily = VEG_VARIANTS[X.v[k]].name === 'WaterLily' || VEG_VARIANTS[X.v[k]].name === 'Jetty';   // (on a lake's surface, at its edge; a jetty on piles over it)
        if (!lily && w.isWater(i, j) && w.isWater(i + 1, j + 1)) fail(s, `a ${VEG_VARIANTS[X.v[k]].name} in the water at ${i},${j}`);
        if (VEG_VARIANTS[X.v[k]].name === 'WaterLily' && Math.abs(X.p[k * 5 + 1] - (w.lakeAt(x, z)?.surface ?? -1e9)) > 0.01) fail(s, `a water lily off a lake's surface at ${i},${j}`);
        const rs = w.riverSurfaceAt(x, z);
        if (!lily && rs !== null && X.p[k * 5 + 1] < rs) fail(s, `a ${VEG_VARIANTS[X.v[k]].name} in a river at ${i},${j}`);
        const q0 = w.levelAt(i, j), q1 = w.levelAt(i + 1, j), q2 = w.levelAt(i, j + 1), q3 = w.levelAt(i + 1, j + 1);
        if (!lily && Math.max(Math.abs(q0 - q1), Math.abs(q0 - q2), Math.abs(q3 - q1), Math.abs(q3 - q2)) > CLIFF_LEVELS) fail(s, `a ${VEG_VARIANTS[X.v[k]].name} on a cliff at ${i},${j}`);
      }
    }
  }
}

// 5c. the Rust engine gives the same heights as the JavaScript, bit for bit: the added groups, several boxes of
//     corners (rawGrid) and single points (rawAt, rawApprox), in every world size
for (let s = 1; s <= SEEDS; s++) {
  for (const size of ['medium', 'tiny', 'small', 'large']) {
    if (size !== 'medium' && s > OTHER_SIZE_SEEDS) continue;
    const tj = createTerrain(s, CONFIG, size), tw = createTerrain(s, CONFIG, size, 'wasm');
    const tag = `seed ${s} ${size} (Rust)`;
    if (JSON.stringify(tj.homes) !== JSON.stringify(tw.wasmHomes())) fail(tag, 'the homes differ');
    if (JSON.stringify(tj.bumps) !== JSON.stringify(tw.wasmBumps())) fail(tag, 'the added mountain groups differ');
    const A = tj.rules.area, step = Math.floor((A.x1 - A.x0) / 5 / 3);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      const i0 = Math.floor((A.x0 + (a * 2 + 0.5) * step) / 5), j0 = Math.floor((A.z0 + (b * 2 + 0.5) * step) / 5);
      const gj = tj.rawGrid(i0, j0, 63, 63), gw = tw.rawGrid(i0, j0, 63, 63);
      for (let k = 0; k < gj.length; k++) if (gj[k] !== gw[k]) { fail(tag, `height of ${i0},${j0} +${k}: ${gj[k]} ≠ ${gw[k]}`); break; }
      wasmCompared += gj.length;
      for (let k = 0; k < 40; k++) {
        const x = i0 * 5 + k * 7.37, z = j0 * 5 + k * 3.11;
        if (tj.rawAt(x, z) !== tw.rawAt(x, z) || tj.rawApprox(x, z) !== tw.rawApprox(x, z)) { fail(tag, `point ${x},${z} differs`); break; }
        wasmCompared += 2;
      }
    }
  }
}
const ms = performance.now() - t0;

// 5b. the build test against the plan's table (4.3): an even slope along the longer side of the footprint
{
  const fake = (pct, alongI) => ({
    levelAt: (i, j) => Math.floor((alongI ? i : j) * pct / 20 + 0.5),   // pct% of 5 m per cell
    isWater: () => false, settlements: { area: { i0: -1e9, j0: -1e9, i1: 1e9, j1: 1e9 }, settlementsIn: () => [], roadsIn: () => [] },
  });
  // [w, d, units at 4%, 10%, 20% (-1: not buildable)]
  for (const [bw, bd, ...want] of [[7, 7, 24, 64, 128], [3, 5, 12, 20, -1], [5, 5, 18, 30, 54], [7, 5, 18, 48, -1],
    [4, 4, 10, 15, 30], [4, 5, 15, 25, -1], [1, 3, 2, 4, -1]]) {
    [4, 10, 20].forEach((pct, k) => {
      const p = buildProbe(fake(pct, bw >= bd), 0, 0, bw, bd), got = p.reasons.length ? -1 : p.units;
      if (got !== want[k]) failures.push(`build test ${bw} × ${bd} at ${pct}%: ${got} units, the plan says ${want[k]}`);
    });
  }
}

// 5e. tunnels (plan 4.6): the roads of seed 1 over its whole playing area in Rust have some; the JavaScript reference
//     routes the same links (the first few with a tunnel) the same, bit for bit
{
  const t0 = performance.now();
  const ww = createWorld(1, CONFIG, 'medium', 'wasm'), A = ww.settlements.area;
  ww.settlements.ensureArea(A.i0, A.j0, A.i1 - A.i0, A.j1 - A.j0);
  const withTunnel = ww.settlements.paths.filter((l) => l.path.some((c) => c.kind === ROAD_KIND.tunnel));
  if (CONFIG.tunnels && !withTunnel.length) failures.push('seed 1: no tunnel on its whole playing area');
  const jw = createWorld(1, CONFIG, 'medium', 'js');
  let tunnelCompared = 0;
  for (const l of withTunnel.filter((x) => x.id.split(',').length === 3 && x.id.split(',')[2] !== '2').slice(0, 2)) {
    const [rx, rz, axis] = l.id.split(',').map(Number);
    const j = jw.settlements.link(rx, rz, axis);
    if (JSON.stringify(j?.path) !== JSON.stringify(l.path)) failures.push(`seed 1 link ${l.id}: the JavaScript routes its tunnel road differently`);
    tunnelCompared++;
  }
  console.log(`tunnels: seed 1 whole playing area ${withTunnel.length} roads with a tunnel, ${tunnelCompared} compared JS = Rust (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
}

// 5d. the two layers of the road cells (plan 4.6): a tunnel cell is not on the surface (roadsIn, roadCorners), but
//     it is there with `all`, with its kind; the same in both engines. (A made-up road: no tunnels are generated yet.)
{
  const I = 90000, path = [0, 2, 2, 2, 0].map((kind, k) => ({ i: I + k, j: 0, level: 10 + k, kind }));
  const seen = [];
  for (const engine of ['js', 'wasm']) {
    const sm = createWorld(1, CONFIG, 'medium', /** @type {any} */ (engine)).settlements;
    sm.addRoad(/** @type {any} */ ({ id: 'tunnel-test', path, pa: { i: I, j: 0, dir: 1 }, pb: { i: I + 4, j: 0, dir: 3 } }));
    const by = (a, b) => a.i - b.i;
    const surface = sm.roadsIn(I, 0, 5, 1).sort(by), all = sm.roadsIn(I, 0, 5, 1, true).sort(by);
    const tag = `road layers (${engine})`;
    if (surface.map((c) => c.i - I).join() !== '0,4') failures.push(`${tag}: the surface has ${surface.map((c) => c.i - I).join()}`);
    if (all.map((c) => c.kind).join() !== '0,2,2,2,0') failures.push(`${tag}: all the cells have the kinds ${all.map((c) => c.kind).join()}`);
    if (sm.roadCorners(I + 2, 0) !== null || sm.roadCorners(I, 0) === null) failures.push(`${tag}: the ground is graded to a tunnel cell, or not to the surface`);
    if (sm.roadKindAt(I + 2, 0) !== ROAD_KIND.tunnel || sm.roadKindAt(I + 9, 0) !== null) failures.push(`${tag}: roadKindAt`);
    seen.push(JSON.stringify([all, sm.roadCorners(I, 0), sm.roadCorners(I + 4, 0)]));
  }
  if (seen[0] !== seen[1]) failures.push('road layers: the Rust engine keeps the cells differently');
}

// 6. determinism: the hash of seeds 1–5 (compare with the study page, Determinizmus panel)
const hashes = [1, 2, 3, 4, 5].map((s) => `${s}:${levelHash(createWorld(s))}`).join('  ');
const again = [1, 2, 3, 4, 5].map((s) => `${s}:${levelHash(createWorld(s))}`).join('  ');
if (hashes !== again) failures.push('two generations of the same seed differ');

console.log(`terrain-gen check: ${SEEDS} seeds (tiny, small, large: ${OTHER_SIZE_SEEDS}) in ${(ms / 1000).toFixed(1)} s, cliff threshold ${CLIFF_LEVELS} levels`);
console.log(`lakes in the playing areas ${lakeCount}, rivers reaching them ${riverCount} (${riverKm.toFixed(0)} km)`);
console.log(`settlements ${settlementCount} (without road ${unlinked}, unreachable islands ${isolated}), road cells ${roadCount}, bridges ${bridgeCount} (${bridgeCells} cells), tunnels ${tunnelCount} (${tunnelCells} cells), links not found ${roadFails}, routing ${(routeMs / 1000).toFixed(1)} s`);
console.log(`Vegetation: ${vegChunks} chunks, ${vegItems} elements (${vegTrees} trees), JS = Rust; farm fields ${fieldCount}; industrial buildings ${industryCount} (classes, build probe, industry: JS = Rust)`);
console.log(`Rust engine: ${wasmCompared} heights, ${meshCompared} view nodes, ${tilesCompared} map tiles compared; roads of ${WASM_ROAD_SEEDS} seeds: JS ${(jsRouteMs / 1000).toFixed(1)} s, Rust ${(wasmRouteMs / 1000).toFixed(1)} s`);
console.log(`level hashes  ${hashes}`);
if (failures.length) {
  console.log(`FAILED (${failures.length}):\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('OK');
