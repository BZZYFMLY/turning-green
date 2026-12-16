// @ts-check
// The Cloudflare build's sign-in (plans/dual-deploy-plan.md, 3.): the part of the firebase/auth API connection.js
// uses, without Firebase. Who the player is (server/auth.js checks it):
//   - on CrazyGames, signed in there: the CrazyGames account (its user token, docs/crazy-games/sdk/05-user.md);
//   - otherwise a guest: an identity the server signs, kept in this browser's localStorage.
// "Signing in" on CrazyGames opens its own sign-in prompt; elsewhere it makes (or brings back) the guest identity.
// The player chooses a name#tag in the profile screen in both cases, as on Firebase.
import { getDatabase } from './database.js';

/** The page's database connection signs in with the player's token. @param {string | null} t */
const setToken = (t) => getDatabase().setToken(t);

const GUEST_KEY = 'tg-guest-token';
const SIGNED_OUT_KEY = 'tg-signed-out';
const CG_SDK = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
const CG_REFRESH_MS = 30 * 60_000; // the CrazyGames token lives about an hour

/** @typedef {{ uid: string, isAnonymous: boolean, providerData: { providerId: string }[], provider: 'guest' | 'crazygames', getIdToken: () => Promise<string>, getIdTokenResult: () => Promise<{ claims: Record<string, any> }> }} User */

const env = /** @type {Record<string, string | undefined>} */ (import.meta.env ?? {});
const server = () => (env.VITE_CF_SERVER ?? '').replace(/\/$/, '');

/** @type {{ currentUser: User | null }} */
const auth = { currentUser: null };
/** @type {Set<(u: User | null) => void>} */
const watchers = new Set();
let started = false;
/** @type {Promise<void>} */
let ready;
/** @type {(() => void) | null} */
let markReady = null;
/** @type {ReturnType<typeof setInterval> | null} */
let refresher = null;

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** @param {string} code */
function authError(code) {
  const e = /** @type {Error & { code: string }} */ (new Error(code));
  e.code = code;
  return e;
}

/** @param {string} uid @param {'guest' | 'crazygames'} provider @returns {User} */
const userOf = (uid, provider) => ({
  uid,
  provider,
  isAnonymous: provider === 'guest',
  providerData: provider === 'guest' ? [] : [{ providerId: 'crazygames' }],
  getIdToken: async () => '',
  getIdTokenResult: async () => ({ claims: {} }),
});

/** @param {User | null} user @param {string | null} token */
function become(user, token) {
  auth.currentUser = user;
  setToken(token);
  for (const fn of watchers) fn(user);
}

// ---------- CrazyGames ----------

/** @type {Promise<any> | null} */
let cgLoading = null;

/** The CrazyGames SDK when the game runs on CrazyGames (its environment 'crazygames'), else null. */
function crazyGames() {
  if (typeof window === 'undefined' || window.self === window.top) return Promise.resolve(null);
  cgLoading ??= new Promise((resolve) => {
    const done = async () => {
      const sdk = /** @type {any} */ (window).CrazyGames?.SDK;
      if (!sdk) return resolve(null);
      try {
        await sdk.init();
        resolve(sdk.environment === 'crazygames' ? sdk : null);
      } catch { resolve(null); }
    };
    if (/** @type {any} */ (window).CrazyGames?.SDK) { done(); return; }
    const s = document.createElement('script');
    s.src = CG_SDK;
    s.onload = done;
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
  return cgLoading;
}

/** The CrazyGames account's token and uid, or null if the player is not signed in there. @param {any} sdk */
async function crazyGamesToken(sdk) {
  if (!sdk?.user?.isUserAccountAvailable) return null;
  const token = await sdk.user.getUserToken().catch(() => null);
  if (!token) return null;
  const who = await fetch(`${server()}/api/whoami?token=${encodeURIComponent(token)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return who?.uid ? { token, uid: who.uid } : null;
}

/** Keeps the CrazyGames token fresh (a reconnect needs a valid one). @param {any} sdk @param {string} uid */
function refreshCrazyGames(sdk, uid) {
  if (refresher) clearInterval(refresher);
  refresher = setInterval(async () => {
    const t = await crazyGamesToken(sdk);
    if (t && t.uid === uid && auth.currentUser?.uid === uid) setToken(t.token);
  }, CG_REFRESH_MS);
}

// ---------- guests ----------

/** The stored guest identity, or a new one from the server. @returns {Promise<{ token: string, uid: string }>} */
async function guest() {
  const kept = storage()?.getItem(GUEST_KEY);
  if (kept) {
    const who = await fetch(`${server()}/api/whoami?token=${encodeURIComponent(kept)}`).then((r) => (r.ok ? r.json() : null)).catch(() => undefined);
    if (who?.uid) return { token: kept, uid: who.uid };
    if (who === undefined) throw authError('auth/network-request-failed');
  }
  const res = await fetch(`${server()}/api/guest`, { method: 'POST' }).catch(() => null);
  if (!res?.ok) throw authError('auth/network-request-failed');
  const g = await res.json();
  storage()?.setItem(GUEST_KEY, g.token);
  return g;
}

/** Signs in the best way available: the CrazyGames account, else the guest identity. @param {boolean} [guestOnly] */
async function signInNow(guestOnly = false) {
  const sdk = guestOnly ? null : await crazyGames();
  const cg = await crazyGamesToken(sdk);
  if (cg) {
    become(userOf(cg.uid, 'crazygames'), cg.token);
    refreshCrazyGames(sdk, cg.uid);
    return;
  }
  const g = await guest();
  become(userOf(g.uid, 'guest'), g.token);
}

// ---------- the firebase/auth API used by connection.js ----------

export const browserLocalPersistence = 'local';
export const browserSessionPersistence = 'session';
export const browserPopupRedirectResolver = null;
export class GoogleAuthProvider {}
export const connectAuthEmulator = () => {};

/** Starts: signs in at once unless the player signed out in this browser. */
export function initializeAuth() {
  if (!started) {
    started = true;
    ready = new Promise((resolve) => { markReady = resolve; });
    const start = storage()?.getItem(SIGNED_OUT_KEY) ? Promise.resolve() : signInNow();
    start.catch((e) => console.warn('[auth] sign-in failed:', e?.code || e)).finally(() => {
      markReady?.();
      if (!auth.currentUser) for (const fn of watchers) fn(null);
    });
  }
  return /** @type {any} */ (Object.assign(auth, { authStateReady: () => ready }));
}

/** @param {any} _auth @param {(u: User | null) => void} fn */
export function onAuthStateChanged(_auth, fn) {
  watchers.add(fn);
  ready?.then(() => fn(auth.currentUser));
  return () => { watchers.delete(fn); };
}

/** The sign-in button: CrazyGames' prompt on CrazyGames, the guest identity elsewhere. */
export async function signInWithPopup() {
  storage()?.removeItem(SIGNED_OUT_KEY);
  const sdk = await crazyGames();
  if (sdk?.user?.isUserAccountAvailable && !(await sdk.user.getUser().catch(() => null))) {
    try {
      await sdk.user.showAuthPrompt();
    } catch (e) {
      // The player closed the prompt: as a closed Google popup.
      throw authError(`auth/popup-closed-by-user ${e?.code ?? ''}`);
    }
  }
  await signInNow();
}

/** PLAY AS GUEST: the guest identity of this browser, even on CrazyGames with an account. */
export async function signInAnonymously() {
  storage()?.removeItem(SIGNED_OUT_KEY);
  await signInNow(true);
}

/** Not used in this build (no Google accounts to link): connection.js signs in with CrazyGames instead. */
export const linkWithPopup = async () => { throw authError('auth/operation-not-allowed'); };
export const signInWithCredential = linkWithPopup;

export async function signOut() {
  storage()?.setItem(SIGNED_OUT_KEY, '1');
  if (refresher) clearInterval(refresher);
  refresher = null;
  become(null, null);
}

/** Deleting the account asks no second confirmation here (no Google popup). */
export const reauthenticateWithPopup = async () => {};

/** Forgets the identity: the guest token is deleted; a CrazyGames account stays CrazyGames'. */
export async function deleteUser() {
  storage()?.removeItem(GUEST_KEY);
  await signOut();
}
