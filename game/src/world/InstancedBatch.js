// @ts-check
// One InstancedMesh per merged material group of a model; instances are added and removed by key.
import * as THREE from 'three';

/** Smallest capacity; below it a batch does not shrink. */
const MIN_CAPACITY = 8;

export class InstancedBatch {
  /**
   * @param {{geometry: THREE.BufferGeometry, material: THREE.Material}[]} groups
   * @param {THREE.Object3D} parent
   * @param {string} kind  'building' | 'decoration' (picking ignores decorations)
   */
  constructor(groups, parent, kind) {
    // The snow cover comes with the materials (ModelLibrary patches its merged materials once, world/snow.js).
    this.groups = groups;
    this.parent = parent;
    this.kind = kind;
    this.capacity = 0;
    this.count = 0;
    /** @type {any[]} index -> key */
    this.keys = [];
    /** @type {Map<any, number>} key -> index */
    this.index = new Map();
    this.matrices = new Float32Array(0);
    this.meshes = [];
    this.castShadow = false;
    this.visible = true;
    this.dirtyBounds = false;
    this.resize(MIN_CAPACITY);
  }

  /** Doubles the capacity (at least to min). */
  grow(min) { this.resize(Math.max(min, this.capacity * 2)); }

  /**
   * New instanced meshes of capacity cap (at least the current count); the old ones are freed. Used to grow, and to
   * shrink after most instances left, so a batch does not keep its peak GPU buffer for the rest of the session.
   */
  resize(cap) {
    cap = Math.max(cap, this.count, MIN_CAPACITY);
    const m = new Float32Array(cap * 16);
    m.set(this.matrices.subarray(0, Math.min(this.matrices.length, cap * 16)));
    this.matrices = m;
    for (const mesh of this.meshes) { this.parent.remove(mesh); mesh.dispose(); }
    this.meshes = this.groups.map(({ geometry, material }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, cap);
      mesh.instanceMatrix.array.set(m.subarray(0, mesh.instanceMatrix.array.length));
      mesh.count = this.count;
      mesh.castShadow = this.castShadow;
      mesh.visible = this.visible;   // kept across a resize (blob shadows hidden by the shadow setting)
      mesh.receiveShadow = false;
      mesh.userData.batch = this;
      this.parent.add(mesh);
      return mesh;
    });
    this.capacity = cap;
    this.dirtyBounds = true;
  }

  add(key, matrix) {
    if (this.index.has(key)) return;
    if (this.count >= this.capacity) this.grow(this.count + 1);
    const i = this.count++;
    matrix.toArray(this.matrices, i * 16);
    this.keys[i] = key;
    this.index.set(key, i);
    this.sync(i);
  }

  remove(key) {
    const i = this.index.get(key);
    if (i === undefined) return;
    const last = --this.count;
    if (i !== last) {
      this.matrices.copyWithin(i * 16, last * 16, last * 16 + 16);
      this.keys[i] = this.keys[last];
      this.index.set(this.keys[i], i);
      this.sync(i);
    }
    this.keys.length = this.count;
    this.index.delete(key);
    for (const mesh of this.meshes) mesh.count = this.count;
    this.dirtyBounds = true;
    // A quarter full: halve it (the gap to the growth point keeps add/remove near the border from thrashing).
    if (this.capacity > MIN_CAPACITY && this.count <= this.capacity / 4) this.resize(this.capacity / 2);
  }

  sync(i) {
    for (const mesh of this.meshes) {
      mesh.instanceMatrix.array.set(this.matrices.subarray(i * 16, i * 16 + 16), i * 16);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.count = this.count;
    }
    this.dirtyBounds = true;
  }

  /** Frustum culling needs fresh bounds after changes. */
  updateBounds() {
    if (!this.dirtyBounds) return;
    for (const mesh of this.meshes) { mesh.boundingSphere = null; mesh.boundingBox = null; if (this.count) mesh.computeBoundingSphere(); }
    this.dirtyBounds = false;
  }

  setVisible(on) {
    this.visible = on;
    for (const mesh of this.meshes) mesh.visible = on;
  }

  setCastShadow(on) {
    this.castShadow = on;
    for (const mesh of this.meshes) mesh.castShadow = on;
  }

  keyOf(instanceId) { return this.keys[instanceId]; }

  dispose() {
    for (const mesh of this.meshes) { this.parent.remove(mesh); mesh.dispose(); }
    this.meshes = [];
  }
}
