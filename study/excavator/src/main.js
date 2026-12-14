import Phaser from 'phaser';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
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
      this.smoke.setScale(h * this.renderer.getPixelRatio(), this.camera.fov);
    };
    addEventListener('resize', this.resize);
    this.smoke = this.createSmoke();
    this.scene3.add(this.smoke.points);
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

    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(modelUrl, (gltf) => {
      this.model = gltf.scene;
      this.scene3.add(this.model);
      this.model.updateMatrixWorld(true);
      let emitters = 0;
      this.model.traverse((m) => {
        if (m.name.startsWith('Smoke_') && m.userData.emitter === 'smoke') {
          this.smoke.add(m);
          emitters++;
        }
      });
      if (emitters) this.smoke.prewarm(6);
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
        `excavator: ${s.y.toFixed(2)} m high, ${s.x.toFixed(2)} x ${s.z.toFixed(2)} m, clip ${this.action ? this.action.getClip().name + ' ' + this.action.getClip().duration.toFixed(1) + ' s' : 'missing'}` +
        (emitters ? ` [smoke: ${emitters}]` : '');
    }, undefined, (e) => { document.getElementById('info').textContent = 'Load failed: ' + e.message; });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
  }

  createSmoke() {
    const MAX = 600;   // plenty for one model
    const WIND = new THREE.Vector3(0.45, 0, 0.12);
    const pos = new Float32Array(MAX * 3), size = new Float32Array(MAX);
    const alpha = new Float32Array(MAX), col = new Float32Array(MAX * 3);
    const vel = new Float32Array(MAX * 3), age = new Float32Array(MAX).fill(1e9);
    const life = new Float32Array(MAX), s0 = new Float32Array(MAX), s1 = new Float32Array(MAX);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 1 } },
      vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; uniform float uScale;
        varying float vA; varying vec3 vC;
        void main() { vA = aAlpha; vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(-mv.z, 0.1); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.35, d) * vA;
          if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }`,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    const emitters = [];
    let cursor = 0;
    const tmp = new THREE.Color();
    const spawn = (e) => {
      const i = cursor; cursor = (cursor + 1) % MAX;
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * e.radius;
      pos[i * 3] = e.pos.x + Math.cos(a) * rr; pos[i * 3 + 1] = e.pos.y; pos[i * 3 + 2] = e.pos.z + Math.sin(a) * rr;
      vel[i * 3] = (Math.random() - 0.5) * 0.15;
      vel[i * 3 + 1] = e.speed * (0.8 + Math.random() * 0.4);
      vel[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
      age[i] = 0; life[i] = e.life * (0.85 + Math.random() * 0.3);
      s0[i] = e.radius * 2.0; s1[i] = e.radius * 2.0 * e.grow;
      col[i * 3] = e.color.r; col[i * 3 + 1] = e.color.g; col[i * 3 + 2] = e.color.b;
    };
    return {
      points,
      add(node) {
        const u = node.userData;
        const p = new THREE.Vector3(); node.getWorldPosition(p);
        emitters.push({
          pos: p, node, rate: u.rate ?? 6, radius: u.radius ?? 0.4, speed: u.speed ?? 1.2,
          life: u.life ?? 6, grow: u.grow ?? 3, color: tmp.set(u.color ?? '#555555').clone(), acc: 0,
        });
      },
      update(dt) {
        for (const e of emitters) {
          e.node.getWorldPosition(e.pos);   // the outlet may ride on an animated bone
          e.acc += e.rate * dt; while (e.acc >= 1) { e.acc -= 1; spawn(e); }
        }
        for (let i = 0; i < MAX; i++) {
          if (age[i] >= life[i]) { alpha[i] = 0; size[i] = 0; continue; }
          age[i] += dt;
          const t = Math.min(age[i] / life[i], 1);
          pos[i * 3] += (vel[i * 3] + WIND.x * t) * dt;
          pos[i * 3 + 1] += vel[i * 3 + 1] * (1 - 0.35 * t) * dt;
          pos[i * 3 + 2] += (vel[i * 3 + 2] + WIND.z * t) * dt;
          size[i] = s0[i] + (s1[i] - s0[i]) * t;
          alpha[i] = Math.min(t / 0.08, 1) * (1 - t) * 0.55;
        }
        for (const k of ['position', 'aSize', 'aAlpha', 'aColor']) geo.attributes[k].needsUpdate = true;
      },
      prewarm(seconds) { for (let t = 0; t < seconds; t += 0.1) this.update(0.1); },
      setScale(heightPx, fovDeg) { mat.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2)); },
    };
  }

  resetCamera() {
    this.camera.position.set(9, 6, 12);
    this.controls.target.set(0, 1.5, 0);
    this.controls.update();
  }

  update(_time, delta) {
    this.mixer?.update(delta / 1000);
    this.smoke?.update(Math.min(delta / 1000, 0.05));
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
