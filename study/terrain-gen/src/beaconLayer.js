// The lighthouses' turning light (plans/done/map-water-decor-plan.md M11): the model's own light piece (Beacon_Light)
// drawn lit, and two beams sweeping round it, brighter the darker it is (the panel's "Napszak" slider). No light
// source: spec/lighting-shadows-particles.md allows emissive materials and cheap glows at night, no dynamic light
// per building. The lighthouses come from the vegetation layer (game/src/world/terrain/VegLayer.js lighthouseList), one instance each.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const URL = Object.values(import.meta.glob('../../../assets/models/lighthouse/lighthouse.glb', { eager: true, query: '?url', import: 'default' }))[0];
const MAX = 32;              // lighthouses lit at most (the nearest)
const TURN = Math.PI / 5;    // rad/s: a full turn in 10 s
const BEAM_LEN = 180;        // m
const BEAM_R = 14;           // m at the far end
const DIP = 0.035;           // rad: the beams aim slightly down, towards the sea

/** A vertical gradient, opaque at the top (the cone's apex, uv.y = 1), clear at the bottom. */
function fadeTexture() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#fff'); grad.addColorStop(0.35, '#777'); grad.addColorStop(1, '#000');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}

export class BeaconLayer {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    this.night = 0;
    this.angle = 0;
    this.loaded = false;
    /** the lamp's centre in the model's frame */
    this.local = new THREE.Vector3();
    /** @type {Float32Array[]} the lighthouses' instance matrices */
    this.list = [];
    this.tmp = new THREE.Matrix4();
    this.rot = new THREE.Matrix4();
    this.pos = new THREE.Vector3();
  }

  async load() {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(URL);
    /** @type {THREE.Mesh | undefined} */
    let lamp;
    gltf.scene.traverse((o) => { if (o.name === 'Beacon_Light' && /** @type {any} */ (o).isMesh) lamp = /** @type {THREE.Mesh} */ (o); });
    if (!lamp) { console.warn('[beacon] no Beacon_Light in lighthouse.glb'); return; }
    lamp.geometry.computeBoundingBox();
    lamp.geometry.boundingBox.getCenter(this.local);
    // the lamp: the model's light piece, its colour from pale glass (day) to a bright yellow (night)
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6c8 });
    this.lamps = new THREE.InstancedMesh(lamp.geometry, this.lampMat, MAX);
    // the beams: two open cones from the lamp, opposite ways, fading along their length
    const cone = new THREE.ConeGeometry(BEAM_R, BEAM_LEN, 20, 1, true).translate(0, -BEAM_LEN / 2, 0).rotateZ(Math.PI / 2 - DIP);
    const beams = mergeGeometries([cone, cone.clone().rotateY(Math.PI)]);
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff1b0, alphaMap: fadeTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: true,
    });
    this.beams = new THREE.InstancedMesh(beams, this.beamMat, MAX);
    for (const m of [this.lamps, this.beams]) { m.count = 0; m.frustumCulled = false; this.scene.add(m); }
    this.beams.renderOrder = 5;
    this.loaded = true;
    this.setNight(this.night);
  }

  /** @param {number} n 0 = day, 1 = night */
  setNight(n) {
    this.night = n;
    if (!this.loaded) return;
    this.lampMat.color.setRGB(1, 0.96, 0.78).lerp(new THREE.Color(1, 0.86, 0.35), n).multiplyScalar(0.85 + n * 0.6);
    this.beamMat.opacity = Math.max(0, n - 0.15) * 0.5;
    this.beams.visible = this.beamMat.opacity > 0.01;
  }

  /** @param {Float32Array[]} list the lighthouses' instance matrices (nearest first) */
  setLighthouses(list) { this.list = list.slice(0, MAX); }

  /** @param {number} dt seconds */
  update(dt) {
    if (!this.loaded) return;
    this.angle = (this.angle + dt * TURN) % (Math.PI * 2);
    this.rot.makeRotationY(this.angle);
    const n = this.list.length;
    for (let k = 0; k < n; k++) {
      this.tmp.fromArray(this.list[k]);
      this.lamps.setMatrixAt(k, this.tmp);
      // the beams: at the lamp's centre, turning round the vertical (not scaled with the model)
      this.pos.copy(this.local).applyMatrix4(this.tmp);
      const m = this.rot.clone();
      m.makeRotationY(this.angle + k * 1.3).setPosition(this.pos);
      this.beams.setMatrixAt(k, m);
    }
    this.lamps.count = this.beams.count = n;
    this.lamps.instanceMatrix.needsUpdate = this.beams.instanceMatrix.needsUpdate = true;
  }
}
