// Tutorial from the main menu (spec/tutorial.md): the shared tutorial view (ui/tutorialView.js) on a full screen.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { drawTutorial } from '../ui/tutorialView.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';

export class TutorialScene extends Phaser.Scene {
  constructor() { super('Tutorial'); }

  create() {
    this.ui = new Ui(this);
    this.state = {};
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.input.keyboard.on('keydown-ESC', () => this.back());
    this.input.on('wheel', (p, _o, _dx, dy) => this.view?.wheel(dy, p));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.offLang(); this.scale.off('resize', this.onResize); });
  }

  back() { this.scene.start('MainMenu'); }

  update() {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
  }

  build() {
    const ui = this.ui;
    ui.clear();
    const W = this.scale.width, H = this.scale.height;
    gridBackground(ui, W, H);
    const pad = 28;
    ui.text(pad, pad, S.tutorial.title, { size: T.f.h2, bold: true, color: T.c.accent });
    ui.button(W - pad - 120, pad - 4, 120, 40, `< ${S.back}`, () => this.back(), { style: 'outline' });
    const top = pad + 64;
    this.view = drawTutorial(ui, { x: pad, y: top, w: W - pad * 2, h: H - top - pad }, this.state, () => { this.needsBuild = true; });
  }
}
