import Phaser from 'phaser';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// Every matching GLB from the repo's assets/models/ (bundled as URLs, loaded on demand).
const urls = import.meta.glob('../../../assets/models/plane-*/*.glb', { query: '?url', import: 'default', eager: true });
const VARIANTS = Object.entries(urls)
  .map(([path, url]) => ({ slug: path.split('/').at(-1).replace('.glb', ''), url }))
  .sort((a, b) => a.slug.localeCompare(b.slug, 'en', { numeric: true }));

// Phaser owns the scene lifecycle and the update loop (headless: no Phaser canvas);
// Three.js owns the single visible canvas and is rendered from Scene.update.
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
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    this.size = 20;

    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.8;
    this.resize = () => {
      const w = innerWidth, h = innerHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    addEventListener('resize', this.resize);
    this.resize();

    const select = document.getElementById('variant');
    for (const v of VARIANTS) select.add(new Option(v.slug, v.slug));
    this.onSelect = () => this.loadVariant(select.value);
    select.addEventListener('change', this.onSelect);

    const rotate = document.getElementById('rotate');
    this.onRotate = () => {
      this.controls.autoRotate = !this.controls.autoRotate;
      rotate.textContent = this.controls.autoRotate ? 'Pause rotation' : 'Resume rotation';
    };
    this.onReset = () => this.resetCamera();
    rotate.addEventListener('click', this.onRotate);
    document.getElementById('reset').addEventListener('click', this.onReset);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    if (VARIANTS.length) this.loadVariant(VARIANTS[0].slug);
    else document.getElementById('info').textContent = 'No plane GLB found in assets/models/.';
  }

  // not `load`: that name is the Phaser Scene LoaderPlugin
  loadVariant(slug) {
    const v = VARIANTS.find((x) => x.slug === slug);
    const info = document.getElementById('info');
    info.textContent = `Loading ${slug}...`;
    const token = (this.token = (this.token ?? 0) + 1);
    this.loader.load(v.url, (gltf) => {
      if (token !== this.token) return; // a newer selection won
      this.disposeModel();
      this.model = gltf.scene;
      this.scene3.add(this.model);
      // the first clip (Prop_Spin: spinning propellers) loops, as in the game
      this.mixer = gltf.animations.length ? new THREE.AnimationMixer(this.model) : null;
      this.mixer?.clipAction(gltf.animations[0]).play();
      const s = new THREE.Box3().setFromObject(this.model).getSize(new THREE.Vector3());
      this.size = Math.max(s.x, s.z);
      this.grid?.removeFromParent();
      this.grid?.geometry.dispose();
      this.grid?.material.dispose();
      this.grid = new THREE.GridHelper(this.size + 10, (this.size + 10) / (this.size > 40 ? 5 : 1), 0x666666, 0x333840);
      this.scene3.add(this.grid);
      let tris = 0;
      this.model.traverse((o) => { if (o.isMesh) tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
      info.textContent = `${slug}: ${s.x.toFixed(1)} x ${s.z.toFixed(1)} m footprint, ${s.y.toFixed(1)} m high, ${tris} tris`
        + (gltf.animations.length ? `, clip ${gltf.animations[0].name}` : '');
      this.resetCamera();
    }, undefined, (e) => { info.textContent = 'Load failed: ' + e.message; });
  }

  resetCamera() {
    const d = this.size;
    this.camera.position.set(d * 0.75, d * 0.6, d * 0.95);
    this.controls.target.set(0, d * 0.04, 0);
    this.controls.update();
  }

  update(_time, delta) {
    this.mixer?.update(delta / 1000);
    this.controls.update();
    this.renderer.render(this.scene3, this.camera);
  }

  disposeModel() {
    if (!this.model) return;
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.model.removeFromParent();
    this.model.traverse((o) => {
      o.geometry?.dispose();
      [].concat(o.material ?? []).forEach((m) => m.dispose());
    });
    this.model = null;
  }

  cleanup() {
    removeEventListener('resize', this.resize);
    document.getElementById('variant').removeEventListener('change', this.onSelect);
    document.getElementById('rotate').removeEventListener('click', this.onRotate);
    document.getElementById('reset').removeEventListener('click', this.onReset);
    this.disposeModel();
    this.controls.dispose();
    this.scene3.traverse((o) => {
      o.geometry?.dispose();
      [].concat(o.material ?? []).forEach((m) => m.dispose());
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

new Phaser.Game({ type: Phaser.HEADLESS, width: 1, height: 1, parent: 'game', banner: false, scene: ViewerScene });
