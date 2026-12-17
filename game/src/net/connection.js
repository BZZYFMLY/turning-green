// @ts-check
// The Firebase connection and the player's account, loaded lazily: the SDK is a separate chunk that only the new game
// screen downloads (and only when Firebase is set), so a single player game started elsewhere never loads it
// (plans/multiplayer-plan-firebase-only.md, 3.).
// Sign-in (spec/multiplayer.md#áttekintés): a guest at first (decision 2026-12-16: Firebase's anonymous sign-in; in
// the Cloudflare build a guest identity of the game's server), who can sign in with Google (Firebase: the guest
// account is linked to it, keeping its name and data) or, in the Cloudflare build, with the CrazyGames account.
// A player who signed out stays signed out in this browser until signing in or choosing PLAY AS GUEST. In the real project the account stays signed in in
// this browser (local persistence); on the emulator it lasts as long as the browser tab (session persistence), so two
// tabs can be two test accounts. The account's profile (net/profile.js) is followed live: name#tag, colour and the
// running game it can return to (private/{uid}/game, readable by the player only).
import { firebaseConfig, useEmulator, appCheckSiteKey, cloudflareBackend } from './config.js';
import { crazyGamesBuild } from '../platform/crazyGames.js';
import { nameFromCrazyGames, saveProfile, CG_NAME_MAX } from './profile.js';
import { PLAYER_COLORS } from '../config/players.js';

/**
 * @typedef {{ name: string, tag: string, color: number, photo?: string }} Profile
 * @typedef {{
 *   D: typeof import('firebase/database'),
 *   db: import('firebase/database').Database,
 *   uid: string,
 *   serverNow: () => number,
 *   readonly profile: Profile | null,
 *   readonly game: string | null,
 *   readonly guest: boolean,
 *   photo: string | null,
 * }} Connection
 *   D: the Realtime Database functions (ref, set, onValue, …); serverNow: the server's clock in ms;
 *   profile: the signed-in player's profile as it is now (null: not chosen yet); game: the room code of the running
 *   game the player can return to (net/rooms.js rememberGame), or null
 * @typedef {{ ready: boolean, uid: string | null, guest: boolean, photo: string | null, profile: Profile | null, profileKnown: boolean,
 *   crazyName: string | null, autoNaming: boolean }} AccountState
 *   crazyName: the CrazyGames package: the player name the game gives (the CrazyGames username, or Guest for a
 *   guest; it cannot be changed in the game); autoNaming: that name is being looked up or saved (the name window waits)
 *   ready: the sign-in state is known; guest: a guest account (not Google / CrazyGames); profileKnown: the profile of
 *   the signed-in account has been read
 */

/** Thrown with a code the screens translate (S.account.errors). */
/**
 * The account's picture, if it is one the rules accept: the Google profile picture (https on googleusercontent.com,
 * the Firebase build) or the CrazyGames avatar (https on images.crazygames.com, the CrazyGames package); else null.
 * @param {string | null | undefined} url
 */
export function safePhoto(url) {
  return typeof url === 'string' && url.length <= 500
    && (/^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//.test(url) || /^https:\/\/images\.crazygames\.com\//.test(url)) ? url : null;
}

/**
 * The account's Google picture as its sign-in token carries it (the `picture` claim): the rules accept only this one
 * (auth.token.picture), so the picture cannot be any other image. null without one, or if the token cannot be read.
 * @param {import('firebase/auth').User} user @returns {Promise<string | null>}
 */
export function tokenPhoto(user) {
  return user.getIdTokenResult().then((r) => safePhoto(/** @type {any} */ (r.claims.picture))).catch(() => null);
}

export class AuthError extends Error {
  /** @param {'signedOut' | 'popup' | 'domain' | 'failed'} code @param {string} [detail] the Firebase error code */
  constructor(code, detail = '') { super(code); this.code = code; this.detail = detail; }
}

/** Rejects after ms milliseconds: an unreachable server (emulator not running) must not hang the screen. */
export function withTimeout(promise, ms = 6000) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

/** @type {AccountState} */
const state = { ready: false, uid: null, guest: false, photo: null, profile: null, profileKnown: false, crazyName: null, autoNaming: false };

/** Set when the player signs out: no guest account is made for them automatically in this browser. */
const SIGNED_OUT_KEY = 'tg-signed-out';
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const signedOutHere = () => !!storage()?.getItem(SIGNED_OUT_KEY);
/** The running game the signed-in player can return to (private/{uid}/game). @type {string | null} */
let game = null;
/** The game above has been read for the signed-in account. */
let gameKnown = false;
/** @type {Set<(s: AccountState) => void>} */
const listeners = new Set();
const notify = () => { for (const fn of listeners) fn({ ...state }); };

/**
 * @typedef {{ A: typeof import('firebase/auth'), D: typeof import('firebase/database'),
 *   auth: import('firebase/auth').Auth, db: import('firebase/database').Database, serverNow: () => number }} Firebase
 */
/** @type {Promise<Firebase> | null} */
let opening = null;

/** The Firebase app, opened on the first call. A failed attempt is forgotten, so the next call tries again. */
function firebase() {
  opening ??= open().catch((e) => { opening = null; throw e; });
  return opening;
}

/** The emulators' host: the page's host (an IPv6 address in brackets), 127.0.0.1 for localhost or outside a page. */
function emulatorHost() {
  const h = globalThis.location?.hostname;
  if (!h || h === 'localhost') return '127.0.0.1';
  return h.includes(':') && !h.startsWith('[') ? `[${h}]` : h;
}

/**
 * The backend's modules: Firebase, or in the Cloudflare build (vite --mode cloudflare, plans/dual-deploy-plan.md) the
 * same API over the game's own server (net/cf/), with the CrazyGames account or a guest identity instead of Google.
 * Only the chosen one is in the bundle.
 */
async function backend() {
  // Written out (not cloudflareBackend): Vite puts the build's value here, so the other backend's chunk is not built.
  if (import.meta.env.VITE_NET_BACKEND === 'cloudflare') {
    const [A, D] = await Promise.all([import('./cf/auth.js'), import('./cf/database.js')]);
    return { initializeApp: /** @type {(c: any) => any} */ (() => null), A: /** @type {any} */ (A), D: /** @type {any} */ (D) };
  }
  const [{ initializeApp }, A, D] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/database')]);
  return { initializeApp, A, D };
}

async function open() {
  const { initializeApp, A, D } = await backend();
  const app = initializeApp(firebaseConfig);
  if (appCheckSiteKey && !useEmulator && !cloudflareBackend) {
    // Before Auth and the database: their requests carry the App Check token from the first one on.
    const { initializeAppCheck, ReCaptchaV3Provider } = await import('firebase/app-check');
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
  }
  const auth = A.initializeAuth(app, {
    persistence: useEmulator ? A.browserSessionPersistence : A.browserLocalPersistence,
    popupRedirectResolver: A.browserPopupRedirectResolver,
  });
  const db = D.getDatabase(app);
  if (useEmulator && !cloudflareBackend) {
    // The emulators run on the machine that serves the page (npm run dev --host): from another computer of the
    // network that is the page's own host, not 127.0.0.1.
    const host = emulatorHost();
    A.connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    D.connectDatabaseEmulator(db, host, 9000);
  }
  // The server's clock: the game time of a room runs from its start time on the server, the same for everyone.
  let offset = 0;
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { offset = Number(s.val()) || 0; });
  /** @type {(() => void) | null} */
  let offProfile = null;
  /** @type {(() => void) | null} */
  let offGame = null;
  /** @type {(() => void) | null} */
  let offPresence = null;
  let guestTried = false;
  A.onAuthStateChanged(auth, (user) => {
    offProfile?.();
    offProfile = null;
    offGame?.();
    offGame = null;
    game = null;
    gameKnown = false;
    offPresence?.();
    offPresence = null;
    // Nobody signed in (and the player did not sign out here): a guest account, then this runs again with it.
    if (!user && !signedOutHere() && !guestTried) {
      guestTried = true;
      A.signInAnonymously(auth).catch((e) => {
        console.warn('[auth] guest sign-in failed:', e?.code || e);
        state.ready = true;
        notify();
      });
      return;
    }
    state.ready = true;
    state.uid = user?.uid ?? null;
    state.guest = !!user?.isAnonymous;
    state.photo = null;
    state.profile = null;
    state.profileKnown = !user;
    // The CrazyGames package: nobody chooses a name (spec/crazygames.md#fiók-mentés). A CrazyGames account's name is
    // its CrazyGames username, a guest's is GUEST_NAME (with its #tag).
    state.crazyName = null;
    state.autoNaming = crazyGamesBuild && !!user;
    notify();
    if (!user) return;
    if (state.autoNaming) {
      const uid = user.uid;
      const crazy = /** @type {any} */ (user).provider === 'crazygames';
      /** @type {Promise<string | null>} */ ((crazy ? /** @type {any} */ (A).crazyGamesUsername() : Promise.resolve(null)).catch(() => null)).then((username) => {
        if (state.uid !== uid) return;
        state.crazyName = crazy ? nameFromCrazyGames(username) ?? PLAYER_NAME : GUEST_NAME;
        notify();
        syncCrazyName(D, db, uid);
      });
    }
    const photoOf = tokenPhoto(user);
    photoOf.then((photo) => { if (state.uid === user.uid && state.photo !== photo) { state.photo = photo; notify(); } });
    /** The picture value the profile was last told (written once per value, so a refused write does not repeat). */
    let photoSent;
    offGame = D.onValue(D.ref(db, `private/${user.uid}/game`), (s) => {
      if (state.uid !== user.uid) return;
      game = typeof s.val() === 'string' ? s.val() : null;
      gameKnown = true;
      notify();
    }, () => { gameKnown = true; });
    offProfile = D.onValue(D.ref(db, `profiles/${user.uid}`), (s) => {
      if (state.uid !== user.uid) return;
      // An older version kept the running game in the public profile: it moves to private/{uid}/game.
      const old = s.val()?.game;
      if (typeof old === 'string') D.update(D.ref(db), { [`private/${user.uid}/game`]: old, [`profiles/${user.uid}/game`]: null }).catch(() => {});
      state.profile = parseProfile(s.val());
      state.profileKnown = true;
      syncCrazyName(D, db, user.uid);
      // The profile keeps the Google picture up to date, so friends see it too.
      const profile = state.profile;
      photoOf.then((photo) => {
        if (state.uid !== user.uid || !profile || (profile.photo ?? null) === photo || photoSent === photo) return;
        photoSent = photo;
        D.set(D.ref(db, `profiles/${user.uid}/photo`), photo).catch((e) => console.warn('[profile] the picture was not saved:', e?.code || e));
      });
      notify();
    }, () => { state.profileKnown = true; notify(); });
    offPresence = followPresence(D, db, user.uid, () => Date.now() + offset);
  });
  return { A, D, auth, db, serverNow: () => Date.now() + offset };
}

/**
 * The CrazyGames package: keeps the profile's name equal to the CrazyGames username, or GUEST_NAME for a guest (a new
 * account gets its profile with a random colour; a changed username is followed). Once the profile and the username are both known; a failed
 * write lets the player choose a name (autoNaming off).
 */
let crazySyncing = false;
/** The CrazyGames package: a guest's name, and a CrazyGames account's if its username cannot be a name. */
const GUEST_NAME = 'Guest';
const PLAYER_NAME = 'Player';
function syncCrazyName(D, db, uid) {
  const name = state.crazyName;
  if (!crazyGamesBuild || !name || !state.profileKnown || state.uid !== uid || crazySyncing) return;
  if (state.profile?.name === name) {
    if (state.autoNaming) { state.autoNaming = false; notify(); }
    return;
  }
  crazySyncing = true;
  const profile = state.profile;
  const color = profile?.color ?? Math.floor(Math.random() * PLAYER_COLORS.length);
  saveProfile({ D, db, uid, profile, photo: null }, { name, color, max: CG_NAME_MAX })
    .catch((e) => { console.warn('[profile] the CrazyGames name was not saved:', e?.message || e); })
    .finally(() => {
      crazySyncing = false;
      if (state.uid === uid && state.autoNaming) { state.autoNaming = false; notify(); }
    });
}

/** A stored profile, or null if it has the wrong shape. @param {any} v @returns {Profile | null} */
function parseProfile(v) {
  if (!v || typeof v.name !== 'string' || typeof v.tag !== 'string' || !Number.isInteger(v.color)) return null;
  return { name: v.name, tag: v.tag, color: v.color, ...(typeof v.photo === 'string' ? { photo: v.photo } : {}) };
}

/**
 * Follows the account: called at once with the current state, then on every change (sign-in, sign-out, profile).
 * Opens Firebase if it is not open yet. @param {(s: AccountState) => void} fn @returns {() => void} stops following
 */
export function watchAccount(fn) {
  listeners.add(fn);
  fn({ ...state });
  firebase().catch(() => { state.ready = true; notify(); });
  return () => { listeners.delete(fn); };
}

/** The account state now (without opening Firebase). */
export const accountState = () => ({ ...state });

/**
 * Signs in with Google in a popup (the Cloudflare build: CrazyGames' sign-in). A guest's account is linked to the
 * Google account, so its name and data stay; if that Google account is already a player, it signs in to that one.
 * AuthError 'popup': the player closed it or the browser blocked it.
 */
export async function signIn() {
  const { A, auth } = await firebase();
  storage()?.removeItem(SIGNED_OUT_KEY);
  const user = auth.currentUser;
  try {
    if (user?.isAnonymous && !cloudflareBackend) {
      try {
        await A.linkWithPopup(user, new A.GoogleAuthProvider());
        // The same account (no sign-in event): it is not a guest any more, and its token has the picture now.
        await user.getIdToken(true);
        state.guest = false;
        state.photo = await tokenPhoto(user);
        notify();
      } catch (e) {
        const credential = e?.code === 'auth/credential-already-in-use' ? A.GoogleAuthProvider.credentialFromError(e) : null;
        if (!credential) throw e;
        await A.signInWithCredential(auth, credential);
      }
    } else {
      await A.signInWithPopup(auth, new A.GoogleAuthProvider());
    }
  } catch (e) {
    const code = String(e?.code ?? '');
    console.warn('[auth] sign-in failed:', code || e);
    if (code === 'auth/unauthorized-domain') throw new AuthError('domain', code);
    throw new AuthError(code.includes('popup') || code.includes('cancelled') ? 'popup' : 'failed', code);
  }
}

/** PLAY AS GUEST (after signing out): a new guest account. */
export async function playAsGuest() {
  const { A, auth } = await firebase();
  storage()?.removeItem(SIGNED_OUT_KEY);
  try {
    await A.signInAnonymously(auth);
  } catch (e) {
    console.warn('[auth] guest sign-in failed:', e?.code || e);
    throw new AuthError('failed', String(e?.code ?? ''));
  }
}

export async function signOut() {
  const { A, D, auth, db } = await firebase();
  storage()?.setItem(SIGNED_OUT_KEY, '1');
  // This page's connection goes offline for the friends at once (the player's other devices keep theirs).
  const ref = presenceRef;
  writePresence = null;
  if (ref) await withTimeout(D.set(ref, null), 3000).catch(() => {});
  await A.signOut(auth);
}

/**
 * Deletes the signed-in account and all of its data (net/account.js). Google confirms the account first (a fresh
 * sign-in in a popup, which Firebase needs to delete an account), then the data goes, then the Auth account.
 * AuthError 'popup': the confirmation was closed, nothing was deleted; 'failed': otherwise.
 */
export async function deleteAccount() {
  const { A, auth } = await firebase();
  const user = auth.currentUser;
  if (!user) throw new AuthError('signedOut');
  try {
    // A guest has nothing to confirm with (and the Cloudflare build's accounts need no confirmation).
    if (!user.isAnonymous && !cloudflareBackend) await A.reauthenticateWithPopup(user, new A.GoogleAuthProvider());
  } catch (e) {
    const code = String(e?.code ?? '');
    console.warn('[auth] confirming the account failed:', code || e);
    throw new AuthError(code.includes('popup') || code.includes('cancelled') ? 'popup' : 'failed', code);
  }
  const net = await connect();
  writePresence = null;   // the status must not be written back while the data goes
  const { eraseAccountData } = await import('./account.js');
  try {
    await eraseAccountData(net);
    await A.deleteUser(user);
  } catch (e) {
    console.warn('[auth] deleting the account failed:', e?.code || e);
    throw new AuthError('failed', String(e?.code ?? ''));
  }
}

/**
 * The database connection of the signed-in player (a guest too). AuthError 'signedOut' when nobody is signed in.
 * @returns {Promise<Connection>}
 */
export async function connect() {
  const { D, db, auth, serverNow } = await firebase();
  await withTimeout(auth.authStateReady());
  const user = auth.currentUser;
  if (!user) throw new AuthError('signedOut');
  const uid = user.uid;
  if (state.uid === uid && !state.profileKnown) {
    // The profile listener has not answered yet: read it once, so a room can be joined with the name at once.
    const snap = await withTimeout(D.get(D.ref(db, `profiles/${uid}`)));
    if (state.uid === uid && !state.profileKnown) { state.profile = parseProfile(snap.val()); state.profileKnown = true; notify(); }
  }
  if (state.uid === uid && !gameKnown) {
    // Nor the remembered game: read it once, so the new game screen can offer the return at once.
    const g = (await withTimeout(D.get(D.ref(db, `private/${uid}/game`)))).val();
    if (state.uid === uid && !gameKnown) { game = typeof g === 'string' ? g : null; gameKnown = true; }
  }
  const photo = await tokenPhoto(user);
  return {
    D, db, uid, serverNow, photo,
    get profile() { return state.uid === uid ? state.profile : null; },
    get game() { return state.uid === uid ? game : null; },
    // A guest has no friends, invites or cloud saves (spec/multiplayer.md#áttekintés; the rules refuse them).
    get guest() { return state.uid === uid ? state.guest : true; },
  };
}

// ---------- Presence (spec/multiplayer.md#közösség): online / lobby / game, seen only by friends ----------

/** @typedef {'online' | 'lobby' | 'game'} Presence */
/** @type {Presence} */
let presence = 'online';
/** @type {(() => void) | null} writes the presence again (null: not signed in, signing out or deleting the account) */
let writePresence = null;
/** This page's entry under status/{uid} (null: not connected yet). */
let presenceRef = null;

/**
 * A status entry not refreshed for this long is stale (spec/multiplayer.md#közösség): the friends see that page as
 * closed, and the player's next sign-in deletes it. The server removes an entry when its page disconnects, but if that
 * is ever missed, the entry would otherwise stay forever.
 */
export const PRESENCE_TTL_MS = 20_000;
/** How often an open page refreshes its status entry: well inside PRESENCE_TTL_MS, so one late write is not missed. */
export const PRESENCE_BEAT_MS = 8_000;
/**
 * A page hidden this long (another tab, a minimised window) stops refreshing its entry, so it expires and the friends
 * see it closed: the browser runs a long hidden page's timers only once a minute, which made it flicker between online
 * and offline, and a multiplayer game does not run in a hidden page anyway. Shown again, it writes its state at once.
 */
export const PRESENCE_HIDDEN_MS = 120_000;

/**
 * Keeps status/{uid}/{connection} while the page is connected: written again every PRESENCE_BEAT_MS, removed by the
 * server when the connection is lost. Every page (tab, device) has its own entry, so closing one does not show the
 * player offline while another is open; the friends see the highest fresh state of all (friends.js presenceOf).
 * On the first connection the player's stale entries (left by pages whose removal was missed) are deleted.
 * @param {() => number} serverNow @returns {() => void} stop
 */
function followPresence(D, db, uid, serverNow) {
  // One key for the page's whole life: a reconnect writes the same entry again.
  const ref = D.push(D.ref(db, `status/${uid}`));
  presenceRef = ref;
  let connected = false;
  let swept = false;
  // Only while this is the current writer: signing out or deleting the account clears writePresence, and a reconnect
  // meanwhile must not write the status back. The whole entry is written, so an entry swept by another page of the
  // player (this one was asleep, a background tab) comes back.
  let asleep = false;
  const write = () => { if (connected && !asleep && writePresence === write) D.set(ref, { state: presence, at: D.serverTimestamp() }).catch(() => {}); };
  const sweep = () => {
    D.get(D.ref(db, `status/${uid}`)).then((s) => {
      const limit = serverNow() - PRESENCE_TTL_MS;
      /** @type {Record<string, null>} */
      const stale = {};
      for (const [key, v] of Object.entries(s.val() ?? {})) {
        if (key !== ref.key && !(Number(v?.at) >= limit)) stale[`status/${uid}/${key}`] = null;
      }
      if (writePresence === write && Object.keys(stale).length) return D.update(D.ref(db), stale);
    }).catch(() => {});
  };
  const off = D.onValue(D.ref(db, '.info/connected'), (s) => {
    connected = s.val() === true;
    if (!connected) return;
    D.onDisconnect(ref).remove().then(write).catch(() => {});
    // A little later: the server clock offset is known by then, and the other pages have had time to beat.
    if (!swept) { swept = true; setTimeout(sweep, PRESENCE_BEAT_MS); }
  });
  const beat = setInterval(write, PRESENCE_BEAT_MS);
  /** @type {ReturnType<typeof setTimeout> | null} */
  let napping = null;
  const onVisibility = () => {
    if (document.hidden) {
      napping ??= setTimeout(() => { asleep = true; }, PRESENCE_HIDDEN_MS);
      return;
    }
    if (napping) clearTimeout(napping);
    napping = null;
    if (asleep) { asleep = false; write(); }
  };
  const hasDocument = typeof document !== 'undefined';
  if (hasDocument) { document.addEventListener('visibilitychange', onVisibility); onVisibility(); }
  writePresence = write;
  return () => {
    off();
    clearInterval(beat);
    if (napping) clearTimeout(napping);
    if (hasDocument) document.removeEventListener('visibilitychange', onVisibility);
    if (writePresence === write) writePresence = null;
    if (presenceRef === ref) presenceRef = null;
  };
}

/** What the player does now, for the friends: 'online' (menus), 'lobby' or 'game'. @param {Presence} p */
export function setPresence(p) {
  if (presence === p) return;
  presence = p;
  writePresence?.();
}
