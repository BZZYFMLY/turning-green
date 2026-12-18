// @ts-check
// Full Launch: a new player lands in gameplay at once (or after at most one click). A returning player may see the
// menu. Engine-neutral: `ui.show(screen, data)` switches screens. In case of Phaser: game.scene.start(screen, data).

import { storage, invitedRoom, instantMultiplayer } from '../../cg-sdk-init/references/crazygames-platform.js';

const SEEN_KEY = 'firstRunDone';

/**
 * Picks the first screen after loading.
 * @param {{ show: (screen: string, data?: object) => void }} ui
 */
export function firstScreen(ui) {
  const room = invitedRoom();
  if (room) return ui.show('lobby', { join: room });                  // an invite always wins
  if (instantMultiplayer()) return ui.show('lobby', { create: 'private' });
  let seen = false;
  try { seen = storage()?.getItem(SEEN_KEY) === '1'; } catch { /* storage refused: treat as new */ }
  if (!seen) {
    try { storage()?.setItem(SEEN_KEY, '1'); } catch { /* fine */ }
    // straight into a playable game with default settings; onboarding happens inside play and can be skipped
    return ui.show('game', { mode: 'single', preset: 'default', tutorial: 'inline' });
  }
  return ui.show('menu');
}
