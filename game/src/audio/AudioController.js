// @ts-check
// Music and sound effects through Phaser's sound manager (spec/sfx.md).
// Engine sounds are positional in a simple way: one loop per kind, from the nearest working instance,
// fading with the distance to the camera.
import Phaser from 'phaser';
import { settings } from '../state/settingsStore.js';
import { MUSIC_TRACKS } from '../config/music.js';

/** Audio cache key of a music track. The music files are large (4.5 MB): fetched after the boot screen, see loadMusic(). */
export const musicKey = (id) => `music:${id}`;
/** Short sounds, loaded by the boot screen. */
export const AUDIO_FILES = {
  place1: new URL('../../../assets/sfx/elsolerakas.mp3', import.meta.url).href,
  place2: new URL('../../../assets/sfx/masodiklerakas.mp3', import.meta.url).href,
  factory: new URL('../../../assets/sfx/factorysound.mp3', import.meta.url).href,
  windmill: new URL('../../../assets/sfx/windmill.mp3', import.meta.url).href,
  excavator: new URL('../../../assets/sfx/excavator.mp3', import.meta.url).href,
  truck: new URL('../../../assets/sfx/truck.mp3', import.meta.url).href,
  rain: new URL('../../../assets/sfx/rain.mp3', import.meta.url).href,
  thunder: new URL('../../../assets/sfx/thunder.mp3', import.meta.url).href,
  wind: new URL('../../../assets/sfx/wind.mp3', import.meta.url).href,
  plane: new URL('../../../assets/sfx/plane.mp3', import.meta.url).href,
};

/** Engine loops: which buildings make the sound (spec/sfx.md; vehicles stand still, so they are silent). */
const ENGINES = {
  factory: { slugs: ['factory'], gain: 0.7 },
  windmill: { slugs: ['wind-turbine'], gain: 0.6 },
  excavator: { slugs: ['excavator'], gain: 0.7 },
  truck: { slugs: ['excavator'], gain: 0.35 },
};
const HEAR_DISTANCE = 160;   // metres from the camera where an engine falls silent

/** Weather and air sounds (spec/sfx.md): gains, the rain's easing (s), the wind gusts' interval (s, real time), and the
 *  aeroplane flyby: heard up to PLANE_HEAR metres from the camera at its closest point, started PLANE_LEAD seconds
 *  before it (about half of the 4.8 s sound, so the loudest part comes as it passes). */
const AMBIENT = {
  rain: 0.55, stormRain: 0.7, rainEase: 1.5, pausedRain: 0.5,
  thunder: 0.85,
  wind: 0.4, windEvery: /** @type {[number, number]} */ ([30, 90]),
  plane: 0.8,
};
const PLANE_HEAR = 220, PLANE_LEAD = 2.2;
const between = ([a, b]) => a + Math.random() * (b - a);

export class AudioController {
  /** @param {Phaser.Sound.WebAudioSoundManager | Phaser.Sound.HTML5AudioSoundManager | Phaser.Sound.NoAudioSoundManager} sound */
  constructor(sound) {
    this.sound = sound;
    this.music = null;
    /** id of the track in this.music */
    this.musicId = null;
    /** @type {Map<string, Promise<boolean>>} track id -> loading */
    this.musicLoads = new Map();
    this.musicWanted = false;
    this.engines = {};
    this.placeToggle = false;
    this.menuDuck = 1;
<<<<<<< HEAD
    /** the rain loop and its eased level 0..1 */
    this.rain = null;
    this.rainLevel = 0;
    this.windTimer = between(AMBIENT.windEvery);
    /** aeroplanes whose flyby already sounded @type {WeakSet<object>} */
    this.planesHeard = new WeakSet();
    /** one-shot weather and air sounds still playing (stopped when the game closes) @type {Set<Phaser.Sound.BaseSound>} */
    this.oneShots = new Set();
=======
    /** Starts waiting for the browser's audio unlock; dropped when their sounds go, so none plays a destroyed sound. */
    this.onUnlock = new Set();
>>>>>>> d6b3fcc1e53ea12f22de45b7b4cee4c733c08455
    settings.on((k) => {
      if (['mainVolume', 'musicVolume', 'music'].includes(k)) this.updateMusic();
      if (k === 'musicTrack' && this.musicWanted) this.startMusic();
    });
  }

  get sfxVolume() { return settings.get('mainVolume') * settings.get('sfxVolume'); }

  /** Web Audio can decode a fetched file at any time; the HTML5 audio fallback needs the boot loader. */
  get canLoadLater() { return this.sound instanceof Phaser.Sound.WebAudioSoundManager; }

  /** The chosen track (the first one if the stored id is unknown). */
  get trackId() { return MUSIC_TRACKS.find((t) => t.id === settings.get('musicTrack'))?.id ?? MUSIC_TRACKS[0].id; }

  /**
   * Fetches and decodes a music track in the background (once per track).
   * @returns {Promise<boolean>} true when the track is in the audio cache
   */
  loadMusic(id = this.trackId) {
    const cache = this.sound.game.cache.audio;
    const key = musicKey(id);
    let load = this.musicLoads.get(id);
    if (!load) {
      const url = MUSIC_TRACKS.find((t) => t.id === id)?.url;
      load = cache.exists(key) || !this.canLoadLater || !url ? Promise.resolve(cache.exists(key))
        : fetch(url)
          .then((r) => { if (!r.ok) throw new Error(`music: HTTP ${r.status}`); return r.arrayBuffer(); })
          .then((buf) => new Promise((resolve) => {
            const sound = /** @type {Phaser.Sound.WebAudioSoundManager} */ (this.sound);
            sound.once(Phaser.Sound.Events.DECODED_ALL, () => resolve(cache.exists(key)));
            sound.decodeAudio(key, buf);
          }))
          .catch((e) => { console.warn(e); return false; });
      this.musicLoads.set(id, load);
    }
    return load;
  }

  /** Music plays in the main menu and in the game (spec/sfx.md); it starts as soon as it is loaded. A new choice replaces it. */
  startMusic() {
    this.musicWanted = true;
    const id = this.trackId;
    this.loadMusic(id).then((ok) => { if (ok && id === this.trackId) this.playMusic(id); });
  }

  playMusic(id) {
    if (this.music && this.musicId !== id) { this.music.destroy(); this.music = null; }
    if (!this.music) { this.music = this.sound.add(musicKey(id), { loop: true }); this.musicId = id; }
    const start = () => { if (this.music && !this.music.isPlaying) this.music.play(); this.updateMusic(); };
    this.whenUnlocked(start);
  }

  /** Runs fn now, or once the browser unlocks audio (at most one wait per fn; cancel with cancelUnlock). */
  whenUnlocked(fn) {
    if (!this.sound.locked) { fn(); return; }
    if (this.onUnlock.has(fn)) return;
    const run = () => { this.onUnlock.delete(fn); fn(); };
    /** @type {any} */ (fn).run = run;
    this.onUnlock.add(fn);
    this.sound.once('unlocked', run);
  }

  cancelUnlock(fn) {
    if (!this.onUnlock.delete(fn)) return;
    this.sound.off('unlocked', /** @type {any} */ (fn).run);
  }

  /** @param {number} duck 1 = normal, lower while the pause menu is open */
  setMusicDuck(duck) { this.menuDuck = duck; this.updateMusic(); }

  updateMusic() {
    if (!this.music) return;
    const v = settings.get('music') ? settings.get('mainVolume') * settings.get('musicVolume') * this.menuDuck : 0;
    this.music.setVolume(v);
  }

  /** Placement: the two sounds alternate with a small random pitch change. */
  playPlace() {
    this.placeToggle = !this.placeToggle;
    this.sound.play(this.placeToggle ? 'place1' : 'place2', { volume: this.sfxVolume, detune: (Math.random() * 2 - 1) * 165 });
  }

  /** A silent loop that starts as soon as the browser allows sound. */
  addLoop(key) {
    const s = this.sound.add(key, { loop: true, volume: 0 });
    const go = () => s.play();
    if (this.sound.locked) this.sound.once('unlocked', go); else go();
    return s;
  }

  /** A sound played once at the SFX volume (gain 0..1), with a small random pitch change. */
  playOnce(key, gain, { detune = 0, delay = 0 } = {}) {
    if (this.sound.locked || gain * this.sfxVolume <= 0.001) return;
    const s = this.sound.add(key, { volume: gain * this.sfxVolume, detune: (Math.random() * 2 - 1) * detune, delay });
    this.oneShots.add(s);
    s.once(Phaser.Sound.Events.COMPLETE, () => { this.oneShots.delete(s); s.destroy(); });
    s.play();
  }

  startEngines() {
    for (const k of Object.keys(ENGINES)) {
<<<<<<< HEAD
      if (!this.engines[k]) this.engines[k] = this.addLoop(k);
=======
      if (this.engines[k]) continue;
      const s = this.sound.add(k, { loop: true, volume: 0 });
      const go = () => s.play();
      /** @type {any} */ (s).go = go;
      this.engines[k] = s;
      this.whenUnlocked(go);
>>>>>>> d6b3fcc1e53ea12f22de45b7b4cee4c733c08455
    }
    if (!this.rain) this.rain = this.addLoop('rain');
  }

  /** @param {import('../world/World.js').World} world @param {boolean} running */
  updateEngines(world, running) {
    for (const [k, cfg] of Object.entries(ENGINES)) {
      const s = this.engines[k];
      if (!s) continue;
      let v = 0;
      if (running && world) {
        const { distance, ratio } = world.nearestWorking(cfg.slugs);
        if (distance < HEAR_DISTANCE) v = cfg.gain * ratio * (1 - distance / HEAR_DISTANCE) ** 2;
      }
      s.setVolume(v * this.sfxVolume);
    }
  }

  stopEngines() {
    for (const s of Object.values(this.engines)) { this.cancelUnlock(/** @type {any} */ (s).go); s.destroy(); }
    this.engines = {};
    this.rain?.destroy();
    this.rain = null;
    this.rainLevel = 0;
    for (const s of this.oneShots) s.destroy();
    this.oneShots.clear();
  }

  /**
   * Rain loop, random wind gusts and aeroplane flybys (spec/sfx.md). The rain follows the simulation's weather and
   * goes on quieter in the pause; wind and aeroplanes sound only while the game runs.
   * @param {import('../world/World.js').World} world
   * @param {{ kind: 'rain'|'snow'|null, strength: number, storm?: boolean }} weather the simulation's weather now
   * @param {number} speed game speed (the aeroplanes fly on game time)
   * @param {boolean} running @param {number} dt real seconds
   */
  updateAmbient(world, weather, speed, running, dt) {
    const rainWant = weather.kind === 'rain' ? weather.strength * (weather.storm ? AMBIENT.stormRain : AMBIENT.rain) : 0;
    this.rainLevel += (rainWant - this.rainLevel) * Math.min(1, dt / AMBIENT.rainEase);
    this.rain?.setVolume(this.rainLevel * (running ? 1 : AMBIENT.pausedRain) * this.sfxVolume);
    if (!running) return;

    this.windTimer -= dt;
    if (this.windTimer <= 0) {
      this.windTimer = between(AMBIENT.windEvery);
      this.playOnce('wind', AMBIENT.wind * (0.6 + Math.random() * 0.4), { detune: 150 });
    }

    // Each aeroplane sounds once, PLANE_LEAD seconds before its closest point to the camera.
    const c = world.camera.position;
    for (const v of world.air.planes) {
      if (this.planesHeard.has(v)) continue;
      const ahead = (c.x - v.x) * v.hx + (c.z - v.z) * v.hz;   // metres to the closest point along the flight line
      if (ahead < 0) { this.planesHeard.add(v); continue; }      // already past: stays silent
      if (ahead > v.speed * speed * PLANE_LEAD) continue;
      this.planesHeard.add(v);
      const d = Math.hypot((c.x - v.x) * v.hz - (c.z - v.z) * v.hx, c.y - v.y);
      if (d < PLANE_HEAR) this.playOnce('plane', AMBIENT.plane * (1 - d / PLANE_HEAR) ** 2, { detune: 120 });
    }
  }

  /** Thunder of a lightning strike (WorldEffects.onLightning), after the given delay in seconds. */
  playThunder(delay = 0) {
    this.playOnce('thunder', AMBIENT.thunder * (0.65 + Math.random() * 0.35), { detune: 150, delay });
  }
}
