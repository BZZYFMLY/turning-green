// @ts-check
// Three save slots in localStorage (spec/main-menu.md#mentés-tárolása-és-fiók); in the CrazyGames package in its data
// module (platform/crazyGames.js storage(): synced to the player's CrazyGames account, at most 1 MB in all).
// Keys carry a project prefix because localStorage is shared by every *.github.io project.
import { migrateState } from '../sim/simulation.js';
import { BALANCE } from '../config/balance.js';
import { storage } from '../platform/crazyGames.js';

export const SLOTS = [1, 2, 3];
const key = (slot) => `turning-green:save:${slot}`;

/**
 * Summary of a slot, null if empty or unreadable. oldMap: a save of the flat map (no mapVersion), which cannot be
 * loaded (plans/done/terrain-integration-plan.md 7.); it can be overwritten.
 * @returns {{ slot: number, days: number, seed: number | null, worldSize: string | null, oldMap: boolean } | null}
 */
export function slotInfo(slot) {
  const s = readRaw(slot);
  return s ? {
    slot, days: Math.floor((s.elapsed ?? 0) / BALANCE.secondsPerDay), seed: Number.isInteger(s.seed) ? s.seed : null,
    worldSize: typeof s.worldSize === 'string' ? s.worldSize : null, oldMap: s.mapVersion === undefined,
  } : null;
}

function readRaw(slot) {
  try {
    const raw = storage().getItem(key(slot));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function loadSlot(slot) {
  const s = readRaw(slot);
  return s ? migrateState(s) : null;
}

/** @returns {boolean} false if the browser refused to store it */
export function saveSlot(slot, state) {
  try { storage().setItem(key(slot), JSON.stringify(state)); return true; } catch { return false; }
}

export function removeSlot(slot) {
  try { storage().removeItem(key(slot)); } catch { /* ignore */ }
}
