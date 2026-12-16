import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import classes from '../classes.json';   // class name -> model slugs; one column per class
import hiddenList from '../hidden.json';   // models left out of the sheet (the old landscape decorations)

// Every GLB in assets/models/ is picked up automatically.
const found = import.meta.glob('../../../assets/models/*/*.glb', { query: '?url', import: 'default', eager: true });
const GAP = 2;
const entries = Object.entries(found)
  .map(([path, url]) => ({ name: path.split('/').pop().replace(/\.glb$/, ''), url }))
  .filter((e) => !hiddenList.hidden.includes(e.name))
  .sort((a, b) => a.name.localeCompare(b.name));
// Group by class: one column per class (stacked towards -Z), columns side by side along X.
// Models not listed in classes.json go to the last column "Other".
const classOf = new Map(Object.entries(classes).flatMap(([c, names]) => names.map((n) => [n, c])));
const columns = [...Object.keys(classes), 'Other'].map((name) => ({ name, items: [] }));
for (const e of entries) (columns.find((c) => c.name === classOf.get(e.name)) ?? columns[columns.length - 1]).items.push(e);
const cols = columns.filter((c) => c.items.length);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x15181d);
const cam = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 10000);
const r = new THREE.WebGLRenderer({ antialias: true });
r.setSize(innerWidth, innerHeight);
document.body.appendChild(r.domElement);
const ctl = new OrbitControls(cam, r.domElement);
scene.add(new THREE.HemisphereLight(0xdff1ff, 0x59606b, 1.5));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(30, 60, 40);
scene.add(sun);

const human = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 1.3, 4, 12), new THREE.MeshStandardMaterial({ color: 0x4aa3ff }));
human.position.set(-2, 0.9, 0);
scene.add(human);

const labels = [];
const list = document.getElementById('list');
function label(text, cls, obj, onlySelected = false) {
  const d = document.createElement('div');
  d.className = 'lbl ' + cls;
  d.textContent = text;
  document.body.appendChild(d);
  labels.push({ d, obj, onlySelected });
  return d;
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
      emitters.push({ node, pos: p, rate: u.rate ?? 6, radius: u.radius ?? 0.4, speed: u.speed ?? 1.2,
        life: u.life ?? 6, grow: u.grow ?? 3, color: tmp.set(u.color ?? '#555555').clone(), acc: 0 });
    },
    get count() { return emitters.length; },
    update(dt) {
      for (const e of emitters) {
        e.node.getWorldPosition(e.pos);   // the outlet may ride on an animated bone (excavator Swing)
        e.acc += e.rate * dt; while (e.acc >= 1) { e.acc -= 1; spawn(e); }
      }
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

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const assets = [];   // { name, obj, lbl, row } for click selection
const mixers = [];   // models that ship a glTF animation clip are played with an AnimationMixer
let playing = true;
let x = 0, maxH = 2, minZ = 0;
for (const col of cols) {
let colW = 0, zc = 0;
const head = document.createElement('div');
head.className = 'colhead';
head.textContent = col.name;
list.appendChild(head);
for (const { name, url } of col.items) {
  try {
    const gltf = await loader.loadAsync(url);
    const o = gltf.scene;
    o.traverse((m) => { if (m.isSkinnedMesh) m.frustumCulled = false; });   // skinned bounds do not follow the pose
    const b = new THREE.Box3().setFromObject(o);
    const s = b.getSize(new THREE.Vector3());
    o.position.x += x - b.min.x;
    o.position.y -= Math.max(b.min.y, 0);   // models that float are dropped to the ground; sunken parts (lake bed) stay below it
    o.position.z += zc - b.max.z;   // front edge at the current depth, the next model goes behind (-Z)
    scene.add(o);
    o.updateMatrixWorld(true);
    let emitterCount = 0;
    o.traverse((m) => { if (m.name.startsWith('Smoke_') && m.userData.emitter === 'smoke') { smoke.add(m); emitterCount++; } });
    let dims = `${name}: ${s.x.toFixed(2)} x ${s.y.toFixed(2)} x ${s.z.toFixed(2)} m`;
    if (gltf.animations.length) {
      const mixer = new THREE.AnimationMixer(o);
      // several clips drive the same bones and would blend: play only the first one
      mixer.clipAction(gltf.animations[0]).play();
      mixers.push(mixer);
      dims += `  [animated: ${gltf.animations[0].name}${gltf.animations.length > 1 ? ' (+' + (gltf.animations.length - 1) + ' more clips)' : ''}]`;
    }
    if (emitterCount) dims += `  [smoke: ${emitterCount}]`;
    const lbl = label(dims, '', o, true);   // a model's label is only shown while it is selected
    const row = document.createElement('div');
    row.className = 'row';
    row.textContent = dims;
    row.addEventListener('click', () => select(assets.find((a) => a.obj === o)));
    list.appendChild(row);
    assets.push({ name, obj: o, lbl, row });
    colW = Math.max(colW, s.x);
    zc -= s.z + GAP;
    maxH = Math.max(maxH, s.y);
  } catch (e) {
    list.insertAdjacentHTML('beforeend', `<div style="color:#f66">${name}: failed to load (${e.message})</div>`);
  }
}
const tag = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
tag.position.set(x + colW / 2, 0, 1);
tag.visible = false;
scene.add(tag);
tag.updateMatrixWorld(true);
label(col.name, 'col', tag);
minZ = Math.min(minZ, zc);
x += colW + GAP * 3;
}


// ---- selection: click an asset (or its list row) to outline it in yellow ----
let selected = null;
const selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd23f);
selBox.visible = false;
scene.add(selBox);
function select(a) {
  if (selected) { selected.lbl.classList.remove('sel'); selected.row.classList.remove('sel'); }
  selected = a ?? null;
  selBox.visible = !!selected;
  if (selected) {
    selBox.box.setFromObject(selected.obj);
    selected.lbl.classList.add('sel'); selected.row.classList.add('sel');
  }
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let down = null;
r.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
r.domElement.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;   // a drag is an orbit, not a click
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, cam);
  const hit = ray.intersectObjects(assets.map((a) => a.obj), true)[0];
  select(hit ? assets.find((a) => { let n = hit.object; while (n) { if (n === a.obj) return true; n = n.parent; } return false; }) : null);
});

const maxX = Math.max(x, 10);
const depth = Math.max(-minZ, 10);
const gridSize = Math.ceil(Math.max(maxX, depth) + 10);
const grid = new THREE.GridHelper(gridSize, gridSize, 0x4a525e, 0x2a2f38);
grid.position.set(maxX / 2 - 2, 0, minZ / 2);
scene.add(grid);
ctl.target.set(maxX / 2, maxH / 3, minZ / 2);
cam.position.set(maxX / 2, maxH * 1.2 + depth * 0.4, Math.max(maxX * 0.6, maxH * 2) + depth * 0.5);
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
    l.d.style.display = v.z < 1 && (!l.onlySelected || l.d.classList.contains('sel')) ? '' : 'none';
  }
});
