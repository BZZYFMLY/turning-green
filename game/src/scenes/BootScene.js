// Loads sounds, icons and every 3D model, then opens the main menu, or, opened with a room link (?room=CODE), the
// MULTIPLAYER tab, which joins that room (spec/new-game.md#többjátékos-fül).
import Phaser from 'phaser';
import { services } from '../services.js';
import { ModelLibrary } from '../assets/ModelLibrary.js';
import { CardRenderer } from '../cards/CardRenderer.js';
import { createWorldRenderer } from '../world/World.js';
import { AudioController, AUDIO_FILES, musicKey } from '../audio/AudioController.js';
import { MUSIC_TRACKS } from '../config/music.js';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { S } from '../strings.js';
import { takeLinkedRoom, parseCode } from '../net/roomLink.js';
import { firebaseConfigured } from '../net/config.js';

const ICONS = import.meta.glob('../../../assets/icons/*.png', { query: '?url', import: 'default', eager: true });

import { setLoading, invitedRoom, instantMultiplayer } from '../platform/crazyGames.js';
export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }

  preload() {
    // A room link (?room=), or on CrazyGames its invite (link, notification, friends list).
    this.linkedRoom = takeLinkedRoom() ?? parseCode(invitedRoom() ?? '');
    for (const [key, url] of Object.entries(AUDIO_FILES)) this.load.audio(key, url);
    // Without Web Audio the music cannot be decoded later, so the boot loader takes it too.
    if (typeof this.sound.decodeAudio !== 'function') for (const t of MUSIC_TRACKS) this.load.audio(musicKey(t.id), t.url);
    for (const [path, url] of Object.entries(ICONS)) this.load.image(`icon-${path.split('/').pop().replace('.png', '')}`, url);
    this.ui = new Ui(this);
    this.drawProgress(0, S.boot.sounds);
    this.load.on('progress', (v) => this.drawProgress(v * 0.2, S.boot.sounds));
  }

  drawProgress(v, label) {
    const W = this.scale.width, H = this.scale.height;
    this.ui.clear();
    gridBackground(this.ui, W, H);
    this.ui.text(W / 2, H / 2 - 60, "TURNIN' GREEN", { size: T.f.display, bold: true, color: T.c.accent, origin: [0.5, 0.5] });
    this.ui.rect(W / 2 - 200, H / 2, 400, 12, T.line, 1, { radius: 6 });
    this.ui.rect(W / 2 - 200, H / 2, Math.max(12, 400 * v), 12, T.accent, 1, { radius: 6 });
    this.ui.text(W / 2, H / 2 + 30, label, { size: T.f.ml, color: T.c.dim, origin: [0.5, 0] });
  }

  async create() {
    services.lib = new ModelLibrary();
    try {
      await services.lib.loadAll((done, total, slug) => this.drawProgress(0.2 + 0.8 * done / total, S.boot.models(done, total, slug)));
    } catch (e) {
      this.drawProgress(0, S.boot.failed(e.message));
      console.error(e);
      return;
    }
    services.worldRenderer = createWorldRenderer(services.root);
    services.cards = new CardRenderer(services.root, services.lib);
    services.audio = new AudioController(this.sound);
    services.audio.startMusic();   // fetched in the background; plays in the main menu and in the game (spec/sfx.md)
    setLoading(false);
    // Straight to the multiplayer tab: the invite window (friends' invites, CrazyGames joins) runs from here on, as it
    // does from the main menu.
    if ((this.linkedRoom || instantMultiplayer()) && firebaseConfigured() && !this.scene.isActive('Invite')) this.scene.launch('Invite');
    if (this.linkedRoom && firebaseConfigured()) this.scene.start('NewGame', { tab: 'multi', joinCode: this.linkedRoom });
    // CrazyGames started it for multiplayer: straight into a new private room (docs/crazy-games/requirements/06-multiplayer.md).
    else if (instantMultiplayer() && firebaseConfigured()) this.scene.start('NewGame', { tab: 'multi', instant: true });
    else this.scene.start('MainMenu');
  }
}
