// @ts-check
// The particle extras of the world (fx/extras.js): flame, sparks, dust, scrubber steam, leaves, pollen, mist,
// construction dust and the rare weather. Owned by World; everything here is visual only and is switched off
// below the HIGH particle level (the systems get a cap of 0 and do no work).
import * as THREE from 'three';
import { SmokeSystem } from './SmokeSystem.js';
import { FX, BUILDING_EXTRAS, DECOR_EXTRAS, WEATHER, EXTRAS_LEVELS, CAP_SHARES } from './extras.js';
import { CELL } from '../world/grid.js';

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class WorldEffects {
  /**
   * @param {THREE.Scene} scene
   * @param {() => THREE.Vector3} target camera target
   * @param {() => THREE.Vector3} camPos camera position (the weather box sits between the two)
   */
  constructor(scene, target, camPos) {
    this.target = target;
    this.camPos = camPos;
    this.dust = new SmokeSystem(1000);                       // dust, steam, leaves, pollen, mist, construction
    this.glow = new SmokeSystem(500, { additive: true });    // flame and sparks
    this.weather = new SmokeSystem(700, { shape: 'streak' }); // rain or snow around the camera
    for (const s of [this.dust, this.glow, this.weather]) scene.add(s.points);
    this.on = false;
    /** unit id -> emitters with the unit they follow */
    this.units = new Map();
    /** decoration id -> emitter */
    this.decor = new Map();
    this.weatherState = { kind: null, until: 0, nextCheck: WEATHER.checkEvery, clock: 0, strength: 0 };
    this.weatherEmitter = this.weather.add({
      getPos: (out) => {
        const t = this.target(), c = this.camPos(), k = WEATHER.towardCamera;
        return out.set(t.x + (c.x - t.x) * k, WEATHER.height, t.z + (c.z - t.z) * k);
      },
      params: { ...FX.rain, area: WEATHER.box },
      rateMul: 0,
    });
    this.darken = 0;
  }

  /** @param {string} level PARTICLE QUALITY level @param {number} cap its particle cap */
  setQuality(level, cap) {
    this.on = EXTRAS_LEVELS.includes(level);
    this.dust.setQuality(level, this.on ? Math.round(cap * CAP_SHARES.dust) : 0);
    this.glow.setQuality(level, this.on ? Math.round(cap * CAP_SHARES.glow) : 0);
    this.weather.setQuality(level, this.on && !reducedMotion() ? Math.round(cap * CAP_SHARES.weather) : 0);
  }

  /** Smoke's share of the cap: everything at MEDIUM and below, the largest share (never under 1500) with extras. */
  static smokeCap(level, cap) {
    return EXTRAS_LEVELS.includes(level) ? Math.max(1500, Math.round(cap * CAP_SHARES.smoke)) : cap;
  }

  // ---------- buildings ----------
  /**
   * @param {any} unit  simulation unit (ratio, scrub, def)
   * @param {THREE.Vector3} center footprint centre
   * @param {((out: THREE.Vector3) => THREE.Vector3)[]} flares outlets of Smoke_Flare markers (flame on top of the smoke)
   */
  addUnit(unit, center, flares) {
    const list = [];
    for (const getPos of flares) list.push({ e: this.glow.add({ getPos, params: FX.flame }), whenWorking: true });
    for (const x of BUILDING_EXTRAS[unit.def.slug] ?? []) {
      const at = x.at(unit.def);
      const p = new THREE.Vector3(center.x + at.x, at.y, center.z + at.z);
      const params = x.area ? { ...FX[x.fx], area: x.area(unit.def) } : FX[x.fx];
      const sys = x.fx === 'sparks' ? this.glow : this.dust;
      list.push({ e: sys.add({ getPos: (out) => out.copy(p), params, pulse: x.pulse }), whenWorking: !x.always, sys });
    }
    this.units.set(unit.id, { unit, list });
  }

  removeUnit(unit) {
    const v = this.units.get(unit.id);
    if (!v) return;
    for (const { e } of v.list) { this.glow.remove(e); this.dust.remove(e); }
    this.units.delete(unit.id);
  }

  /** Short dust cloud around a footprint (placed or destroyed building). */
  burst(def, center) {
    if (!this.on) return;
    const hw = def.w * CELL / 2, hd = def.d * CELL / 2;
    const n = Math.min(70, 16 + def.w * def.d * 3);
    const p = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      // around the edge of the footprint
      const side = Math.random() < 0.5;
      const u = Math.random() * 2 - 1;
      p.set(center.x + (side ? u * hw : Math.sign(u || 1) * hw), 0.4, center.z + (side ? Math.sign(Math.random() - 0.5) * hd : u * hd));
      this.dust.burst(FX.construction, p, 1);
    }
  }

  // ---------- decorations ----------
  addDecor(o, center, height) {
    const x = DECOR_EXTRAS[o.slug];
    if (!x || this.decor.has(o.id)) return;
    const p = new THREE.Vector3(center.x, x.y(height), center.z);
    const area = { x: o.w * CELL * x.area, y: 0.4, z: o.d * CELL * x.area };
    this.decor.set(o.id, this.dust.add({ getPos: (out) => out.copy(p), params: { ...FX[x.fx], area } }));
  }

  removeDecor(id) {
    const e = this.decor.get(id);
    if (e) { this.dust.remove(e); this.decor.delete(id); }
  }

  // ---------- per frame ----------
  /** @param {number} dt @param {object} view frustum etc. for SmokeSystem.update @param {boolean} running */
  update(dt, view, running) {
    if (!running) return;
    for (const { unit, list } of this.units.values()) {
      for (const it of list) {
        it.e.rateMul = it.whenWorking ? unit.ratio : 1;   // extraction dust, flame and steam only while working
        it.e.alphaMul = 1 - 0.4 * (unit.scrub ?? 0);
      }
    }
    this.updateWeather(dt);
    if (!this.on) { this.darken = 0; return; }
    this.dust.update(dt, view);
    this.glow.update(dt, view);
    this.weather.update(dt, {});
  }

  /** Rare rain or snow: a chance every WEATHER.checkEvery seconds; fades in and out. */
  updateWeather(dt) {
    const w = this.weatherState;
    w.clock += dt;
    const allowed = this.on && this.weather.cap > 0;
    if (allowed && !w.kind && w.clock >= w.nextCheck) {
      w.nextCheck = w.clock + WEATHER.checkEvery;
      if (Math.random() < WEATHER.chance) this.startWeather(Math.random() < WEATHER.snowShare ? 'snow' : 'rain');
    }
    if (w.kind && w.clock >= w.until) w.kind = null;
    const want = allowed && w.kind ? 1 : 0;
    w.strength += (want - w.strength) * Math.min(1, dt / 6);
    const e = this.weatherEmitter;
    e.params = { ...(w.kind === 'snow' || (!w.kind && e.params.speed > -5) ? FX.snow : FX.rain), area: WEATHER.box };
    // Enough particles per second to keep the weather share of the cap filled.
    e.params.rate = this.weather.cap / e.params.life;
    e.rateMul = w.strength;
    this.weather.setStretch(e.params.speed < -5 ? 6 : 1);   // rain as streaks, snow as round flakes
    this.darken = (e.params === FX.rain || e.params.speed < -5 ? WEATHER.darken : WEATHER.darken * 0.5) * w.strength;
  }

  /** @param {'rain'|'snow'} kind */
  startWeather(kind, seconds) {
    const w = this.weatherState;
    w.kind = kind;
    const [a, b] = WEATHER.duration;
    w.until = w.clock + (seconds ?? a + Math.random() * (b - a));
  }

  setScale(heightPx, fov) { for (const s of [this.dust, this.glow, this.weather]) s.setScale(heightPx, fov); }

  dispose() { for (const s of [this.dust, this.glow, this.weather]) s.dispose(); this.units.clear(); this.decor.clear(); }
}
