// Vegetation in the 3D view (plans/map-generation-plan.md 4.4): the single elements of src/gen/vegetation.js, scattered
// per chunk and drawn with one InstancedMesh per variant and LOD step (the veg-* GLBs from assets/models/, 6.4):
//   near    0–near m:        LOD0, with ground cover and small stones
//   middle  near–far m:      LOD1, only the trees, the bushes (to bushFar) and the big rocks
//   far     far–canopy m:    per 640 m tile one merged, low "canopy" mesh over the wooded cells
// The steps change over by dithering (a screen-door pattern; the two steps of a band use complementary pixels), so
// nothing pops. The distances and the density come from the quality level (Settings: low for a Chromebook). In winter
// the broadleaf trees are leafless and the ground cover is gone. The chunks are generated a few per frame, nearest
// first, and their instance matrices are kept, so moving the camera only copies arrays.
// Presentation only (three.js): what grows where is decided in src/gen/vegetation.js, from the seed.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CELL } from './gen/terrain.js';
import { createVegetation, VEG_VARIANTS, CHUNK } from './gen/vegetation.js';

const URLS = import.meta.glob('../../../assets/models/veg-*/*.glb', { query: '?url', import: 'default', eager: true });
const urlOf = (slug) => Object.entries(URLS).find(([p]) => p.endsWith(`/${slug}/${slug}.glb`))?.[1];

/** the quality levels: distances in metres, keep: the share of the elements drawn */
export const VEG_QUALITY = {
  low: { near: 150, far: 700, bushFar: 350, canopy: 2500, keep: 0.45 },
  medium: { near: 220, far: 950, bushFar: 450, canopy: 3200, keep: 0.7 },
  high: { near: 300, far: 1200, bushFar: 600, canopy: 4000, keep: 1 },
};
const BAND = 30;          // metres: the LOD0 / LOD1 change-over
const FADE = 120;         // metres: the LOD1 / canopy change-over
const CHUNK_M = CHUNK * CELL;
const TILE = 128;         // cells: a canopy tile (640 m)
const BLOCK = 8;          // cells: a canopy block (40 m)
const BUDGET_MS = 6;      // generation per frame

// ---- dithered fading: a material whose pixels are dropped by distance (fade in over uIn, out over uOut) ----
const DITHER_VERT_HEAD = 'varying float vVegD;\n';
const DITHER_VERT = `
#ifdef USE_INSTANCING
  vVegD = distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, cameraPosition);
#else
  vVegD = distance((modelMatrix * vec4(transformed, 1.0)).xyz, cameraPosition);
#endif
`;
const DITHER_FRAG_HEAD = `varying float vVegD;
uniform vec2 uIn;
uniform vec2 uOut;
float vegBayer(vec2 p) {
  ivec2 q = ivec2(mod(p, 4.0));
  int i = q.x + q.y * 4;
  float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
  return (m[i] + 0.5) / 16.0;
}
`;
// fading in keeps the pixels with 1 - thr below the ramp, fading out the ones with thr below it: in a band the
// outgoing and the incoming step use exactly the complementary pixels
const DITHER_FRAG = `
  float vegThr = vegBayer(gl_FragCoord.xy);
  float vegIn = clamp((vVegD - uIn.x) / uIn.y, 0.0, 1.0);
  float vegOut = 1.0 - clamp((vVegD - uOut.x) / uOut.y, 0.0, 1.0);
  if (1.0 - vegThr >= vegIn || vegThr >= vegOut) discard;
`;
/** @param {THREE.Material} m @param {{ uIn: { value: THREE.Vector2 }, uOut: { value: THREE.Vector2 } }} u */
function dithered(m, u) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uIn = u.uIn;
    sh.uniforms.uOut = u.uOut;
    sh.vertexShader = DITHER_VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${DITHER_VERT}`);
    sh.fragmentShader = DITHER_FRAG_HEAD + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${DITHER_FRAG}`);
  };
  m.customProgramCacheKey = () => 'veg-dither';
  return m;
}
const NONE_IN = -1e9, NONE_OUT = 1e9;

export class VegLayer {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.enabled = true;
    this.winter = false;
    // the fading of each step (shared by its materials)
    this.fade = [0, 1, 2].map(() => ({ uIn: { value: new THREE.Vector2(NONE_IN, 1) }, uOut: { value: new THREE.Vector2(NONE_OUT, 1) } }));
    this.canopyMat = dithered(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), this.fade[2]);
    this.setQuality('high');
    /** @type {(THREE.InstancedMesh | null)[][]} [slot][variant]: LOD0, LOD1, leafless LOD0, leafless in the LOD1 band */
    this.meshes = [[], [], [], []];
    this.ready = this.load();
    /** @type {Map<string, { v: Uint8Array, m: Float32Array, keep: Float32Array, n: number, cx: number, cz: number }>} */
    this.chunks = new Map();
    /** @type {Map<string, { mesh: THREE.Mesh | null, tx: number, tz: number }>} */
    this.tiles = new Map();
    this.drawn = 0;
  }

  /** @param {'low' | 'medium' | 'high' | 'off'} q */
  setQuality(q) {
    this.enabled = q !== 'off';
    if (q === 'off') return;
    this.q = VEG_QUALITY[q];
    const { near, far, canopy } = this.q;
    this.fade[0].uIn.value.set(NONE_IN, 1); this.fade[0].uOut.value.set(near - BAND / 2, BAND);
    this.fade[1].uIn.value.set(near - BAND / 2, BAND); this.fade[1].uOut.value.set(far - FADE, FADE);
    this.fade[2].uIn.value.set(far - FADE, FADE); this.fade[2].uOut.value.set(canopy - 400, 400);
    this.lastKey = '';
  }

  /** @param {number} w 0 = summer, 1 = full snow cover (the view's winter slider) */
  setWinter(w) {
    const on = w >= 0.5;
    if (on !== this.winter) { this.winter = on; this.lastKey = ''; }
  }

  async load() {
    const loader = new GLTFLoader();
    const slugs = [...new Set(VEG_VARIANTS.map((v) => v.slug))];
    const scenes = Object.fromEntries(await Promise.all(slugs.map(async (s) => [s, (await loader.loadAsync(urlOf(s))).scene])));
    /** @type {Map<THREE.Material, THREE.Material[]>} one material per family and step */
    const mats = new Map();
    const matOf = (m, lod) => {
      if (!mats.has(m)) mats.set(m, [0, 1].map((k) => dithered(/** @type {THREE.Material} */ (m).clone(), this.fade[k])));
      return mats.get(m)[lod];
    };
    const find = (slug, name) => {
      /** @type {THREE.Mesh | undefined} */
      let src;
      scenes[slug].traverse((o) => { if (o.name === name && /** @type {any} */ (o).isMesh) src = /** @type {THREE.Mesh} */ (o); });
      return src;
    };
    VEG_VARIANTS.forEach((v, k) => {
      for (const slot of [0, 1, 2, 3]) {
        const lod = slot & 1, bare = slot >= 2;
        const name = bare ? `${v.name}_Bare_LOD0` : `${v.name}_LOD${lod}`;
        const src = (lod === 1 && !v.lod1 && !bare) ? undefined : find(v.slug, name);
        if (!src) { this.meshes[slot][k] = null; continue; }
        const im = new THREE.InstancedMesh(src.geometry, matOf(src.material, lod), 256);
        im.count = 0;
        im.frustumCulled = false;   // (the instances spread over kilometres; the bounding sphere is the model's)
        this.meshes[slot][k] = im;
        this.group.add(im);
      }
    });
    this.loaded = true;
  }

  /** @param {import('./gen/world.js').World} world */
  setWorld(world) {
    this.world = world;
    this.veg = createVegetation(world);
    this.chunks.clear();
    for (const t of this.tiles.values()) if (t.mesh) { t.mesh.removeFromParent(); t.mesh.geometry.dispose(); }
    this.tiles.clear();
    this.lastKey = '';
    for (const l of this.meshes) for (const m of l) if (m) m.count = 0;
  }

  /** A road was added in a cell box: its chunks are scattered again (no tree on the road or its banks). */
  invalidate(i0, j0, i1, j1) {
    for (let cx = Math.floor((i0 - 1) / CHUNK); cx <= Math.floor((i1 + 1) / CHUNK); cx++)
      for (let cz = Math.floor((j0 - 1) / CHUNK); cz <= Math.floor((j1 + 1) / CHUNK); cz++)
        if (this.chunks.delete(`${cx},${cz}`)) this.lastKey = '';
  }

  chunk(cx, cz) {
    const s = this.veg.scatter(cx, cz), m = new Float32Array(s.n * 16), keep = new Float32Array(s.n);
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let k = 0; k < s.n; k++) {
      const p = s.p.subarray(k * 5, k * 5 + 5);
      q.setFromAxisAngle(up, p[3]);
      mat.compose(pos.set(p[0], p[1], p[2]), q, sc.set(p[4], p[4], p[4]));
      mat.toArray(m, k * 16);
      keep[k] = ((Math.imul(k + 1, 2654435761) ^ Math.imul(cx, 97) ^ Math.imul(cz, 131)) >>> 0) / 4294967296;
    }
    const c = { v: s.v, m, keep, n: s.n, cx, cz };
    this.chunks.set(`${cx},${cz}`, c);
    return c;
  }

  /** The canopy of a 640 m tile: a low block (a flat-topped mound, 40 m) over every wooded 8 × 8 cells. */
  tile(tx, tz) {
    const w = this.world, veg = this.veg, i0 = tx * TILE, j0 = tz * TILE;
    const pos = [], col = [];
    const c = new THREE.Color();
    const n = TILE / BLOCK;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const bi = i0 + a * BLOCK, bj = j0 + b * BLOCK;
      let wood = 0, dense = 0, conifer = 0;
      for (const [u, v] of [[2, 2], [6, 2], [2, 6], [6, 6]]) {
        const r = veg.classesIn(bi + u, bj + v, 1, 1), k = r.cls[0];
        if (k >= 3) wood++;
        if (k === 4) dense++;
        if (k === 2) wood += 0.4;
        if (r.biome[0] === 5) conifer++;
      }
      if (wood < 2) continue;
      const jit = ((Math.imul(bi, 73856093) ^ Math.imul(bj, 19349663)) >>> 0) / 4294967296;
      const x0 = bi * CELL, z0 = bj * CELL, s = BLOCK * CELL, inset = 5 + 8 * jit;
      const g = [w.heightAt(x0, z0), w.heightAt(x0 + s, z0), w.heightAt(x0, z0 + s), w.heightAt(x0 + s, z0 + s)];
      const top = (g[0] + g[1] + g[2] + g[3]) / 4 + (conifer >= 2 ? 14 : 11) + dense * 0.8 + jit * 5;
      const lo = Math.min(...g) - 3;
      // the colour: the leaves of the models (sRGB), a little varied; the sides darker
      if (conifer >= 2) c.setRGB(0.16, 0.36, 0.2, THREE.SRGBColorSpace); else c.setRGB(0.36, 0.56, 0.2, THREE.SRGBColorSpace);
      c.multiplyScalar(0.85 + 0.25 * jit);
      const T = [[x0 + inset, z0 + inset], [x0 + s - inset, z0 + inset], [x0 + s - inset, z0 + s - inset], [x0 + inset, z0 + s - inset]];
      const Bt = [[x0, z0], [x0 + s, z0], [x0 + s, z0 + s], [x0, z0 + s]];
      const quad = (p, q, r, t, k) => {
        for (const P of [p, q, r, p, r, t]) { pos.push(P[0], P[1], P[2]); col.push(c.r * k, c.g * k, c.b * k); }
      };
      const hi = (P) => [P[0], top, P[1]], dn = (P) => [P[0], lo, P[1]];
      quad(hi(T[0]), hi(T[3]), hi(T[2]), hi(T[1]), 1);
      for (let e = 0; e < 4; e++) {
        const f = (e + 1) % 4;
        quad(dn(Bt[e]), hi(T[e]), hi(T[f]), dn(Bt[f]), 0.72);
      }
    }
    const rec = { mesh: null, tx, tz };
    if (pos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      rec.mesh = new THREE.Mesh(geo, this.canopyMat);
      this.group.add(rec.mesh);
    }
    this.tiles.set(`${tx},${tz}`, rec);
    return rec;
  }

  /** Called every frame with the camera's position (the LOD distances are from the eye, in 3D). */
  update(eye) {
    if (!this.loaded || !this.world) return;
    this.group.visible = this.enabled;
    if (!this.enabled) return;
    const { near, far, bushFar, canopy, keep: keepShare } = this.q;
    const tx = eye.x, ty = eye.y, tz = eye.z, up = Math.max(0, ty - this.world.heightAt(tx, tz));
    const boxDist = (x0, z0, size) => Math.hypot(Math.max(x0 - tx, 0, tx - x0 - size), Math.max(z0 - tz, 0, tz - z0 - size), up);
    // the work wanted: the chunks within far and the canopy tiles from far - FADE to canopy, nearest first
    const jobs = [];
    const R = Math.ceil(far / CHUNK_M) + 1, c0x = Math.floor(tx / CHUNK_M), c0z = Math.floor(tz / CHUNK_M);
    const want = [];
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      const cx = c0x + a, cz = c0z + b, d = boxDist(cx * CHUNK_M, cz * CHUNK_M, CHUNK_M);
      if (d < far) { want.push({ cx, cz, d }); if (!this.chunks.has(`${cx},${cz}`)) jobs.push({ d, k: 0, cx, cz }); }
    }
    const TM = TILE * CELL, RT = Math.ceil(canopy / TM) + 1, t0x = Math.floor(tx / TM), t0z = Math.floor(tz / TM);
    for (let a = -RT; a <= RT; a++) for (let b = -RT; b <= RT; b++) {
      const x = t0x + a, z = t0z + b, d = boxDist(x * TM, z * TM, TM);
      const fd = Math.hypot(Math.max(Math.abs(x * TM - tx), Math.abs((x + 1) * TM - tx)), Math.max(Math.abs(z * TM - tz), Math.abs((z + 1) * TM - tz)), up);
      const show = d < canopy && fd > far - FADE;
      const rec = this.tiles.get(`${x},${z}`);
      if (rec?.mesh) rec.mesh.visible = show;
      if (show && !rec) jobs.push({ d: Math.max(d, far - FADE), k: 1, cx: x, cz: z });
    }
    jobs.sort((p, q) => p.d - q.d);
    const t0 = performance.now();
    let added = false;
    for (const j of jobs) {
      if (performance.now() - t0 > BUDGET_MS) break;
      if (j.k === 0) { this.chunk(j.cx, j.cz); added = true; } else this.tile(j.cx, j.cz);
    }
    // forget far chunks and tiles
    if (this.chunks.size > want.length * 2) {
      for (const [k, c] of this.chunks) if (Math.hypot((c.cx + 0.5) * CHUNK_M - tx, (c.cz + 0.5) * CHUNK_M - tz) > far * 1.6) this.chunks.delete(k);
    }
    if (this.tiles.size > 400) {
      for (const [k, t] of this.tiles) if (Math.hypot((t.tx + 0.5) * TM - tx, (t.tz + 0.5) * TM - tz) > canopy * 1.5) {
        if (t.mesh) { t.mesh.removeFromParent(); t.mesh.geometry.dispose(); }
        this.tiles.delete(k);
      }
    }
    // redraw the instances when chunks arrived or the eye moved 40 m
    const key = `${Math.round(tx / 40)},${Math.round(tz / 40)},${Math.round(ty / 40)}`;
    if (!added && key === this.lastKey) return;
    this.lastKey = key;
    // the steps of every element by its own distance (in a band: both); count, then fill
    const nV = VEG_VARIANTS.length, counts = [0, 1, 2, 3].map(() => new Int32Array(nV));
    const n0 = (near + BAND / 2) ** 2, n1 = (near - BAND / 2) ** 2, f2 = far * far, b2 = bushFar * bushFar;
    const winter = this.winter;
    const chunks = want.map((w) => this.chunks.get(`${w.cx},${w.cz}`)).filter(Boolean);
    const each = (fn) => {
      for (const c of chunks) for (let k = 0; k < c.n; k++) {
        if (c.keep[k] >= keepShare) continue;
        const v = c.v[k], V = VEG_VARIANTS[v];
        if (winter && V.kind === 'ground') continue;
        const dx = c.m[k * 16 + 12] - tx, dy = c.m[k * 16 + 13] - ty, dz = c.m[k * 16 + 14] - tz, d2 = dx * dx + dy * dy + dz * dz;
        const bare = winter && V.slug === 'veg-broadleaf' ? 2 : 0;
        if (d2 < n0) fn(c, k, v, bare);
        if (d2 > n1 && d2 < f2 && V.lod1 && (V.kind !== 'bush' || d2 < b2)) fn(c, k, v, bare + 1);
      }
    };
    each((c, k, v, slot) => { counts[slot][v]++; });
    for (let slot = 0; slot < 4; slot++) for (let v = 0; v < nV; v++) {
      let im = this.meshes[slot][v];
      if (!im) continue;
      if (im.instanceMatrix.count < counts[slot][v]) {
        let cap = im.instanceMatrix.count;
        while (cap < counts[slot][v]) cap *= 2;
        const nm = new THREE.InstancedMesh(im.geometry, im.material, cap);
        nm.frustumCulled = false;
        im.removeFromParent();
        im.dispose();
        this.meshes[slot][v] = im = nm;
        this.group.add(nm);
      }
      im.count = 0;
    }
    let drawn = 0;
    each((c, k, v, slot) => {
      const im = this.meshes[slot][v];
      if (!im) return;
      im.instanceMatrix.array.set(c.m.subarray(k * 16, k * 16 + 16), im.count * 16);
      im.count++;
      drawn++;
    });
    for (const l of this.meshes) for (const m of l) if (m) m.instanceMatrix.needsUpdate = true;
    this.drawn = drawn;
  }
}
