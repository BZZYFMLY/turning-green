// @ts-check
// Three save slots in localStorage (spec/main-menu.md#mentés-tárolása-és-fiók).
// Keys carry a project prefix because localStorage is shared by every *.github.io project.
import { migrateState } from '../sim/simulation.js';
import { BALANCE } from '../config/balance.js';

export const SLOTS = [1, 2, 3];
const key = (slot) => `turning-green:save:${slot}`;

/** @returns {{ slot: number, days: number, seed: number | null } | null} summary of a slot, null if empty or unreadable */
export function slotInfo(slot) {
  const s = readRaw(slot);
  return s ? { slot, days: Math.floor((s.elapsed ?? 0) / BALANCE.secondsPerDay), seed: Number.isInteger(s.seed) ? s.seed : null } : null;
}

function readRaw(slot) {
  try {
    const raw = localStorage.getItem(key(slot));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function loadSlot(slot) {
  const s = readRaw(slot);
  return s ? migrateState(s) : null;
}

/** @returns {boolean} false if the browser refused to store it */
export function saveSlot(slot, state) {
  try { localStorage.setItem(key(slot), JSON.stringify(state)); return true; } catch { return false; }
}

export function removeSlot(slot) {
  try { localStorage.removeItem(key(slot)); } catch { /* ignore */ }
}
