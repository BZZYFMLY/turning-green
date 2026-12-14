// The 3D view of the study (plans/map-generation-plan.md 3.2, 7.): the endless terrain as a quadtree of mesh nodes.
// Near the camera the nodes are small (32 cells, one vertex per cell corner: exactly the simulation's levels),
// farther away they are larger with the same vertex count, so the vertex budget stays flat however far one looks.
// Vertical skirts hide the cracks between nodes of different sizes. Presentation only: it reads src/gen/.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CELL } from './gen/terrain.js';
import { biomeOf } from './gen/biome.js';
import { hash3, unit } from './gen/noise.js';
import { BIOME_COLOR, HOME_COLORS } from './colors.js';

const QUADS = 32;          // quads per node side
const MIN_CELLS = 32;      // the smallest node (step 1: every cell corner)
const ROOT_CELLS = 4096;   // a root node: 20.48 km
const LOD_FACTOR = 1.8;    // a node splits when the camera is closer than LOD_FACTOR × its size
const BUILD_BUDGET_MS = 9; // mesh building per frame
const MAX_CACHED = 1800;
const SKY = 0xa9c3da;

export class TerrainView {
  /**
   * @param {HTMLElement} host
   * @param {(p: { x: number, z: number }) => void} onPick
   */
  constructor(host, onPick) {
    this.onPick = onPick;
    this.viewRadius = 9000;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 2500, this.viewRadius);
    this.camera = new THREE.PerspectiveCamera(50, 1, 8, 40000);
    this.camera.position.set(-700, 700, 900);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 40, 0);
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 25;
    this.controls.maxDistance = 16000;
    this.controls.screenSpacePanning = false;
    this.controls.enableDamping = true;

    this.scene.add(new THREE.HemisphereLight(0xdfeaff, 0x4a5240, 1.25));
    const sun = new THREE.DirectionalLight(0xfff3df, 2.1);
    sun.position.set(-0.6, 1, 0.45);
    this.scene.add(sun);

    // snow in the shader: above the snow line, on surfaces facing up (the winter slider moves the line down)
    this.snowLine = { value: 650 };
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (sh) => {
      sh.uniforms.uSnowLine = this.snowLine;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vWY;\nvarying float vNY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;\nvNY = normal.y;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSnowLine;\nvarying float vWY;\nvarying float vNY;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float snowAmt = smoothstep(uSnowLine - 18.0, uSnowLine + 18.0, vWY) * smoothstep(0.62, 0.8, vNY);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), snowAmt);`);
    };

    // the sea: one plane that follows the camera, at the sea level (level 0 is water)
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0x3f7fae, transparent: true, opacity: 0.82 }),
    );
    this.water.position.y = 0.35;
    this.scene.add(this.water);

    this.terrainRoot = new THREE.Group();
    this.scene.add(this.terrainRoot);
    this.markers = new THREE.Group();
    this.scene.add(this.markers);

    /** @type {Map<string, { mesh: THREE.Mesh, used: number }>} */
    this.nodes = new Map();
    this.frame = 0;
    this.buildTimes = [];
    this.fps = 0;
    this.keys = new Set();

    this.resize = () => {
      const w = innerWidth, h = innerHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    addEventListener('resize', this.resize);
    this.resize();
    addEventListener('keydown', (e) => { if (e.target === document.body) this.keys.add(e.key.toLowerCase()); });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));

    // a click without a drag picks a point
    const el = this.renderer.domElement;
    let down = null;
    el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', (e) => {
      if (!down || Math.abs(e.clientX - down[0]) + Math.abs(e.clientY - down[1]) > 4) return;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), this.camera);
      const hit = ray.intersectObjects(this.terrainRoot.children.filter((m) => m.visible), false)[0];
      if (hit) this.onPick({ x: hit.point.x, z: hit.point.z });
    });

    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  /** @param {import('./gen/world.js').World} t */
  setTerrain(t) {
    this.t = t;
    for (const n of this.nodes.values()) { n.mesh.geometry.dispose(); n.mesh.removeFromParent(); }
    this.nodes.clear();
    this.buildMarkers();
    this.controls.target.y = t.heightAt(this.controls.target.x, this.controls.target.z);
  }

  /** @param {number} w 0 = summer, 1 = full snow cover */
  setWinter(w) {
    const line = this.t ? this.t.cfg.snowLine : 650;
    this.snowLine.value = line * (1 - w) - 20 * w;
  }

  /** Moves the view to a point, keeping the camera's offset. */
  focus(x, z) {
    const off = this.camera.position.clone().sub(this.controls.target);
    const y = this.t.heightAt(x, z);
    this.controls.target.set(x, y, z);
    this.camera.position.set(x + off.x, y + off.y, z + off.z);
  }

  buildMarkers() {
    for (const c of [...this.markers.children]) { c.traverse((o) => o.geometry?.dispose()); c.removeFromParent(); }
    const t = this.t;
    t.homes.forEach((h, k) => {
      const color = new THREE.Color(HOME_COLORS[k]);
      const y = t.heightAt(h.x, h.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 60, 8), new THREE.MeshBasicMaterial({ color }));
      pole.position.set(h.x, y + 30, h.z);
      this.markers.add(pole);
      // the start buildings as boxes of their footprints (a pumpjack 1 × 3, a warehouse 3 × 5 cells)
      const box = (w, d, hgt, dx, dz, c) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w * CELL, hgt, d * CELL), new THREE.MeshLambertMaterial({ color: c }));
        const x = h.x + dx * CELL + (w * CELL) / 2, z = h.z + dz * CELL + (d * CELL) / 2;
        m.position.set(x, t.heightAt(x, z) + hgt / 2, z);
        this.markers.add(m);
      };
      box(1, 3, 6, 3, -1, 0x555a60);
      box(3, 5, 8, -5, -2, 0x9a8f7a);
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

  /** Builds one node's mesh: (QUADS + 1)² corner vertices plus the skirts. */
  buildNode(i0, j0, cells) {
    const t = this.t, step = cells / QUADS, n = QUADS, N = n + 3, span = step * CELL;
    const raw = new Float32Array(N * N);
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) raw[b * N + a] = t.rawAt((i0 + (a - 1) * step) * CELL, (j0 + (b - 1) * step) * CELL);
    const lv = (idx) => Math.floor(raw[idx] + 0.5);
    const V = (n + 1) * (n + 1), S = 4 * (n + 1);
    const pos = new Float32Array((V + S) * 3), nor = new Float32Array((V + S) * 3), col = new Float32Array((V + S) * 3);
    const seed = t.seed;
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) {
      const idx = (b + 1) * N + (a + 1), v = b * (n + 1) + a, level = lv(idx);
      // under water the ground is drawn lower (presentation only: the levels stay), so the shore line does not
      // flicker between the sea surface and a sea floor only a fraction of a metre below it
      const y = level > 0 ? level : level - 2.5;
      pos[v * 3] = a * span; pos[v * 3 + 1] = y; pos[v * 3 + 2] = b * span;
      // smooth shading from the unrounded height, so the 1 m steps of gentle slopes do not show as facets
      const hx = (raw[idx + 1] - raw[idx - 1]) / (2 * span), hz = (raw[idx + N] - raw[idx - N]) / (2 * span);
      const il = 1 / Math.sqrt(hx * hx + 1 + hz * hz);
      nor[v * 3] = -hx * il; nor[v * 3 + 1] = il; nor[v * 3 + 2] = -hz * il;
      const steep = Math.max(Math.abs(lv(idx + 1) - level), Math.abs(lv(idx - 1) - level), Math.abs(lv(idx + N) - level), Math.abs(lv(idx - N) - level)) / step;
      const gi = i0 + a * step, gj = j0 + b * step;
      const biome = biomeOf(level, steep, t.moistureAt(gi * CELL, gj * CELL), Infinity);
      const c = BIOME_COLOR[biome], k = (0.93 + 0.12 * unit(hash3(seed, gi, gj))) / 255;
      col[v * 3] = c[0] * k; col[v * 3 + 1] = c[1] * k; col[v * 3 + 2] = c[2] * k;
    }
    // skirts: every edge vertex again, lowered (hides the cracks next to larger nodes)
    const edges = [];
    for (let a = 0; a <= n; a++) edges.push(a);                       // north
    for (let a = 0; a <= n; a++) edges.push(n * (n + 1) + a);         // south
    for (let b = 0; b <= n; b++) edges.push(b * (n + 1));             // west
    for (let b = 0; b <= n; b++) edges.push(b * (n + 1) + n);         // east
    const drop = 8 + span * 2;
    edges.forEach((src, e) => {
      const v = V + e;
      pos[v * 3] = pos[src * 3]; pos[v * 3 + 1] = pos[src * 3 + 1] - drop; pos[v * 3 + 2] = pos[src * 3 + 2];
      for (let q = 0; q < 3; q++) { nor[v * 3 + q] = nor[src * 3 + q]; col[v * 3 + q] = col[src * 3 + q]; }
    });
    const idx = [];
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const v00 = b * (n + 1) + a, v10 = v00 + 1, v01 = v00 + n + 1, v11 = v01 + 1;
      idx.push(v00, v01, v10, v10, v01, v11);
    }
    for (let s = 0; s < 4; s++) for (let a = 0; a < n; a++) {
      const e0 = s * (n + 1) + a, top0 = edges[e0], top1 = edges[e0 + 1], bot0 = V + e0, bot1 = V + e0 + 1;
      idx.push(top0, bot0, top1, top1, bot0, bot1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.position.set(i0 * CELL, 0, j0 * CELL);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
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
      if (cells > MIN_CELLS && d < size * LOD_FACTOR) {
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
      if (node) { node.used = this.frame; show.add(node); continue; }
      missing.push({ ...w, key });
      // until it is built, a built ancestor stands in
      let { i0, j0, cells } = w;
      while (cells < ROOT_CELLS) {
        cells *= 2; i0 = Math.floor(i0 / cells) * cells; j0 = Math.floor(j0 / cells) * cells;
        const anc = this.nodes.get(`${cells}:${i0}:${j0}`);
        if (anc) { anc.used = this.frame; show.add(anc); break; }
      }
    }
    missing.sort((a, b) => a.d - b.d);
    const t0 = performance.now();
    for (const m of missing) {
      if (performance.now() - t0 > BUILD_BUDGET_MS) break;
      const s = performance.now();
      const mesh = this.buildNode(m.i0, m.j0, m.cells);
      this.buildTimes.push(performance.now() - s);
      if (this.buildTimes.length > 120) this.buildTimes.shift();
      this.terrainRoot.add(mesh);
      const node = { mesh, used: this.frame };
      this.nodes.set(m.key, node);
      show.add(node);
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
    // WASD / arrows move the target along the ground, faster when zoomed out
    const fwd = new THREE.Vector3().subVectors(this.controls.target, this.camera.position).setY(0).normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const dist = this.camera.position.distanceTo(this.controls.target);
    const move = new THREE.Vector3();
    if (this.keys.has('w') || this.keys.has('arrowup')) move.add(fwd);
    if (this.keys.has('s') || this.keys.has('arrowdown')) move.sub(fwd);
    if (this.keys.has('d') || this.keys.has('arrowright')) move.add(right);
    if (this.keys.has('a') || this.keys.has('arrowleft')) move.sub(right);
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(dist * 0.9 * dt);
      this.controls.target.add(move);
      this.camera.position.add(move);
    }
    this.controls.update();
    // the target stays on the ground, the camera above it
    const ty = this.t.heightAt(this.controls.target.x, this.controls.target.z);
    const dy = ty - this.controls.target.y;
    this.controls.target.y = ty;
    this.camera.position.y += dy;
    const minY = Math.max(0, this.t.heightAt(this.camera.position.x, this.camera.position.z)) + 12;
    if (this.camera.position.y < minY) this.camera.position.y = minY;
    this.water.position.x = Math.round(this.camera.position.x / 1000) * 1000;
    this.water.position.z = Math.round(this.camera.position.z / 1000) * 1000;
    this.scene.fog.far = this.viewRadius;
    this.scene.fog.near = this.viewRadius * 0.55;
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
