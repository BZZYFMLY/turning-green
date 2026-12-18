// @ts-check
// Uses the CrazyGames friends list as the game's friend list (no in-game friend requests in the CrazyGames build).
// At every start the signed-in player's CrazyGames friends are written under the player's own record, replacing the
// old list: cgFriends/<me> = { <friendUid>: username }. `store.set(path, value)` is your backend adapter.
//
// The server (or the database's access rules) must enforce:
//   - only the player writes cgFriends/<me>, only from a CrazyGames session (a guest has no CrazyGames friends);
//   - keys are account ids of the form cg-<CrazyGames userId>, never the player's own id; names ≤ 40 characters;
//   - a player listed in my cgFriends may read my online state and send me lobby invites, like an accepted in-game
//     friend ("they listed me" is the check on my side: cgFriends/<them>/<me> exists, or either direction, by design);
//   - a block (blocks/<me>/<them>) cancels both;
//   - cgFriends/<me> is deleted with the account.
// The list is client-reported: it only widens who may see presence and invite, it never grants data access.

import { crazyFriends } from '../../cg-sdk-init/references/crazygames-platform.js';

/**
 * @param {{ set: (path: string, value: any) => Promise<void> }} store
 * @param {string} uid the player's account id ("cg-" + CrazyGames userId)
 */
export async function syncCrazyFriends(store, uid) {
  if (!uid.startsWith('cg-')) return;           // guests have no CrazyGames friends
  const list = await crazyFriends();             // all pages, rate limited; null on error
  if (!list) return;
  await store.set(`cgFriends/${uid}`, friendMap(uid, list));
}

/**
 * The record to store: account id → username. Exported for tests.
 * @param {string} uid @param {{ id: string, username: string }[]} list @returns {Record<string, string> | null}
 */
export function friendMap(uid, list) {
  /** @type {Record<string, string>} */
  const map = {};
  for (const f of list) {
    const id = `cg-${f.id}`;                     // the same id scheme the server gives CrazyGames accounts
    if (id !== uid && /^cg-[A-Za-z0-9_-]{4,64}$/.test(id)) map[id] = String(f.username).slice(0, 40);
  }
  return Object.keys(map).length ? map : null;   // null = delete the old list
}

// A friend who never played the game has no profile: show the CrazyGames username from the list (and the picture
// from crazyFriends(), through cg-avatar/references/avatar.js safePhoto).
