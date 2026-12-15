// The game's smoke (game/src/fx/SmokeSystem.js, game/src/assets/ModelLibrary.js readEmitterParams; spec/environment.md),
// copied so the study keeps its own three.js; the outlets are the models' Smoke_* nodes.
import * as THREE from 'three';

const WIND = new THREE.Vector3(0.45, 0, 0.12);
/** Rate and lifetime factors per quality level (the caps are approved, the factors are a proposal). */
const QUALITY = { OFF: { rate: 0, life: 0 }, LOW: { rate: 0.5, life: 0.75 }, MEDIUM: { rate: 0.8, life: 1 }, HIGH: { rate: 1, life: 1 }, ULTRA: { rate: 1.2, life: 1.1 } };
const WHITE = new THREE.Color(1, 1, 1);

/**
 * @typedef {object} ParticleParams
 * @property {number} rate      particles per second
 * @property {number} radius    spawn disc radius (m); start size is 2·radius
 * @property {number} speed     vertical start speed (m/s); negative falls
 * @property {number} life      seconds
 * @property {number} grow      size factor at the end of life
 * @property {THREE.Color} color
 * @property {THREE.Color} [colorEnd]  colour at the end of life (default: color)
 * @property {number} [spread]  random horizontal start speed (m/s, default 0.15)
 * @property {number} [gravity] vertical acceleration (m/s², default 0)
 * @property {number} [decay]   rise slow-down over the life (0..1, default 0.35)
 * @property {number} [wind]    wind multiplier (default 1)
 * @property {number} [fadeIn]  share of the life spent fading in (default 0.08)
 * @property {number} [peak]    peak opacity (default 0.55)
 * @property {{x:number,y:number,z:number}} [area] spawn box half-extents instead of the disc
 *
 * @typedef {object} Emitter
 * @property {(out: THREE.Vector3) => THREE.Vector3} getPos   current world position of the outlet
 * @property {ParticleParams} params
 * @property {number} scale      size factor (cards show scaled models)
 * @property {number} rateMul    e.g. 0.5 for a stopped building, 0 for an extra of a stopped building
 * @property {number} alphaMul   e.g. 0.5 for a stopped building
 * @property {number} whiten     0..1, lighter smoke next to scrubbers
 * @property {{every:number,count:number}} [pulse] instead of a steady rate: `count` particles about every `every` seconds
 * @property {number} acc
 */

export class SmokeSystem {
  /**
   * @param {number} maxPool hard allocation; the active cap is set with setQuality()
   * @param {{additive?: boolean, shape?: 'round'|'streak'}} [opts] streak = thin vertical drop (rain)
   */
  constructor(maxPool = 4000, { additive = false, shape = 'round' } = {}) {
    this.max = maxPool;
    this.cap = maxPool;
    this.quality = QUALITY.MEDIUM;
    const n = maxPool;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.c0 = new Float32Array(n * 3); this.c1 = new Float32Array(n * 3); this.fade = new Uint8Array(n);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.amul = new Float32Array(n);
    this.age = new Float32Array(n).fill(1e9); this.life = new Float32Array(n).fill(1);
    this.s0 = new Float32Array(n); this.s1 = new Float32Array(n);
    this.grav = new Float32Array(n); this.dec = new Float32Array(n); this.wm = new Float32Array(n);
    this.fin = new Float32Array(n); this.pk = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 1 }, uMaxSize: { value: 256 }, uStretch: { value: shape === 'streak' ? 6 : 1 } },
      vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; uniform float uScale; uniform float uMaxSize;
        varying float vA; varying vec3 vC;
        void main() { vA = aAlpha; vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(aSize * uScale / max(-mv.z, 0.1), uMaxSize); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uStretch; varying float vA; varying vec3 vC;
        void main() { vec2 q = gl_PointCoord - 0.5; float d = length(vec2(q.x * uStretch, q.y)) * 2.0; float a = smoothstep(1.0, 0.35, d) * vA;
          if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 11 : 10;
    /** @type {Set<Emitter>} */
    this.emitters = new Set();
    this.cursor = 0;
    this.tmp = new THREE.Vector3();
    this.tmpC = new THREE.Color();
    this.sphere = new THREE.Sphere();
  }

  /**
   * scale, rateMul, alphaMul and whiten default to 1, 1, 1 and 0.
   * @param {Omit<Emitter, 'acc' | 'scale' | 'rateMul' | 'alphaMul' | 'whiten'> & Partial<Emitter>} e @returns {Emitter}
   */
  add(e) {
    const em = { scale: 1, rateMul: 1, alphaMul: 1, whiten: 0, ...e, acc: Math.random() * (e.pulse ? e.pulse.every : 1) };
    this.emitters.add(em);
    return em;
  }
  remove(e) { this.emitters.delete(e); }
  clearEmitters() { this.emitters.clear(); }

  /** @param {string} level a PARTICLE QUALITY level (unknown levels use MEDIUM) @param {number} cap */
  setQuality(level, cap) {
    this.quality = QUALITY[level] ?? QUALITY.MEDIUM;
    this.cap = Math.min(cap, this.max);
    for (let i = this.cap; i < this.max; i++) { this.age[i] = 1e9; this.alpha[i] = 0; this.size[i] = 0; }
    if (this.cursor >= this.cap) this.cursor = 0;
    this.points.visible = this.cap > 0;
  }

  /** 1 = round particles, >1 = thin vertical streaks (rain). */
  setStretch(k) { this.mat.uniforms.uStretch.value = k; }

  setScale(heightPx, fovDeg) {
    this.mat.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    this.mat.uniforms.uMaxSize.value = Math.max(64, heightPx * 0.4);
  }

  /** One particle of an emitter (or of a one-shot burst) at world point p. */
  spawn(e, p) {
    if (this.cap <= 0) return;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.cap;
    const q = e.params, s = e.scale ?? 1;
    if (q.area) {
      this.pos[i * 3] = p.x + (Math.random() * 2 - 1) * q.area.x * s;
      this.pos[i * 3 + 1] = p.y + (Math.random() * 2 - 1) * q.area.y * s;
      this.pos[i * 3 + 2] = p.z + (Math.random() * 2 - 1) * q.area.z * s;
    } else {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * q.radius * s;
      this.pos[i * 3] = p.x + Math.cos(a) * rr; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z + Math.sin(a) * rr;
    }
    const spread = (q.spread ?? 0.15) * s;
    this.vel[i * 3] = (Math.random() - 0.5) * spread;
    this.vel[i * 3 + 1] = q.speed * s * (0.8 + Math.random() * 0.4);
    this.vel[i * 3 + 2] = (Math.random() - 0.5) * spread;
    this.age[i] = 0;
    this.life[i] = q.life * this.quality.life * (0.85 + Math.random() * 0.3);
    this.s0[i] = q.radius * 2 * s; this.s1[i] = q.radius * 2 * q.grow * s;
    const c = this.tmpC.copy(q.color).lerp(WHITE, e.whiten ?? 0);
    this.c0[i * 3] = c.r; this.c0[i * 3 + 1] = c.g; this.c0[i * 3 + 2] = c.b;
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    const ce = q.colorEnd ?? c;
    this.c1[i * 3] = ce.r; this.c1[i * 3 + 1] = ce.g; this.c1[i * 3 + 2] = ce.b;
    this.fade[i] = q.colorEnd ? 1 : 0;
    this.amul[i] = e.alphaMul ?? 1;
    this.grav[i] = (q.gravity ?? 0) * s;
    this.dec[i] = q.decay ?? 0.35;
    this.wm[i] = q.wind ?? 1;
    this.fin[i] = q.fadeIn ?? 0.08;
    this.pk[i] = q.peak ?? 0.55;
  }

  /** A one-shot cloud of `count` particles (e.g. construction dust). */
  burst(params, at, count, { scale = 1 } = {}) {
    if (this.cap <= 0) return;
    const e = { params, scale, alphaMul: 1, whiten: 0 };
    for (let k = 0; k < count; k++) this.spawn(e, at);
  }

  /**
   * @param {number} dt seconds
   * @param {{ frustum?: THREE.Frustum, camPos?: THREE.Vector3, farDistance?: number, windScale?: number }} view
   */
  update(dt, view = {}) {
    if (this.cap <= 0) return;
    const ws = view.windScale ?? 1;
    for (const e of this.emitters) {
      if (e.rateMul <= 0) { e.acc = 0; continue; }
      const p = e.getPos(this.tmp);
      if (view.frustum) {
        this.sphere.set(p, 12 * e.scale + (e.params.area ? Math.max(e.params.area.x, e.params.area.z) : 0));
        if (!view.frustum.intersectsSphere(this.sphere)) { e.acc = 0; continue; }   // off-screen outlets pause
      }
      const far = view.camPos && view.farDistance && p.distanceTo(view.camPos) > view.farDistance * 0.6;
      if (e.pulse) {
        e.acc -= dt * e.rateMul * this.quality.rate;
        if (e.acc <= 0) {
          e.acc = e.pulse.every * (0.5 + Math.random());
          const n = Math.max(1, Math.round(e.pulse.count * (far ? 0.5 : 1)));
          for (let k = 0; k < n; k++) this.spawn(e, p);
        }
        continue;
      }
      let rate = e.params.rate * e.rateMul * this.quality.rate;
      if (far) rate *= 0.5;
      e.acc += rate * dt;
      while (e.acc >= 1) { e.acc -= 1; this.spawn(e, p); }
    }
    const { pos, vel, age, life, size, alpha, s0, s1, amul, grav, dec, wm, fin, pk, col, c0, c1, fade } = this;
    for (let i = 0; i < this.cap; i++) {
      if (age[i] >= life[i]) { alpha[i] = 0; size[i] = 0; continue; }
      age[i] += dt;
      const t = Math.min(age[i] / life[i], 1);
      vel[i * 3 + 1] += grav[i] * dt;
      const w = ws * wm[i] * t;
      pos[i * 3] += (vel[i * 3] + WIND.x * w) * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * (1 - dec[i] * t) * dt;
      pos[i * 3 + 2] += (vel[i * 3 + 2] + WIND.z * w) * dt;
      if (pos[i * 3 + 1] < 0.05 && vel[i * 3 + 1] < 0) { age[i] = life[i]; alpha[i] = 0; size[i] = 0; continue; }   // hit the ground
      size[i] = s0[i] + (s1[i] - s0[i]) * t;
      alpha[i] = Math.min(t / fin[i], 1) * (1 - t) * pk[i] * amul[i];
      if (fade[i]) {
        col[i * 3] = c0[i * 3] + (c1[i * 3] - c0[i * 3]) * t;
        col[i * 3 + 1] = c0[i * 3 + 1] + (c1[i * 3 + 1] - c0[i * 3 + 1]) * t;
        col[i * 3 + 2] = c0[i * 3 + 2] + (c1[i * 3 + 2] - c0[i * 3 + 2]) * t;
      }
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

/** game/src/assets/ModelLibrary.js */
export const SMOKE_DEFAULTS = { rate: 6, radius: 0.4, speed: 1.2, life: 6, grow: 3, color: '#555555' };
export function readEmitterParams(u) {
  return {
    rate: u.rate ?? SMOKE_DEFAULTS.rate, radius: u.radius ?? SMOKE_DEFAULTS.radius, speed: u.speed ?? SMOKE_DEFAULTS.speed,
    life: u.life ?? SMOKE_DEFAULTS.life, grow: u.grow ?? SMOKE_DEFAULTS.grow, color: new THREE.Color(u.color ?? SMOKE_DEFAULTS.color),
  };
}
export const isSmokeNode = (o) => o.name.startsWith('Smoke_') && o.userData?.emitter === 'smoke';

/** The outlets of a model scene in its own space: { local, params } each (for instanced vehicles). */
export function outletsOf(scene) {
  scene.updateMatrixWorld(true);
  const out = [];
  scene.traverse((o) => { if (isSmokeNode(o)) out.push({ local: new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), params: readEmitterParams(o.userData) }); });
  return out;
}

/**
 * The smoke of the study: the placed models (settlements, start and industrial buildings) smoke while they are within
 * the view distance, as in the game (game/src/world/SettlementLayer.js, UnitViews.js); the vehicles add their own.
 */
export class SmokeLayer {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    this.sys = new SmokeSystem(4000);
    this.sys.setQuality('MEDIUM', 2500);   // (the game's default particle level)
    scene.add(this.sys.points);
    /** @type {Map<THREE.Object3D, { nodes: THREE.Object3D[], ems: any[] | null }>} */
    this.objs = new Map();
    this.frustum = new THREE.Frustum();
    this.m = new THREE.Matrix4();
    this.p = new THREE.Vector3();
  }

  /** A placed model: its Smoke_* nodes smoke while it is near. */
  track(obj) {
    const nodes = [];
    obj.traverse((o) => { if (isSmokeNode(o)) nodes.push(o); });
    if (nodes.length) this.objs.set(obj, { nodes, ems: null });
  }

  /** Every model forgotten (a new world). */
  clear() {
    for (const r of this.objs.values()) for (const e of r.ems ?? []) this.sys.remove(e);
    this.objs.clear();
  }

  /** @param {number} dt @param {THREE.PerspectiveCamera} camera @param {THREE.Vector3} target @param {number} R view distance */
  update(dt, camera, target, R) {
    for (const [obj, r] of this.objs) {
      let root = obj;
      while (root.parent) root = root.parent;
      if (root !== this.scene) { for (const e of r.ems ?? []) this.sys.remove(e); this.objs.delete(obj); continue; }   // taken away
      const near = obj.getWorldPosition(this.p).distanceTo(target) < R;
      if (near && !r.ems) r.ems = r.nodes.map((n) => this.sys.add({ getPos: (out) => n.getWorldPosition(out), params: readEmitterParams(n.userData) }));
      else if (!near && r.ems) { for (const e of r.ems) this.sys.remove(e); r.ems = null; }
    }
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.sys.setScale(innerHeight, camera.fov);
    this.sys.update(Math.min(dt, 0.1), { frustum: this.frustum, camPos: camera.position, farDistance: R });
  }
}
