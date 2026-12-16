import Phaser from 'phaser';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import modelUrl from '../../../assets/models/power-station/power-station.glb?url';
import { createSmoke, isSmokeMarker } from './smoke.js';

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
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 1000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.scene3.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(20, 40, 25);
    this.scene3.add(sun);
    this.scene3.add(new THREE.GridHelper(20, 20, 0x666666, 0x333840));

    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.2;
    this.resetCamera();
    this.resize = () => {
      const w = innerWidth, h = innerHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.smoke.setScale(h * this.renderer.getPixelRatio(), this.camera.fov);
    };
    addEventListener('resize', this.resize);
    this.smoke = createSmoke();
    this.scene3.add(this.smoke.points);
    this.resize();

    const rotate = document.getElementById('rotate');
    this.onRotate = () => {
      this.controls.autoRotate = !this.controls.autoRotate;
      rotate.textContent = this.controls.autoRotate ? 'Pause rotation' : 'Resume rotation';
    };
    this.onReset = () => this.resetCamera();
    rotate.addEventListener('click', this.onRotate);
    document.getElementById('reset').addEventListener('click', this.onReset);

    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(modelUrl, (gltf) => {
      this.model = gltf.scene;
      this.scene3.add(this.model);
      this.model.updateMatrixWorld(true);
      let emitters = 0;
      this.model.traverse((node) => {
        if (!isSmokeMarker(node)) return;
        this.smoke.add(node);
        emitters++;
      });
      if (emitters) this.smoke.prewarm(8);
      const s = new THREE.Box3().setFromObject(this.model).getSize(new THREE.Vector3());
      document.getElementById('info').textContent =
        `power-station: ${s.x.toFixed(2)} x ${s.z.toFixed(2)} m footprint, ${s.y.toFixed(2)} m high` + (emitters ? ` [smoke: ${emitters}]` : '');
    }, undefined, (e) => { document.getElementById('info').textContent = 'Load failed: ' + e.message; });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
  }

  resetCamera() {
    this.camera.position.set(38, 27, 54);
    this.controls.target.set(0, 15.5, 0);
    this.controls.update();
  }

  update(_time, delta) {
    this.smoke.update(Math.min(delta / 1000, 0.1));
    this.controls.update();
    this.renderer.render(this.scene3, this.camera);
  }

  cleanup() {
    removeEventListener('resize', this.resize);
    document.getElementById('rotate').removeEventListener('click', this.onRotate);
    document.getElementById('reset').removeEventListener('click', this.onReset);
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
