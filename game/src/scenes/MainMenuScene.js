// Main menu (spec/main-menu.md): title, NEW GAME / CONTINUE / SETTINGS / WIKI, divider, three save cards.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { drawSaveCards } from '../ui/dialogs.js';
import { buildSettings, settingsHeight } from '../ui/SettingsPanel.js';
import { slotInfo, loadSlot } from '../state/saveStore.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';

export class MainMenuScene extends Phaser.Scene {
  constructor() { super('MainMenu'); }

  create() {
    this.ui = new Ui(this);
    this.modalUi = new Ui(this, 500);
    this.selected = null;
    this.error = '';
    this.settingsOpen = false;
    this.arrowTween = null;
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.offLang(); this.scale.off('resize', this.onResize); });
    this.input.keyboard.on('keydown-ESC', () => { if (this.settingsOpen) { this.settingsOpen = false; this.needsBuild = true; } });
  }

  update() {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
  }

  build() {
    const ui = this.ui;
    ui.clear();
    this.modalUi.clear();
    const W = this.scale.width, H = this.scale.height;
    gridBackground(ui, W, H);
    const left = Math.max(32, Math.round(W * 0.08));
    const contentW = Math.min(W - left * 2, 980);
    const titleSize = Math.max(56, Math.min(120, Math.round(H * 0.12)));
    const titleY = Math.round(H * 0.36) - titleSize;
    ui.text(left, titleY, S.title[0], { size: titleSize, bold: true, color: T.c.accent });
    ui.text(left, Math.round(titleY + titleSize * 1.05), S.title[1], { size: titleSize, bold: true, color: T.c.accent });

    const by = Math.round(titleY + titleSize * 2.35);
    // NEW GAME: filled with the title colour, small arrow that animates on hover.
    const probe = this.add.text(0, 0, S.newGame, { fontFamily: T.font, fontSize: '18px', fontStyle: 'bold' });
    const ngW = Math.max(200, Math.ceil(probe.width) + 80);   // room for the label and the arrow
    probe.destroy();
    const ng = ui.button(left, by, ngW, 52, S.newGame, () => this.startGame(null), { style: 'filled', size: 18 });
    ng.label.setX(left + 24 + ng.label.width / 2);
    const arrowX = left + 24 + ng.label.width + 22;
    const arrow = ui.text(arrowX, by + 26, '>', { size: 22, bold: true, color: T.c.dark, origin: [0.5, 0.5] });
    // One looping tween at a time; a rebuild (resize, language) while hovering stops it with the old arrow.
    const stopArrow = () => { this.arrowTween?.stop(); this.arrowTween = null; };
    stopArrow();
    ng.zone.on('pointerover', () => { stopArrow(); this.arrowTween = this.tweens.add({ targets: arrow, x: arrowX + 12, duration: 260, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }); });
    ng.zone.on('pointerout', () => { stopArrow(); arrow.setX(arrowX); });

    const canContinue = this.selected !== null && !!slotInfo(this.selected);
    let bx = left + ng.width + 20;
    const cont = ui.button(bx, by, 180, 52, S.continue, () => this.continueGame(), { style: 'outline', size: 18, enabled: canContinue });
    bx += cont.width + 20;
    const st = ui.button(bx, by, 160, 52, `⚙  ${S.settings}`, () => { this.settingsOpen = true; this.needsBuild = true; }, { style: 'plain', size: 18 });
    bx += st.width + 12;
    const tu = ui.button(bx, by, 150, 52, `?  ${S.tutorialNav}`, () => this.scene.start('Tutorial'), { style: 'plain', size: 18 });
    bx += tu.width + 12;
    ui.button(bx, by, 120, 52, `☰  ${S.wiki}`, () => this.scene.start('Wiki'), { style: 'plain', size: 18 });

    // Divider: does not reach either edge of the screen, same colour as the CONTINUE border.
    const ly = by + 88;
    const g = ui.graphics();
    g.lineStyle(2, T.accent, 1);
    g.lineBetween(left, ly, left + contentW, ly);

    const cardH = Math.max(100, Math.min(150, H - ly - 80));
    drawSaveCards(ui, left, ly + 36, contentW, cardH, this.selected, (slot) => { this.selected = slot; this.error = ''; this.needsBuild = true; });
    if (this.error) ui.text(left, ly + 36 + cardH + 16, this.error, { size: 15, color: T.c.bad });

    if (this.settingsOpen) this.buildSettingsModal();
  }

  buildSettingsModal() {
    const ui = this.modalUi;
    const m = ui.modal(620, settingsHeight() + 100, { title: S.settings });
    ui.button(m.x + m.w - 46, m.y + 14, 32, 32, 'X', () => { this.settingsOpen = false; this.needsBuild = true; }, { style: 'plain', size: 18 });
    buildSettings(ui, m.x + 28, m.y + 70, m.w - 56);
  }

  startGame(state, slot = null) {
    this.scene.start('Game', { state, slot });
  }

  continueGame() {
    try {
      const state = loadSlot(this.selected);
      if (!state) return;
      this.startGame(state, this.selected);
    } catch (e) {
      this.error = S.menu.loadFailed(this.selected, e.message);
      this.needsBuild = true;
    }
  }
}
