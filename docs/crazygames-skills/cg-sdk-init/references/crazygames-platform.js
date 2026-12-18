// @ts-check
// One platform module that wraps the CrazyGames HTML5 SDK v3. Every other part of the game calls these functions and
// never the SDK directly, so:
//   - only the CrazyGames build loads the SDK (other builds get the no-op branches);
//   - an SDK error or a missing SDK never stops the game (every call is optional-chained and inside try);
//   - outside CrazyGames (environment 'disabled') the SDK counts as absent.
// Engine-neutral: the game registers one function that mutes or unmutes its master audio (setAudioMuter below);
// nothing here knows the engine. In case of Phaser: setAudioMuter((m) => { game.sound.mute = m; }).

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
const INIT_TIMEOUT_MS = 8000;
const AD_TIMEOUT_MS = 60_000;

/** The build was made for CrazyGames (vite.config: define VITE_PLATFORM). Node scripts have no import.meta.env. */
export const crazyGamesBuild = (() => {
  try { return import.meta.env.VITE_PLATFORM === 'crazygames'; } catch { return false; }
})();

const env = /** @type {Record<string, string | undefined>} */ ((() => { try { return import.meta.env ?? {}; } catch { return {}; } })());

/** @type {any} the initialized SDK, or null (another build, not loaded, or environment 'disabled') */
let sdk = null;
/** @type {Promise<any> | null} */
let loading = null;

// ---------------------------------------------------------------- loading and init (cg-sdk-init)

/**
 * Loads and initializes the SDK once. Resolves with the SDK, or null when it is not available. Await it before the
 * game reads settings or saves (the Data module replaces localStorage).
 * @returns {Promise<any>}
 */
export function loadCrazyGames() {
  if (!crazyGamesBuild || typeof window === 'undefined') return Promise.resolve(null);
  loading ??= new Promise((resolve) => {
    const done = async () => {
      const api = /** @type {any} */ (window).CrazyGames?.SDK;
      if (!api) { resolve(null); return; }
      try {
        // the game must start even if the SDK never answers
        await Promise.race([api.init(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), INIT_TIMEOUT_MS))]);
        sdk = api.environment === 'disabled' ? null : api;   // 'local' (localhost) and 'crazygames' work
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

/** The SDK if it runs (after loadCrazyGames), else null. */
export const crazyGames = () => sdk;

/** @param {'gameplayStart' | 'gameplayStop' | 'loadingStart' | 'loadingStop' | 'happytime'} event */
function tell(event) {
  try { sdk?.game?.[event]?.(); } catch { /* the SDK's own problem: the game goes on */ }
}

/** Your own loading screen: true when it starts, false when the first screen is ready. @param {boolean} on */
export const setLoading = (on) => tell(on ? 'loadingStart' : 'loadingStop');

// ---------------------------------------------------------------- gameplay events (cg-gameplay-events)

let playing = false;
/** The player is in control of gameplay (no menu over it) or not; repeated values are ignored. @param {boolean} on */
export function setPlaying(on) {
  if (on === playing) return;
  playing = on;
  tell(on ? 'gameplayStart' : 'gameplayStop');
}

// ---------------------------------------------------------------- saves (cg-data-module-saves)

/**
 * Where saves and settings live: the Data module on CrazyGames (bound to the account, local for guests), else
 * localStorage. Same API; the Data module throws when full (1 MB) or disabled: handle it as a refused save.
 * @returns {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>}
 */
export function storage() {
  return sdk?.data ?? globalThis.localStorage;
}

// ---------------------------------------------------------------- language and device (cg-locale-and-device)

/** CrazyGames' locale (e.g. "en-US"), '' when unknown, null outside the CrazyGames build. @returns {string | null} */
export function platformLocale() {
  if (!crazyGamesBuild) return null;
  try { return String(sdk?.user?.systemInfo?.locale ?? '') || ''; } catch { return ''; }
}

/** 'desktop' | 'tablet' | 'mobile' as CrazyGames detects it, '' when unknown. */
export function crazyDevice() {
  try { return String(sdk?.user?.systemInfo?.device?.type ?? ''); } catch { return ''; }
}

// ---------------------------------------------------------------- audio (cg-audio-mute)

/** @type {(muted: boolean) => void} the game's master mute */
let muter = () => {};
/** The player's own sound switch (in-game settings): true = the player wants sound. */
let playerWantsSound = true;
let adPlaying = false;

/** The effective state: muted if CrazyGames says so, an ad plays, or the player switched sound off. */
function applyMute() {
  const cgMute = !!sdk?.game?.settings?.muteAudio;
  try { muter(cgMute || adPlaying || !playerWantsSound); } catch { /* the game's own problem */ }
}

/**
 * Registers the game's master mute and follows the muteAudio setting from now on (call after loadCrazyGames).
 * @param {(muted: boolean) => void} fn
 */
export function setAudioMuter(fn) {
  muter = fn;
  applyMute();
  try { sdk?.game?.addSettingsChangeListener?.(applyMute); } catch { /* an older SDK */ }
}

/** The in-game sound switch goes through here, so it can never unmute what CrazyGames muted. @param {boolean} on */
export function setPlayerSound(on) {
  playerWantsSound = on;
  applyMute();
}

/** CrazyGames forces mute now (show the in-game switch as off and disabled). */
export const platformMuted = () => !!sdk?.game?.settings?.muteAudio;

// ---------------------------------------------------------------- video ads (cg-video-ads)

/**
 * One video ad as a Promise: true on adFinished, false on adError, unfilled, timeout or a thrown error. Muted only
 * while the ad really plays (adStarted). @param {'midgame' | 'rewarded'} type @returns {Promise<boolean>}
 */
function requestAd(type) {
  return new Promise((resolve) => {
    let over = false;
    /** @param {boolean} ok */
    const finish = (ok) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      adPlaying = false;
      applyMute();
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), AD_TIMEOUT_MS);
    try {
      sdk.ad.requestAd(type, {
        adStarted: () => { adPlaying = true; applyMute(); },
        adFinished: () => finish(true),
        adError: (/** @type {any} */ e) => {   // always pass adError, or a failed rewarded ad counts as finished
          if (type === 'rewarded' && (e?.code === 'adsDisabled' || e?.code === 'adblock')) rewardedOk = false;
          finish(false);
        },
      });
    } catch { finish(false); }
  });
}

/**
 * A midgame ad at a natural break. Resolves when it is over, failed or was unfilled (adCooldown too); outside
 * CrazyGames at once. Keep the screen blocked (input off, a spinner) until it resolves. @returns {Promise<void>}
 */
export async function midgameAd() {
  if (sdk?.ad) await requestAd('midgame');
}

/** Rewarded ads are offered only when the build allows them (Full Launch) and the session has not refused one. */
let rewardedOk = crazyGamesBuild && env.VITE_CG_REWARDED === '1';

/** A rewarded ad button may be shown now. */
export const rewardedAvailable = () => !!sdk?.ad && rewardedOk;

/** A rewarded ad: resolves true only if it played to the end; give the reward only then. @returns {Promise<boolean>} */
export function rewardedAd() {
  return rewardedAvailable() ? requestAd('rewarded') : Promise.resolve(false);
}

// ---------------------------------------------------------------- leaderboard (cg-leaderboard)

/**
 * The score encrypted with the Developer Portal's Encryption Key: AES-GCM, a random 12-byte IV, base64(iv + ciphertext).
 * @param {number} score @param {string} key base64, 32 bytes
 */
export async function encryptScore(score, key) {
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

/** Submits a score for a signed-in player, only when the build has the key; never throws. @param {number} score */
export async function submitScore(score) {
  const key = env.VITE_CG_LEADERBOARD_KEY ?? '';
  if (!crazyGamesBuild || !key || !sdk?.user?.submitScore) return;
  try {
    const user = await sdk.user.getUser();
    if (!user) return;   // guests are not on the leaderboard
    sdk.user.submitScore({ encryptedScore: await encryptScore(score, key), score });
  } catch (e) {
    console.warn('[crazygames] the score was not submitted:', e?.message ?? e);
  }
}

// ---------------------------------------------------------------- friends (cg-friends)

/**
 * The signed-in player's CrazyGames friends, all pages (50 a page, at most 10 pages, one call every 250 ms+).
 * null for a guest, outside CrazyGames or on an error.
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
    if (e?.code !== 'userNotAuthenticated') console.warn('[crazygames] friends not listed:', e?.code ?? e?.message ?? e);
    return null;
  }
}

// ---------------------------------------------------------------- multiplayer (cg-multiplayer-rooms, cg-instant-multiplayer)

/** The invite parameter that carries the room code (use the same name as your web build's ?room= link). */
const ROOM_PARAM = 'room';
/** The last report, so an unchanged state is not sent again. */
let reported = '';

/** Which room the player is in and whether friends may join it now. @param {string} code unique in the game @param {boolean} joinable */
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

/** The player left the room. Call it from every exit path (leave, kick, room deleted, scene shutdown). */
export function reportLeftRoom() {
  if (!sdk?.game || !reported) return;
  reported = '';
  try { sdk.game.leftRoom?.(); } catch { /* the SDK's own problem */ }
}

/** The CrazyGames invite link of a room, or null outside CrazyGames (then copy your own link). @param {string} code */
export function crazyInviteLink(code) {
  try { return sdk?.game?.inviteLink?.({ [ROOM_PARAM]: code }) ?? null; } catch { return null; }
}

/** The room code the game was started with from an invite (link, notification, friends drawer), or null. */
export function invitedRoom() {
  try { return sdk?.game?.getInviteParam?.(ROOM_PARAM) ?? sdk?.game?.inviteParams?.[ROOM_PARAM] ?? null; } catch { return null; }
}

/** CrazyGames started the game for multiplayer: go straight into a new private room. */
export function instantMultiplayer() {
  return !!sdk?.game?.isInstantMultiplayer;
}

/**
 * Calls back with the room code when the player, already in the game, joins a friend from the CrazyGames UI.
 * @param {(code: string) => void} onJoin @returns {() => void} removes the listener
 */
export function onCrazyJoinRoom(onJoin) {
  if (!sdk?.game?.addJoinRoomListener) return () => {};
  const listener = (/** @type {any} */ params) => { const code = params?.[ROOM_PARAM]; if (typeof code === 'string') onJoin(code); };
  try { sdk.game.addJoinRoomListener(listener); } catch { return () => {}; }
  return () => { try { sdk.game.removeJoinRoomListener(listener); } catch { /* gone */ } };
}

// ---------------------------------------------------------------- chat (cg-chat-moderation)

/** The game settings turned chat off. Read it whenever the chat is drawn (it can change; see the settings listener). */
export function chatDisabled() {
  return !!sdk?.game?.settings?.disableChat;
}

// ---------------------------------------------------------------- extras (cg-sdk-extras)

/** Site celebration for a real achievement; use sparingly. */
export const happytime = () => tell('happytime');

let context = '';
/**
 * Attached to player feedback so reports can be reproduced; null clears it (the player left the game).
 * @param {Record<string, string | number | boolean> | null} ctx
 */
export function gameContext(ctx) {
  const json = ctx ? JSON.stringify(ctx) : '';
  if (json === context || !sdk?.game) return;
  context = json;
  try { if (ctx) sdk.game.setGameContext(ctx); else sdk.game.clearGameContext(); } catch { /* an older SDK */ }
}

/** A downloaded copy in the CrazyGames app, maybe without internet: hide multiplayer and network features. */
export function offlineMode() {
  try { return sdk?.game?.isOfflineMode === true; } catch { return false; }
}
