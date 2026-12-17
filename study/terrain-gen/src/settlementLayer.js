// Settlements and roads in the 3D view (plans/map-generation-plan.md 3.2, 4.3). The models are the game's GLBs from
// assets/models/ (always their current version). Settlements stand on their levelled pad; the road tiles (road-*) are
// instanced and bent to the terrain in the vertex shader: every vertex is lifted by the bilinear height of the cell's
// four corner levels at its position (no new model needed, 4.3). Roads are routed for the whole playing area in workers
// (routeWorker.js). Presentation only: the layout comes from game/src/sim/terrain/v2/settlements.js.
import * as THREE from 'three';
import { centred, placeCopy } from '../../../game/src/world/terrain/modelFit.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CELL } from '../../../game/src/sim/terrain/v2/terrain.js';
import { gradeAt } from '../../../game/src/world/terrain/meshBuild.js';
import { ROAD_TILE, ROAD_KIND, DX, DZ, dirOf, turn } from '../../../game/src/sim/terrain/v2/settlements.js';

const URLS = import.meta.glob('../../../assets/models/{village,town,city,road}-*/*.glb', { query: '?url', import: 'default', eager: true });
const urlOf = (slug) => Object.entries(URLS).find(([p]) => p.endsWith(`/${slug}/${slug}.glb`))?.[1];

const SETTLEMENT_RADIUS = 5000;  // metres: settlements shown this far
const ROAD_RADIUS = 4000;        // metres: roads routed and shown this far
const yawOf = (r = 0) => -r * Math.PI / 2;   // as game/src/config/buildings.js
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), FLAT = [0, 0, 0, 0];
/** bridge length (deck cells) from which a bridge is a steel truss, and from which a suspension bridge */
const TRUSS_MIN = 7, SUSPENSION_MIN = 19;
const CABLE_X = 3.0;   // the cable planes (road-bridge-suspension)
const TUBE_TOP = 7.95; // metres over the road: the top of a tunnel block (road-tunnel-portal TunnelTube)
/** A road model on cell (i, j), turned r quarters. */
const cellMatrix = (i, j, r) => new THREE.Matrix4().compose(new THREE.Vector3((i + 0.5) * CELL, 0, (j + 0.5) * CELL),
  new THREE.Quaternion().setFromAxisAngle(UP, yawOf(r)), ONE);
/** The turn that points a model's N (its -Z) in direction d. */
function rFacing(d) {
  let r = 0;
  while (r < 4) { const v = turn(DX[0], DZ[0], r); if (dirOf(v.x, v.z) === d) break; r++; }
  return r;
}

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
    /** the bridge lengths (deck cells) from which a bridge is a truss and a suspension bridge (tunable for tests) */
    this.bridgeKinds = { truss: TRUSS_MIN, suspension: SUSPENSION_MIN };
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

  /** @param {import('../../../game/src/sim/terrain/v2/world.js').World} world */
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
      this.rebuildRoads(w.settlements.roadsIn(ci - r, cj - r, 2 * r + 1, 2 * r + 1),
        w.settlements.roadsIn(ci - r, cj - r, 2 * r + 1, 2 * r + 1, true).filter((c) => c.kind === ROAD_KIND.tunnel));
    }
  }

  /** Whether a road cell is on a bridge: its kind, as the road search set it (plan 4.6; not worked out from heights). */
  isBridge(i, j) {
    return this.world.settlements.roadKindAt(i, j) === ROAD_KIND.bridge;
  }

  /** @param {any[]} cells the road cells on the surface @param {any[]} [tunnel] the tunnel cells among them */
  rebuildRoads(cells, tunnel = []) {
    const sm = this.world.settlements;
    /** @type {Map<string, { m: THREE.Matrix4, cq: number[] }[]>} batch ('slug' or 'slug#Part') -> its instances */
    const items = new Map();
    const put = (key, m, cq = FLAT) => { if (!items.has(key)) items.set(key, []); items.get(key).push({ m, cq }); };
    const cornersOf = (c) => sm.roadCorners(c.i, c.j) ?? [c.level, c.level, c.level, c.level];
    // bridges: the deck cells (road-bridge-span), a bridge head (road-bridge-abutment) on the straight road cell at
    // each end, under and around the deck the structure its length calls for (bridgeStructure)
    const STRAIGHT = { 5: 0, 10: 1 };   // N+S, E+W masks -> the axis
    const bridge = new Map();
    for (const c of cells) if (c.mask in STRAIGHT && c.kind === ROAD_KIND.bridge) bridge.set(`${c.i},${c.j}`, c);
    for (const c of cells) {
      const key = `${c.i},${c.j}`;
      let tile = ROAD_TILE[c.mask];
      if (bridge.has(key)) tile = { slug: 'road-bridge-span', r: tile.r };
      else if (c.mask in STRAIGHT && bridge.size) {
        for (let d = 0; d < 4; d++) {
          if (!(c.mask & (1 << d)) || !bridge.has(`${c.i + DX[d]},${c.j + DZ[d]}`)) continue;
          tile = { slug: 'road-bridge-abutment', r: rFacing(d) };   // the model's N (its bridge side) towards the bridge
          break;
        }
      }
      if (tile) put(tile.slug, cellMatrix(c.i, c.j, tile.r), cornersOf(c));
      // a tunnel portal (road-tunnel-portal) on the boundary to a tunnel cell, its N (into the tunnel) towards it, at
      // the road's level
      if (c.mask in STRAIGHT) {
        for (let d = 0; d < 4; d++) {
          if (!(c.mask & (1 << d)) || sm.roadKindAt(c.i + DX[d], c.j + DZ[d]) !== ROAD_KIND.tunnel) continue;
          const p = new THREE.Vector3((c.i + 0.5 + DX[d] / 2) * CELL, c.level, (c.j + 0.5 + DZ[d] / 2) * CELL);
          put('road-tunnel-portal#TunnelPortal', new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(UP, yawOf(rFacing(d))), ONE));
        }
      }
    }
    // the portal's block extruded on (road-tunnel-portal TunnelTube) on the first cell behind each portal and wherever the ground
    // (as drawn: graded to the road in front of the portal) does not cover it: on a gentle slope the tunnel runs on
    // into the hill as a gallery
    const w = this.world;
    for (const c of tunnel) {
      const di = STRAIGHT[c.mask];
      if (di === undefined) continue;
      const dj = 1 - di;
      const end = sm.roadKindAt(c.i + di, c.j + dj) !== ROAD_KIND.tunnel || sm.roadKindAt(c.i - di, c.j - dj) !== ROAD_KIND.tunnel;
      let ground = Infinity;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) ground = Math.min(ground, gradeAt(sm, (c.i + a) * CELL, (c.j + b) * CELL, w.levelAt(c.i + a, c.j + b)));
      if (!end && ground >= c.level + TUBE_TOP + 0.3) continue;
      // (turned as the road tile of its mask: the tube runs S-N like road-bridge-span)
      put('road-tunnel-portal#TunnelTube', cellMatrix(c.i, c.j, ROAD_TILE[c.mask].r).setPosition((c.i + 0.5) * CELL, c.level, (c.j + 0.5) * CELL));
    }
    // every bridge once, whole (also where it runs out of the window of road cells: its kind depends on its length)
    const done = new Set();
    for (const [key, c] of bridge) {
      if (done.has(key)) continue;
      const di = STRAIGHT[c.mask], dj = 1 - di;
      const deck = (i, j) => { const r = sm.roadsIn(i, j, 1, 1)[0]; return r && r.mask === c.mask && r.kind === ROAD_KIND.bridge ? r : null; };
      let i = c.i, j = c.j;
      for (let n = 0; n < 400 && deck(i - di, j - dj); n++) { i -= di; j -= dj; }
      const run = [];
      for (let r = deck(i, j); r && run.length < 400; r = deck(i + run.length * di, j + run.length * dj)) {
        run.push(r);
        done.add(`${r.i},${r.j}`);
      }
      this.bridgeStructure(run, di, dj, run.map(cornersOf), put);
    }
    for (const key of new Set([...items.keys(), ...this.roadBatches.keys()])) {
      const list = items.get(key) ?? [];
      this.roadBatch(key, list.length).then((b) => {
        if (!b) return;
        list.forEach(({ m, cq }, k) => {
          for (const mesh of b.meshes) mesh.setMatrixAt(k, m);
          b.corners.setXYZW(k, cq[0], cq[1], cq[2], cq[3]);
        });
        for (const mesh of b.meshes) { mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
        b.corners.needsUpdate = true;
      });
    }
  }

  /**
   * The structure of one bridge, by its length in deck cells (run: from one bridge head to the other, along +di/+dj;
   * cq: the deck cells' corner levels):
   * - short (< TRUSS_MIN): the concrete beam bridge, a pier under every 4th cell;
   * - medium: a steel through truss on both sides (road-bridge-truss: end panels at the two ends), a pier every 6th;
   * - long (>= SUSPENSION_MIN): a suspension bridge (road-bridge-suspension): two towers at a fifth of the length
   *   from the ends, as high as the main span's sag needs, the cables over them into the anchorages beside the
   *   bridge heads, a hanger to the girders at every deck cell.
   */
  bridgeStructure(run, di, dj, cq, put) {
    const n = run.length, w = this.world, sm = w.settlements;
    if (!n) return;
    const r0 = ROAD_TILE[run[0].mask].r, yaw = yawOf(r0);
    const level = (k) => (cq[k][0] + cq[k][1] + cq[k][2] + cq[k][3]) / 4;
    const ground = (c) => Math.min(w.levelAt(c.i, c.j), w.levelAt(c.i + 1, c.j), w.levelAt(c.i, c.j + 1), w.levelAt(c.i + 1, c.j + 1)) - 1.5;
    // a point at s cells along the bridge (s = k: deck cell k's centre), off metres across it, at height y
    const at = (s, off, y) => new THREE.Vector3((run[0].i + 0.5 + s * di) * CELL + dj * off, y, (run[0].j + 0.5 + s * dj) * CELL + di * off);
    const upright = (p, sy = 1) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(1, sy, 1));
    const kind = n >= this.bridgeKinds.suspension ? 'suspension' : n >= this.bridgeKinds.truss ? 'truss' : 'beam';
    if (kind !== 'suspension') {
      const every = kind === 'truss' ? 6 : 4, off = Math.floor(((n - 1) % every) / 2);
      for (let k = off; k < n; k += every) {
        const deckUnder = Math.min(...cq[k]) - 0.5, g = ground(run[k]);
        put('road-bridge-pier#PierFooting', upright(at(k, 0, g)));
        put('road-bridge-pier#PierCap', upright(at(k, 0, deckUnder - 0.6)));
        for (let y = deckUnder - 1.6; y > g; y -= 1) put('road-bridge-pier#PierShaft', upright(at(k, 0, y)));
      }
    }
    if (kind === 'truss') {
      for (let k = 0; k < n; k++) {
        const c = run[k], end = n > 1 && (k === 0 || k === n - 1);
        // an end panel's N (its truss side) towards the bridge
        const r = end ? rFacing(k === 0 ? dirOf(di, dj) : dirOf(-di, -dj)) : r0;
        put(end ? 'road-bridge-truss#TrussEnd' : 'road-bridge-truss#TrussPanel', cellMatrix(c.i, c.j, r), cq[k]);
      }
      return;
    }
    if (kind !== 'suspension') return;
    for (let k = 0; k < n; k++) put('road-bridge-suspension#DeckGirder', cellMatrix(run[k].i, run[k].j, r0), cq[k]);
    const kA = Math.max(1, Math.round(n * 0.2)), kB = n - 1 - kA;
    // the main span's sag is a ninth of it; the towers rise so that its lowest point stays 1.6 m above the deck
    // (the cable axis is 2.1 m above TowerTop's origin)
    const sag = (kB - kA) * CELL / 9, H = Math.max(12, sag - 0.5);
    const top = (k) => level(k) + H + 2.1;
    for (const k of [kA, kB]) {
      const y0 = level(k), g = ground(run[k]);
      put('road-bridge-suspension#TowerFooting', upright(at(k, 0, g)));
      for (let y = g + 1; y < y0 + H; y += 1) put('road-bridge-suspension#TowerLeg', upright(at(k, 0, y)));
      put('road-bridge-suspension#TowerDeckBeam', upright(at(k, 0, y0)));
      put('road-bridge-suspension#TowerStrut', upright(at(k, 0, y0 + 7.5)));
      if (H > 22) put('road-bridge-suspension#TowerStrut', upright(at(k, 0, y0 + (7.5 + H) / 2)));
      put('road-bridge-suspension#TowerTop', upright(at(k, 0, y0 + H)));
      put('road-bridge-suspension#TowerSaddles', upright(at(k, 0, y0 + H)));
    }
    // the anchorages: beside the bridge heads, the road cells before and after the deck
    const headLevel = (s) => {
      const i = run[0].i + s * di, j = run[0].j + s * dj, r = sm.roadsIn(i, j, 1, 1)[0];
      return (r ? r.level : w.levelAt(i, j)) - 0.2;
    };
    const ha = headLevel(-1), hb = headLevel(n);
    put('road-bridge-suspension#Anchorage', upright(at(-1, 0, ha)));
    put('road-bridge-suspension#Anchorage', upright(at(n, 0, hb)));
    // the cable: three parabolas (side span, main span, side span) through the anchorages and the saddles
    const spans = [[-1, ha + 2.0, kA, top(kA), 0.03], [kA, top(kA), kB, top(kB), sag / ((kB - kA) || 1)], [kB, top(kB), n, hb + 2.0, 0.03]];
    const cableY = (s) => {
      for (const [s0, y0, s1, y1, f] of spans) {
        if (s > s1) continue;
        const t = (s - s0) / (s1 - s0);
        return y0 + (y1 - y0) * t - 4 * f * (s1 - s0) * t * (1 - t);
      }
      return hb + 2.0;
    };
    const dir = new THREE.Vector3(), q = new THREE.Quaternion();
    for (const off of [-CABLE_X, CABLE_X]) {
      for (const [s0, , s1] of spans) {
        const steps = Math.max(1, Math.round((s1 - s0) * 2));
        for (let k = 0; k < steps; k++) {
          const a = s0 + (s1 - s0) * k / steps, b = s0 + (s1 - s0) * (k + 1) / steps;
          const p0 = at(a, off, cableY(a)), p1 = at(b, off, cableY(b));
          dir.subVectors(p1, p0);
          const len = dir.length();
          q.setFromUnitVectors(UP, dir.divideScalar(len));
          put('road-bridge-suspension#CableUnit', new THREE.Matrix4().compose(p0, q.clone(), new THREE.Vector3(1, len, 1)));
        }
      }
      for (let k = 0; k < n; k++) {
        if (k === kA || k === kB) continue;
        const bottom = level(k) + 0.1, len = cableY(k) - 0.2 - bottom;
        if (len > 0.3) put('road-bridge-suspension#Hanger', upright(at(k, off, bottom), len));
      }
    }
  }

  /** One instanced mesh per part of a road model, with room for at least n tiles. */
  async roadBatch(slug, n) {
    let b = this.roadBatches.get(slug);
    if (b && b.capacity >= n) return b;
    // 'slug#Part': only that object of the model, in its own coordinates (the kits' parts stand apart in the file)
    const [file, part] = slug.split('#');
    let scene;
    try { scene = await this.model(file); } catch { return null; }
    b = this.roadBatches.get(slug);
    if (b && b.capacity >= n) return b;
    // (the old batch's geometries and materials are its own clones)
    if (b) for (const m of b.meshes) { m.removeFromParent(); m.dispose(); m.geometry.dispose(); /** @type {THREE.Material} */ (m.material).dispose(); }
    const capacity = Math.max(64, Math.ceil(n * 1.5));
    const corners = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    const meshes = [];
    scene.updateMatrixWorld(true);
    let root = scene;
    if (part) { root = null; scene.traverse((o) => { if (!root && o.name === part) root = o; }); }
    if (!root) return null;
    const inv = part ? root.matrixWorld.clone().invert() : new THREE.Matrix4();
    root.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld));
      geo.setAttribute('aCorners', corners);
      const mat = bend(o.material.clone());
      // drawn in front of the terrain where the two are close: farther away the coarse terrain nodes rise a little
      // between their corners and would hide the road in dashes
      // (not the tunnel's portal and vault: they stand in the hillside, its ground must cover them where it does)
      if (file !== 'road-tunnel-portal') { mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -8; }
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
