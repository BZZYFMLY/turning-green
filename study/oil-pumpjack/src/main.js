import Phaser from 'phaser';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import modelUrl from '../../../assets/models/oil-pumpjack/oil-pumpjack.glb?url';

// Phaser owns the scene lifecycle and the update loop (headless: no Phaser canvas);
// Three.js owns the single visible canvas and is rendered from Scene.update.
// The glTF "Pumping" clip is a skeletal animation, so it is played by THREE.AnimationMixer
// (Phaser's sprite AnimationManager does not play glTF skeletons).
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
    sun.position.set(12, 20, 14);
    this.scene3.add(sun);
    this.scene3.add(new THREE.GridHelper(20, 20, 0x666666, 0x333840));

    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 1.0;
    this.resetCamera();
    this.resize = () => {
      const w = innerWidth, h = innerHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    addEventListener('resize', this.resize);
    this.resize();

    this.clock = new THREE.Clock();
    this.playing = true;
    const $ = (id) => document.getElementById(id);
    this.onPlay = () => {
      this.playing = !this.playing;
      if (this.action) this.action.paused = !this.playing;
      $('play').textContent = this.playing ? 'Pause pumping' : 'Resume pumping';
    };
    this.onSkeleton = () => {
      if (!this.helper) return;
      this.helper.visible = !this.helper.visible;
      $('skeleton').textContent = this.helper.visible ? 'Hide skeleton' : 'Show skeleton';
    };
    this.onRotate = () => {
      this.controls.autoRotate = !this.controls.autoRotate;
      $('rotate').textContent = this.controls.autoRotate ? 'Pause rotation' : 'Resume rotation';
    };
    this.onReset = () => this.resetCamera();
    this.onSpeed = (e) => {
      const v = parseFloat(e.target.value);
      if (this.mixer) this.mixer.timeScale = v;
      $('speedv').textContent = v.toFixed(2) + 'x';
    };
    $('play').addEventListener('click', this.onPlay);
    $('skeleton').addEventListener('click', this.onSkeleton);
    $('rotate').addEventListener('click', this.onRotate);
    $('reset').addEventListener('click', this.onReset);
    $('speed').addEventListener('input', this.onSpeed);

    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(modelUrl, (gltf) => {
      this.model = gltf.scene;
      this.scene3.add(this.model);
      let skinned = null;
      this.model.traverse((o) => {
        if (o.isSkinnedMesh) { skinned = o; o.frustumCulled = false; }
      });
      if (skinned) {
        this.helper = new THREE.SkeletonHelper(this.model);
        this.helper.visible = false;
        this.helper.material.depthTest = false;
        this.helper.material.linewidth = 2;
        this.scene3.add(this.helper);
      }
      this.mixer = new THREE.AnimationMixer(this.model);
      const clip = gltf.animations[0];
      if (clip) {
        this.action = this.mixer.clipAction(clip);
        this.action.play();
      }
      const s = new THREE.Box3().setFromObject(this.model).getSize(new THREE.Vector3());
      const bones = skinned ? skinned.skeleton.bones.map((b) => b.name).join(', ') : 'none';
      $('info').innerHTML =
        `oil-pumpjack: ${s.x.toFixed(2)} x ${s.z.toFixed(2)} m footprint, ${s.y.toFixed(2)} m high<br>` +
        `clip: ${clip ? `${clip.name}, ${clip.duration.toFixed(2)} s loop` : 'none'}<br>bones: ${bones}`;
    }, undefined, (e) => { $('info').textContent = 'Load failed: ' + e.message; });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
  }

  resetCamera() {
    this.camera.position.set(15, 9, 8);
    this.controls.target.set(0, 3, 0);
    this.controls.update();
  }

  update() {
    const dt = this.clock.getDelta();
    if (this.mixer && this.playing) this.mixer.update(dt);
    this.controls.update();
    this.renderer.render(this.scene3, this.camera);
  }

  cleanup() {
    const $ = (id) => document.getElementById(id);
    removeEventListener('resize', this.resize);
    $('play').removeEventListener('click', this.onPlay);
    $('skeleton').removeEventListener('click', this.onSkeleton);
    $('rotate').removeEventListener('click', this.onRotate);
    $('reset').removeEventListener('click', this.onReset);
    $('speed').removeEventListener('input', this.onSpeed);
    this.mixer?.stopAllAction();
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
