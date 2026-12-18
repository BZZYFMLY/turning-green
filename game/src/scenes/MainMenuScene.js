// Main menu (spec/main-menu.md): title, then NEW GAME / SETTINGS / TUTORIAL / WIKI under each other. NEW GAME opens the new game screen
// (NewGameScene), which also holds the save cards and CONTINUE (spec/new-game.md#mentések).
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { buildSettings, settingsHeight, settingsRowFor } from '../ui/SettingsPanel.js';
import { S } from '../strings.js';
import { randomSeed } from '../state/seed.js';
import { settings } from '../state/settingsStore.js';
import { firebaseConfigured } from '../net/config.js';
import { watchAccount, accountState } from '../net/connection.js';
import { drawAccountCorner, signInMessage, signOutQuietly } from '../ui/accountCorner.js';
import { openFriends } from '../ui/friendsDialog.js';
import { followFriends } from '../net/friends.js';
import { crazyGamesBuild } from '../platform/crazyGames.js';
import { startGame } from './MapLoadScene.js';

export class MainMenuScene extends Phaser.Scene {
  constructor() { super('MainMenu'); }

  create() {
    this.ui = new Ui(this);
    this.modalUi = new Ui(this, 500);
    this.settingsOpen = false;
    this.arrowTween = null;
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    // The Google account in the top right corner, as on the new game screen (only when Firebase is set).
    this.account = accountState();
    this.authBusy = false;
    this.authError = '';
    // Invites from friends show on top of every screen (InviteScene), from here on.
    if (firebaseConfigured() && !this.scene.isActive('Invite')) this.scene.launch('Invite');
    this.offAccount = firebaseConfigured() ? watchAccount((a) => { this.account = a; this.needsBuild = true; }) : null;
    // The friend requests waiting, for the FRIENDS button; the FRIENDS window.
    this.requests = 0;
    this.friendsDlg = null;
    this.offFriends = firebaseConfigured() ? followFriends((v) => {
      const n = crazyGamesBuild ? 0 : v.data?.requests.length ?? 0;
      if (n !== this.requests) { this.requests = n; this.needsBuild = true; }
    }) : null;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.offLang(); this.offAccount?.(); this.offFriends?.(); this.scale.off('resize', this.onResize); });
    this.input.keyboard.on('keydown-ESC', () => { if (this.friendsDlg) { this.friendsDlg.close(); return; } if (this.settingsOpen) { this.settingsOpen = false; this.needsBuild = true; } });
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
    const titleSize = Math.max(56, Math.min(120, Math.round(H * 0.12)));
    // Title, then the buttons under each other (QUICK PLAY, NEW GAME, SETTINGS, TUTORIAL, WIKI), the whole block centred
    // vertically.
    const btnH = 52, gap = 12, items = 5;
    const blockH = Math.round(titleSize * 2.05) + 40 + items * btnH + (items - 1) * gap;
    const titleY = Math.max(24, Math.round((H - blockH) / 2));
    ui.text(left, titleY, S.title[0], { size: titleSize, bold: true, color: T.c.accent });
    ui.text(left, Math.round(titleY + titleSize * 1.05), S.title[1], { size: titleSize, bold: true, color: T.c.accent });

    let by = Math.round(titleY + titleSize * 2.05) + 40;
    // Every button as wide as the widest label; labels left-aligned so the column reads as a list.
    const labels = [S.quickPlay, S.newGame, `⚙  ${S.settings}`, `?  ${S.tutorialNav}`, `☰  ${S.wiki}`];
    const probe = this.add.text(0, 0, '', { fontFamily: T.font, fontSize: `${T.f.lg}px`, fontStyle: 'bold' });
    const bw = Math.max(240, ...labels.map((l) => { probe.setText(l); return Math.ceil(probe.width) + 80; }));   // room for the arrow
    probe.destroy();
    const leftLabel = (btn) => btn.label.setX(left + 24 + btn.label.width / 2);

    // QUICK PLAY (spec/main-menu.md#gombok): a single-player game on a random seed at once. Filled with the title
    // colour, small arrow that animates on hover.
    const ng = ui.button(left, by, bw, btnH, labels[0], () => startGame(this, { state: null, slot: null, seed: randomSeed() }), { style: 'filled', size: T.f.lg });
    leftLabel(ng);
    const arrowX = left + 24 + ng.label.width + 22;
    const arrow = ui.text(arrowX, by + btnH / 2, '>', { size: T.f.xxl, bold: true, color: T.c.dark, origin: [0.5, 0.5] });
    // One looping tween at a time; a rebuild (resize, language) while hovering stops it with the old arrow.
    const stopArrow = () => { this.arrowTween?.stop(); this.arrowTween = null; };
    stopArrow();
    ng.zone.on('pointerover', () => { stopArrow(); this.arrowTween = this.tweens.add({ targets: arrow, x: arrowX + 12, duration: 260, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }); });
    ng.zone.on('pointerout', () => { stopArrow(); arrow.setX(arrowX); });

    // NEW GAME (seed, single / multiplayer, saves) under it, outlined.
    by += btnH + gap;
    leftLabel(ui.button(left, by, bw, btnH, labels[1], () => this.scene.start('NewGame'), { style: 'outline', size: T.f.lg }));

    const actions = [
      () => { this.settingsOpen = true; this.needsBuild = true; },
      () => this.scene.start('Tutorial'),
      () => this.scene.start('Wiki'),
    ];
    actions.forEach((onClick, k) => {
      by += btnH + gap;
      leftLabel(ui.button(left, by, bw, btnH, labels[k + 2], onClick, { style: 'plain', size: T.f.lg }));
    });

    if (firebaseConfigured()) {
      drawAccountCorner(ui, W - left, Math.max(24, Math.round(H * 0.05)), {
        account: this.account, busy: this.authBusy, error: this.authError,
        onSignIn: () => this.signIn(), onGuest: () => this.signIn(true), onSignOut: () => signOutQuietly(),
        // The name window is on the new game screen; it opens there by itself while the name is missing.
        onProfile: () => this.scene.start('NewGame', { tab: 'multi', editProfile: true }),
        // A guest has no friends (spec/multiplayer.md#áttekintés).
        requests: this.requests, onFriends: this.account.guest ? null : () => this.openFriends(),
      });
    }

    // The privacy notice (not blocking): a line at the bottom, the link opens privacy.html in a new tab.
    const py = H - Math.max(16, Math.round(H * 0.03)) - 18;
    // Bottom right, beside the button column (on a low window the column reaches the bottom).
    const link = ui.text(W - left, py, `${S.privacy.link} ↗`, { size: T.f.s, bold: true, color: T.c.accent });
    link.setX(W - left - link.width);
    const note = ui.text(link.x - 10, py, S.privacy.note, { size: T.f.s, color: T.c.dim });
    note.setX(link.x - 10 - note.width);
    ui.zone(link.x, link.y, link.width, link.height).on('pointerup', () => window.open('./privacy.html', '_blank', 'noopener'));
    // The version (scripts/appVersion.mjs: the patch grows with every merge into main), above the privacy line.
    // (written as import.meta.env: the dev server fills in only that exact form, `(import.meta).env` stayed empty there)
    const version = /** @type {any} */ (import.meta.env)?.VITE_APP_VERSION;
    if (version) ui.text(W - left, py - 20, `v${version}`, { size: T.f.xs, color: T.c.dim, origin: [1, 0] });

    if (this.settingsOpen) this.buildSettingsModal();
  }

  openFriends() {
    if (this.friendsDlg) return;
    this.friendsDlg = openFriends(this, { onClose: () => { this.friendsDlg = null; } });
  }

  /** @param {boolean} [guest] PLAY AS GUEST */
  async signIn(guest = false) {
    if (this.authBusy) return;
    this.authBusy = true;
    this.authError = '';
    this.needsBuild = true;
    const error = await signInMessage(guest);
    if (this.sys.isActive()) this.authError = error;
    this.authBusy = false;
    this.needsBuild = true;
  }

  buildSettingsModal() {
    const ui = this.modalUi;
    const rowH = settingsRowFor(this.scale.height);
    const m = ui.modal(620, settingsHeight(rowH) + 100, { title: S.settings });
    ui.button(m.x + m.w - 46, m.y + 14, 32, 32, 'X', () => { this.settingsOpen = false; this.needsBuild = true; }, { style: 'plain', size: T.f.lg });
    buildSettings(ui, m.x + 28, m.y + 70, m.w - 56, { rowH });
  }
}
