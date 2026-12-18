// @ts-check
// Client side: sign in with the CrazyGames account, else as a guest. No other login exists in the CrazyGames build.
// Assumes a backend with:
//   POST /api/whoami  { token }  → { uid, picture? }  (verifies the CrazyGames token: verify-crazygames-token.js)
//   POST /api/guest              → { uid, token }     (a temporary guest identity, signed by the server)
// `session` is your own session holder (who is signed in, which token the network layer sends).
// Tokens go in the request body, not the URL (URLs end up in logs).

import { loadCrazyGames, storage } from '../../cg-sdk-init/references/crazygames-platform.js';

const SERVER = (() => { try { return import.meta.env.VITE_SERVER_URL ?? ''; } catch { return ''; } })();
const GUEST_KEY = 'guestToken';
const REFRESH_MS = 30 * 60_000;   // the CrazyGames token lives 1 hour; a reconnect needs a valid one

/** @type {{ uid: string | null, provider: 'crazygames' | 'guest' | null, token: string | null, picture?: string }} */
export const session = { uid: null, provider: null, token: null };

const postToken = (/** @type {string} */ api, /** @type {string} */ token) =>
  fetch(`${SERVER}/api/${api}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });

/** The SDK only on CrazyGames itself ('crazygames'); the local SDK's fake tokens would be refused by the server. */
async function crazyGamesSdk() {
  const sdk = await loadCrazyGames();
  return sdk?.environment === 'crazygames' ? sdk : null;
}

/** The CrazyGames account's token and uid, or null (a guest). Ask again at every start: names and pictures change. @param {any} sdk */
async function crazyGamesAccount(sdk) {
  if (!sdk?.user?.isUserAccountAvailable) return null;
  const token = await sdk.user.getUserToken({ signingKeyType: 'IN_GAME_AUTH' }).catch(() => null);   // userNotAuthenticated → null
  if (!token) return null;
  const who = await postToken('whoami', token).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return who?.uid ? { token, uid: who.uid, picture: who.picture } : null;
}

/** A guest identity from the server (kept locally so a returning guest keeps it). */
async function guest() {
  const res = await fetch(`${SERVER}/api/guest`, { method: 'POST' });
  if (!res.ok) throw new Error('network');
  const g = await res.json();
  storage()?.setItem(GUEST_KEY, g.token);
  return g;
}

let refresher = 0;
let listening = false;

/** Signs in the best available way. Call at start (after the SDK loaded). */
export async function signIn() {
  const sdk = await crazyGamesSdk();
  // A guest who signs in on CrazyGames while playing becomes the account at once. Signing out reloads the page.
  if (sdk?.user?.addAuthListener && !listening) {
    listening = true;
    sdk.user.addAuthListener((/** @type {any} */ user) => { if (user && session.provider !== 'crazygames') signIn(); });
  }
  const cg = await crazyGamesAccount(sdk);
  if (cg) {
    Object.assign(session, { uid: cg.uid, provider: 'crazygames', token: cg.token, picture: cg.picture });
    clearInterval(refresher);
    refresher = setInterval(async () => {
      const t = await crazyGamesAccount(sdk);
      if (t && t.uid === session.uid) session.token = t.token;
    }, REFRESH_MS);
    return;
  }
  const g = await guest();
  Object.assign(session, { uid: g.uid, provider: 'guest', token: g.token, picture: undefined });
}

/** The CrazyGames username to show (the game has no name picking in this build), or null for a guest. */
export async function crazyGamesUsername() {
  if (session.provider !== 'crazygames') return null;
  const user = await (await crazyGamesSdk())?.user?.getUser?.().catch(() => null);
  return typeof user?.username === 'string' ? user.username : null;
}

/** The guest's "Log in" button (not the main call to action; e.g. top right). Never open the prompt automatically. */
export async function loginButtonPressed() {
  const sdk = await crazyGamesSdk();
  try { await sdk?.user?.showAuthPrompt(); } catch { /* userCancelled, userAlreadySignedIn, showAuthPromptInProgress */ }
  // the auth listener above switches to the account
}
