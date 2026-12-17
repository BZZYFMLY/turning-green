// @ts-check
// The Three.js world (bottom canvas). Draws with the page-lifetime world renderer (createWorldRenderer, kept in
// services) and owns one play session's scene, camera, ground, smoke and particle extras,
// the placement ghost and picking, and puts together three parts it owns:
//   UnitViews  - the placed buildings (instanced or animated), their smoke outlets and blob shadows
//   DecorLayer - decorations around the camera, full models near and stand-ins far
//   SettlementLayer - villages, towns, cities, big forests and the road tiles between them, chimney smoke near the camera
//   TrafficLayer - cars and buses driving between the settlements near the camera
//   AirTrafficLayer - aeroplanes crossing the view 45 m above the ground (climbing over the cities)
//   TerrainSurface - the map's ground and water (terrain/: the quadtree of mesh nodes built in workers)
//   TownLayer      - the map's settlements and roads (bridges, tunnels), the industrial roads merged in
//   MapModels      - the placed map models' smoke and shadows
//   MapTraffic     - cars, buses, trucks (at the industrial buildings' ports), aeroplanes and ships on the map
//   VegLayer       - the vegetation (trees, bushes, rocks, crops, flower carpets, shore decorations), scattered per chunk
//   Atmosphere - lights, sky, emission fog and the sun's shadow map
// It only shows the simulation; it never changes it.
import * as THREE from 'three';
import { DEF, footprintOf, yawOf } from '../config/buildings.js';
import { CELL, footprintCenter, anchorAt } from './grid.js';
import { OwnerFrames } from './OwnerFrames.js';
import { playerColor } from '../ui/players.js';
import { CameraRig } from './CameraRig.js';
import { UnitViews } from './UnitViews.js';
import { DecorLayer } from './DecorLayer.js';
import { SettlementLayer } from './SettlementLayer.js';
import { TrafficLayer } from './TrafficLayer.js';
import { AirTrafficLayer } from './AirTrafficLayer.js';
import { Atmosphere } from './Atmosphere.js';
import { SmokeSystem } from '../fx/SmokeSystem.js';
import { WorldEffects } from '../fx/WorldEffects.js';
import { addSnow, snowUniform } from './snow.js';
import { isAttachment } from '../config/attachments.js';
import { PendingBuilds } from './PendingBuilds.js';
import { uiScale } from '../ui/uiScale.js';
import { settings, PARTICLE_CAP, RENDER_METRES } from '../state/settingsStore.js';
import { TerrainSurface, WATER_LIFT } from './terrain/TerrainSurface.js';
import { SettlementLayer as TownLayer } from './terrain/SettlementLayer.js';
import { MapModels } from './terrain/MapModels.js';
import { VegLayer } from './terrain/VegLayer.js';
import { TrafficLayer as MapTraffic } from './terrain/MapTraffic.js';
import { createBuildings } from '../sim/terrain/v2/buildings.js';
import { dirOf } from '../sim/terrain/v2/settlements.js';
import footprints from '../config/footprints.js';

/** Settings the world follows; the others (volumes, language) do not touch it. */
const WORLD_SETTINGS = new Set(['renderDistance', 'fov', 'sensitivity', 'particles', 'shadows']);

/**
 * The world canvas and its WebGL context, created once for the page (BootScene) and reused by every play session:
 * a new context per session would pile up until the browser drops the oldest ones, the Phaser UI's included.
 * Hidden while no game runs. @param {HTMLElement} host
 */
export function createWorldRenderer(host) {
  // No MSAA on the world canvas: on an integrated GPU at 1080p it costs more than the 30 fps budget allows
  // (measured; spec/lighting-shadows-particles.md: antialias is decided by measurement). ?aa=1 turns it on for comparison.
  const renderer = new THREE.WebGLRenderer({ antialias: /[?&]aa=1/.test(location.search), powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);   // pixel ratio is capped at 1 (spec/tech-stack.md#teljesítmény)
  renderer.domElement.className = 'layer world-layer';
  renderer.domElement.style.display = 'none';
  host.appendChild(renderer.domElement);
  renderer.setSize(innerWidth, innerHeight);
  return renderer;
}

/** Scratch vectors of the per-frame screen projections (HUD markers, popups), so they allocate nothing. */
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class World {
  /**
   * @param {THREE.WebGLRenderer} renderer the page-lifetime world renderer (createWorldRenderer); not disposed here
   * @param {import('../assets/ModelLibrary.js').ModelLibrary} lib
   * @param {import('../sim/simulation.js').Simulation} sim
   */
  constructor(renderer, lib, sim) {
    this.lib = lib;
    this.sim = sim;
    this.renderer = renderer;
    this.canvas = renderer.domElement;
    renderer.info.reset();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.get('fov'), 1, 1, 1000);
    this.rig = new CameraRig(this.camera, (x, z) => this.roofAt(x, z));
    this.atmosphere = new Atmosphere(this.scene, this.renderer, sim.fogLevel());
    /** the map's terrain (null on the flat test map: a flat ground plane instead) */
    const terrain = /** @type {any} */ (sim.terrain);
    this.surface = terrain?.world ? new TerrainSurface(this.scene, terrain) : null;
    if (this.surface) {
      this.surface.onNode = () => this.atmosphere.invalidateShadow();
      /** pads already sent to the mesh workers (sim.state.pads only grows) */
      this.padsSent = 0;
      this.sendPads();
    } else this.makeGround();

    this.root = new THREE.Group();
    this.scene.add(this.root);
    /** buildings sent to the room's log, shown until the command runs (multiplayer) */
    this.pending = new PendingBuilds(this.root, lib);
    this.frame = 0;

    this.smoke = new SmokeSystem(4000);
    this.scene.add(this.smoke.points);
    // Extras from the HIGH particle level: flame, sparks, dust, leaves, mist, weather (fx/extras.js).
    this.fx = new WorldEffects(this.scene, () => this.rig.target, () => this.camera.position,
      () => sim.weatherNow);

    this.units = new UnitViews({ lib, scene: this.scene, root: this.root, smoke: this.smoke, fx: this.fx, onChanged: () => this.atmosphere.invalidateShadow(),
      baseAt: (i, j, w, d) => this.baseAt(i, j, w, d) });
    // (the flat map's layers; the terrain's come in step 4 of plans/terrain-integration-plan.md)
    const flatMap = !!/** @type {any} */ (sim).settlements;
    this.decor = flatMap ? new DecorLayer({ lib, sim, root: this.root, fx: this.fx }) : null;
    this.settlements = flatMap ? new SettlementLayer({ lib, sim, root: this.root, smoke: this.smoke }) : null;
    this.traffic = flatMap ? new TrafficLayer({ lib, sim, root: this.root }) : null;
    if (this.surface) {
      this.towns = new TownLayer(this.root);
      this.towns.setWorld(terrain.world);
      this.towns.extraRoads = (i, j, w, d) => sim.industry.roadsIn(i, j, w, d);
      this.mapModels = new MapModels(this.root, this.smoke, this.units.blobMat.map);
      this.mapModels.onChanged = () => this.atmosphere.invalidateShadow();
      this.towns.smoke = this.mapModels;
      // The vegetation keeps off the buildings, the cleared ground and the industrial roads. It reads them from the
      // world's building registry, which the simulation's vegetation classes read too (Terrain.vegAt: the building
      // fines, dense forest): so the drawing gets a world of its own that differs only in that registry, and the
      // simulation's never changes.
      this.vegBuildings = createBuildings();
      this.veg = new VegLayer(this.root);
      this.veg.setWorld(Object.create(terrain.world, { buildings: { value: this.vegBuildings } }));
      /** @type {Map<number, number>} unit id -> its entry in vegBuildings */
      this.vegUnits = new Map();
      /** entries of the cleared rectangles and the industrial roads */
      this.vegCleared = 0;
      /** @type {number[]} */
      this.vegRoads = [];
      /** industrial links already sent to the mesh workers (their ground graded to them) */
      this.linksSent = new Set();
      this.sendIndustryRoads();
    }
    this.owners = new OwnerFrames(this.root, sim, (id) => playerColor(sim, id), (i, j, w, d) => this.baseAt(i, j, w, d));
    // on the map the aeroplanes fly with the rest of the traffic (MapTraffic); AirTrafficLayer is the flat map's
    this.air = this.surface ? null : new AirTrafficLayer({ lib, root: this.root, heightAt: (x, z) => this.surfaceAt(x, z) });
    if (this.surface) {
      this.mapTraffic = new MapTraffic(this.root);
      this.mapTraffic.setWorld(terrain.world);
      this.mapTraffic.smoke = this.smoke;
      this.trafficIndustry();
    }

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.hitPoint = new THREE.Vector3();
    this.frustum = new THREE.Frustum();
    this.projScreen = new THREE.Matrix4();

    this.ghost = null;
    this.ghostSlug = null;

    for (const u of sim.units) { this.units.add(u); this.vegAdd(u); }
    this.vegSync();
    const offBuild = sim.on('build', (e) => {
      this.sendPads();
      this.sendIndustryRoads();
      this.units.add(e.unit);
      this.vegAdd(e.unit);
      this.vegSync();
      this.trafficIndustry();
      for (const o of e.removedDecorations) this.decor?.remove(o);
      this.fx.burst(e.unit.size, this.units.center(e.unit.id) ?? new THREE.Vector3());
    });
    const offDestroy = sim.on('destroy', (e) => {
      const c = this.units.center(e.unit.id);
      this.units.remove(e.unit);
      this.sendIndustryRoads();
      const vb = this.vegUnits?.get(e.unit.id);
      if (vb !== undefined) { this.vegBuildings.remove(vb); this.vegUnits.delete(e.unit.id); }
      this.vegSync();
      this.trafficIndustry();
      this.owners.removed(e.unit.id);
      if (c) this.fx.burst(e.unit.size, c);
    });
    this.offSim = () => { offBuild(); offDestroy(); };

    this.applySettings();
    this.offSettings = settings.on((k) => { if (WORLD_SETTINGS.has(k)) this.applySettings(); });
    this.resize(innerWidth / uiScale(), innerHeight / uiScale());
    this.settlements?.sync(this.rig.target, this.renderDistance, true);
    this.decor?.sync(this.rig.target, this.renderDistance, true);
    this.smoke.prewarm(6, {});
    this.canvas.style.display = 'block';
  }

  // ---------- setup ----------
  makeGround() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#7fa35a'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(40,60,30,0.35)'; g.fillRect(0, 0, 64, 2); g.fillRect(0, 0, 2, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    this.groundTex = tex;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), addSnow(new THREE.MeshLambertMaterial({ map: tex })));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
  }

  applySettings() {
    const R = RENDER_METRES[settings.get('renderDistance')];
    this.renderDistance = R;
    this.camera.far = R * 1.25;
    this.camera.fov = settings.get('fov');
    this.camera.updateProjectionMatrix();
    this.rig.sensitivity = settings.get('sensitivity');
    // An even number of cells: the grid lines of the ground texture then fall on the cell borders of the buildings
    // (an odd count shifted the grid by half a cell, e.g. at MEDIUM: 219 cells).
    let cells = Math.ceil((R * 2.6) / CELL);
    cells += cells % 2;
    const size = cells * CELL;
    if (this.ground) {
      this.ground.scale.set(size, size, 1);
      this.groundTex.repeat.set(size / CELL, size / CELL);
    }
    const p = settings.get('particles');
    this.smoke.setQuality(p, WorldEffects.smokeCap(p, PARTICLE_CAP[p]));
    this.fx.setQuality(p, PARTICLE_CAP[p]);
    const sh = settings.get('shadows');
    this.atmosphere.setShadows(sh);
    this.units.setShadows(sh);
    this.decor?.sync(this.rig.target, R);   // reloads only if the render distance changed
    if (this.towns) this.towns.radius = { settlements: R * 1.15, roads: R * 1.15 };
    if (this.veg) {
      // the vegetation's quality by the render distance (NEAR is the setting of the weak machines)
      this.veg.setQuality(R <= RENDER_METRES.NEAR ? 'low' : R <= RENDER_METRES.MEDIUM ? 'medium' : 'high');
      this.veg.setViewDistance(R);
    }
    this.mapModels?.setShadows(sh);
    this.settlements?.sync(this.rig.target, R);
  }

  /**
   * The camera follows the window; the renderer itself is resized by main.js, like every canvas. w, h: logical UI
   * pixels (ui/uiScale.js), so toScreen / viewOf give positions the HUD can use directly.
   */
  resize(w, h) {
    this.width = w; this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Centres the camera on a point given in cells (a unit's centre). */
  lookAt(cell) {
    this.rig.target.set(cell.x * CELL, 0, cell.z * CELL);
    this.keepTarget();
  }

  /**
   * The camera's target stays on the ground and inside the playing area (the world is endless, the playing area is not;
   * the study's view3d.js keepInRange): dragging along the edge slides.
   */
  keepTarget() {
    const tgt = this.rig.target, A = /** @type {any} */ (this.sim.terrain)?.area;
    if (this.surface && A) {
      tgt.x = Math.min(A.i1 * CELL, Math.max(A.i0 * CELL, tgt.x));
      tgt.z = Math.min(A.j1 * CELL, Math.max(A.j0 * CELL, tgt.z));
    }
    tgt.y = this.surfaceAt(tgt.x, tgt.z);
  }

  /** The new levelled pads of the game state to the terrain's mesh workers (the ground under them drawn at their base). */
  sendPads() {
    if (!this.surface) return;
    const pads = this.sim.state.pads ?? [];
    if (pads.length <= this.padsSent) return;
    this.surface.addPads(pads.slice(this.padsSent).map(([i, j, w, d, base]) => ({ i, j, w, d, base })));
    this.padsSent = pads.length;
  }

  /**
   * The industrial roads to the drawing (TownLayer redraws them with the settlement roads) and the new links to the
   * mesh workers, so the ground beside them is cut and filled like beside the settlement roads. (A demolished
   * building's road disappears from the drawing; the ground once graded stays, as presentation.)
   */
  sendIndustryRoads() {
    if (!this.towns) return;
    this.towns.extraVersion++;
    const fresh = [];
    for (const l of this.sim.industry.links) {
      if (this.linksSent.has(l.id) || !l.cells.length) continue;
      this.linksSent.add(l.id);
      const P = l.cells, n = P.length;
      const d0 = n > 1 ? dirOf(P[1].i - P[0].i, P[1].j - P[0].j) : 0, d1 = n > 1 ? dirOf(P[n - 1].i - P[n - 2].i, P[n - 1].j - P[n - 2].j) : 0;
      const path = P.map((c) => ({ i: c.i, j: c.j, level: /** @type {any} */ (c).level ?? this.sim.terrain.levelAt(c.i, c.j), kind: 0 }));
      const link = { path, pa: { dir: (d0 + 2) % 4 }, pb: { dir: d1 } };
      let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
      for (const c of P) { i0 = Math.min(i0, c.i); j0 = Math.min(j0, c.j); i1 = Math.max(i1, c.i); j1 = Math.max(j1, c.j); }
      fresh.push(link);
      this.surface?.addRoads([link], [i0 - 3, j0 - 3, i1 + 4, j1 + 4]);
    }
    return fresh.length;
  }

  /** The industrial roads and the road ports of the industrial buildings to the traffic (the trucks drive between them). */
  trafficIndustry() {
    if (!this.mapTraffic) return;
    const ind = this.sim.industry, sites = [];
    for (const u of this.sim.units) {
      const ports = u.host ? null : ind.ports.get(u.id);
      if (ports?.length) sites.push({ port: ports[0] });
    }
    this.mapTraffic.setIndustry(ind.roads, sites, (i, j) => this.towns?.extraCorners(i, j) ?? null);
  }

  /** The aeroplanes in the air (the audio hears them pass). */
  get planes() { return this.mapTraffic?.planes ?? this.air?.planes ?? []; }

  /** A building's footprint to the vegetation's registry (attachments stand on their host). */
  vegAdd(u) {
    if (!this.vegBuildings || u.host || this.vegUnits.has(u.id)) return;
    this.vegUnits.set(u.id, this.vegBuildings.add(u.slug, u.p.i, u.p.j, u.size.w, u.size.d));
  }

  /** The cleared rectangles (state.cleared, only grows) and the industrial roads with a cell of bank each side, to the vegetation's registry. */
  vegSync() {
    if (!this.vegBuildings) return;
    const cleared = this.sim.state.cleared ?? [];
    for (; this.vegCleared < cleared.length; this.vegCleared++) {
      const [i, j, w, d] = cleared[this.vegCleared];
      this.vegBuildings.add('cleared', i, j, w, d);
    }
    for (const id of this.vegRoads) this.vegBuildings.remove(id);
    this.vegRoads = [];
    for (const k of this.sim.industry.roads.keys()) {
      const [i, j] = k.split(',').map(Number);
      this.vegRoads.push(this.vegBuildings.add('road', i - 1, j - 1, 3, 3));
    }
  }

  /** The height a footprint stands on: its levelled base on the terrain (sim/terrain/ground.js), 0 on the flat map. */
  baseAt(i, j, w, d) { return this.surface ? this.sim.ground.probe(i, j, w, d).base : 0; }

  /** Cell under the camera's target point (shown on the HUD). */
  get cameraCell() { return { x: Math.floor(this.rig.target.x / CELL), z: Math.floor(this.rig.target.z / CELL) }; }

  /** Where an attachment stands on its host (see UnitViews.slotPose). */
  slotPose(host, slot, slug) { return this.units.slotPose(host, slot, slug); }

  /**
   * The ground's height at a world point: the corner levels with the pads on them (bilinear across the cell), or the
   * water's surface over it; 0 on the flat map.
   */
  surfaceAt(x, z) {
    if (!this.surface) return 0;
    const g = this.sim.ground, fi = x / CELL, fj = z / CELL, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const h = (g.levelAt(i, j) * (1 - u) + g.levelAt(i + 1, j) * u) * (1 - v) + (g.levelAt(i, j + 1) * (1 - u) + g.levelAt(i + 1, j + 1) * u) * v;
    return Math.max(h, WATER_LIFT);
  }

  /** Roof height under a world point (buildings and vehicles only). */
  roofAt(x, z) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    let h = this.surfaceAt(x, z);
    for (const u of this.sim.occupiedBy(i, j)) h = Math.max(h, this.baseAt(u.p.i, u.p.j, u.size.w, u.size.d) + u.def.h);
    const s = this.surface ? /** @type {any} */ (this.sim.terrain).settlementAt(i, j) : null;
    if (s) h = Math.max(h, s.pad + (footprints.models[s.slug]?.h ?? 0));
    return h;
  }

  // ---------- ghost (placement preview) ----------
  setGhost(slug) {
    if (this.ghost) { this.scene.remove(this.ghost); this.ghostMat.dispose(); this.ghostPad.geometry.dispose(); this.ghost = null; }
    this.ghostSlug = slug;
    if (!slug) return;
    const proto = this.lib.get(slug);
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x7cf29c, transparent: true, opacity: 0.45, depthWrite: false });
    const g = new THREE.Group();
    for (const grp of proto.groups) g.add(new THREE.Mesh(grp.geometry, this.ghostMat));
    const def = DEF[slug];
    // Attachments show only the model (they take no cells); buildings also show their footprint.
    this.ghostPad = new THREE.Mesh(new THREE.PlaneGeometry(def.w * CELL, def.d * CELL).rotateX(-Math.PI / 2), this.ghostMat);
    this.ghostPad.position.y = 0.08;
    this.ghostPad.visible = !isAttachment(slug);
    g.add(this.ghostPad);
    g.renderOrder = 5;
    this.ghost = g;
    this.ghost.visible = false;
    this.scene.add(g);
  }

  get hasGhost() { return this.ghost !== null; }
  hideGhost() { if (this.ghost) this.ghost.visible = false; }

  /** Ghost of an attachment at a pose (its place on a host, or under the pointer). @param {'ok'|'bad'} state */
  placeGhostPose(pose, state) {
    if (!this.ghost) return;
    this.ghost.position.copy(pose.pos);
    this.ghost.rotation.y = pose.rot;
    this.ghost.visible = true;
    this.ghostMat.color.setHex(state === 'bad' ? 0xff5a5a : 0x7cf29c);
  }

  /** @param {'ok'|'bad'|'warn'} state @param {number} [r] quarter turns (the footprint pad turns with the model) */
  placeGhost(i, j, state, r = 0) {
    if (!this.ghost) return;
    this.ghost.rotation.y = yawOf(r);
    const s = footprintOf(this.ghostSlug, r);
    const c = footprintCenter(i, j, s.w, s.d);
    this.ghost.position.set(c.x, this.baseAt(i, j, s.w, s.d), c.z);
    this.ghost.visible = true;
    this.ghostMat.color.setHex(state === 'bad' ? 0xff5a5a : state === 'warn' ? 0xffc857 : 0x7cf29c);
  }

  /**
   * Pose of a building turned r quarter turns at anchor (i, j): the same place the real one will have.
   * @param {string} slug @param {number} i @param {number} j @param {number} [r]
   */
  poseAt(slug, i, j, r = 0) {
    const s = footprintOf(slug, r);
    const c = footprintCenter(i, j, s.w, s.d);
    return { pos: new THREE.Vector3(c.x, this.baseAt(i, j, s.w, s.d), c.z), rot: yawOf(r) };
  }

  // ---------- picking ----------
  /** Ground point under normalised device coordinates (the terrain's nodes, else the plane of the target), or null. */
  groundAt(ndcX, ndcY) {
    this.raycaster.setFromCamera(this.ndc.set(ndcX, ndcY), this.camera);
    if (this.surface) {
      const hit = this.raycaster.intersectObjects(this.surface.pickTargets, false)[0];
      if (hit) return hit.point.clone();
    }
    this.groundPlane.constant = -this.rig.target.y;
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, p) ? p : null;
  }

  /** Footprint anchor for a slug turned r quarter turns under the pointer. */
  anchorUnder(ndcX, ndcY, slug, r = 0) {
    const p = this.groundAt(ndcX, ndcY);
    if (!p) return null;
    const s = footprintOf(slug, r);
    return anchorAt(p.x, p.z, s.w, s.d);
  }

  /** Unit id under the pointer: meshes first, then the ground cell. */
  unitAt(ndcX, ndcY) {
    this.raycaster.setFromCamera(this.ndc.set(ndcX, ndcY), this.camera);
    const hit = this.raycaster.intersectObjects(this.units.pickTargets(), true)[0];
    if (hit) {
      if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) return hit.object.userData.batch.keyOf(hit.instanceId);
      for (let o = hit.object; o; o = o.parent) if (o.userData.unitId) return o.userData.unitId;
    }
    const p = this.groundAt(ndcX, ndcY);
    if (!p) return null;
    return this.sim.occupiedBy(Math.floor(p.x / CELL), Math.floor(p.z / CELL))[0]?.id ?? null;
  }

  /** Screen position (px) of a world point, for popups. */
  toScreen(v) {
    const p = _v1.copy(v).project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height, visible: p.z < 1 };
  }

  /**
   * Where a world point is seen from the camera, for the HUD markers. Works beyond the far plane and behind the
   * camera, where the projection alone is misleading (beyond the far plane its depth says "not visible", behind the
   * camera its x/y are mirrored).
   * @returns {{ x: number, y: number, behind: boolean, dirX: number, dirY: number, far: boolean }}
   *   x/y: projected pixel position (meaningful only when not behind); dirX/dirY: screen direction of the point
   *   (y down) taken from camera space, right both ahead and behind; far: beyond the render distance (not drawn)
   */
  viewOf(v) {
    const cs = _v1.copy(v).applyMatrix4(this.camera.matrixWorldInverse);   // camera looks down -z
    const behind = cs.z > -this.camera.near;
    const p = _v2.copy(v).project(this.camera);
    return {
      x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height,
      behind, dirX: cs.x, dirY: -cs.y, far: -cs.z > this.renderDistance,
    };
  }

  /** Distance from the camera to the nearest working instance of the given slugs (for engine sounds). */
  nearestWorking(slugs, test) { return this.units.nearestWorking(slugs, this.camera.position, test); }

  // ---------- per frame ----------
  /** @param {number} dt seconds @param {{ running: boolean }} opts */
  update(dt, { running }) {
    this.frame++;
    this.keepTarget();
    this.rig.update();
    this.camera.updateMatrixWorld();
    this.projScreen.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    const t = this.rig.target;
    this.settlements?.sync(t, this.renderDistance);
    this.decor?.sync(t, this.renderDistance);
    // Road and air traffic run on game time: they speed up with the game (1x / 2x / 5x) like the simulation.
    const gameDt = dt * this.sim.speed;
    this.traffic?.update(gameDt, { running, target: t, renderDistance: this.renderDistance });
    this.air?.update(gameDt, { running, target: t, renderDistance: this.renderDistance });
    this.mapTraffic?.update(gameDt, t, this.renderDistance);

    // Ground follows the camera in whole cells so the grid stays put.
    this.ground?.position.set(Math.round(t.x / CELL) * CELL, 0, Math.round(t.z / CELL) * CELL);
    this.surface?.update(this.camera.position, t, this.renderDistance);
    this.towns?.update(t);
    this.mapModels?.update(t, this.renderDistance);
    if (this.veg) {
      this.veg.setWinter(this.fx.snowCover);
      this.veg.update(this.camera.position);
    }

    const view = { frustum: this.frustum, camPos: this.camera.position, farDistance: this.renderDistance };
    this.pending.update();
    this.units.update(dt, { running, frustum: this.frustum, camPos: this.camera.position, renderDistance: this.renderDistance, frame: this.frame });
    if (running) {
      this.smoke.setScale(this.height * uiScale(), this.camera.fov);
      this.smoke.update(Math.min(dt, 0.1), view);
      this.fx.setScale(this.height * uiScale(), this.camera.fov);
    }
    this.fx.update(Math.min(dt, 0.1), view, running);
    snowUniform.value = this.fx.snowCover;

    this.atmosphere.update(dt, {
      target: t,
      // animated parts move: their shadows are redrawn every 6th frame while the game runs
      animate: running && this.frame % 6 === 0 && this.units.hasAnimated,
      fogTarget: this.sim.fogLevel(),
      renderDistance: this.renderDistance,
      cameraDistance: this.camera.position.distanceTo(t),
      darken: this.fx?.darken ?? 0,
      flash: this.fx?.flash ?? 0,
    });

    this.units.updateBounds();
    this.decor?.updateBounds();
    this.settlements?.updateBounds();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  get stats() {
    const r = this.renderer.info.render;
    return { calls: r.calls, triangles: r.triangles, particles: this.smoke.cap };
  }

  dispose() {
    snowUniform.value = 0;
    this.offSim?.();
    this.offSettings?.();
    this.units.dispose();
    this.pending.dispose();
    this.owners.dispose();
    this.decor?.dispose();
    this.settlements?.dispose();
    this.traffic?.dispose();
    this.air?.dispose();
    this.mapTraffic?.dispose();
    this.setGhost(null);
    this.smoke.dispose();
    this.fx.dispose();
    this.atmosphere.dispose();
    this.mapModels?.dispose();
    this.veg?.dispose();
    this.towns?.dispose();
    this.surface?.dispose();
    if (this.ground) {
      this.ground.geometry.dispose();
      /** @type {THREE.Material} */ (this.ground.material).dispose();
      this.groundTex.dispose();
    }
    // The renderer (and its WebGL context) stays for the next session; only this session's cached lists go.
    this.renderer.renderLists.dispose();
    this.canvas.style.display = 'none';
    this.scene.clear();
  }
}
