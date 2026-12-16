// Farm fields along the roads (decision 2026-12-14): rectangles of 200 × 100 to 500 × 200 m beside a road, their long
// side parallel to it, like the farmland around the towns. Presentation and scatter only: the vegetation leaves them
// empty and the view draws the crop on them; the simulation does not know them (yet).
//
// Deterministic from the seed and the routed roads: the world is cut into TILE squares, each may hold one field. A
// tile's field hangs on one of its road cells (the anchor, chosen by a hash); the road's direction there is the main
// axis of the road cells around the anchor (no trigonometry: the eigenvector of their 2 × 2 spread, with a square
// root). The field lies beside the road, GAP metres from its middle, on a hashed side; it must stay on gentle, dry
// land clear of every road, settlement and home. Two fields never overlap: of two overlapping candidates of
// neighbouring tiles the one with the smaller priority hash goes.
//
// The fields depend on the routed roads: a tile is computed again after a road arrived near it (invalidate).

import { CELL } from './terrain.js';
import { hash3, unit } from './noise.js';

/** metres: the side of a tile; at most one field a tile */
const TILE = 450;
/** metres: from the road's middle to the field's near edge (beyond the graded strip of 3 cells along the road) */
const GAP = 16;
/** cells: the road cells around the anchor that give the road's direction */
const AXIS_R = 24;
/** the share of the tiles with a road that try a field, if the config has none (config.js fieldChance, a slider) */
const CHANCE = 0.85;
/** metres: no field closer to a home (the start area stays open) */
const HOME_CLEAR = 700;

const R2 = Math.SQRT1_2;
/** the field directions (along the road): along x, the diagonal, along z, the other diagonal */
const AXES = [[1, 0], [R2, R2], [0, 1], [-R2, R2]];
/** their yaw in the view (a rotation about +Y taking the model's +X to the direction: atan2(−uz, ux)) */
const YAW = [0, -Math.PI / 4, -Math.PI / 2, -3 * Math.PI / 4];

/** the crops: name, base colour, row colour, row spacing (m; the veg-crops patches' rows, at (n + ½) × spacing from
 *  the field's middle line), row width share */
export const CROPS = /** @type {const} */ ([
  { name: 'wheat', base: [0.80, 0.68, 0.36], row: [0.70, 0.57, 0.28], spacing: 0.5, share: 0.35 },
  { name: 'corn', base: [0.36, 0.52, 0.20], row: [0.24, 0.36, 0.13], spacing: 0.8, share: 0.3 },
  { name: 'lettuce', base: [0.42, 0.30, 0.20], row: [0.50, 0.72, 0.30], spacing: 0.5, share: 0.55 },
  { name: 'sunflower', base: [0.38, 0.44, 0.18], row: [0.86, 0.70, 0.16], spacing: 0.8, share: 0.5 },
  { name: 'rapeseed', base: [0.62, 0.70, 0.20], row: [0.88, 0.82, 0.20], spacing: 0.5, share: 0.5 },
  { name: 'ploughed', base: [0.40, 0.29, 0.20], row: [0.31, 0.22, 0.15], spacing: 1.0, share: 0.45 },
  { name: 'potato', base: [0.42, 0.32, 0.22], row: [0.32, 0.46, 0.20], spacing: 0.8, share: 0.5 },
]);

/**
 * @typedef {{ id: string, x: number, z: number, ux: number, uz: number, yaw: number, len: number, wid: number, crop: number,
 *   pri: number }} Field  the middle (x, z), the unit direction along the road (ux, uz), the length along it and the
 *   width across it (m), the crop (CROPS index), the priority (overlaps: the larger stays)
 */

/** @param {any} w a world (createWorld: either engine) */
export function createFields(w) {
  const seed = w.seed, chance = w.cfg?.fieldChance ?? CHANCE;
  /** @type {Map<string, Field | null>} the candidates by tile (before the overlap test) */
  const cand = new Map();
  /** @type {Map<string, Field | null>} the fields by tile */
  const done = new Map();

  /** A tile's candidate: its field before the overlap test, or null. */
  function candidate(ti, tj) {
    const key = `${ti},${tj}`;
    if (cand.has(key)) return cand.get(key);
    let f = null;
    const h = hash3(seed ^ 0xf1e1d, ti, tj);
    let q = 0;
    const next = () => unit(hash3(h, ++q, 31));
    if (next() < chance) {
      const i0 = Math.floor(ti * TILE / CELL), j0 = Math.floor(tj * TILE / CELL), n = TILE / CELL;
      const cells = w.settlements.roadsIn(i0, j0, n, n);
      if (cells.length >= 8) {
        const a = cells[Math.floor(next() * cells.length)];
        f = place(a, next, h);
      }
    }
    cand.set(key, f);
    return f;
  }

  /** A field beside the road at the anchor cell a, or null when it does not fit. */
  function place(a, next, h) {
    // the road's direction: the main axis of the road cells around the anchor
    const near = w.settlements.roadsIn(a.i - AXIS_R, a.j - AXIS_R, 2 * AXIS_R + 1, 2 * AXIS_R + 1);
    if (near.length < 10) return null;
    let mi = 0, mj = 0;
    for (const c of near) { mi += c.i; mj += c.j; }
    mi /= near.length; mj /= near.length;
    let sxx = 0, szz = 0, sxz = 0;
    for (const c of near) { const di = c.i - mi, dj = c.j - mj; sxx += di * di; szz += dj * dj; sxz += di * dj; }
    const half = (sxx - szz) / 2, lam = (sxx + szz) / 2 + Math.sqrt(half * half + sxz * sxz);
    // a straight enough road: the cross spread small against the long one
    const small = sxx + szz - lam;
    if (lam <= 0 || small > 0.08 * lam) return null;
    let ux = sxz, uz = lam - sxx;
    if (Math.abs(ux) + Math.abs(uz) < 1e-9) { ux = sxx >= szz ? 1 : 0; uz = sxx >= szz ? 0 : 1; }
    // snapped to the nearest of the 4 axes (0°, 45°, 90°, 135°): the roads run along the cells or in steps across
    // them, and the crops' yaw comes from a table (no trigonometry)
    let best = -1, dir = 0;
    for (let k = 0; k < 4; k++) {
      const [ax, az] = AXES[k], d = Math.abs(ux * ax + uz * az);
      if (d > best) { best = d; dir = k; }
    }
    [ux, uz] = AXES[dir];
    // the size (200 × 100 … 500 × 200 m), the side, the crop; the middle on the axis line next to the anchor
    const len = 200 + Math.floor(next() * 7) * 50, wid = Math.min(200, Math.max(100, Math.floor(len * (0.35 + 0.15 * next()) / 10) * 10));
    const side = next() < 0.5 ? -1 : 1, crop = Math.floor(next() * CROPS.length);
    const ax = (mi + 0.5) * CELL, az = (mj + 0.5) * CELL;
    // the anchor's place along the axis (the field centred there, then shifted to the axis line through the cells' mean)
    const t = ((a.i + 0.5) * CELL - ax) * ux + ((a.j + 0.5) * CELL - az) * uz;
    const nx = -uz * side, nz = ux * side, off = GAP + wid / 2;
    const f = { id: '', x: ax + ux * t + nx * off, z: az + uz * t + nz * off, ux, uz, yaw: YAW[dir], len, wid, crop, pri: unit(hash3(h, 99, 7)) };
    f.id = `${Math.round(f.x)},${Math.round(f.z)}`;
    return fits(f) ? f : null;
  }

  /** On land, gentle, dry, clear of roads, settlements and homes, with the road along its near side. */
  function fits(f) {
    for (const hm of w.homes) { const dx = hm.x - f.x, dz = hm.z - f.z, r = HOME_CLEAR + f.len / 2; if (dx * dx + dz * dz < r * r) return false; }
    const [x0, z0, x1, z1] = bounds(f);
    const i0 = Math.floor(x0 / CELL), j0 = Math.floor(z0 / CELL), i1 = Math.floor(x1 / CELL), j1 = Math.floor(z1 / CELL);
    if (w.settlements.settlementsIn(i0, j0, i1 - i0 + 1, j1 - j0 + 1).some((s) => overlapsRect(f, s.i * CELL, s.j * CELL, (s.i + s.w) * CELL, (s.j + s.d) * CELL))) return false;
    for (const c of w.settlements.roadsIn(i0, j0, i1 - i0 + 1, j1 - j0 + 1)) if (inside(f, (c.i + 0.5) * CELL, (c.j + 0.5) * CELL, CELL)) return false;
    // the ground: every 20 m, no water and at most 1 level a cell (no cliff, no steep hill)
    const nu = Math.ceil(f.len / 20), nv = Math.ceil(f.wid / 20);
    for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) {
      const u = (a / nu - 0.5) * f.len, v = (b / nv - 0.5) * f.wid;
      const i = Math.floor((f.x + f.ux * u - f.uz * v) / CELL), j = Math.floor((f.z + f.uz * u + f.ux * v) / CELL);
      const l = w.levelAt(i, j);
      if (w.isWater(i, j, l) || Math.abs(l - w.levelAt(i + 1, j)) > 1 || Math.abs(l - w.levelAt(i, j + 1)) > 1) return false;
      if (w.riverSurfaceNear && w.riverSurfaceNear((i + 0.5) * CELL, (j + 0.5) * CELL, 2 * CELL) !== null) return false;
    }
    return true;
  }

  /** A tile's field: its candidate, unless it overlaps a neighbouring tile's candidate of a larger priority. */
  function fieldOf(ti, tj) {
    const key = `${ti},${tj}`;
    if (done.has(key)) return done.get(key);
    let f = candidate(ti, tj);
    if (f) for (let a = -1; a <= 1 && f; a++) for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const g = candidate(ti + a, tj + b);
      if (g && g.pri > f.pri && overlaps(f, g)) { f = null; break; }
    }
    done.set(key, f);
    return f;
  }

  /** @returns {Field[]} the fields reaching into the rectangle (metres) */
  function fieldsIn(x0, z0, x1, z1) {
    const out = [];
    const R = 300;   // a field's half diagonal at most ~270 m, its middle up to GAP + 100 m out of its tile
    for (let ti = Math.floor((x0 - R - 120) / TILE); ti <= Math.floor((x1 + R + 120) / TILE); ti++)
      for (let tj = Math.floor((z0 - R - 120) / TILE); tj <= Math.floor((z1 + R + 120) / TILE); tj++) {
        const f = fieldOf(ti, tj);
        if (!f) continue;
        const [a, b, c, d] = bounds(f);
        if (c >= x0 && a <= x1 && d >= z0 && b <= z1) out.push(f);
      }
    return out;
  }

  /** Forget the tiles near a rectangle of cells (a road arrived there): their fields are computed again. */
  function invalidate(i0, j0, i1, j1) {
    const m = AXIS_R * CELL + TILE;
    for (let ti = Math.floor((i0 * CELL - m) / TILE) - 1; ti <= Math.floor((i1 * CELL + m) / TILE) + 1; ti++)
      for (let tj = Math.floor((j0 * CELL - m) / TILE) - 1; tj <= Math.floor((j1 * CELL + m) / TILE) + 1; tj++) {
        cand.delete(`${ti},${tj}`);
        done.delete(`${ti},${tj}`);
      }
    // a neighbour's overlap test used these candidates
    for (const k of [...done.keys()]) {
      const [ti, tj] = k.split(',').map(Number);
      if (ti * TILE >= i0 * CELL - m - 2 * TILE && ti * TILE <= i1 * CELL + m + 2 * TILE && tj * TILE >= j0 * CELL - m - 2 * TILE && tj * TILE <= j1 * CELL + m + 2 * TILE) done.delete(k);
    }
  }

  return { fieldsIn, invalidate, TILE };
}

/** The axis-aligned box of a field (metres). */
export function bounds(f) {
  const ex = Math.abs(f.ux) * f.len / 2 + Math.abs(f.uz) * f.wid / 2, ez = Math.abs(f.uz) * f.len / 2 + Math.abs(f.ux) * f.wid / 2;
  return [f.x - ex, f.z - ez, f.x + ex, f.z + ez];
}

/** Whether the point (x, z) is in the field, grown by m metres. */
export function inside(f, x, z, m = 0) {
  const dx = x - f.x, dz = z - f.z;
  return Math.abs(dx * f.ux + dz * f.uz) <= f.len / 2 + m && Math.abs(-dx * f.uz + dz * f.ux) <= f.wid / 2 + m;
}

/** The field's local coordinates of (x, z): along the road (u) and across it (v), from its middle. */
export function local(f, x, z) {
  const dx = x - f.x, dz = z - f.z;
  return [dx * f.ux + dz * f.uz, -dx * f.uz + dz * f.ux];
}

/** Whether two fields overlap (no margin). */
export function overlapsField(f, g) { return overlaps(f, g, -0.5); }

/** Separating axes: two fields (rotated rectangles) overlap, with a 10 m margin. */
function overlaps(f, g, margin = 10) {
  const ax = [[f.ux, f.uz], [-f.uz, f.ux], [g.ux, g.uz], [-g.uz, g.ux]];
  for (const [px, pz] of ax) {
    const r = (h) => Math.abs(h.ux * px + h.uz * pz) * h.len / 2 + Math.abs(-h.uz * px + h.ux * pz) * h.wid / 2;
    if (Math.abs((g.x - f.x) * px + (g.z - f.z) * pz) > r(f) + r(g) + margin) return false;
  }
  return true;
}

/** Whether a field overlaps an axis-aligned rectangle (metres). */
export function overlapsBox(f, x0, z0, x1, z1) {
  return overlaps(f, { x: (x0 + x1) / 2, z: (z0 + z1) / 2, ux: 1, uz: 0, len: x1 - x0, wid: z1 - z0 }, -0.5);   // (touching its edge is no overlap)
}

function overlapsRect(f, x0, z0, x1, z1) {
  return overlaps(f, { x: (x0 + x1) / 2, z: (z0 + z1) / 2, ux: 1, uz: 0, len: x1 - x0, wid: z1 - z0 });
}
