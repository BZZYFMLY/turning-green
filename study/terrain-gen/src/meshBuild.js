// The arrays of one terrain node of the 3D view (view3d.js): (QUADS + 1)² corner vertices plus the skirts, their
// normals and colours. Pure (no three.js), so the mesh workers (meshWorker.js) build them off the main thread; the
// page only turns them into geometry. Presentation only: it reads game/src/sim/terrain/v2/.
import { CELL, CLIFF_LEVELS } from '../../../game/src/sim/terrain/v2/terrain.js';
import { biomeOf } from '../../../game/src/sim/terrain/v2/biome.js';
import { forestClass, FLOOR_TINT, FLOOR_COLOR } from '../../../game/src/sim/terrain/v2/vegetation.js';
import { hash3, unit } from '../../../game/src/sim/terrain/v2/noise.js';
import { BIOME_COLOR } from './colors.js';
import { wasmNodeArrays } from '../../../game/src/sim/terrain/v2/wasm.js';

export const QUADS = 32;   // quads per node side

const GRADE_SLOPE = 1;   // the cut and embankment slopes: one metre up or down per metre away from the road (45°)
const MARGIN = 4;        // corners sampled around a node: the wall marks look 3 corners out, each needs its neighbours
const WALL_MIN = 8;      // cliff corners in the 5 × 5 around a corner that make a wall (fewer: a fragment, drawn as a slope)
const FOOT_MIN = 6;      // … that make the ground below them scree
const SCREE = [146, 138, 124], SCREE_MIX = 0.5;

/**
 * The cliff marks of the corners -3..n+3 of a node (row by row, n + 7 per row) from its raw heights (MARGIN around):
 * a cliff corner differs by more than CLIFF_LEVELS per cell from a neighbour (as biomeOf); a wall corner (-1..n+1) is
 * a cliff corner with at least WALL_MIN cliff corners in the 5 × 5 around it; a foot corner (0..n) is no cliff corner
 * but has FOOT_MIN of them around, one of them at least 3 m above it (the scree); rock (0..n): 1 on a wall corner,
 * 0.5 next to one (so the shader draws every steep face there as the wall, and its outline follows the faces, not
 * the corners).
 * The same in Rust (terrain-wasm/src/mesh.rs cliff_marks).
 */
export function cliffMarks(raw, N, n, step) {
  const W = n + 7, lv = (a, b) => Math.floor(raw[(b + MARGIN) * N + (a + MARGIN)] + 0.5);
  const cliffV = new Uint8Array(W * W), wall = new Uint8Array(W * W), foot = new Uint8Array(W * W), rock = new Float32Array(W * W);
  for (let b = -3; b <= n + 3; b++) for (let a = -3; a <= n + 3; a++) {
    const l = lv(a, b);
    const s = Math.max(Math.abs(lv(a + 1, b) - l), Math.abs(lv(a - 1, b) - l), Math.abs(lv(a, b + 1) - l), Math.abs(lv(a, b - 1) - l)) / step;
    if (s > CLIFF_LEVELS) cliffV[(b + 3) * W + (a + 3)] = 1;
  }
  for (let b = -1; b <= n + 1; b++) for (let a = -1; a <= n + 1; a++) {
    const m = (b + 3) * W + (a + 3), l = lv(a, b);
    let cnt = 0, above = false;
    for (let db = -2; db <= 2; db++) for (let da = -2; da <= 2; da++) {
      if (!cliffV[m + db * W + da]) continue;
      cnt++;
      if (lv(a + da, b + db) >= l + 3) above = true;
    }
    if (cliffV[m]) wall[m] = cnt >= WALL_MIN ? 1 : 0;
    else foot[m] = cnt >= FOOT_MIN && above ? 1 : 0;
  }
  for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) {
    const m = (b + 3) * W + (a + 3);
    if (wall[m]) { rock[m] = 1; continue; }
    for (let db = -1; db <= 1; db++) for (let da = -1; da <= 1; da++) if (wall[m + db * W + da]) rock[m] = 0.5;
  }
  return { cliffV, wall, foot, rock };
}   // the cut and embankment slopes: one metre up or down per metre away from the road (45°)

/**
 * The terrain height next to the roads (presentation of plan 4.3: cuts and embankments): never above the road surface
 * (a cut, so the road is not covered) and never far below it (an embankment), with 45° slopes away from the road.
 */
export function gradeAt(sm, x, z, y, wet = false) {
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  let hi = Infinity, lo = -Infinity;
  for (let a = i - 2; a <= i + 1; a++) for (let b = j - 2; b <= j + 1; b++) {
    const q = sm.roadCorners(a, b);
    if (!q) continue;
    const dx = Math.max(a * CELL - x, 0, x - (a + 1) * CELL), dz = Math.max(b * CELL - z, 0, z - (b + 1) * CELL);
    const d = Math.sqrt(dx * dx + dz * dz);
    hi = Math.min(hi, Math.min(q[0], q[1], q[2], q[3]) - 0.15 + d * GRADE_SLOPE);
    lo = Math.max(lo, Math.max(q[0], q[1], q[2], q[3]) - 0.6 - d * GRADE_SLOPE);
  }
  if (lo > y && !wet) y = lo;   // (no embankment in a river: the road crosses it on a bridge)
  if (hi < y) y = hi;
  return y;
}

/**
 * The vertex arrays of the node of `cells` cells at the corner (i0, j0).
 * @param {import('../../../game/src/sim/terrain/v2/world.js').World} t
 * @returns {{ pos: Float32Array, nor: Float32Array, col: Float32Array, rock: Float32Array }}
 */
/** metres: the soft edge of a building's levelled ground (flattenPads) */
export const BUILD_PAD_EDGE = CELL;

/**
 * The ground under the placed buildings levelled to their base level (presentation only: the levels stay; the
 * build probe already counts this earthwork). A model stands on its footprint's base level (the mean of its corners,
 * rounded), so on a slope the uphill ground rose through its floor; now the fine nodes' vertices inside a footprint
 * are drawn at the base (5 cm under it, so the model's ground plate does not flicker against the terrain) and blend
 * back to the terrain over BUILD_PAD_EDGE around it, their normals turned up with them. The skirts follow their edge
 * vertex. Done after buildNodeArrays, so both engines' arrays (compared by npm run check) are the same before it.
 * @param {Float32Array} pos @param {Float32Array} nor @param {number} i0 @param {number} j0 @param {number} cells
 * @param {{ i: number, j: number, w: number, d: number, base: number }[]} pads
 */
export function flattenPads(pos, nor, i0, j0, cells, pads) {
  const step = cells / QUADS, n = QUADS, V = (n + 1) * (n + 1), span = step * CELL;
  if (step > 2 || !pads.length) return;
  const x0 = i0 * CELL, z0 = j0 * CELL, x1 = x0 + n * span, z1 = z0 + n * span, e = BUILD_PAD_EDGE;
  const near = pads.filter((p) => p.i * CELL - e < x1 && (p.i + p.w) * CELL + e > x0 && p.j * CELL - e < z1 && (p.j + p.d) * CELL + e > z0);
  if (!near.length) return;
  const delta = new Float32Array(V);
  for (let v = 0; v < V; v++) {
    const x = x0 + pos[v * 3], z = z0 + pos[v * 3 + 2];
    let best = 1, target = 0;
    for (const p of near) {
      const dx = Math.max(p.i * CELL - x, 0, x - (p.i + p.w) * CELL), dz = Math.max(p.j * CELL - z, 0, z - (p.j + p.d) * CELL);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= e) continue;
      const t = d / e, w = t * t * (3 - 2 * t);
      if (w < best) { best = w; target = p.base - 0.05; }
    }
    if (best >= 1) continue;
    const y = pos[v * 3 + 1], ny = target + (y - target) * best;
    delta[v] = ny - y;
    pos[v * 3 + 1] = ny;
    let nx = nor[v * 3] * best, nyv = nor[v * 3 + 1] * best + (1 - best), nz = nor[v * 3 + 2] * best;
    const l = 1 / Math.sqrt(nx * nx + nyv * nyv + nz * nz);
    nor[v * 3] = nx * l; nor[v * 3 + 1] = nyv * l; nor[v * 3 + 2] = nz * l;
  }
  // the skirts (buildNodeArrays: the north, south, west and east edge vertices again) move with their edge vertex
  const edges = [];
  for (let a = 0; a <= n; a++) edges.push(a);
  for (let a = 0; a <= n; a++) edges.push(n * (n + 1) + a);
  for (let b = 0; b <= n; b++) edges.push(b * (n + 1));
  for (let b = 0; b <= n; b++) edges.push(b * (n + 1) + n);
  edges.forEach((src, k) => { pos[(V + k) * 3 + 1] += delta[src]; });
}

export function buildNodeArrays(t, i0, j0, cells) {
  // the Rust engine builds the same arrays (terrain-wasm/src/mesh.rs), with its own settlements' pads near the node
  if (t.engine === 'wasm') return wasmNodeArrays(t.wasmHandle, i0, j0, cells);
    const step = cells / QUADS, n = QUADS, N = n + 1 + 2 * MARGIN, span = step * CELL;
    const raw = new Float32Array(N * N);
    // near nodes: the exact heights (the levels of the simulation); far, coarse ones: the fast approximation
    const sample = step <= 4 ? t.rawAt : t.rawApprox;
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) raw[b * N + a] = sample((i0 + (a - MARGIN) * step) * CELL, (j0 + (b - MARGIN) * step) * CELL);
    const lv = (idx) => Math.floor(raw[idx] + 0.5);
    const { cliffV, wall, foot, rock: rockM } = cliffMarks(raw, N, n, step);
    const V = (n + 1) * (n + 1), S = 4 * (n + 1);
    const pos = new Float32Array((V + S) * 3), nor = new Float32Array((V + S) * 3), col = new Float32Array((V + S) * 3);
    const rock = new Float32Array(V + S);
    const seed = t.seed;
    const lakesHere = t.lakesIn(i0 * CELL, j0 * CELL, (i0 + cells) * CELL, (j0 + cells) * CELL);
    const riversHere = t.riversIn ? t.riversIn(i0 * CELL, j0 * CELL, (i0 + cells) * CELL, (j0 + cells) * CELL).length > 0 : false;
    // next to the roads the terrain is graded to them (only on the near, fine nodes: farther the roads are not drawn)
    const graded = step <= 2 && t.settlements && t.settlements.roads.size > 0;
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) {
      const idx = (b + MARGIN) * N + (a + MARGIN), v = b * (n + 1) + a, level = lv(idx);
      // under water the ground is drawn lower (presentation only: the levels stay), so the shore line does not
      // flicker between the sea surface and a sea floor only a fraction of a metre below it
      // a lake corner (in a lake, under its surface) is drawn lower too, and in the water's colour
      const lake = lakesHere.length ? t.lakeAt((i0 + a * step) * CELL, (j0 + b * step) * CELL) : null;
      const rs = riversHere && level > 0 ? t.riverSurfaceAt((i0 + a * step) * CELL, (j0 + b * step) * CELL) : null;
      const inLake = (!!lake && level < lake.surface) || (rs !== null && level < rs);   // a lake or a river corner
      let y = level > 0 ? (inLake ? level - 1.5 : level) : level - 2.5;
      // on the coarser nodes the corners are far apart: next to a river the ground is drawn under its water, so the
      // river does not break up into dashes between the corners (presentation only)
      if (step >= 2 && riversHere && level > 0) {
        const near = t.riverSurfaceNear((i0 + a * step) * CELL, (j0 + b * step) * CELL, Math.min(step * CELL * 0.75, 40));
        if (near !== null && y > near - 1.5) y = near - 1.5;
      }
      if (graded) y = gradeAt(t.settlements, (i0 + a * step) * CELL, (j0 + b * step) * CELL, y, rs !== null && level < rs);
      pos[v * 3] = a * span; pos[v * 3 + 1] = y; pos[v * 3 + 2] = b * span;
      // smooth shading from the unrounded height, so the 1 m steps of gentle slopes do not show as facets
      const hx = (raw[idx + 1] - raw[idx - 1]) / (2 * span), hz = (raw[idx + N] - raw[idx - N]) / (2 * span);
      const il = 1 / Math.sqrt(hx * hx + 1 + hz * hz);
      nor[v * 3] = -hx * il; nor[v * 3 + 1] = il; nor[v * 3 + 2] = -hz * il;
      let steep = Math.max(Math.abs(lv(idx + 1) - level), Math.abs(lv(idx - 1) - level), Math.abs(lv(idx + N) - level), Math.abs(lv(idx - N) - level)) / step;
      // a cliff fragment (not part of a wall) is drawn as the steep rocky slope around it, not as a wall (4.5)
      const m = (b + 3) * (n + 7) + (a + 3);
      if (cliffV[m] && !wall[m]) steep = CLIFF_LEVELS;
      const gi = i0 + a * step, gj = j0 + b * step;
      const moist = t.moistureAt(gi * CELL, gj * CELL);
      const biome = biomeOf(inLake ? 0 : level, steep, moist, Infinity);
      const c = BIOME_COLOR[biome], k = (0.93 + 0.12 * unit(hash3(seed, gi, gj))) / 255;
      // the forest floor under the vegetation (vegetation.js): darker green the denser the wood
      const ft = FLOOR_TINT[forestClass(seed, gi * CELL, gj * CELL, biome, moist)], fc = biome === 'conifer' ? FLOOR_COLOR.conifer : FLOOR_COLOR.other;
      let r = c[0] + (fc[0] - c[0]) * ft, g = c[1] + (fc[1] - c[1]) * ft, bl = c[2] + (fc[2] - c[2]) * ft;
      // scree at the foot of a wall
      if (foot[m] && !inLake && level > 0) { r += (SCREE[0] - r) * SCREE_MIX; g += (SCREE[1] - g) * SCREE_MIX; bl += (SCREE[2] - bl) * SCREE_MIX; }
      col[v * 3] = r * k; col[v * 3 + 1] = g * k; col[v * 3 + 2] = bl * k;
      rock[v] = inLake ? 0 : rockM[m];
    }
    // skirts: every edge vertex again, lowered (hides the cracks next to larger nodes)
    const edges = [];
    for (let a = 0; a <= n; a++) edges.push(a);                       // north
    for (let a = 0; a <= n; a++) edges.push(n * (n + 1) + a);         // south
    for (let b = 0; b <= n; b++) edges.push(b * (n + 1));             // west
    for (let b = 0; b <= n; b++) edges.push(b * (n + 1) + n);         // east
    const drop = 8 + span * 2;
    edges.forEach((src, e) => {
      const v = V + e;
      pos[v * 3] = pos[src * 3]; pos[v * 3 + 1] = pos[src * 3 + 1] - drop; pos[v * 3 + 2] = pos[src * 3 + 2];
      for (let q = 0; q < 3; q++) { nor[v * 3 + q] = nor[src * 3 + q]; col[v * 3 + q] = col[src * 3 + q]; }
      rock[v] = rock[src];
    });
    return { pos, nor, col, rock };
}

/** The triangle indices of a node (the same for every node). */
export function nodeIndex() {
  const n = QUADS, V = (n + 1) * (n + 1);
  const edges = [];
  for (let a = 0; a <= n; a++) edges.push(a);
  for (let a = 0; a <= n; a++) edges.push(n * (n + 1) + a);
  for (let b = 0; b <= n; b++) edges.push(b * (n + 1));
  for (let b = 0; b <= n; b++) edges.push(b * (n + 1) + n);
  const idx = [];
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const v00 = b * (n + 1) + a, v10 = v00 + 1, v01 = v00 + n + 1, v11 = v01 + 1;
    idx.push(v00, v01, v10, v10, v01, v11);
  }
  for (let s = 0; s < 4; s++) for (let a = 0; a < n; a++) {
    const e0 = s * (n + 1) + a, top0 = edges[e0], top1 = edges[e0 + 1], bot0 = V + e0, bot1 = V + e0 + 1;
    idx.push(top0, bot0, top1, top1, bot0, bot1);
  }
  return new Uint16Array(idx);
}
