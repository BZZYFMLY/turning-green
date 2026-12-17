// Deleting the account and all of its data (spec/multiplayer.md#adatvédelem-fiók-törlése). Without a server the
// browser does it: one multi-path write removes everything the player owns or that names them where the rules let
// the player remove it, then the Firebase Auth account goes.
import { withTimeout } from './connection.js';
import { handleKey } from './profile.js';
import { leaveGame } from './rooms.js';

/** The cloud save places (saves/{uid}/s0..s9). */
const SAVE_IDS = Array.from({ length: 10 }, (_, k) => `s${k}`);

/**
 * The paths to remove: the profile and the name#tag, the cloud saves, the status, the remembered game, the friendships on both sides,
 * the friend requests in both directions (with their sent copies), the blocks, the invites received and the ones
 * sent to friends. What others own stays (their block of this player, the chat and the log of a room, which go with
 * the room). Pure: takes what the player can read. @returns {Record<string, null>}
 * @param {string} uid
 * @param {{ profile?: any, friends?: any, requests?: any, sent?: any, blocks?: any, invites?: any }} data
 */
export function accountDataPaths(uid, { profile, friends, requests, sent, blocks, invites }) {
  /** @type {Record<string, null>} */
  const paths = {};
  const drop = (p) => { paths[p] = null; };
  drop(`profiles/${uid}`);
  if (typeof profile?.name === 'string' && typeof profile?.tag === 'string') drop(`handles/${handleKey(profile.name, profile.tag)}`);
  for (const id of SAVE_IDS) { drop(`saves/${uid}/${id}`); drop(`saveStates/${uid}/${id}`); }
  drop(`status/${uid}`);
  drop(`private/${uid}`);
  drop(`requestAt/${uid}`);
  drop(`cgFriends/${uid}`);
  for (const b of Object.keys(friends ?? {})) { drop(`friends/${uid}/${b}`); drop(`friends/${b}/${uid}`); drop(`invites/${b}/${uid}`); }
  for (const from of Object.keys(requests ?? {})) { drop(`friendRequests/${uid}/${from}`); drop(`sentRequests/${from}/${uid}`); }
  for (const to of Object.keys(sent ?? {})) { drop(`sentRequests/${uid}/${to}`); drop(`friendRequests/${to}/${uid}`); }
  for (const b of Object.keys(blocks ?? {})) drop(`blocks/${uid}/${b}`);
  for (const from of Object.keys(invites ?? {})) drop(`invites/${uid}/${from}`);
  return paths;
}

/**
 * Removes all data of the signed-in player (not the Auth account): leaves the running game it remembers, then
 * removes accountDataPaths in one write. @param {import('./connection.js').Connection} net
 */
export async function eraseAccountData(net) {
  const { D, db, uid } = net;
  const read = (p) => withTimeout(D.get(D.ref(db, p))).then((s) => s.val());
  // A guest has no friends, invites or cloud saves, and may not read or write them (the rules).
  const guest = net.guest;
  const none = () => Promise.resolve(null);
  const [profile, game, friends, requests, sent, blocks, invites] = await Promise.all([
    read(`profiles/${uid}`), read(`private/${uid}/game`), guest ? none() : read(`friends/${uid}`), guest ? none() : read(`friendRequests/${uid}`),
    guest ? none() : read(`sentRequests/${uid}`), read(`blocks/${uid}`), guest ? none() : read(`invites/${uid}`),
  ]);
  // The running game it remembers (an older version kept it in the profile).
  const room = typeof game === 'string' ? game : profile?.game;
  if (typeof room === 'string') await leaveGame(net, room).catch(() => {});
  const paths = accountDataPaths(uid, { profile, friends, requests, sent, blocks, invites });
  if (guest) for (const p of Object.keys(paths)) if (/^(saves|saveStates|requestAt)\//.test(p)) delete paths[p];
  await withTimeout(D.update(D.ref(db), paths));
}
