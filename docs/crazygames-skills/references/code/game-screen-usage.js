// @ts-check
// How a game screen (here a Phaser scene) and the boot use the platform module (crazygames-platform.js).

import {
  loadCrazyGames, setLoading, setPlaying, followMuteSetting, gameContext, reportLeftRoom,
  invitedRoom, instantMultiplayer, onCrazyJoinRoom, midgameAd, crazyDevice, platformLocale,
} from './crazygames-platform.js';

// ---- boot (main.js) ----
export async function boot(/** @type {any} */ startGame) {
  await loadCrazyGames();                     // before settings and saves are read (Data module)
  setLoading(true);
  const device = crazyDevice();               // 'desktop' | 'tablet' | 'mobile' | ''
  const locale = platformLocale();            // 'en-US', '' or null (another build)
  const game = await startGame({ device, locale });
  followMuteSetting(game);
  setLoading(false);                          // the first screen is ready
  const room = invitedRoom();
  if (room) game.scene.start('Lobby', { join: room });                      // from an invite: straight in, no intro
  else if (instantMultiplayer()) game.scene.start('Lobby', { create: 'private' });   // party leader: new private room
  else game.scene.start('MainMenu');
  onCrazyJoinRoom((code) => game.events.emit('join-room', code));            // already running: join without reload
}

// ---- the game screen ----
export class GameScene /* extends Phaser.Scene */ {
  /** @type {any} */ pauseMenu; ended = false; mode = 'single'; day = 0; seed = 0; roomCode = '';

  update() {
    // in control of gameplay = no pause menu or covering dashboard, game not over. The first true value is the
    // first gameplayStart, which ends CrazyGames' initial download measurement: never send it from the main menu.
    setPlaying(!this.pauseMenu?.visible && !this.ended);
    gameContext({ mode: this.mode, room: this.roomCode, day: this.day, seed: this.seed });   // deduplicated inside
  }

  async gameOver(/** @type {any} */ game) {
    this.ended = true;
    setPlaying(false);
    await midgameAd(game);                   // a natural break; the screen waits (input blocked) until it resolves
    // ...show the results
  }

  cleanup() {                                // on scene shutdown, also when the player leaves through any path
    setPlaying(false);
    gameContext(null);
    reportLeftRoom();
  }
}
