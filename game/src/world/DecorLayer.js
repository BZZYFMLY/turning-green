// @ts-check
// Decorations (forests, bushes, lakes) around the camera target: full models in the 3×3 chunks nearest to it,
// cheap low-poly stand-ins further out, nothing beyond the render distance. Owned by World; reads the
// Simulation's per-save decoration map and the list of decorations built over.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DEF } from '../config/buildings.js';
import { CHUNK } from '../sim/decor.js';
import { CELL, footprintCenter } from './grid.js';
import { InstancedBatch } from './InstancedBatch.js';

/** Decorations within this many chunks of the camera target use the full model, further ones a cheap stand-in. */
const DECOR_NEAR_CHUNKS = 1;
/** Far stand-ins for decorations (a few hundred triangles): tile + simple trees, bushes or water. */
const DECOR_PROXY = {
  forest: { trees: 9, height: 6, colors: [0x2f6b3a, 0x3e7d3a, 0xd9893b] },
  'tree-field': { trees: 5, height: 4.2, colors: [0x3e7d3a, 0x5c9a45, 0xd9a13b] },
  'bush-field': { bushes: 4 },
  lake: { water: true },
};

export class DecorLayer {
  /**
   * @param {{ lib: import('../assets/ModelLibrary.js').ModelLibrary, sim: import('../sim/simulation.js').Simulation,
   *   root: THREE.Group, fx: import('../fx/WorldEffects.js').WorldEffects }} ctx
   */
  constructor(ctx) {
    this.ctx = ctx;
    /** @type {Map<string, InstancedBatch>} full models */
    this.batches = new Map();
    /** @type {Map<string, InstancedBatch>} far stand-ins */
    this.proxies = new Map();
    /** chunk key -> 'near' | 'far' */
    this.chunkLod = new Map();
    this.lastChunk = null;
    /** industry road version the loaded chunks were filtered with */
    this.roadsVersion = -1;
  }

  batch(slug) {
    let b = this.batches.get(slug);
    if (!b) { b = new InstancedBatch(this.ctx.lib.get(slug).groups, this.ctx.root, 'decoration'); this.batches.set(slug, b); }
    return b;
  }

  proxy(slug) {
    let b = this.proxies.get(slug);
    if (!b) {
      const material = new THREE.MeshLambertMaterial({ vertexColors: true });
      b = new InstancedBatch([{ geometry: proxyGeometry(DEF[slug], DECOR_PROXY[slug] ?? {}), material }], this.ctx.root, 'decoration');
      this.proxies.set(slug, b);
    }
    return b;
  }

  /** A decoration built over (or leaving the loaded area). */
  remove(o) {
    this.ctx.fx.removeDecor(o.id);
    this.batches.get(o.slug)?.remove(o.id);
    this.proxies.get(o.slug)?.remove(o.id);
  }

  /**
   * Loads the chunks around the camera target; only when the target moved to another chunk, or with force.
   * @param {THREE.Vector3} target @param {number} renderDistance metres
   */
  sync(target, renderDistance, force = false) {
    const { sim, lib, fx } = this.ctx;
    const cs = CHUNK * CELL;
    const cx = Math.floor(target.x / cs), cz = Math.floor(target.z / cs);
    const key0 = `${cx},${cz},${renderDistance}`;
    // The industrial roads changed (a building was built or destroyed): the decorations they cross are hidden, so
    // every loaded chunk is shown again.
    const roadsChanged = sim.industry.version !== this.roadsVersion;
    if (!force && !roadsChanged && key0 === this.lastChunk) return;
    this.lastChunk = key0;
    if (roadsChanged) {
      this.roadsVersion = sim.industry.version;
      for (const key of this.chunkLod.keys()) {
        const [x, z] = key.split(',').map(Number);
        for (const o of sim.decor.chunk(x, z)) this.remove(o);
      }
      this.chunkLod.clear();
    }
    const r = Math.ceil(renderDistance / cs);
    const want = new Map();
    for (let x = cx - r; x <= cx + r; x++) {
      for (let z = cz - r; z <= cz + r; z++) {
        want.set(`${x},${z}`, Math.max(Math.abs(x - cx), Math.abs(z - cz)) <= DECOR_NEAR_CHUNKS ? 'near' : 'far');
      }
    }
    for (const [key, lod] of this.chunkLod) {
      if (want.get(key) === lod) continue;
      const [x, z] = key.split(',').map(Number);
      for (const o of sim.decor.chunk(x, z)) this.remove(o);
      this.chunkLod.delete(key);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (const [key, lod] of want) {
      if (this.chunkLod.has(key)) continue;
      const [x, z] = key.split(',').map(Number);
      for (const o of sim.decor.chunk(x, z)) {
        if (sim.cleared.has(o.id) || !lib.get(o.slug)) continue;
        if (sim.industry.blockedRect(o.i, o.j, o.w, o.d)) continue;   // an industrial road runs across it
        const c = footprintCenter(o.i, o.j, o.w, o.d);
        // random 0/90/180/270° turn (seeded); a non-square one only by 0/180°, so it keeps its footprint
        const turns = o.w === o.d ? o.r : (o.r & 1) * 2;
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, turns * Math.PI / 2);
        m.compose(p.set(c.x, sim.settlements.decorLift(o.i, o.j, o.w, o.d), c.z), q, s);   // on a hill's flat foot
        (lod === 'near' ? this.batch(o.slug) : this.proxy(o.slug)).add(o.id, m);
        if (lod === 'near') fx.addDecor(o, p, DEF[o.slug].h);   // leaves, pollen, mist only near the camera
      }
      this.chunkLod.set(key, lod);
    }
  }

  updateBounds() {
    for (const b of this.batches.values()) b.updateBounds();
    for (const b of this.proxies.values()) b.updateBounds();
  }

  dispose() {
    for (const b of this.batches.values()) b.dispose();
    for (const b of this.proxies.values()) { b.groups[0].geometry.dispose(); b.groups[0].material.dispose(); b.dispose(); }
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
  paint(new THREE.BoxGeometry(W * 0.96, 0.25, D * 0.96).translate(0, 0.125, 0), 0x7fa35a);   // the map ground's colour (World.makeGround)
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
