// Pooled smoke particles (one THREE.Points, custom shader), adapted from study/all-assets.
// Spec: spec/environment.md, spec/lighting-shadows-particles.md#részecskék-kötelező, spec/pause-menu.md#füst-és-részecskék.
// The particle cap comes from the PARTICLE QUALITY slider; when it is reached the oldest particle is reused,
// so no visible, working outlet ever goes silent.
import * as THREE from 'three';

const WIND = new THREE.Vector3(0.45, 0, 0.12);
/** Rate and lifetime factors per quality level (the caps are approved, the factors are a proposal). */
const QUALITY = { OFF: { rate: 0, life: 0 }, LOW: { rate: 0.5, life: 0.75 }, MEDIUM: { rate: 0.8, life: 1 }, HIGH: { rate: 1, life: 1 }, ULTRA: { rate: 1.2, life: 1.1 } };
const WHITE = new THREE.Color(1, 1, 1);

/**
 * @typedef {object} Emitter
 * @property {(out: THREE.Vector3) => THREE.Vector3} getPos   current world position of the outlet
 * @property {{rate:number,radius:number,speed:number,life:number,grow:number,color:THREE.Color}} params
 * @property {number} scale      size factor (cards show scaled models)
 * @property {number} rateMul    e.g. 0.5 for a stopped building
 * @property {number} alphaMul   e.g. 0.5 for a stopped building
 * @property {number} whiten     0..1, lighter smoke next to scrubbers
 * @property {number} acc
 */

export class SmokeSystem {
  /** @param {number} maxPool hard allocation; the active cap is set with setCap() */
  constructor(maxPool = 4000) {
    this.max = maxPool;
    this.cap = maxPool;
    this.quality = QUALITY.MEDIUM;
    const n = maxPool;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.amul = new Float32Array(n);
    this.age = new Float32Array(n).fill(1e9); this.life = new Float32Array(n).fill(1);
    this.s0 = new Float32Array(n); this.s1 = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 1 }, uMaxSize: { value: 256 } },
      vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; uniform float uScale; uniform float uMaxSize;
        varying float vA; varying vec3 vC;
        void main() { vA = aAlpha; vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(aSize * uScale / max(-mv.z, 0.1), uMaxSize); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.35, d) * vA;
          if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    /** @type {Set<Emitter>} */
    this.emitters = new Set();
    this.cursor = 0;
    this.tmp = new THREE.Vector3();
    this.tmpC = new THREE.Color();
    this.sphere = new THREE.Sphere();
  }

  /** @param {Omit<Emitter, 'acc'>} e @returns {Emitter} */
  add(e) {
    const em = { scale: 1, rateMul: 1, alphaMul: 1, whiten: 0, ...e, acc: Math.random() };
    this.emitters.add(em);
    return em;
  }
  remove(e) { this.emitters.delete(e); }
  clearEmitters() { this.emitters.clear(); }

  /** @param {keyof QUALITY} level @param {number} cap */
  setQuality(level, cap) {
    this.quality = QUALITY[level] ?? QUALITY.MEDIUM;
    this.cap = Math.min(cap, this.max);
    for (let i = this.cap; i < this.max; i++) { this.age[i] = 1e9; this.alpha[i] = 0; this.size[i] = 0; }
    if (this.cursor >= this.cap) this.cursor = 0;
    this.points.visible = this.cap > 0;
  }

  setScale(heightPx, fovDeg) {
    this.mat.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    this.mat.uniforms.uMaxSize.value = Math.max(64, heightPx * 0.4);
  }

  spawn(e, p) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.cap;
    const q = e.params, s = e.scale;
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * q.radius * s;
    this.pos[i * 3] = p.x + Math.cos(a) * rr; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z + Math.sin(a) * rr;
    this.vel[i * 3] = (Math.random() - 0.5) * 0.15 * s;
    this.vel[i * 3 + 1] = q.speed * s * (0.8 + Math.random() * 0.4);
    this.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.15 * s;
    this.age[i] = 0;
    this.life[i] = q.life * this.quality.life * (0.85 + Math.random() * 0.3);
    this.s0[i] = q.radius * 2 * s; this.s1[i] = q.radius * 2 * q.grow * s;
    const c = this.tmpC.copy(q.color).lerp(WHITE, e.whiten);
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.amul[i] = e.alphaMul;
  }

  /**
   * @param {number} dt seconds
   * @param {{ frustum?: THREE.Frustum, camPos?: THREE.Vector3, farDistance?: number, windScale?: number }} view
   */
  update(dt, view = {}) {
    if (this.cap <= 0) return;
    const ws = view.windScale ?? 1;
    for (const e of this.emitters) {
      const p = e.getPos(this.tmp);
      let rate = e.params.rate * e.rateMul * this.quality.rate;
      if (view.frustum) {
        this.sphere.set(p, 12 * e.scale);
        if (!view.frustum.intersectsSphere(this.sphere)) { e.acc = 0; continue; }   // off-screen outlets pause
      }
      if (view.camPos && view.farDistance && p.distanceTo(view.camPos) > view.farDistance * 0.6) rate *= 0.5;
      e.acc += rate * dt;
      while (e.acc >= 1) { e.acc -= 1; this.spawn(e, p); }
    }
    const { pos, vel, age, life, size, alpha, s0, s1, amul } = this;
    for (let i = 0; i < this.cap; i++) {
      if (age[i] >= life[i]) { alpha[i] = 0; size[i] = 0; continue; }
      age[i] += dt;
      const t = Math.min(age[i] / life[i], 1);
      pos[i * 3] += (vel[i * 3] + WIND.x * ws * t) * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * (1 - 0.35 * t) * dt;
      pos[i * 3 + 2] += (vel[i * 3 + 2] + WIND.z * ws * t) * dt;
      size[i] = s0[i] + (s1[i] - s0[i]) * t;
      alpha[i] = Math.min(t / 0.08, 1) * (1 - t) * 0.55 * amul[i];
    }
    for (const k of ['position', 'aSize', 'aAlpha', 'aColor']) this.geo.attributes[k].needsUpdate = true;
  }

  prewarm(seconds, view) { for (let t = 0; t < seconds; t += 0.1) this.update(0.1, view); }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.emitters.clear();
  }
}
