import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import config from '../new-asset.json';

// Every GLB in assets/models/ is picked up automatically.
const found = import.meta.glob('../../../assets/models/*/*.glb', { query: '?url', import: 'default', eager: true });
const NEW = config.new;
const GAP = 2;
const entries = Object.entries(found)
  .map(([path, url]) => ({ name: path.split('/').pop().replace(/\.glb$/, ''), url }))
  .sort((a, b) => a.name.localeCompare(b.name));
// The new asset goes last, at the far right.
entries.sort((a, b) => (a.name === NEW) - (b.name === NEW));

const scene = new THREE.Scene();
// blue sky (vertical gradient) and a bright grass-green ground
const skyCanvas = document.createElement('canvas');
skyCanvas.width = 2; skyCanvas.height = 256;
const sg = skyCanvas.getContext('2d');
const grad = sg.createLinearGradient(0, 0, 0, 256);
grad.addColorStop(0, '#2f86e0'); grad.addColorStop(1, '#bfe4ff');
sg.fillStyle = grad; sg.fillRect(0, 0, 2, 256);
const sky = new THREE.CanvasTexture(skyCanvas);
sky.colorSpace = THREE.SRGBColorSpace;
scene.background = sky;
const cam = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 10000);
const r = new THREE.WebGLRenderer({ antialias: true });
r.setSize(innerWidth, innerHeight);
document.body.appendChild(r.domElement);
const ctl = new OrbitControls(cam, r.domElement);
scene.add(new THREE.HemisphereLight(0xdff1ff, 0x6f8a55, 1.5));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(30, 60, 40);
scene.add(sun);

const human = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 1.3, 4, 12), new THREE.MeshStandardMaterial({ color: 0x4aa3ff }));
human.position.set(-2, 0.9, 0);
scene.add(human);

const labels = [];
const list = document.getElementById('list');
function label(text, cls, obj) {
  const d = document.createElement('div');
  d.className = 'lbl ' + cls;
  d.textContent = text;
  document.body.appendChild(d);
  labels.push({ d, obj });
}
label('human 1.8 m', '', human);

// ---- smoke: one pooled THREE.Points system for every Smoke_* node found in the loaded models ----
// A model marks an outlet with an Empty named Smoke_<Part> whose glTF extras (node.userData) hold
// emitter="smoke", rate (particles/s), radius (m), speed (m/s), life (s), grow (size factor), color (hex).
const MAX_PARTICLES = 4000;
const WIND = new THREE.Vector3(0.45, 0, 0.12);
const smoke = (() => {
  const pos = new Float32Array(MAX_PARTICLES * 3), size = new Float32Array(MAX_PARTICLES);
  const alpha = new Float32Array(MAX_PARTICLES), col = new Float32Array(MAX_PARTICLES * 3);
  const vel = new Float32Array(MAX_PARTICLES * 3), age = new Float32Array(MAX_PARTICLES).fill(1e9);
  const life = new Float32Array(MAX_PARTICLES), s0 = new Float32Array(MAX_PARTICLES), s1 = new Float32Array(MAX_PARTICLES);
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
  function spawn(e) {
    const i = cursor; cursor = (cursor + 1) % MAX_PARTICLES;
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * e.radius;
    pos[i * 3] = e.pos.x + Math.cos(a) * rr; pos[i * 3 + 1] = e.pos.y; pos[i * 3 + 2] = e.pos.z + Math.sin(a) * rr;
    const v = e.speed * (0.8 + Math.random() * 0.4);
    vel[i * 3] = (Math.random() - 0.5) * 0.15; vel[i * 3 + 1] = v; vel[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
    age[i] = 0; life[i] = e.life * (0.85 + Math.random() * 0.3);
    s0[i] = e.radius * 2.0; s1[i] = e.radius * 2.0 * e.grow;
    col[i * 3] = e.color.r; col[i * 3 + 1] = e.color.g; col[i * 3 + 2] = e.color.b;
  }
  return {
    points,
    add(node) {
      const u = node.userData;
      const p = new THREE.Vector3(); node.getWorldPosition(p);
      emitters.push({ pos: p, rate: u.rate ?? 6, radius: u.radius ?? 0.4, speed: u.speed ?? 1.2,
        life: u.life ?? 6, grow: u.grow ?? 3, color: tmp.set(u.color ?? '#555555').clone(), acc: 0 });
    },
    get count() { return emitters.length; },
    update(dt) {
      for (const e of emitters) { e.acc += e.rate * dt; while (e.acc >= 1) { e.acc -= 1; spawn(e); } }
      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (age[i] >= life[i]) { alpha[i] = 0; size[i] = 0; continue; }
        age[i] += dt;
        const t = Math.min(age[i] / life[i], 1);
        pos[i * 3] += (vel[i * 3] + WIND.x * t) * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * (1 - 0.35 * t) * dt;
        pos[i * 3 + 2] += (vel[i * 3 + 2] + WIND.z * t) * dt;
        size[i] = s0[i] + (s1[i] - s0[i]) * t;
        alpha[i] = Math.min(t / 0.08, 1) * (1 - t) * 0.55;
      }
      for (const k of ['position', 'aSize', 'aAlpha', 'aColor']) geo.attributes[k].needsUpdate = true;
    },
    prewarm(seconds) { for (let t = 0; t < seconds; t += 0.1) this.update(0.1); },
    setScale(heightPx, fovDeg) { mat.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2)); },
  };
})();
scene.add(smoke.points);

const loader = new GLTFLoader();
const mixers = [];   // models that ship a glTF animation clip are played with an AnimationMixer
let playing = true;
let x = 0, maxH = 2;
for (const { name, url } of entries) {
  try {
    const gltf = await loader.loadAsync(url);
    const o = gltf.scene;
    o.traverse((m) => { if (m.isSkinnedMesh) m.frustumCulled = false; });   // skinned bounds do not follow the pose
    const b = new THREE.Box3().setFromObject(o);
    const s = b.getSize(new THREE.Vector3());
    o.position.x += x - b.min.x;
    o.position.y -= b.min.y;
    o.position.z -= (b.min.z + b.max.z) / 2;
    scene.add(o);
    o.updateMatrixWorld(true);
    let emitterCount = 0;
    o.traverse((m) => { if (m.name.startsWith('Smoke_') && m.userData.emitter === 'smoke') { smoke.add(m); emitterCount++; } });
    const isNew = name === NEW;
    let dims = `${name}: ${s.x.toFixed(2)} x ${s.y.toFixed(2)} x ${s.z.toFixed(2)} m`;
    if (gltf.animations.length) {
      const mixer = new THREE.AnimationMixer(o);
      for (const clip of gltf.animations) mixer.clipAction(clip).play();
      mixers.push(mixer);
      dims += `  [animated: ${gltf.animations.map((c) => c.name).join(', ')}]`;
    }
    if (isNew) scene.add(new THREE.Box3Helper(new THREE.Box3().setFromObject(o), 0xffd23f));
    if (emitterCount) dims += `  [smoke: ${emitterCount}]`;
    label(dims + (isNew ? '  (NEW)' : ''), isNew ? 'new' : '', o);
    list.insertAdjacentHTML('beforeend', `<div>${isNew ? `<b class="new">${dims} (NEW)</b>` : dims}</div>`);
    x += s.x + GAP;
    maxH = Math.max(maxH, s.y);
  } catch (e) {
    list.insertAdjacentHTML('beforeend', `<div style="color:#f66">${name}: failed to load (${e.message})</div>`);
  }
}

const maxX = Math.max(x, 10);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: 0x3f7d2c }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.02;               // just below the models' base so nothing z-fights
scene.add(ground);
const grid = new THREE.GridHelper(Math.ceil(maxX + 10), Math.ceil(maxX + 10), 0x28521a, 0x2f6320);
grid.position.x = maxX / 2 - 2;
grid.position.y = 0.0;
scene.add(grid);
ctl.target.set(maxX / 2, maxH / 3, 0);
cam.position.set(maxX / 2, maxH * 1.2 + 4, Math.max(maxX * 0.7, maxH * 3));
ctl.update();

addEventListener('resize', () => {
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  r.setSize(innerWidth, innerHeight);
});

smoke.prewarm(8);
if (mixers.length || smoke.count) {
  const btn = document.createElement('button');
  btn.textContent = 'Pause animations';
  btn.style.cssText = 'margin-top:6px';
  btn.addEventListener('click', () => {
    playing = !playing;
    btn.textContent = playing ? 'Pause animations' : 'Resume animations';
  });
  document.getElementById('hud').appendChild(btn);
}

const timer = new THREE.Timer();
const v = new THREE.Vector3(), bb = new THREE.Box3();
r.setAnimationLoop(() => {
  timer.update();
  const dt = timer.getDelta();
  if (playing) { for (const m of mixers) m.update(dt); smoke.update(Math.min(dt, 0.1)); }
  smoke.setScale(innerHeight * r.getPixelRatio(), cam.fov);
  ctl.update();
  r.render(scene, cam);
  for (const l of labels) {
    bb.setFromObject(l.obj);
    bb.getCenter(v);
    v.y = bb.max.y;
    v.project(cam);
    l.d.style.left = (v.x * 0.5 + 0.5) * innerWidth + 'px';
    l.d.style.top = (-v.y * 0.5 + 0.5) * innerHeight - 4 + 'px';
    l.d.style.display = v.z < 1 ? '' : 'none';
  }
});
