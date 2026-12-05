// GAME OVER (spec/game-dilemma.md#co₂-szám-a-hud-on): the CO2 score reached the lethal 50%.
// The game stands still; the only way on is back to the main menu.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { services } from '../services.js';
import { BALANCE } from '../config/balance.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';

export class GameOverScene extends Phaser.Scene {
  constructor() { super('GameOver'); }

  create() {
    this.ui = new Ui(this);
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.offLang(); this.scale.off('resize', this.onResize); });
  }

  update() {
    if (!this.needsBuild) return;
    this.needsBuild = false;
    const ui = this.ui;
    ui.clear();
    const sim = services.sim;
    const m = ui.modal(560, 300, { dim: 0.65 });
    ui.text(m.x + m.w / 2, m.y + 56, S.gameOver.title, { size: 40, bold: true, color: T.c.bad, origin: [0.5, 0.5] });
    ui.text(m.x + m.w / 2, m.y + 116, S.gameOver.reason(BALANCE.co2Lethal), { size: 17, wrap: m.w - 40, align: 'center', origin: [0.5, 0.5] });
    ui.text(m.x + m.w / 2, m.y + 150, S.gameOver.lasted(sim?.day ?? 0), { size: 17, bold: true, color: T.c.accent, origin: [0.5, 0.5] });
    ui.button(m.x + m.w / 2 - 130, m.y + m.h - 76, 260, 48, S.gameOver.menu, () => {
      this.scene.stop();
      this.scene.get('Game').quitToMenu();
    }, { style: 'filled', size: 17 });
  }
}
