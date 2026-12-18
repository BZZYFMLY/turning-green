// @ts-check
// The Cloudflare build's sign-in (plans/dual-deploy-plan.md, 3.): the part of the firebase/auth API connection.js
// uses, without Firebase. Who the player is (server/auth.js checks it):
//   - on CrazyGames, signed in there: the CrazyGames account (its user token, docs/crazy-games/sdk/05-user.md);
//   - otherwise a guest: an identity the server signs, kept in this browser's localStorage.
// "Signing in" on CrazyGames opens its own sign-in prompt; elsewhere it makes (or brings back) the guest identity.
// The player chooses a name#tag in the profile screen, as on Firebase; with a CrazyGames account the name is the
// CrazyGames username (crazyGamesUsername, net/connection.js; 2026-12-17).
import { getDatabase } from './database.js';
import { loadCrazyGames, crazyGamesBuild } from '../../platform/crazyGames.js';

/** The page's database connection signs in with the player's token. @param {string | null} t */
const setToken = (t) => getDatabase().setToken(t);

const GUEST_KEY = 'tg-guest-token';
const SIGNED_OUT_KEY = 'tg-signed-out';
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
let listening = false;

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** @param {string} code */
function authError(code) {
  const e = /** @type {Error & { code: string }} */ (new Error(code));
  e.code = code;
  return e;
}

/**
 * @param {string} uid @param {'guest' | 'crazygames'} provider
 * @param {string} [picture] the CrazyGames avatar as the server read it from the token (the `picture` claim the rules see)
 * @returns {User}
 */
const userOf = (uid, provider, picture) => ({
  uid,
  provider,
  isAnonymous: provider === 'guest',
  providerData: provider === 'guest' ? [] : [{ providerId: 'crazygames' }],
  getIdToken: async () => '',
  getIdTokenResult: async () => ({ claims: picture ? { picture } : {} }),
});

/** @param {User | null} user @param {string | null} token */
function become(user, token) {
  auth.currentUser = user;
  setToken(token);
  for (const fn of watchers) fn(user);
}

// ---------- CrazyGames ----------

/** The CrazyGames SDK when the game runs on CrazyGames (the CrazyGames package, environment 'crazygames'), else null. */
async function crazyGames() {
  const sdk = await loadCrazyGames();
  return sdk?.environment === 'crazygames' ? sdk : null;
}

let gameIdLogged = false;
/**
 * Writes the token's gameId to the console once: the number the server checks (CG_GAME_ID, server/auth.js). It is
 * not secret (the token is in this browser anyway); the Developer Portal shows it only later. @param {string} token
 */
function logGameId(token) {
  if (gameIdLogged) return;
  gameIdLogged = true;
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    console.info('[crazygames] gameId (CG_GAME_ID):', JSON.parse(atob(b64)).gameId);
  } catch { /* not a JWT: the server will say no */ }
}

/** The CrazyGames account's token and uid, or null if the player is not signed in there. @param {any} sdk */
async function crazyGamesToken(sdk) {
  if (!sdk?.user?.isUserAccountAvailable) return null;
  const token = await sdk.user.getUserToken().catch(() => null);
  if (!token) return null;
  logGameId(token);
  const who = await postToken('whoami', token).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return who?.uid ? { token, uid: who.uid, picture: typeof who.picture === 'string' ? who.picture : undefined } : null;
}

/** Keeps the CrazyGames token fresh (a reconnect needs a valid one). @param {any} sdk @param {string} uid */
function refreshCrazyGames(sdk, uid) {
  if (refresher) clearInterval(refresher);
  refresher = setInterval(async () => {
    const t = await crazyGamesToken(sdk);
    if (t && t.uid === uid && auth.currentUser?.uid === uid) setToken(t.token);
  }, CG_REFRESH_MS);
}

/**
 * The CrazyGames username of the signed-in CrazyGames account (asked every start, as CrazyGames requires: it can
 * change), or null (a guest, not on CrazyGames). @returns {Promise<string | null>}
 */
export async function crazyGamesUsername() {
  if (auth.currentUser?.provider !== 'crazygames') return null;
  const sdk = await crazyGames();
  const user = await sdk?.user?.getUser?.().catch(() => null);
  return typeof user?.username === 'string' ? user.username : null;
}

// ---------- guests ----------

/** A token to the server in the body, not the address (addresses end up in logs). @param {string} api @param {string} token */
const postToken = (api, token) => fetch(`${server()}/api/${api}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });

/** The stored guest identity, or a new one from the server. @returns {Promise<{ token: string, uid: string }>} */
async function guest() {
  const kept = storage()?.getItem(GUEST_KEY);
  if (kept) {
    // the same identity with a fresh token (a guest token lasts 90 days from its last renewal)
    const res = await postToken('guest/renew', kept).catch(() => undefined);
    if (res === undefined || res.status >= 500) throw authError('auth/network-request-failed');
    const g = res.ok ? await res.json().catch(() => null) : null;
    if (g?.uid && typeof g.token === 'string') {
      storage()?.setItem(GUEST_KEY, g.token);
      return g;
    }
  }
  const res = await fetch(`${server()}/api/guest`, { method: 'POST' }).catch(() => null);
  if (!res?.ok) throw authError('auth/network-request-failed');
  const g = await res.json();
  storage()?.setItem(GUEST_KEY, g.token);
  return g;
}

/**
 * Follows the player signing in on CrazyGames while playing (the auth listener,
 * docs/crazy-games/requirements/05-account-integration.md#players-changing-crazygames-accounts-while-playing): a guest
 * becomes the CrazyGames account at once. Signing out there reloads the page, so nothing is done then. @param {any} sdk
 */
function followCrazyGamesAccount(sdk) {
  if (listening || !sdk?.user?.addAuthListener) return;
  listening = true;
  sdk.user.addAuthListener((/** @type {any} */ user) => {
    if (!user || auth.currentUser?.provider === 'crazygames') return;
    storage()?.removeItem(SIGNED_OUT_KEY);
    signInNow().catch((e) => console.warn('[auth] CrazyGames sign-in failed:', e?.code || e));
  });
}

/** Signs in the best way available: the CrazyGames account, else the guest identity. @param {boolean} [guestOnly] */
async function signInNow(guestOnly = false) {
  const onCrazyGames = await crazyGames();
  followCrazyGamesAccount(onCrazyGames);
  const sdk = guestOnly ? null : onCrazyGames;
  const cg = await crazyGamesToken(sdk);
  if (cg) {
    become(userOf(cg.uid, 'crazygames', cg.picture), cg.token);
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
    // On CrazyGames nobody signs out in the game (accountCorner.js), so the player is always signed in there.
    const start = storage()?.getItem(SIGNED_OUT_KEY) && !crazyGamesBuild ? Promise.resolve() : signInNow();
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

/**
 * Forgets the identity: the guest token is deleted; a CrazyGames account stays CrazyGames'. In the CrazyGames package
 * the player is signed in again at once (no signing out there): a CrazyGames account with fresh data, or a new guest.
 */
export async function deleteUser() {
  storage()?.removeItem(GUEST_KEY);
  if (!crazyGamesBuild) { await signOut(); return; }
  // The CrazyGames package: no signed-out state at all (no SIGNED_OUT_KEY); the identity is dropped for a moment so
  // every listener starts over, then the CrazyGames account (or a new guest) signs in at once. A first attempt that
  // ends as a guest although CrazyGames has an account (its token not ready yet) is tried once more.
  const wasCrazy = auth.currentUser?.provider === 'crazygames';
  if (refresher) clearInterval(refresher);
  refresher = null;
  storage()?.removeItem(SIGNED_OUT_KEY);
  become(null, null);
  await signInNow().catch((e) => console.warn('[auth] sign-in failed:', e?.code || e));
  if (wasCrazy && auth.currentUser?.provider !== 'crazygames') {
    await new Promise((r) => setTimeout(r, 1500));
    await signInNow().catch((e) => console.warn('[auth] sign-in failed:', e?.code || e));
  }
}
