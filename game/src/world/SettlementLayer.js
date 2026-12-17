// @ts-check
// Settlements (villages, towns, cities), the road tiles between them and the industrial roads around the camera target
// (spec/buildings-and-tech-tree.md#települések-és-utak). Owned by World; reads the Simulation's SettlementMap.
// Every settlement model and road piece is one InstancedBatch; chimney smoke (Smoke_* empties of the village
// models) only runs for settlements near the camera target.
import * as THREE from 'three';
import { yawOf } from '../config/buildings.js';
import { CHUNK } from '../sim/decor.js';
import { ROAD_TILE } from '../sim/settlements.js';
import { CELL, footprintCenter } from './grid.js';
import { InstancedBatch } from './InstancedBatch.js';

/** Chimney smoke only within this distance of the camera target (m). */
const SMOKE_DISTANCE = 320;

export class SettlementLayer {
  /**
   * @param {{ lib: import('../assets/ModelLibrary.js').ModelLibrary, sim: import('../sim/simulation.js').Simulation,
   *   root: THREE.Group, smoke: import('../fx/SmokeSystem.js').SmokeSystem }} ctx
   */
  constructor(ctx) {
    /** @type {any} the flat map's layer (replaced in step 4 of plans/terrain-integration-plan.md) */
    this.ctx = ctx;
    /** @type {Map<string, InstancedBatch>} */
    this.batches = new Map();
    /** instance key -> slug (settlement id or road cell key) */
    this.shown = new Map();
    /** settlement id -> smoke emitters */
    this.emitters = new Map();
    this.lastKey = null;
  }

  batch(slug) {
    let b = this.batches.get(slug);
    if (!b) { b = new InstancedBatch(this.ctx.lib.get(slug).groups, this.ctx.root, 'decoration'); this.batches.set(slug, b); }
    return b;
  }

  /**
   * Shows the settlements and road tiles within the render distance; only when the target moved to another chunk.
   * @param {THREE.Vector3} target @param {number} renderDistance metres
   */
  sync(target, renderDistance, force = false) {
    const { sim, lib, smoke } = this.ctx;
    const cs = CHUNK * CELL;
    const key = `${Math.floor(target.x / cs)},${Math.floor(target.z / cs)},${renderDistance},${sim.industry.version}`;
    if (!force && key === this.lastKey) return;
    this.lastKey = key;
    const R = Math.ceil(renderDistance / CELL);
    const ci = Math.floor(target.x / CELL), cj = Math.floor(target.z / CELL);
    const i0 = ci - R, j0 = cj - R, n = 2 * R + 1;
    const want = new Map();
    const q = new THREE.Quaternion(), m = new THREE.Matrix4(), s1 = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const map = sim.settlements;

    for (const s of map.featuresIn(i0, j0, n, n)) {
      if (!lib.get(s.slug)) continue;
      want.set(s.id, s.slug);
      const c = footprintCenter(s.i, s.j, s.w, s.d);
      const near = Math.hypot(c.x - target.x, c.z - target.z) < SMOKE_DISTANCE;
      if (!this.shown.has(s.id)) {
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yawOf(s.r));
        this.batch(s.slug).add(s.id, m.compose(p.set(c.x, 0, c.z), q, s1));
      }
      if (near && !this.emitters.has(s.id)) {
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yawOf(s.r));
        const centre = new THREE.Vector3(c.x, 0, c.z);
        this.emitters.set(s.id, lib.get(s.slug).emitters.map((e) => {
          const at = e.local.clone().applyQuaternion(q).add(centre);
          return smoke.add({ getPos: (out) => out.copy(at), params: e.params });
        }));
      } else if (!near && this.emitters.has(s.id)) {
        for (const e of this.emitters.get(s.id)) smoke.remove(e);
        this.emitters.delete(s.id);
      }
    }

    // settlement roads and industrial roads share their tiles: a cell's pieces join into one mask
    /** @type {Map<string, { i: number, j: number, mask: number }>} */
    const cells = new Map();
    for (const r of [...map.roadsIn(i0, j0, n, n), ...sim.industry.roadsIn(i0, j0, n, n)]) {
      const k = `${r.i},${r.j}`;
      const c = cells.get(k);
      if (c) c.mask |= r.mask; else cells.set(k, { ...r });
    }
    for (const r of cells.values()) {
      if (sim.occupiedBy(r.i, r.j).length) continue;   // older saves: a building already stands on the road cell
      const tile = ROAD_TILE[r.mask];
      if (!tile || !lib.get(tile.slug)) continue;
      const k = `r${r.i},${r.j}`;
      want.set(k, tile.slug);
      if (this.shown.get(k) === tile.slug) continue;
      if (this.shown.has(k)) this.batches.get(this.shown.get(k))?.remove(k);   // a new crossing changed the tile
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yawOf(tile.r));
      this.batch(tile.slug).add(k, m.compose(p.set((r.i + 0.5) * CELL, 0, (r.j + 0.5) * CELL), q, s1));
    }

    for (const [k, slug] of this.shown) {
      if (want.get(k) === slug) continue;
      this.batches.get(slug)?.remove(k);   // left the render distance, or a road tile replaced above
      if (!want.has(k) && this.emitters.has(k)) {
        for (const e of this.emitters.get(k)) smoke.remove(e);
        this.emitters.delete(k);
      }
    }
    this.shown = want;
  }

  /** Height of the settlement under a world point (camera collision with tall buildings). */
  heightAt(x, z) { return this.ctx.sim.settlements.heightAt(x, z); }

  updateBounds() { for (const b of this.batches.values()) b.updateBounds(); }

  dispose() {
    for (const list of this.emitters.values()) for (const e of list) this.ctx.smoke.remove(e);
    this.emitters.clear();
    for (const b of this.batches.values()) b.dispose();
  }
}
