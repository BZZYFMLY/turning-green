// Room invites received (spec/new-game.md#lobby): runs on top of every screen while the player is signed in.
// A friend's invite shows a window with the friend, the room code, ACCEPT and DECLINE. ACCEPT leaves the current
// screen (a running game too: quit to the menu; a lobby: leave the room) and joins the room on the new game screen,
// which then opens its lobby. DECLINE removes the invite and closes the window.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { drawAvatar } from '../ui/avatar.js';
import { PLAYER_COLORS } from '../config/players.js';
import { watchAccount, connect } from '../net/connection.js';
import { watchInvites, removeInvite } from '../net/invites.js';
import { starHandle } from '../net/profanity.js';

export class InviteScene extends Phaser.Scene {
  constructor() { super('Invite'); }

  create() {
    this.ui = new Ui(this);
    /** @type {import('../net/connection.js').Connection | null} */
    this.net = null;
    /** @type {import('../net/invites.js').Invite[]} */
    this.invites = [];
    /** @type {Map<string, any>} the inviters' profiles */
    this.profiles = new Map();
    this.uid = null;
    this.offInvites = null;
    this.busy = false;
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.offAccount = watchAccount((a) => {
      if (a.uid === this.uid) return;
      this.uid = a.uid;
      this.offInvites?.();
      this.offInvites = null;
      this.net = null;
      this.invites = [];
      this.needsBuild = true;
      if (!a.uid) return;
      const uid = a.uid;
      connect().then((net) => {
        if (this.uid !== uid) return;
        this.net = net;
        this.offInvites = watchInvites(net, (list) => { this.invites = list; this.loadProfiles(); this.needsBuild = true; });
      }).catch(() => {});
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offAccount();
      this.offInvites?.();
      this.offLang();
      this.scale.off('resize', this.onResize);
      showDomFields(true);
    });
  }

  /** Reads the profile (name, colour, picture) of every inviter once. */
  loadProfiles() {
    const net = this.net;
    if (!net) return;
    for (const inv of this.invites) {
      if (this.profiles.has(inv.from)) continue;
      this.profiles.set(inv.from, null);
      net.D.get(net.D.ref(net.db, `profiles/${inv.from}`)).then((s) => { this.profiles.set(inv.from, s.val()); this.needsBuild = true; }).catch(() => {});
    }
  }

  update() {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
    if (this.invites.length) showDomFields(false);   // a screen below may have rebuilt its fields meanwhile
  }

  /** The scene the player is on (the game, the lobby, a menu). */
  current() {
    const keys = this.game.scene.getScenes(true).map((s) => s.scene.key);
    return { inGame: keys.includes('Game'), inLobby: keys.includes('Lobby'), keys };
  }

  build() {
    const ui = this.ui;
    ui.clear();
    const inv = this.invites[0];
    // Text fields of the screen below would float over the window: hidden while it is open.
    showDomFields(!inv);
    if (!inv) return;
    this.scene.bringToTop();
    const I = S.invites;
    const p = this.profiles.get(inv.from);
    const handle = p?.name ? starHandle(`${p.name}#${p.tag}`) : '…';
    const color = PLAYER_COLORS[p?.color] ?? PLAYER_COLORS[0];
    const { inGame } = this.current();
    const game = inGame ? /** @type {any} */ (this.scene.get('Game')) : null;
    const warn = game?.session ? (game.session.net ? I.leaveMulti : I.leaveGame) : '';
    const m = ui.modal(560, warn ? 300 : 260, { title: I.title, dim: 0.5 });
    drawAvatar(ui, m.x + 46, m.y + 96, 20, color, p?.photo);
    ui.text(m.x + 80, m.y + 80, I.from(handle), { size: 17, bold: true, wrap: m.w - 104 });
    ui.text(m.x + 80, m.y + 108, I.room(inv.code), { size: 14, color: T.c.dim });
    if (warn) ui.text(m.x + 24, m.y + 150, warn, { size: 13, color: T.c.warn, wrap: m.w - 48 });
    const bw = (m.w - 64) / 2, by = m.y + m.h - 68;
    ui.button(m.x + 24, by, bw, 46, I.decline, () => this.decline(inv), { style: 'outline', size: 16, enabled: !this.busy });
    ui.button(m.x + 40 + bw, by, bw, 46, I.accept, () => this.accept(inv), { style: 'filled', size: 16, enabled: !this.busy });
  }

  /** @param {import('../net/invites.js').Invite} inv */
  decline(inv) {
    if (!this.net) return;
    this.invites = this.invites.filter((x) => x !== inv);
    this.needsBuild = true;
    removeInvite(this.net, inv.from).catch(() => {});
  }

  /** @param {import('../net/invites.js').Invite} inv */
  accept(inv) {
    if (!this.net || this.busy) return;
    this.busy = true;
    this.invites = this.invites.filter((x) => x !== inv);
    this.needsBuild = true;
    removeInvite(this.net, inv.from).catch(() => {});
    const go = () => {
      this.busy = false;
      const mgr = this.game.scene;
      for (const s of mgr.getScenes(true)) if (s.scene.key !== 'Invite') mgr.stop(s.scene.key);
      mgr.start('NewGame', { tab: 'multi', joinCode: inv.code });
      this.scene.bringToTop();
    };
    const { inGame, inLobby } = this.current();
    if (inLobby) {
      const lobby = /** @type {any} */ (this.scene.get('Lobby'));
      if (lobby.code === inv.code) { this.busy = false; return; }   // already in that room
      lobby.leave({ tab: 'multi', joinCode: inv.code });
      this.busy = false;
      return;
    }
    const game = inGame ? /** @type {any} */ (this.scene.get('Game')) : null;
    if (game?.session) {
      game.session.quitToMenu();
      this.time.delayedCall(150, go);
      return;
    }
    go();
  }
}

/** Shows or hides the screen's text fields (DOM, above the canvas). @param {boolean} on */
function showDomFields(on) {
  for (const el of document.querySelectorAll('#ui-layer > input')) /** @type {HTMLElement} */ (el).style.visibility = on ? '' : 'hidden';
}
