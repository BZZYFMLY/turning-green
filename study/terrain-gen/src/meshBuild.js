// The arrays of one terrain node of the 3D view (view3d.js): (QUADS + 1)² corner vertices plus the skirts, their
// normals and colours. Pure (no three.js), so the mesh workers (meshWorker.js) build them off the main thread; the
// page only turns them into geometry. Presentation only: it reads src/gen/.
import { CELL } from './gen/terrain.js';
import { biomeOf } from './gen/biome.js';
import { forestClass, FLOOR_TINT, FLOOR_COLOR } from './gen/vegetation.js';
import { hash3, unit } from './gen/noise.js';
import { BIOME_COLOR } from './colors.js';
import { wasmNodeArrays } from './gen/wasm.js';

export const QUADS = 32;   // quads per node side

const GRADE_SLOPE = 1;   // the cut and embankment slopes: one metre up or down per metre away from the road (45°)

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
 * @param {import('./gen/world.js').World} t
 * @returns {{ pos: Float32Array, nor: Float32Array, col: Float32Array }}
 */
export function buildNodeArrays(t, i0, j0, cells) {
  // the Rust engine builds the same arrays (terrain-wasm/src/mesh.rs), with its own settlements' pads near the node
  if (t.engine === 'wasm') return wasmNodeArrays(t.wasmHandle, i0, j0, cells);
    const step = cells / QUADS, n = QUADS, N = n + 3, span = step * CELL;
    const raw = new Float32Array(N * N);
    // near nodes: the exact heights (the levels of the simulation); far, coarse ones: the fast approximation
    const sample = step <= 4 ? t.rawAt : t.rawApprox;
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) raw[b * N + a] = sample((i0 + (a - 1) * step) * CELL, (j0 + (b - 1) * step) * CELL);
    const lv = (idx) => Math.floor(raw[idx] + 0.5);
    const V = (n + 1) * (n + 1), S = 4 * (n + 1);
    const pos = new Float32Array((V + S) * 3), nor = new Float32Array((V + S) * 3), col = new Float32Array((V + S) * 3);
    const seed = t.seed;
    const lakesHere = t.lakesIn(i0 * CELL, j0 * CELL, (i0 + cells) * CELL, (j0 + cells) * CELL);
    const riversHere = t.riversIn ? t.riversIn(i0 * CELL, j0 * CELL, (i0 + cells) * CELL, (j0 + cells) * CELL).length > 0 : false;
    // next to the roads the terrain is graded to them (only on the near, fine nodes: farther the roads are not drawn)
    const graded = step <= 2 && t.settlements && t.settlements.roads.size > 0;
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) {
      const idx = (b + 1) * N + (a + 1), v = b * (n + 1) + a, level = lv(idx);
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
      const steep = Math.max(Math.abs(lv(idx + 1) - level), Math.abs(lv(idx - 1) - level), Math.abs(lv(idx + N) - level), Math.abs(lv(idx - N) - level)) / step;
      const gi = i0 + a * step, gj = j0 + b * step;
      const moist = t.moistureAt(gi * CELL, gj * CELL);
      const biome = biomeOf(inLake ? 0 : level, steep, moist, Infinity);
      const c = BIOME_COLOR[biome], k = (0.93 + 0.12 * unit(hash3(seed, gi, gj))) / 255;
      // the forest floor under the vegetation (vegetation.js): darker green the denser the wood
      const ft = FLOOR_TINT[forestClass(seed, gi * CELL, gj * CELL, biome, moist)], fc = biome === 'conifer' ? FLOOR_COLOR.conifer : FLOOR_COLOR.other;
      col[v * 3] = (c[0] + (fc[0] - c[0]) * ft) * k; col[v * 3 + 1] = (c[1] + (fc[1] - c[1]) * ft) * k; col[v * 3 + 2] = (c[2] + (fc[2] - c[2]) * ft) * k;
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
    });
    return { pos, nor, col };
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
