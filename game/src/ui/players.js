// @ts-check
// How the players of a game are shown: colour, name, and whether the game has several players at all.
// Names come from the profiles later (plan C, phase 5); until then a player is "PLAYER 2" and the viewer is "YOU".
import { PLAYER_COLORS } from '../config/players.js';
import { S } from '../strings.js';

/** @typedef {import('../sim/simulation.js').Simulation} Simulation */

/** Several players: the owner marks, the RANKING page and the HUD player list are shown. @param {Simulation} sim */
export const isMultiplayer = (sim) => sim.companies.length > 1;

/** Index of a player in the room order (0 for an unknown id). @param {Simulation} sim @param {string} id */
const indexOf = (sim, id) => Math.max(0, sim.companies.findIndex((c) => c.id === id));

/** @param {Simulation} sim @param {string} id @returns {number} 0xRRGGBB */
export const playerColor = (sim, id) => PLAYER_COLORS[indexOf(sim, id) % PLAYER_COLORS.length];

/** @param {Simulation} sim @param {string} id @returns {string} '#rrggbb' */
export const playerCss = (sim, id) => `#${playerColor(sim, id).toString(16).padStart(6, '0')}`;

/** Shown name: the profile name once there are profiles, else "PLAYER n". @param {Simulation} sim @param {string} id */
export const playerName = (sim, id) => S.players.name(indexOf(sim, id) + 1);
