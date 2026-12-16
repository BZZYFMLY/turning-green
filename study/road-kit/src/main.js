import Phaser from 'phaser';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import straightUrl from '../../../assets/models/road-straight/road-straight.glb?url';
import curveUrl from '../../../assets/models/road-curve/road-curve.glb?url';
import tUrl from '../../../assets/models/road-t/road-t.glb?url';
import crossUrl from '../../../assets/models/road-cross/road-cross.glb?url';
import endUrl from '../../../assets/models/road-end/road-end.glb?url';
import villageUrl from '../../../assets/models/village-50-a/village-50-a.glb?url';

const CELL = 5;
const PIECES = { 'road-straight': straightUrl, 'road-curve': curveUrl, 'road-t': tUrl, 'road-cross': crossUrl, 'road-end': endUrl };
// Connection masks of the models as built (bit 1 << dir; 0 N = -z, 1 E = +x, 2 S = +z, 3 W = -x).
const CANON = { 'road-straight': 0b0101, 'road-curve': 0b0110, 'road-t': 0b1110, 'road-cross': 0b1111, 'road-end': 0b0100 };
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
const dirOf = (dx, dz) => (dz < 0 ? 0 : dx > 0 ? 1 : dz > 0 ? 2 : 3);
const yawOf = (r) => -r * Math.PI / 2;   // same turn convention as the game (config/buildings.js)
// mask -> piece + quarter turns, built by turning the canonical masks exactly like the renderer turns the model.
const TILE = {};
for (const [slug, mask] of Object.entries(CANON)) {
  for (let r = 0; r < 4; r++) {
    const c = Math.round(Math.cos(yawOf(r))), s = Math.round(Math.sin(yawOf(r)));
    let m = 0;
    for (let d = 0; d < 4; d++) if (mask & (1 << d)) m |= 1 << dirOf(DX[d] * c + DZ[d] * s, -DX[d] * s + DZ[d] * c);
    if (!(m in TILE)) TILE[m] = { slug, r };
  }
}

/** Sample network: two village tiles joined by a road (curves, a T branch with a dead end and a crossroads). */
function sampleNetwork() {
  const masks = new Map();
  const set = (i, j, d) => masks.set(`${i},${j}`, (masks.get(`${i},${j}`) ?? 0) | (1 << d));
  const path = (pts) => {
    for (let k = 0; k + 1 < pts.length; k++) {
      let [i, j] = pts[k];
      const [ti, tj] = pts[k + 1];
      while (i !== ti || j !== tj) {
        const d = dirOf(Math.sign(ti - i), Math.sign(tj - j));
        set(i, j, d);
        i += DX[d]; j += DZ[d];
        set(i, j, (d + 2) % 4);
      }
    }
  };
  // village A: cells 0..9 x 0..9, its east port cell is (10, 4); village B: cells 26..35 x -16..-7, west port (25, -12)
  path([[10, 4], [19, 4], [19, -12], [25, -12]]);
  set(10, 4, 3); set(25, -12, 1);                // into each village's own street
  path([[14, 4], [14, 12]]);                     // T branch ending in a dead end
  path([[22, -18], [22, -4]]);                   // a crossing road: crossroads at (22, -12)
  return { masks, villages: [[0, 0], [26, -16]] };
}

class ViewerScene extends Phaser.Scene {
  constructor() { super('viewer'); }

  create() {
    const host = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(devicePixelRatio);
    host.appendChild(this.renderer.domElement);
    this.scene3 = new THREE.Scene();
    this.scene3.background = new THREE.Color(0x1b1f26);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.scene3.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(60, 120, 80);
    this.scene3.add(sun);
    this.group = new THREE.Group();
    this.scene3.add(this.group);
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.6;
    this.resize = () => {
      this.renderer.setSize(innerWidth, innerHeight);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    };
    addEventListener('resize', this.resize);
    this.resize();

    const select = document.getElementById('variant');
    select.add(new Option('Kit: all pieces', 'kit'));
    select.add(new Option('Sample network (two villages)', 'net'));
    this.onSelect = () => this.show(select.value);
    select.addEventListener('change', this.onSelect);
    const rotate = document.getElementById('rotate');
    this.onRotate = () => {
      this.controls.autoRotate = !this.controls.autoRotate;
      rotate.textContent = this.controls.autoRotate ? 'Pause rotation' : 'Resume rotation';
    };
    this.onReset = () => this.resetCamera();
    rotate.addEventListener('click', this.onRotate);
    document.getElementById('reset').addEventListener('click', this.onReset);

    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const entries = [...Object.entries(PIECES), ['village-50-a', villageUrl]];
    Promise.all(entries.map(([slug, url]) => loader.loadAsync(url).then((g) => [slug, g.scene])))
      .then((list) => {
        this.models = Object.fromEntries(list);
        this.show('kit');
      })
      .catch((e) => { document.getElementById('info').textContent = 'Load failed: ' + e.message; });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
  }

  place(slug, x, z, r) {
    const o = this.models[slug].clone();
    o.position.set(x, 0, z);
    o.rotation.y = yawOf(r);
    this.group.add(o);
  }

  show(view) {
    this.group.clear();
    const info = document.getElementById('info');
    if (view === 'kit') {
      Object.keys(PIECES).forEach((slug, k) => this.place(slug, (k - 2) * 7, 0, 0));
      this.size = 40;
      info.textContent = 'road-straight, road-curve, road-t, road-cross, road-end: 5 x 5 m tiles, 0.3 m embankment';
    } else {
      const { masks, villages } = sampleNetwork();
      for (const [i, j] of villages) this.place('village-50-a', (i + 5) * CELL, (j + 5) * CELL, 0);
      const count = {};
      for (const [key, m] of masks) {
        const [i, j] = key.split(',').map(Number);
        const t = TILE[m];
        count[t.slug] = (count[t.slug] ?? 0) + 1;
        this.place(t.slug, (i + 0.5) * CELL, (j + 0.5) * CELL, t.r);
      }
      this.size = 200;
      info.textContent = 'Tiles: ' + Object.entries(count).map(([s, n]) => `${s} ${n}`).join(', ');
    }
    const box = new THREE.Box3().setFromObject(this.group);
    this.centre = box.getCenter(new THREE.Vector3());
    this.resetCamera();
  }

  resetCamera() {
    const d = this.size ?? 40, c = this.centre ?? new THREE.Vector3();
    this.camera.position.set(c.x + d * 0.6, d * 0.55, c.z + d * 0.8);
    this.controls.target.copy(c);
    this.controls.update();
  }

  update() {
    this.controls.update();
    this.renderer.render(this.scene3, this.camera);
  }

  cleanup() {
    removeEventListener('resize', this.resize);
    document.getElementById('variant').removeEventListener('change', this.onSelect);
    document.getElementById('rotate').removeEventListener('click', this.onRotate);
    document.getElementById('reset').removeEventListener('click', this.onReset);
    this.controls.dispose();
    for (const o of Object.values(this.models ?? {})) {
      o.traverse((n) => { n.geometry?.dispose(); [].concat(n.material ?? []).forEach((m) => m.dispose()); });
    }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

new Phaser.Game({ type: Phaser.HEADLESS, width: 1, height: 1, parent: 'game', banner: false, scene: ViewerScene });
