// The terrain-generation study (plans/map-generation-plan.md 3.): seed, tuning sliders, 3D view, 2D map,
// measurements and the determinism hash. The generator itself is src/gen/ (pure, deterministic).
import { levelHash, CELL, CLIFF_LEVELS } from './gen/terrain.js';
import { createWorld } from './gen/world.js';
import { createSharedLevels } from './gen/sharedLevels.js';
import { initWasm } from './gen/wasm.js';
import wasmUrl from './wasm/terrain.wasm?url';
import { SettlementLayer } from './settlementLayer.js';
import { VegLayer } from './vegLayer.js';
import { IndustryLayer } from './industryLayer.js';
import { TrafficLayer } from './trafficLayer.js';
import { SmokeLayer } from './smoke.js';
import { GfxLayer, RENDER_METRES } from './gfx.js';
import { CONFIG } from './gen/config.js';
import { biomeOf } from './gen/biome.js';
import { TerrainView } from './view3d.js';
import { MapView } from './map2d.js';
import { BIOME_LABEL, HOME_COLORS } from './colors.js';
import { buildProbe } from './gen/buildProbe.js';
import { tunnelCandidates, tunnelsOf } from './tunnelStats.js';
import { TECHS, footprintOf } from '../../../game/src/config/buildings.js';
import { BALANCE } from '../../../game/src/config/balance.js';

/** The sliders: [config key, label, min, max, step]. */
const SLIDERS = [
  ['seaThreshold', 'Tenger aránya', 0.3, 0.5, 0.005],
  ['contScale', 'Kontinens lépték (m)', 12000, 60000, 1000],
  ['maxPeak', 'Legmagasabb csúcs (m)', 300, 1200, 10],
  ['chainChance', 'Hegyláncok esélye', 0, 1, 0.02],
  ['chainMinLen', 'Lánc min. hossz (m)', 5000, 50000, 1000],
  ['chainMaxLen', 'Lánc max. hossz (m)', 10000, 80000, 1000],
  ['chainHalfWidth', 'Lánc félszélesség (m)', 1000, 5000, 100],
  ['chainPeakMin', 'Láncgerinc min. (m)', 200, 900, 10],
  ['chainPeakMax', 'Láncgerinc max. (m)', 300, 1100, 10],
  ['passDrop', 'Hágók mélysége (m)', 0, 400, 10],
  ['mountStart', 'Hegycsoportok küszöbe', 0.5, 0.8, 0.005],
  ['groupHeight', 'Hegycsoport magasság (m)', 100, 900, 10],
  ['hillStart', 'Dombvidék küszöbe', 0.35, 0.7, 0.005],
  ['hillAmount', 'Dombok magassága (m)', 0, 200, 5],
  ['terraceStart', 'Teraszok küszöbe', 0.7, 0.95, 0.005],
  ['terraceStep', 'Teraszlépcső (m)', 6, 40, 1],
  ['snowLine', 'Hóhatár nyáron (m)', 300, 1000, 10],
  ['lakeChance', 'Tavak gyakorisága (4 km-enként)', 0, 1, 0.01],
  ['lakeMinSize', 'Tó legkisebb sugara (m)', 40, 1000, 10],
  ['lakeMaxSize', 'Tó legnagyobb sugara (m)', 40, 1000, 10],
  ['canyonDepth', 'Kanyonok mélysége (m, a teraszos vidéken)', 0, 200, 5],
  ['riverChance', 'Folyóforrások esélye (3 km-enként)', 0, 1, 0.05],
  ['riverSourceMin', 'Forrás legalacsonyabb pontja (m)', 100, 600, 10],
  ['fieldChance', 'Szántóföldek gyakorisága (450 m-enként, út mentén)', 0, 1, 0.05],
];

const $ = (id) => document.getElementById(id);
// ?js: the JavaScript reference instead of the Rust engine (for comparing, and for what Rust does not have yet)
const ENGINE = new URLSearchParams(location.search).has('js') ? 'js' : 'wasm';
let cfg = { ...CONFIG };
let terrain;

const view = new TerrainView($('view'), pick);
if (import.meta.env.DEV) /** @type {any} */ (window).__view = view;   // for debugging in the console
const settlementLayer = new SettlementLayer(view.scene);
if (import.meta.env.DEV) /** @type {any} */ (window).__layer = settlementLayer;
const vegLayer = new VegLayer(view.scene);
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
if (import.meta.env.DEV) /** @type {any} */ (window).__traffic = trafficLayer;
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
};
settlementLayer.onRoad = (i0, j0, i1, j1, link) => { view.addRoads([link], [i0, j0, i1, j1]); vegLayer.invalidate(i0, j0, i1, j1); };
const map = new MapView($('map'), (p) => { view.focus(p.x, p.z); pick(p); }, showStats);

// ---- sliders ----
const outputs = {};
for (const [key, label, min, max, step] of SLIDERS) {
  const row = document.createElement('div');
  row.className = 'row';
  row.innerHTML = `<label for="s-${key}">${label}</label><input id="s-${key}" type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
  $('sliders').appendChild(row);
  const input = row.querySelector('input'), out = row.querySelector('output');
  outputs[key] = { input, out };
  input.addEventListener('input', () => { cfg[key] = Number(input.value); out.textContent = fmt(cfg[key]); });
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
  for (const [key] of SLIDERS) { outputs[key].input.value = String(cfg[key]); outputs[key].out.textContent = fmt(cfg[key]); }
}
const fmt = (v) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 1000) / 1000));

function regenerate() {
  const seed = Number($('seed').value) | 0;
  const t0 = performance.now();
  // the Rust engine (study/terrain-wasm); the JavaScript in src/gen/ is its reference (npm run check compares them)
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
  el.checked = localStorage.getItem('terrain-gen.gameRenderer') !== '0';
  el.addEventListener('change', () => { localStorage.setItem('terrain-gen.gameRenderer', el.checked ? '1' : '0'); gfx.setPixelRatio(el.checked); });
}
// the frame rate (averaged over a second) and the frame time, to compare the settings
let fpsN = 0, fpsT = 0;
function fpsMeter(dt) {
  fpsN++; fpsT += dt;
  if (fpsT < 1) return;
  const r = view.renderer.info.render;
  $('fps').textContent = `${Math.round(fpsN / fpsT)} fps · ${(1000 * fpsT / fpsN).toFixed(1)} ms · ${r.calls} hívás · ${(r.triangles / 1e6).toFixed(2)} M háromszög`;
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
$('winter').addEventListener('input', () => { $('winterOut').textContent = $('winter').value; view.setWinter(Number($('winter').value)); vegLayer.setWinter(Number($('winter').value)); });
// the vegetation quality: part of the settings (cfg.vegQuality), saved with them by MENTÉS
$('vegq').addEventListener('change', () => { cfg.vegQuality = $('vegq').value; vegLayer.setQuality(/** @type {any} */ (cfg.vegQuality)); });
$('save').addEventListener('click', async () => {
  try {
    const res = await fetch('/__save-config', { method: 'POST', body: JSON.stringify(cfg) });
    $('saveMsg').textContent = res.ok ? 'Mentve: src/gen/config.js és game/src/config/mapgen.js.' : `Hiba: ${await res.text()}`;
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
function renderStats() {
  const v = view.stats(), s = mapStats;
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const rows = [];
  if (s) {
    rows.push(['Terület', `${s.areaKm.toFixed(1)} × ${s.areaKm.toFixed(1)} km`], ['Tenger', pct(s.sea)], ['Tó', `${pct(s.lake ?? 0)} (${(() => { const A = terrain.rules.area; return terrain.lakesIn(A.x0, A.z0, A.x1, A.z1).length; })()} db a játéktéren)`], ['Szárazföld', pct(s.land)],
      ['Hegyvidék (≥150 m) a szárazföldön', pct(s.mountain)], ['Legmagasabb pont', `${Math.round(s.maxPeak)} m`]);
    const order = ['shore', 'meadow', 'steppe', 'woodland', 'conifer', 'rock', 'snow', 'cliff'];
    for (const b of order) if (s.biomes[b]) rows.push([`– ${BIOME_LABEL[b]}`, pct(s.biomes[b] / s.landCount)]);
  }
  rows.push(['Legközelebbi hegy', homeDist.map((d, k) => `<span style="color:${HOME_COLORS[k]}">${d === Infinity ? '–' : (d / 1000).toFixed(1)}</span>`).join(' ') + ' km']);
  const sm = terrain.settlements;
  rows.push(['Települések (betöltve)', String([...sm.regions.values()].filter(Boolean).length)],
    ['Utak / sikertelen', `${sm.paths.length} / ${settlementLayer.workerFailed ?? 0}`],
    ['Úthálózat a játéktéren', (() => {
      const p = settlementLayer.progress;
      if (!p) return 'tervezés…';
      const n = settlementLayer.workers.length;
      return p.done >= p.total && !settlementLayer.routing ? `kész (${n} worker)` : `${Math.round((100 * p.done) / Math.max(1, p.total))}% (${n} worker)…`;
    })()],
    ['Út nélküli település', String(settlementLayer.workerIsolated ?? 0)],
    ['Növényzet (látható elem)', `${vegLayer.drawn} (${vegLayer.chunks.size} chunk)`],
    ['Ipari épület / bekötött kezdőhely', `${terrain.industry?.sites.length ?? 0} / ${terrain.industry?.nets.filter((n) => n.linked).length ?? 0} (${industryLayer.placeMs?.toFixed(0)} ms)`],
    ['Forgalom', trafficLayer.stats()]);
  rows.push(['FPS', v.fps.toFixed(0)], ['Csomópont építése', `${v.buildMs.toFixed(1)} ms`], ['Látható csomópont', `${v.nodes} (${v.missing} vár)`],
    ['Háromszög', `${(v.triangles / 1000).toFixed(0)} e`]);
  $('stats').innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join('');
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
  $('tunnelStats').innerHTML = `<div class="sum"><div><span>Alagutak (${tunnelList.length})</span><span>${km(total)} km</span></div></div>`
    + tunnelList.slice(0, 8).map((t, k) => `<div class="tunnel" data-t="${k}" style="cursor:pointer" title="Kattintásra a kamera az alagút szájához ugrik">`
      + `<b>${k + 1}. ${t.id}</b> <span class="note">${Math.round(t.length)} m, ${terrain.levelAt(t.mid.i, t.mid.j) - t.mid.level} m föld fölötte</span></div>`).join('')
    + `<div class="note" style="margin-top:8px">A legnagyobb kerülők és emelkedések:</div><div class="sum">`
    + `<div><span>Utak (${r.roads})</span><span>${r.km.toFixed(1).replace('.', ',')} km, ebből kerülő ${r.extraKm.toFixed(1).replace('.', ',')} km</span></div>`
    + `<div><span>Emelkedés összesen</span><span>${Math.round(r.climb)} m</span></div></div>`
    + r.best.map((c, k) => `<div class="tunnel" data-k="${k}" style="cursor:pointer;margin-top:4px" title="Kattintásra a kamera az út legmagasabb pontjára ugrik">`
      + `<b>${k + 1}. ${c.id}</b><br><span class="note">${km(c.length)} km (légvonal ${km(c.straight)}), kerülő +${km(c.extra)} km, `
      + `emelkedés ${Math.round(c.climb)} m, hágó ${Math.round(c.pass)} m</span></div>`).join('');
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
