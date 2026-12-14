// Settlements and roads in the 3D view (plans/map-generation-plan.md 3.2, 4.3). The models are the game's GLBs from
// assets/models/ (always their current version). Settlements stand on their levelled pad; the road tiles (road-*) are
// instanced and bent to the terrain in the vertex shader: every vertex is lifted by the bilinear height of the cell's
// four corner levels at its position (no new model needed, 4.3). Roads are routed around the camera in a worker
// (routeWorker.js). Presentation only: the layout comes from src/gen/settlements.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CELL } from './gen/terrain.js';
import { ROAD_TILE } from './gen/settlements.js';

const URLS = import.meta.glob('../../../assets/models/{village,town,city,road}-*/*.glb', { query: '?url', import: 'default', eager: true });
const urlOf = (slug) => Object.entries(URLS).find(([p]) => p.endsWith(`/${slug}/${slug}.glb`))?.[1];

const SETTLEMENT_RADIUS = 5000;  // metres: settlements shown this far
const ROAD_RADIUS = 4000;        // metres: roads routed and shown this far
const yawOf = (r = 0) => -r * Math.PI / 2;   // as game/src/config/buildings.js

export class SettlementLayer {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.loader = new GLTFLoader();
    /** @type {Map<string, Promise<THREE.Group>>} */
    this.models = new Map();
    /** @type {Map<string, THREE.Object3D>} settlement id -> placed model */
    this.placed = new Map();
    /** @type {Map<string, { meshes: THREE.InstancedMesh[], corners: THREE.InstancedBufferAttribute }>} */
    this.roadBatches = new Map();
    this.roadCount = -1;
    this.lastRoadKey = '';
    this.lastAreaKey = '';
    // the roads are routed in a worker (routeWorker.js) and arrive one by one
    this.worker = new Worker(new URL('./routeWorker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => {
      const w = this.world, m = e.data;
      if (!w || m.key !== this.worldKey) return;
      if (m.link && !w.settlements.links.has(m.link.id)) { w.settlements.links.set(m.link.id, m.link); w.settlements.addRoad(m.link); }
      if ('done' in m) { this.routing = !m.done; this.workerFailed = m.failed; }
    };
  }

  /** @param {import('./gen/world.js').World} world */
  setWorld(world) {
    this.world = world;
    for (const o of this.placed.values()) o.removeFromParent();
    this.placed.clear();
    for (const b of this.roadBatches.values()) for (const m of b.meshes) m.count = 0;
    this.roadCount = -1;
    this.routing = true;
    this.workerFailed = 0;
    this.lastAreaKey = '';
    this.worldKey = `${world.seed}|${JSON.stringify(world.cfg)}`;
  }

  model(slug) {
    if (!this.models.has(slug)) {
      const url = urlOf(slug);
      this.models.set(slug, url ? this.loader.loadAsync(url).then((g) => g.scene) : Promise.reject(new Error(`no GLB for ${slug}`)));
    }
    return this.models.get(slug);
  }

  /** Called every frame with the view's target. */
  update(target) {
    const w = this.world;
    if (!w) return;
    const ci = Math.floor(target.x / CELL), cj = Math.floor(target.z / CELL);
    // settlements within SETTLEMENT_RADIUS
    const R = Math.ceil(SETTLEMENT_RADIUS / CELL);
    const want = new Set();
    for (const s of w.settlements.settlementsIn(ci - R, cj - R, 2 * R + 1, 2 * R + 1)) {
      want.add(s.id);
      if (this.placed.has(s.id)) continue;
      const holder = new THREE.Group();
      holder.position.set((s.i + s.w / 2) * CELL, s.pad, (s.j + s.d / 2) * CELL);
      holder.rotation.y = yawOf(s.r);
      this.placed.set(s.id, holder);
      this.group.add(holder);
      const world = w;
      this.model(s.slug).then((scene) => { if (this.world === world) holder.add(scene.clone()); }).catch(() => {});
    }
    for (const [id, o] of this.placed) if (!want.has(id)) { o.removeFromParent(); this.placed.delete(id); }

    // roads: route what is missing around the target (a few ms per frame), then refresh the instances when needed
    const r = Math.ceil(ROAD_RADIUS / CELL);
    const key = `${Math.floor(target.x / 500)},${Math.floor(target.z / 500)}`;
    if (key !== this.lastAreaKey) {
      this.lastAreaKey = key;
      this.worker.postMessage({ seed: w.seed, cfg: w.cfg, i: ci - r, j: cj - r, w: 2 * r + 1, d: 2 * r + 1 });
    }
    if (w.settlements.roads.size !== this.roadCount || key !== this.lastRoadKey) {
      this.roadCount = w.settlements.roads.size;
      this.lastRoadKey = key;
      this.rebuildRoads(w.settlements.roadsIn(ci - r, cj - r, 2 * r + 1, 2 * r + 1));
    }
  }

  rebuildRoads(cells) {
    const bySlug = new Map();
    for (const c of cells) {
      const tile = ROAD_TILE[c.mask];
      if (!tile) continue;
      if (!bySlug.has(tile.slug)) bySlug.set(tile.slug, []);
      bySlug.get(tile.slug).push({ ...c, r: tile.r });
    }
    for (const slug of new Set([...bySlug.keys(), ...this.roadBatches.keys()])) {
      const list = bySlug.get(slug) ?? [];
      this.roadBatch(slug, list.length).then((b) => {
        if (!b) return;
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
        const lv = this.world.levelAt;
        list.forEach((c, k) => {
          q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yawOf(c.r));
          m.compose(p.set((c.i + 0.5) * CELL, 0, (c.j + 0.5) * CELL), q, one);
          for (const mesh of b.meshes) mesh.setMatrixAt(k, m);
          b.corners.setXYZW(k, lv(c.i, c.j), lv(c.i + 1, c.j), lv(c.i, c.j + 1), lv(c.i + 1, c.j + 1));
        });
        for (const mesh of b.meshes) { mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
        b.corners.needsUpdate = true;
      });
    }
  }

  /** One instanced mesh per part of a road model, with room for at least n tiles. */
  async roadBatch(slug, n) {
    let b = this.roadBatches.get(slug);
    if (b && b.capacity >= n) return b;
    let scene;
    try { scene = await this.model(slug); } catch { return null; }
    b = this.roadBatches.get(slug);
    if (b && b.capacity >= n) return b;
    if (b) for (const m of b.meshes) { m.removeFromParent(); m.dispose(); }
    const capacity = Math.max(64, Math.ceil(n * 1.5));
    const corners = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    const meshes = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      geo.setAttribute('aCorners', corners);
      const mat = bend(o.material.clone());
      const im = new THREE.InstancedMesh(geo, mat, capacity);
      im.count = 0;
      im.frustumCulled = false;
      meshes.push(im);
      this.group.add(im);
    });
    b = { meshes, corners, capacity };
    this.roadBatches.set(slug, b);
    return b;
  }
}

/** Lifts every vertex of an instanced road tile by the bilinear height of its cell's four corner levels. */
function bend(material) {
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCorners;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 off = (instanceMatrix * vec4(transformed, 1.0)).xz - instanceMatrix[3].xz;
          vec2 uv2 = clamp(off / ${CELL.toFixed(1)} + 0.5, 0.0, 1.0);
          transformed.y += mix(mix(aCorners.x, aCorners.y, uv2.x), mix(aCorners.z, aCorners.w, uv2.x), uv2.y);
        }`);
  };
  return material;
}
