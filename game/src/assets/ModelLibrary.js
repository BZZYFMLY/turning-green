// @ts-check
// Loads every GLB once and prepares it for the world, the build cards and the wiki.
// Static models are merged per material class into a few geometries with the colour baked into
// vertex colours, so a building costs a handful of draw calls and can be instanced.
// Smoke outlets are read from the model (Smoke_* empties with userData.emitter === 'smoke'), never from code.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { DEF } from '../config/buildings.js';
import { CELL } from '../world/grid.js';
import { addSnow } from '../world/snow.js';

const urls = import.meta.glob('../../../assets/models/*/*.glb', { query: '?url', import: 'default', eager: true });
/** slug -> URL of its GLB, picked up automatically from assets/models/<slug>/<slug>.glb @type {Record<string, string>} */
export const MODEL_URLS = Object.fromEntries(
  Object.entries(urls)
    .map(([path, url]) => /** @type {[string[], string]} */ ([path.split('/').slice(-2), url]))
    .filter(([[folder, file]]) => file === `${folder}.glb`)
    .map(([[folder], url]) => [folder, url]),
);

/**
 * @typedef {object} EmitterDef
 * @property {string} name
 * @property {THREE.Vector3} local   position relative to the footprint centre (static models)
 * @property {{rate:number,radius:number,speed:number,life:number,grow:number,color:THREE.Color}} params
 *
 * @typedef {object} Prototype
 * @property {string} slug
 * @property {THREE.Object3D} scene         original scene, centred on the footprint (clone before use)
 * @property {THREE.AnimationClip[]} clips
 * @property {{geometry: THREE.BufferGeometry, material: THREE.Material}[]} groups  merged static parts
 * @property {EmitterDef[]} emitters
 * @property {THREE.Box3} box
 */

/** Shared default values for missing extras (spec/environment.md: the all-assets values). */
export const SMOKE_DEFAULTS = { rate: 6, radius: 0.4, speed: 1.2, life: 6, grow: 3, color: '#555555' };

export function readEmitterParams(u) {
  return {
    rate: u.rate ?? SMOKE_DEFAULTS.rate,
    radius: u.radius ?? SMOKE_DEFAULTS.radius,
    speed: u.speed ?? SMOKE_DEFAULTS.speed,
    life: u.life ?? SMOKE_DEFAULTS.life,
    grow: u.grow ?? SMOKE_DEFAULTS.grow,
    color: new THREE.Color(u.color ?? SMOKE_DEFAULTS.color),
  };
}
export const isSmokeNode = (o) => o.name.startsWith('Smoke_') && o.userData?.emitter === 'smoke';

export class ModelLibrary {
  constructor() {
    /** @type {Map<string, Prototype>} */
    this.protos = new Map();
  }

  /** @param {(done: number, total: number, slug: string) => void} onProgress */
  async loadAll(onProgress = () => {}) {
    // The production build compresses the GLBs with meshopt (scripts/compressGlb.js); the dev server serves the originals.
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const slugs = Object.keys(MODEL_URLS).filter((s) => DEF[s]);
    let done = 0;
    await Promise.all(slugs.map(async (slug) => {
      const gltf = await loader.loadAsync(MODEL_URLS[slug]);
      this.protos.set(slug, this.prepare(slug, gltf));
      onProgress(++done, slugs.length, slug);
    }));
    const missing = Object.keys(DEF).filter((s) => !this.protos.has(s));
    if (missing.length) console.warn('models missing:', missing.join(', '));
  }

  get(slug) { return this.protos.get(slug); }

  prepare(slug, gltf) {
    const def = DEF[slug];
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    // Centre the model on its footprint: bounding-box centre in x/z, ground at y = 0.
    const box = new THREE.Box3().setFromObject(root);
    const c = box.getCenter(new THREE.Vector3());
    const wrap = new THREE.Group();
    wrap.name = `${slug}-root`;
    root.position.x -= c.x;
    root.position.z -= c.z;
    root.position.y -= Math.max(box.min.y, 0);
    wrap.add(root);
    wrap.updateMatrixWorld(true);
    wrap.traverse((o) => { if (/** @type {any} */ (o).isSkinnedMesh) o.frustumCulled = false; });

    const emitters = [];
    wrap.traverse((o) => {
      if (!isSmokeNode(o)) return;
      emitters.push({ name: o.name, local: o.getWorldPosition(new THREE.Vector3()), params: readEmitterParams(o.userData) });
    });

    return {
      slug,
      scene: wrap,
      clips: gltf.animations ?? [],
      groups: mergeByMaterial(wrap),
      emitters,
      box: new THREE.Box3().setFromObject(wrap),
      footprint: { w: def.w * CELL, d: def.d * CELL },
    };
  }

  /**
   * A full, independent copy (skeletons included) for animated instances, cards and the wiki.
   * SkeletonUtils gives every skinned mesh its own skeleton; meshes that share one in the model share one in the copy
   * too, so the copy uploads one bone texture per skeleton (a wind turbine: 1 instead of 9). The owner disposes the
   * copy's skeletons when it drops it (o.skeleton?.dispose(), safe to call twice).
   */
  cloneScene(slug) {
    const src = this.get(slug).scene;
    const copy = SkeletonUtils.clone(src);
    /** @type {any[]} */ const from = [], to = [];
    src.traverse((o) => { if (/** @type {any} */ (o).isSkinnedMesh) from.push(o); });
    copy.traverse((o) => { if (/** @type {any} */ (o).isSkinnedMesh) to.push(o); });
    const shared = new Map();
    from.forEach((s, k) => {
      const mesh = to[k], first = shared.get(s.skeleton);
      if (!first) { shared.set(s.skeleton, mesh.skeleton); return; }
      mesh.skeleton.dispose();
      mesh.bind(first, mesh.bindMatrix);
    });
    return copy;
  }
}

/** Material class key: colour goes to vertex colours, everything else must match (roughness/metalness kept apart for clarity). */
function materialKey(m) {
  const e = m.emissive ? m.emissive.getHex() : 0;
  return [m.transparent ? Math.round((m.opacity ?? 1) * 20) : 20, e, Math.round((m.roughness ?? 1) * 4), Math.round((m.metalness ?? 0) * 2), m.side].join('|');
}

/** Bakes all meshes (bind pose for skinned ones) into one geometry per material class. */
function mergeByMaterial(root) {
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const mats = [].concat(o.material);
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    toFloatAttributes(g);   // quantized (compressed) attributes cannot be transformed or merged as they are
    if (!g.attributes.normal) g.computeVertexNormals();
    // Skinned meshes: bake the pose through their bones. The compressed build keeps the dequantization scale in the
    // inverse bind matrices, so the node transform alone would leave the model in its tiny quantized space.
    if (o.isSkinnedMesh) bakeSkin(o, g, o.geometry.index ? o.geometry.toNonIndexed() : o.geometry);
    g.applyMatrix4(o.matrixWorld);
    const parts = Array.isArray(o.material) && o.geometry.groups.length
      ? o.geometry.groups.map((gr) => ({ start: gr.start, count: gr.count, mat: mats[gr.materialIndex] ?? mats[0] }))
      : [{ start: 0, count: g.attributes.position.count, mat: mats[0] }];
    for (const part of parts) {
      const sub = sliceGeometry(g, part.start, part.count);
      const col = part.mat.color ?? new THREE.Color(1, 1, 1);
      const colors = new Float32Array(sub.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) { colors[i] = col.r; colors[i + 1] = col.g; colors[i + 2] = col.b; }
      sub.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const key = materialKey(part.mat);
      if (!buckets.has(key)) buckets.set(key, { mat: part.mat, geos: [] });
      buckets.get(key).geos.push(sub);
    }
  });
  return [...buckets.values()].map(({ mat, geos }) => {
    const geometry = mergeGeometries(geos, false);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    // Lambert instead of PBR: measured on an integrated GPU (Intel UHD) it roughly doubles the frame rate
    // with 50 buildings (spec/tech-stack.md: simpler material if PBR is too slow). Cards keep the originals.
    // Snow cover on every building and decoration drawn from these materials (world/snow.js), patched here once.
    const material = addSnow(new THREE.MeshLambertMaterial({
      vertexColors: true,
      emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0),
      emissiveIntensity: mat.emissiveIntensity ?? 1,
      transparent: !!mat.transparent,
      opacity: mat.opacity ?? 1,
      side: mat.side ?? THREE.FrontSide,
      depthWrite: mat.transparent ? false : true,
    }));
    return { geometry, material };
  });
}

const _m = new THREE.Matrix4(), _skin = new THREE.Matrix4(), _n = new THREE.Matrix3(), _v = new THREE.Vector3();
/**
 * Applies the skinning of a SkinnedMesh (its bones as they stand now, the rest pose after loading) to g's positions
 * and normals, in the mesh's local space. src has the skin attributes, in the same (non-indexed) vertex order as g.
 */
function bakeSkin(mesh, g, src) {
  const sk = mesh.skeleton, idx = src.attributes.skinIndex, wgt = src.attributes.skinWeight;
  if (!sk || !idx || !wgt) return;
  sk.bones.forEach((b) => b.updateMatrixWorld(true));
  const pos = g.attributes.position, nor = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    _skin.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = wgt.getComponent(i, k);
      if (!w) continue;
      const j = idx.getComponent(i, k);
      _m.multiplyMatrices(sk.bones[j].matrixWorld, sk.boneInverses[j]);
      for (let e = 0; e < 16; e++) _skin.elements[e] += _m.elements[e] * w;
    }
    _m.multiplyMatrices(mesh.bindMatrixInverse, _skin).multiply(mesh.bindMatrix);
    _v.fromBufferAttribute(pos, i).applyMatrix4(_m);
    pos.setXYZ(i, _v.x, _v.y, _v.z);
    if (nor) {
      _v.fromBufferAttribute(nor, i).applyMatrix3(_n.getNormalMatrix(_m)).normalize();
      nor.setXYZ(i, _v.x, _v.y, _v.z);
    }
  }
}

/** Replaces quantized or interleaved attributes (meshopt build) with plain Float32 ones, values denormalised. */
function toFloatAttributes(g) {
  for (const [k, a] of Object.entries(g.attributes)) {
    if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && !a.normalized) continue;
    const out = new Float32Array(a.count * a.itemSize);
    const get = [a.getX, a.getY, a.getZ, a.getW];
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = get[c].call(a, i);
    g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize));
  }
}

function sliceGeometry(g, start, count) {
  if (start === 0 && count >= g.attributes.position.count) return g.clone();
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) {
    out.setAttribute(k, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize));
  }
  return out;
}
