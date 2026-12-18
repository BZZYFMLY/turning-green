// @ts-check
// "Play again together" after a round, with a Firebase Realtime Database style backend (any key-value store with
// conditional writes works the same way). The finished room gets a `next` field once: the code of the new lobby.
//
// Rules (Firebase RTDB) for rooms/$room/next:
//   ".write":    "auth != null && !data.exists()
//                 && root.child('rooms/' + $room + '/meta/state').val() === 'running'      // or 'ended'
//                 && root.child('rooms/' + $room + '/players/' + auth.uid).exists()"
//   ".validate": "newData.isString()
//                 && root.child('rooms/' + newData.val() + '/meta/creator').val() === auth.uid
//                 && root.child('rooms/' + newData.val() + '/meta/state').val() === 'lobby'"
// So `next` is written once, by a player of the room, pointing to a lobby that player has just created.
//
// createRoom / joinRoom / leaveRoom are your own room functions.

import { ref, get, set, onValue } from 'firebase/database';

/**
 * The first player to press PLAY AGAIN TOGETHER creates the new lobby (same size and visibility, a new seed) and
 * writes it into `next`; everyone else joins it. Returns the new lobby's code.
 * @param {import('firebase/database').Database} db @param {string} code the finished room
 * @param {{ createRoom: Function, joinRoom: Function, leaveRoom: Function }} rooms
 */
export async function playAgain(db, code, { createRoom, joinRoom, leaveRoom }) {
  const nextRef = ref(db, `rooms/${code}/next`);
  const existing = (await get(nextRef)).val();
  if (typeof existing === 'string') { await joinRoom(existing); return existing; }
  const meta = (await get(ref(db, `rooms/${code}/meta`))).val();
  const fresh = await createRoom({ visibility: meta.visibility, maxPlayers: meta.maxPlayers, seed: Math.random() * 2 ** 31 | 0 });
  try {
    await set(nextRef, fresh);   // refused if another player was first
    return fresh;
  } catch {
    await leaveRoom(fresh);      // drop our lobby, meet in theirs
    const winner = (await get(nextRef)).val();
    await joinRoom(winner);
    return winner;
  }
}

/**
 * On the scoreboard: everyone still there follows `next` and moves to the new lobby automatically.
 * @param {import('firebase/database').Database} db @param {string} code @param {(next: string) => void} go
 */
export function followNext(db, code, go) {
  return onValue(ref(db, `rooms/${code}/next`), (s) => { const v = s.val(); if (typeof v === 'string') go(v); });
}
