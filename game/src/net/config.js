// @ts-check
// Firebase settings of the multiplayer (plan C, plans/multiplayer-plan-firebase-only.md) from the Vite environment:
// game/.env.local in development (see game/.env.example), the repository's secrets in the Pages build.
// Without them the game is single player only: no MULTIPLAYER tab, and the Firebase SDK is never loaded.
import { offlineMode } from '../platform/crazyGames.js';

const env = /** @type {Record<string, string | undefined>} */ (import.meta.env ?? {});   // {} outside Vite (Node test scripts)

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

/**
 * The Cloudflare build (vite --mode cloudflare, plans/dual-deploy-plan.md): no Firebase, the game's own server
 * (server/worker.js) keeps the data. vite.config.js sets VITE_NET_BACKEND.
 */
export const cloudflareBackend = env.VITE_NET_BACKEND === 'cloudflare';

/**
 * The multiplayer can be offered: the Firebase project is set, or this is the Cloudflare build; not in an offline
 * copy in the CrazyGames app (platform/crazyGames.js offlineMode).
 */
export const firebaseConfigured = () => !offlineMode() && (cloudflareBackend || !!(firebaseConfig.apiKey && firebaseConfig.databaseURL && firebaseConfig.projectId));

/**
 * App Check (reCAPTCHA v3 site key, registered for the Pages domain; free, no billing needed): with it the browser proves to Firebase that it runs this game, so a script
 * with the public web config cannot use the database. Off when empty and on the emulators. Enforcement is switched on
 * in the Firebase console (App Check → Realtime Database → Enforce), after the key is set and the game deployed.
 */
export const appCheckSiteKey = env.VITE_FIREBASE_APPCHECK_KEY ?? '';

/**
 * Local testing against the Firebase emulators (`npm run emulators`): anonymous sign-in, one player per tab. Never in
 * the Cloudflare and CrazyGames builds: a .env.local with VITE_FIREBASE_EMULATOR=1 is read in every mode, and a package
 * built locally would show the emulator hints to the players.
 */
export const useEmulator = env.VITE_FIREBASE_EMULATOR === '1' && !cloudflareBackend;
