// Settlements and roads in the 3D view (plans/map-generation-plan.md 3.2, 4.3). The models are the game's GLBs from
// assets/models/ (always their current version). Settlements stand on their levelled pad; the road tiles (road-*) are
// instanced and bent to the terrain in the vertex shader: every vertex is lifted by the bilinear height of the cell's
// four corner levels at its position (no new model needed, 4.3). Roads are routed for the whole playing area in workers
// (routeWorker.js). Presentation only: the layout comes from src/gen/settlements.js.
import * as THREE from 'three';
import { centred, placeCopy } from './modelFit.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CELL } from './gen/terrain.js';
import { ROAD_TILE, DX, DZ, dirOf, turn } from './gen/settlements.js';

const URLS = import.meta.glob('../../../assets/models/{village,town,city,road}-*/*.glb', { query: '?url', import: 'default', eager: true });
const urlOf = (slug) => Object.entries(URLS).find(([p]) => p.endsWith(`/${slug}/${slug}.glb`))?.[1];

const SETTLEMENT_RADIUS = 5000;  // metres: settlements shown this far
const ROAD_RADIUS = 4000;        // metres: roads routed and shown this far
const yawOf = (r = 0) => -r * Math.PI / 2;   // as game/src/config/buildings.js

/** Route workers: as many as the machine has cores to spare (1–4). */
const ROUTE_WORKERS = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));

export class SettlementLayer {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    /** @type {Map<string, Promise<THREE.Group>>} */
    this.models = new Map();
    /** @type {Map<string, THREE.Object3D>} settlement id -> placed model */
    this.placed = new Map();
    /** @type {Map<string, { meshes: THREE.InstancedMesh[], corners: THREE.InstancedBufferAttribute }>} */
    this.roadBatches = new Map();
    this.roadCount = -1;
    this.lastRoadKey = '';
    this.lastAreaKey = '';
    // the roads are routed in several workers (routeWorker.js; each takes every n-th region) and arrive one by one;
    // every link one worker decides is passed on to the others, so none searches it again
    this.workers = Array.from({ length: ROUTE_WORKERS }, (_, part) => {
      const wk = new Worker(new URL('./routeWorker.js', import.meta.url), { type: 'module' });
      wk.onmessage = (e) => this.onWorker(part, e.data);
      return wk;
    });
    this.parts = [];
  }

  onWorker(part, m) {
    const w = this.world;
    if (!w || m.key !== this.worldKey) return;
    const relay = [];
    for (const en of m.entries) {
      if (this.decided.has(en.id)) continue;
      this.decided.add(en.id);
      if (en.failed) this.workerFailed++;
      if (en.isolated) this.workerIsolated++;
      if (!en.id.endsWith(',r')) relay.push({ id: en.id, data: en.link && { path: en.link.path, pa: en.link.pa, pb: en.link.pb } });
      if (en.link && !w.settlements.links.has(en.link.id)) {
        w.settlements.links.set(en.link.id, en.link);
        w.settlements.addRoad(en.link);
        // the terrain next to the new road is graded (cuts and embankments): rebuild those nodes
        let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
        for (const c of en.link.path) { i0 = Math.min(i0, c.i); j0 = Math.min(j0, c.j); i1 = Math.max(i1, c.i); j1 = Math.max(j1, c.j); }
        this.onRoad?.(i0 - 3, j0 - 3, i1 + 4, j1 + 4, en.link);
      }
    }
    if (relay.length) this.workers.forEach((wk, k) => { if (k !== part) wk.postMessage({ ...this.workerWorld(), relay }); });
    this.parts[part] = { done: m.done, progress: m.progress };
    const ps = this.parts.filter(Boolean);
    this.routing = ps.length < this.workers.length || ps.some((p) => !p.done);
    this.progress = ps.length ? { done: ps.reduce((n, p) => n + p.progress.done, 0), total: ps.reduce((n, p) => n + p.progress.total, 0) } : null;
  }

  /** What a worker needs to build the same world. */
  workerWorld() {
    const w = this.world;
    return { generation: this.generation, seed: w.seed, cfg: w.cfg, size: w.size, engine: w.engine, shared: /** @type {any} */ (w).sharedLevels };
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
    this.workerIsolated = 0;
    this.decided = new Set();
    this.parts = [];
    this.progress = null;
    this.lastAreaKey = '';
    // a new key on every regeneration (also with the same settings): the workers start over and post every road again
    this.generation = (this.generation ?? 0) + 1;
    // the regions handed out one by one to whichever worker is free (counters: links, rescues, regions with their links done); without
    // cross-origin isolation every worker takes every n-th region
    this.queue = globalThis.crossOriginIsolated && this.workers.length > 1 ? new SharedArrayBuffer(12) : null;
    this.worldKey = `${this.generation}|${world.seed}|${world.size}|${world.engine}|${JSON.stringify(world.cfg)}`;
  }

  model(slug) {
    if (!this.models.has(slug)) {
      const url = urlOf(slug);
      this.models.set(slug, url ? this.loader.loadAsync(url).then((g) => centred(g.scene)) : Promise.reject(new Error(`no GLB for ${slug}`)));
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
      this.model(s.slug).then((scene) => { if (this.world !== world) return; const c = placeCopy(scene); holder.add(c); this.smoke?.track(c); }).catch(() => {});
    }
    for (const [id, o] of this.placed) if (!want.has(id)) { o.removeFromParent(); this.placed.delete(id); }

    // roads: the worker routes the whole playing area in advance, nearest to the camera first (when the camera moves
    // on, the order follows it); only the ones around the target are drawn
    const r = Math.ceil(ROAD_RADIUS / CELL);
    const key = `${Math.floor(target.x / 500)},${Math.floor(target.z / 500)}`;
    // (with the shared queue the order is fixed at the start: the workers must share it, so it does not follow the camera)
    if (key !== this.lastAreaKey && (this.routing || !this.lastAreaKey) && !(this.queue && this.lastAreaKey)) {
      this.lastAreaKey = key;
      const A = w.rules.area, i0 = Math.floor(A.x0 / CELL), j0 = Math.floor(A.z0 / CELL);
      const parts = this.workers.length;
      this.workers.forEach((wk, part) => wk.postMessage({ ...this.workerWorld(),
        i: i0, j: j0, w: Math.ceil(A.x1 / CELL) - i0, d: Math.ceil(A.z1 / CELL) - j0, focus: { i: ci, j: cj }, part, parts, queue: this.queue }));
    }
    if (w.settlements.roads.size !== this.roadCount || key !== this.lastRoadKey) {
      this.roadCount = w.settlements.roads.size;
      this.lastRoadKey = key;
      this.rebuildRoads(w.settlements.roadsIn(ci - r, cj - r, 2 * r + 1, 2 * r + 1));
    }
  }

  /**
   * Whether a road cell is on a bridge: the road crosses a river cell (the same test as the road search's wall 2,
   * settlements.js grid()), which it only does on a bridge.
   */
  isBridge(i, j) {
    const w = this.world;
    if (!w.riverSurfaceAt) return false;
    const sf = w.riverSurfaceAt((i + 0.5) * CELL, (j + 0.5) * CELL);
    if (sf === null || sf === undefined) return false;
    return Math.min(w.levelAt(i, j), w.levelAt(i + 1, j), w.levelAt(i, j + 1), w.levelAt(i + 1, j + 1)) < Math.floor(sf);
  }

  rebuildRoads(cells) {
    const bySlug = new Map();
    // bridges: the deck cells (road-bridge-span), a bridge head (road-bridge-abutment) on the straight road cell at
    // each end, a pier (road-bridge-pier) under every 4th deck cell
    const STRAIGHT = { 5: 0, 10: 1 };   // N+S, E+W masks -> the axis
    const bridge = new Set();
    for (const c of cells) if (c.mask in STRAIGHT && this.isBridge(c.i, c.j)) bridge.add(`${c.i},${c.j}`);
    const piers = [];
    for (const c of cells) {
      const key = `${c.i},${c.j}`;
      let tile = ROAD_TILE[c.mask];
      if (bridge.has(key)) {
        tile = { slug: 'road-bridge-span', r: tile.r };
        if ((STRAIGHT[c.mask] === 0 ? c.j : c.i) % 4 === 0) piers.push(c);
      } else if (c.mask in STRAIGHT && bridge.size) {
        for (let d = 0; d < 4; d++) {
          if (!(c.mask & (1 << d)) || !bridge.has(`${c.i + DX[d]},${c.j + DZ[d]}`)) continue;
          // the model's N (its bridge side) turned towards the bridge
          let r = 0;
          while (r < 4) { const v = turn(DX[0], DZ[0], r); if (dirOf(v.x, v.z) === d) break; r++; }
          tile = { slug: 'road-bridge-abutment', r };
          break;
        }
      }
      if (!tile) continue;
      if (!bySlug.has(tile.slug)) bySlug.set(tile.slug, []);
      bySlug.get(tile.slug).push({ ...c, r: tile.r });
    }
    for (const slug of new Set([...bySlug.keys(), ...this.roadBatches.keys()])) {
      const list = bySlug.get(slug) ?? [];
      this.roadBatch(slug, list.length).then((b) => {
        if (!b) return;
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
        const sm = this.world.settlements;
        list.forEach((c, k) => {
          q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yawOf(c.r));
          m.compose(p.set((c.i + 0.5) * CELL, 0, (c.j + 0.5) * CELL), q, one);
          for (const mesh of b.meshes) mesh.setMatrixAt(k, m);
          const cq = sm.roadCorners(c.i, c.j) ?? [c.level, c.level, c.level, c.level];
          b.corners.setXYZW(k, cq[0], cq[1], cq[2], cq[3]);
        });
        for (const mesh of b.meshes) { mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
        b.corners.needsUpdate = true;
      });
    }
    this.buildPiers(piers);
  }

  /** The piers: a footing in the river bed, the 1 m shafts stacked up to the cap, the cap under the deck. */
  buildPiers(list) {
    const world = this.world;
    this.model('road-bridge-pier').then((scene) => {
      if (this.world !== world) return;
      for (const m of this.pierMeshes ?? []) { m.removeFromParent(); m.dispose(); }
      this.pierMeshes = [];
      const part = (name) => {
        let geo = null, mat = null;
        scene.traverse((o) => { if (!geo && o.isMesh && (o.name === name || o.parent?.name === name)) { geo = o.geometry; mat = o.material; } });
        return { geo, mat };
      };
      const sm = world.settlements, place = [];
      for (const c of list) {
        const cq = sm.roadCorners(c.i, c.j) ?? [c.level, c.level, c.level, c.level];
        const deck = Math.min(cq[0], cq[1], cq[2], cq[3]) - 0.5;   // the deck's underside
        const ground = Math.min(world.levelAt(c.i, c.j), world.levelAt(c.i + 1, c.j), world.levelAt(c.i, c.j + 1), world.levelAt(c.i + 1, c.j + 1)) - 1.5;
        place.push({ x: (c.i + 0.5) * CELL, z: (c.j + 0.5) * CELL, yaw: c.mask === 5 ? 0 : Math.PI / 2, deck, ground });
      }
      const specs = [['PierFooting', (p) => [p.ground]], ['PierCap', (p) => [p.deck - 0.6]],
        ['PierShaft', (p) => { const ys = []; for (let y = p.deck - 0.6 - 1; y > p.ground; y -= 1) ys.push(y); return ys; }]];
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
      for (const [name, ys] of specs) {
        const { geo, mat } = part(name);
        if (!geo) continue;
        const all = place.flatMap((p) => ys(p).map((y) => ({ p, y })));
        const im = new THREE.InstancedMesh(geo, mat, Math.max(1, all.length));
        all.forEach(({ p, y }, k) => {
          q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, p.yaw);
          im.setMatrixAt(k, m.compose(v.set(p.x, y, p.z), q, one));
        });
        im.count = all.length;
        im.computeBoundingSphere();
        this.pierMeshes.push(im);
        this.group.add(im);
      }
    }).catch(() => {});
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
      // drawn in front of the terrain where the two are close: farther away the coarse terrain nodes rise a little
      // between their corners and would hide the road in dashes
      mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -8;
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
