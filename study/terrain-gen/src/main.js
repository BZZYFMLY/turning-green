// The terrain-generation study (plans/map-generation-plan.md 3.): seed, tuning sliders, 3D view, 2D map,
// measurements and the determinism hash. The generator itself is src/gen/ (pure, deterministic).
import { levelHash, CELL, CLIFF_LEVELS } from './gen/terrain.js';
import { createWorld } from './gen/world.js';
import { SettlementLayer } from './settlementLayer.js';
import { CONFIG } from './gen/config.js';
import { biomeOf } from './gen/biome.js';
import { TerrainView } from './view3d.js';
import { MapView } from './map2d.js';
import { BIOME_LABEL, HOME_COLORS } from './colors.js';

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
];

const $ = (id) => document.getElementById(id);
let cfg = { ...CONFIG };
let terrain;

const view = new TerrainView($('view'), pick);
const settlementLayer = new SettlementLayer(view.scene);
view.onFrame = (target) => settlementLayer.update(target);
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
function syncSliders() {
  for (const [key] of SLIDERS) { outputs[key].input.value = String(cfg[key]); outputs[key].out.textContent = fmt(cfg[key]); }
}
const fmt = (v) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 1000) / 1000));

function regenerate() {
  const seed = Number($('seed').value) | 0;
  terrain = createWorld(seed, { ...cfg });
  view.setTerrain(terrain);
  settlementLayer.setWorld(terrain);
  view.setWinter(Number($('winter').value));
  map.setTerrain(terrain);
  $('hash').innerHTML = `Szintek hash-e (seed ${seed}): <b>${levelHash(terrain)}</b><br>`
    + (sameAsSaved() ? 'A mentett beállítással: a <code>npm run check</code> ugyanezt írja ki erre a seedre.' : 'A beállítás eltér a mentettől.');
  showHomes();
}
const sameAsSaved = () => Object.keys(CONFIG).every((k) => CONFIG[k] === cfg[k]);

$('seed').addEventListener('change', regenerate);
$('random').addEventListener('click', () => { $('seed').value = String(Math.floor(Math.random() * 1e6)); regenerate(); });
$('apply').addEventListener('click', regenerate);
$('reset').addEventListener('click', () => { cfg = { ...CONFIG }; syncSliders(); regenerate(); });
$('winter').addEventListener('input', () => { $('winterOut').textContent = $('winter').value; view.setWinter(Number($('winter').value)); });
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

// ---- the picked point ----
function pick({ x, z }) {
  const t = terrain, i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  const corners = [t.levelAt(i, j), t.levelAt(i + 1, j), t.levelAt(i, j + 1), t.levelAt(i + 1, j + 1)];
  const steep = Math.max(Math.abs(corners[0] - corners[1]), Math.abs(corners[0] - corners[2]), Math.abs(corners[3] - corners[1]), Math.abs(corners[3] - corners[2]));
  const biome = biomeOf(Math.min(...corners), steep, t.moistureAt(x, z), t.cfg.snowLine);
  const rows = [
    ['Cella (i, j)', `${i}, ${j}`],
    ['Sarokszintek', corners.join(' · ')],
    ['Magasság', `${t.heightAt(x, z).toFixed(1)} m`],
    ['Lejtő', `${steep} szint/cella (${steep * 20}%)${steep > CLIFF_LEVELS ? ' – sziklafal' : ''}`],
    ['Tájegység', BIOME_LABEL[biome]],
  ];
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
    rows.push(['Terület', `${s.areaKm.toFixed(1)} × ${s.areaKm.toFixed(1)} km`], ['Tenger', pct(s.sea)], ['Szárazföld', pct(s.land)],
      ['Hegyvidék (≥150 m) a szárazföldön', pct(s.mountain)], ['Legmagasabb pont', `${Math.round(s.maxPeak)} m`]);
    const order = ['shore', 'meadow', 'steppe', 'woodland', 'conifer', 'rock', 'snow', 'cliff'];
    for (const b of order) if (s.biomes[b]) rows.push([`– ${BIOME_LABEL[b]}`, pct(s.biomes[b] / s.landCount)]);
  }
  rows.push(['Legközelebbi hegy', homeDist.map((d, k) => `<span style="color:${HOME_COLORS[k]}">${d === Infinity ? '–' : (d / 1000).toFixed(1)}</span>`).join(' ') + ' km']);
  const sm = terrain.settlements;
  rows.push(['Települések (betöltve)', String([...sm.regions.values()].filter(Boolean).length)],
    ['Utak / sikertelen', `${sm.paths.length} / ${settlementLayer.workerFailed ?? 0}${settlementLayer.routing ? ' (tervezés…)' : ''}`]);
  rows.push(['FPS', v.fps.toFixed(0)], ['Csomópont építése', `${v.buildMs.toFixed(1)} ms`], ['Látható csomópont', `${v.nodes} (${v.missing} vár)`],
    ['Háromszög', `${(v.triangles / 1000).toFixed(0)} e`]);
  $('stats').innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join('');
}
setInterval(() => {
  renderStats();
  const tg = view.controls.target, c = view.camera.position;
  const dx = tg.x - c.x, dz = tg.z - c.z, l = Math.sqrt(dx * dx + dz * dz) || 1;
  map.setView(tg.x, tg.z, { x: dx / l, z: dz / l });
}, 500);

syncSliders();
regenerate();
if (import.meta.env.DEV) Object.assign(window, { view, map, getTerrain: () => terrain }); // for debugging in the console
view.focus(terrain.homes[0].x, terrain.homes[0].z);
map.cx = terrain.homes[0].x + 4000; map.cz = terrain.homes[0].z + 4000; map.redraw();
