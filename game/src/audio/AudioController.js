// @ts-check
// Music and sound effects through Phaser's sound manager (spec/sfx.md).
// Engine sounds are positional in a simple way: one loop per kind, from the nearest working instance,
// fading with the distance to the camera.
import Phaser from 'phaser';
import { settings } from '../state/settingsStore.js';

/** The music is the largest file (4.5 MB): it is fetched after the boot screen, see loadMusic(). */
export const MUSIC_URL = new URL('../../../assets/music/zene.mp3', import.meta.url).href;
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
    this.engines = {};
    this.placeToggle = false;
    this.menuDuck = 1;
    settings.on((k) => { if (['mainVolume', 'musicVolume', 'music'].includes(k)) this.updateMusic(); });
  }

  get sfxVolume() { return settings.get('mainVolume') * settings.get('sfxVolume'); }

  /** Web Audio can decode a fetched file at any time; the HTML5 audio fallback needs the boot loader. */
  get canLoadLater() { return this.sound instanceof Phaser.Sound.WebAudioSoundManager; }

  /**
   * Fetches and decodes the music in the background (once).
   * @returns {Promise<boolean>} true when the music is in the audio cache
   */
  loadMusic() {
    const cache = this.sound.game.cache.audio;
    if (!this.musicLoad) {
      this.musicLoad = cache.exists('music') || !this.canLoadLater ? Promise.resolve(cache.exists('music'))
        : fetch(MUSIC_URL)
          .then((r) => { if (!r.ok) throw new Error(`music: HTTP ${r.status}`); return r.arrayBuffer(); })
          .then((buf) => new Promise((resolve) => {
            const sound = /** @type {Phaser.Sound.WebAudioSoundManager} */ (this.sound);
            sound.once(Phaser.Sound.Events.DECODED_ALL, () => resolve(cache.exists('music')));
            sound.decodeAudio('music', buf);
          }))
          .catch((e) => { console.warn(e); return false; });
    }
    return this.musicLoad;
  }

  /** Music plays in the main menu and in the game (spec/sfx.md); it starts as soon as it is loaded. */
  startMusic() {
    this.loadMusic().then((ok) => { if (ok) this.playMusic(); });
  }

  playMusic() {
    if (!this.music) this.music = this.sound.add('music', { loop: true });
    const start = () => { if (!this.music.isPlaying) this.music.play(); this.updateMusic(); };
    if (this.sound.locked) this.sound.once('unlocked', start); else start();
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
      if (this.sound.locked) this.sound.once('unlocked', go); else go();
      this.engines[k] = s;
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
    for (const s of Object.values(this.engines)) s.destroy();
    this.engines = {};
  }
}
