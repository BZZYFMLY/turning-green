// @ts-check
// Room chat of a running game (spec/multiplayer.md#közösség): one shared chat per room, no private messages.
//   rooms/{code}/chat/{pushId} = { uid, body, at }
//   rooms/{code}/chatAt/{uid}  = the server time of the player's last message (the rules allow 1 message a second)
// Only the players of the room can read and write it; a message is plain text, at most CHAT_MAX characters. Vulgar
// words are starred when shown (net/profanity.js), not when stored.
import { starProfanity } from './profanity.js';

export const CHAT_MAX = 200;
/** The last this many messages are loaded. */
export const CHAT_KEEP = 50;
/** Between two messages of a player. */
export const CHAT_GAP_MS = 1000;

/** @typedef {{ key: string, uid: string, body: string, at: number }} ChatMessage */

/** The text as it is sent: one line, trimmed, at most CHAT_MAX characters. @param {string} text */
export const cleanChat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);

/**
 * Sends a message. @param {import('./connection.js').Connection} net @param {string} code @param {string} text
 * @returns {Promise<void>}
 */
export function sendChat(net, code, text) {
  const body = cleanChat(text);
  if (!body) return Promise.resolve();
  const { D, db, uid } = net;
  const key = D.push(D.ref(db, `rooms/${code}/chat`)).key;
  const at = D.serverTimestamp();
  return D.update(D.ref(db, `rooms/${code}`), {
    [`chat/${key}`]: { uid, body, at },
    [`chatAt/${uid}`]: at,
  });
}

/**
 * Follows the room's last CHAT_KEEP messages, oldest first, with vulgar words starred. Returns the unsubscribe.
 * @param {import('./connection.js').Connection} net @param {string} code @param {(list: ChatMessage[]) => void} fn
 */
export function watchChat(net, code, fn) {
  const { D, db } = net;
  const q = D.query(D.ref(db, `rooms/${code}/chat`), D.orderByChild('at'), D.limitToLast(CHAT_KEEP));
  return D.onValue(q, (snap) => {
    /** @type {ChatMessage[]} */
    const list = [];
    snap.forEach((c) => {
      const v = c.val();
      if (v && typeof v.uid === 'string' && typeof v.body === 'string' && typeof v.at === 'number') {
        list.push({ key: /** @type {string} */ (c.key), uid: v.uid, body: starProfanity(v.body), at: v.at });
      }
    });
    fn(list);
  });
}
