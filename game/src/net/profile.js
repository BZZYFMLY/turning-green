// @ts-check
// The player's profile (spec/multiplayer.md#közösség, plan 5.2):
//   profiles/{uid}       = { name, tag, color, photo? }  name#tag is shown to everyone, never the Google name;
//                          color: index of PLAYER_COLORS (the running game to return to is private: net/rooms.js)
//   handles/{name_tag}   = uid                           name#tag is unique (lower case key, '#' cannot be in a key)
// The name is chosen at the first sign-in and can be changed later; the tag is four random digits, kept when the
// name changes if the new name#tag is free. A name with a vulgar word is refused (net/profanity.js).
import { isProfane } from './profanity.js';
import { withTimeout } from './connection.js';
import { PLAYER_COLORS } from '../config/players.js';

export const NAME_MIN = 3;
export const NAME_MAX = 16;
/** A name taken from the CrazyGames username (the CrazyGames package only): its 6–20 characters fit (rules: 20). */
export const CG_NAME_MAX = 20;
/**
 * Latin letters (accented too: Latin-1 and Latin Extended-A), digits, space, _ and -; the rules accept the same
 * (database.rules.json profiles/name). No other script, so a name cannot copy another with look-alike letters, and no
 * invisible or direction-changing character.
 */
const NAME_RE = /^[-_ 0-9A-Za-zÀ-ÖØ-öø-ÿĀ-ſ]+$/;

/**
 * Why a name cannot be chosen, or null if it can.
 * @param {string} name @param {number} [max] NAME_MAX for a typed name, CG_NAME_MAX for a CrazyGames username
 * @returns {'short' | 'long' | 'chars' | 'profane' | null}
 */
export function nameProblem(name, max = NAME_MAX) {
  const n = name.trim();
  if (n.length < NAME_MIN) return 'short';
  if (n.length > max) return 'long';
  if (!NAME_RE.test(n) || /\s{2}/.test(n)) return 'chars';
  if (isProfane(n)) return 'profane';
  return null;
}

/**
 * The player name of a CrazyGames username (the CrazyGames package, CrazyGames account; 2026-12-17): CrazyGames
 * requires its usernames in multiplayer games (docs/crazy-games/requirements/06-multiplayer.md). A username has 6–20
 * letters, digits, periods and underscores; the period cannot be in a database key (handles/), so it becomes "_".
 * null if it cannot be a name (then the player chooses one). @param {string | null | undefined} username
 */
export function nameFromCrazyGames(username) {
  const n = String(username ?? '').replace(/[^0-9A-Za-z_]/g, '_').slice(0, CG_NAME_MAX);
  return nameProblem(n, CG_NAME_MAX) ? null : n;
}

/** The key of name#tag under handles/ (the rules build the same). @param {string} name @param {string} tag */
export const handleKey = (name, tag) => `${name.toLowerCase()}_${tag}`;

/** "Name#1234". @param {{ name: string, tag: string }} p */
export const fullName = (p) => `${p.name}#${p.tag}`;

const randomTag = () => String(Math.floor(Math.random() * 10000)).padStart(4, '0');

/**
 * Saves the profile with a free name#tag. Throws Error('taken') if no free tag was found (very unlikely).
 * @param {Pick<import('./connection.js').Connection, 'D' | 'db' | 'uid' | 'profile' | 'photo'>} net
 * @param {{ name: string, color: number, max?: number }} choice max: CG_NAME_MAX for a CrazyGames username
 */
export async function saveProfile(net, { name, color, max = NAME_MAX }) {
  const { D, db, uid } = net;
  const n = name.trim();
  if (nameProblem(n, max)) throw new Error('invalid name');
  const c = Math.max(0, Math.min(PLAYER_COLORS.length - 1, Math.round(color)));
  const old = net.profile;
  // The old tag first (a new name keeps it if name#tag is free), then random ones.
  const tags = old ? [old.tag] : [];
  for (let k = 0; k < 12; k++) tags.push(randomTag());
  for (const tag of tags) {
    const key = handleKey(n, tag);
    const owner = (await withTimeout(D.get(D.ref(db, `handles/${key}`)))).val();
    if (owner && owner !== uid) continue;
    /** @type {Record<string, any>} */
    const changes = {
      [`handles/${key}`]: uid,
      [`profiles/${uid}/name`]: n,
      [`profiles/${uid}/tag`]: tag,
      [`profiles/${uid}/color`]: c,
    };
    if (net.photo) changes[`profiles/${uid}/photo`] = net.photo;
    if (old && handleKey(old.name, old.tag) !== key) changes[`handles/${handleKey(old.name, old.tag)}`] = null;
    try {
      await withTimeout(D.update(D.ref(db), changes));
      return { name: n, tag, color: c };
    } catch (e) {
      if (String(e?.message).includes('timeout')) throw e;
      // Somebody took this name#tag meanwhile: try another tag.
    }
  }
  throw new Error('taken');
}
