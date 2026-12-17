// @ts-check
// Thin frame in the owner's colour around the building under the pointer, in a multiplayer game
// (spec/dashboard.md#tulajdonos-többjátékos-mód-jóváhagyva-2026-12-08): hovering a building shows whose it is.
// One small mesh, rebuilt only when the hovered building changes; an attachment shows its host's frame.
// Single player: nothing is made.
import * as THREE from 'three';
import { CELL, footprintCenter } from './grid.js';

const WIDTH = 0.35 * CELL;   // frame width (m)
const LIFT = 0.07;           // above the ground and the blob shadows (0.05)

export class OwnerFrames {
  /**
   * @param {THREE.Group} root
   * @param {import('../sim/simulation.js').Simulation} sim
   * @param {(id: string) => number} colorOf player id -> 0xRRGGBB
   * @param {(i: number, j: number, w: number, d: number) => number} [baseAt] the height a footprint stands on
   */
  constructor(root, sim, colorOf, baseAt = () => 0) {
    this.baseAt = baseAt;
    this.root = root;
    this.sim = sim;
    this.colorOf = colorOf;
    this.enabled = sim.companies.length > 1;
    /** id of the building whose frame is shown, or null */
    this.shown = null;
    this.mesh = null;
    if (!this.enabled) return;
    this.mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    root.add(this.mesh);
  }

  /** Shows the frame of a unit (its host's for an attachment), or none. @param {number | null} id */
  show(id) {
    if (!this.mesh) return;
    const u0 = id === null ? null : this.sim.unit(id);
    const u = u0?.host ?? u0 ?? null;
    const next = u ? u.id : null;
    if (next === this.shown) return;
    this.shown = next;
    this.mesh.visible = !!u;
    if (!u) return;
    this.mat.color.setHex(this.colorOf(u.owner));
    const pos = [];
    const quad = (x0, z0, x1, z1) => pos.push(x0, LIFT, z0, x0, LIFT, z1, x1, LIFT, z0, x1, LIFT, z0, x0, LIFT, z1, x1, LIFT, z1);
    const s = u.size;
    const c = footprintCenter(u.p.i, u.p.j, s.w, s.d);
    this.mesh.position.y = this.baseAt(u.p.i, u.p.j, s.w, s.d);
    const hx = (s.w * CELL) / 2, hz = (s.d * CELL) / 2;
    const x0 = c.x - hx, x1 = c.x + hx, z0 = c.z - hz, z1 = c.z + hz;
    quad(x0, z0, x1, z0 + WIDTH);                    // north
    quad(x0, z1 - WIDTH, x1, z1);                    // south
    quad(x0, z0 + WIDTH, x0 + WIDTH, z1 - WIDTH);    // west
    quad(x1 - WIDTH, z0 + WIDTH, x1, z1 - WIDTH);    // east
    this.mesh.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeBoundingSphere();
    this.mesh.geometry = g;
  }

  /** A destroyed building loses its frame. @param {number} id */
  removed(id) { if (this.shown === id) this.show(null); }

  dispose() {
    if (!this.mesh) return;
    this.root.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.mesh = null;
  }
}
