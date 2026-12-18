// @ts-check
// How the boot and a game screen use the platform module (cg-sdk-init/references/crazygames-platform.js).
// Engine-neutral: `ui` is whatever your game uses to switch screens, `screen` is the running game screen object.
// In case of Phaser: ui.show(name, data) = game.scene.start(name, data); frame() = the scene's update();
// leave() = the scene's 'shutdown' event; setAudioMuter((m) => { game.sound.mute = m; }).

import {
  loadCrazyGames, setLoading, setPlaying, setAudioMuter, gameContext, reportLeftRoom,
  invitedRoom, instantMultiplayer, onCrazyJoinRoom, midgameAd, crazyDevice, platformLocale,
} from '../../cg-sdk-init/references/crazygames-platform.js';

/**
 * The boot sequence.
 * @param {{ start: (opts: { device: string, locale: string | null }) => Promise<void>,
 *           setMuted: (muted: boolean) => void,
 *           show: (screen: string, data?: object) => void,
 *           joinRoom: (code: string) => void }} ui
 */
export async function boot(ui) {
  await loadCrazyGames();                     // before settings and saves are read (Data module)
  setLoading(true);
  await ui.start({ device: crazyDevice(), locale: platformLocale() });   // load assets, apply language
  setAudioMuter(ui.setMuted);
  setLoading(false);                          // the first screen is ready
  const room = invitedRoom();
  if (room) ui.show('lobby', { join: room });                   // from an invite: straight in, no intro
  else if (instantMultiplayer()) ui.show('lobby', { create: 'private' });   // party leader: new private room
  else ui.show('menu');                       // Full Launch: rather straight into gameplay (cg-land-in-gameplay)
  onCrazyJoinRoom((code) => ui.joinRoom(code));                 // already running: join without a reload
}

/** The running game screen. */
export class GameScreen {
  pauseMenuOpen = false;
  ended = false;
  /** @type {Record<string, string | number | boolean>} what a bug report needs (mode, level, room, seed…) */
  state = { mode: 'single', level: 1 };

  /** Every frame (or on every state change). */
  frame() {
    // in control of gameplay = no pause menu or covering panel, game not over. The first true value is the first
    // gameplayStart, which ends CrazyGames' initial download measurement: never send it from the main menu.
    setPlaying(!this.pauseMenuOpen && !this.ended);
    gameContext(this.state);                 // deduplicated inside
  }

  /** @param {() => void} showResults */
  async gameOver(showResults) {
    this.ended = true;
    setPlaying(false);
    await midgameAd();                       // a natural break; keep input blocked until it resolves
    showResults();
  }

  /** On leaving the screen by any path (menu, kick, room closed, page navigation). */
  leave() {
    setPlaying(false);
    gameContext(null);
    reportLeftRoom();
  }
}
