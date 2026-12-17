// Pause menu (spec/pause-menu.md): opened with Esc, the game stands still meanwhile.
// Settings on top, CREATE SAVE and QUIT TO MAIN MENU below. Multiplayer: no saving (the room keeps the game), so
// only RESUME and QUIT TO MAIN MENU, and quitting only asks whether the player really wants to leave.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { buildSettings, settingsHeight, settingsRowFor, SETTINGS_ROW, SETTINGS_LABEL_W } from '../ui/SettingsPanel.js';
import { saveDialog } from '../ui/dialogs.js';
import { seedLine } from '../ui/seedLine.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';

export class PauseScene extends Phaser.Scene {
  constructor() { super('Pause'); }

  /** @param {{ session: import('../session/GameSession.js').GameSession }} data */
  init(data) { this.session = data.session; }

  create() {
    this.ui = new Ui(this);
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offLang();
      this.scale.off('resize', this.onResize);
      this.session = null;   // the scene object outlives the game: let go of its Simulation and World
    });
  }

  update() {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
  }

  build() {
    const ui = this.ui;
    ui.clear();
    // A low window (plans/done/responsive-ui-plan.md): denser settings rows, no SETTINGS heading, smaller gaps.
    const rowH = settingsRowFor(this.scale.height), compact = rowH !== SETTINGS_ROW;
    const top = compact ? 76 : 100, gap = compact ? 14 : 22, btnH = compact ? 40 : 46;
    // Settings rows, then the seed as one more row, then RESUME / SAVE / QUIT at the bottom (spec/pause-menu.md#elrendezés).
    const m = ui.modal(640, top + settingsHeight(rowH) + rowH + gap + btnH + 24, { title: S.pause.title, dim: 0.45 });
    ui.button(m.x + m.w - 46, m.y + 14, 32, 32, 'X', () => this.session.closePause(), { style: 'plain', size: T.f.lg });
    ui.text(m.x + 28, m.y + 50, this.session.net ? S.pause.noteMulti : S.pause.note, { size: T.f.sm, color: T.c.dim });
    if (!compact) ui.text(m.x + 28, m.y + 78, S.settings, { size: T.f.sm, bold: true, color: T.c.accent });
    const h = buildSettings(ui, m.x + 28, m.y + top, m.w - 56, { rowH });
    // The seed row lines up with the settings: its text in the labels' column, COPY at the controls' left edge.
    const ctlH = Math.min(28, rowH - 4);
    seedLine(ui, m.x + 28, m.y + top + h, this.session.sim.state.seed, { buttonX: m.x + 28 + SETTINGS_LABEL_W, h: ctlH });
    const by = m.y + top + h + rowH + gap;
    const multi = !!this.session.net;
    const n = multi ? 2 : 3;
    const bw = (m.w - 56 - 12 * (n - 1)) / n;
    const x = (k) => m.x + 28 + k * (bw + 12);
    ui.button(x(0), by, bw, btnH, S.resume, () => this.session.closePause(), { style: 'outline', size: T.f.ml });
    if (!multi) ui.button(x(1), by, bw, btnH, S.createSave, () => saveDialog(this, () => this.session.snapshot(), { getInfo: () => this.session.saveInfo() }), { style: 'filled', size: T.f.ml });
    ui.button(x(n - 1), by, bw, btnH, S.quitToMenu, () => (multi ? this.askLeave() : this.askQuit()), { style: 'outline', size: T.f.m });
  }

  /** Multiplayer: DO YOU REALLY WANT TO LEAVE? CANCEL (left) / LEAVE (right). Leaving is final. */
  askLeave() {
    const ui = new Ui(this, 1200);
    const m = ui.modal(500, 220);
    ui.text(m.x + m.w / 2, m.y + 52, S.leaveGame.title, { size: T.f.xl, bold: true, origin: [0.5, 0.5] });
    ui.text(m.x + m.w / 2, m.y + 98, S.leaveGame.note, { size: T.f.sm, color: T.c.dim, origin: [0.5, 0.5], wrap: m.w - 48, align: 'center' });
    const close = () => this.time.delayedCall(0, () => ui.clear());
    const bw = (m.w - 64) / 2;
    ui.button(m.x + 24, m.y + m.h - 66, bw, 44, S.cancel, close);
    ui.button(m.x + 40 + bw, m.y + m.h - 66, bw, 44, S.leaveGame.leave, () => { close(); this.session.quitToMenu(); }, { style: 'filled' });
  }

  /** SAVE BEFORE QUITTING? THANKS, NAH (left) / YES, SURE (right). */
  askQuit() {
    const ui = new Ui(this, 1200);
    const m = ui.modal(460, 190);
    ui.text(m.x + m.w / 2, m.y + 58, S.saveBeforeQuit, { size: T.f.xl, bold: true, origin: [0.5, 0.5] });
    const close = () => this.time.delayedCall(0, () => ui.clear());
    const bw = (m.w - 64) / 2;
    ui.button(m.x + 24, m.y + m.h - 66, bw, 44, S.thanksNah, () => { close(); this.session.quitToMenu(); });
    ui.button(m.x + 40 + bw, m.y + m.h - 66, bw, 44, S.yesSure, () => {
      close();
      // After a successful save the game returns to the main menu; closing the window goes back to the pause menu.
      saveDialog(this, () => this.session.snapshot(), { getInfo: () => this.session.saveInfo(), onSaved: () => this.time.delayedCall(600, () => this.session.quitToMenu()) });
    }, { style: 'filled' });
  }
}
