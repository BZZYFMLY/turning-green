// @ts-check
// Uses the CrazyGames friends list as the game's friend list (no in-game friend requests in the CrazyGames build).
// At every start the signed-in player's CrazyGames friends are written under the player's own node, replacing the
// old list: cgFriends/<me>/<friendUid> = username. The backend then lets a listed friend see the player's online state
// and send lobby invites, exactly like an accepted in-game friend; a block cancels both.
//
// Rules (Firebase RTDB):
//   "cgFriends": { "$me": {
//     ".read":  "auth != null && auth.uid === $me",
//     ".write": "auth != null && auth.uid === $me && (!newData.exists() || auth.token.provider === 'crazygames')",
//     "$friend": { ".validate": "$friend !== $me && $friend.matches(/^cg-[A-Za-z0-9_-]{4,64}$/)
//                                && newData.isString() && newData.val().length <= 40" } } }
//   presence/$uid ".read" adds:  || root.child('cgFriends/' + $uid + '/' + auth.uid).exists()   (they listed me)
//   invites/$to/$from ".write" adds the same check, and every rule keeps "&& !root.child('blocks/' + $to + '/' + auth.uid).exists()".
// Delete cgFriends/<me> together with the account.

import { ref, set } from 'firebase/database';
import { crazyFriends } from './crazygames-platform.js';

/** @param {import('firebase/database').Database} db @param {string} uid the player's account id ("cg-" + CrazyGames userId) */
export async function syncCrazyFriends(db, uid) {
  if (!uid.startsWith('cg-')) return;           // guests have no CrazyGames friends
  const list = await crazyFriends();             // all pages, rate limited; null on error
  if (!list) return;
  /** @type {Record<string, string>} */
  const map = {};
  for (const f of list) {
    const id = `cg-${f.id}`;                     // the same id scheme the server gives CrazyGames accounts
    if (id !== uid && /^cg-[A-Za-z0-9_-]{4,64}$/.test(id)) map[id] = f.username.slice(0, 40);
  }
  await set(ref(db, `cgFriends/${uid}`), Object.keys(map).length ? map : null);
}

// A friend who never played the game has no profile: show the CrazyGames username from the list (and the picture
// from crazyFriends(), through avatar.js safePhoto).
