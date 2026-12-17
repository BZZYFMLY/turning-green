// @ts-check
// The map's placed models (settlements now; the start and industrial buildings are the game's UnitViews) as the game's
// graphics settings want them (spec/lighting-shadows-particles.md; the study's gfx.js and smoke.js): their Smoke_*
// outlets smoke through the world's SmokeSystem while they are within the view distance; at SHADOWS MEDIUM they cast
// the sun's shadow, at LOW a soft blob lies under every building of a settlement (not one over the whole settlement:
// a dark patch over its streets and fields).
import * as THREE from 'three';
import { isSmokeNode, readEmitterParams } from '../../assets/ModelLibrary.js';

/** a building smaller than this (m², its footprint) gets no blob of its own (a shed, a chimney part) */
const BLOB_MIN_AREA = 6;

/** @type {Map<string, { x0: number, z0: number, x1: number, z1: number, y: number }[]>} geometry uuid -> its islands */
const islandCache = new Map();
/**
 * The separate pieces of a merged mesh (a settlement's _Buildings: every building one piece), each by its box in the
 * geometry's own coordinates (x, z extent, lowest y). The vertices are welded by position (5 cm), as the export splits
 * them at every sharp edge.
 * @param {THREE.BufferGeometry} geo
 */
export function islandsOf(geo) {
  let out = islandCache.get(geo.uuid);
  if (out) return out;
  const pos = geo.attributes.position, n = pos.count, idx = geo.index;
  const parent = new Int32Array(n).map((_, k) => k);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  const weld = new Map();
  for (let v = 0; v < n; v++) {
    const k = `${Math.round(pos.getX(v) * 20)},${Math.round(pos.getY(v) * 20)},${Math.round(pos.getZ(v) * 20)}`;
    const w = weld.get(k);
    if (w === undefined) weld.set(k, v); else join(w, v);
  }
  const tri = idx ? idx.count : n;
  for (let t = 0; t < tri; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    join(a, b); join(a, c);
  }
  const boxes = new Map();
  for (let v = 0; v < n; v++) {
    const r = find(v), x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
    const b = boxes.get(r);
    if (!b) boxes.set(r, { x0: x, z0: z, x1: x, z1: z, y });
    else { b.x0 = Math.min(b.x0, x); b.z0 = Math.min(b.z0, z); b.x1 = Math.max(b.x1, x); b.z1 = Math.max(b.z1, z); b.y = Math.min(b.y, y); }
  }
  out = [...boxes.values()].filter((b) => (b.x1 - b.x0) * (b.z1 - b.z0) >= BLOB_MIN_AREA);
  islandCache.set(geo.uuid, out);
  return out;
}


/** The smoke outlets of a model (its Smoke_* nodes) in the model's space: for instanced copies (the traffic). @param {THREE.Object3D} scene */
export function outletsOf(scene) {
  scene.updateMatrixWorld(true);
  const out = [];
  scene.traverse((o) => { if (isSmokeNode(o)) out.push({ local: new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), params: readEmitterParams(o.userData) }); });
  return out;
}

export class MapModels {
  /**
   * @param {THREE.Object3D} parent where the blobs go
   * @param {import('../../fx/SmokeSystem.js').SmokeSystem} smoke
   * @param {THREE.Texture} blobTexture the soft round shadow (UnitViews' blob)
   */
  constructor(parent, smoke, blobTexture) {
    this.smoke = smoke;
    this.blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.blobMat = new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.blobs = new THREE.Group();
    this.blobs.visible = false;
    parent.add(this.blobs);
    /** @type {Map<THREE.Object3D, { nodes: THREE.Object3D[], ems: any[] | null, blob: THREE.InstancedMesh | null }>} */
    this.objs = new Map();
    this.shadows = 'LOW';
    this.p = new THREE.Vector3();
    this.m = new THREE.Matrix4();
    this.frame = 0;
    /** @type {(() => void) | null} called when a model casting the sun's shadow arrived or went (the map is drawn again) */
    this.onChanged = null;
  }

  /** A placed model: its smoke, its shadow. @param {THREE.Object3D} obj */
  track(obj) {
    const nodes = [];
    obj.traverse((o) => { if (isSmokeNode(o)) nodes.push(o); });
    this.objs.set(obj, { nodes, ems: null, blob: null });
    this.castOn(obj);
    this.onChanged?.();
  }

  /** @param {THREE.Object3D} obj */
  castOn(obj) {
    const on = this.shadows === 'MEDIUM';
    obj.traverse((o) => { if (/** @type {any} */ (o).isMesh) o.castShadow = on; });
  }

  /** @param {'OFF' | 'LOW' | 'MEDIUM'} level */
  setShadows(level) {
    this.shadows = level;
    for (const obj of this.objs.keys()) this.castOn(obj);
    this.blobs.visible = level === 'LOW';
  }

  /** @param {THREE.Vector3} target @param {number} R the view distance */
  update(target, R) {
    this.frame++;
    for (const [obj, r] of this.objs) {
      if (!obj.parent?.parent) {   // taken away (its holder left the layer)
        for (const e of r.ems ?? []) this.smoke.remove(e);
        if (r.blob) { r.blob.removeFromParent(); r.blob.dispose(); }
        obj.traverse((o) => { if (/** @type {any} */ (o).isSkinnedMesh) /** @type {any} */ (o).skeleton.dispose(); });
        this.objs.delete(obj);
        continue;
      }
      const near = obj.getWorldPosition(this.p).distanceTo(target) < R;
      if (near && !r.ems && r.nodes.length) r.ems = r.nodes.map((n) => this.smoke.add({ getPos: (out) => n.getWorldPosition(out), params: readEmitterParams(n.userData) }));
      else if (!near && r.ems) { for (const e of r.ems) this.smoke.remove(e); r.ems = null; }
      if (!r.blob && this.frame % 30 === 0) {
        r.blob = this.buildingBlobs(obj);
        if (r.blob) this.blobs.add(r.blob);
      }
    }
  }

  /** A blob under every building of a settlement (its merged _Buildings mesh), or null. @param {THREE.Object3D} obj */
  buildingBlobs(obj) {
    obj.updateMatrixWorld(true);
    /** @type {{ x0: number, z0: number, x1: number, z1: number, y: number, mesh: THREE.Mesh }[]} */
    const all = [];
    obj.traverse((o) => {
      if (!/** @type {any} */ (o).isMesh || !/_Buildings$/.test(o.name) && !/_Buildings$/.test(o.parent?.name ?? '')) return;
      for (const b of islandsOf(/** @type {THREE.Mesh} */ (o).geometry)) all.push({ ...b, mesh: /** @type {THREE.Mesh} */ (o) });
    });
    if (!all.length) return null;
    const im = new THREE.InstancedMesh(this.blobGeo, this.blobMat, all.length);
    const box = new THREE.Box3(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    all.forEach((b, k) => {
      box.makeEmpty();
      for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]) box.expandByPoint(v.set(x, b.y, z).applyMatrix4(b.mesh.matrixWorld));
      const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
      this.m.compose(this.p.set((box.min.x + box.max.x) / 2, box.min.y + 0.05, (box.min.z + box.max.z) / 2), q, s.set(sx * 1.3 + 1, 1, sz * 1.3 + 1));
      im.setMatrixAt(k, this.m);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    return im;
  }

  dispose() {
    for (const r of this.objs.values()) { for (const e of r.ems ?? []) this.smoke.remove(e); r.blob?.dispose(); }
    this.objs.clear();
    this.blobs.removeFromParent();
    this.blobGeo.dispose();
    this.blobMat.dispose();
  }
}
