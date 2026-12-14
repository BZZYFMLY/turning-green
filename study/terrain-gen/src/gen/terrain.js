// @ts-check
// The terrain generator (plans/map-generation-plan.md 4.1, 4.2, 4.5): every cell corner gets a whole-number level
// (1 level = 1 m, the sea is level 0) from the seed and its coordinates alone, so the endless map needs no stored
// terrain. Pure and deterministic (only the operations allowed in noise.js), so it can move to game/src/sim/ unchanged.
import { CONFIG } from './config.js';
import { hash3, rng, fbm, ridged, smoothstep } from './noise.js';
import { homesFor, MAX_PLAYERS } from './homes.js';

/** Cell size in metres. */
export const CELL = 5;
/** Two neighbouring corners further apart than this many levels make a cliff (4.1, 4.5). */
export const CLIFF_LEVELS = 4;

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
 */
export function createTerrain(seed, cfg = CONFIG) {
  seed |= 0;
  const homes = homesFor(seed, MAX_PLAYERS).map((h) => ({ i: h.i, j: h.j, x: h.i * CELL, z: h.j * CELL }));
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
    const bias = cfg.landBias * (1 - smoothstep(0, cfg.landBiasRadius, Math.sqrt(dx * dx + dz * dz)));
    return c0 + bias - cfg.seaThreshold;
  }

  /** @type {Bump[]} */
  const bumps = [];
  const homeLevel = homes.map((h) => {
    const c = continent(h.x, h.z);
    return Math.min(40, Math.max(4, c * cfg.coastHeight + 2));
  });

  /** Height before the guarantee zones, the added groups, terracing and the peak limit. */
  function natural(x, z, c, clear) {
    const land = smoothstep(-0.01, 0.06, c);
    let h = c < 0 ? c * cfg.seaDepth * 4 : c * cfg.coastHeight;
    const hl = fbm(seed + 21, x / cfg.hillScale, z / cfg.hillScale, 3);
    const hills = smoothstep(cfg.hillStart, cfg.hillStart + 0.15, hl) * cfg.hillAmount * fbm(seed + 22, x / 1500, z / 1500, 4);
    const groupMask = smoothstep(cfg.mountStart, cfg.mountStart + 0.12, hl);
    const detail = ridged(seed + 7, x / 1900, z / 1900, 5);
    const groups = groupMask > 0 ? groupMask * cfg.groupHeight * (0.35 + 0.65 * detail) * fbm(seed + 23, x / 2600, z / 2600, 2) * 1.6 : 0;
    const chains = chainHeight(x, z) * (0.5 + 0.5 * detail);
    // near the homes the hills are lower too, so the 2 km around a home stays below the mountains (4.5)
    h += (hills * (0.4 + 0.6 * clear) + (groups > chains ? groups : chains) * clear) * land;
    h += (fbm(seed + 31, x / 280, z / 280, 3) - 0.5) * 6 * land;
    return h;
  }

  // ---- a mountain group 2–6 km from every home where the seed gave none (4.5) ----
  for (let k = 0; k < homes.length; k++) {
    const h = homes[k];
    let max = 0;
    for (let rad = 2000; rad <= cfg.mountainNear; rad += 1000) {
      for (const [dx, dz] of DIRS) {
        const x = h.x + dx * rad, z = h.z + dz * rad;
        const c = continent(x, z);
        const v = natural(x, z, c, mountainClearAt(x, z));
        if (v > max) max = v;
      }
    }
    if (max >= 150) continue;
    const r = rng(hash3(seed ^ 0xb0b, k, 7));
    const start = Math.floor(r() * 16), height = 380 + 160 * r(), radius = 1600;
    // the dome is below 150 m beyond 0.85 of its radius, so this far from every home it leaves their 2 km clear
    const clearance = cfg.mountainClear + 0.85 * radius;
    // first on land; on a coast where no land spot is left, in the shallow sea (it rises as a mountainous island)
    search: for (const minLand of [0.02, -0.12]) for (let dist = 3400; dist <= cfg.mountainNear - 200; dist += 400) {
      for (let n = 0; n < 16; n++) {
        const [dx, dz] = DIRS[(start + n * 5) % 16];
        const x = h.x + dx * dist, z = h.z + dz * dist;
        if (continent(x, z) < minLand) continue;
        if (nearestHome(x, z).d < clearance) continue;                          // clear of every home
        bumps.push({ x, z, r: radius, h: height });
        break search;
      }
    }
  }

  function mountainClearAt(x, z) {
    const { d } = nearestHome(x, z);
    return smoothstep(cfg.mountainClear, cfg.mountainClear + 1500, d);
  }

  /** The terrain height in metres (not yet whole levels). */
  function rawAt(x, z) {
    const c = continent(x, z);
    let h = natural(x, z, c, mountainClearAt(x, z));
    for (const b of bumps) {
      const dx = x - b.x, dz = z - b.z, d2 = dx * dx + dz * dz;
      if (d2 >= b.r * b.r) continue;
      const f = 1 - d2 / (b.r * b.r);   // a broad dome, ridged on top
      h += b.h * f * (0.7 + 0.3 * ridged(seed + 7, x / 1900, z / 1900, 5));
    }
    // plateaus, scarps and canyons: rare, on dry land (4.5)
    const tm = smoothstep(cfg.terraceStart, cfg.terraceStart + 0.03, fbm(seed + 41, x / 14000, z / 14000, 3));
    if (tm > 0 && h > 6) {
      const q = h / cfg.terraceStep, fl = Math.floor(q);
      const th = (fl + smoothstep(0.8, 0.97, q - fl)) * cfg.terraceStep;
      h += (th - h) * tm;
    }
    // the peak limit: a soft roll-off above 85% of maxPeak, never above it
    const top = cfg.maxPeak * 0.85;
    if (h > top) { const u = (h - top) / (cfg.maxPeak - top); h = top + (cfg.maxPeak - top) * (u / (1 + u)); }
    // the guarantee zone around every home (4.2): land, gentle, no cliff
    const { d, k } = nearestHome(x, z);
    if (d < cfg.homeZone + cfg.homeBand) {
      const w = smoothstep(cfg.homeZone, cfg.homeZone + cfg.homeBand, d);
      // the zone follows the large-scale land height (no hills, no mountains), so it has no visible rim
      const base = Math.min(60, Math.max(3, homeLevel[k] - 15, continent(x, z) * cfg.coastHeight + 2));
      const target = base + (fbm(seed + 61, x / 400, z / 400, 2) - 0.5) * 3;
      h = target + (h - target) * w;
    }
    return h;
  }

  /** Whole-number level of the corner (i, j) of the cell grid (corner i is at x = i · CELL). */
  function levelAt(i, j) {
    return Math.floor(rawAt(i * CELL, j * CELL) + 0.5);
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

  return { seed, cfg, homes, bumps, rawAt, levelAt, heightAt, moistureAt, segmentsIn, continent };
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
