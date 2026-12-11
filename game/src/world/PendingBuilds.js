// @ts-check
// Buildings placed in multiplayer that wait for the room's log (spec/multiplayer.md#építés-visszajelzése): the command
// is applied about a second later, so the player sees the real model at once, fading in over FADE_IN_MS and then
// standing as if built. When the command runs, the real unit takes its place (the pending one disappears); if it is
// refused, the pending one turns red and fades out over FADE_OUT_MS.
import * as THREE from 'three';

/** The pending building fades in over this long, then stands at full opacity. */
export const FADE_IN_MS = 500;
/** A refused one turns red and fades out over this long. */
export const FADE_OUT_MS = 200;
/** A pending building that never got an answer (lost connection) is dropped after this long. */
const GIVE_UP_MS = 15000;
const START_OPACITY = 0.2;
const RED = new THREE.Color(0xff3030);

/**
 * @typedef {{ group: THREE.Group, mats: THREE.MeshStandardMaterial[], born: number, failedAt: number | null }} Pending
 */

export class PendingBuilds {
  /** @param {THREE.Object3D} parent @param {{ get: (slug: string) => { groups: { geometry: THREE.BufferGeometry, material: THREE.Material }[] } }} lib */
  constructor(parent, lib) {
    this.parent = parent;
    this.lib = lib;
    /** @type {Map<string, Pending>} by the log entry's key */
    this.items = new Map();
  }

  /**
   * Shows the building of a sent command. @param {string} key the log entry's key @param {string} slug
   * @param {{ pos: THREE.Vector3, rot: number }} pose
   */
  add(key, slug, pose) {
    const proto = this.lib.get(slug);
    if (!proto || this.items.has(key)) return;
    const group = new THREE.Group();
    /** @type {THREE.MeshStandardMaterial[]} */
    const mats = [];
    for (const { geometry, material } of proto.groups) {
      const m = /** @type {THREE.MeshStandardMaterial} */ (material.clone());
      m.transparent = true;
      m.opacity = START_OPACITY;
      mats.push(m);
      group.add(new THREE.Mesh(geometry, m));
    }
    group.position.copy(pose.pos);
    group.rotation.y = pose.rot;
    this.parent.add(group);
    this.items.set(key, { group, mats, born: performance.now(), failedAt: null });
  }

  /** The command ran (ok: the real building is there now) or was refused. @param {string} key @param {boolean} ok */
  settle(key, ok) {
    const p = this.items.get(key);
    if (!p) return;
    if (ok) { this.remove(key); return; }
    if (p.failedAt !== null) return;
    p.failedAt = performance.now();
    for (const m of p.mats) { m.color?.copy(RED); m.emissive?.copy(RED).multiplyScalar(0.35); m.map = null; m.needsUpdate = true; }
  }

  /** Fades in, holds, or fades out (each frame). */
  update() {
    const now = performance.now();
    for (const [key, p] of this.items) {
      let opacity;
      if (p.failedAt !== null) {
        const t = (now - p.failedAt) / FADE_OUT_MS;
        if (t >= 1) { this.remove(key); continue; }
        opacity = p.mats[0]?.userData.from ?? 1;
        opacity *= 1 - t;
      } else {
        if (now - p.born > GIVE_UP_MS) { this.settle(key, false); continue; }
        const t = Math.min(1, (now - p.born) / FADE_IN_MS);
        opacity = START_OPACITY + (1 - START_OPACITY) * t * (2 - t);   // ease out
        for (const m of p.mats) m.userData.from = opacity;
      }
      for (const m of p.mats) {
        m.opacity = opacity;
        // Fully shown: drawn like a placed building (no see-through sorting).
        const solid = opacity >= 0.999 && p.failedAt === null;
        if (m.transparent === solid) { m.transparent = !solid; m.needsUpdate = true; }
      }
    }
  }

  /** @param {string} key */
  remove(key) {
    const p = this.items.get(key);
    if (!p) return;
    this.parent.remove(p.group);
    for (const m of p.mats) m.dispose();
    this.items.delete(key);
  }

  dispose() { for (const key of [...this.items.keys()]) this.remove(key); }
}
