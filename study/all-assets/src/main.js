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
scene.background = new THREE.Color(0x15181d);
const cam = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 5000);
const r = new THREE.WebGLRenderer({ antialias: true });
r.setSize(innerWidth, innerHeight);
document.body.appendChild(r.domElement);
const ctl = new OrbitControls(cam, r.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.6));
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
    const isNew = name === NEW;
    let dims = `${name}: ${s.x.toFixed(2)} x ${s.y.toFixed(2)} x ${s.z.toFixed(2)} m`;
    if (gltf.animations.length) {
      const mixer = new THREE.AnimationMixer(o);
      for (const clip of gltf.animations) mixer.clipAction(clip).play();
      mixers.push(mixer);
      dims += `  [animated: ${gltf.animations.map((c) => c.name).join(', ')}]`;
    }
    if (isNew) scene.add(new THREE.Box3Helper(new THREE.Box3().setFromObject(o), 0xffd23f));
    label(dims + (isNew ? '  (NEW)' : ''), isNew ? 'new' : '', o);
    list.insertAdjacentHTML('beforeend', `<div>${isNew ? `<b class="new">${dims} (NEW)</b>` : dims}</div>`);
    x += s.x + GAP;
    maxH = Math.max(maxH, s.y);
  } catch (e) {
    list.insertAdjacentHTML('beforeend', `<div style="color:#f66">${name}: failed to load (${e.message})</div>`);
  }
}

const maxX = Math.max(x, 10);
const grid = new THREE.GridHelper(Math.ceil(maxX + 10), Math.ceil(maxX + 10), 0x888888, 0x333a44);
grid.position.x = maxX / 2 - 2;
scene.add(grid);
ctl.target.set(maxX / 2, maxH / 3, 0);
cam.position.set(maxX / 2, maxH * 1.2 + 4, Math.max(maxX * 0.7, maxH * 3));
ctl.update();

addEventListener('resize', () => {
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  r.setSize(innerWidth, innerHeight);
});

if (mixers.length) {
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
  if (playing) for (const m of mixers) m.update(dt);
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
