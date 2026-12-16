// @ts-check
// Room codes and room links (spec/new-game.md#többjátékos-fül). No Firebase here: the boot scene reads the link
// before anything is connected. On CrazyGames the link is CrazyGames' invite link (platform/crazyGames.js).
import { crazyInviteLink } from '../platform/crazyGames.js';
//   link: the game's address with ?room=CODE. Opened, it goes to the MULTIPLAYER tab and joins the room (after the
//   Google sign-in and the player name, if those are still missing).

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

/** A random room code (crypto random: a private room's code is its only key). */
export const randomCode = () => Array.from(globalThis.crypto.getRandomValues(new Uint32Array(CODE_LENGTH)), (v) => CODE_CHARS[v % CODE_CHARS.length]).join('');

/** Upper case, without spaces; null if it cannot be a room code. @param {string} text */
export function parseCode(text) {
  const t = String(text).toUpperCase().replace(/[\s-]/g, '');
  return t.length === CODE_LENGTH && [...t].every((ch) => CODE_CHARS.includes(ch)) ? t : null;
}

/** The link that opens this game and joins the room. @param {string} code */
export function roomLink(code) {
  const crazy = crazyInviteLink(code);
  if (crazy) return crazy;
  const loc = globalThis.location;
  return `${loc ? `${loc.origin}${loc.pathname}` : ''}?room=${code}`;
}

/** The room code of the link this page was opened with, or null; the parameter is taken off the address bar. */
export function takeLinkedRoom() {
  const loc = globalThis.location;
  if (!loc) return null;
  const params = new URLSearchParams(loc.search);
  if (!params.has('room')) return null;
  const code = parseCode(params.get('room') ?? '');
  params.delete('room');
  const q = params.toString();
  globalThis.history?.replaceState(null, '', `${loc.pathname}${q ? `?${q}` : ''}${loc.hash}`);
  return code;
}
