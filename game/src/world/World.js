// The Three.js world (bottom canvas). Owns its renderer, scene, camera, instanced buildings, decorations,
// animated instances, smoke, shadows and fog. It only shows the simulation; it never changes it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DEF } from '../config/buildings.js';
import { CHUNK } from '../sim/decor.js';
import { CELL, footprintCenter, anchorAt } from './grid.js';
import { InstancedBatch } from './InstancedBatch.js';
import { CameraRig } from './CameraRig.js';
import { SmokeSystem } from '../fx/SmokeSystem.js';
import { WorldEffects } from '../fx/WorldEffects.js';
import { HOST_SLOTS, isAttachment } from '../config/attachments.js';
import { isSmokeNode, readEmitterParams } from '../assets/ModelLibrary.js';
import { settings, PARTICLE_CAP, RENDER_METRES } from '../state/settingsStore.js';

const SKY = new THREE.Color(0xa9cbe6);
const SMOG = new THREE.Color(0x8a8170);
const SUN_INTENSITY = 2;
const FOG_TIME_CONSTANT = 3;   // seconds (javaslat)
/** Decorations within this many chunks of the camera target use the full model, further ones a cheap box. */
const DECOR_NEAR_CHUNKS = 1;
/** Far stand-ins for decorations (a few hundred triangles): tile + simple trees, bushes or water. */
const DECOR_PROXY = {
  forest: { trees: 9, height: 6, colors: [0x2f6b3a, 0x3e7d3a, 0xd9893b] },
  'tree-field': { trees: 5, height: 4.2, colors: [0x3e7d3a, 0x5c9a45, 0xd9a13b] },
  'bush-field': { bushes: 4 },
  lake: { water: true },
};

export class World {
  /**
   * @param {HTMLElement} host
   * @param {import('../assets/ModelLibrary.js').ModelLibrary} lib
   * @param {import('../sim/simulation.js').Simulation} sim
   */
  constructor(host, lib, sim) {
    this.lib = lib;
    this.sim = sim;
    // No MSAA on the world canvas: on an integrated GPU at 1080p it costs more than the 30 fps budget allows
    // (measured; spec/lighting-shadows-particles.md: antialias is decided by measurement). ?aa=1 turns it on for comparison.
    this.renderer = new THREE.WebGLRenderer({ antialias: /[?&]aa=1/.test(location.search), powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);   // pixel ratio is capped at 1 (spec/tech-stack.md#teljesítmény)
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'layer world-layer';
    host.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.scene.background = SKY.clone();
    this.scene.fog = new THREE.FogExp2(SKY.getHex(), 0.001);
    this.camera = new THREE.PerspectiveCamera(settings.get('fov'), 1, 1, 1000);
    this.rig = new CameraRig(this.camera, (x, z) => this.roofAt(x, z));

    this.hemi = new THREE.HemisphereLight(0xdff1ff, 0x59606b, 1.5);
    this.sun = new THREE.DirectionalLight(0xffffff, SUN_INTENSITY);
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.6;
    const sc = this.sun.shadow.camera;
    sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 1; sc.far = 400;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.shadowAnchor = new THREE.Vector3(1e9, 0, 0);

    this.makeGround();
    this.makeBlobs();

    this.root = new THREE.Group();
    this.scene.add(this.root);
    /** @type {Map<string, InstancedBatch>} */
    this.batches = new Map();
    /** @type {Map<string, InstancedBatch>} */
    this.decorBatches = new Map();
    /** @type {Map<string, InstancedBatch>} far stand-ins */
    this.proxyBatches = new Map();
    /** chunk key -> 'near' | 'far' */
    this.chunkLod = new Map();
    /** unit id -> { obj?, mixer?, emitters: [] , skip } */
    this.views = new Map();
    this.frame = 0;

    this.smoke = new SmokeSystem(4000);
    this.scene.add(this.smoke.points);
    // Extras from the HIGH particle level: flame, sparks, dust, leaves, mist, weather (fx/extras.js).
    this.fx = new WorldEffects(this.scene, () => this.rig.target, () => this.camera.position);

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.frustum = new THREE.Frustum();
    this.projScreen = new THREE.Matrix4();
    this.fogShown = sim.fogLevel();

    this.ghost = null;
    this.ghostSlug = null;

    for (const u of sim.units) this.addUnit(u);
    this.offSim = sim.on((e) => {
      if (e.type === 'build') {
        this.addUnit(e.unit);
        for (const o of e.removedDecorations) this.decorRemove(o);
        this.fx.burst(e.unit.def, this.views.get(e.unit.id)?.center ?? new THREE.Vector3());
      }
      if (e.type === 'destroy') {
        const c = this.views.get(e.unit.id)?.center;
        this.removeUnit(e.unit);
        if (c) this.fx.burst(e.unit.def, c);
      }
    });

    this.applySettings();
    this.offSettings = settings.on(() => this.applySettings());
    this.resize(innerWidth, innerHeight);
    this.syncDecor(true);
    this.smoke.prewarm(6, {});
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
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ map: tex }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
  }

  makeBlobs() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.blobMat = mat;
    this.blobs = new InstancedBatch([{ geometry: geo, material: mat }], this.scene, 'blob');
    this.blobGeo = geo;
  }

  applySettings() {
    const R = RENDER_METRES[settings.get('renderDistance')];
    this.renderDistance = R;
    this.camera.far = R * 1.25;
    this.camera.fov = settings.get('fov');
    this.camera.updateProjectionMatrix();
    this.rig.sensitivity = settings.get('sensitivity');
    const size = Math.ceil((R * 2.6) / CELL) * CELL;
    this.ground.scale.set(size, size, 1);
    this.groundTex.repeat.set(size / CELL, size / CELL);
    const p = settings.get('particles');
    this.smoke.setQuality(p, WorldEffects.smokeCap(p, PARTICLE_CAP[p]));
    this.fx.setQuality(p, PARTICLE_CAP[p]);
    const sh = settings.get('shadows');
    this.sun.castShadow = sh === 'MEDIUM';
    for (const b of this.batches.values()) b.setCastShadow(sh === 'MEDIUM');
    for (const v of this.views.values()) v.obj?.traverse((o) => { if (o.isMesh) o.castShadow = sh === 'MEDIUM'; });
    for (const m of this.blobs.meshes) m.visible = sh === 'LOW';
    this.shadowAnchor.set(1e9, 0, 0);
    this.syncDecor(true);
  }

  resize(w, h) {
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- buildings ----------
  batchFor(slug, map, kind) {
    let b = map.get(slug);
    if (!b) {
      b = new InstancedBatch(this.lib.get(slug).groups, this.root, kind);
      b.setCastShadow(settings.get('shadows') === 'MEDIUM' && kind === 'building');
      map.set(slug, b);
    }
    return b;
  }

  /**
   * Where an attachment stands on its host: world position and yaw (config/attachments.js).
   * @returns {{ pos: THREE.Vector3, rot: number }}
   */
  slotPose(host, slot, slug) {
    const hc = footprintCenter(host.p.i, host.p.j, host.def.w, host.def.d);
    const len = this.lib.get(slug)?.box.getSize(new THREE.Vector3()).z ?? 0;
    const z = slot.z ?? (slot.rearZ !== undefined ? slot.rearZ + len / 2 : slot.frontZ - len / 2);
    return { pos: new THREE.Vector3(hc.x + slot.x, 0, hc.z + z), rot: slot.rot ?? 0 };
  }

  addUnit(u) {
    const proto = this.lib.get(u.p.slug);
    if (!proto) return;
    const c = footprintCenter(u.p.i, u.p.j, u.def.w, u.def.d);
    const view = { unit: u, center: new THREE.Vector3(c.x, 0, c.z), rot: 0, emitters: [], flares: [], obj: null, mixer: null, acc: 0 };
    // An excavator or vehicle stands on its place on the host building.
    const slot = u.host && (HOST_SLOTS[u.host.p.slug] ?? []).find((s) => s.id === u.p.slot);
    if (slot) { const pose = this.slotPose(u.host, slot, u.p.slug); view.center.copy(pose.pos); view.rot = pose.rot; }
    if (proto.clips.length) {
      // Animated in its study -> animated here (spec/animations.md): its own clone and mixer, first clip looping.
      const obj = this.lib.cloneScene(u.p.slug);
      obj.position.copy(view.center);
      obj.rotation.y = view.rot;
      obj.userData.unitId = u.id;
      obj.traverse((o) => { if (o.isMesh) o.castShadow = settings.get('shadows') === 'MEDIUM'; });
      this.root.add(obj);
      view.obj = obj;
      view.mixer = new THREE.AnimationMixer(obj);
      view.mixer.clipAction(proto.clips[0]).play();
      obj.updateMatrixWorld(true);
      obj.traverse((o) => {
        if (!isSmokeNode(o)) return;
        view.emitters.push(this.smoke.add({ getPos: (out) => o.getWorldPosition(out), params: readEmitterParams(o.userData) }));
        if (/flare/i.test(o.name)) view.flares.push((out) => o.getWorldPosition(out));
      });
    } else {
      const q = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, view.rot);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(view.center.x, 0, view.center.z), q, new THREE.Vector3(1, 1, 1));
      this.batchFor(u.p.slug, this.batches, 'building').add(u.id, m);
      for (const e of proto.emitters) {
        const p = e.local.clone().applyQuaternion(q).add(view.center);
        view.emitters.push(this.smoke.add({ getPos: (out) => out.copy(p), params: e.params }));
        if (/flare/i.test(e.name)) view.flares.push((out) => out.copy(p));
      }
    }
    if (!slot) {   // attachments sit inside the host's soft shadow
      const blob = new THREE.Matrix4().compose(new THREE.Vector3(view.center.x, 0.05, view.center.z), new THREE.Quaternion(),
        new THREE.Vector3(u.def.w * CELL * 1.3, 1, u.def.d * CELL * 1.3));
      this.blobs.add(u.id, blob);
    }
    this.views.set(u.id, view);
    this.fx.addUnit(u, view.center, view.flares);
    this.shadowAnchor.set(1e9, 0, 0);
  }

  removeUnit(u) {
    const view = this.views.get(u.id);
    if (!view) return;
    for (const e of view.emitters) this.smoke.remove(e);   // a destroyed instance's outlets stop
    this.fx.removeUnit(u);
    if (view.obj) {
      view.mixer.stopAllAction();
      this.root.remove(view.obj);
    } else {
      this.batches.get(u.p.slug)?.remove(u.id);
    }
    this.blobs.remove(u.id);
    this.views.delete(u.id);
    this.shadowAnchor.set(1e9, 0, 0);
  }

  /** Roof height under a world point (buildings and vehicles only). */
  roofAt(x, z) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    let h = 0;
    for (const u of this.sim.occupiedBy(i, j)) h = Math.max(h, u.def.h);
    return h;
  }

  // ---------- decorations ----------
  proxyBatch(slug) {
    let b = this.proxyBatches.get(slug);
    if (!b) {
      const material = new THREE.MeshLambertMaterial({ vertexColors: true });
      b = new InstancedBatch([{ geometry: proxyGeometry(DEF[slug], DECOR_PROXY[slug] ?? {}), material }], this.root, 'decoration');
      this.proxyBatches.set(slug, b);
    }
    return b;
  }

  decorRemove(o) {
    this.fx.removeDecor(o.id);
    this.decorBatches.get(o.slug)?.remove(o.id);
    this.proxyBatches.get(o.slug)?.remove(o.id);
  }

  /** Loads decorations around the camera target: full models nearby, boxes further out, nothing beyond the render distance. */
  syncDecor(force = false) {
    const t = this.rig.target;
    const cs = CHUNK * CELL;
    const cx = Math.floor(t.x / cs), cz = Math.floor(t.z / cs);
    if (!force && cx === this.lastChunkX && cz === this.lastChunkZ) return;
    this.lastChunkX = cx; this.lastChunkZ = cz;
    const r = Math.ceil(this.renderDistance / cs);
    const want = new Map();
    for (let x = cx - r; x <= cx + r; x++) {
      for (let z = cz - r; z <= cz + r; z++) {
        want.set(`${x},${z}`, Math.max(Math.abs(x - cx), Math.abs(z - cz)) <= DECOR_NEAR_CHUNKS ? 'near' : 'far');
      }
    }
    for (const [key, lod] of this.chunkLod) {
      if (want.get(key) === lod) continue;
      const [x, z] = key.split(',').map(Number);
      for (const o of this.sim.decor.chunk(x, z)) this.decorRemove(o);
      this.chunkLod.delete(key);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (const [key, lod] of want) {
      if (this.chunkLod.has(key)) continue;
      const [x, z] = key.split(',').map(Number);
      for (const o of this.sim.decor.chunk(x, z)) {
        if (this.sim.cleared.has(o.id) || !this.lib.get(o.slug)) continue;
        const c = footprintCenter(o.i, o.j, o.w, o.d);
        const turns = o.w === o.d ? (o.i * 7 + o.j * 13) & 3 : ((o.i + o.j) & 1) * 2;
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, turns * Math.PI / 2);
        m.compose(p.set(c.x, 0, c.z), q, s);
        (lod === 'near' ? this.batchFor(o.slug, this.decorBatches, 'decoration') : this.proxyBatch(o.slug)).add(o.id, m);
        if (lod === 'near') this.fx.addDecor(o, p, DEF[o.slug].h);   // leaves, pollen, mist only near the camera
      }
      this.chunkLod.set(key, lod);
    }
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

  /** Ghost of an attachment at a pose (its place on a host, or under the pointer). @param {'ok'|'bad'} state */
  placeGhostPose(pose, state) {
    if (!this.ghost) return;
    this.ghost.position.copy(pose.pos);
    this.ghost.rotation.y = pose.rot;
    this.ghost.visible = true;
    this.ghostMat.color.setHex(state === 'bad' ? 0xff5a5a : 0x7cf29c);
  }

  /** @param {'ok'|'bad'|'warn'} state */
  placeGhost(i, j, state) {
    if (this.ghost) this.ghost.rotation.y = 0;
    if (!this.ghost) return;
    const def = DEF[this.ghostSlug];
    const c = footprintCenter(i, j, def.w, def.d);
    this.ghost.position.set(c.x, 0, c.z);
    this.ghost.visible = true;
    this.ghostMat.color.setHex(state === 'bad' ? 0xff5a5a : state === 'warn' ? 0xffc857 : 0x7cf29c);
  }

  // ---------- picking ----------
  /** Ground point under normalised device coordinates, or null. */
  groundAt(ndcX, ndcY) {
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, p) ? p : null;
  }

  /** Footprint anchor for a slug under the pointer. */
  anchorUnder(ndcX, ndcY, slug) {
    const p = this.groundAt(ndcX, ndcY);
    if (!p) return null;
    const def = DEF[slug];
    return anchorAt(p.x, p.z, def.w, def.d);
  }

  /** Unit id under the pointer: meshes first, then the ground cell. */
  unitAt(ndcX, ndcY) {
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const targets = [];
    for (const b of this.batches.values()) targets.push(...b.meshes);
    for (const v of this.views.values()) if (v.obj) targets.push(v.obj);
    const hit = this.raycaster.intersectObjects(targets, true)[0];
    if (hit) {
      if (hit.object.isInstancedMesh && hit.instanceId !== undefined) return hit.object.userData.batch.keyOf(hit.instanceId);
      for (let o = hit.object; o; o = o.parent) if (o.userData.unitId) return o.userData.unitId;
    }
    const p = this.groundAt(ndcX, ndcY);
    if (!p) return null;
    return this.sim.occupiedBy(Math.floor(p.x / CELL), Math.floor(p.z / CELL))[0]?.id ?? null;
  }

  /** Screen position (px) of a world point, for popups. */
  toScreen(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height, visible: p.z < 1 };
  }

  /** Distance from the camera target to the nearest working instance of the given slugs (for engine sounds). */
  nearestWorking(slugs, test = (u) => u.ratio > 0) {
    let best = Infinity, ratio = 0;
    for (const v of this.views.values()) {
      if (!slugs.includes(v.unit.p.slug) || !test(v.unit)) continue;
      const d = v.center.distanceTo(this.camera.position);
      if (d < best) { best = d; ratio = v.unit.ratio; }
    }
    return { distance: best, ratio };
  }

  // ---------- per frame ----------
  /** @param {number} dt seconds @param {{ running: boolean }} opts */
  update(dt, { running }) {
    this.frame++;
    this.rig.update();
    this.camera.updateMatrixWorld();
    this.projScreen.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    this.syncDecor();

    // Ground follows the camera in whole cells so the grid stays put.
    const t = this.rig.target;
    this.ground.position.set(Math.round(t.x / CELL) * CELL, 0, Math.round(t.z / CELL) * CELL);

    // Shadows (MEDIUM): one sun shadow map around the camera, redrawn only when needed.
    this.sun.position.set(t.x + 60, 120, t.z + 45);
    this.sun.target.position.set(t.x, 0, t.z);
    if (this.sun.castShadow && this.shadowAnchor.distanceTo(t) > 20) {
      this.shadowAnchor.copy(t);
      this.sun.target.updateMatrixWorld();
      this.renderer.shadowMap.needsUpdate = true;
    }
    const animatedShadows = this.sun.castShadow && running && this.frame % 6 === 0 && [...this.views.values()].some((v) => v.obj);
    if (animatedShadows) this.renderer.shadowMap.needsUpdate = true;

    // Animations follow the production ratio; off-screen ones are skipped, far ones updated less often.
    for (const v of this.views.values()) {
      if (!v.mixer) continue;
      v.acc += running ? dt * v.unit.ratio : 0;
      const far = v.center.distanceTo(this.camera.position) > this.renderDistance * 0.5;
      const visible = this.frustum.containsPoint(v.center) || v.center.distanceTo(this.camera.position) < 60;
      if (!visible || (far && this.frame % 3 !== 0)) continue;
      v.mixer.update(v.acc);
      v.acc = 0;
    }

    // Smoke: stopped buildings smoke fainter, scrubbed ones less and lighter (spec/lighting-shadows-particles.md).
    for (const v of this.views.values()) {
      const u = v.unit;
      const stopped = u.ratio <= 0;
      for (const e of v.emitters) {
        e.rateMul = (stopped ? 0.5 : 1) * (1 - 0.5 * u.scrub);
        e.alphaMul = stopped ? 0.5 : 1;
        e.whiten = 0.5 * u.scrub;
      }
    }
    if (running) {
      const view = { frustum: this.frustum, camPos: this.camera.position, farDistance: this.renderDistance };
      this.smoke.setScale(this.height, this.camera.fov);
      this.smoke.update(Math.min(dt, 0.1), view);
      this.fx.setScale(this.height, this.camera.fov);
    }
    this.fx.update(Math.min(dt, 0.1), { frustum: this.frustum, camPos: this.camera.position, farDistance: this.renderDistance }, running);

    // Emission fog: follows the last 5 game days, eased with a 3 s time constant.
    const target = this.sim.fogLevel();
    this.fogShown += (target - this.fogShown) * (1 - Math.exp(-dt / FOG_TIME_CONSTANT));
    this.applyFog(this.fogShown);

    for (const b of this.batches.values()) b.updateBounds();
    for (const b of this.decorBatches.values()) b.updateBounds();
    for (const b of this.proxyBatches.values()) b.updateBounds();
    this.blobs.updateBounds();
  }

  /** f = 0..1 (spec/lighting-shadows-particles.md#kibocsátás-és-köd-javaslat). */
  applyFog(f) {
    const R = this.renderDistance;
    const D = this.camera.position.distanceTo(this.rig.target);
    const base = 0.3 / R;
    // At full fog the render-distance edge is at most 85% covered and the camera target at least 70% visible.
    const max = Math.min(1.377 / R, 0.597 / Math.max(D, 1));
    const density = base + f * Math.max(0, max - base);
    const col = SKY.clone().lerp(SMOG, f * 0.85);
    const sky = SKY.clone().lerp(new THREE.Color(0xb8b2a6), f * 0.5);
    this.scene.fog.color.copy(col);
    this.scene.fog.density = density;
    this.scene.background.copy(sky).lerp(col, 0.35);
    // Rain or snow (extras) darkens the light a little on top of the emission fog.
    const wd = this.fx?.darken ?? 0;
    if (wd) this.scene.background.lerp(new THREE.Color(0x8d969e), wd * 2);
    this.sun.intensity = SUN_INTENSITY * (1 - 0.3 * f) * (1 - wd);
    this.hemi.intensity = 1.5 * (1 - 0.15 * f) * (1 - wd * 0.5);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  get stats() {
    const r = this.renderer.info.render;
    return { calls: r.calls, triangles: r.triangles, particles: this.smoke.cap };
  }

  dispose() {
    this.offSim?.();
    this.offSettings?.();
    for (const b of [...this.batches.values(), ...this.decorBatches.values()]) b.dispose();
    for (const b of this.proxyBatches.values()) { b.groups[0].geometry.dispose(); b.groups[0].material.dispose(); b.dispose(); }
    this.blobs.dispose();
    this.blobGeo.dispose();
    this.blobMat.map.dispose();
    this.blobMat.dispose();
    for (const v of this.views.values()) v.mixer?.stopAllAction();
    this.setGhost(null);
    this.smoke.dispose();
    this.fx.dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.groundTex.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}

/** Builds a low-poly stand-in with vertex colours, deterministic per decoration type. */
function proxyGeometry(def, cfg) {
  const W = def.w * CELL, D = def.d * CELL;
  const parts = [];
  const paint = (g, hex) => {
    g = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(hex);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    parts.push(g);
  };
  paint(new THREE.BoxGeometry(W * 0.96, 0.25, D * 0.96).translate(0, 0.125, 0), 0x8fb86a);
  let seed = def.w * 31 + def.d * 17 + (cfg.trees ?? 0) * 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed % 1000) / 1000; };
  if (cfg.water) paint(new THREE.BoxGeometry(W * 0.62, 0.3, D * 0.5).translate(0, 0.16, 0), 0x4f8fc0);
  for (let k = 0; k < (cfg.trees ?? 0); k++) {
    const h = cfg.height * (0.7 + rnd() * 0.5), r = h * 0.28;
    const x = (rnd() - 0.5) * W * 0.8, z = (rnd() - 0.5) * D * 0.8;
    paint(new THREE.ConeGeometry(r, h, 6).translate(x, 0.25 + h / 2, z), cfg.colors[Math.floor(rnd() * cfg.colors.length)]);
  }
  for (let k = 0; k < (cfg.bushes ?? 0); k++) {
    const r = 0.5 + rnd() * 0.4;
    paint(new THREE.IcosahedronGeometry(r, 0).translate((rnd() - 0.5) * W * 0.7, 0.25 + r * 0.6, (rnd() - 0.5) * D * 0.7), 0x5c9a45);
  }
  const g = mergeGeometries(parts, false);
  g.computeVertexNormals();
  return g;
}
