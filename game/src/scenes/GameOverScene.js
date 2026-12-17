// GAME OVER (spec/game-dilemma.md#co₂-szám-a-hud-on): the CO2 score reached the lethal level.
// The game stands still and cannot be saved any more; the player goes back to the main menu or continues
// with another save (pick a save card, then LOAD).
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { BALANCE } from '../config/balance.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { drawSaveCards } from '../ui/dialogs.js';
import { slotInfo, loadSlot } from '../state/saveStore.js';
import { drawCloudList, cloudListHeight } from '../ui/cloudList.js';
import { followCloudSaves } from '../net/cloudSaves.js';
import { firebaseConfigured } from '../net/config.js';

import { midgameAd } from '../platform/crazyGames.js';
export class GameOverScene extends Phaser.Scene {
  constructor() { super('GameOver'); }

  /** @param {{ session: import('../session/GameSession.js').GameSession }} data */
  init(data) { this.session = data.session; }

  create() {
    // The end of a game is the one place for a CrazyGames midgame ad (it decides whether one comes): the screen takes
    // no input until it is over (platform/crazyGames.js).
    this.input.enabled = false;
    midgameAd(this.game).then(() => { if (this.sys.isActive()) this.input.enabled = true; });
    this.ui = new Ui(this);
    this.picking = false;
    this.selected = null;
    this.error = '';
    /** signed in: the account's cloud saves can be picked too */
    /** @type {import('../net/cloudSaves.js').CloudView} */
    this.cloud = { uid: null, net: null, saves: undefined };
    this.cloudSel = null;
    this.cloudScroll = { top: 0 };
    this.loading = false;
    this.offCloud = firebaseConfigured() ? followCloudSaves((v) => { this.cloud = v; this.needsBuild = true; }) : null;
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offLang();
      this.offCloud?.();
      this.scale.off('resize', this.onResize);
      this.session = null;   // the scene object outlives the game: let go of its Simulation and World
    });
  }

  update() {
    if (!this.needsBuild) return;
    this.needsBuild = false;
    const ui = this.ui;
    ui.clear();
    const sim = this.session.sim;
    const G = S.gameOver;
    // Up to 4 cloud rows, fewer on a low window (plans/done/responsive-ui-plan.md); the list scrolls.
    let cloudRows = 4;
    while (cloudRows > 1 && 450 + cloudListHeight(cloudRows) > this.scale.height - 20) cloudRows--;
    const cloudH = this.cloud.uid ? cloudListHeight(cloudRows) : 0;
    const revive = !this.picking && this.session.reviveOffered;
    const m = ui.modal(this.picking ? 760 : 580, this.picking ? 420 + cloudH + (cloudH ? 30 : 0) : revive ? 372 : 320, { dim: 0.65 });
    ui.text(m.x + m.w / 2, m.y + 52, G.title, { size: T.f.display, bold: true, color: T.c.bad, origin: [0.5, 0.5] });
    const rebuild = () => { this.needsBuild = true; };
    if (!this.picking) {
      ui.text(m.x + m.w / 2, m.y + 112, G.reason(BALANCE.co2Lethal), { size: T.f.l, wrap: m.w - 40, align: 'center', origin: [0.5, 0.5] });
      ui.text(m.x + m.w / 2, m.y + 148, G.lasted(sim?.day ?? 0), { size: T.f.l, bold: true, color: T.c.accent, origin: [0.5, 0.5] });
      ui.text(m.x + m.w / 2, m.y + 178, G.noSave, { size: T.f.sm, color: T.c.dim, origin: [0.5, 0.5] });
      // CrazyGames, once per game: a rewarded ad for a second chance (spec/crazygames.md#reklám). Watching it is a
      // choice: MAIN MENU and CONTINUE stay as they are.
      if (this.session.reviveOffered) {
        ui.button(m.x + 24, m.y + 204, m.w - 48, 40, S.rewards.revive(BALANCE.secondChanceCo2), async () => {
          if (!(await this.session?.reviveByAd())) this.needsBuild = true;
        }, { style: 'outline', size: T.f.m, enabled: !this.session.adBusy });
      }
      const bw = (m.w - 72) / 2;
      ui.button(m.x + 24, m.y + m.h - 76, bw, 48, G.menu, () => this.toMenu(), { style: 'outline', size: T.f.l });
      const anySave = [1, 2, 3].some((n) => slotInfo(n)) || !!this.cloud.saves?.length;
      ui.button(m.x + 48 + bw, m.y + m.h - 76, bw, 48, G.continue, () => { this.picking = true; rebuild(); }, { style: 'filled', size: T.f.l, enabled: anySave });
      if (!anySave) ui.text(m.x + m.w / 2, m.y + m.h - 14, G.noSaves, { size: T.f.s, color: T.c.dim, origin: [0.5, 1] });
      return;
    }
    // Pick another save to continue with.
    ui.text(m.x + 28, m.y + 96, G.pick, { size: T.f.ml, color: T.c.dim });
    let y = m.y + 124;
    if (cloudH) {
      drawCloudList(ui, m.x + 28, y, m.w - 56, cloudH, this.cloud, {
        selected: this.cloudSel,
        onSelect: (id) => { this.cloudSel = id; this.selected = null; this.error = ''; rebuild(); },
        scroll: this.cloudScroll, rebuild,
      });
      y += cloudH + 6;
      ui.text(m.x + 28, y, S.cloud.local, { size: T.f.sm, bold: true, color: T.c.accent });
      y += 24;
    }
    drawSaveCards(ui, m.x + 28, y, m.w - 56, 140, this.selected, (slot) => { if (slotInfo(slot)) { this.selected = slot; this.cloudSel = null; this.error = ''; rebuild(); } });
    if (this.error) ui.text(m.x + 28, y + 154, this.error, { size: T.f.m, color: T.c.bad, wrap: m.w - 56 });
    ui.button(m.x + 28, m.y + m.h - 72, 180, 46, S.back, () => { this.picking = false; this.selected = null; rebuild(); }, { style: 'outline', size: T.f.ml });
    ui.button(m.x + m.w - 228, m.y + m.h - 72, 200, 46, G.load, () => this.loadSelected(), { style: 'filled', size: T.f.ml, enabled: !this.loading && (this.selected !== null || this.cloudSel !== null) });
  }

  /** @param {string} id */
  async loadCloud(id) {
    const c = this.cloud.saves?.find((x) => x.id === id);
    if (!c || !this.cloud.net || this.loading) return;
    this.loading = true;
    this.needsBuild = true;
    try {
      const { loadCloudSave } = await import('../net/cloudSaves.js');
      const state = await loadCloudSave(this.cloud.net, id);
      this.session?.loadGame(state, null);
    } catch (e) {
      this.error = e?.code ? S.cloud.errors[e.code] ?? S.cloud.errors.failed : S.cloud.loadFailed(c.name, e?.message ?? '');
    } finally {
      this.loading = false;
      this.needsBuild = true;
    }
  }

  toMenu() {
    this.session.quitToMenu();
  }

  // not `load`: that name is the scene's Phaser loader
  loadSelected() {
    if (this.cloudSel !== null) { this.loadCloud(this.cloudSel); return; }
    try {
      const state = loadSlot(this.selected);
      if (!state) return;
      this.session.loadGame(state, this.selected);
    } catch (e) {
      this.error = S.menu.loadFailed(this.selected, e.message);
      this.needsBuild = true;
    }
  }
}
