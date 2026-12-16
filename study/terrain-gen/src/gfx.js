// The game's graphics settings (spec/pause-menu.md "Beállítások"; game/src/state/settingsStore.js, World.js,
// Atmosphere.js, UnitViews.js) on the study, so the performance can be measured as the game would run:
//   RENDER DISTANCE  NEAR / MEDIUM / FAR = 260 / 420 / 700 m (the study's slider: any value)
//   PARTICLE QUALITY OFF / LOW / MEDIUM / HIGH / ULTRA = at most 0 / 500 / 1500 / 3000 / 4000 particles
//   SHADOWS          OFF / LOW (soft blobs under the buildings and the vehicles) / MEDIUM (a 1024 sun shadow map
//                    around the target; the vehicles beyond it keep their blobs)
//   the game's renderer: pixel ratio 1, no antialiasing (the study's own: the screen's ratio, antialiased)
import * as THREE from 'three';

export const RENDER_METRES = { NEAR: 260, MEDIUM: 420, FAR: 700 };
export const PARTICLE_CAP = { OFF: 0, LOW: 500, MEDIUM: 1500, HIGH: 3000, ULTRA: 4000 };
/** (game/src/fx/WorldEffects.js smokeCap: from HIGH the extras take a share; the study has no extras) */
const SHADOW_SIZE = 110;   // metres around the target (Atmosphere.js)
/** the road vehicles with a blob shadow at most (trafficLayer.js CAR_CAP + MAX_TRUCKS) */
const VEHICLE_BLOBS = 96;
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
function islandsOf(geo) {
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

export class GfxLayer {
  /** @param {import('./view3d.js').View3D} view @param {import('./smoke.js').SmokeLayer} smoke */
  constructor(view, smoke) {
    this.view = view;
    this.smoke = smoke;
    this.shadows = 'LOW';
    const r = view.renderer;
    r.shadowMap.enabled = true;   // (always on, as in the game: only the sun's castShadow is switched, no recompiles)
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    const sun = view.sun;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.6;
    const sc = sun.shadow.camera;
    sc.left = -SHADOW_SIZE; sc.right = SHADOW_SIZE; sc.top = SHADOW_SIZE; sc.bottom = -SHADOW_SIZE; sc.near = 1; sc.far = 900;
    view.scene.add(sun.target);
    this.sunDir = sun.position.clone().normalize();
    // the soft blob under every building (UnitViews.js makeBlobs)
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    this.blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.blobMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.blobs = new THREE.Group();
    view.scene.add(this.blobs);
    // the vehicles' blobs: one instanced mesh, rewritten every frame (at MEDIUM only beyond the sun's shadow map, so
    // the cars and buses far from the target have a shadow too, and the near ones not two)
    this.vehicleBlobs = new THREE.InstancedMesh(this.blobGeo, this.blobMat, VEHICLE_BLOBS);
    this.vehicleBlobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.vehicleBlobs.frustumCulled = false;
    this.vehicleBlobs.count = 0;
    this.vehicleBlobs.renderOrder = 1;
    view.scene.add(this.vehicleBlobs);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0); this.lp = new THREE.Vector3();
    /** @type {Map<THREE.Object3D, THREE.Mesh | THREE.InstancedMesh | null>} the placed models and their blobs */
    this.models = new Map();
    this.frame = 0;
    this.box = new THREE.Box3();
    /** the target where the shadow map was last drawn; far away: redraw on the next update (Atmosphere.js) */
    this.shadowAnchor = new THREE.Vector3(1e9, 0, 0);
  }

  /** A placed model (a settlement, a start or an industrial building): its shadow, by the level. */
  track(obj) {
    this.models.set(obj, null);
    this.castOn(obj);
    this.shadowAnchor.set(1e9, 0, 0);
  }

  castOn(obj) {
    const on = this.shadows === 'MEDIUM';
    obj.traverse((o) => { if (o.isMesh) o.castShadow = on; });
  }

  /** @param {'OFF' | 'LOW' | 'MEDIUM'} level */
  setShadows(level) {
    this.shadows = level;
    this.view.sun.castShadow = level === 'MEDIUM';
    for (const obj of this.models.keys()) this.castOn(obj);
    this.blobs.visible = level === 'LOW';
    this.vehicleBlobs.visible = level !== 'OFF';
    this.shadowAnchor.set(1e9, 0, 0);
  }

  /** @param {keyof PARTICLE_CAP} level */
  setParticles(level) {
    this.smoke.sys.setQuality(level, PARTICLE_CAP[level]);
  }

  /** The game's renderer (pixel ratio 1) or the screen's. */
  setPixelRatio(game) {
    this.view.renderer.setPixelRatio(game ? 1 : Math.min(devicePixelRatio, 2));
    this.view.resize();
  }

  /** The blobs under the road vehicles: all of them at LOW, at MEDIUM those outside the sun's shadow box (tested in
   *  the light's own space, where the box is square: on the ground it is skewed by the sun's direction). */
  drawVehicleBlobs(traffic) {
    const mesh = this.vehicleBlobs;
    if (!mesh.visible) return;
    const sp = traffic.spots, inner = SHADOW_SIZE * 0.92;
    const cam = this.view.sun.shadow.camera, mapped = this.view.sun.castShadow;
    let n = 0;
    for (let k = 0; k + 6 < sp.length && n < VEHICLE_BLOBS; k += 7) {
      const [x, y, z, yaw, len, w, fade] = sp.slice(k, k + 7);
      if (mapped) {
        this.lp.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
        if (Math.abs(this.lp.x) < inner && Math.abs(this.lp.y) < inner) continue;   // the shadow map has it
      }
      // (fading in or out: the blob shrinks with the vehicle's fade, as the material has no per-instance opacity)
      this.m.compose(this.p.set(x, y + 0.08, z), this.q.setFromAxisAngle(this.up, yaw), this.s.set(w * 1.25 * fade, 1, len * 1.15 * fade));
      mesh.setMatrixAt(n++, this.m);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** Every frame: the sun's shadow around the target, the blobs of the models placed or taken away. */
  update(target, traffic) {
    this.frame++;
    const sun = this.view.sun;
    if (sun.castShadow) {
      if (this.frame % 60 === 0) traffic.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      // as the game (Atmosphere.js): redrawn every frame while vehicles move (a map drawn only every few frames left
      // their shadows behind and made them jump after them), else when the target moved 20 m. The sun follows the
      // target only when the map is redrawn: a shadow camera moved over an old map slid every shadow.
      const moving = traffic.vehicles.length + traffic.planes.length + traffic.ships.length > 0;
      if (moving || this.shadowAnchor.distanceTo(target) > 20) {
        this.shadowAnchor.copy(target);
        sun.target.position.copy(target);
        sun.position.copy(target).addScaledVector(this.sunDir, 400);
        sun.target.updateMatrixWorld();
        this.view.renderer.shadowMap.needsUpdate = true;
      }
    }
    this.drawVehicleBlobs(traffic);
    if (this.frame % 30) return;
    for (const [obj, blob] of this.models) {
      let root = obj;
      while (root.parent) root = root.parent;
      if (root !== this.view.scene) {   // taken away: its blob, and the skeletons of its copy (placeCopy: each its own bone texture)
        if (blob) { blob.removeFromParent(); /** @type {any} */ (blob).dispose?.(); }
        obj.traverse((o) => { if (/** @type {any} */ (o).isSkinnedMesh) /** @type {any} */ (o).skeleton.dispose(); });
        this.models.delete(obj);
        continue;
      }
      if (blob) continue;
      this.box.setFromObject(obj);
      if (this.box.isEmpty()) continue;   // (its model is still loading)
      const b = this.buildingBlobs(obj) ?? new THREE.Mesh(this.blobGeo, this.blobMat);
      if (!b.isInstancedMesh) {
        const sx = this.box.max.x - this.box.min.x, sz = this.box.max.z - this.box.min.z;
        b.position.set((this.box.min.x + this.box.max.x) / 2, this.box.min.y + 0.05, (this.box.min.z + this.box.max.z) / 2);
        b.scale.set(sx * 1.3, 1, sz * 1.3);
      }
      this.blobs.add(b);
      this.models.set(obj, b);
    }
  }

  /**
   * A settlement (a model with a merged _Buildings mesh): a blob under every building, not one over the whole
   * settlement (a dark patch over its streets and fields). Null for a model of one building.
   * @param {THREE.Object3D} obj
   */
  buildingBlobs(obj) {
    /** @type {{ x0: number, z0: number, x1: number, z1: number, y: number, mesh: THREE.Mesh }[]} */
    const all = [];
    obj.traverse((o) => {
      if (!o.isMesh || !/_Buildings$/.test(o.name) && !/_Buildings$/.test(o.parent?.name ?? '')) return;
      for (const b of islandsOf(/** @type {THREE.Mesh} */ (o).geometry)) all.push({ ...b, mesh: /** @type {THREE.Mesh} */ (o) });
    });
    if (!all.length) return null;
    const im = new THREE.InstancedMesh(this.blobGeo, this.blobMat, all.length);
    const box = new THREE.Box3(), v = new THREE.Vector3();
    all.forEach((b, k) => {
      // the building's box in the world (the settlements are turned by quarter turns: still a box)
      box.makeEmpty();
      for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]) box.expandByPoint(v.set(x, b.y, z).applyMatrix4(b.mesh.matrixWorld));
      const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
      this.m.compose(this.p.set((box.min.x + box.max.x) / 2, box.min.y + 0.05, (box.min.z + box.max.z) / 2), this.q.identity(),
        this.s.set(sx * 1.3 + 1, 1, sz * 1.3 + 1));
      im.setMatrixAt(k, this.m);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    return im;
  }
}
