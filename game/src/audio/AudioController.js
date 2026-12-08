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
};

/** Engine loops: which buildings make the sound (spec/sfx.md; vehicles stand still, so they are silent). */
const ENGINES = {
  factory: { slugs: ['factory'], gain: 0.7 },
  windmill: { slugs: ['wind-turbine'], gain: 0.6 },
  excavator: { slugs: ['excavator'], gain: 0.7 },
  truck: { slugs: ['excavator'], gain: 0.35 },
};
const HEAR_DISTANCE = 160;   // metres from the camera where an engine falls silent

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
    /** Starts waiting for the browser's audio unlock; dropped when their sounds go, so none plays a destroyed sound. */
    this.onUnlock = new Set();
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

  startEngines() {
    for (const k of Object.keys(ENGINES)) {
      if (this.engines[k]) continue;
      const s = this.sound.add(k, { loop: true, volume: 0 });
      const go = () => s.play();
      /** @type {any} */ (s).go = go;
      this.engines[k] = s;
      this.whenUnlocked(go);
    }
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
  }
}
