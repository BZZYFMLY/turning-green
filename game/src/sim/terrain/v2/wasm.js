// @ts-check
// The Rust / WebAssembly engine (study/terrain-wasm): the same terrain generator and road A* as the JavaScript here,
// compiled from Rust, giving the same bits (npm run check compares them). The JavaScript stays the reference and the
// default; createTerrain(..., 'wasm') / createWorld(..., 'wasm') use this module for the heights and the roads.
// Load it once before (initWasm in the browser, initWasmSync in Node); the module itself is src/wasm/terrain.wasm,
// built by `npm run build:wasm` (needs Rust with the wasm32-unknown-unknown target).

/** The cell size in metres (terrain.js CELL; not imported, terrain.js imports this module). */
const CELL_M = 5;

/** The tuning keys in the order the Rust side reads them (terrain-wasm/src/terrain.rs Cfg::from_slice). */
export const CFG_KEYS = ['seaThreshold', 'contScale', 'landBias', 'landBiasRadius', 'coastHeight', 'seaDepth', 'hillScale',
  'hillStart', 'hillAmount', 'mountStart', 'groupHeight', 'chainRegion', 'chainChance', 'chainMinLen', 'chainMaxLen',
  'chainHalfWidth', 'chainPeakMin', 'chainPeakMax', 'passDrop', 'maxPeak', 'terraceStart', 'terraceStep', 'homeZone',
  'homeBand', 'mountainClear', 'mountainNear', 'lakeChance', 'lakeMinSize', 'lakeMaxSize', 'canyonDepth',
  'cameraRange', 'riverChance', 'riverSourceMin', 'tunnels', 'roadMaxGrade'];

/** @type {any} */
let ex = null;

/** the shared level blocks of each terrain handle (sharedLevels.js), read and written by the module through imports */
/** @type {Map<number, import('./sharedLevels.js').SharedLevels>} */
const sharedBlocks = new Map();
/** Shares a terrain's level blocks with the other threads (null: no longer). */
export function wasmShareBlocks(handle, store) { if (store) sharedBlocks.set(handle, store); else sharedBlocks.delete(handle); }

/** the route workers' shared queues of regions (settlements.js ensureArea), per terrain handle */
/** @type {Map<number, Int32Array>} */
const queues = new Map();

/** What the module imports: the clock (the routing budget), the shared queue of regions and the shared level blocks. */
const imports = {
  env: {
    now: () => performance.now(),   // det-ok: the routing budget only
    queue_next: (h, phase) => Atomics.add(/** @type {Int32Array} */ (queues.get(h)), phase, 1),
    queue_load: (h, k) => Atomics.load(/** @type {Int32Array} */ (queues.get(h)), k),
    block_get: (h, bi, bj, ptr) => {
      const b = sharedBlocks.get(h)?.get(bi, bj);
      if (!b) return 0;
      new Int16Array(ex.memory.buffer, ptr, 4096).set(b);
      return 1;
    },
    block_put: (h, bi, bj, ptr) => { sharedBlocks.get(h)?.put(bi, bj, new Int16Array(ex.memory.buffer, ptr, 4096)); },
  },
};

/** @type {Promise<void> | null} */
let loading = null;
/** Loads the module once (later calls wait for the same load). @param {() => BufferSource | Response | Promise<Response>} source */
export function initWasm(source) {
  loading ??= (async () => {
    const src = await source();
    const instance = typeof Response !== 'undefined' && src instanceof Response
      ? (await WebAssembly.instantiateStreaming(src, imports)).instance
      : (await WebAssembly.instantiate(/** @type {BufferSource} */ (src), imports)).instance;
    ex ??= instance.exports;
  })();
  return loading;
}

/** @param {BufferSource} bytes */
export function initWasmSync(bytes) {
  if (!ex) ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), imports).exports;
}

export const wasmReady = () => !!ex;

// a terrain slot is freed when its JavaScript object is collected; the slot number is then reused by the next terrain,
// so everything kept per handle goes with it (else a new seed got the old seed's rivers and lakes)
const slots = typeof FinalizationRegistry !== 'undefined' ? new FinalizationRegistry((h) => {
  sharedBlocks.delete(h); queues.delete(h); riverCache.delete(h); lakeObjects.delete(h); ex.terrain_free(h);
}) : null;

/**
 * The heights of a terrain from the Rust engine.
 * @param {number} seed @param {Record<string, number>} cfg @param {number} spacing @param {number} jitter
 * @param {number} players
 */
export function wasmTerrain(seed, cfg, spacing, jitter, players) {
  if (!ex) throw new Error('the WebAssembly engine is not loaded (initWasm / initWasmSync)');
  const p = ex.scratch(CFG_KEYS.length * 8);
  new Float64Array(ex.memory.buffer, p, CFG_KEYS.length).set(CFG_KEYS.map((k) => cfg[k]));
  const h = ex.terrain_new(seed | 0, spacing, jitter, players);
  riverCache.delete(h); lakeObjects.delete(h);   // a reused slot: nothing of the terrain that had it before
  const owner = {
    handle: h,
    rawAt: (x, z) => ex.raw_at(h, x, z),
    rawApprox: (x, z) => ex.raw_approx(h, x, z),
    /** @param {number} i0 @param {number} j0 @param {number} w @param {number} d */
    rawGrid(i0, j0, w, d) {
      const ptr = ex.raw_grid(h, i0, j0, w, d);
      return new Float64Array(ex.memory.buffer, ptr, (w + 1) * (d + 1)).slice();
    },
    /** The homes as Rust placed them (homes.js homesFor): cells and metres. */
    homes() {
      const out = [];
      for (let k = 0; k < ex.home_count(h); k++) {
        const ptr = ex.home(h, k), p = new Float64Array(ex.memory.buffer, ptr, 2);
        out.push({ i: Math.round(p[0] / CELL_M), j: Math.round(p[1] / CELL_M), x: p[0], z: p[1] });
      }
      return out;
    },
    bumps() {
      const out = [];
      for (let k = 0; k < ex.bump_count(h); k++) {
        const ptr = ex.bump(h, k), b = new Float64Array(ex.memory.buffer, ptr, 4);
        out.push({ x: b[0], z: b[1], r: b[2], h: b[3] });
      }
      return out;
    },
  };
  slots?.register(owner, h);
  return owner;
}

/**
 * The road search with its grid built in Rust (the walls: water, cliffs, settlements, lake banks, the playing area,
 * the start areas; settlements.js grid()). Only the levels and the settlements' boxes go across.
 * @param {number} handle the terrain (wasmTerrain().handle)
 * @param {0 | 1} mode 0: the A* (the path or null); 1: whether pb is reachable (true / false)
 * @param {{ i0: number, j0: number, W: number, D: number, L: Int16Array }} box
 * @param {{ i: number, j: number, w: number, d: number }[]} settlements @param {{ i: number, j: number }[]} homes
 * @param {{ i0: number, j0: number, i1: number, j1: number }} area
 * @param {{ i: number, j: number, dir: number }} pa @param {{ i: number, j: number }} pb
 * @param {{ cliffSpan: number, roadClear: number, lakeBank: number, run: number, cut: number, noDir: boolean, maxExpanded: number, near: number, slope: number, turn: number, earth: number, hWeight: number, tunnels?: boolean, grade?: number, bridge: number, tunnel: number, portal: number }} o
 */
export function wasmGridRoute(handle, mode, box, settlements, homes, area, pa, pb, o) {
  const { i0, j0, W, D, L } = box;
  const nl = (W + 1) * (D + 1);
  const sOff = Math.ceil((nl * 2) / 8) * 8, hOff = sOff + settlements.length * 16, specOff = Math.ceil((hOff + homes.length * 8) / 8) * 8;
  const p = ex.scratch(specOff + 88 + 72);
  const buf = ex.memory.buffer;
  new Int16Array(buf, p, nl).set(L);
  const S = new Int32Array(buf, p + sOff, settlements.length * 4);
  settlements.forEach((s, k) => { S[4 * k] = s.i; S[4 * k + 1] = s.j; S[4 * k + 2] = s.w; S[4 * k + 3] = s.d; });
  const H = new Int32Array(buf, p + hOff, homes.length * 2);
  homes.forEach((h, k) => { H[2 * k] = h.i; H[2 * k + 1] = h.j; });
  new Int32Array(buf, p + specOff, 21).set([i0, j0, W, D, o.cliffSpan, o.roadClear, area.i0, area.j0, area.i1, area.j1,
    pa.i, pa.j, pa.dir, pb.i, pb.j, o.run, o.cut, o.noDir ? 1 : 0, o.near, o.tunnels ? 1 : 0, o.grade ?? 20]);
  new Float64Array(buf, p + specOff + 88, 9).set([o.lakeBank, o.maxExpanded, o.slope, o.turn, o.earth, o.hWeight, o.bridge, o.tunnel, o.portal]);
  const n = ex.grid_route(handle, mode, sOff, settlements.length, hOff, homes.length, specOff);
  if (mode === 1) return n === 1;
  if (n < 0) return null;
  const a = new Int32Array(ex.memory.buffer, ex.path_ptr(), n * 3), path = new Array(n);
  for (let k = 0; k < n; k++) { const cell = a[3 * k]; path[k] = { i: Math.floor(cell / D) + i0, j: (cell % D) + j0, level: a[3 * k + 1], kind: a[3 * k + 2] }; }
  return path;
}

/** A road for the view's grading in Rust (settlements.js addRoad). @param {number} handle */
export function wasmRoadAdd(handle, link) {
  const P = link.path, p = ex.scratch(P.length * 16);
  const a = new Int32Array(ex.memory.buffer, p, P.length * 4);
  P.forEach((c, k) => { a[4 * k] = c.i; a[4 * k + 1] = c.j; a[4 * k + 2] = c.level; a[4 * k + 3] = c.kind ?? 0; });
  ex.road_add(handle, P.length, link.pa.dir, link.pb.dir);
}

/** The arrays of a 3D view node in Rust (meshBuild.js buildNodeArrays), with the pads of the Rust world. */
export function wasmNodeArrays(handle, i0, j0, cells) {
  const ptr = ex.node_arrays(handle, i0, j0, cells);
  const n = 1221 * 3;   // (QUADS + 1)² + 4 (QUADS + 1) vertices, 3 floats each
  const all = new Float32Array(ex.memory.buffer, ptr, n * 3 + n / 3);
  return { pos: all.slice(0, n), nor: all.slice(n, 2 * n), col: all.slice(2 * n, 3 * n), rock: all.slice(3 * n) };
}

/** The road cells in Rust: how many, a cell's corners (or null), the cells in a rectangle. */
export const wasmRoadCount = (handle) => ex.road_count(handle);
export function wasmRoadCorners(handle, i, j) {
  if (!ex.road_corners(handle, i, j)) return null;
  const o = new Float64Array(ex.memory.buffer, ex.out_ptr(), 4);
  return /** @type {[number, number, number, number]} */ ([o[0], o[1], o[2], o[3]]);
}
/** all: the cells under the ground (tunnels) too, not only the surface layer (settlements.js roadsIn). */
export function wasmRoadsIn(handle, i, j, w, d, all = false) {
  const n = ex.roads_in(handle, i, j, w, d, all ? 1 : 0), v = new Int32Array(ex.memory.buffer, ex.path_ptr(), n * 5), out = new Array(n);
  for (let k = 0; k < n; k++) out[k] = { i: v[5 * k], j: v[5 * k + 1], mask: v[5 * k + 2], level: v[5 * k + 3], kind: v[5 * k + 4] };
  return out;
}

// ---------- the terrain's lakes, chains and moisture in Rust ----------
/** @type {Map<number, Map<string, any>>} the lake objects of each terrain (the same object for the same lake) */
const lakeObjects = new Map();
function lakesOut(handle, n) {
  let objs = lakeObjects.get(handle);
  if (!objs) lakeObjects.set(handle, objs = new Map());
  const v = new Float64Array(ex.memory.buffer, ex.out_ptr(), n * 8), out = [];
  for (let k = 0; k < n; k++) {
    const id = `l${v[8 * k]},${v[8 * k + 1]}`;
    let l = objs.get(id);
    if (!l) objs.set(id, l = { id, x: v[8 * k + 2], z: v[8 * k + 3], r: v[8 * k + 4], surface: v[8 * k + 5], depth: v[8 * k + 6], scale: v[8 * k + 7] });
    out.push(l);
  }
  return out;
}
export const wasmLakesIn = (handle, x0, z0, x1, z1) => lakesOut(handle, ex.lakes_in(handle, x0, z0, x1, z1));
export const wasmLakeAt = (handle, x, z) => (ex.lake_at(handle, x, z) ? lakesOut(handle, 1)[0] : null);
export const wasmLakeS = (handle, l, x, z) => ex.lake_s(handle, l.x, l.z, l.r, l.scale, x, z);
export const wasmMoistureAt = (handle, x, z) => ex.moisture_at(handle, x, z);

/** The rivers of a terrain (rivers.js River objects, copied once per handle). */
const riverCache = new Map();
export function wasmRivers(handle) {
  let rs = riverCache.get(handle);
  if (rs && rs.ex === ex) return rs.list;
  const n = ex.rivers_all(handle), v = new Float64Array(ex.memory.buffer, ex.out_ptr()), list = [];
  let o = 0;
  for (let k = 0; k < n; k++) {
    const np = v[o];
    list.push({ id: k, x0: v[o + 1], z0: v[o + 2], x1: v[o + 3], z1: v[o + 4], pts: v.slice(o + 5, o + 5 + np * 4) });
    o += 5 + np * 4;
  }
  riverCache.set(handle, { ex, list });
  return list;
}
/** rivers.js surfaceAt from Rust (null: no river water there). */
export const wasmRiverSurface = (handle, x, z) => { const s = ex.river_surface(handle, x, z); return Number.isNaN(s) ? null : s; };
export const wasmRiverSurfaceNear = (handle, x, z, e) => { const s = ex.river_surface_near(handle, x, z, e); return Number.isNaN(s) ? null : s; };
export function wasmSegmentsIn(handle, x0, z0, x1, z1) {
  const n = ex.segments_in(handle, x0, z0, x1, z1), v = new Float64Array(ex.memory.buffer, ex.out_ptr(), n * 5), out = new Array(n);
  for (let k = 0; k < n; k++) out[k] = { ax: v[5 * k], az: v[5 * k + 1], bx: v[5 * k + 2], bz: v[5 * k + 3], w: v[5 * k + 4] };
  return out;
}

/** settlements.js ensureArea in Rust: true when done; the progress. With a queue the regions come from it (queue_next). */
export function wasmEnsure(handle, i, j, w, d, budgetMs, focus, part, parts, queue = null) {
  if (queue) queues.set(handle, queue);
  const done = ex.world_ensure(handle, i, j, w, d, budgetMs, focus ? 1 : 0, focus?.i ?? 0, focus?.j ?? 0, part, parts, queue ? 1 : 0) === 1;
  ex.world_progress(handle);
  const o = new Float64Array(ex.memory.buffer, ex.out_ptr(), 3);
  return { done, progress: { done: o[0], total: o[1] }, waiting: o[2] === 1 };
}

// ---------- the world in Rust (terrain-wasm/src/world.rs): settlements, level blocks, links, map tiles ----------

/**
 * The world of a terrain in Rust: the settlement models (in the spawn weights' order), the homes and the playing area.
 * @param {number} handle @param {{ w: number, d: number, weight: number, ports: { x: number, z: number, dx: number, dz: number }[] }[]} models
 * @param {{ i: number, j: number }[]} homes @param {{ i0: number, j0: number, i1: number, j1: number }} area
 */
export function wasmWorldInit(handle, models, homes, area) {
  const v = [models.length];
  for (const m of models) { v.push(m.w, m.d, m.weight, m.ports.length); for (const p of m.ports) v.push(p.x, p.z, p.dx, p.dz); }
  v.push(homes.length);
  for (const h of homes) v.push(h.i, h.j);
  v.push(area.i0, area.j0, area.i1, area.j1);
  const p = ex.scratch(v.length * 8);
  new Float64Array(ex.memory.buffer, p, v.length).set(v);
  ex.world_init(handle);
}

/** A region's settlement in Rust: null, or its model index, i, j, w, d, turn and pad level. */
export function wasmRegion(handle, rx, rz) {
  const m = ex.world_region(handle, rx, rz);
  if (m < 0) return null;
  const o = new Float64Array(ex.memory.buffer, ex.out_ptr(), 6);
  return { m, i: o[0], j: o[1], w: o[2], d: o[3], r: o[4], pad: o[5] };
}

/** The levels of a 64 × 64 block with the pads (a copy). */
export function wasmBlock(handle, bi, bj) {
  const ptr = ex.world_block(handle, bi, bj);   // (first: the call may grow the memory, detaching its buffer)
  return new Int16Array(ex.memory.buffer, ptr, 4096).slice();
}

/** The height with the pads (approx: the fast approximation). */
export const wasmWorldRaw = (handle, x, z, approx) => ex.world_raw(handle, x, z, approx ? 1 : 0);

export const wasmLink = (handle, rx, rz, axis) => ex.world_link(handle, rx, rz, axis);
export const wasmRescue = (handle, rx, rz) => ex.world_rescue(handle, rx, rz);

/** A link decided elsewhere: null, or its ports' indices and its path. */
export function wasmAccept(handle, rx, rz, axis, data) {
  if (!data) { ex.world_accept(handle, rx, rz, axis, 0, 0, 0, 0); return; }
  const P = data.path, p = ex.scratch(Math.max(1, P.length) * 16);
  const a = new Int32Array(ex.memory.buffer, p, P.length * 4);
  P.forEach((c, k) => { a[4 * k] = c.i; a[4 * k + 1] = c.j; a[4 * k + 2] = c.level; a[4 * k + 3] = c.kind ?? 0; });
  ex.world_accept(handle, rx, rz, axis, 1, data.pa, data.pb, P.length);
}

/**
 * The links Rust decided since the last call.
 * @returns {{ rx: number, rz: number, axis: number, flag: boolean, a?: number[], b?: number[], pa?: number, pb?: number,
 *   path?: { i: number, j: number, level: number, kind: number }[] }[]}
 */
export function wasmDrain(handle) {
  const n = ex.world_drain(handle);
  const v = new Int32Array(ex.memory.buffer, ex.path_ptr(), n).slice();
  const out = [];
  for (let k = 0; k < n;) {
    const e = { rx: v[k], rz: v[k + 1], axis: v[k + 2], flag: !!v[k + 3] };
    const has = v[k + 4];
    k += 4;
    if (has) {
      const len = v[k + 7];
      e.a = [v[k + 1], v[k + 2]]; e.b = [v[k + 3], v[k + 4]]; e.pa = v[k + 5]; e.pb = v[k + 6];
      e.path = new Array(len);
      for (let q = 0; q < len; q++) e.path[q] = { i: v[k + 8 + 4 * q], j: v[k + 9 + 4 * q], level: v[k + 10 + 4 * q], kind: v[k + 11 + 4 * q] };
      k += 8 + 4 * len;
    } else k += 8;
    out.push(e);
  }
  return out;
}

/** A 2D map tile in Rust (mapTile.js computeTileArrays). */
export function wasmTile(handle, mpp, tx, tz, area, snowLine) {
  const T = 128, N = T + 2;
  const ptr = ex.world_tile(handle, mpp, tx, tz, area.x0, area.z0, area.x1, area.z1, snowLine);
  // (copies, each with its own buffer: they are transferred to the page one by one)
  const part = (off, n) => new Uint8Array(ex.memory.buffer, ptr + off, n).slice();
  const hb = N * N * 4;
  return {
    heights: new Float32Array(part(0, hb).buffer),
    rgba: new Uint8ClampedArray(part(hb, T * T * 4).buffer),
    kind: part(hb + T * T * 4, T * T),
    biomeIx: part(hb + T * T * 5, T * T),
  };
}

// ---------- the vegetation scatter in Rust (terrain-wasm/src/veg.rs, vegetation.js scatter) ----------
/** How many variants the Rust scatter knows (0 without it). */
export const wasmVegVariants = () => (ex && ex.veg_variant_count ? ex.veg_variant_count() : 0);
/**
 * The scatter of the chunk (ci, cj) in Rust, with the farm fields and the buildings over it (they live here, in
 * JavaScript). The arrays are copies (the module's memory is reused by the next call).
 * @returns {{ v: Uint8Array, p: Float32Array, n: number, cls: Uint8Array, meadow: Uint8Array, lv: Int16Array }}
 */
export function wasmVegScatter(handle, ci, cj, snowLine, blds, chunk) {
  // the chunk's farm fields come from Rust (fields.rs), its buildings from here (buildings.js)
  const nb = blds.length, p0 = ex.scratch((1 + nb * 4) * 8);
  const a = new Float64Array(ex.memory.buffer, p0, 1 + nb * 4);
  a[0] = nb;
  let k = 1;
  for (const b of blds) { a[k++] = b.i; a[k++] = b.j; a[k++] = b.w; a[k++] = b.d; }
  const n = ex.veg_scatter(handle, ci, cj, snowLine), cc = chunk * chunk;
  const v8 = new Uint8Array(ex.memory.buffer, ex.veg_v(), n + 2 * cc);
  return {
    v: v8.slice(0, n), n, cls: v8.slice(n, n + cc), meadow: v8.slice(n + cc, n + 2 * cc),
    p: new Float32Array(ex.memory.buffer, ex.veg_p(), n * 5).slice(),
    lv: new Int16Array(ex.memory.buffer, ex.veg_lv(), (chunk + 1) * (chunk + 1)).slice(),
  };
}

/** The farm fields of a Rust world (fields.rs, the same as fields.js createFields): after the world's init. */
export function wasmFields(handle, chance) {
  ex.fields_init(handle, chance);
  return {
    /** @returns {import('./fields.js').Field[]} */
    fieldsIn(x0, z0, x1, z1) {
      const n = ex.fields_in(handle, x0, z0, x1, z1), a = new Float64Array(ex.memory.buffer, ex.out_ptr(), n * 9), out = [];
      for (let k = 0; k < n; k++) {
        const q = k * 9;
        out.push({ id: `${Math.round(a[q])},${Math.round(a[q + 1])}`, x: a[q], z: a[q + 1], ux: a[q + 2], uz: a[q + 3], len: a[q + 4], wid: a[q + 5], yaw: a[q + 6], crop: a[q + 7], pri: a[q + 8] });
      }
      return out;
    },
    invalidate(i0, j0, i1, j1) { ex.fields_invalidate(handle, i0, j0, i1, j1); },
    TILE: 450,
    rust: true,
  };
}

/** vegetation.js classesIn of a Rust world (veg.rs classes): the classes, the landscape types, the corner levels. */
export function wasmVegClasses(handle, i0, j0, cw, cd, snowLine, blds) {
  const nb = blds.length, a = new Float64Array(ex.memory.buffer, ex.scratch((1 + nb * 4) * 8), 1 + nb * 4);
  a[0] = nb;
  let k = 1;
  for (const b of blds) { a[k++] = b.i; a[k++] = b.j; a[k++] = b.w; a[k++] = b.d; }
  const p = ex.veg_classes(handle, i0, j0, cw, cd, snowLine), n = cw * cd;
  const v8 = new Uint8Array(ex.memory.buffer, p, 2 * n);
  return { cls: v8.slice(0, n), biome: v8.slice(n), lv: new Int16Array(ex.memory.buffer, ex.veg_lv(), (cw + 1) * (cd + 1)).slice() };
}

/** buildProbe.js buildProbe of a Rust world (probe.rs): base, units, low, high, limit and the reason bits. */
export function wasmBuildProbe(handle, i, j, w, d, blds) {
  const nb = blds.length, a = new Float64Array(ex.memory.buffer, ex.scratch((1 + nb * 4) * 8), 1 + nb * 4);
  a[0] = nb;
  let k = 1;
  for (const b of blds) { a[k++] = b.i; a[k++] = b.j; a[k++] = b.w; a[k++] = b.d; }
  const r = new Float64Array(ex.memory.buffer, ex.build_probe(handle, i, j, w, d), 6);
  return { base: r[0], units: r[1], low: r[2], high: r[3], limit: r[4], bits: r[5] };
}

/** The industrial buildings of a Rust world (industry.rs): the start kinds [di, dj, w, d, port x], the industrial
 *  kinds [w, d, port x], the buildings standing; the placed sites (the start buildings first). */
export function wasmIndustryNew(handle, starts, kinds, blds) {
  const vals = [starts.length, ...starts.flat(), kinds.length, ...kinds.flat(), blds.length, ...blds.flatMap((b) => [b.i, b.j, b.w, b.d])];
  new Float64Array(ex.memory.buffer, ex.scratch(vals.length * 8), vals.length).set(vals);
  const n = ex.industry_new(handle), a = new Float64Array(ex.memory.buffer, ex.out_ptr(), n * 8), out = [];
  for (let k = 0; k < n; k++) { const q = k * 8; out.push({ kind: a[q], i: a[q + 1], j: a[q + 2], w: a[q + 3], d: a[q + 4], home: a[q + 5], pi: a[q + 6], pj: a[q + 7] }); }
  return out;
}

/** A road from Rust (industry.rs): its ports and cells. */
function industryLink(n) {
  if (n <= 0) return null;
  const a = new Float64Array(ex.memory.buffer, ex.out_ptr(), 6 + n * 3), path = [];
  for (let k = 0; k < n; k++) path.push({ i: a[6 + 3 * k], j: a[7 + 3 * k], level: a[8 + 3 * k] });
  return { path, pa: { i: a[0], j: a[1], dir: a[2] }, pb: { i: a[3], j: a[4], dir: a[5] } };
}

/** industry.js nextRoad of a Rust world: undefined when done, null for no road. */
export function wasmIndustryNextRoad(handle) {
  const n = ex.industry_next_road(handle);
  return n < 0 ? undefined : industryLink(n);
}

export function wasmIndustryLinkHome(handle, k) { return industryLink(ex.industry_link_home(handle, k)); }
