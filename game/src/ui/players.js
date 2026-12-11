// @ts-check
// How the players of a game are shown: colour, name, and whether the game has several players at all.
// A multiplayer game shows the names and colours of the players' profiles (net/profile.js), as the room stored them
// when they joined (the roster, set by GameScene). Two players may pick the same colour: in the room's order the
// first keeps it and the next gets the first colour nobody has, so every browser shows the same colours.
// Without a roster (single player, or an entry without a name) a player is "PLAYER n" in the colour of its place.
import { PLAYER_COLORS } from '../config/players.js';
import { S } from '../strings.js';
import { starHandle } from '../net/profanity.js';

/** @typedef {import('../sim/simulation.js').Simulation} Simulation */
/** @typedef {Record<string, { name?: string, color?: number, photo?: string }>} Roster   rooms/{code}/players */

/**
 * Colour index of every player of a room: the chosen one if nobody before took it, else the first free one.
 * @param {string[]} order the room's player order @param {Roster | null} roster @returns {Map<string, number>}
 */
export function rosterColors(order, roster) {
  const taken = new Set();
  /** @type {Map<string, number>} */
  const out = new Map();
  const free = () => PLAYER_COLORS.findIndex((_, k) => !taken.has(k));
  order.forEach((id, k) => {
    const want = roster?.[id]?.color;
    const c = Number.isInteger(want) && want >= 0 && want < PLAYER_COLORS.length && !taken.has(want) ? want
      : roster ? free() : k % PLAYER_COLORS.length;
    taken.add(c);
    out.set(id, c < 0 ? k % PLAYER_COLORS.length : c);
  });
  return out;
}

/** @type {{ names: Map<string, string>, colors: Map<string, number>, photos: Map<string, string> } | null} the running multiplayer game's players */
let current = null;

/**
 * The players of the running multiplayer game (null: none). @param {string[] | null} order @param {Roster | null} [roster]
 */
export function setRoster(order, roster = null) {
  if (!order) { current = null; return; }
  const names = new Map();
  const photos = new Map();
  for (const id of order) {
    if (typeof roster?.[id]?.name === 'string') names.set(id, starHandle(/** @type {string} */ (roster[id].name)));   // a vulgar name is shown starred
    if (typeof roster?.[id]?.photo === 'string') photos.set(id, /** @type {string} */ (roster[id].photo));
  }
  current = { names, colors: rosterColors(order, roster), photos };
}

/** Several players: the owner marks, the RANKING page and the HUD player list are shown. @param {Simulation} sim */
export const isMultiplayer = (sim) => sim.companies.length > 1;

/** Index of a player in the room order (0 for an unknown id). @param {Simulation} sim @param {string} id */
const indexOf = (sim, id) => Math.max(0, sim.companies.findIndex((c) => c.id === id));

/** @param {Simulation} sim @param {string} id @returns {number} 0xRRGGBB */
export const playerColor = (sim, id) => PLAYER_COLORS[current?.colors.get(id) ?? indexOf(sim, id) % PLAYER_COLORS.length];

/** @param {Simulation} sim @param {string} id @returns {string} '#rrggbb' */
export const playerCss = (sim, id) => `#${playerColor(sim, id).toString(16).padStart(6, '0')}`;

/** Shown name: the profile's name#tag, else "PLAYER n". @param {Simulation} sim @param {string} id */
export const playerName = (sim, id) => current?.names.get(id) ?? S.players.name(indexOf(sim, id) + 1);

/** The player's Google profile picture (null: none, the colour dot stays). @param {string} id */
export const playerPhoto = (id) => current?.photos.get(id) ?? null;
