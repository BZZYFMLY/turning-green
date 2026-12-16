// @ts-check
// The CrazyGames platform (docs/crazy-games/): only in the CrazyGames package (vite --mode crazygames, VITE_PLATFORM),
// every other build gets the no-op branches and never loads the SDK.
//   - Data module: the saves and settings live in CrazyGames' storage (synced to the player's CrazyGames account,
//     localStorage for its guests; docs/crazy-games/sdk/06-data.md), through storage() below.
//   - Game module: gameplayStart / gameplayStop around the playing time, loadingStart / loadingStop around the boot,
//     the muteAudio setting (it overrides the game's own volume).
//   - Video ads: a midgame ad only at the end of a game (game over, match end), never during play or on a navigation
//     button (docs/crazy-games/requirements/04-ads.md); the game is muted while it plays and its screen waits for it.
// The user module (sign-in) is in net/cf/auth.js, which uses the SDK loaded here.

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
const INIT_TIMEOUT_MS = 8000;
const AD_TIMEOUT_MS = 60_000;

/** This build is the CrazyGames package (Vite writes the value in; Node scripts have no import.meta.env). */
export const crazyGamesBuild = (() => {
  try { return import.meta.env.VITE_PLATFORM === 'crazygames'; } catch { return false; }
})();

/** @type {any} the initialized SDK, or null (not this build, not loaded, or the environment is 'disabled') */
let sdk = null;
/** @type {Promise<any> | null} */
let loading = null;

/**
 * Loads and initializes the SDK (the CrazyGames build only; once). Resolves with the SDK, or null if it is not
 * available: outside CrazyGames its environment is 'disabled' (in the Preview tool and locally 'local', which works).
 * @returns {Promise<any>}
 */
export function loadCrazyGames() {
  if (!crazyGamesBuild || typeof window === 'undefined') return Promise.resolve(null);
  loading ??= new Promise((resolve) => {
    const done = async () => {
      const api = /** @type {any} */ (window).CrazyGames?.SDK;
      if (!api) { resolve(null); return; }
      try {
        await Promise.race([api.init(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), INIT_TIMEOUT_MS))]);
        sdk = api.environment === 'disabled' ? null : api;
      } catch (e) {
        console.warn('[crazygames] the SDK did not start:', e?.message ?? e);
      }
      resolve(sdk);
    };
    if (/** @type {any} */ (window).CrazyGames?.SDK) { done(); return; }
    const s = document.createElement('script');
    s.src = SDK_URL;
    s.onload = done;
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
  return loading;
}

/** The SDK if it is running (after loadCrazyGames), else null. */
export const crazyGames = () => sdk;

/**
 * Where the saves and settings are kept: CrazyGames' data module on CrazyGames, else this browser's localStorage.
 * Both have the localStorage API; the data module throws when full (1 MB) or disabled, which the stores handle as a
 * refused write. @returns {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>}
 */
export function storage() {
  return sdk?.data ?? globalThis.localStorage;
}

/** @param {'gameplayStart' | 'gameplayStop' | 'loadingStart' | 'loadingStop' | 'happytime'} event */
function tell(event) {
  try { sdk?.game?.[event]?.(); } catch { /* the SDK's own problem: the game goes on */ }
}

let playing = false;
/** The player is playing (a game screen without a menu over it) or not; repeated calls are ignored. @param {boolean} on */
export function setPlaying(on) {
  if (on === playing) return;
  playing = on;
  tell(on ? 'gameplayStart' : 'gameplayStop');
}

/** The boot's loading time (optional in the SDK, it measures loading times). @param {boolean} on */
export const setLoading = (on) => tell(on ? 'loadingStart' : 'loadingStop');

/**
 * Follows CrazyGames' muteAudio setting: while it is on the game's sound stays muted, whatever the game's own volume.
 * @param {{ sound: { mute: boolean } }} game the Phaser game
 */
export function followMuteSetting(game) {
  if (!sdk?.game) return;
  const apply = () => { game.sound.mute = !!sdk.game.settings?.muteAudio || adPlaying; };
  apply();
  try { sdk.game.addSettingsChangeListener(apply); } catch { /* older SDK */ }
  muteApply = apply;
}

let adPlaying = false;
/** @type {() => void} */
let muteApply = () => {};

/**
 * A midgame ad, if CrazyGames has one now (it decides how often: at most one in 3 minutes). The game is muted only
 * while the ad really plays. Resolves when it is over, failed or was not filled; outside CrazyGames at once.
 * @param {{ sound: { mute: boolean } }} game the Phaser game
 * @returns {Promise<void>}
 */
export function midgameAd(game) {
  if (!sdk?.ad) return Promise.resolve();
  return new Promise((resolve) => {
    let over = false;
    const wasMuted = game.sound.mute;
    const finish = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      adPlaying = false;
      game.sound.mute = wasMuted;
      muteApply();
      resolve();
    };
    const timer = setTimeout(finish, AD_TIMEOUT_MS);
    try {
      sdk.ad.requestAd('midgame', {
        adStarted: () => { adPlaying = true; game.sound.mute = true; },
        adFinished: finish,
        adError: finish,
      });
    } catch { finish(); }
  });
}
