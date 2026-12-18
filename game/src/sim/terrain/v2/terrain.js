// @ts-check
// The terrain generator (plans/done/map-generation-plan.md 4.1, 4.2, 4.5): every cell corner gets a whole-number level
// (1 level = 1 m, the sea is level 0) from the seed and its coordinates alone, so the endless map needs no stored
// terrain. Pure and deterministic (only the operations allowed in noise.js), so it can move to game/src/sim/ unchanged.
import { CONFIG } from './config.js';
import { hash3, rng, fbm, ridged, smoothstep } from './noise.js';
import { homesFor, MAX_PLAYERS } from './homes.js';
import { wasmTerrain, wasmLakeAt, wasmLakesIn, wasmLakeS, wasmMoistureAt, wasmSegmentsIn, wasmRivers, wasmRiverSurface, wasmRiverSurfaceNear } from './wasm.js';
import { RIVER_BANK, RIVER_REACH, MAX_WATER } from './rivers.js';
import { WORLD_SIZES } from '../../../config/worldSizes.js';
import { createRivers } from './rivers.js';

/** Cell size in metres. */
export const CELL = 5;
/** Two neighbouring corners further apart than this many levels make a cliff (4.1, 4.5). */
export const CLIFF_LEVELS = 4;
/** metres: how far the guarantee zone's edge strays from its circle, either way (the flat core is sure to reach homeZone − this) */
export const HOME_WARP = 200;
const LAKE_REGION = 4000;   // metres: at most one lake in a square of this side
export const LAKE_DAM = 80;          // metres (in lake distance): the rim kept at least 1 m above the water around a lake
export const LAKE_FALL = 150;        // metres: beyond the rim, the ground held up falls back to the terrain over this
const LAKE_FALL_SLOPE = 0.4;         // m / m: how steeply the held-up ground falls (2 levels per cell, no cliff)
/** Metres from a lake's middle: how far its basin, rim and fall reach (lake distance d ≤ DAM + FALL, stretch ≥ 0.75). */
export const lakeReach = (r) => (r + LAKE_DAM + LAKE_FALL) / 0.75 + 10;
const LAT = 20;      // metres: the lattice of the smooth layers (4 cells)
// canyons (4.5): the noise scale of their lines (m), the half width of the floor and of the whole canyon (in noise
// units: about 30 m and 110 m), the lowest floor (m); they cut the terraced areas and the dry land around them, down to
// CANYON_REACH below the terrace threshold of the same mask noise
const CANYON_SCALE = 3500, CANYON_FLOOR = 0.01, CANYON_SIDE = 0.033, CANYON_FLOOR_MIN = 8, CANYON_REACH = 0.07;
// the smooth values per lattice point: height, continentality, terrace mask, canyon mask, canyon line (signed)
const LS = 5;
const WARP = 1800;   // metres: how far the domain warp moves the sample point of the hills and groups

const TILE = 2000; // metres: the chain segments near a point are looked up per tile of this size

// 16 directions, from an exact rotation by 22.5° (cos, sin as constants: no Math.cos/sin call).
const DIRS = (() => {
  const c = 0.9238795325112867, s = 0.3826834323650898, out = [];
  let x = 1, z = 0;
  for (let k = 0; k < 16; k++) { out.push([x, z]); const nx = c * x - s * z; z = s * x + c * z; x = nx; }
  return out;
})();

/**
 * @typedef {{ ax: number, az: number, bx: number, bz: number, ha: number, hb: number, w: number }} Segment
 *   a ridge-line piece from (ax, az) to (bx, bz), crest height ha → hb metres, half-width w metres
 * @typedef {{ x: number, z: number, r: number, h: number }} Bump  an added mountain group near a home
 */

/**
 * @param {number} seed
 * @param {typeof CONFIG} [cfg]
 * @param {import('../../../config/worldSizes.js').WorldSize} [size]
 * @param {'js' | 'wasm'} [engine] who computes the heights: this JavaScript (the reference) or the Rust module
 *   (wasm.js; the same bits, it must be loaded first). On the Rust engine the homes, the added mountain groups, the
 *   lakes, the rivers, the chains for the map and the moisture come from Rust too; this file stays their reference.
 */
export function createTerrain(seed, cfg = CONFIG, size = 'medium', engine = 'js') {
  seed |= 0;
  const ws = WORLD_SIZES[size] ?? WORLD_SIZES.medium;
  // the Rust engine (terrain-wasm/src/terrain.rs): it places the homes and the added groups itself (the same bits)
  const rust = engine === 'wasm' ? wasmTerrain(seed, /** @type {any} */ (cfg), ws.homeSpacing, ws.homeJitter, MAX_PLAYERS) : null;
  const homes = rust ? rust.homes()
    : homesFor(seed, MAX_PLAYERS, ws.homeSpacing, ws.homeJitter).map((h) => ({ i: h.i, j: h.j, x: h.i * CELL, z: h.j * CELL }));
  // the distances of the world size: the config holds the medium ones; the others scale with the home spacing, but the
  // mountains never reach into the guarantee zones, and a mountain stays within reach of the inner homes too
  const sc = ws.homeSpacing / 1000;
  const clear = Math.max(cfg.homeZone + cfg.homeBand + 300, cfg.mountainClear * sc);
  const rules = {
    size, homeSpacing: ws.homeSpacing, scale: sc,
    mountainClear: clear,                                             // no mountain closer to a home (medium 2 200 m)
    mountainFree: clear - 200,                                        // the check: nothing ≥ 150 m closer than this
    mountainNear: Math.max(cfg.mountainNear * sc, clear + 3000),      // a mountain within this of every home (6 000 m)
    bumpRadius: Math.max(800, 1600 * sc),
    cameraRange: cfg.cameraRange * sc,                                // half the home spacing (medium 2 500 m)
    /** @type {{ x0: number, z0: number, x1: number, z1: number }} */ area: { x0: 0, z0: 0, x1: 0, z1: 0 },
  };
  // the playing area (decision 2026-12-14): a square around the 3 × 3 grid of home places (8 homes on the ring, the middle place
  // empty), reaching cameraRange beyond the outer places' middles; the camera may not leave it
  {
    const mid = (k) => (k * (ws.homeSpacing + ws.homeJitter) - ws.homeJitter / 2) * CELL;   // a place's middle (m)
    rules.area = { x0: mid(0) - rules.cameraRange, z0: mid(0) - rules.cameraRange, x1: mid(2) + rules.cameraRange, z1: mid(2) + rules.cameraRange };
  }
  let cx = 0, cz = 0;
  for (const h of homes) { cx += h.x; cz += h.z; }
  cx /= homes.length; cz /= homes.length;

  // ---- mountain chains (4.5): at most one per chainRegion × chainRegion square ----
  /** @type {Map<string, Segment[]>} */
  const chainCache = new Map();
  /** @returns {Segment[]} */
  function chainsOf(rx, rz) {
    const key = `${rx},${rz}`;
    let segs = chainCache.get(key);
    if (segs) return segs;
    segs = [];
    const r = rng(hash3(seed ^ 0x5eed, rx, rz));
    if (r() < cfg.chainChance) {
      const R = cfg.chainRegion;
      let x = (rx + r()) * R, z = (rz + r()) * R;
      // a random direction without trigonometry: a point in the unit square, normalised
      let dx = 0, dz = 0, len2 = 0;
      while (len2 < 0.05 || len2 > 1) { dx = 2 * r() - 1; dz = 2 * r() - 1; len2 = dx * dx + dz * dz; }
      let l = Math.sqrt(len2); dx /= l; dz /= l;
      const length = cfg.chainMinLen + (cfg.chainMaxLen - cfg.chainMinLen) * r();
      const n = Math.max(3, Math.floor(length / 2000));
      const peak = cfg.chainPeakMin + (cfg.chainPeakMax - cfg.chainPeakMin) * r();
      const w = cfg.chainHalfWidth * (0.8 + 0.4 * r());
      const pts = [];
      for (let k = 0; k <= n; k++) {
        let h = peak * (0.78 + 0.22 * r());
        if (k > 0 && k < n && r() < 0.3) h -= cfg.passDrop * (0.7 + 0.6 * r()); // a pass (saddle)
        const taper = smoothstep(0, 2.5, Math.min(k, n - k));                   // the chain's ends go down
        pts.push({ x, z, h: h * (0.25 + 0.75 * taper) });
        // the direction drifts a little at every vertex (a small rotation, renormalised)
        const turn = (r() - 0.5) * 0.5;
        const nx = dx - turn * dz, nz = dz + turn * dx;
        l = Math.sqrt(nx * nx + nz * nz); dx = nx / l; dz = nz / l;
        x += dx * 2000; z += dz * 2000;
      }
      for (let k = 0; k < n; k++) {
        const a = pts[k], b = pts[k + 1];
        segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, ha: a.h, hb: b.h, w });
        // side ridges, perpendicular to the chain, lower and narrower
        if (k > 0 && r() < 0.28) {
          const sign = r() < 0.5 ? 1 : -1;   // left or right of the chain
          let px = a.x, pz = a.z, ph = a.h * 0.85;
          let bx = -sign * (b.z - a.z) / 2000, bz = sign * (b.x - a.x) / 2000;
          const steps = 2 + Math.floor(r() * 4);
          for (let m = 0; m < steps; m++) {
            const t2 = (r() - 0.5) * 0.6;
            const nx = bx - t2 * bz, nz = bz + t2 * bx;
            const ll = Math.sqrt(nx * nx + nz * nz) || 1; bx = nx / ll; bz = nz / ll;
            const qx = px + bx * 1500, qz = pz + bz * 1500, qh = ph * (0.6 + 0.15 * r());
            segs.push({ ax: px, az: pz, bx: qx, bz: qz, ha: ph, hb: qh, w: w * 0.6 });
            px = qx; pz = qz; ph = qh;
          }
        }
      }
    }
    chainCache.set(key, segs);
    return segs;
  }

  /** @type {Map<string, Segment[]>} */
  const tileCache = new Map();
  /** The chain segments that can reach a TILE × TILE square. @returns {Segment[]} */
  function segmentsForTile(tx, tz) {
    const key = `${tx},${tz}`;
    let list = tileCache.get(key);
    if (list) return list;
    list = [];
    const x0 = tx * TILE, z0 = tz * TILE, x1 = x0 + TILE, z1 = z0 + TILE;
    const R = cfg.chainRegion;
    const rx0 = Math.floor(x0 / R) - 2, rx1 = Math.floor(x1 / R) + 2;
    const rz0 = Math.floor(z0 / R) - 2, rz1 = Math.floor(z1 / R) + 2;
    for (let rx = rx0; rx <= rx1; rx++) for (let rz = rz0; rz <= rz1; rz++) {
      for (const s of chainsOf(rx, rz)) {
        if (Math.min(s.ax, s.bx) - s.w > x1 || Math.max(s.ax, s.bx) + s.w < x0) continue;
        if (Math.min(s.az, s.bz) - s.w > z1 || Math.max(s.az, s.bz) + s.w < z0) continue;
        list.push(s);
      }
    }
    if (tileCache.size > 4096) tileCache.clear();
    tileCache.set(key, list);
    return list;
  }

  /** Height of the chain ridges at a point (metres, before the ridged detail). */
  function chainHeight(x, z) {
    const segs = segmentsForTile(Math.floor(x / TILE), Math.floor(z / TILE));
    let best = 0;
    for (const s of segs) {
      const vx = s.bx - s.ax, vz = s.bz - s.az, len2 = vx * vx + vz * vz;
      let t = len2 > 0 ? ((x - s.ax) * vx + (z - s.az) * vz) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = s.ax + vx * t - x, pz = s.az + vz * t - z;
      const d2 = px * px + pz * pz;
      if (d2 >= s.w * s.w) continue;
      const f = 1 - Math.sqrt(d2) / s.w;
      const h = (s.ha + (s.hb - s.ha) * t) * f * f;
      if (h > best) best = h;
    }
    return best;
  }

  // ---- distance to the nearest home (for the guarantee zone and the mountain-free ring) ----
  function nearestHome(x, z) {
    let best = Infinity, k = 0;
    for (let n = 0; n < homes.length; n++) {
      const dx = x - homes[n].x, dz = z - homes[n].z, d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; k = n; }
    }
    return { d: Math.sqrt(best), k };
  }

  /** Continentality minus the sea threshold: below 0 is sea (4.2). The start area leans to land. */
  function continent(x, z) {
    const c0 = fbm(seed + 11, x / cfg.contScale, z / cfg.contScale, 5);
    const dx = x - cx, dz = z - cz;
    const bias = cfg.landBias * (1 - smoothstep(0, cfg.landBiasRadius * sc, Math.sqrt(dx * dx + dz * dz)));
    return c0 + bias - cfg.seaThreshold;
  }

  /** @type {Bump[]} */
  const bumps = [];
  const homeLevel = homes.map((h) => {
    const c = continent(h.x, h.z);
    return Math.min(40, Math.max(4, c * cfg.coastHeight + 2));
  });

  /** The smooth height before the detail, the guarantee zones, the added groups, terracing and the peak limit. */
  function natural(x, z, c, clear) {
    const land = smoothstep(-0.01, 0.06, c);
    let h = c < 0 ? c * cfg.seaDepth * 4 : c * cfg.coastHeight;
    // domain warp: the hills and mountain groups are sampled at a slowly displaced point, so they are drawn out and
    // irregular instead of round mounds on the noise lattice
    const wx = x + (fbm(seed + 51, x / 2400, z / 2400, 2) - 0.5) * WARP;
    const wz = z + (fbm(seed + 52, x / 2400, z / 2400, 2) - 0.5) * WARP;
    const hl = fbm(seed + 21, wx / cfg.hillScale, wz / cfg.hillScale, 3);
    // hills: soft noise mixed with ridges (backs and saddles, not domes)
    const hillShape = 0.55 * fbm(seed + 22, wx / 1500, wz / 1500, 4) + 0.45 * ridged(seed + 24, wx / 2100, wz / 2100, 3);
    const hills = smoothstep(cfg.hillStart, cfg.hillStart + 0.15, hl) * cfg.hillAmount * hillShape;
    const groupMask = smoothstep(cfg.mountStart, cfg.mountStart + 0.12, hl);
    const detail = ridged(seed + 7, wx / 1900, wz / 1900, 5);
    const groups = groupMask > 0 ? groupMask * cfg.groupHeight * (0.35 + 0.65 * detail) * fbm(seed + 23, wx / 2600, wz / 2600, 2) * 1.6 : 0;
    const chains = chainHeight(x, z) * (0.5 + 0.5 * detail);
    // near the homes the hills are lower too, so the 2 km around a home stays below the mountains (4.5)
    h += (hills * (0.4 + 0.6 * clear) + (groups > chains ? groups : chains) * clear) * land;
    return h;
  }
  /** The fine ±3 m detail on land (evaluated per point, not on the lattice). */
  const detailAt = (x, z, land) => (fbm(seed + 31, x / 280, z / 280, 3) - 0.5) * 6 * land;
  /** natural() with the detail (for placing the added groups). */
  const naturalFull = (x, z, c, clear) => natural(x, z, c, clear) + detailAt(x, z, smoothstep(-0.01, 0.06, c));

  // ---- a mountain group 2–6 km from every home where the seed gave none (4.5) ----
  if (rust) bumps.push(...rust.bumps());
  else for (let k = 0; k < homes.length; k++) {
    const h = homes[k];
    let max = 0;
    for (let rad = rules.mountainFree; rad <= rules.mountainNear; rad += 1000 * Math.min(1, sc)) {
      for (const [dx, dz] of DIRS) {
        const x = h.x + dx * rad, z = h.z + dz * rad;
        const c = continent(x, z);
        const v = naturalFull(x, z, c, mountainClearAt(x, z));
        if (v > max) max = v;
      }
    }
    if (max >= 150) continue;
    const r = rng(hash3(seed ^ 0xb0b, k, 7));
    const start = Math.floor(r() * 16), height = 380 + 160 * r(), radius = rules.bumpRadius;
    // the dome is below 150 m beyond 0.85 of its radius, so this far from every home it leaves their 2 km clear
    const clearance = rules.mountainClear + 0.85 * radius;
    // first on land; on a coast where no land spot is left, in the shallow sea (it rises as a mountainous island)
    // (a deeper sea last: the group rises higher by the sea's depth there, a mountainous island off a crowded coast)
    search: for (const minLand of [0.02, -0.12, -0.3]) for (let dist = rules.mountainClear + 1200 * sc; dist <= rules.mountainNear - 200; dist += 400 * Math.min(1, sc)) {
      for (let n = 0; n < 16; n++) {
        const [dx, dz] = DIRS[(start + n * 5) % 16];
        const x = h.x + dx * dist, z = h.z + dz * dist;
        const c = continent(x, z);
        if (c < minLand) continue;
        if (nearestHome(x, z).d < clearance) continue;                          // clear of every home
        bumps.push({ x, z, r: radius, h: height + (c < 0 ? -c * cfg.seaDepth * 4 : 0) });
        break search;
      }
    }
  }

  // ---- rivers (4.2, method A): from the mountains to the sea, never upwards (rivers.js) ----
  const rivers = createRivers({ seed, cfg, area: rules.area, ground: (x, z) => baseAt(x, z, continent(x, z)), homeDist: (x, z) => nearestHome(x, z).d });

  function mountainClearAt(x, z) {
    const { d } = nearestHome(x, z);
    return smoothstep(rules.mountainClear, rules.mountainClear + 1500, d);
  }

  // ---- lakes (4.2): one water level per lake, a basin dug under it, a gentle shore or a natural dam around ----
  // In every LAKE_REGION square the seed puts a lake with the chance cfg.lakeChance, its radius between
  // cfg.lakeMinSize and cfg.lakeMaxSize; its outline is irregular (noise), its surface 1 m under the lowest point of
  // its rim. No lake near the sea, in the guarantee zones, on terraces or on too steep ground. A lake keeps 1.9 radii
  // from its region's edges, so two lakes never touch.
  /** @typedef {{ id: string, x: number, z: number, r: number, surface: number, depth: number, scale: number }} Lake */
  const lakeCache = new Map();
  /** @returns {Lake | null} */
  function lakeOf(rx, rz) {
    const key = (rx + 32768) * 65536 + (rz + 32768);
    if (lakeCache.has(key)) return lakeCache.get(key);
    let lake = null;
    const r = rng(hash3(seed ^ 0x1a4e, rx, rz));
    if (r() < cfg.lakeChance) {
      const lo = Math.min(cfg.lakeMinSize, cfg.lakeMaxSize), hi = Math.max(cfg.lakeMinSize, cfg.lakeMaxSize);
      const rad = Math.min(lo + (hi - lo) * r(), (LAKE_REGION / 2 - 20) * 0.75 - LAKE_DAM - LAKE_FALL - 10);
      const margin = lakeReach(rad);
      const x = rx * LAKE_REGION + margin + r() * (LAKE_REGION - 2 * margin);
      const z = rz * LAKE_REGION + margin + r() * (LAKE_REGION - 2 * margin);
      const c = continent(x, z);
      let min = Infinity, max = -Infinity;
      for (let a = 0; a < 16; a++) {
        const v = baseAt(x + DIRS[a][0] * rad, z + DIRS[a][1] * rad, continent(x + DIRS[a][0] * rad, z + DIRS[a][1] * rad));
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const surface = Math.floor(min) - 1;
      // the ground around must not fall away too deep: the held-up rim falls back within LAKE_FALL
      let outerMin = Infinity;
      for (const dist of [rad + LAKE_DAM, rad + LAKE_DAM + LAKE_FALL * 0.7, margin - 10]) {
        for (let a = 0; a < 16; a += 2) {
          const px = x + DIRS[a][0] * dist, pz = z + DIRS[a][1] * dist;
          const v = baseAt(px, pz, continent(px, pz));
          if (v < outerMin) outerMin = v;
        }
      }
      const ok = c >= 0.04 && min > 4 && outerMin > surface + 1 - LAKE_FALL * LAKE_FALL_SLOPE * 0.8 && max - min <= 12 + rad * 0.1 && surface < cfg.maxPeak * 0.8
        && nearestHome(x, z).d > cfg.homeZone + cfg.homeBand + margin
        && !rivers.within(x, z, margin)
        && smoothstep(cfg.terraceStart, cfg.terraceStart + 0.03, fbm(seed + 41, x / 14000, z / 14000, 3)) === 0;
      if (ok) lake = { id: `l${rx},${rz}`, x, z, r: rad, surface, depth: Math.min(14, 3 + rad * 0.02), scale: Math.max(150, rad * 0.7) };
    }
    lakeCache.set(key, lake);
    return lake;
  }
  /** How far a point is in the lake: 1 on the shore line, below 1 in the water (also for drawing its outline). */
  function lakeS(l, x, z) {
    const dx = x - l.x, dz = z - l.z;
    const stretch = 0.75 + 0.6 * fbm(seed + 71, x / l.scale, z / l.scale, 3);
    return Math.sqrt(dx * dx + dz * dz) * stretch / l.r;
  }
  /** The lakes whose basin or shore may reach a point. */
  function lakesNear(x, z) {
    const rx = Math.floor(x / LAKE_REGION), rz = Math.floor(z / LAKE_REGION), out = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = lakeOf(rx + a, rz + b);
      if (!l) continue;
      const dx = x - l.x, dz = z - l.z, R = lakeReach(l.r);
      if (dx * dx + dz * dz < R * R) out.push(l);
    }
    return out;
  }
  /**
   * The basin, the bank and the rim of the lakes on the height h. A lake is always a hollow: its bed is at least 1 m
   * under the water, even at the shore; around it the ground is held at least 1 m above the water for LAKE_DAM metres
   * (wide enough that the 20 m lattice cannot open a gap), then falls back to the terrain at LAKE_FALL_SLOPE. Near the
   * shore the ground is also kept low (a gentle bank, not a wall).
   */
  function carveLakes(x, z, h, near = lakesNear(x, z)) {
    for (let n = 0; n < near.length; n++) {
      const l = near[n], s = lakeS(l, x, z);
      if (s < 1) { const bed = l.surface - 1 - (l.depth - 1) * (1 - s * s); if (h > bed) h = bed; continue; }
      const d = (s - 1) * l.r;   // metres from the shore line (in lake distance)
      if (d >= LAKE_DAM + LAKE_FALL) continue;
      // a gentle bank: at most 1 m + 15% above the water near the shore, the terrain again from LAKE_DAM on
      const cap = l.surface + 1 + d * 0.15;
      if (h > cap) h = cap + (h - cap) * smoothstep(0, LAKE_DAM, d);
      // the rim: never under the water + 1 m within LAKE_DAM, then falling back
      const floor = l.surface + 1 - (d > LAKE_DAM ? (d - LAKE_DAM) * LAKE_FALL_SLOPE : 0);
      if (h < floor) h = floor;
    }
    return h;
  }
  /** The lake a point is in (inside its shore line: there the bed is under the water), or null. @returns {Lake | null} */
  function lakeAt(x, z) {
    const near = lakesNear(x, z);
    for (let n = 0; n < near.length; n++) if (lakeS(near[n], x, z) < 1) return near[n];
    return null;
  }
  /** The lakes whose shore reaches into a box (metres). @returns {Lake[]} */
  function lakesIn(x0, z0, x1, z1) {
    const out = [];
    for (let rx = Math.floor(x0 / LAKE_REGION) - 1; rx <= Math.floor(x1 / LAKE_REGION) + 1; rx++) {
      for (let rz = Math.floor(z0 / LAKE_REGION) - 1; rz <= Math.floor(z1 / LAKE_REGION) + 1; rz++) {
        const l = lakeOf(rx, rz), R = l ? lakeReach(l.r) : 0;
        if (l && l.x + R > x0 && l.x - R < x1 && l.z + R > z0 && l.z - R < z1) out.push(l);
      }
    }
    return out;
  }
  // ---- the height: a smooth part on a lattice, the fine part per point (fast, and the same everywhere) ----
  // The noise layers (continent, warp, hills, groups, chains, added groups, the ±3 m detail, the terrace mask: all
  // with wavelengths of 70 m and more) are evaluated on a LAT metre lattice and interpolated bilinearly; per point only
  // the non-linear steps (terraces, the peak limit, the guarantee zones) are computed. Every
  // caller interpolates the same lattice values with the same operations, so the levels are the same everywhere.

  /** The height before the lakes (the noise layers, the added groups, the detail), with the continentality. */
  function baseAt(x, z, c) {
    let h = natural(x, z, c, mountainClearAt(x, z));
    for (const b of bumps) {
      const dx = x - b.x, dz = z - b.z, d2 = dx * dx + dz * dz;
      if (d2 >= b.r * b.r) continue;
      // an irregular massif, not a round dome: the distance is stretched by noise (lobes and bays in the outline),
      // and the top is broken by ridges
      const stretch = 0.75 + 0.6 * fbm(seed + 53, x / 1100, z / 1100, 3);
      const q = d2 * stretch * stretch / (b.r * b.r);
      if (q >= 1) continue;
      const f = (1 - q) * (1 - q * 0.5);
      h += b.h * f * (0.55 + 0.45 * ridged(seed + 7, x / 1500, z / 1500, 5));
    }
    return h + detailAt(x, z, smoothstep(-0.01, 0.06, c));   // the ±3 m detail too (its finest wave: 70 m)
  }

  /** The smooth part at a point: [height, continentality, terrace mask, canyon mask, canyon line]. */
  function smoothAt(x, z, out, k) {
    const c = continent(x, z);
    out[k] = carveLakes(x, z, baseAt(x, z, c));
    out[k + 1] = c;
    const f = fbm(seed + 41, x / 14000, z / 14000, 3), cs = cfg.terraceStart - CANYON_REACH;
    out[k + 2] = smoothstep(cfg.terraceStart, cfg.terraceStart + 0.03, f);
    out[k + 3] = cfg.canyonDepth > 0 ? smoothstep(cs, cs + 0.03, f) : 0;
    // the canyon line: the zero line of a warped noise (only where the mask may reach: the mask noise changes little
    // over one lattice step, so the neighbours of a masked point all have it)
    let s = 1;
    if (cfg.canyonDepth > 0 && f > cs - 0.01) {
      const wx = x + (fbm(seed + 83, x / 2500, z / 2500, 2) - 0.5) * 1600;
      const wz = z + (fbm(seed + 84, x / 2500, z / 2500, 2) - 0.5) * 1600;
      s = fbm(seed + 81, wx / CANYON_SCALE, wz / CANYON_SCALE, 3) - 0.5;
    }
    out[k + 4] = s;
  }

  /**
   * The fine part: the non-linear steps on the interpolated height h (c: continentality, tm: terrace mask, cm: canyon
   * mask, cl: canyon line).
   */
  function fineAt(x, z, h, c, tm, cm, cl, near) {
    // canyons (4.5): meandering valleys (the zero line of a warped noise) with a flat floor and steep, cliffy sides,
    // which the terraces below turn into steps; they fade out with their mask, and their floor stays above
    // CANYON_FLOOR_MIN (dry land). Later a river may run in them.
    if (cm > 0 && h > 6) {
      const e = Math.abs(cl);
      if (e < CANYON_SIDE) {
        const k = 1 - smoothstep(CANYON_FLOOR, CANYON_SIDE, e);
        h = Math.max(Math.min(h, CANYON_FLOOR_MIN), h - cfg.canyonDepth * cm * k);
      }
    }
    // plateaus and scarps: rare, on dry land (4.5)
    if (tm > 0 && h > 6) {
      const q = h / cfg.terraceStep, fl = Math.floor(q);
      const th = (fl + smoothstep(0.8, 0.97, q - fl)) * cfg.terraceStep;
      h += (th - h) * tm;
    }
    // the peak limit: a soft roll-off above 85% of maxPeak, never above it
    const top = cfg.maxPeak * 0.85;
    if (h > top) { const u = (h - top) / (cfg.maxPeak - top); h = top + (cfg.maxPeak - top) * (u / (1 + u)); }
    // the guarantee zone around every home (4.2): land, gentle, no cliff
    // its edge is irregular (decision 2026-12-14): the distance is warped by ±HOME_WARP with a 500 m noise, so the zone
    // is no circle; the flat core is sure to reach homeZone − HOME_WARP
    const nh = nearestHome(x, z), k = nh.k;
    const d = nh.d + Math.min(HOME_WARP, Math.max(-HOME_WARP, (fbm(seed + 63, x / 500, z / 500, 2) - 0.5) * 4 * HOME_WARP));
    if (d < cfg.homeZone + cfg.homeBand) {
      const w = smoothstep(cfg.homeZone, cfg.homeZone + cfg.homeBand, d);
      // the zone follows the large-scale land height (no hills, no mountains), so it has no visible rim
      const base = Math.min(60, Math.max(3, homeLevel[k] - 15, c * cfg.coastHeight + 2));
      const target = base + (fbm(seed + 61, x / 400, z / 400, 2) - 0.5) * 3;
      h = target + (h - target) * w;
    }
    // the rivers: the bed, the bank, the valley and the levee (exact, per point)
    h = rivers.carve(x, z, h);
    // the lakes once more at the point itself, last: the lattice blurs the step from the bed to the rim, and the
    // terraces may cut a rim; here it is exact (the bed under the water, the rim above it, right at the shore line)
    if (near === undefined) h = carveLakes(x, z, h);
    else if (near.length) h = carveLakes(x, z, h, near);
    return h;
  }

  // the lattice values of single points are cached (many queries share the lattice corners)
  const latKey = (gi, gj) => (gi + 1048576) * 2097152 + (gj + 1048576);
  const latIndex = new Map();
  const LAT_CAP = 1 << 19;
  let latPool = new Float64Array(LAT_CAP * LS), latUsed = 0;
  function lattice(gi, gj) {
    const key = latKey(gi, gj);
    let k = latIndex.get(key);
    if (k === undefined) {
      if (latUsed === LAT_CAP) { latIndex.clear(); latUsed = 0; }
      k = latUsed++ * LS;
      smoothAt(gi * LAT, gj * LAT, latPool, k);
      latIndex.set(key, k);
    }
    return k;
  }
  const lerp2 = (a, b, c, d, u, v) => (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;

  /** The terrain height in metres (not yet whole levels): the exact one, the levels come from it. */
  function rawAt(x, z) {
    const fx = x / LAT, fz = z / LAT, gi = Math.floor(fx), gj = Math.floor(fz), u = fx - gi, v = fz - gj;
    const a = lattice(gi, gj), b = lattice(gi + 1, gj), c = lattice(gi, gj + 1), d = lattice(gi + 1, gj + 1);
    const P = latPool;
    return fineAt(x, z,
      lerp2(P[a], P[b], P[c], P[d], u, v),
      lerp2(P[a + 1], P[b + 1], P[c + 1], P[d + 1], u, v),
      lerp2(P[a + 2], P[b + 2], P[c + 2], P[d + 2], u, v),
      lerp2(P[a + 3], P[b + 3], P[c + 3], P[d + 3], u, v),
      lerp2(P[a + 4], P[b + 4], P[c + 4], P[d + 4], u, v));
  }

  /**
   * The exact heights of the cell corners i0..i0+w × j0..j0+d (row by row, (w + 1) × (d + 1)), the same as rawAt
   * gives, but the lattice of the box is evaluated once, without the cache: for blocks of levels.
   */
  function rawGrid(i0, j0, w, d) {
    const x0 = i0 * CELL, z0 = j0 * CELL, x1 = (i0 + w) * CELL, z1 = (j0 + d) * CELL;
    const gi0 = Math.floor(x0 / LAT), gj0 = Math.floor(z0 / LAT);
    const GW = Math.floor(x1 / LAT) - gi0 + 2, GD = Math.floor(z1 / LAT) - gj0 + 2;
    const L = new Float64Array(GW * GD * LS);
    for (let a = 0; a < GW; a++) for (let b = 0; b < GD; b++) smoothAt((gi0 + a) * LAT, (gj0 + b) * LAT, L, (a * GD + b) * LS);
    const out = new Float64Array((w + 1) * (d + 1));
    const near = lakesIn(x0, z0, x1, z1);   // the lakes reaching the box (carveLakes checks each point's distance)
    for (let a = 0; a <= w; a++) {
      const x = (i0 + a) * CELL, fx = x / LAT, gi = Math.floor(fx), u = fx - gi, la = gi - gi0;
      for (let b = 0; b <= d; b++) {
        const z = (j0 + b) * CELL, fz = z / LAT, gj = Math.floor(fz), v = fz - gj, lb = gj - gj0;
        const p = (la * GD + lb) * LS, q = ((la + 1) * GD + lb) * LS, r = (la * GD + lb + 1) * LS, t = ((la + 1) * GD + lb + 1) * LS;
        out[a * (d + 1) + b] = fineAt(x, z,
          lerp2(L[p], L[q], L[r], L[t], u, v),
          lerp2(L[p + 1], L[q + 1], L[r + 1], L[t + 1], u, v),
          lerp2(L[p + 2], L[q + 2], L[r + 2], L[t + 2], u, v),
          lerp2(L[p + 3], L[q + 3], L[r + 3], L[t + 3], u, v),
          lerp2(L[p + 4], L[q + 4], L[r + 4], L[t + 4], u, v), near);
      }
    }
    return out;
  }

  /** An approximate height (the smooth part evaluated at the point itself): for far, coarse drawing only. */
  const approxBuf = new Float64Array(LS);
  function rawApprox(x, z) {
    smoothAt(x, z, approxBuf, 0);
    return fineAt(x, z, approxBuf[0], approxBuf[1], approxBuf[2], approxBuf[3], approxBuf[4]);
  }

  // the engine of the heights: this JavaScript, or the same generator in Rust (the same bits)
  const impl = rust ?? { rawAt, rawGrid, rawApprox };

  /** Whether a cell corner is under water: the sea (level ≤ 0) or a lake (inside it, below its surface). */
  function isWater(i, j, level = levelAt(i, j)) {
    if (level <= 0) return true;
    const rs = rivers.surfaceAt(i * CELL, j * CELL);
    if (rs !== null && level < rs) return true;
    const l = lakeAt(i * CELL, j * CELL);
    return !!l && level < l.surface;
  }

  /** Whole-number level of the corner (i, j) of the cell grid (corner i is at x = i · CELL). */
  function levelAt(i, j) {
    return Math.floor(impl.rawAt(i * CELL, j * CELL) + 0.5);
  }

  /** The ground height at any point: bilinear between the four corner levels (4.1). */
  function heightAt(x, z) {
    const fi = x / CELL, fj = z / CELL, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const a = levelAt(i, j), b = levelAt(i + 1, j), c = levelAt(i, j + 1), d = levelAt(i + 1, j + 1);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }

  /** Moisture in [0, 1) for the landscape types (4.2). */
  const moistureAt = (x, z) => fbm(seed + 51, x / 5200, z / 5200, 3);

  /** The chain segments that touch a box (for the 2D map). */
  function segmentsIn(x0, z0, x1, z1) {
    const set = new Set();
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor(x1 / TILE); tx++)
      for (let tz = Math.floor(z0 / TILE); tz <= Math.floor(z1 / TILE); tz++)
        for (const s of segmentsForTile(tx, tz)) set.add(s);
    return [...set];
  }

  const out = { seed, cfg, size, engine, rules, homes, bumps, wasmBumps: rust ? rust.bumps : null,
    wasmHomes: rust ? rust.homes : null,
    wasmHandle: rust ? rust.handle : -1,
    rawAt: impl.rawAt, rawGrid: impl.rawGrid, rawApprox: impl.rawApprox, lakeAt, lakesIn, lakeS, isWater,
    riversIn: rivers.riversIn, riverSurfaceAt: rivers.surfaceAt, riverSurfaceNear: rivers.surfaceNear, rivers: rivers.all, levelAt, heightAt, moistureAt, segmentsIn, continent };
  // the Rust engine answers the lakes, the chains and the moisture too (the same values: terrain-wasm/src/terrain.rs)
  if (engine === 'wasm') {
    const h = out.wasmHandle;
    out.lakeAt = (x, z) => wasmLakeAt(h, x, z);
    out.lakesIn = (x0, z0, x1, z1) => wasmLakesIn(h, x0, z0, x1, z1);
    out.lakeS = (l, x, z) => wasmLakeS(h, l, x, z);
    out.moistureAt = (x, z) => wasmMoistureAt(h, x, z);
    out.segmentsIn = (x0, z0, x1, z1) => wasmSegmentsIn(h, x0, z0, x1, z1);
    out.rivers = () => (cfg.riverChance <= 0 ? [] : wasmRivers(h));
    out.riverSurfaceAt = (x, z) => (cfg.riverChance <= 0 ? null : wasmRiverSurface(h, x, z));
    out.riverSurfaceNear = (x, z, extra) => (cfg.riverChance <= 0 ? null : wasmRiverSurfaceNear(h, x, z, extra));
    out.riversIn = (x0, z0, x1, z1) => {
      const R = MAX_WATER / 2 + RIVER_BANK + RIVER_REACH;   // as rivers.js riversIn
      return out.rivers().filter((r) => r.x0 - R < x1 && r.x1 + R > x0 && r.z0 - R < z1 && r.z1 + R > z0);
    };
    out.isWater = (i, j, level = levelAt(i, j)) => {
      if (level <= 0) return true;
      const rs = out.riverSurfaceAt(i * CELL, j * CELL);
      if (rs !== null && level < rs) return true;
      const l = wasmLakeAt(h, i * CELL, j * CELL);
      return !!l && level < l.surface;
    };
  }
  return out;
}

/** @typedef {ReturnType<typeof createTerrain>} Terrain */

/**
 * FNV-1a hash of the levels on a fixed sample (for the Node ↔ browser determinism check, 3.2).
 * @param {{ levelAt: (i: number, j: number) => number, levelOne?: (i: number, j: number) => number }} t
 */
export function levelHash(t) {
  let h = 0x811c9dc5;
  for (let a = -40; a <= 40; a++) for (let b = -40; b <= 40; b++) {
    const v = (t.levelOne ?? t.levelAt)(a * 97 + 13, b * 89 - 7) | 0;
    h = Math.imul(h ^ (v & 0xffff), 0x01000193);
    h = Math.imul(h ^ (v >>> 16), 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
