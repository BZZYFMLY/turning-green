// @ts-check
// Device-level settings in localStorage (not per save). Spec: spec/pause-menu.md#settings.
import { storage, platformLocale } from '../platform/crazyGames.js';
import { MUSIC_IDS } from '../config/music.js';
const KEY = 'turning-green:settings';

/** Supported UI languages (texts in src/i18n/texts.js). */
export const LANGUAGE_CODES = ['en', 'hu'];
/**
 * The browser's preferred supported language, English otherwise. In the CrazyGames package the platform's locale
 * decides instead of the browser (decision 2026-12-17): English when it is missing or not supported.
 */
export function browserLanguage() {
  const cg = platformLocale();
  if (cg !== null) {
    const code = cg.toLowerCase().split('-')[0];
    return LANGUAGE_CODES.includes(code) ? code : 'en';
  }
  const prefs = typeof navigator === 'undefined' ? [] : (navigator.languages?.length ? navigator.languages : [navigator.language]);
  for (const l of prefs) {
    const code = String(l ?? '').toLowerCase().split('-')[0];
    if (LANGUAGE_CODES.includes(code)) return code;
  }
  return 'en';
}

export const PARTICLE_LEVELS = ['OFF', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA'];
export const PARTICLE_CAP = { OFF: 0, LOW: 500, MEDIUM: 1500, HIGH: 3000, ULTRA: 4000 };
export const SHADOW_LEVELS = ['OFF', 'LOW', 'MEDIUM'];
export const RENDER_DISTANCES = ['NEAR', 'MEDIUM', 'FAR'];
/** Render distance in metres per level (javaslat; to be tuned by measurement). */
export const RENDER_METRES = { NEAR: 260, MEDIUM: 420, FAR: 700 };

const BASE = {
  mainVolume: 0.8,
  musicVolume: 0.5,
  sfxVolume: 0.8,
  music: true,
  musicTrack: MUSIC_IDS[0],
  sensitivity: 1,
  fov: 55,
  renderDistance: 'MEDIUM',
  particles: 'MEDIUM',
  shadows: 'LOW',
  language: 'en',   // replaced by the browser's language in init()
  minimap: true,    // the HUD's minimap open (ui/Minimap.js)
};

/** Starting values on a machine without graphics acceleration (spec/pause-menu.md#gyenge-gépek). */
const WEAK = { particles: 'LOW', shadows: 'OFF', renderDistance: 'NEAR' };

const VALID = {
  mainVolume: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  musicVolume: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  sfxVolume: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  music: (v) => typeof v === 'boolean',
  musicTrack: (v) => MUSIC_IDS.includes(v),
  sensitivity: (v) => typeof v === 'number' && v >= 0.25 && v <= 2,
  fov: (v) => typeof v === 'number' && v >= 40 && v <= 80,
  renderDistance: (v) => RENDER_DISTANCES.includes(v),
  particles: (v) => PARTICLE_LEVELS.includes(v),
  shadows: (v) => SHADOW_LEVELS.includes(v),
  language: (v) => LANGUAGE_CODES.includes(v),
  minimap: (v) => typeof v === 'boolean',
};

class SettingsStore {
  constructor() {
    this.listeners = new Set();
    this.weak = false;
    this.values = { ...BASE };
  }

  /** Loads saved values; missing or invalid ones fall back to the (weak-machine aware) defaults. */
  init(weakMachine) {
    this.weak = weakMachine;
    const defaults = { ...BASE, language: browserLanguage(), ...(weakMachine ? WEAK : {}) };
    let saved = {};
    try { saved = JSON.parse(storage().getItem(KEY) ?? '{}') ?? {}; } catch { saved = {}; }
    this.values = /** @type {typeof BASE} */ (Object.fromEntries(Object.keys(BASE).map((k) => [k, VALID[k](saved[k]) ? saved[k] : defaults[k]])));
    // The language is stored only once the player picks one; until then it follows the browser.
    this.languageChosen = VALID.language(saved.language);
  }

  get(k) { return this.values[k]; }

  set(k, v) {
    if (!VALID[k](v) || this.values[k] === v) return;
    this.values[k] = v;
    if (k === 'language') this.languageChosen = true;
    const stored = { ...this.values };
    if (!this.languageChosen) delete stored.language;
    try { storage().setItem(KEY, JSON.stringify(stored)); } catch { /* storage full or blocked: keep in memory */ }
    for (const fn of this.listeners) fn(k, v);
  }

  /** @param {(key: string, value: any) => void} fn @returns {() => void} unsubscribe */
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
}

export const settings = new SettingsStore();
