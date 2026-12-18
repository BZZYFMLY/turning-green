// Vegetation in the 3D view (plans/done/map-generation-plan.md 4.4): the single elements of game/src/sim/terrain/v2/vegetation.js, scattered
// per chunk and drawn with one InstancedMesh per variant and LOD step (the veg-* GLBs from assets/models/, 6.4):
//   near    0–near m:        LOD0, with ground cover and small stones
//   middle  near–far m:      LOD1, only the trees, the bushes (to bushFar) and the big rocks
//   far     far–canopy m:    per 640 m tile one merged "canopy" mesh: low-poly crowns over the wooded cells
// The steps change over by dithering (a screen-door pattern; the two steps of a band use complementary pixels), so
// nothing pops. The distances and the density come from the quality level (Settings: low for a Chromebook). In winter
// the broadleaf trees are leafless and the ground cover is gone. The chunks are generated a few per frame, nearest
// first, and their instance matrices are kept, so moving the camera only copies arrays.
// Presentation only (three.js): what grows where is decided in game/src/sim/terrain/v2/vegetation.js, from the seed.
// (Moved from the study, which imports it from here; plans/done/terrain-integration-plan.md 6.)
import * as THREE from 'three';
import { loadGltf } from './models.js';
import { CELL } from '../../sim/terrain/v2/terrain.js';
import { createVegetation, VEG_VARIANTS, CHUNK, bloomAt, BLOOM } from '../../sim/terrain/v2/vegetation.js';
import { CROPS, inside as inField, local as fieldLocal, bounds as fieldBounds } from '../../sim/terrain/v2/fields.js';


/** the quality levels: distances in metres, keep: the share of the elements drawn */
export const VEG_QUALITY = {
  low: { near: 150, far: 700, bushFar: 350, canopy: 2500, keep: 0.45 },
  medium: { near: 220, far: 950, bushFar: 450, canopy: 3200, keep: 0.7 },
  high: { near: 300, far: 1200, bushFar: 600, canopy: 4000, keep: 1 },
};
const BAND = 30;          // metres: the LOD0 / LOD1 change-over
const FADE = 120;         // metres: the LOD1 / canopy change-over
const CHUNK_M = CHUNK * CELL;
const CARPET_FROM = BLOOM - 0.06;   // the flower carpet thins out from here to the meadow's core (BLOOM + 0.06)
const CARPET_LIFT = 0.12;           // metres above the levels (and pushed forward in depth)

// ---- the farm fields (game/src/sim/terrain/v2/fields.js): a mesh draped over the field's cells, cut to its rectangle in the shader, the
// crop drawn as rows along the road (antialiased: a mean colour where the rows are finer than a pixel), a headland
// around it, a little colour noise; snowed over in winter ----
const FIELD_LIFT = 0.08;
function fieldMaterial() {
  const m = new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const n = CROPS.length;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBase = { value: CROPS.map((c) => new THREE.Vector3(...c.base)) };
    sh.uniforms.uRow = { value: CROPS.map((c) => new THREE.Vector3(...c.row)) };
    sh.uniforms.uSpace = { value: CROPS.map((c) => c.spacing) };
    sh.uniforms.uShare = { value: CROPS.map((c) => c.share) };
    sh.uniforms.uSnow = SNOW;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 fuv;\nvarying vec4 vF;\nvarying vec2 vFW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = fuv;\nvFW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uBase[${n}];
        uniform vec3 uRow[${n}];
        uniform float uSpace[${n}];
        uniform float uShare[${n}];
        uniform float uSnow;
        varying vec4 vF;   // u along the road, v across it (m from the middle), the half length, the crop + 0.5 / its seed
        varying vec2 vFW;
        float fh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        int crop = int(floor(vF.w));
        float halfW = fract(vF.w) * 1000.0;
        vec2 e = vec2(vF.z - abs(vF.x), halfW - abs(vF.y));   // metres inside the edge, along and across
        if (min(e.x, e.y) < 0.0) discard;
        float sp = uSpace[crop], q = vF.y / sp, aa = fwidth(q);
        float row = 1.0 - smoothstep(uShare[crop] - aa, uShare[crop] + aa, abs(fract(q) - 0.5) * 2.0);
        vec3 c = mix(uBase[crop], uRow[crop], mix(row, 1.0 - uShare[crop], smoothstep(0.25, 0.6, aa)));
        c *= 0.88 + 0.24 * fn(vFW / 37.0);
        // the headland: 3 m of bare, trodden ground around the crop
        c = mix(vec3(0.45, 0.37, 0.26), c, smoothstep(2.5, 3.2, min(e.x, e.y)));
        diffuseColor.rgb = mix(c, vec3(0.93, 0.95, 0.98), uSnow * (0.75 + 0.2 * row));`);
  };
  m.customProgramCacheKey = () => 'veg-field';
  return m;
}

// ---- the flower carpet: a mesh draped over a flower meadow, transparent but for its flowers (drawn in the shader:
// round dots on a 0.32 m grid, thinning out to the meadow's edge, a faint wash of their colour from afar) ----
function carpetMaterial(far) {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFar = far;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float dens;\nvarying float vDens;\nvarying vec3 vCW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDens = dens;\nvCW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec2 uFar;
        varying float vDens;
        varying vec3 vCW;
        float ch(vec2 p, float s) { return fract(sin(dot(p, vec2(127.1 + s, 311.7 - s))) * 43758.5453); }
        // one layer of flowers: the alpha of a dot and its colour
        vec4 flowers(vec2 p, float cell, float salt, float dens) {
          vec2 g = p / cell, ci = floor(g), f = fract(g);
          float h = ch(ci, salt), hx = ch(ci, salt + 3.1), hy = ch(ci, salt + 7.7), hc = ch(ci, salt + 11.3);
          float d = length(f - vec2(0.22 + 0.56 * hx, 0.22 + 0.56 * hy));
          float rad = 0.14 + 0.1 * h, aa = fwidth(d);
          float a = (1.0 - smoothstep(rad - aa, rad + aa, d)) * step(h, dens);
          vec3 c = hc < 0.32 ? vec3(0.92, 0.72, 0.08) : hc < 0.6 ? vec3(0.92, 0.92, 0.86) : hc < 0.82 ? vec3(0.52, 0.3, 0.72) : vec3(0.88, 0.42, 0.55);
          return vec4(c, a);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dist = length(vCW - cameraPosition);
        vec4 f1 = flowers(vCW.xz, 0.32, 0.0, vDens * 0.8);
        vec4 f2 = flowers(vCW.xz + 0.11, 0.53, 5.0, vDens * 0.45);
        vec4 fl = f1.a >= f2.a ? f1 : f2;
        // from afar the dots are smaller than a pixel: a wash of their mixed colour instead
        float wash = vDens * 0.16 * smoothstep(40.0, 160.0, dist);
        diffuseColor.rgb = fl.a > wash ? fl.rgb : vec3(0.8, 0.7, 0.45);
        diffuseColor.a = max(fl.a, wash) * (1.0 - smoothstep(uFar.x - 80.0, uFar.x, dist));
        if (diffuseColor.a < 0.02) discard;`);
  };
  m.customProgramCacheKey = () => 'veg-carpet';
  return m;
}

const TILE = 128;         // cells: a canopy tile (640 m)
const BLOCK = 8;          // cells: a canopy block (40 m)
const BUDGET_MS = 6;      // generation per frame (a moving camera stays smooth)
const FILL_MS = 14;       // ... while much is missing near the eye (after a jump or a new world): filled sooner

// ---- dithered fading: a material whose pixels are dropped by distance (fade in over uIn, out over uOut) ----
const DITHER_VERT_HEAD = 'varying float vVegD;\nvarying vec3 vVegN;\nvarying vec3 vVegW;\n';
const DITHER_VERT = `
#ifdef USE_INSTANCING
  vVegW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vVegW = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
#ifdef USE_INSTANCING
  vVegN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
  vVegN = normalize(mat3(modelMatrix) * objectNormal);
#endif
#ifdef USE_INSTANCING
  vVegD = distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, cameraPosition);
#else
  vVegD = distance((modelMatrix * vec4(transformed, 1.0)).xyz, cameraPosition);
#endif
`;
const DITHER_FRAG_HEAD = `varying float vVegD;
varying vec3 vVegN;
varying vec3 vVegW;
uniform float uSnow;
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
    sh.uniforms.uSnow = SNOW;
    sh.vertexShader = DITHER_VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${DITHER_VERT}`);
    sh.fragmentShader = DITHER_FRAG_HEAD + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${DITHER_FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // in clumps (a 0.6 m world grid): thick on some, a dusting on the rest, so the green shows through
        float vegClump = fract(sin(dot(floor(vVegW / 0.6), vec3(12.99, 78.23, 37.71))) * 43758.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98),
          uSnow * smoothstep(0.02, 0.45, normalize(vVegN).y) * (vegClump < 0.55 ? 0.92 : 0.18));`);
  };
  m.customProgramCacheKey = () => 'veg-dither';
  return m;
}
const NONE_IN = -1e9, NONE_OUT = 1e9;
// snow on the vegetation in winter (6.4 V5): on the surfaces facing up, by the view's winter slider
const SNOW = { value: 0 };

export class VegLayer {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'vegetation';
    parent.add(this.group);
    this.disposed = false;
    this.enabled = true;
    this.winter = false;
    // the fading of each step (shared by its materials)
    this.fade = [0, 1, 2].map(() => ({ uIn: { value: new THREE.Vector2(NONE_IN, 1) }, uOut: { value: new THREE.Vector2(NONE_OUT, 1) } }));
    this.canopyMat = dithered(new THREE.MeshLambertMaterial({ vertexColors: true }), this.fade[2]);
    // the canopy's crowns (tile): a unit blob and a unit cone (base at -1, tip at 1), non-indexed, smooth normals
    const tpl = (geo) => {
      const g = geo.index ? geo.toNonIndexed() : geo, P = g.getAttribute('position').array, N = new Float32Array(P.length);
      for (let q = 0; q < P.length; q += 3) { const l = Math.hypot(P[q], P[q + 1], P[q + 2]) || 1; N[q] = P[q] / l; N[q + 1] = P[q + 1] / l; N[q + 2] = P[q + 2] / l; }
      if (geo.type === 'ConeGeometry') for (let q = 0; q < P.length; q += 3) { const l = Math.hypot(P[q], 0.5, P[q + 2]) || 1; N[q] = P[q] / l; N[q + 1] = 0.5 / l; N[q + 2] = P[q + 2] / l; }
      g.dispose();
      return { pos: P, nor: N };
    };
    this.blobTpl = tpl(new THREE.IcosahedronGeometry(1, 0));
    this.coneTpl = tpl(new THREE.ConeGeometry(1, 2, 7, 1, true));
    this.setQuality('high');
    /** @type {(THREE.InstancedMesh | null)[][]} [slot][variant]: LOD0, LOD1, leafless LOD0, leafless in the LOD1 band */
    this.meshes = [[], [], [], []];
    this.ready = this.load();
    /** @type {Map<string, { v: Uint8Array, m: Float32Array, keep: Float32Array, n: number, cx: number, cz: number, carpet: THREE.Mesh | null }>} */
    this.chunks = new Map();
    /** @type {Map<string, { mesh: THREE.Mesh | null, tx: number, tz: number }>} */
    this.tiles = new Map();
    this.drawn = 0;
    this.carpetFar = { value: new THREE.Vector2(400, 0) };
    this.carpetMat = carpetMaterial(this.carpetFar);
    this.fieldMat = fieldMaterial();
  }

  /** The farm fields' part in a chunk: the cells under a field (grown by a cell), or null. */
  fieldMesh(cx, cz, s) {
    const N = CHUNK + 1, i0 = cx * CHUNK, j0 = cz * CHUNK;
    const fs = this.veg.fields.fieldsIn(i0 * CELL, j0 * CELL, (i0 + CHUNK) * CELL, (j0 + CHUNK) * CELL);
    if (!fs.length) return null;
    const pos = [], nor = [], fuv = [];
    for (let a = 0; a < CHUNK; a++) for (let b = 0; b < CHUNK; b++) {
      const x = (i0 + a + 0.5) * CELL, z = (j0 + b + 0.5) * CELL;
      const f = fs.find((g) => inField(g, x, z, CELL));
      if (!f) continue;
      const cs = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]];
      const ys = cs.map(([u, v]) => s.lv[u * N + v] + FIELD_LIFT);
      const nx = -((ys[1] + ys[2]) - (ys[0] + ys[3])) / (2 * CELL), nz = -((ys[2] + ys[3]) - (ys[0] + ys[1])) / (2 * CELL), l = Math.hypot(nx, 1, nz);
      for (const q of [0, 3, 1, 1, 3, 2]) {
        const px = (i0 + cs[q][0]) * CELL, pz = (j0 + cs[q][1]) * CELL, [u, v] = fieldLocal(f, px, pz);
        pos.push(px, ys[q], pz);
        nor.push(nx / l, 1 / l, nz / l);
        fuv.push(u, v, f.len / 2, f.crop + f.wid / 2 / 1000);
      }
    }
    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('fuv', new THREE.Float32BufferAttribute(fuv, 4));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.fieldMat);
    this.group.add(mesh);
    return mesh;
  }

  /** The flower carpet of a chunk (scatter: its meadow cells and corner levels), or null if it has no flower meadow. */
  carpet(cx, cz, s) {
    const N = CHUNK + 1, i0 = cx * CHUNK, j0 = cz * CHUNK, seed = this.world.seed;
    const f = new Float32Array(N * N).fill(NaN);
    const fAt = (a, b) => {
      const q = a * N + b;
      if (Number.isNaN(f[q])) f[q] = bloomAt(seed, (i0 + a) * CELL, (j0 + b) * CELL);
      return f[q];
    };
    // not within 3 cells of a road: there the terrain is graded to it (cuts, embankments), off the levels
    const nearRoad = new Uint8Array(CHUNK * CHUNK);
    for (const r of this.world.settlements.roadsIn(i0 - 3, j0 - 3, CHUNK + 6, CHUNK + 6)) {
      for (let i = Math.max(i0, r.i - 3); i <= Math.min(i0 + CHUNK - 1, r.i + 3); i++)
        for (let j = Math.max(j0, r.j - 3); j <= Math.min(j0 + CHUNK - 1, r.j + 3); j++) nearRoad[(i - i0) * CHUNK + (j - j0)] = 1;
    }
    const pos = [], nor = [], dens = [];
    for (let a = 0; a < CHUNK; a++) for (let b = 0; b < CHUNK; b++) {
      if (!s.meadow[a * CHUNK + b] || nearRoad[a * CHUNK + b]) continue;
      const cs = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]];
      const fs = cs.map(([u, v]) => fAt(u, v));
      if (Math.max(...fs) < CARPET_FROM) continue;
      const ys = cs.map(([u, v]) => s.lv[u * N + v] + CARPET_LIFT);
      // the cell's plane normal (its two diagonals)
      const nx = -((ys[1] + ys[2]) - (ys[0] + ys[3])) / (2 * CELL), nz = -((ys[2] + ys[3]) - (ys[0] + ys[1])) / (2 * CELL), l = Math.hypot(nx, 1, nz);
      for (const q of [0, 3, 1, 1, 3, 2]) {
        pos.push((i0 + cs[q][0]) * CELL, ys[q], (j0 + cs[q][1]) * CELL);
        nor.push(nx / l, 1 / l, nz / l);
        dens.push(Math.min(1, Math.max(0, (fs[q] - CARPET_FROM) / 0.12)));
      }
    }
    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('dens', new THREE.Float32BufferAttribute(dens, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.carpetMat);
    mesh.renderOrder = 1;
    mesh.visible = false;
    this.group.add(mesh);
    return mesh;
  }

  /** Forgets a chunk (and its carpet). */
  drop(key) {
    const c = this.chunks.get(key);
    if (!c) return false;
    if (c.carpet) { c.carpet.removeFromParent(); c.carpet.geometry.dispose(); }
    if (c.field) { c.field.removeFromParent(); c.field.geometry.dispose(); }
    this.chunks.delete(key);
    return true;
  }

  /** A chunk to be scattered again (a road or a field changed): it stays drawn until its new one is made, no flash. */
  stale(key) {
    const c = this.chunks.get(key);
    if (c) c.stale = true;
    return !!c;
  }

  /** @param {'low' | 'medium' | 'high' | 'off'} q */
  setQuality(q) {
    this.enabled = q !== 'off';
    if (q === 'off') return;
    // the canopy tiles are thinned by the level's density: built again
    if (this.tiles && this.q && this.q.keep !== VEG_QUALITY[q].keep) {
      for (const t of this.tiles.values()) if (t.mesh) { t.mesh.removeFromParent(); t.mesh.geometry.dispose(); }
      this.tiles.clear();
    }
    this.level = q;
    this.applyRanges();
  }

  /**
   * The view distance (m, the panel's slider): nothing is scattered or drawn beyond it, where the fog hides everything
   * anyway (at 1.2 km of trees the GPU drew 9.5 M triangles of them, unseen ones too, and the page went to 15 fps).
   */
  setViewDistance(r) {
    this.viewDistance = r;
    if (this.level) this.applyRanges();
  }

  /** The quality level's distances, cut at the view distance. */
  applyRanges() {
    const base = VEG_QUALITY[this.level], R = this.viewDistance ?? Infinity;
    const far = Math.max(FADE + BAND * 2, Math.min(base.far, R));
    this.q = {
      ...base, far,
      near: Math.min(base.near, far * 0.6),
      bushFar: Math.min(base.bushFar, far),
      // the canopy tiles only beyond the trees' step and within the view
      canopy: R > far + FADE ? Math.min(base.canopy, R) : 0,
    };
    const { near, canopy } = this.q;
    this.fade[0].uIn.value.set(NONE_IN, 1); this.fade[0].uOut.value.set(near - BAND / 2, BAND);
    this.fade[1].uIn.value.set(near - BAND / 2, BAND); this.fade[1].uOut.value.set(far - FADE, FADE);
    this.fade[2].uIn.value.set(far - FADE, FADE); this.fade[2].uOut.value.set(Math.max(far, canopy - 400), 400);
    this.lastKey = '';
  }

  /** @param {number} w 0 = summer, 1 = full snow cover (the view's winter slider) */
  setWinter(w) {
    SNOW.value = Math.min(1, Math.max(0, (w - 0.15) / 0.6));
    const on = w >= 0.5;
    if (on !== this.winter) { this.winter = on; this.lastKey = ''; }
  }

  async load() {
    const slugs = [...new Set(VEG_VARIANTS.map((v) => v.slug))];
    const scenes = Object.fromEntries(await Promise.all(slugs.map(async (s) => [s, (await loadGltf(s)).scene])));
    if (this.disposed) return;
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

  /** @param {import('../../sim/terrain/v2/world.js').World} world */
  setWorld(world) {
    this.world = world;
    // a building put up or demolished: its chunks are scattered again (nothing in it; after a demolition the plants
    // come back)
    // (only the chunks: the farm fields come from the roads, not from the buildings)
    world.buildings?.onChange((b) => { if (this.world === world) this.invalidateCells(b.i, b.j, b.i + b.w - 1, b.j + b.d - 1); });
    this.veg = createVegetation(world);
    for (const k of [...this.chunks.keys()]) this.drop(k);
    for (const t of this.tiles.values()) if (t.mesh) { t.mesh.removeFromParent(); t.mesh.geometry.dispose(); }
    this.tiles.clear();
    this.lastKey = '';
    for (const l of this.meshes) for (const m of l) if (m) m.count = 0;
  }

  /** The chunks over a cell box are scattered again (a building put up or demolished: nothing grows in it). */
  invalidateCells(i0, j0, i1, j1) {
    for (let cx = Math.floor((i0 - 1) / CHUNK); cx <= Math.floor((i1 + 1) / CHUNK); cx++)
      for (let cz = Math.floor((j0 - 1) / CHUNK); cz <= Math.floor((j1 + 1) / CHUNK); cz++)
        if (this.stale(`${cx},${cz}`)) this.lastKey = '';
    this.dropTiles(i0, j0, i1, j1);
  }

  /** A road was added in a cell box: its chunks are scattered again (no tree on the road or its banks). */
  invalidate(i0, j0, i1, j1) {
    // a road arrived: the farm fields near it may come, go or move; the chunks under the changed ones are made again
    if (this.veg) {
      const M = 1200, box = [i0 * CELL - M, j0 * CELL - M, (i1 + 1) * CELL + M, (j1 + 1) * CELL + M];
      const before = this.veg.fields.fieldsIn(...box);
      this.veg.fields.invalidate(i0, j0, i1, j1);
      const after = this.veg.fields.fieldsIn(...box), ids = new Set(after.map((f) => f.id)), old = new Set(before.map((f) => f.id));
      for (const f of [...before.filter((g) => !ids.has(g.id)), ...after.filter((g) => !old.has(g.id))]) {
        const [x0, z0, x1, z1] = fieldBounds(f);
        this.dropTiles(Math.floor(x0 / CELL), Math.floor(z0 / CELL), Math.floor(x1 / CELL), Math.floor(z1 / CELL));
        for (let cx = Math.floor(x0 / CELL / CHUNK); cx <= Math.floor(x1 / CELL / CHUNK); cx++)
          for (let cz = Math.floor(z0 / CELL / CHUNK); cz <= Math.floor(z1 / CELL / CHUNK); cz++) if (this.stale(`${cx},${cz}`)) this.lastKey = '';
      }
    }
    for (let cx = Math.floor((i0 - 1) / CHUNK); cx <= Math.floor((i1 + 1) / CHUNK); cx++)
      for (let cz = Math.floor((j0 - 1) / CHUNK); cz <= Math.floor((j1 + 1) / CHUNK); cz++)
        if (this.stale(`${cx},${cz}`)) this.lastKey = '';
    this.dropTiles(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
  }

  /** The far canopy tiles over the cells i0..i1 × j0..j1 are built again (a road, a field or a building changed). */
  dropTiles(i0, j0, i1, j1) {
    for (let tx = Math.floor(i0 / TILE); tx <= Math.floor(i1 / TILE); tx++)
      for (let tz = Math.floor(j0 / TILE); tz <= Math.floor(j1 / TILE); tz++) {
        const rec = this.tiles.get(`${tx},${tz}`);
        if (!rec) continue;
        rec.stale = true;   // (drawn until its new mesh is made)
        this.lastKey = '';
      }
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
    const c = { v: s.v, m, keep, n: s.n, cx, cz, carpet: this.carpet(cx, cz, s), field: this.fieldMesh(cx, cz, s) };
    // a stale chunk made again: the old one goes in the same frame as the new one comes
    const old = this.chunks.get(`${cx},${cz}`);
    if (old) {
      if (old.carpet) { if (c.carpet) c.carpet.visible = old.carpet.visible; old.carpet.removeFromParent(); old.carpet.geometry.dispose(); }
      if (old.field) { old.field.removeFromParent(); old.field.geometry.dispose(); }
    }
    this.chunks.set(`${cx},${cz}`, c);
    return c;
  }

  /**
   * The canopy of a 640 m tile: over every wooded spot (4 per 40 m block) one or two low-poly crowns, merged into one
   * mesh: round, smooth-shaded ones over broadleaf woods, cones over the conifers (from afar they read as a wood's
   * uneven top, not as blocks).
   */
  tile(tx, tz) {
    const w = this.world, veg = this.veg, i0 = tx * TILE, j0 = tz * TILE;
    const pos = [], nor = [], col = [];
    const c = new THREE.Color();
    const n = TILE / BLOCK;
    const crown = (tpl, x, y, z, rx, ry, k) => {
      const P = tpl.pos, N = tpl.nor;
      for (let q = 0; q < P.length; q += 3) {
        pos.push(x + P[q] * rx, y + P[q + 1] * ry, z + P[q + 2] * rx);
        // smooth: the normal of the unit shape (a round crown, not facets), stretched like the shape
        const nx = N[q] / rx, ny = N[q + 1] / ry, nz = N[q + 2] / rx, l = Math.hypot(nx, ny, nz);
        nor.push(nx / l, ny / l, nz / l);
        const sh = 0.8 + 0.25 * (P[q + 1] + 1) / 2;   // darker below
        col.push(c.r * k * sh, c.g * k * sh, c.b * k * sh);
      }
    };
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const bi = i0 + a * BLOCK, bj = j0 + b * BLOCK;
      for (const [u, v] of [[2, 2], [6, 2], [2, 6], [6, 6]]) {
        const r = veg.classesIn(bi + u, bj + v, 1, 1), k = r.cls[0];
        if (k < 2) continue;
        const conifer = r.biome[0] === 5;
        let h = Math.imul(bi + u, 73856093) ^ Math.imul(bj + v, 19349663);
        const rnd = () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) ^ 0x9e3779b9; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
        const count = k === 4 ? 2 : k === 3 ? (rnd() < 0.6 ? 2 : 1) : (rnd() < 0.5 ? 1 : 0);
        for (let e = 0; e < count; e++) {
          if (rnd() > 0.4 + 0.6 * this.q.keep) continue;   // fewer, on the lower quality levels
          const x = (bi + u - 1.5 + 4 * rnd()) * CELL, z = (bj + v - 1.5 + 4 * rnd()) * CELL, g = w.heightAt(x, z), j = rnd();
          // the colour: the leaves of the models (sRGB), a little varied
          if (conifer) c.setRGB(0.16, 0.36, 0.2, THREE.SRGBColorSpace); else c.setRGB(0.36, 0.56, 0.2, THREE.SRGBColorSpace);
          if (conifer) {
            const ht = 15 + 7 * j, rad = 3.6 + 1.6 * rnd();
            crown(this.coneTpl, x, g + 3 + ht / 2, z, rad, ht / 2, 0.85 + 0.25 * j);
          } else {
            const rad = 5.5 + 3 * j, ry = rad * (0.75 + 0.2 * rnd());
            crown(this.blobTpl, x, g + 3 + ry, z, rad, ry, 0.85 + 0.25 * rnd());
          }
        }
      }
    }
    const rec = { mesh: null, tx, tz };
    const old = this.tiles.get(`${tx},${tz}`);
    if (old?.mesh) { old.mesh.removeFromParent(); old.mesh.geometry.dispose(); }
    if (pos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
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
      if (d < far) { want.push({ cx, cz, d }); if (!this.chunks.get(`${cx},${cz}`) || this.chunks.get(`${cx},${cz}`).stale) jobs.push({ d, k: 0, cx, cz }); }
    }
    const TM = TILE * CELL, RT = Math.ceil(canopy / TM) + 1, t0x = Math.floor(tx / TM), t0z = Math.floor(tz / TM);
    for (let a = -RT; a <= RT; a++) for (let b = -RT; b <= RT; b++) {
      const x = t0x + a, z = t0z + b, d = boxDist(x * TM, z * TM, TM);
      const fd = Math.hypot(Math.max(Math.abs(x * TM - tx), Math.abs((x + 1) * TM - tx)), Math.max(Math.abs(z * TM - tz), Math.abs((z + 1) * TM - tz)), up);
      const show = d < canopy && fd > far - FADE;
      const rec = this.tiles.get(`${x},${z}`);
      if (rec?.mesh) rec.mesh.visible = show;
      if (show && (!rec || rec.stale)) jobs.push({ d: Math.max(d, far - FADE), k: 1, cx: x, cz: z });
    }
    jobs.sort((p, q) => p.d - q.d);
    const t0 = performance.now(), budget = jobs.length > 12 ? FILL_MS : BUDGET_MS;
    let added = false;
    for (const j of jobs) {
      if (performance.now() - t0 > budget) break;
      if (j.k === 0) { this.chunk(j.cx, j.cz); added = true; } else this.tile(j.cx, j.cz);
    }
    // forget far chunks and tiles
    if (this.chunks.size > want.length * 2) {
      for (const [k, c] of this.chunks) if (Math.hypot((c.cx + 0.5) * CHUNK_M - tx, (c.cz + 0.5) * CHUNK_M - tz) > far * 1.6) this.drop(k);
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
    const c0 = (near * 0.35) ** 2, cf = (bushFar * 0.6) ** 2;
    const n0 = (near + BAND / 2) ** 2, n1 = (near - BAND / 2) ** 2, f2 = far * far, b2 = bushFar * bushFar;
    const winter = this.winter;
    const chunks = want.map((w) => this.chunks.get(`${w.cx},${w.cz}`)).filter(Boolean);
    // the flower carpets: to a little beyond the near step, in summer
    const carpetFar = near + 150;
    this.carpetFar.value.set(carpetFar, 0);
    for (const c of this.chunks.values()) if (c.carpet) c.carpet.visible = false;
    if (!winter) for (const w of want) if (w.d < carpetFar) { const c = this.chunks.get(`${w.cx},${w.cz}`); if (c?.carpet) c.carpet.visible = true; }
    const each = (fn) => {
      for (const c of chunks) for (let k = 0; k < c.n; k++) {
        const v = c.v[k], V = VEG_VARIANTS[v];
        if (c.keep[k] >= keepShare && V.kind !== 'crop') continue;   // (the crops' rows are never thinned)
        if (winter && (V.kind === 'ground' || V.kind === 'crop')) continue;   // (the fields are harvested)
        const dx = c.m[k * 16 + 12] - tx, dy = c.m[k * 16 + 13] - ty, dz = c.m[k * 16 + 14] - tz, d2 = dx * dx + dy * dy + dz * dz;
        const bare = winter && (V.slug === 'veg-broadleaf' || V.slug === 'veg-solitary') ? 2 : 0;
        if (V.kind === 'crop') {   // the crop patches: detailed near, rows to cropFar, then only the field's ground
          if (d2 < c0) fn(c, k, v, 0);
          else if (d2 < cf) fn(c, k, v, 1);
          continue;
        }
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
    // the lighthouses within the far step, nearest first (their turning light: beaconLayer.js)
    const lh = [];
    for (const c of chunks) for (let k = 0; k < c.n; k++) {
      if (VEG_VARIANTS[c.v[k]].name !== 'Lighthouse') continue;
      const dx = c.m[k * 16 + 12] - tx, dz = c.m[k * 16 + 14] - tz, d2 = dx * dx + dz * dz;
      if (d2 < f2) lh.push({ d2, m: c.m.subarray(k * 16, k * 16 + 16) });
    }
    this.lighthouseList = lh.sort((a, b) => a.d2 - b.d2).map((o) => o.m);
  }

  dispose() {
    this.disposed = true;
    for (const k of [...this.chunks.keys()]) this.drop(k);
    for (const t of this.tiles.values()) if (t.mesh) t.mesh.geometry.dispose();
    this.tiles.clear();
    const mats = new Set([this.canopyMat, this.carpetMat, this.fieldMat]);
    for (const l of this.meshes) for (const m of l) if (m) { mats.add(/** @type {THREE.Material} */ (m.material)); m.dispose(); }
    for (const m of mats) m.dispose();
    this.group.removeFromParent();
  }
}
