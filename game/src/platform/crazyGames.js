// @ts-check
// The CrazyGames platform (docs/crazy-games/): only in the CrazyGames package (vite --mode crazygames, VITE_PLATFORM),
// every other build gets the no-op branches and never loads the SDK.
//   - Data module: the saves and settings live in CrazyGames' storage (synced to the player's CrazyGames account,
//     localStorage for its guests; docs/crazy-games/sdk/06-data.md), through storage() below.
//   - Game module: gameplayStart / gameplayStop around the playing time, loadingStart / loadingStop around the boot,
//     the muteAudio setting (it overrides the game's own volume).
//   - Video ads: a midgame ad only at the end of a game (game over, match end), never during play or on a navigation
//     button (docs/crazy-games/requirements/04-ads.md); the game is muted while it plays and its screen waits for it.
//     Rewarded ads (single player: a money bonus, a second chance at GAME OVER; spec/crazygames.md#reklám) only when
//     the package is built with VITE_CG_REWARDED=1 (Full Launch): in Basic Launch CrazyGames shows no ads, and a
//     rewarded button without effect gets the game rejected. A session that reports adsDisabled or adblock hides them.
//   - Leaderboard (spec/crazygames.md#ranglista): multiplayer wins, submitted encrypted with the key of
//     VITE_CG_LEADERBOARD_KEY (the Developer Portal's Encryption Key; without it nothing is submitted).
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
 * The player's language as CrazyGames tells it (systemInfo.locale, e.g. "en-US"; docs/crazy-games/sdk/05-user.md),
 * or null outside the CrazyGames package. The requirements (docs/crazy-games/requirements/03-gameplay.md) ask the
 * game to follow it, with English when it is missing, instead of the browser's language.
 * @returns {string | null}
 */
export function platformLocale() {
  if (!crazyGamesBuild) return null;
  try { return String(sdk?.user?.systemInfo?.locale ?? '') || ''; } catch { return ''; }
}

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

/**
 * CrazyGames' celebration (confetti on the site; docs/crazy-games/sdk/04-game.md, "Happy time"). Called when the
 * player unlocks a technology (decision 2026-12-17). Nothing outside the CrazyGames package.
 */
export const happytime = () => tell('happytime');

let playing = false;
/** The player is playing (a game screen without a menu over it) or not; repeated calls are ignored. @param {boolean} on */
export function setPlaying(on) {
  if (on === playing) return;
  playing = on;
  tell(on ? 'gameplayStart' : 'gameplayStop');
}

let context = '';
/**
 * What the player is doing, attached to the feedback players send about the game (docs/crazy-games/sdk/04-game.md
 * #game-context), so a report can be reproduced; null clears it (left the game). Repeated values are ignored.
 * @param {Record<string, string | number | boolean> | null} ctx
 */
export function gameContext(ctx) {
  const json = ctx ? JSON.stringify(ctx) : '';
  if (json === context || !sdk?.game) return;
  context = json;
  try { if (ctx) sdk.game.setGameContext(ctx); else sdk.game.clearGameContext(); } catch { /* an older SDK */ }
}

/**
 * The device CrazyGames reports (systemInfo.device.type: desktop, tablet or mobile; docs/crazy-games/sdk/05-user.md
 * #system-info), '' when unknown. The CrazyGames package decides the mobile notice by this, not by the user agent.
 */
export function crazyDevice() {
  try { return String(sdk?.user?.systemInfo?.device?.type ?? ''); } catch { return ''; }
}

/**
 * A downloaded copy in the CrazyGames app, maybe without internet (docs/crazy-games/sdk/04-game.md#offline-mode):
 * the multiplayer and every network feature are hidden (net/config.js firebaseConfigured).
 */
export function offlineMode() {
  try { return sdk?.game?.isOfflineMode === true; } catch { return false; }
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

const env = /** @type {Record<string, string | undefined>} */ ((() => { try { return import.meta.env ?? {}; } catch { return {}; } })());
/** Rewarded ads may be offered in this session: the build allows them, and CrazyGames has not refused one yet. */
let rewardedOk = crazyGamesBuild && env.VITE_CG_REWARDED === '1';

/** A rewarded ad can be offered now (the SDK runs, the build allows it, no adsDisabled / adblock this session). */
export const rewardedAvailable = () => !!sdk?.ad && rewardedOk;

/**
 * A rewarded ad (docs/crazy-games/sdk/02-video-ads.md). Resolves true only if it played to the end (adFinished):
 * on adError (unfilled, adblock, cooldown…) there is no reward. adsDisabled and adblock hide the rewarded buttons for
 * the rest of the session. The game is muted while the ad plays.
 * @param {{ sound: { mute: boolean } }} game the Phaser game
 * @returns {Promise<boolean>}
 */
export function rewardedAd(game) {
  if (!rewardedAvailable()) return Promise.resolve(false);
  return new Promise((resolve) => {
    let over = false;
    const wasMuted = game.sound.mute;
    /** @param {boolean} ok */
    const finish = (ok) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      adPlaying = false;
      game.sound.mute = wasMuted;
      muteApply();
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), AD_TIMEOUT_MS);
    try {
      sdk.ad.requestAd('rewarded', {
        adStarted: () => { adPlaying = true; game.sound.mute = true; },
        adFinished: () => finish(true),
        adError: (/** @type {any} */ e) => {
          if (e?.code === 'adsDisabled' || e?.code === 'adblock') rewardedOk = false;
          finish(false);
        },
      });
    } catch { finish(false); }
  });
}

/**
 * The score encrypted for the leaderboard (AES-GCM with the Developer Portal's key, docs/crazy-games/sdk/09-leaderboard-sdk.md).
 * @param {number} score @param {string} key base64, 32 bytes
 */
async function encryptScore(score, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const raw = Uint8Array.from(atob(key), (c) => c.charCodeAt(0));
  const k = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt']);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(String(score)));
  const out = new Uint8Array(iv.length + data.byteLength);
  out.set(iv);
  out.set(new Uint8Array(data), iv.length);
  let bin = '';
  for (const b of out) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * A multiplayer win for the leaderboard (incremental POINTS: each win adds 1; spec/crazygames.md#ranglista). Only for
 * a signed-in CrazyGames account, and only when the package has the encryption key; never throws.
 */
export async function submitWin() {
  const key = env.VITE_CG_LEADERBOARD_KEY ?? '';
  if (!crazyGamesBuild || !key || !sdk?.user?.submitScore) return;
  try {
    const user = await sdk.user.getUser();
    if (!user) return;   // a guest is not on the leaderboard
    sdk.user.submitScore({ encryptedScore: await encryptScore(1, key), score: 1 });
  } catch (e) {
    console.warn('[crazygames] the score was not submitted:', e?.message ?? e);
  }
}

/**
 * The signed-in CrazyGames account's friends (docs/crazy-games/sdk/05-user.md#get-friends), all pages (50 a page,
 * at most 500 friends; one call every 250 ms). null for a guest, outside CrazyGames or on an error.
 * @returns {Promise<{ id: string, username: string, picture: string }[] | null>}
 */
export async function crazyFriends() {
  if (!sdk?.user?.listFriends) return null;
  /** @type {{ id: string, username: string, picture: string }[]} */
  const out = [];
  try {
    for (let page = 1; page <= 10; page++) {
      if (page > 1) await new Promise((r) => setTimeout(r, 300));
      const res = await sdk.user.listFriends({ page, size: 50 });
      for (const f of res?.friends ?? []) {
        if (typeof f?.id === 'string') out.push({ id: f.id, username: String(f.username ?? ''), picture: String(f.profilePictureUrl ?? '') });
      }
      if (!res?.hasMore) break;
    }
    return out;
  } catch (e) {
    if (e?.code !== 'userNotAuthenticated') console.warn('[crazygames] the friends were not listed:', e?.code ?? e?.message ?? e);
    return null;
  }
}

// ---- multiplayer (docs/crazy-games/sdk/04-game.md "Room data", "Invite link", "Instant multiplayer", "Room join
// listener"; docs/crazy-games/requirements/06-multiplayer.md). The invite parameter is the room code: `room`. ----

/** The invite parameter that carries the room code (the same name as the web build's ?room= link). */
const ROOM_PARAM = 'room';
/** The room last reported, so a repeated report with the same values is not sent again. */
let reported = '';

/**
 * Tells CrazyGames which room the player is in and whether friends may join it (the lobby, while it has a free
 * seat). CrazyGames then shows its Join / Invite buttons and notifications.
 * @param {string} code the room code (unique in the game) @param {boolean} joinable
 */
export function reportRoom(code, joinable) {
  const key = `${code}:${joinable}`;
  if (!sdk?.game?.updateRoom || key === reported) return;
  reported = key;
  try {
    sdk.game.updateRoom(joinable
      ? { roomId: code, isJoinable: true, inviteParams: { [ROOM_PARAM]: code } }
      : { roomId: code, isJoinable: false });
  } catch { /* the SDK's own problem */ }
}

/** The player left the room (back to the menus). */
export function reportLeftRoom() {
  if (!sdk?.game || !reported) return;
  reported = '';
  try { sdk.game.leftRoom?.(); } catch { /* the SDK's own problem */ }
}

/** The CrazyGames invite link of a room (it opens the game on CrazyGames and joins the room), or null outside it. @param {string} code */
export function crazyInviteLink(code) {
  try { return sdk?.game?.inviteLink?.({ [ROOM_PARAM]: code }) ?? null; } catch { return null; }
}

/** The room code the game was started with from a CrazyGames invite (link, notification, friends list), or null. */
export function invitedRoom() {
  try { return sdk?.game?.getInviteParam?.(ROOM_PARAM) ?? sdk?.game?.inviteParams?.[ROOM_PARAM] ?? null; } catch { return null; }
}

/** CrazyGames started the game for multiplayer (e.g. its multiplayer page): straight into a new private room. */
export function instantMultiplayer() {
  return !!sdk?.game?.isInstantMultiplayer;
}

/**
 * Calls back with the room code when the player, already in the game, joins a friend's room from the CrazyGames UI.
 * @param {(code: string) => void} onJoin @returns {() => void} removes the listener
 */
export function onCrazyJoinRoom(onJoin) {
  if (!sdk?.game?.addJoinRoomListener) return () => {};
  const listener = (/** @type {any} */ params) => { const code = params?.[ROOM_PARAM]; if (typeof code === 'string') onJoin(code); };
  try { sdk.game.addJoinRoomListener(listener); } catch { return () => {}; }
  return () => { try { sdk.game.removeJoinRoomListener(listener); } catch { /* gone */ } };
}

/** CrazyGames' game settings turned the chat off (docs/crazy-games/requirements/06-multiplayer.md#chat). */
export function chatDisabled() {
  return !!sdk?.game?.settings?.disableChat;
}
