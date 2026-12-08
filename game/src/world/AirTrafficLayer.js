// @ts-check
// Air traffic (decorations, never saved): a few aeroplanes crossing the view. Owned by World, next to TrafficLayer.
import * as THREE from 'three';
import { Fleet, FADE_TIME, entryFrom } from './fleet.js';

/** The same dithered fade with one uniform per material (for the single animated copies of the aeroplanes). */
function fadeUniformMaterial(src) {
  const m = src.clone();
  const fade = { value: 0 };
  m.userData.fade = fade;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFade = fade;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', 'uniform float uFade;\n#include <common>')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n'
        + 'if (uFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard;');
  };
  m.customProgramCacheKey = () => 'air-fade';
  return m;
}

/** Aircraft: spawn weights, cruising speed (m/s). */
const PLANES = { 'plane-small': { w: 2, speed: 32 }, 'plane-medium': { w: 1.5, speed: 55 }, 'plane-large': { w: 1, speed: 70 } };
/** Cruising level: the lowest point of the model this high (m); below the default camera (~74 m), above the wind
 *  turbines (40 m). Over a settlement taller than this the aeroplane climbs to its height + CLEARANCE. */
const FLIGHT_Y = 45, CLEARANCE = 20;
/** Climb / descent rate (m/s); how far ahead (s of flight) the route is checked for tall settlements. */
const CLIMB = 10, LOOK_AHEAD_S = 12;
const MAX_PLANES = 3;

/**
 * Air traffic (decorations, never saved): a few aeroplanes crossing the view in a straight line at FLIGHT_Y above
 * the ground. Each one fades in near the edge of the render distance, flies across a chord of the visible area and
 * fades out beyond it. Over the skyscraper cities it climbs in time and comes down again behind them, nose
 * slightly up or down meanwhile. Owned by World, next to TrafficLayer.
 */
export class AirTrafficLayer {
  /** @param {{ lib: import('../assets/ModelLibrary.js').ModelLibrary, root: THREE.Group,
   *   heightAt?: (x: number, z: number) => number }} ctx heightAt: settlement roof height under a point (m) */
  constructor(ctx) {
    this.ctx = ctx;
    /** Static models: one instanced fleet each. Models with a clip (spinning propellers, spec/animations.md) get their
     *  own copy and mixer per aeroplane instead (at most MAX_PLANES of them). */
    /** @type {Map<string, Fleet>} */
    this.fleets = new Map();
    /** @type {Set<string>} */
    this.slugs = new Set();
    for (const slug of Object.keys(PLANES)) {
      const proto = ctx.lib.get(slug);
      if (!proto) continue;
      this.slugs.add(slug);
      if (!proto.clips.length) this.fleets.set(slug, new Fleet(proto.groups, ctx.root, MAX_PLANES));
    }
    /** @type {{ slug: string, x: number, z: number, hx: number, hz: number, speed: number, fade: number, fadeDir: number,
     *   y: number, vy: number, check: number, want: number, obj?: THREE.Object3D, mixer?: THREE.AnimationMixer, mats?: THREE.Material[] }[]} */
    this.planes = [];
    this.timer = 3;
    this.rand = Math.random;
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.one = new THREE.Vector3(1, 1, 1);
    this.p = new THREE.Vector3();
    this.e = new THREE.Euler();
    /** reused instance entries @type {import('./fleet.js').FleetEntry[]} */
    this.pool = [];
    /** reused per-fleet instance lists @type {Map<string, import('./fleet.js').FleetEntry[]>} */
    this.lists = new Map([...this.fleets.keys()].map((k) => [k, []]));
  }

  pickModel() {
    const list = Object.entries(PLANES).filter(([slug]) => this.slugs.has(slug));
    let r = this.rand() * list.reduce((a, [, d]) => a + d.w, 0);
    for (const [slug, d] of list) { r -= d.w; if (r <= 0) return slug; }
    return list[0][0];
  }

  /** A straight crossing: through a random point near the target, entering from just inside the render distance. */
  spawn(target, R) {
    const slug = this.pickModel();
    const a = this.rand() * Math.PI * 2, hx = Math.sin(a), hz = Math.cos(a);
    const off = (this.rand() - 0.5) * R;   // sideways offset of the chord from the target
    const back = Math.sqrt(Math.max(0, R * R - off * off)) * 0.95;
    /** @type {any} */
    const plane = { slug, hx, hz, x: target.x - hz * off - hx * back, z: target.z + hx * off - hz * back,
      speed: PLANES[slug].speed * (0.9 + this.rand() * 0.2), fade: 0, fadeDir: 1, y: 0, vy: 0, check: 0, want: FLIGHT_Y };
    plane.want = this.wantY(plane);
    plane.y = plane.want;
    const proto = this.ctx.lib.get(slug);
    if (proto?.clips.length) {
      const obj = this.ctx.lib.cloneScene(slug);
      plane.mats = [];
      obj.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = Array.isArray(o.material) ? o.material.map((m) => fadeUniformMaterial(m)) : fadeUniformMaterial(o.material);
        plane.mats.push(...[].concat(o.material));
        o.frustumCulled = false;   // the propellers move
      });
      plane.obj = obj;
      plane.mixer = new THREE.AnimationMixer(obj);
      plane.mixer.clipAction(proto.clips[0]).play();
      this.ctx.root.add(obj);
    }
    this.planes.push(plane);
  }

  /** Flight level needed from here to LOOK_AHEAD_S seconds ahead: above every tall settlement on the way. */
  wantY(v) {
    const h = this.ctx.heightAt;
    if (!h) return FLIGHT_Y;
    let top = 0;
    const reach = v.speed * LOOK_AHEAD_S;
    for (let d = 0; d <= reach; d += 20) top = Math.max(top, h(v.x + v.hx * d, v.z + v.hz * d));
    return Math.max(FLIGHT_Y, top + CLEARANCE);
  }

  /** Removes an animated aeroplane's copy (its geometry is shared with the library, only the materials are its own). */
  drop(v) {
    if (!v.obj) return;
    v.obj.removeFromParent();
    v.mixer?.stopAllAction();
    v.mixer?.uncacheRoot(v.obj);
    // a skinned copy has its own skeletons, and their bone textures stay on the GPU until disposed
    v.obj.traverse((o) => /** @type {any} */ (o).skeleton?.dispose());
    for (const m of v.mats ?? []) m.dispose();
    v.obj = undefined;
  }

  /**
   * @param {number} dt game seconds (real time times the game speed)
   * @param {{ running: boolean, target: THREE.Vector3, renderDistance: number }} opts
   */
  update(dt, { running, target, renderDistance }) {
    if (!this.slugs.size) return;
    const R = renderDistance;
    if (running) {
      dt = Math.min(dt, 0.5);   // game seconds: up to 5x a 0.1 s frame (straight flight, no following to keep exact)
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = 6 + this.rand() * 14;
        if (this.planes.length < MAX_PLANES) this.spawn(target, R);
      }
      for (const v of this.planes) {
        v.x += v.hx * v.speed * dt;
        v.z += v.hz * v.speed * dt;
        v.check -= dt;
        if (v.check <= 0) { v.check = 0.25; v.want = this.wantY(v); }
        // climb early enough (the look-ahead covers the whole climb), come down gently behind the obstacle
        v.vy = THREE.MathUtils.clamp(v.want - v.y, -CLIMB * 0.6, CLIMB);
        v.y += v.vy * dt;
        // fly away from the target beyond the render distance: fade out
        const d = Math.hypot(v.x - target.x, v.z - target.z);
        const leaving = (v.x - target.x) * v.hx + (v.z - target.z) * v.hz > 0;
        if (d > R * 1.15 && (leaving || v.fade >= 1)) v.fadeDir = -1;
        v.fade = Math.min(1, Math.max(0, v.fade + (v.fadeDir * dt) / (FADE_TIME * 2)));
        v.mixer?.update(dt);
      }
      let n = 0;
      for (const v of this.planes) {
        if (v.fadeDir < 0 && v.fade <= 0) this.drop(v); else this.planes[n++] = v;
      }
      this.planes.length = n;
    }
    const lists = this.lists;
    for (const list of lists.values()) list.length = 0;
    let used = 0;
    for (const v of this.planes) {
      // heading, then the nose up/down along the climb (pitch around the aeroplane's own x axis)
      this.q.setFromEuler(this.e.set(Math.atan2(v.vy, v.speed), Math.atan2(-v.hx, -v.hz), 0, 'YXZ'));
      if (v.obj) {
        v.obj.position.set(v.x, v.y, v.z);
        v.obj.quaternion.copy(this.q);
        for (const m of v.mats ?? []) m.userData.fade.value = v.fade;
        continue;
      }
      const e = entryFrom(this.pool, used++);
      e.m.compose(this.p.set(v.x, v.y, v.z), this.q, this.one);
      e.fade = v.fade;
      lists.get(v.slug)?.push(e);
    }
    for (const [slug, list] of lists) this.fleets.get(slug)?.write(list);
  }

  dispose() {
    for (const f of this.fleets.values()) f.dispose();
    this.fleets.clear();
    for (const v of this.planes) this.drop(v);
    this.planes = [];
  }
}
