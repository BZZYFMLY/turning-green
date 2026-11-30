import Phaser from 'phaser';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import modelUrl from '../../../assets/models/excavator/excavator.glb?url';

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
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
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
    };
    addEventListener('resize', this.resize);
    this.resize();

    const rotate = document.getElementById('rotate');
    this.onRotate = () => {
      this.controls.autoRotate = !this.controls.autoRotate;
      rotate.textContent = this.controls.autoRotate ? 'Pause rotation' : 'Resume rotation';
    };
    const spin = document.getElementById('spin');
    this.onSpin = () => {
      if (!this.action) return;
      this.action.paused = !this.action.paused;
      spin.textContent = this.action.paused ? 'Play animation' : 'Pause animation';
    };
    spin.addEventListener('click', this.onSpin);
    const speed = document.getElementById('speed');
    this.onSpeed = () => { if (this.mixer) this.mixer.timeScale = parseFloat(speed.value); };
    speed.addEventListener('input', this.onSpeed);
    this.onReset = () => this.resetCamera();
    rotate.addEventListener('click', this.onRotate);
    document.getElementById('reset').addEventListener('click', this.onReset);

    new GLTFLoader().load(modelUrl, (gltf) => {
      this.model = gltf.scene;
      this.scene3.add(this.model);
      // The GLB carries a skinned rig (Root > Swing > Boom > Stick > Bucket + hydraulic cylinders)
      // and the looping clips "Dig" and "Swing". Both drive the same bones, so only one plays at a time.
      this.mixer = new THREE.AnimationMixer(this.model);
      const select = document.getElementById('clip');
      for (const c of gltf.animations) select.add(new Option(c.name, c.name));
      this.play = (name) => {
        this.action?.stop();
        const clip = THREE.AnimationClip.findByName(gltf.animations, name);
        if (clip) { this.action = this.mixer.clipAction(clip); this.action.play(); }
      };
      this.onClip = () => this.play(select.value);
      select.addEventListener('change', this.onClip);
      this.play(THREE.AnimationClip.findByName(gltf.animations, 'Dig') ? 'Dig' : gltf.animations[0]?.name);
      select.value = this.action?.getClip().name ?? '';
      this.model.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
      const s = new THREE.Box3().setFromObject(this.model).getSize(new THREE.Vector3());
      document.getElementById('info').textContent =
        `excavator: ${s.y.toFixed(2)} m high, ${s.x.toFixed(2)} x ${s.z.toFixed(2)} m, clip ${this.action ? this.action.getClip().name + ' ' + this.action.getClip().duration.toFixed(1) + ' s' : 'missing'}`;
    }, undefined, (e) => { document.getElementById('info').textContent = 'Load failed: ' + e.message; });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
  }

  resetCamera() {
    this.camera.position.set(9, 6, 12);
    this.controls.target.set(0, 1.5, 0);
    this.controls.update();
  }

  update(_time, delta) {
    this.mixer?.update(delta / 1000);
    this.controls.update();
    this.renderer.render(this.scene3, this.camera);
  }

  cleanup() {
    removeEventListener('resize', this.resize);
    document.getElementById('rotate').removeEventListener('click', this.onRotate);
    document.getElementById('spin').removeEventListener('click', this.onSpin);
    document.getElementById('speed').removeEventListener('input', this.onSpeed);
    document.getElementById('clip').removeEventListener('change', this.onClip);
    this.mixer?.stopAllAction();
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
