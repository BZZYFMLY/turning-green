// Loads sounds, icons and every 3D model, then opens the main menu.
import Phaser from 'phaser';
import { services } from '../services.js';
import { ModelLibrary } from '../assets/ModelLibrary.js';
import { CardRenderer } from '../cards/CardRenderer.js';
import { AudioController, AUDIO_FILES } from '../audio/AudioController.js';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';

const ICONS = import.meta.glob('../../../assets/icons/*.png', { query: '?url', import: 'default', eager: true });

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }

  preload() {
    for (const [key, url] of Object.entries(AUDIO_FILES)) this.load.audio(key, url);
    for (const [path, url] of Object.entries(ICONS)) this.load.image(`icon-${path.split('/').pop().replace('.png', '')}`, url);
    this.ui = new Ui(this);
    this.drawProgress(0, 'Loading sounds and icons');
    this.load.on('progress', (v) => this.drawProgress(v * 0.2, 'Loading sounds and icons'));
  }

  drawProgress(v, label) {
    const W = this.scale.width, H = this.scale.height;
    this.ui.clear();
    gridBackground(this.ui, W, H);
    this.ui.text(W / 2, H / 2 - 60, "TURNIN' GREEN", { size: 40, bold: true, color: T.c.accent, origin: [0.5, 0.5] });
    this.ui.rect(W / 2 - 200, H / 2, 400, 12, T.line, 1, { radius: 6 });
    this.ui.rect(W / 2 - 200, H / 2, Math.max(12, 400 * v), 12, T.accent, 1, { radius: 6 });
    this.ui.text(W / 2, H / 2 + 30, label, { size: 15, color: T.c.dim, origin: [0.5, 0] });
  }

  async create() {
    services.lib = new ModelLibrary();
    try {
      await services.lib.loadAll((done, total, slug) => this.drawProgress(0.2 + 0.8 * done / total, `Loading models ${done} / ${total}  (${slug})`));
    } catch (e) {
      this.drawProgress(0, `Loading failed: ${e.message}`);
      console.error(e);
      return;
    }
    services.cards = new CardRenderer(services.root, services.lib);
    services.audio = new AudioController(this.sound);
    services.audio.startMusic();   // music plays in the main menu and in the game (spec/sfx.md)
    this.scene.start('MainMenu');
  }
}
