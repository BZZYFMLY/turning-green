// @ts-check
// The Firebase connection, loaded lazily: the SDK is a separate chunk that only the MULTIPLAYER tab downloads, so a
// single player game never loads it (plans/multiplayer-plan-firebase-only.md, 3.).
// Sign-in: anonymous on the emulator, kept per browser tab (sessionStorage), so two tabs are two players.
// The Google sign-in of the real project comes with phase 5.
import { firebaseConfig, useEmulator } from './config.js';

/**
 * @typedef {{
 *   D: typeof import('firebase/database'),
 *   db: import('firebase/database').Database,
 *   uid: string,
 *   serverNow: () => number,
 * }} Connection
 *   D: the Realtime Database functions (ref, set, onValue, …); serverNow: the server's clock in ms
 */

/** @type {Promise<Connection> | null} */
let opening = null;

/** The connection, opened on the first call. A failed attempt is forgotten, so the next call tries again. */
export function connect() {
  opening ??= open().catch((e) => { opening = null; throw e; });
  return opening;
}

/** Rejects after ms milliseconds: an unreachable server (emulator not running) must not hang the screen. */
export function withTimeout(promise, ms = 6000) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

/** The emulators' host: the page's host (an IPv6 address in brackets), 127.0.0.1 for localhost or outside a page. */
function emulatorHost() {
  const h = globalThis.location?.hostname;
  if (!h || h === 'localhost') return '127.0.0.1';
  return h.includes(':') && !h.startsWith('[') ? `[${h}]` : h;
}

async function open() {
  const [{ initializeApp }, A, D] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/database')]);
  const app = initializeApp(firebaseConfig);
  const auth = A.initializeAuth(app, { persistence: A.browserSessionPersistence });
  const db = D.getDatabase(app);
  if (useEmulator) {
    // The emulators run on the machine that serves the page (npm run dev --host): from another computer of the
    // network that is the page's own host, not 127.0.0.1.
    const host = emulatorHost();
    A.connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    D.connectDatabaseEmulator(db, host, 9000);
  }
  await auth.authStateReady();
  if (!auth.currentUser) await withTimeout(A.signInAnonymously(auth));
  const user = auth.currentUser;
  if (!user) throw new Error('not signed in');
  // The server's clock: the game time of a room runs from its start time on the server, the same for everyone.
  let offset = 0;
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { offset = Number(s.val()) || 0; });
  return { D, db, uid: user.uid, serverNow: () => Date.now() + offset };
}
