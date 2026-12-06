// @ts-check
// One InstancedMesh per merged material group of a model; instances are added and removed by key.
import * as THREE from 'three';
import { addSnow } from './snow.js';

export class InstancedBatch {
  /**
   * @param {{geometry: THREE.BufferGeometry, material: THREE.Material}[]} groups
   * @param {THREE.Object3D} parent
   * @param {string} kind  'building' | 'decoration' (picking ignores decorations)
   */
  constructor(groups, parent, kind) {
    // Snow cover on every instanced building and decoration, not on blob shadows (world/snow.js); shared materials are patched once.
    if (kind !== 'blob') for (const g of groups) addSnow(g.material);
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
    this.dirtyBounds = false;
    this.grow(8);
  }

  grow(min) {
    const cap = Math.max(min, this.capacity * 2);
    const m = new Float32Array(cap * 16);
    m.set(this.matrices);
    this.matrices = m;
    for (const mesh of this.meshes) { this.parent.remove(mesh); mesh.dispose(); }
    this.meshes = this.groups.map(({ geometry, material }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, cap);
      mesh.instanceMatrix.array.set(m.subarray(0, mesh.instanceMatrix.array.length));
      mesh.count = this.count;
      mesh.castShadow = this.castShadow;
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
