// @ts-check
// Room invites between friends (spec/new-game.md#lobby): a player of a room in the lobby invites a friend.
//   invites/{to}/{from} = { code, at }   one invite per friend; the sender writes it, the receiver removes it
// The rules accept it only from a friend who is a player of that room while it is in the lobby. An invite older
// than INVITE_TTL_MS is not shown any more (the receiver removes it).

export const INVITE_TTL_MS = 10 * 60 * 1000;

/** @typedef {import('./connection.js').Connection} Connection */
/** @typedef {{ from: string, code: string, at: number }} Invite */

/** @param {Connection} net @param {string} to the friend's uid @param {string} code the room */
export async function sendInvite(net, to, code) {
  const { D, db, uid } = net;
  await D.set(D.ref(db, `invites/${to}/${uid}`), { code, at: D.serverTimestamp() });
}

/** Removes a received invite (accepted, declined or too old). @param {Connection} net @param {string} from */
export async function removeInvite(net, from) {
  const { D, db, uid } = net;
  await D.set(D.ref(db, `invites/${uid}/${from}`), null);
}

/**
 * Follows the invites received, newest first; old ones are removed and left out.
 * @param {Connection} net @param {(invites: Invite[]) => void} fn @returns {() => void} stop
 */
export function watchInvites(net, fn) {
  const { D, db, uid } = net;
  return D.onValue(D.ref(db, `invites/${uid}`), (snap) => {
    const now = net.serverNow();
    /** @type {Invite[]} */
    const list = [];
    for (const [from, v] of Object.entries(snap.val() ?? {})) {
      const at = Number(v?.at) || 0;
      if (typeof v?.code !== 'string' || now - at > INVITE_TTL_MS) { removeInvite(net, from).catch(() => {}); continue; }
      list.push({ from, code: v.code, at });
    }
    list.sort((a, b) => b.at - a.at);
    fn(list);
  }, () => fn([]));
}
