// The 3D view of the study (plans/done/map-generation-plan.md 3.2, 7.): the endless terrain as a quadtree of mesh nodes.
// Near the camera the nodes are small (32 cells, one vertex per cell corner: exactly the simulation's levels),
// farther away they are larger with the same vertex count, so the vertex budget stays flat however far one looks.
// Vertical skirts hide the cracks between nodes of different sizes. Presentation only: it reads game/src/sim/terrain/v2/.
import * as THREE from 'three';
import { centred, placeCopy } from '../../../game/src/world/terrain/modelFit.js';
import { CameraRig } from './cameraRig.js';
import footprints from '../../../game/src/config/footprints.js';
import { CELL, lakeReach } from '../../../game/src/sim/terrain/v2/terrain.js';
import { HOME_COLORS } from '../../../game/src/world/terrain/colors.js';
import { STUDY } from './config.js';
import { QUADS, nodeIndex } from '../../../game/src/world/terrain/meshBuild.js';
import { pool } from './workerPool.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { buildProbe } from '../../../game/src/sim/terrain/v2/buildProbe.js';
import { START_BUILDINGS } from '../../../game/src/sim/terrain/v2/settlements.js';

// the start buildings of every home (the game's start: a pumpjack and a warehouse), from assets/models/
// the river spring (assets/models/river-spring): a rock mound with a cave mouth at the first point of every river
const SPRING_URL = Object.values(import.meta.glob('../../../assets/models/river-spring/river-spring.glb', { query: '?url', import: 'default', eager: true }))[0];
const START_URLS = import.meta.glob('../../../assets/models/{oil-pumpjack,warehouse}/*.glb', { query: '?url', import: 'default', eager: true });
const startUrl = (slug) => Object.entries(START_URLS).find(([p]) => p.endsWith(`/${slug}/${slug}.glb`))?.[1];

const IN_FLIGHT = 12;      // node requests waiting in the workers at most
const MIN_CELLS = 32;      // the smallest node (step 1: every cell corner)
const OUTSIDE_MIN_CELLS = 512;   // beyond the playing area the nodes stay this coarse (the backdrop: 80 m steps)
const ROOT_CELLS = 4096;   // a root node: 20.48 km
const LOD_FACTOR = 1.8;    // a node splits when the camera is closer than LOD_FACTOR × its size
const MAX_CACHED = 1800;
const SKY = 0xa9c3da;

export class TerrainView {
  /**
   * @param {HTMLElement} host
   * @param {(p: { x: number, z: number }) => void} onPick
   */
  constructor(host, onPick) {
    this.onPick = onPick;
    // the view distance and the field of view (the panel's sliders; the game's settings: 260 / 420 / 700 m, 40–80°)
    this.viewRadius = 420;
    // the game's renderer: no antialiasing, pixel ratio 1 (gfx.js; the panel's "Játék renderere", taken on reload)
    const storedRenderer = localStorage.getItem('terrain-gen.gameRenderer');
    const gameRenderer = storedRenderer === null ? !!(STUDY.gameRenderer ?? 1) : storedRenderer !== '0';
    this.renderer = new THREE.WebGLRenderer({ antialias: !gameRenderer, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(gameRenderer ? 1 : Math.min(devicePixelRatio, 2));
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, this.viewRadius * 0.55, this.viewRadius);
    this.camera = new THREE.PerspectiveCamera(55, 1, 1, this.viewRadius * 1.25);
    // the game's camera (cameraRig.js): the target on the ground, the camera above every roof
    this.controls = new CameraRig(this.camera, this.renderer.domElement,
      (x, z) => (this.t ? this.t.heightAt(x, z) : 0), (x, z) => (this.t ? this.roofAt(x, z) : 0));

    this.hemi = new THREE.HemisphereLight(0xdfeaff, 0x4a5240, 1.25);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff3df, 2.1);
    sun.position.set(-0.6, 1, 0.45);
    this.scene.add(sun);
    /** (its shadow: gfx.js) */
    this.sun = sun;

    // snow in the shader: above the snow line, on surfaces facing up (the winter slider moves the line down)
    this.snowLine = { value: 650 };
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (sh) => {
      sh.uniforms.uSnowLine = this.snowLine;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float rock;\nvarying float vRock;\nvarying vec3 vWPos;\nvarying float vNY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvNY = normal.y;\nvRock = rock;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uSnowLine;
          varying float vRock;
          varying vec3 vWPos;
          varying float vNY;
          float rh1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
          float rvn(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(rh1(i), rh1(i + 1.0), f); }
          // the strata of a cliff wall (4.5): bands 1–3 m thick in the shades of the rock, gently dipping, with a dark
          // seam where one band meets the next
          float rBand(float t) { return floor(rvn(t * 0.32) * 4.0); }
          vec3 rStrata(vec3 p) {
            float t = p.y + 1.6 * sin(p.x * 0.011 + p.z * 0.007) + 0.7 * sin(p.z * 0.023 - p.x * 0.017);
            float b = rBand(t);
            vec3 c = mix(vec3(0.27, 0.25, 0.23), vec3(0.56, 0.52, 0.47), b / 3.0);
            if (rh1(floor(t * 0.32) + 7.0) > 0.7) c *= vec3(1.08, 0.97, 0.88);   // a warmer, iron-stained layer
            if (rBand(t + 0.22) != b) c *= 0.72;
            c *= 0.9 + 0.12 * rh1(floor(p.x * 0.8) * 7.1 + floor(p.z * 0.8) * 3.7 + floor(t * 1.5));
            return c;
          }`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          // on and next to a wall: the face normal, so the rim and the wall's facets are sharp, not smoothed
          if (vRock > 0.02) normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 rfn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
          float wallAmt = step(0.02, vRock) * (1.0 - smoothstep(0.7, 0.95, abs(rfn.y)));
          if (wallAmt > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, rStrata(vWPos), wallAmt);
          float snowAmt = smoothstep(uSnowLine - 18.0, uSnowLine + 18.0, vWPos.y) * smoothstep(0.62, 0.8, vNY) * (1.0 - wallAmt);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), snowAmt);`);
    };

    // the sea: one plane that follows the camera, at the sea level (level 0 is water)
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0x3f7fae, transparent: true, opacity: 0.82 }),
    );
    this.water.position.y = 0.35;
    this.scene.add(this.water);

    // the lakes: one flat water surface per lake, at its own level (4.2)
    this.lakes = new THREE.Group();
    this.scene.add(this.lakes);
    // the river springs (their meshes are the model's, shared: never disposed here)
    this.springs = new THREE.Group();
    this.scene.add(this.springs);

    this.terrainRoot = new THREE.Group();
    this.scene.add(this.terrainRoot);
    this.markers = new THREE.Group();
    this.scene.add(this.markers);
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    /** @type {Map<string, Promise<THREE.Group>>} */
    this.models = new Map();
    // the build test's ghost (4.3): the footprint at its base level, green when it can be built, red when not
    this.ghost = new THREE.Group();
    this.scene.add(this.ghost);

    /** @type {Map<string, { mesh: THREE.Mesh, used: number }>} */
    this.nodes = new Map();
    // the node meshes are built in workers; the page asks for the missing ones and turns the arrays into geometry
    this.index = nodeIndex();
    /** @type {Map<string, { id: number, i0: number, j0: number }>} */
    this.pending = new Map();
    this.worldKey = '';
    this.roadQueue = [];
    this.dirty = [];
    /** @type {{ i: number, j: number, w: number, d: number, base: number }[]} buildings placed since the last frame */
    this.padQueue = [];
    this.frame = 0;
    this.buildTimes = [];
    this.fps = 0;

    this.resize = () => {
      const w = innerWidth, h = innerHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    addEventListener('resize', this.resize);
    this.resize();

    // a click without a drag picks a point
    const el = this.renderer.domElement;
    let down = null;
    el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', (e) => {
      if (!down || e.button !== 0 || this.controls.dragged || Math.abs(e.clientX - down[0]) + Math.abs(e.clientY - down[1]) > 4) return;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), this.camera);
      const hit = ray.intersectObjects(this.terrainRoot.children.filter((m) => m.visible), false)[0];
      if (hit) this.onPick({ x: hit.point.x, z: hit.point.z });
    });

    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  /** @param {import('../../../game/src/sim/terrain/v2/world.js').World} t */
  setTerrain(t) {
    this.t = t;
    for (const n of this.nodes.values()) { n.mesh.geometry.dispose(); n.mesh.removeFromParent(); }
    this.nodes.clear();
    // the view workers build the same world (a new key every time: their answers for the past one are dropped)
    this.worldKey = pool.setWorld(t);
    this.pending.clear();
    this.roadQueue = [];
    this.dirty = [];
    this.padQueue = [];
    this.buildMarkers();
    this.buildLakes();
    this.buildRivers();
    this.buildSprings();
    this.controls.update();
  }

  /** The water of the lakes of the playing area (and its rim): a polygon along each shore line, at the surface. */
  buildLakes() {
    for (const m of [...this.lakes.children]) { /** @type {any} */ (m).geometry.dispose(); m.removeFromParent(); }
    const t = this.t, A = t.rules.area, rim = 2000, n = 96;
    const mat = this.water.material;
    for (const l of t.lakesIn(A.x0 - rim, A.z0 - rim, A.x1 + rim, A.z1 + rim)) {
      const shape = new THREE.Shape();
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * 2 * Math.PI, dx = Math.cos(ang), dz = Math.sin(ang);
        // the shore along this direction: the first point where lakeS reaches 1 (so the water never spreads over a
        // headland or an island behind it), then refined by bisection; slightly outwards, under the rim
        const S = 1;
        let a = 0, b = 0;
        while (b < lakeReach(l.r) && t.lakeS(l, l.x + dx * b, l.z + dz * b) < S) { a = b; b += 4; }
        for (let it = 0; it < 10; it++) { const m = (a + b) / 2; if (t.lakeS(l, l.x + dx * m, l.z + dz * m) < S) a = m; else b = m; }
        const r = a + 3;
        if (k === 0) shape.moveTo(dx * r, -dz * r); else shape.lineTo(dx * r, -dz * r);
      }
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), mat);
      mesh.position.set(l.x, l.surface + 0.35, l.z);
      this.lakes.add(mesh);
    }
  }

  /**
   * The water of the rivers near the playing area: a ribbon along each polyline at its surface, which steps down one
   * level at a time (small rapids); a little wider than the water, so its edges hide under the banks.
   */
  buildRivers() {
    const t = this.t, A = t.rules.area, rim = 2000;
    if (!t.riversIn) return;
    for (const rv of t.riversIn(A.x0 - rim, A.z0 - rim, A.x1 + rim, A.z1 + rim)) {
      const p = rv.pts, n = p.length / 4, pos = new Float32Array(n * 2 * 3), idx = [];
      const nor = new Float32Array(n * 2 * 3);
      for (let k = 0; k < n; k++) {
        const o = k * 4, a = Math.max(0, k - 1) * 4, b = Math.min(n - 1, k + 1) * 4;
        let dx = p[b] - p[a], dz = p[b + 1] - p[a + 1];
        const l = Math.sqrt(dx * dx + dz * dz) || 1; dx /= l; dz /= l;
        // every river a few cm apart: where two meet their ribbons overlap, and at the same height they flickered
        const w = p[o + 3] + 1.5, y = Math.floor(p[o + 2]) + 0.35 + (rv.id % 8) * 0.03;
        pos.set([p[o] - dz * w, y, p[o + 1] + dx * w, p[o] + dz * w, y, p[o + 1] - dx * w], k * 6);
        // in a sharp bend the inner edge of a wide river would step backwards and fold the ribbon over itself:
        // there it stays where it was (the water still covers the bend)
        if (k > 0) for (const e of [0, 3]) {
          const c = k * 6 + e, q = c - 6;
          if ((pos[c] - pos[q]) * dx + (pos[c + 2] - pos[q + 2]) * dz <= 0) { pos[c] = pos[q]; pos[c + 2] = pos[q + 2]; }
        }
        nor[k * 6 + 1] = 1; nor[k * 6 + 4] = 1;
        if (k + 1 < n) idx.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3);   // facing up
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));   // flat water: always up (never dark)
      g.setIndex(idx);
      // opaque (the lakes' water colour over its bed): two overlapping transparent ribbons would darken each other
      this.riverMat ??= new THREE.MeshLambertMaterial({ color: 0x3b78a5, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
      this.lakes.add(new THREE.Mesh(g, this.riverMat));
    }
  }

  /**
   * A spring at the source of every river (its first point): the model's origin on the ribbon's water at that point,
   * its front (+Z, the model's -Y) downstream, so the water flows out of the cave into the ribbon.
   */
  buildSprings() {
    for (const o of [...this.springs.children]) o.removeFromParent();
    const t = this.t, A = t.rules.area, rim = 2000;
    if (!t.riversIn || !SPRING_URL) return;
    const token = this.springToken = {};
    this.springModel ??= this.loader.loadAsync(SPRING_URL).then((g) => g.scene.getObjectByName('Spring_LOD0'));
    this.springModel.then((proto) => {
      if (!proto || token !== this.springToken) return;
      /** @type {number[][]} */
      const seen = [];
      for (const rv of t.riversIn(A.x0 - rim, A.z0 - rim, A.x1 + rim, A.z1 + rim)) {
        const p = rv.pts, n = p.length / 4;
        if (n < 2) continue;
        const x = p[0], z = p[1];
        if (seen.some(([a, b]) => (a - x) * (a - x) + (b - z) * (b - z) < 400)) continue;   // two rivers from one source
        seen.push([x, z]);
        const k = Math.min(n - 1, 6) * 4;   // the way the water leaves (over the first metres of the ribbon)
        const o = proto.clone();
        o.position.set(x, Math.floor(p[2]) + 0.35 + (rv.id % 8) * 0.03, z);   // the ribbon's water there (buildRivers)
        o.rotation.set(0, Math.atan2(p[k] - x, p[k + 1] - z), 0);
        this.springs.add(o);
      }
    });
  }

  /**
   * The time of day for the study (0 = day, 1 = night): the light dims and the sky and the fog turn dark blue, so the
   * lit things (the lighthouses' beams) can be judged. The game's day–night cycle is
   * spec/lighting-shadows-particles.md (Napszakok); this is only a preview of the night end of it.
   * @param {number} n
   */
  setNight(n) {
    this.hemi.intensity = 1.25 * (1 - 0.78 * n);
    this.sun.intensity = 2.1 * (1 - 0.92 * n);
    const sky = new THREE.Color(SKY).lerp(new THREE.Color(0x0b1626), n);
    /** @type {THREE.Color} */ (this.scene.background).copy(sky);
    /** @type {THREE.Fog} */ (this.scene.fog).color.copy(sky);
  }

  /** @param {number} w 0 = summer, 1 = full snow cover */
  setWinter(w) {
    const line = this.t ? this.t.cfg.snowLine : 650;
    this.snowLine.value = line * (1 - w) - 20 * w;
  }

  /**
   * The camera may not leave the playing area (rules.area: a square around the 3 × 3 grid of home places, half the
   * home spacing beyond the outer ones; decision 2026-12-14): the world is endless, the playing area is not. The
   * target is held inside (so dragging along the edge slides).
   */
  keepInRange() {
    const t = this.t;
    if (!t || !t.rules.area) return;
    const tgt = this.controls.target, A = t.rules.area;
    tgt.x = Math.min(A.x1, Math.max(A.x0, tgt.x));
    tgt.z = Math.min(A.z1, Math.max(A.z0, tgt.z));
  }

  /** Moves the view to a point (the camera keeps its turn, tilt and distance). */
  focus(x, z) {
    this.controls.target.set(x, this.t.heightAt(x, z), z);
    this.controls.update();
  }

  /** The ground or the top of a settlement or a building under a point: the camera stays above it (as in the game). */
  roofAt(x, z) {
    const t = this.t, i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    const ground = t.heightAt(x, z);
    let y = ground;
    const s = t.settlements.settlementsIn(i, j, 1, 1)[0];
    if (s) y = Math.max(y, s.pad + (footprints.models[s.slug]?.h ?? 0));
    for (const b of t.buildings.in(i, j, 1, 1)) y = Math.max(y, ground + (footprints.models[b.slug]?.h ?? 0));
    return y;
  }

  /** The view distance (m): the terrain, the fog and the far plane (as the game's renderDistance). */
  setViewDistance(r) {
    this.viewRadius = r;
    this.camera.far = r * 1.25;
    this.camera.updateProjectionMatrix();
  }

  /** The field of view (degrees, vertical). */
  setFov(deg) {
    this.camera.fov = deg;
    this.camera.updateProjectionMatrix();
  }

  buildMarkers() {
    // the start buildings share the loaded models' geometry: only the poles and lines are disposed
    for (const c of [...this.markers.children]) { if (!c.userData.model) c.traverse((o) => o.geometry?.dispose()); c.removeFromParent(); }
    for (const c of [...this.ghost.children]) { /** @type {any} */ (c).geometry.dispose(); c.removeFromParent(); }
    const t = this.t;
    t.homes.forEach((h, k) => {
      const color = new THREE.Color(HOME_COLORS[k]);
      const y = t.heightAt(h.x, h.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 60, 8), new THREE.MeshBasicMaterial({ color }));
      pole.position.set(h.x, y + 30, h.z);
      this.markers.add(pole);
      // the start buildings (a pumpjack 1 × 3, a warehouse 3 × 5 cells) on the base level of their footprint (4.3)
      const place = (slug, w, d, dx, dz) => {
        const i = Math.floor(h.x / CELL) + dx, j = Math.floor(h.z / CELL) + dz;
        const p = buildProbe(t, i, j, w, d);
        t.buildings.add(slug, i, j, w, d);   // (the vegetation keeps off it)
        this.addPads([{ i, j, w, d, base: p.base }]);
        this.model(slug).then((m) => {
          if (this.t !== t) return;
          const o = placeCopy(m);
          o.userData.model = true;
          o.position.set((i + w / 2) * CELL, p.base, (j + d / 2) * CELL);
          this.markers.add(o);
          this.smoke?.track(o);
        });
      };
      for (const b of START_BUILDINGS) place(b.slug, b.w, b.d, b.di, b.dj);
      // the guarantee zone
      const pts = [];
      for (let a = 0; a <= 96; a++) {
        const ang = (a / 96) * Math.PI * 2;
        const x = h.x + Math.cos(ang) * t.cfg.homeZone, z = h.z + Math.sin(ang) * t.cfg.homeZone;
        pts.push(new THREE.Vector3(x, t.heightAt(x, z) + 2, z));
      }
      this.markers.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color })));
    });
  }

  /** A model of assets/models/ (loaded once). @param {string} slug */
  model(slug) {
    let p = this.models.get(slug);
    if (!p) {
      p = this.loader.loadAsync(startUrl(slug)).then((g) => centred(g.scene));
      this.models.set(slug, p);
    }
    return p;
  }

  /** The build test's ghost: the footprint as a slab at the base level, and a frame. @param {import('../../../game/src/sim/terrain/v2/buildProbe.js').Probe} p */
  showProbe(p) {
    for (const c of [...this.ghost.children]) { /** @type {any} */ (c).geometry.dispose(); c.removeFromParent(); }
    const ok = p.reasons.length === 0, color = ok ? 0x3ad16b : 0xe04848;
    const W = p.w * CELL, D = p.d * CELL, x = (p.i + p.w / 2) * CELL, z = (p.j + p.d / 2) * CELL;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W, 1, D), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false }));
    slab.position.set(x, p.base - 0.5, z);
    // the frame from the lowest corner to the highest: how much has to be cut and filled
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, Math.max(1, p.high - p.low), D)),
      new THREE.LineBasicMaterial({ color }));
    frame.position.set(x, (p.high + p.low) / 2, z);
    this.ghost.add(slab, frame);
  }

  /** Drops the built nodes over a cell rectangle (fine ones only), so they are built again (a new road graded them). */
  invalidate(i0, j0, i1, j1) {
    for (const [key, n] of this.nodes) {
      const [cells, ni, nj] = key.split(':').map(Number);
      if (cells / QUADS > 2 || ni > i1 || nj > j1 || ni + cells < i0 || nj + cells < j0) continue;
      n.stale = true;   // (it stays drawn until its new mesh arrives: no hole, no coarser stand-in flashing)
    }
    for (const key of [...this.pending.keys()]) {
      const [cells, ni, nj] = key.split(':').map(Number);
      if (cells / QUADS > 2 || ni > i1 || nj > j1 || ni + cells < i0 || nj + cells < j0) continue;
      this.pending.delete(key);   // its answer was built without the new road: dropped, asked again
    }
  }

  /** A node's mesh from the arrays a mesh worker built. */
  nodeMesh(i0, j0, pos, nor, col, rock) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('rock', new THREE.BufferAttribute(rock, 1));   // 1 on a cliff wall (meshBuild.js cliffMarks)
    g.setIndex(new THREE.BufferAttribute(this.index.slice(), 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.receiveShadow = true;   // (the sun's shadow at SHADOWS MEDIUM, gfx.js)
    mesh.position.set(i0 * CELL, 0, j0 * CELL);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  }

  /** A mesh worker's node: kept if it is still the one asked for (not invalidated by a road since, not a past world). */
  onMesh(nodeKey, m) {
    const p = this.pending.get(nodeKey);
    if (!p || p.id !== m.id || m.key !== this.worldKey) return;
    this.pending.delete(nodeKey);
    this.buildTimes.push(m.ms);
    if (this.buildTimes.length > 120) this.buildTimes.shift();
    const mesh = this.nodeMesh(p.i0, p.j0, m.pos, m.nor, m.col, m.rock);
    // a node built again (a road arrived near it): the new mesh takes the old one's place in the same frame
    const old = this.nodes.get(nodeKey);
    mesh.visible = !!old?.mesh.visible;
    if (old) { old.mesh.geometry.dispose(); old.mesh.removeFromParent(); }
    this.terrainRoot.add(mesh);
    this.nodes.set(nodeKey, { mesh, used: this.frame });
  }

  /** Placed buildings: the ground under them levelled to their base (meshBuild.js flattenPads), their nodes again. */
  addPads(pads) {
    this.padQueue.push(...pads);
  }

  /** New roads (in the order the page added them): to the mesh workers, and their nodes built again. */
  addRoads(links, rect) {
    this.roadQueue.push(...links);
    this.dirty.push(rect);
  }

  /** The nodes the camera wants: a quadtree, split near the camera. */
  selectNodes() {
    const cam = this.camera.position, tgt = this.controls.target, R = this.viewRadius;
    const camH = Math.max(0, cam.y - tgt.y);
    const RC = ROOT_CELLS * CELL, out = [];
    const visit = (i0, j0, cells) => {
      const size = cells * CELL, x0 = i0 * CELL, z0 = j0 * CELL;
      const dx = Math.max(x0 - cam.x, 0, cam.x - (x0 + size)), dz = Math.max(z0 - cam.z, 0, cam.z - (z0 + size));
      const dxz = Math.sqrt(dx * dx + dz * dz);
      if (dxz > R) return;
      const d = Math.sqrt(dxz * dxz + camH * camH);
      // beyond the playing area (and a 1 km rim) only the coarse backdrop: no fine nodes are built there
      const A = this.t.rules.area, rim = 1000;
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

  updateNodes() {
    const want = this.selectNodes();
    const show = new Set(), missing = [];
    for (const w of want) {
      const key = `${w.cells}:${w.i0}:${w.j0}`;
      const node = this.nodes.get(key);
      if (node) {
        node.used = this.frame; show.add(node);
        if (node.stale) missing.push({ ...w, key });   // built again in the background
        continue;
      }
      missing.push({ ...w, key });
      // until it is built, a built ancestor stands in
      let { i0, j0, cells } = w;
      while (cells < ROOT_CELLS) {
        cells *= 2; i0 = Math.floor(i0 / cells) * cells; j0 = Math.floor(j0 / cells) * cells;
        const anc = this.nodes.get(`${cells}:${i0}:${j0}`);
        if (anc) { anc.used = this.frame; show.add(anc); break; }
      }
    }
    // ask the mesh workers for the missing nodes, nearest first (a few at a time, so a far one does not hold back a
    // near one after the camera moved)
    missing.sort((a, b) => a.d - b.d);
    for (const m of missing) {
      if (this.pending.size >= IN_FLIGHT) break;
      if (this.pending.has(m.key)) continue;
      const nodeKey = m.key;
      const id = pool.run({ build: true, i0: m.i0, j0: m.j0, cells: m.cells }, (r) => this.onMesh(nodeKey, r));
      this.pending.set(nodeKey, { id, i0: m.i0, j0: m.j0 });
    }
    // requests no longer wanted (the camera moved on) are forgotten, so they do not block new ones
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

  loop(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.fps = this.fps * 0.95 + (dt > 0 ? 1 / dt : 0) * 0.05;
    this.frame++;
    if (!this.t) return;
    // the game's camera: the keys of this frame, the target kept on the playing area, the camera above the roofs
    this.controls.step(dt);
    this.keepInRange();
    this.controls.update();
    this.water.position.x = Math.round(this.camera.position.x / 1000) * 1000;
    this.water.position.z = Math.round(this.camera.position.z / 1000) * 1000;
    this.scene.fog.far = this.viewRadius;
    this.scene.fog.near = this.viewRadius * 0.55;
    // the roads that arrived since the last frame: to the mesh workers first (in order), then their nodes rebuilt
    if (this.roadQueue.length) {
      pool.broadcast({ roads: this.roadQueue });
      for (const [i0, j0, i1, j1] of this.dirty) this.invalidate(i0, j0, i1, j1);
      this.roadQueue = [];
      this.dirty = [];
    }
    if (this.padQueue.length) {
      pool.broadcast({ pads: this.padQueue });
      for (const p of this.padQueue) this.invalidate(p.i - 2, p.j - 2, p.i + p.w + 1, p.j + p.d + 1);
      this.padQueue = [];
    }
    this.updateNodes();
    this.onFrame?.(this.controls.target);
    this.renderer.render(this.scene, this.camera);
  }

  stats() {
    const avg = this.buildTimes.length ? this.buildTimes.reduce((a, b) => a + b, 0) / this.buildTimes.length : 0;
    let visible = 0;
    for (const n of this.nodes.values()) if (n.mesh.visible) visible++;
    return { fps: this.fps, buildMs: avg, nodes: visible, cached: this.nodes.size, missing: this.missing ?? 0, triangles: this.renderer.info.render.triangles };
  }
}
