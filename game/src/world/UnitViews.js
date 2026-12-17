// @ts-check
// How the placed buildings look in the world: instanced static models, animated clones with their own
// mixer, smoke outlets, flame markers and the soft blob shadows. Owned by World; follows the Simulation's
// units (add/remove on its build/destroy events) and never changes them.
import * as THREE from 'three';
import { CELL, footprintCenter } from './grid.js';
import { yawOf } from '../config/buildings.js';
import { InstancedBatch } from './InstancedBatch.js';
import { HOST_SLOTS } from '../config/attachments.js';
import { isSmokeNode, readEmitterParams } from '../assets/ModelLibrary.js';

/**
 * @typedef {object} UnitView
 * @property {import('../sim/simulation.js').Simulation['units'][number]} unit
 * @property {THREE.Vector3} center
 * @property {number} rot
 * @property {any[]} emitters   smoke emitters (SmokeSystem handles)
 * @property {((out: THREE.Vector3) => THREE.Vector3)[]} flares
 * @property {THREE.Object3D | null} obj      animated clone (null: instanced)
 * @property {THREE.AnimationMixer | null} mixer
 * @property {number} acc       animation time not yet applied
 */

export class UnitViews {
  /**
   * @param {{ lib: import('../assets/ModelLibrary.js').ModelLibrary, scene: THREE.Scene, root: THREE.Group,
   *   smoke: import('../fx/SmokeSystem.js').SmokeSystem, fx: import('../fx/WorldEffects.js').WorldEffects,
   *   onChanged: () => void, baseAt: (i: number, j: number, w: number, d: number) => number }} ctx onChanged: the ground
   *   changed (shadow map redraw); baseAt: the height a footprint stands on (its levelled base on the terrain)
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.lib = ctx.lib;
    /** @type {Map<string, InstancedBatch>} slug -> static building instances */
    this.batches = new Map();
    /** @type {Map<number, UnitView>} unit id -> view */
    this.views = new Map();
    this.castShadow = false;
    /** views with an animated clone */
    this.animated = 0;
    this.makeBlobs();
  }

  makeBlobs() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    this.blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.blobMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.blobs = new InstancedBatch([{ geometry: this.blobGeo, material: this.blobMat }], this.ctx.scene, 'blob');
  }

  /** MEDIUM: real shadows from the models; LOW: blob shadows; OFF: none. */
  setShadows(level) {
    this.castShadow = level === 'MEDIUM';
    for (const b of this.batches.values()) b.setCastShadow(this.castShadow);
    for (const v of this.views.values()) v.obj?.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = this.castShadow; });
    this.blobs.setVisible(level === 'LOW');
  }

  batchFor(slug) {
    let b = this.batches.get(slug);
    if (!b) {
      b = new InstancedBatch(this.lib.get(slug).groups, this.ctx.root, 'building');
      b.setCastShadow(this.castShadow);
      this.batches.set(slug, b);
    }
    return b;
  }

  /**
   * Where an attachment stands on its host: world position and yaw (config/attachments.js).
   * @returns {{ pos: THREE.Vector3, rot: number }}
   */
  slotPose(host, slot, slug) {
    const hs = host.size;
    const hc = footprintCenter(host.p.i, host.p.j, hs.w, hs.d);
    const len = this.lib.get(slug)?.box.getSize(new THREE.Vector3()).z ?? 0;
    const z = slot.z ?? (slot.rearZ !== undefined ? slot.rearZ + len / 2 : slot.frontZ - len / 2);
    // The place is given in the unturned host's space: it turns with the host.
    const yaw = yawOf(host.rot);
    const off = new THREE.Vector3(slot.x, 0, z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    return { pos: new THREE.Vector3(hc.x + off.x, this.ctx.baseAt(host.p.i, host.p.j, hs.w, hs.d), hc.z + off.z), rot: (slot.rot ?? 0) + yaw };
  }

  center(id) { return this.views.get(id)?.center ?? null; }
  get hasAnimated() { return this.animated > 0; }

  add(u) {
    const proto = this.lib.get(u.slug);
    if (!proto) return;
    const { smoke, fx } = this.ctx;
    const size = u.size;
    const c = footprintCenter(u.p.i, u.p.j, size.w, size.d);
    /** @type {UnitView} */
    const view = { unit: u, center: new THREE.Vector3(c.x, this.ctx.baseAt(u.p.i, u.p.j, size.w, size.d), c.z), rot: yawOf(u.rot), emitters: [], flares: [], obj: null, mixer: null, acc: 0 };
    // An excavator or vehicle stands on its place on the host building.
    const slot = u.host && (HOST_SLOTS[u.host.slug] ?? []).find((s) => s.id === u.p.slot);
    if (slot) { const pose = this.slotPose(u.host, slot, u.slug); view.center.copy(pose.pos); view.rot = pose.rot; }
    if (proto.clips.length) {
      // Animated in its study -> animated here (spec/animations.md): its own clone and mixer, first clip looping.
      const obj = this.lib.cloneScene(u.slug);
      obj.position.copy(view.center);
      obj.rotation.y = view.rot;
      obj.userData.unitId = u.id;
      obj.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = this.castShadow; });
      this.ctx.root.add(obj);
      view.obj = obj;
      view.mixer = new THREE.AnimationMixer(obj);
      view.mixer.clipAction(proto.clips[0]).play();
      this.animated++;
      obj.updateMatrixWorld(true);
      obj.traverse((o) => {
        if (!isSmokeNode(o)) return;
        view.emitters.push(smoke.add({ getPos: (out) => o.getWorldPosition(out), params: readEmitterParams(o.userData) }));
        if (/flare/i.test(o.name)) view.flares.push((out) => o.getWorldPosition(out));
      });
    } else {
      const q = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, view.rot);
      const m = new THREE.Matrix4().compose(view.center.clone(), q, new THREE.Vector3(1, 1, 1));
      this.batchFor(u.slug).add(u.id, m);
      for (const e of proto.emitters) {
        const p = e.local.clone().applyQuaternion(q).add(view.center);
        view.emitters.push(smoke.add({ getPos: (out) => out.copy(p), params: e.params }));
        if (/flare/i.test(e.name)) view.flares.push((out) => out.copy(p));
      }
    }
    if (!slot) {   // attachments sit inside the host's soft shadow
      const blob = new THREE.Matrix4().compose(new THREE.Vector3(view.center.x, view.center.y + 0.05, view.center.z), new THREE.Quaternion(),
        new THREE.Vector3(size.w * CELL * 1.3, 1, size.d * CELL * 1.3));
      this.blobs.add(u.id, blob);
    }
    this.views.set(u.id, view);
    fx.addUnit(u, view.center, view.flares, view.rot);
    this.ctx.onChanged();
  }

  remove(u) {
    const view = this.views.get(u.id);
    if (!view) return;
    for (const e of view.emitters) this.ctx.smoke.remove(e);   // a destroyed instance's outlets stop
    this.ctx.fx.removeUnit(u);
    if (view.obj) {
      this.dropAnimated(view);
    } else {
      const b = this.batches.get(u.slug);
      b?.remove(u.id);
      // the last instance of a model is gone: free its batch (a new building of the kind makes a new one)
      if (b && b.count === 0) { b.dispose(); this.batches.delete(u.slug); }
    }
    this.blobs.remove(u.id);
    this.views.delete(u.id);
    this.ctx.onChanged();
  }

  /**
   * Animations follow the production ratio; off-screen ones are skipped, far ones updated less often.
   * Smoke: stopped buildings smoke fainter, scrubbed ones less and lighter (spec/lighting-shadows-particles.md).
   * @param {{ running: boolean, frustum: THREE.Frustum, camPos: THREE.Vector3, renderDistance: number, frame: number }} o
   */
  update(dt, o) {
    for (const v of this.views.values()) {
      const u = v.unit;
      if (v.mixer) {
        v.acc += o.running ? dt * u.ratio : 0;
        const d = v.center.distanceTo(o.camPos);
        const visible = o.frustum.containsPoint(v.center) || d < 60;
        if (visible && !(d > o.renderDistance * 0.5 && o.frame % 3 !== 0)) { v.mixer.update(v.acc); v.acc = 0; }
      }
      const stopped = u.ratio <= 0;
      for (const e of v.emitters) {
        // A stopped building smokes faintly (it is still warm); one switched off by the player not at all.
        e.rateMul = u.off ? 0 : (stopped ? 0.5 : 1) * (1 - 0.5 * u.smogScrub);
        e.alphaMul = stopped ? 0.5 : 1;
        e.whiten = 0.5 * u.smogScrub;
      }
    }
  }

  updateBounds() {
    for (const b of this.batches.values()) b.updateBounds();
    this.blobs.updateBounds();
  }

  /** Objects a pointer ray can hit (instanced meshes and animated clones). */
  pickTargets() {
    const targets = [];
    for (const b of this.batches.values()) targets.push(...b.meshes);
    for (const v of this.views.values()) if (v.obj) targets.push(v.obj);
    return targets;
  }

  /** Distance from a point to the nearest working instance of the given slugs (for engine sounds). */
  nearestWorking(slugs, from, test = (u) => u.ratio > 0) {
    let best = Infinity, ratio = 0;
    for (const v of this.views.values()) {
      if (!slugs.includes(v.unit.slug) || !test(v.unit)) continue;
      const d = v.center.distanceTo(from);
      if (d < best) { best = d; ratio = v.unit.ratio; }
    }
    return { distance: best, ratio };
  }

  /**
   * Stops and removes an animated clone. Its geometry and materials are shared with the ModelLibrary, but its skeletons
   * are its own: their bone textures stay on the GPU until disposed.
   */
  dropAnimated(view) {
    view.mixer.stopAllAction();
    view.mixer.uncacheRoot(view.obj);
    view.obj.traverse((o) => /** @type {any} */ (o).skeleton?.dispose());
    this.ctx.root.remove(view.obj);
    this.animated--;
    view.obj = null;
    view.mixer = null;
  }

  dispose() {
    for (const b of this.batches.values()) b.dispose();
    for (const v of this.views.values()) if (v.obj) this.dropAnimated(v);
    this.views.clear();
    this.blobs.dispose();
    this.blobGeo.dispose();
    this.blobMat.map.dispose();
    this.blobMat.dispose();
  }
}
