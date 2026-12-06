// @ts-check
// The particle extras of the world (fx/extras.js): flame, sparks, dust, scrubber steam, leaves, pollen, mist,
// construction dust and the rare weather. Owned by World; everything here is visual only and is switched off
// below the HIGH particle level (the systems get a cap of 0 and do no work).
import * as THREE from 'three';
import { SmokeSystem } from './SmokeSystem.js';
import { FX, BUILDING_EXTRAS, DECOR_EXTRAS, WEATHER, EXTRAS_LEVELS, CAP_SHARES } from './extras.js';
import { weatherAt } from './weather.js';
import { CELL } from '../world/grid.js';

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class WorldEffects {
  /**
   * @param {THREE.Scene} scene
   * @param {() => THREE.Vector3} target camera target
   * @param {() => THREE.Vector3} camPos camera position (the weather box sits between the two)
   * @param {() => { seed: number, time: number }} clock the save's seed and running game time (weather calendar)
   */
  constructor(scene, target, camPos, clock) {
    this.target = target;
    this.camPos = camPos;
    this.clock = clock;
    this.dust = new SmokeSystem(1000);                       // dust, steam, leaves, pollen, mist, construction
    this.glow = new SmokeSystem(500, { additive: true });    // flame and sparks
    this.weather = new SmokeSystem(700, { shape: 'streak' }); // rain or snow around the camera
    for (const s of [this.dust, this.glow, this.weather]) scene.add(s.points);
    this.on = false;
    /** unit id -> emitters with the unit they follow */
    this.units = new Map();
    /** decoration id -> emitter */
    this.decor = new Map();
    /**
     * kind: what falls now; shown: the last kind (kept while it fades out); forced: debug panel override
     * until `clock` reaches `until` (kind null = clear sky); snowCover 0..1 of the white ground.
     * @type {{ kind: 'rain'|'snow'|null, shown: 'rain'|'snow', forced: { kind: 'rain'|'snow'|null, until: number } | null, clock: number, strength: number, snowCover: number }}
     */
    this.weatherState = { kind: null, shown: 'rain', forced: null, clock: 0, strength: 0, snowCover: this.calendar().snowCover };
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
   * @param {number} [yaw] the model's turn around the vertical axis: the extras' offsets and areas turn with it
   */
  addUnit(unit, center, flares, yaw = 0) {
    const list = [];
    for (const getPos of flares) list.push({ e: this.glow.add({ getPos, params: FX.flame }), whenWorking: true });
    const across = Math.abs(Math.sin(yaw)) > 0.5;   // a quarter turn: box areas swap x and z
    for (const x of BUILDING_EXTRAS[unit.def.slug] ?? []) {
      const at = x.at(unit.def);
      const p = new THREE.Vector3(at.x, at.y, at.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(center);
      const a = x.area?.(unit.def);
      const params = a ? { ...FX[x.fx], area: across ? { x: a.z, y: a.y, z: a.x } : a } : FX[x.fx];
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

  /** Short dust cloud around a footprint (placed or destroyed building). @param {{ w: number, d: number }} size cells, after rotation */
  burst(size, center) {
    if (!this.on) return;
    const hw = size.w * CELL / 2, hd = size.d * CELL / 2;
    const n = Math.min(70, 16 + size.w * size.d * 3);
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

  /** Weather of the calendar at the current game time. */
  calendar() { const c = this.clock(); return weatherAt(c.seed, c.time); }

  /** Rain and snow follow the calendar (fx/weather.js); the debug panel can force or clear it for a while. */
  updateWeather(dt) {
    const w = this.weatherState;
    w.clock += dt;
    if (w.forced && w.clock >= w.forced.until) w.forced = null;
    const cal = this.calendar();
    w.kind = w.forced ? w.forced.kind : cal.kind;
    if (w.kind) w.shown = w.kind;
    const allowed = this.on && this.weather.cap > 0;
    const want = allowed ? (w.forced ? (w.kind ? 1 : 0) : cal.strength) : 0;
    w.strength += (want - w.strength) * Math.min(1, dt / 2);
    // The snow cover does not depend on the particle level: it is not a particle effect.
    const cover = w.forced ? (w.kind === 'snow' ? 1 : w.kind === 'rain' ? 0 : w.snowCover) : cal.snowCover;
    w.snowCover += (cover - w.snowCover) * Math.min(1, dt / (w.forced ? 8 : 1));
    const e = this.weatherEmitter;
    e.params = { ...(w.shown === 'snow' ? FX.snow : FX.rain), area: WEATHER.box };
    // Enough particles per second to keep the weather share of the cap filled.
    e.params.rate = this.weather.cap / e.params.life;
    e.rateMul = w.strength;
    this.weather.setStretch(e.params.speed < -5 ? 6 : 1);   // rain as streaks, snow as round flakes
    this.darken = (w.shown === 'rain' ? WEATHER.darken : WEATHER.darken * 0.5) * w.strength;
  }

  /** Snow cover 0..1 (World passes it to the snow shader, world/snow.js). */
  get snowCover() { return this.weatherState.snowCover; }

  /** Debug panel: rain, snow or a clear sky (kind null) for some seconds, whatever the calendar says. */
  forceWeather(kind, seconds = 120) {
    const w = this.weatherState;
    w.forced = { kind, until: w.clock + seconds };
  }

  setScale(heightPx, fov) { for (const s of [this.dust, this.glow, this.weather]) s.setScale(heightPx, fov); }

  dispose() { for (const s of [this.dust, this.glow, this.weather]) s.dispose(); this.units.clear(); this.decor.clear(); }
}
