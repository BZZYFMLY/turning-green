// The terrain-generation study (plans/done/map-generation-plan.md 3.): seed, tuning sliders, 3D view, 2D map,
// measurements and the determinism hash. The generator itself is game/src/sim/terrain/v2/ (pure, deterministic).
import { levelHash, CELL, CLIFF_LEVELS } from '../../../game/src/sim/terrain/v2/terrain.js';
import { createWorld } from '../../../game/src/sim/terrain/v2/world.js';
import { createSharedLevels } from '../../../game/src/sim/terrain/v2/sharedLevels.js';
import { initWasm } from '../../../game/src/sim/terrain/v2/wasm.js';
import wasmUrl from '../../../game/src/sim/terrain/v2/terrain.wasm?url';
import { SettlementLayer } from './settlementLayer.js';
import { BeaconLayer } from './beaconLayer.js';
import { VegLayer } from '../../../game/src/world/terrain/VegLayer.js';
import { IndustryLayer } from './industryLayer.js';
import { TrafficLayer } from '../../../game/src/world/terrain/MapTraffic.js';
import { SmokeLayer } from './smoke.js';
import { GfxLayer, RENDER_METRES } from './gfx.js';
import { CONFIG, STUDY } from './config.js';
import { biomeOf } from '../../../game/src/sim/terrain/v2/biome.js';
import { TerrainView } from './view3d.js';
import { MapView } from './map2d.js';
import { BIOME_COLOR, BIOME_LABEL, HOME_COLORS } from '../../../game/src/world/terrain/colors.js';
import { ROAD_KIND } from '../../../game/src/sim/terrain/v2/settlements.js';
import { buildProbe } from '../../../game/src/sim/terrain/v2/buildProbe.js';
import { tunnelCandidates, tunnelsOf } from './tunnelStats.js';
import { TECHS, footprintOf } from '../../../game/src/config/buildings.js';
import { BALANCE } from '../../../game/src/config/balance.js';

/** The sliders: [config key, label, min, max, step]. */
/** [cfg key, label, min, max, step, group (the panel's sliders-<group>), its value shown (default: the number)] */
const SLIDERS = [
  ['seaThreshold', 'Tenger aránya', 0.3, 0.5, 0.005, 'relief'],
  ['contScale', 'Kontinens lépték (m)', 12000, 60000, 1000, 'relief'],
  ['maxPeak', 'Legmagasabb csúcs (m)', 300, 1200, 10, 'relief'],
  ['chainChance', 'Hegyláncok esélye', 0, 1, 0.02, 'mountains'],
  ['chainMinLen', 'Lánc min. hossz (m)', 5000, 50000, 1000, 'mountains'],
  ['chainMaxLen', 'Lánc max. hossz (m)', 10000, 80000, 1000, 'mountains'],
  ['chainHalfWidth', 'Lánc félszélesség (m)', 1000, 5000, 100, 'mountains'],
  ['chainPeakMin', 'Láncgerinc min. (m)', 200, 900, 10, 'mountains'],
  ['chainPeakMax', 'Láncgerinc max. (m)', 300, 1100, 10, 'mountains'],
  ['passDrop', 'Hágók mélysége (m)', 0, 400, 10, 'mountains'],
  ['mountStart', 'Hegycsoportok küszöbe', 0.5, 0.8, 0.005, 'mountains'],
  ['groupHeight', 'Hegycsoport magasság (m)', 100, 900, 10, 'mountains'],
  ['hillStart', 'Dombvidék küszöbe', 0.35, 0.7, 0.005, 'relief'],
  ['hillAmount', 'Dombok magassága (m)', 0, 200, 5, 'relief'],
  ['terraceStart', 'Teraszok küszöbe', 0.7, 0.95, 0.005, 'relief'],
  ['terraceStep', 'Teraszlépcső (m)', 6, 40, 1, 'relief'],
  ['snowLine', 'Hóhatár nyáron (m)', 300, 1000, 10, 'snow'],
  ['lakeChance', 'Tavak gyakorisága (4 km-enként)', 0, 1, 0.01, 'water'],
  ['lakeMinSize', 'Tó legkisebb sugara (m)', 40, 1000, 10, 'water'],
  ['lakeMaxSize', 'Tó legnagyobb sugara (m)', 40, 1000, 10, 'water'],
  ['canyonDepth', 'Kanyonok mélysége (m, a teraszos vidéken)', 0, 200, 5, 'water'],
  ['riverChance', 'Folyóforrások esélye (3 km-enként)', 0, 1, 0.05, 'water'],
  ['riverSourceMin', 'Forrás legalacsonyabb pontja (m)', 100, 600, 10, 'water'],
  ['fieldChance', 'Szántóföldek gyakorisága (450 m-enként, út mentén)', 0, 1, 0.05, 'fields'],
  ['roadMaxGrade', 'Legnagyobb emelkedés (átlag, 5 cellán belül)', 5, 35, 5, 'roads', (v) => `${v}%`],
];

const $ = (id) => document.getElementById(id);

// ---- the panel: tabs, and the panel and the map collapsible (kept in the browser) ----
const UI_KEY = 'terrain-gen-ui';
const ui = (() => { try { return { tab: 'map', panel: true, map: true, ...JSON.parse(localStorage.getItem(UI_KEY) ?? '{}') }; } catch { return { tab: 'map', panel: true, map: true }; } })();
const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch { /* (private mode) */ } };
function showTab(tab) {
  ui.tab = tab; saveUi();
  for (const el of document.querySelectorAll('#tabs button, .tab')) el.classList.toggle('on', /** @type {HTMLElement} */ (el).dataset.tab === tab);
  if (tab === 'point') document.querySelector('#tabs [data-tab="point"] .dot')?.remove();
}
function showPanel(open) {
  ui.panel = open; saveUi();
  $('panel').classList.toggle('collapsed', !open);
  $('panelToggle').textContent = open ? '−' : '+';
}
function showMap(open) {
  ui.map = open; saveUi();
  $('mapbox').classList.toggle('collapsed', !open);
  $('mapToggle').textContent = open ? '▾' : '▸';
}
$('tabs').addEventListener('click', (e) => { const b = /** @type {HTMLElement} */ (e.target).closest('button'); if (b) showTab(/** @type {string} */ (b.dataset.tab)); });
$('panelToggle').addEventListener('click', () => showPanel(!ui.panel));
$('mapToggle').addEventListener('click', () => showMap(!ui.map));
showTab(document.querySelector(`.tab[data-tab="${ui.tab}"]`) ? ui.tab : 'map');
// the study's own settings as saved (config.js STUDY) are the start values; the browser's own choices go before them
{
  const put = (id, v) => { const el = /** @type {HTMLInputElement} */ ($(id)); if (v === undefined) return; if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v); };
  put('seed', STUDY.seed); put('size', STUDY.size); put('winter', STUDY.winter); $('winterOut').textContent = String(STUDY.winter ?? 0);
  put('night', STUDY.night); $('nightOut').textContent = String(STUDY.night ?? 0);
  for (const id of ['viewDist', 'fov', 'particles', 'shadows', 'gameRenderer']) if (localStorage.getItem(`terrain-gen.${id}`) === null) put(id, STUDY[id]);
}
showPanel(ui.panel);
showMap(ui.map);
// ?js: the JavaScript reference instead of the Rust engine (for comparing, and for what Rust does not have yet)
const ENGINE = new URLSearchParams(location.search).has('js') ? 'js' : 'wasm';
let cfg = { ...CONFIG };
let terrain;

const view = new TerrainView($('view'), pick);
if (import.meta.env.DEV) /** @type {any} */ (window).__view = view;   // for debugging in the console
const settlementLayer = new SettlementLayer(view.scene);
if (import.meta.env.DEV) /** @type {any} */ (window).__layer = settlementLayer;
const vegLayer = new VegLayer(view.scene);
// the lighthouses' turning light at night (beaconLayer.js)
const beaconLayer = new BeaconLayer(view.scene);
beaconLayer.load();
if (import.meta.env.DEV) /** @type {any} */ (window).__veg = vegLayer;
// the industrial buildings' roads go into the road network like the settlement roads: drawn, graded, no vegetation
const industryLayer = new IndustryLayer(view.scene, (link) => {
  const P = link.path;
  const i0 = Math.min(...P.map((c) => c.i)), j0 = Math.min(...P.map((c) => c.j)), i1 = Math.max(...P.map((c) => c.i)), j1 = Math.max(...P.map((c) => c.j));
  terrain.settlements.addRoad(link);
  view.addRoads([link], [i0, j0, i1, j1]);
  vegLayer.invalidate(i0, j0, i1, j1);
});
industryLayer.onPad = (p) => view.addPads([p]);
const trafficLayer = new TrafficLayer(view.scene);
// the smoke of the chimneys, the exhausts and the funnels (the game's SmokeSystem, smoke.js)
const smokeLayer = new SmokeLayer(view.scene);
// the game's graphics settings (gfx.js): every placed model smokes and casts its shadow by them
const gfx = new GfxLayer(view, smokeLayer);
const placed = { track: (o) => { smokeLayer.track(o); gfx.track(o); } };
settlementLayer.smoke = placed; view.smoke = placed; industryLayer.smoke = placed; trafficLayer.smoke = smokeLayer.sys;
if (import.meta.env.DEV) Object.assign(/** @type {any} */ (window), { __traffic: trafficLayer, __beacon: beaconLayer, __veg: vegLayer, __view: view });
let lastFrame = performance.now();
view.onFrame = (target) => {
  const now = performance.now(), dt = (now - lastFrame) / 1000;
  lastFrame = now;
  settlementLayer.update(target);
  industryLayer.update(dt);
  trafficLayer.update(dt, target, view.viewRadius);
  smokeLayer.update(dt, view.camera, target, view.viewRadius);
  gfx.update(target, trafficLayer);
  fpsMeter(dt);
  vegLayer.update(view.camera.position);
  beaconLayer.setLighthouses(vegLayer.lighthouseList ?? []);
  beaconLayer.update(dt);
};
settlementLayer.onRoad = (i0, j0, i1, j1, link) => { view.addRoads([link], [i0, j0, i1, j1]); vegLayer.invalidate(i0, j0, i1, j1); };
const map = new MapView($('map'), (p) => { view.focus(p.x, p.z); pick(p); }, showStats);

// ---- sliders ----
const outputs = {};
const fmt = (v) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 1000) / 1000));
for (const [key, label, min, max, step, group, show] of SLIDERS) {
  const row = document.createElement('div');
  row.className = 'row';
  row.innerHTML = `<label for="s-${key}">${label}</label><input id="s-${key}" type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
  $(`sliders-${group}`).appendChild(row);
  const input = row.querySelector('input'), out = row.querySelector('output');
  outputs[key] = { input, out, show: show ?? fmt };
  input.addEventListener('input', () => { cfg[key] = Number(input.value); out.textContent = outputs[key].show(cfg[key]); });
  input.addEventListener('change', regenerate);
}
function syncTunnels() {
  /** @type {HTMLInputElement} */ ($('tunnels')).checked = !!cfg.tunnels;
  $('tunnelsNote').textContent = cfg.tunnels ? 'be' : 'ki';
}
$('tunnels').addEventListener('change', () => { cfg.tunnels = /** @type {HTMLInputElement} */ ($('tunnels')).checked ? 1 : 0; syncTunnels(); tunnelSeen = -1; regenerate(); });
function syncSliders() {
  syncTunnels();
  /** @type {HTMLSelectElement} */ ($('vegq')).value = cfg.vegQuality ?? 'high';
  vegLayer.setQuality(/** @type {any} */ ($('vegq').value));
  for (const [key] of SLIDERS) { outputs[key].input.value = String(cfg[key]); outputs[key].out.textContent = outputs[key].show(cfg[key]); }
}

function regenerate() {
  const seed = Number($('seed').value) | 0;
  const t0 = performance.now();
  // the Rust engine (study/terrain-wasm); the JavaScript in game/src/sim/terrain/v2/ is its reference (npm run check compares them)
  terrain = createWorld(seed, { ...cfg }, /** @type {any} */ ($('size').value), ENGINE);
  // the level blocks shared by the page and its workers (null without cross-origin isolation: each keeps its own)
  // (?noshare in the address: off, for comparing)
  terrain.sharedLevels = new URLSearchParams(location.search).has('noshare') ? null : createSharedLevels(terrain.settlements.area);
  if (terrain.sharedLevels) terrain.shareLevels(terrain.sharedLevels);
  // a fixed measure of the engine: the levels of 400 × 400 cells around the first home (160 000 corners)
  const h0 = terrain.homes[0];
  terrain.levelsIn(Math.floor(h0.x / CELL) - 200, Math.floor(h0.z / CELL) - 200, 400, 400);
  const genMs = performance.now() - t0;
  view.setTerrain(terrain);
  industryLayer.setWorld(terrain);   // (after the view registered the start buildings)
  trafficLayer.setWorld(terrain);
  settlementLayer.setWorld(terrain);
  vegLayer.setWorld(terrain);
  view.setWinter(Number($('winter').value));
  vegLayer.setWinter(Number($('winter').value));
  map.setTerrain(terrain);
  $('hash').innerHTML = `Szintek hash-e (seed ${seed}, ${terrain.size}): <b>${levelHash(terrain)}</b><br>`
    + `Világ + 160 000 szint: ${genMs.toFixed(0)} ms<br>`
    + (sameAsSaved() ? 'A mentett beállítással: a <code>npm run check</code> ugyanezt írja ki erre a seedre.' : 'A beállítás eltér a mentettől.');
  showHomes();
  roadSeen = -1; tunnelSeen = -1;   // (the measurements of the roads: the new world's, even with as many roads)
}
const sameAsSaved = () => Object.keys(CONFIG).every((k) => CONFIG[k] === cfg[k]);

$('seed').addEventListener('change', regenerate);
$('size').addEventListener('change', regenerate);
$('random').addEventListener('click', () => { $('seed').value = String(Math.floor(Math.random() * 1e6)); regenerate(); });
$('apply').addEventListener('click', regenerate);
$('reset').addEventListener('click', () => { cfg = { ...CONFIG }; syncSliders(); regenerate(); });
// the game's graphics settings (gfx.js), kept in the browser like the game's
for (const [id, set] of /** @type {[string, (v: string) => void][]} */ ([['particles', (v) => gfx.setParticles(/** @type {any} */ (v))], ['shadows', (v) => gfx.setShadows(/** @type {any} */ (v))]])) {
  const el = /** @type {HTMLSelectElement} */ ($(id)), stored = localStorage.getItem(`terrain-gen.${id}`);
  if (stored !== null) el.value = stored;
  el.addEventListener('change', () => { set(el.value); localStorage.setItem(`terrain-gen.${id}`, el.value); });
  set(el.value);
}
{
  const el = /** @type {HTMLInputElement} */ ($('gameRenderer'));
  const stored = localStorage.getItem('terrain-gen.gameRenderer');
  el.checked = stored === null ? !!(STUDY.gameRenderer ?? 1) : stored !== '0';
  el.addEventListener('change', () => { localStorage.setItem('terrain-gen.gameRenderer', el.checked ? '1' : '0'); gfx.setPixelRatio(el.checked); });
}
// the frame rate (averaged over a second) and the frame time, to compare the settings
let fpsN = 0, fpsT = 0;
/** the last second's frame rate and draw counts (the header and the measurements) */
let perf = { fps: 0, ms: 0, calls: 0, triangles: 0 };
function fpsMeter(dt) {
  fpsN++; fpsT += dt;
  if (fpsT < 1) return;
  const r = view.renderer.info.render;
  perf = { fps: fpsN / fpsT, ms: (1000 * fpsT) / fpsN, calls: r.calls, triangles: r.triangles };
  $('fps').textContent = `${Math.round(perf.fps)} fps · ${perf.ms.toFixed(1)} ms`;
  fpsN = 0; fpsT = 0;
}
// the camera's view distance and field of view (the game's settings: 260 / 420 / 700 m, 40–80°; kept in the browser)
for (const [id, set] of /** @type {[string, (v: number) => void][]} */ ([['viewDist', (v) => { view.setViewDistance(v); vegLayer.setViewDistance(v); }], ['fov', (v) => view.setFov(v)]])) {
  const el = /** @type {HTMLInputElement} */ ($(id)), stored = localStorage.getItem(`terrain-gen.${id}`);
  if (stored !== null) el.value = stored;
  const apply = () => { $(`${id}Out`).textContent = el.value; set(Number(el.value)); localStorage.setItem(`terrain-gen.${id}`, el.value); };
  el.addEventListener('input', () => { apply(); if (id === 'viewDist') /** @type {HTMLSelectElement} */ ($('renderPreset')).value = ''; });
  apply();
}
// the game's RENDER DISTANCE levels set the slider
$('renderPreset').addEventListener('change', () => {
  const v = /** @type {HTMLSelectElement} */ ($('renderPreset')).value;
  if (!v) return;
  const el = /** @type {HTMLInputElement} */ ($('viewDist'));
  el.value = String(RENDER_METRES[v]);
  el.dispatchEvent(new Event('input'));
  /** @type {HTMLSelectElement} */ ($('renderPreset')).value = v;
});
const setNight = () => { const n = Number($('night').value); $('nightOut').textContent = String(n); view.setNight(n); beaconLayer.setNight(n); };
$('night').addEventListener('input', setNight);
setNight();
$('winter').addEventListener('input', () => { $('winterOut').textContent = $('winter').value; view.setWinter(Number($('winter').value)); vegLayer.setWinter(Number($('winter').value)); });
// the vegetation quality: part of the settings (cfg.vegQuality), saved with them by MENTÉS
$('vegq').addEventListener('change', () => { cfg.vegQuality = $('vegq').value; vegLayer.setQuality(/** @type {any} */ (cfg.vegQuality)); });
$('save').addEventListener('click', async () => {
  try {
    // every setting of the panel: the generator's (CONFIG, the game's copy too) and the study's own view and graphics
    const val = (id) => /** @type {HTMLInputElement} */ ($(id)).value;
    const study = { seed: Number(val('seed')) | 0, size: val('size'), winter: Number(val('winter')), night: Number(val('night')), viewDist: Number(val('viewDist')),
      fov: Number(val('fov')), particles: val('particles'), shadows: val('shadows'), gameRenderer: /** @type {HTMLInputElement} */ ($('gameRenderer')).checked ? 1 : 0 };
    const res = await fetch('/__save-config', { method: 'POST', body: JSON.stringify({ cfg, study }) });
    $('saveMsg').textContent = res.ok ? 'Mentve: game/src/config/mapgen.js (generátor) és src/config.js (a tanulmány nézete).' : `Hiba: ${await res.text()}`;
  } catch {
    $('saveMsg').textContent = 'Mentés csak a fejlesztői szerveren (npm run dev) működik.';
  }
});
$('zoomIn').addEventListener('click', () => map.zoom(1 / 1.5));
$('zoomOut').addEventListener('click', () => map.zoom(1.5));
$('bigMap').addEventListener('click', () => {
  const big = $('mapbox').classList.toggle('big');
  map.setResolution(big ? 720 : 360);
});

// ---- the build test (4.3) ----
for (const b of TECHS.filter((d) => d.kind === 'building')) $('probeSlug').add(new Option(`${b.slug} (${b.w} × ${b.d})`, b.slug));
$('probeSlug').value = 'warehouse';
let lastPick = null;
for (const id of ['probeSlug', 'probeRot', 'probeDay']) $(id).addEventListener('change', () => { if (lastPick) pick(lastPick); });

/** The build test rows for the picked cell, and its ghost in the 3D view. */
function probeRows(i, j) {
  const slug = $('probeSlug').value, { w, d } = footprintOf(slug, Number($('probeRot').value));
  const p = buildProbe(terrain, i - Math.floor(w / 2), j - Math.floor(d / 2), w, d);
  view.showProbe(p);
  const day = Math.max(0, Number($('probeDay').value) || 0);
  const fee = Math.min(BALANCE.carbonFeeMax, BALANCE.carbonFeePerDay * day);   // $ per CO₂ point on that day
  const rows = [['Építés-próba', `${slug}, ${w} × ${d} cella`],
    ['Sarokszintek a talpon', `${p.low}..${p.high} (határ ${p.limit} szint)`]];
  if (p.reasons.length) rows.push(['Nem építhető', `<b style="color:#e66">${p.reasons.join(', ')}</b>`]);
  else {
    rows.push(['Alapszint', `${p.base} m`], ['Földmunka', `${p.units} egység (~${p.units * 25} m³)`],
      ['Ára', `${p.cost} $`], ['CO₂ (egyszeri)', `${p.co2.toFixed(2)} pont`],
      [`Szén-díj (${day}. nap, ${fee.toFixed(2)} $/pont)`, `${(p.co2 * fee).toFixed(2)} $`],
      ['Földmunka összesen', `${(p.cost + p.co2 * fee).toFixed(2)} $`]);
  }
  return rows;
}

// ---- the picked point ----
function pick({ x, z }) {
  lastPick = { x, z };
  const t = terrain, i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  const corners = [t.levelAt(i, j), t.levelAt(i + 1, j), t.levelAt(i, j + 1), t.levelAt(i + 1, j + 1)];
  const steep = Math.max(Math.abs(corners[0] - corners[1]), Math.abs(corners[0] - corners[2]), Math.abs(corners[3] - corners[1]), Math.abs(corners[3] - corners[2]));
  const lake = t.lakeAt(x, z), inLake = !!lake && Math.min(...corners) < lake.surface;
  const biome = biomeOf(inLake ? 0 : Math.min(...corners), steep, t.moistureAt(x, z), t.cfg.snowLine);
  const rows = [
    ['Cella (i, j)', `${i}, ${j}`],
    ['Sarokszintek', corners.join(' · ')],
    ['Magasság', `${t.heightAt(x, z).toFixed(1)} m`],
    ['Lejtő', `${steep} szint/cella (${steep * 20}%)${steep > CLIFF_LEVELS ? ' – sziklafal' : ''}`],
    ['Tájegység', inLake ? 'tó' : BIOME_LABEL[biome]],
  ];
  if (lake) rows.push(['Tó', `${lake.id}: vízszint ${lake.surface} m, sugár ${Math.round(lake.r)} m, mélység ${lake.depth.toFixed(1)} m`]);
  rows.push(...probeRows(i, j));
  $('info').classList.remove('note');
  // (a mark on the tab when the point's data came while another tab is open)
  const pt = document.querySelector('#tabs [data-tab="point"]');
  if (ui.tab !== 'point' && pt && !pt.querySelector('.dot')) pt.insertAdjacentHTML('beforeend', '<span class="dot"></span>');
  $('info').innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join('');
}

// ---- measurements ----
let mapStats = null;
function showStats(s) { mapStats = s; renderStats(); }
let homeDist = [];
function showHomes() {
  // the nearest mountain (level ≥ 150) from every home, on 16 rays, every 250 m up to 10 km
  const t = terrain;
  homeDist = t.homes.map((h) => {
    let best = Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      for (let r = 250; r <= 10000 && r < best; r += 250) if (t.rawAt(h.x + dx * r, h.z + dz * r) >= 150) { best = r; break; }
    }
    return best;
  });
}
/** The roads' summary (length, bridges, tunnels, slopes), again whenever roads came. */
let roadSeen = -1, roadSum = null;
function roadSummary() {
  const paths = terrain.settlements.paths;
  if (paths.length === roadSeen && roadSum) return roadSum;
  roadSeen = paths.length;
  let cells = 0, sloped = 0, bridges = 0, bridgeCells = 0, tunnels = 0, tunnelCells = 0, climb = 0, longest = 0;
  for (const l of paths) {
    const P = l.path;
    let run = 0;
    for (let k = 0; k < P.length; k++) {
      const c = P[k], prev = P[k - 1];
      cells++;
      if (c.kind === ROAD_KIND.bridge) { bridgeCells++; if (prev?.kind !== ROAD_KIND.bridge) bridges++; }
      if (c.kind === ROAD_KIND.tunnel) { tunnelCells++; if (prev?.kind !== ROAD_KIND.tunnel) tunnels++; }
      if (prev && c.level !== prev.level) { sloped++; climb += Math.abs(c.level - prev.level); run++; longest = Math.max(longest, run); } else run = 0;
    }
  }
  roadSum = { km: (cells * CELL) / 1000, sloped: cells ? sloped / cells : 0, bridges, bridgeKm: (bridgeCells * CELL) / 1000, tunnels,
    tunnelKm: (tunnelCells * CELL) / 1000, climb, longestSlope: longest * CELL };
  return roadSum;
}
function renderStats() {
  const v = view.stats(), s = mapStats, sm = terrain.settlements;
  const pct = (x) => `${(x * 100).toFixed(1).replace('.', ',')}%`;
  const num = (x, d = 1) => x.toFixed(d).replace('.', ',');
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  const row = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
  // a share with its bar (x: 0..1)
  const share = (a, x, color) => `<div><span class="lab">${color ? `<i class="sw" style="background:${color}"></i>` : ''}${a}</span>`
    + `<span class="bar"><i style="width:${Math.min(100, x * 100).toFixed(1)}%;background:${color ?? '#6fb1ef'}"></i></span><span class="val">${pct(x)}</span></div>`;
  const group = (title, html) => `<div class="group"><h3>${title}</h3><div class="kv">${html}</div></div>`;
  const tile = (value, label) => `<div><b>${value}</b><span>${label}</span></div>`;
  const r = roadSummary();
  const p = settlementLayer.progress, nw = settlementLayer.workers.length;
  const net = !p ? 0 : p.done >= p.total && !settlementLayer.routing ? 1 : p.done / Math.max(1, p.total);
  const html = [];
  // the headline numbers
  html.push(`<div class="tiles">${tile(s ? `${num(s.areaKm)} km` : '–', 'játéktér oldala')}${tile(s ? `${Math.round(s.maxPeak)} m` : '–', 'legmagasabb pont')}`
    + `${tile(`${num(r.km, 0)} km`, 'út')}${tile(String([...sm.regions.values()].filter(Boolean).length), 'település')}`
    + `${tile(String(r.bridges), 'híd')}${tile(String(r.tunnels), 'alagút')}</div>`);
  if (s) {
    const A = terrain.rules.area, lakes = terrain.lakesIn(A.x0, A.z0, A.x1, A.z1).length;
    html.push(group('A játéktér', share('Tenger', s.sea, rgb(BIOME_COLOR.sea)) + share(`Tó (${lakes} db)`, s.lake ?? 0, '#5b9bc4')
      + share('Szárazföld', s.land, rgb(BIOME_COLOR.meadow)) + share('Hegyvidék ≥ 150 m', s.mountain * s.land, rgb(BIOME_COLOR.rock))
      + row('Hegy a kezdőhelyektől', homeDist.map((d, k) => `<span style="color:${HOME_COLORS[k]}">${d === Infinity ? '–' : num(d / 1000)}</span>`).join(' ') + ' km')));
    const order = ['shore', 'meadow', 'steppe', 'woodland', 'conifer', 'rock', 'snow', 'cliff'];
    html.push(group('Tájegységek a szárazföldön', order.filter((b) => s.biomes[b]).map((b) => share(BIOME_LABEL[b], s.biomes[b] / s.landCount, rgb(BIOME_COLOR[b]))).join('')));
  }
  html.push(group('Települések és utak', share(`Úthálózat (${nw} worker)`, net) + row('Utak / sikertelen', `${sm.paths.length} / ${settlementLayer.workerFailed ?? 0}`)
    + row('Út nélküli település', String(settlementLayer.workerIsolated ?? 0))
    + row('Hidak', `${r.bridges} db, ${num(r.bridgeKm, 2)} km`) + row('Alagutak', `${r.tunnels} db, ${num(r.tunnelKm, 2)} km`)
    + share('Emelkedő / lejtő útcella', r.sloped) + row('Szintkülönbség összesen', `${num(r.climb / 1000, 1)} km`)
    + row('Leghosszabb folyamatos emelkedő', `${r.longestSlope} m`)
    + row('Legnagyobb emelkedés (beállítás)', `${cfg.roadMaxGrade ?? 20}%`)));
  html.push(group('Növényzet, ipar, forgalom', row('Növényzet (látható elem)', `${vegLayer.drawn} (${vegLayer.chunks.size} chunk)`)
    + row('Ipari épület / bekötött kezdőhely', `${terrain.industry?.sites.length ?? 0} / ${terrain.industry?.nets.filter((n) => n.linked).length ?? 0} (${industryLayer.placeMs?.toFixed(0)} ms)`)
    + row('Forgalom', trafficLayer.stats())));
  html.push(group('Teljesítmény', row('Képkocka', `${Math.round(perf.fps)} fps, ${num(perf.ms)} ms`) + row('Rajzolási hívás', String(perf.calls))
    + row('Háromszög', `${num(perf.triangles / 1e6, 2)} M`) + row('Csomópont építése', `${num(v.buildMs)} ms`)
    + row('Látható csomópont', `${v.nodes} (${v.missing} vár)`)));
  $('stats').innerHTML = html.join('');
}
// the tunnel measurement (plan 4.6): again whenever roads came
let tunnelSeen = -1, tunnelBest = [], tunnelList = [];
function renderTunnels() {
  const links = terrain.settlements.paths;
  if (links.length === tunnelSeen) return;
  tunnelSeen = links.length;
  const r = tunnelCandidates(links);
  tunnelBest = r.best;
  tunnelList = tunnelsOf(links);
  const km = (m) => (m / 1000).toFixed(1).replace('.', ',');
  const total = tunnelList.reduce((s, t) => s + t.length, 0);
  const row = (a, b, attrs = '') => `<div ${attrs}><span>${a}</span><span>${b}</span></div>`;
  $('tunnelStats').innerHTML = `<div class="kv" style="margin-top:6px">${row(`<b>${tunnelList.length} alagút</b>`, `${km(total)} km`)}`
    + tunnelList.slice(0, 8).map((t, k) => row(`<b>${k + 1}.</b> ${t.id}`, `${Math.round(t.length)} m · ${terrain.levelAt(t.mid.i, t.mid.j) - t.mid.level} m föld`,
      `class="tunnel" data-t="${k}" style="cursor:pointer" title="Kattintásra a kamera az alagút szájához ugrik"`)).join('')
    + `</div><h3 style="margin-top:10px">Ahol még nyerne alagút</h3><div class="kv">`
    + row(`Utak (${r.roads})`, `${km(r.km * 1000)} km, kerülő ${km(r.extraKm * 1000)} km`) + row('Emelkedés összesen', `${Math.round(r.climb)} m`)
    + r.best.map((c, k) => row(`<b>${k + 1}.</b> ${c.id}<br><span class="note">${km(c.length)} km (légvonal ${km(c.straight)}), +${km(c.extra)} km</span>`,
      `↑ ${Math.round(c.climb)} m<br><span class="note">hágó ${Math.round(c.pass)} m</span>`,
      `class="tunnel" data-k="${k}" style="cursor:pointer" title="Kattintásra a kamera az út legmagasabb pontjára ugrik"`)).join('') + '</div>';
}
$('tunnelStats').addEventListener('click', (e) => {
  const el = /** @type {HTMLElement} */ (e.target).closest('.tunnel');
  const ds = el && /** @type {HTMLElement} */ (el).dataset;
  const c = ds && (ds.t !== undefined ? tunnelList[Number(ds.t)] : tunnelBest[Number(ds.k)]);
  if (c) view.focus(c.at.x, c.at.z);
});

setInterval(() => {
  renderStats();
  renderTunnels();
  const tg = view.controls.target, c = view.camera.position;
  const dx = tg.x - c.x, dz = tg.z - c.z, l = Math.sqrt(dx * dx + dz * dz) || 1;
  map.setView(tg.x, tg.z, { x: dx / l, z: dz / l });
}, 500);

await initWasm(() => fetch(wasmUrl));
syncSliders();
regenerate();
if (import.meta.env.DEV) Object.assign(window, { view, map, getTerrain: () => terrain }); // for debugging in the console
view.focus(terrain.homes[0].x, terrain.homes[0].z);
map.cx = terrain.homes[0].x + 4000; map.cz = terrain.homes[0].z + 4000; map.fit(); map.redraw();
