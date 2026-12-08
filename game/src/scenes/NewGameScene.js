// New game screen (spec/new-game.md), opened by NEW GAME in the main menu.
// Single player only for now: the map seed with a dice button and START, then the three save cards of this
// computer with CONTINUE (moved here from the main menu). The account corner, cloud saves and the MULTIPLAYER tab
// come with Firebase (plan C, phases 5–6); without it this screen has no tabs.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { drawSaveCards } from '../ui/dialogs.js';
import { textField } from '../ui/domInput.js';
import { slotInfo, loadSlot } from '../state/saveStore.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { parseSeed, randomSeed } from '../state/seed.js';

export class NewGameScene extends Phaser.Scene {
  constructor() { super('NewGame'); }

  create() {
    this.ui = new Ui(this);
    this.seedText = String(randomSeed());
    this.selected = null;
    this.error = '';
    this.field = null;
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.input.keyboard.on('keydown-ESC', () => this.back());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offLang();
      this.scale.off('resize', this.onResize);
      this.field?.remove();
      this.field = null;
    });
  }

  update() {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
  }

  build() {
    const ui = this.ui;
    const N = S.newGameScreen;
    const hadFocus = this.field && document.activeElement === this.field.el;
    this.field?.remove();
    ui.clear();
    const W = this.scale.width, H = this.scale.height;
    gridBackground(ui, W, H);
    const left = Math.max(32, Math.round(W * 0.08));
    const contentW = Math.min(W - left * 2, 980);
    const right = left + contentW;

    let y = Math.max(40, Math.round(H * 0.08));
    ui.text(left, y, N.title, { size: 44, bold: true, color: T.c.accent });
    y += 90;

    // Seed: whole number, random by default, the dice draws a new one (spec/new-game.md#seed).
    ui.text(left, y, N.seed, { size: 15, bold: true, color: T.c.accent });
    y += 28;
    const fieldW = 280, rowH = 50;
    this.field = textField(left, y, fieldW, rowH, {
      value: this.seedText, size: 20, inputMode: 'numeric', maxLength: 16,
      onInput: (v) => { this.seedText = v; this.refreshSeed(); },
      onEnter: () => this.start(),
    });
    if (hadFocus) this.field.el.focus();
    const dice = ui.button(left + fieldW + 12, y, rowH, rowH, '🎲', () => { this.seedText = String(randomSeed()); this.field.value = this.seedText; this.refreshSeed(); }, { style: 'outline', size: 22 });
    dice.zone.on('pointerover', () => this.hint?.setText(N.reroll).setColor(T.c.dim)).on('pointerout', () => this.refreshSeed());
    this.startBtn = ui.button(right - 200, y, 200, rowH, `${N.start}  >`, () => this.start(), { style: 'filled', size: 18 });
    this.hint = ui.text(left, y + rowH + 10, '', { size: 13 });
    this.refreshSeed();

    // Saves of this computer and CONTINUE (spec/new-game.md#mentések).
    y += rowH + 64;
    const g = ui.graphics();
    g.lineStyle(2, T.accent, 1);
    g.lineBetween(left, y, right, y);
    y += 28;
    ui.text(left, y, N.saves, { size: 15, bold: true, color: T.c.accent });
    y += 32;
    const cardH = Math.max(110, Math.min(150, H - y - 150));
    drawSaveCards(ui, left, y, contentW, cardH, this.selected, (slot) => { this.selected = slot; this.error = ''; this.needsBuild = true; });
    y += cardH + 20;
    if (this.error) ui.text(left, y, this.error, { size: 15, color: T.c.bad, wrap: contentW - 240 });
    const canContinue = this.selected !== null && !!slotInfo(this.selected);
    ui.button(right - 200, y, 200, 50, S.continue, () => this.continueGame(), { style: 'outline', size: 18, enabled: canContinue });

    ui.button(left, H - Math.max(32, Math.round(H * 0.06)) - 50, 180, 50, S.back, () => this.back(), { style: 'outline', size: 18 });
  }

  /** Valid seed: dim hint, START enabled; invalid: red border, explanation, START disabled. */
  refreshSeed() {
    const ok = parseSeed(this.seedText) !== null;
    this.field?.setInvalid(!ok);
    this.startBtn?.setEnabled(ok);
    this.hint?.setText(ok ? S.newGameScreen.hint : S.newGameScreen.invalid).setColor(ok ? T.c.dim : T.c.bad);
  }

  start() {
    const seed = parseSeed(this.seedText);
    if (seed === null) return;
    this.scene.start('Game', { state: null, slot: null, seed });
  }

  continueGame() {
    try {
      const state = loadSlot(this.selected);
      if (!state) return;
      this.scene.start('Game', { state, slot: this.selected });
    } catch (e) {
      this.error = S.menu.loadFailed(this.selected, e.message);
      this.needsBuild = true;
    }
  }

  back() { this.scene.start('MainMenu'); }
}
