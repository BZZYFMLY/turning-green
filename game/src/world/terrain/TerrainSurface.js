// @ts-check
// The ground of the game's world (plans/done/terrain-integration-plan.md 6., from the study's view3d.js): the endless
// terrain as a quadtree of mesh nodes built in workers (meshWorker.js, meshBuild.js). Near the camera the nodes are
// small (32 cells, one vertex per cell corner: exactly the simulation's levels), farther away they are larger with the
// same vertex count, so the vertex budget stays flat however far one looks; vertical skirts hide the cracks between
// nodes of different sizes. Also the water: the sea (one plane following the camera), the lakes (a polygon along each
// shore), the rivers (a ribbon along each polyline) and the springs at their sources. Presentation only.
import * as THREE from 'three';
import { CELL, lakeReach } from '../../sim/terrain/v2/terrain.js';
import { packLinks } from '../../sim/terrain/map.js';
import { QUADS, nodeIndex } from './meshBuild.js';
import { loadGltf } from './models.js';
import { snowUniform } from '../snow.js';

const VIEW_WORKERS = 2;
const IN_FLIGHT = 12;             // node requests waiting in the workers at most
const MIN_CELLS = 32;             // the smallest node (step 1: every cell corner)
const OUTSIDE_MIN_CELLS = 512;    // beyond the playing area the nodes stay this coarse (the backdrop: 80 m steps)
const ROOT_CELLS = 4096;          // a root node: 20.48 km
const LOD_FACTOR = 1.8;           // a node splits when the camera is closer than LOD_FACTOR × its size
const MAX_CACHED = 1800;
const RIM = 2000;                 // metres around the playing area with lakes, rivers and springs
export const WATER_LIFT = 0.35;   // the water surfaces over their level
const RIVER_COLOR = 0x3b78a5;

/** The view workers: one pool for the page (each builds the world of the game being shown). */
class MeshWorkers {
  constructor() {
    this.workers = Array.from({ length: VIEW_WORKERS }, () => {
      const wk = new Worker(new URL('./meshWorker.js', import.meta.url), { type: 'module' });
      wk.onmessage = (e) => { const cb = this.waiting.get(e.data.id); this.waiting.delete(e.data.id); cb?.(e.data); };
      return wk;
    });
    /** @type {Map<number, (m: any) => void>} */
    this.waiting = new Map();
    this.next = 0;
    this.id = 0;
    this.key = '';
  }

  /** A new world (a new key every time: answers for the past one are told apart by it). */
  setWorld(t) {
    this.key = `${++this.id}|${t.seed}|${t.size}`;
    const world = { key: this.key, seed: t.seed, size: t.size, engine: t.engine, links: t.links ? packLinks(t.links) : null };
    for (const wk of this.workers) wk.postMessage({ world });
    this.waiting.clear();
    return this.key;
  }

  broadcast(msg) { for (const wk of this.workers) wk.postMessage({ key: this.key, ...msg }); }

  run(msg, cb) {
    const id = ++this.id;
    this.waiting.set(id, cb);
    this.workers[this.next++ % this.workers.length].postMessage({ key: this.key, id, ...msg });
    return id;
  }
}
/** @type {MeshWorkers | null} */
let workers = null;

/** The terrain material: vertex colours, the strata of the cliff walls, the snow above the snow line and the weather's. */
function terrainMaterial(snowLine) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnowLine = snowLine;
    sh.uniforms.uSnow = snowUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float rock;\nvarying float vRock;\nvarying vec3 vWPos;\nvarying float vNY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvNY = normal.y;\nvRock = rock;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uSnowLine;
        uniform float uSnow;
        varying float vRock;
        varying vec3 vWPos;
        varying float vNY;
        float rh1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
        float rvn(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(rh1(i), rh1(i + 1.0), f); }
        // the strata of a cliff wall: bands 1–3 m thick in the shades of the rock, gently dipping, a dark seam between
        float rBand(float t) { return floor(rvn(t * 0.32) * 4.0); }
        vec3 rStrata(vec3 p) {
          float t = p.y + 1.6 * sin(p.x * 0.011 + p.z * 0.007) + 0.7 * sin(p.z * 0.023 - p.x * 0.017);
          float b = rBand(t);
          vec3 c = mix(vec3(0.27, 0.25, 0.23), vec3(0.56, 0.52, 0.47), b / 3.0);
          if (rh1(floor(t * 0.32) + 7.0) > 0.7) c *= vec3(1.08, 0.97, 0.88);
          if (rBand(t + 0.22) != b) c *= 0.72;
          c *= 0.9 + 0.12 * rh1(floor(p.x * 0.8) * 7.1 + floor(p.z * 0.8) * 3.7 + floor(t * 1.5));
          return c;
        }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        if (vRock > 0.02) normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 rfn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
        float wallAmt = step(0.02, vRock) * (1.0 - smoothstep(0.7, 0.95, abs(rfn.y)));
        if (wallAmt > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, rStrata(vWPos), wallAmt);
        // the snow line (above it, on surfaces facing up) and the weather's snow cover (snow.js) over the whole land
        float line = uSnowLine - 900.0 * uSnow;
        float snowAmt = max(smoothstep(line - 18.0, line + 18.0, vWPos.y), 0.92 * uSnow * step(0.6, vWPos.y)) * smoothstep(0.62, 0.8, vNY) * (1.0 - wallAmt);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), snowAmt);`);
  };
  m.customProgramCacheKey = () => 'terrain';
  return m;
}

export class TerrainSurface {
  /**
   * @param {THREE.Scene} scene
   * @param {import('../../sim/terrain/Terrain.js').Terrain} terrain
   */
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.t = terrain.world;
    workers ??= new MeshWorkers();
    this.workers = workers;
    this.worldKey = workers.setWorld(terrain);

    this.snowLine = { value: this.t.cfg.snowLine ?? 650 };
    this.material = terrainMaterial(this.snowLine);
    this.root = new THREE.Group();
    this.root.name = 'terrain';
    scene.add(this.root);

    this.waterMat = new THREE.MeshLambertMaterial({ color: 0x3f7fae, transparent: true, opacity: 0.82 });
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), this.waterMat);
    this.sea.position.y = WATER_LIFT;
    scene.add(this.sea);
    this.water = new THREE.Group();
    scene.add(this.water);
    this.springs = new THREE.Group();
    scene.add(this.springs);

    /** @type {Map<string, { mesh: THREE.Mesh, used: number, stale?: boolean }>} */
    this.nodes = new Map();
    this.index = nodeIndex();
    /** @type {Map<string, { id: number, i0: number, j0: number }>} */
    this.pending = new Map();
    /** @type {{ i: number, j: number, w: number, d: number, base: number }[]} */
    this.padQueue = [];
    /** @type {any[]} */
    this.roadQueue = [];
    /** @type {number[][]} */
    this.dirty = [];
    this.frame = 0;
    this.missing = 0;
    this.disposed = false;
    /** @type {(() => void) | null} called when a node mesh arrives (the shadow map is drawn again) */
    this.onNode = null;

    this.buildLakes();
    this.buildRivers();
    this.buildSprings();
  }

  /** The meshes the pointer can hit (the nodes shown). */
  get pickTargets() { return this.root.children.filter((m) => m.visible); }

  /** The lakes of the playing area and its rim: a polygon along each shore line, at the surface. */
  buildLakes() {
    const t = this.t, A = t.rules.area, n = 96;
    for (const l of t.lakesIn(A.x0 - RIM, A.z0 - RIM, A.x1 + RIM, A.z1 + RIM)) {
      const shape = new THREE.Shape();
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * 2 * Math.PI, dx = Math.cos(ang), dz = Math.sin(ang);
        // the shore along this direction: the first point where lakeS reaches 1, refined by bisection; a little outwards
        let a = 0, b = 0;
        while (b < lakeReach(l.r) && t.lakeS(l, l.x + dx * b, l.z + dz * b) < 1) { a = b; b += 4; }
        for (let it = 0; it < 10; it++) { const m = (a + b) / 2; if (t.lakeS(l, l.x + dx * m, l.z + dz * m) < 1) a = m; else b = m; }
        const r = a + 3;
        if (k === 0) shape.moveTo(dx * r, -dz * r); else shape.lineTo(dx * r, -dz * r);
      }
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), this.waterMat);
      mesh.position.set(l.x, l.surface + WATER_LIFT, l.z);
      this.water.add(mesh);
    }
  }

  /** The rivers: a ribbon along each polyline at its surface (stepping down a level at a time), a little wider than the water. */
  buildRivers() {
    const t = this.t, A = t.rules.area;
    if (!t.riversIn) return;
    this.riverMat = new THREE.MeshLambertMaterial({ color: RIVER_COLOR, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    // the mouth: the river water spreading and mixing into the sea or the lake (vertex alpha, see plume())
    this.plumeMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10 });
    for (const rv of t.riversIn(A.x0 - RIM, A.z0 - RIM, A.x1 + RIM, A.z1 + RIM)) {
      // the ribbon ends where the river's bed drops below the water it flows into (the sea, or a lake); the plume
      // goes on from there: the river's own water between the beaches, then spreading and mixing past the coast
      const all = rv.pts, N = all.length / 4;
      let m = N, coast = -1, still = null;
      for (let k = 0; k < N && coast < 0; k++) {
        const x = all[k * 4], z = all[k * 4 + 1];
        const lake = t.lakeAt(x, z);
        if (lake && t.lakeS(lake, x, z) < 1) { if (still === null) m = k; coast = k; still = lake.surface; break; }
        if (k === 0 || all[k * 4 + 2] >= 1 || t.heightAt(x, z) >= 0) continue;
        if (still === null) { m = k; still = 0; }
        // the coast: the ground beside the river at the sea level too
        const px = all[(k - 1) * 4], pz = all[(k - 1) * 4 + 1], l = Math.hypot(x - px, z - pz) || 1, o = all[k * 4 + 3] + 4;
        const nx = (-(z - pz) / l) * o, nz = ((x - px) / l) * o;
        if (t.levelAt(Math.round((x + nx) / CELL), Math.round((z + nz) / CELL)) <= 0 && t.levelAt(Math.round((x - nx) / CELL), Math.round((z - nz) / CELL)) <= 0) coast = k;
      }
      if (still !== null) this.water.add(this.plume(rv, m, coast < 0 ? N - 1 : coast, still));
      const p = all.subarray(0, Math.min(N, m + 1) * 4), n = p.length / 4;   // (to the plume's first point)
      if (n < 2) continue;
      const pos = new Float32Array(n * 2 * 3), idx = [];
      const nor = new Float32Array(n * 2 * 3);
      for (let k = 0; k < n; k++) {
        const o = k * 4, a = Math.max(0, k - 1) * 4, b = Math.min(n - 1, k + 1) * 4;
        let dx = p[b] - p[a], dz = p[b + 1] - p[a + 1];
        const l = Math.sqrt(dx * dx + dz * dz) || 1; dx /= l; dz /= l;
        // every river a few cm apart: where two meet their ribbons overlap
        const w = p[o + 3] + 1.5, y = Math.floor(p[o + 2]) + WATER_LIFT + (rv.id % 8) * 0.03;
        pos.set([p[o] - dz * w, y, p[o + 1] + dx * w, p[o] + dz * w, y, p[o + 1] - dx * w], k * 6);
        // in a sharp bend the inner edge stays where it was (the ribbon would fold over itself)
        if (k > 0) for (const e of [0, 3]) {
          const c = k * 6 + e, q = c - 6;
          if ((pos[c] - pos[q]) * dx + (pos[c + 2] - pos[q + 2]) * dz <= 0) { pos[c] = pos[q]; pos[c + 2] = pos[q + 2]; }
        }
        nor[k * 6 + 1] = 1; nor[k * 6 + 4] = 1;
        if (k + 1 < n) idx.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setIndex(idx);
      this.water.add(new THREE.Mesh(g, this.riverMat));
    }
  }

  /**
   * Where a river flows into the sea or a lake: its water fans out and fades into the standing water over a few
   * times its width, in patches (a mixing plume, not a strip of another colour). From the point `m` of the river's
   * polyline (as the river itself up to the coast point `mc`), continued straight on if the polyline ends sooner.
   * @param {{ id: number, pts: ArrayLike<number> }} rv @param {number} m @param {number} mc @param {number} surface the water's level
   */
  plume(rv, m, mc, surface) {
    const p = rv.pts, N = p.length / 4, ACROSS = 11;
    let dc = 0;
    for (let k = m + 1; k <= mc; k++) dc += Math.hypot(p[k * 4] - p[(k - 1) * 4], p[k * 4 + 1] - p[(k - 1) * 4 + 1]);
    const w0 = p[mc * 4 + 3] + 1.5, F = Math.min(600, Math.max(160, w0 * 9)), L = dc + F, STEP = Math.max(6, Math.min(20, w0 / 3));
    const y = surface + WATER_LIFT + 0.05 + (rv.id % 8) * 0.03;
    // the centre line: the river's points from m, then straight on along its last direction
    const line = [];
    let d = 0, x = p[m * 4], z = p[m * 4 + 1], dx = 0, dz = 1;
    for (let k = m + 1; k < N && d < L; k++) {
      const nx = p[k * 4], nz = p[k * 4 + 1], l = Math.hypot(nx - x, nz - z);
      if (l < 1e-6) continue;
      dx = (nx - x) / l; dz = (nz - z) / l;
      line.push([x, z, d, dx, dz, p[(k - 1) * 4 + 3] + 1.5]);
      x = nx; z = nz; d += l;
    }
    if (!line.length) { const k = Math.max(0, m - 1); const l = Math.hypot(p[m * 4] - p[k * 4], p[m * 4 + 1] - p[k * 4 + 1]); if (l > 1e-6) { dx = (p[m * 4] - p[k * 4]) / l; dz = (p[m * 4 + 1] - p[k * 4 + 1]) / l; } }
    const wl = p[(N - 1) * 4 + 3] + 1.5;
    for (; d < L; d += STEP) { line.push([x, z, d, dx, dz, wl]); x += dx * STEP; z += dz * STEP; }
    line.push([x, z, L, dx, dz, wl]);
    const rows = line.length, pos = new Float32Array(rows * ACROSS * 3), col = new Float32Array(rows * ACROSS * 4), nor = new Float32Array(rows * ACROSS * 3), idx = [];
    const c = new THREE.Color(RIVER_COLOR);
    // a cheap swirl: the river water in patches that break up as it goes out (fixed by the place, no time)
    const swirl = (a, b) => Math.max(0, Math.min(1, 0.5 + 0.35 * Math.sin(a * 0.11 + b * 0.07 + rv.id) * Math.sin(a * -0.05 + b * 0.13 + rv.id * 1.7) + 0.25 * Math.sin(a * 0.19 - b * 0.16)));
    for (let r = 0; r < rows; r++) {
      // u: 0 up to the coast (the river as it is), 1 where it has mixed in
      const [cx, cz, dist, ux, uz, wr] = line[r], u = Math.min(1, Math.max(0, dist - dc) / F);
      const half = (u > 0 ? w0 : wr) * (1 + 1.6 * u);   // it fans out
      for (let a = 0; a < ACROSS; a++) {
        const s = (a / (ACROSS - 1)) * 2 - 1, q = (r * ACROSS + a);
        // a little ragged sideways, more so further out
        const wob = 1 + 0.18 * u * Math.sin(dist * 0.09 + s * 2.3 + rv.id);
        const px = cx - uz * half * s * wob, pz = cz + ux * half * s * wob;
        pos.set([px, y, pz], q * 3);
        nor[q * 3 + 1] = 1;
        const edge = 1 - Math.pow(Math.abs(s), 1.6 + 8 * (1 - u) * (1 - u));   // the edges soft, the mouth nearly as wide as the river
        const fade = Math.pow(1 - u, 1.4);
        const mix = 1 - u * (1 - swirl(px, pz));   // full at the mouth, in patches further out
        col.set([c.r, c.g, c.b, Math.max(0, (1 - 0.05 * u) * edge * fade * mix)], q * 4);
        if (r + 1 < rows && a + 1 < ACROSS) idx.push(q, q + ACROSS, q + 1, q + 1, q + ACROSS, q + ACROSS + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    // the faces up (lit from above) whichever way the river runs
    const A0 = idx[0] * 3, B0 = idx[1] * 3, C0 = idx[2] * 3;
    const ny = (pos[C0] - pos[A0]) * (pos[B0 + 2] - pos[A0 + 2]) - (pos[C0 + 2] - pos[A0 + 2]) * (pos[B0] - pos[A0]);
    if (ny < 0) for (let k = 0; k < idx.length; k += 3) { const tmp = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = tmp; }
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.plumeMat);
    mesh.renderOrder = 1;   // over the sea, which is transparent too
    return mesh;
  }

  /** A spring (assets/models/river-spring) at the source of every river, its cave facing downstream. */
  buildSprings() {
    const t = this.t, A = t.rules.area;
    if (!t.riversIn) return;
    loadGltf('river-spring').then((g) => {
      const proto = g.scene.getObjectByName('Spring_LOD0');
      if (!proto || this.disposed) return;
      /** @type {number[][]} */
      const seen = [];
      for (const rv of t.riversIn(A.x0 - RIM, A.z0 - RIM, A.x1 + RIM, A.z1 + RIM)) {
        const p = rv.pts, n = p.length / 4;
        if (n < 2) continue;
        const x = p[0], z = p[1];
        if (seen.some(([a, b]) => (a - x) * (a - x) + (b - z) * (b - z) < 400)) continue;
        seen.push([x, z]);
        const k = Math.min(n - 1, 6) * 4;
        const o = proto.clone();
        o.position.set(x, Math.floor(p[2]) + WATER_LIFT + (rv.id % 8) * 0.03, z);
        o.rotation.set(0, Math.atan2(p[k] - x, p[k + 1] - z), 0);
        this.springs.add(o);
      }
    }).catch(() => {});
  }

  /** Levelled pads under buildings (meshBuild.js flattenPads): their nodes are built again. */
  addPads(pads) { this.padQueue.push(...pads); }

  /** New roads (the industrial ones): to the workers in order, their nodes built again. */
  addRoads(links, rect) { this.roadQueue.push(...links); this.dirty.push(rect); }

  /** Drops the fine nodes over a cell rectangle, so they are built again (they stay drawn until then). */
  invalidate(i0, j0, i1, j1) {
    for (const [key, n] of this.nodes) {
      const [cells, ni, nj] = key.split(':').map(Number);
      if (cells / QUADS > 2 || ni > i1 || nj > j1 || ni + cells < i0 || nj + cells < j0) continue;
      n.stale = true;
    }
    for (const key of [...this.pending.keys()]) {
      const [cells, ni, nj] = key.split(':').map(Number);
      if (cells / QUADS > 2 || ni > i1 || nj > j1 || ni + cells < i0 || nj + cells < j0) continue;
      this.pending.delete(key);
    }
  }

  nodeMesh(i0, j0, pos, nor, col, rock) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('rock', new THREE.BufferAttribute(rock, 1));
    g.setIndex(new THREE.BufferAttribute(this.index.slice(), 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.receiveShadow = true;
    mesh.position.set(i0 * CELL, 0, j0 * CELL);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  }

  onMesh(nodeKey, m) {
    if (this.disposed) return;
    const p = this.pending.get(nodeKey);
    if (!p || p.id !== m.id || m.key !== this.worldKey) return;
    this.pending.delete(nodeKey);
    const mesh = this.nodeMesh(p.i0, p.j0, m.pos, m.nor, m.col, m.rock);
    const old = this.nodes.get(nodeKey);
    mesh.visible = !!old?.mesh.visible;
    if (old) { old.mesh.geometry.dispose(); old.mesh.removeFromParent(); }
    this.root.add(mesh);
    this.nodes.set(nodeKey, { mesh, used: this.frame });
    this.onNode?.();
  }

  /** The nodes the camera wants: a quadtree, split near the camera. */
  selectNodes(cam, target, R) {
    const camH = Math.max(0, cam.y - target.y);
    const RC = ROOT_CELLS * CELL, out = [];
    const A = this.t.rules.area, rim = 1000;
    const visit = (i0, j0, cells) => {
      const size = cells * CELL, x0 = i0 * CELL, z0 = j0 * CELL;
      const dx = Math.max(x0 - cam.x, 0, cam.x - (x0 + size)), dz = Math.max(z0 - cam.z, 0, cam.z - (z0 + size));
      const dxz = Math.sqrt(dx * dx + dz * dz);
      if (dxz > R) return;
      const d = Math.sqrt(dxz * dxz + camH * camH);
      const outside = x0 + size < A.x0 - rim || x0 > A.x1 + rim || z0 + size < A.z0 - rim || z0 > A.z1 + rim;
      if (cells > (outside ? OUTSIDE_MIN_CELLS : MIN_CELLS) && d < size * LOD_FACTOR) {
        const h = cells / 2;
        visit(i0, j0, h); visit(i0 + h, j0, h); visit(i0, j0 + h, h); visit(i0 + h, j0 + h, h);
      } else out.push({ i0, j0, cells, d });
    };
    for (let rx = Math.floor((cam.x - R) / RC); rx <= Math.floor((cam.x + R) / RC); rx++)
      for (let rz = Math.floor((cam.z - R) / RC); rz <= Math.floor((cam.z + R) / RC); rz++)
        visit(rx * ROOT_CELLS, rz * ROOT_CELLS, ROOT_CELLS);
    return out;
  }

  /**
   * Per frame: the queued pads and roads to the workers, the nodes the camera wants asked for (nearest first), the
   * built ones shown (a built ancestor stands in for a missing node), the sea under the camera.
   * @param {THREE.Vector3} cam @param {THREE.Vector3} target @param {number} R view distance (m)
   */
  update(cam, target, R) {
    this.frame++;
    this.sea.position.x = Math.round(cam.x / 1000) * 1000;
    this.sea.position.z = Math.round(cam.z / 1000) * 1000;
    if (this.roadQueue.length) {
      this.workers.broadcast({ roads: this.roadQueue });
      for (const [i0, j0, i1, j1] of this.dirty) this.invalidate(i0, j0, i1, j1);
      this.roadQueue = [];
      this.dirty = [];
    }
    if (this.padQueue.length) {
      this.workers.broadcast({ pads: this.padQueue });
      for (const p of this.padQueue) this.invalidate(p.i - 2, p.j - 2, p.i + p.w + 1, p.j + p.d + 1);
      this.padQueue = [];
    }
    const want = this.selectNodes(cam, target, R);
    const show = new Set(), missing = [];
    for (const w of want) {
      const key = `${w.cells}:${w.i0}:${w.j0}`;
      const node = this.nodes.get(key);
      if (node) {
        node.used = this.frame; show.add(node);
        if (node.stale) missing.push({ ...w, key });
        continue;
      }
      missing.push({ ...w, key });
      let { i0, j0, cells } = w;
      while (cells < ROOT_CELLS) {
        cells *= 2; i0 = Math.floor(i0 / cells) * cells; j0 = Math.floor(j0 / cells) * cells;
        const anc = this.nodes.get(`${cells}:${i0}:${j0}`);
        if (anc) { anc.used = this.frame; show.add(anc); break; }
      }
    }
    missing.sort((a, b) => a.d - b.d);
    for (const m of missing) {
      if (this.pending.size >= IN_FLIGHT) break;
      if (this.pending.has(m.key)) continue;
      const nodeKey = m.key;
      const id = this.workers.run({ build: true, i0: m.i0, j0: m.j0, cells: m.cells }, (r) => this.onMesh(nodeKey, r));
      this.pending.set(nodeKey, { id, i0: m.i0, j0: m.j0 });
    }
    if (this.pending.size >= IN_FLIGHT) {
      const wanted = new Set(missing.map((m) => m.key));
      for (const k of [...this.pending.keys()]) if (!wanted.has(k)) this.pending.delete(k);
    }
    for (const node of this.nodes.values()) node.mesh.visible = show.has(node);
    if (this.nodes.size > MAX_CACHED) {
      const old = [...this.nodes.entries()].filter(([, n]) => n.used < this.frame - 30).sort((a, b) => a[1].used - b[1].used);
      for (const [key, n] of old.slice(0, this.nodes.size - MAX_CACHED)) { n.mesh.geometry.dispose(); n.mesh.removeFromParent(); this.nodes.delete(key); }
    }
    this.missing = missing.length;
  }

  /** Whether the fine nodes around a point are built (the first frame of a game waits for them). */
  readyAt(cam, target, R) {
    return this.selectNodes(cam, target, R).every((w) => this.nodes.has(`${w.cells}:${w.i0}:${w.j0}`) || w.d > R * 0.5);
  }

  /**
   * A tile of the 2D map (mapTile.js) computed by a mesh worker: its pixels (TILE × TILE RGBA), or null if the world
   * changed meanwhile. @param {number} mpp metres per pixel @param {number} tx @param {number} tz
   * @returns {Promise<Uint8ClampedArray | null>}
   */
  tile(mpp, tx, tz) {
    const key = this.worldKey;
    return new Promise((done) => {
      this.workers.run({ tile: true, mpp, tx, tz }, (r) => done(r.key === key && r.rgba ? r.rgba : null));
    });
  }

  dispose() {
    this.disposed = true;
    for (const n of this.nodes.values()) n.mesh.geometry.dispose();
    this.nodes.clear();
    this.pending.clear();
    for (const m of this.water.children) /** @type {THREE.Mesh} */ (m).geometry.dispose();
    this.sea.geometry.dispose();
    this.waterMat.dispose();
    this.riverMat?.dispose();
    this.plumeMat?.dispose();
    this.material.dispose();
    this.scene.remove(this.root, this.sea, this.water, this.springs);
  }
}
