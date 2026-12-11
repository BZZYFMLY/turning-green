// Lobby of a multiplayer room (spec/new-game.md#többjátékos-fül, plan C 5.): the room code to send to the others,
// the players who joined, and START GAME for the creator. When the creator starts, every browser in the room opens
// the game at once (the room's meta turns to 'running' with the player order and the start time on the server).
// LEAVE (or Esc) leaves the lobby and goes back to the new game screen; the creator's LEAVE closes the room, and the
// others are sent back with a message. Closing the browser tab does the same (onDisconnect). The creator can switch
// the room between public (in the list of open rooms) and private (code only).
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { copyText } from '../ui/domInput.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { PLAYER_COLORS } from '../config/players.js';
import { useEmulator } from '../net/config.js';
import { MAX_PLAYERS } from '../sim/simulation.js';
import { watchRoom, leaveRoom, startRoom, playerOrder, leaveOnDisconnect, setVisibility } from '../net/rooms.js';
import { rosterColors } from '../ui/players.js';
import { drawAvatar } from '../ui/avatar.js';
import { setPresence } from '../net/connection.js';
import { openInvitePicker } from '../ui/invitePicker.js';
import { ChatView } from '../ui/chatView.js';

/** The buttons on the right (public/private, invite a friend, start) share one column and width. */
const BTN_W = 240;

const css = (c) => `#${c.toString(16).padStart(6, '0')}`;

export class LobbyScene extends Phaser.Scene {
  constructor() { super('Lobby'); }

  /** @param {{ conn: import('../net/connection.js').Connection, code: string }} data */
  init(data) {
    this.conn = data.conn;
    this.code = data.code;
  }

  create() {
    this.ui = new Ui(this);
    this.meta = null;
    this.players = null;
    this.error = '';
    this.starting = false;
    this.entering = false;
    this.startWrite = null;
    this.left = false;
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    /** the INVITE FRIENDS window */
    this.picker = null;
    this.input.keyboard.on('keydown-ESC', () => (this.picker ? this.picker.close() : this.leave()));
    this.offRoom = watchRoom(this.conn, this.code, (meta, players) => this.onRoom(meta, players));
    /** cancels the leave-on-disconnect (set once the creator is known) */
    this.offDisconnect = null;
    setPresence('lobby');   // the friends see it (spec/multiplayer.md#közösség)
    // The room chat: the same conversation goes on in the game.
    this.chat = new ChatView(this, this.conn, this.code, {
      depth: 5, me: this.conn.uid,
      avatar: (uid) => {
        const order = playerOrder(this.meta, this.players);
        const k = rosterColors(order, this.players).get(uid);
        return { color: PLAYER_COLORS[k ?? 0], photo: this.players?.[uid]?.photo ?? null };
      },
      onError: (text) => { this.error = text; this.needsBuild = true; this.time.delayedCall(2500, () => { if (this.error === text) { this.error = ''; this.needsBuild = true; } }); },
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      setPresence('online');
      this.chat.destroy();
      this.offRoom();
      this.offDisconnect?.();
      this.offLang();
      this.scale.off('resize', this.onResize);
    });
  }

  update() {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
    this.chat.cover(!!this.picker);   // the INVITE FRIENDS window covers it
  }

  onRoom(meta, players) {
    if (this.left) return;
    this.meta = meta;
    this.players = players;
    this.picker?.refresh();   // who is in the room now
    // The creator deleted the room (or closed it, before rooms were deleted): back to the tab with a notice.
    if (!meta || meta.state === 'closed') {
      if (meta?.creator === this.conn.uid) return;
      this.left = true;
      this.scene.start('NewGame', { tab: 'multi', notice: S.lobby.closed });
      return;
    }
    if (meta.state === 'running') { this.enterGame(); return; }
    this.offDisconnect ??= leaveOnDisconnect(this.conn, this.code, meta.creator === this.conn.uid, meta.slot);
    this.needsBuild = true;
  }

  /**
   * The game started: opens it with the room's settings as the server stored them. The creator's own browser first
   * shows its start write with a local estimate of the server time; every browser must use the server's value, so
   * the creator waits for the server's answer and everyone reads the meta from the server.
   */
  enterGame() {
    if (this.entering) return;
    this.entering = true;
    const { D, db } = this.conn;
    (this.startWrite ?? Promise.resolve())
      .then(() => Promise.all([D.get(D.ref(db, `rooms/${this.code}/meta`)), D.get(D.ref(db, `rooms/${this.code}/players`))]))
      .then(([snap, playersSnap]) => {
        const meta = snap.val();
        if (this.left || !this.sys.isActive()) return;
        if (!meta || typeof meta.startAt !== 'number' || !Array.isArray(meta.order)) { this.entering = false; return; }
        if (!meta.order.includes(this.conn.uid)) { this.error = S.lobby.notIn; this.needsBuild = true; return; }
        this.left = true;
        this.offDisconnect?.();   // in the game the company keeps running: closing the tab no longer leaves the room
        this.offDisconnect = null;
        this.scene.start('Game', { net: { conn: this.conn, code: this.code, seed: meta.seed, order: meta.order, startAt: meta.startAt, roster: playersSnap.val() } });
      })
      .catch(() => { this.entering = false; });
  }

  get isCreator() { return this.meta?.creator === this.conn.uid; }

  build() {
    const ui = this.ui;
    const L = S.lobby;
    ui.clear();
    const W = this.scale.width, H = this.scale.height;
    gridBackground(ui, W, H);
    const left = Math.max(32, Math.round(W * 0.08));
    // The room chat takes a column on the right.
    const chatW = Math.min(300, Math.max(240, Math.round(W * 0.2)));
    const contentW = Math.min(W - left * 2 - chatW - 40, 680);
    const right = left + contentW;
    const chatX = right + 40, chatTop = Math.max(40, Math.round(H * 0.08)) + 90;
    const chatBottom = H - Math.max(32, Math.round(H * 0.06));
    ui.rect(chatX - 12, chatTop - 40, chatW + 24, chatBottom - chatTop + 52, T.navy, 0.85, { radius: 10 });
    ui.text(chatX, chatTop - 30, S.chat.title, { size: 15, bold: true, color: T.c.accent });

    let y = Math.max(40, Math.round(H * 0.08));
    ui.text(left, y, L.title, { size: 44, bold: true, color: T.c.accent });
    y += 90;

    // Room code, large, with a copy button.
    ui.text(left, y, L.code, { size: 15, bold: true, color: T.c.accent });
    y += 28;
    const codeText = ui.text(left, y, this.code, { size: 40, bold: true, color: T.c.text });
    const copy = ui.button(Math.round(left + codeText.width + 20), y + 4, 130, 40, L.copy, () => {
      copyText(this.code).then((ok) => {
        if (!ok || !copy.label.scene) return;
        copy.setLabel(L.copied);
        this.time.delayedCall(1200, () => { if (copy.label.scene) copy.setLabel(L.copy); });
      });
    }, { style: 'outline', size: 14 });
    y += 60;
    if (this.meta) ui.text(left, y, S.seedInfo(this.meta.seed), { size: 14, color: T.c.dim });
    y += 30;
    // Public (listed) or private (code only); the creator switches it.
    const isPublic = this.meta?.visibility === 'public';
    const vis = ui.text(left, y, isPublic ? L.public : L.private, { size: 14, bold: true, color: isPublic ? T.c.accent : T.c.text });
    if (this.isCreator && this.meta?.state === 'lobby') {
      ui.button(right - BTN_W, y - 8, BTN_W, 32, isPublic ? L.makePrivate : L.makePublic, () => this.toggleVisibility(), { style: 'outline', size: 12, enabled: !this.switching });
    }
    y += 32;
    ui.text(left, y, L.hint, { size: 13, color: T.c.dim, wrap: contentW });
    y += 44;

    // Players in the game's order: colour, name, creator / you.
    const order = playerOrder(this.meta, this.players);
    const colors = rosterColors(order, this.players);
    const g = ui.graphics();
    g.lineStyle(2, T.accent, 1);
    g.lineBetween(left, y, right, y);
    y += 24;
    ui.text(left, y, L.players(order.length, MAX_PLAYERS), { size: 15, bold: true, color: T.c.accent });
    // Any player of the room invites friends while it is in the lobby and has room.
    if (this.meta?.state === 'lobby' && order.length < MAX_PLAYERS && !this.left) {
      ui.button(right - BTN_W, y - 10, BTN_W, 40, S.invites.inviteFriend, () => this.openInvites(), { style: 'outline', size: 14 });
    }
    y += 36;
    order.forEach((id, k) => {
      const color = PLAYER_COLORS[colors.get(id) ?? k % PLAYER_COLORS.length];
      drawAvatar(ui, left + 11, y + 11, 13, color, this.players?.[id]?.photo);
      const tags = [id === this.meta?.creator ? L.creator : '', id === this.conn.uid ? S.players.you : ''].filter(Boolean);
      const name = this.players?.[id]?.name ?? S.players.name(k + 1);
      ui.text(left + 34, y, `${name}${tags.length ? `  (${tags.join(', ')})` : ''}`, { size: 18, bold: id === this.conn.uid, color: css(color) });
      y += 34;
    });
    y += 20;

    if (this.error) ui.text(left, y, this.error, { size: 15, color: T.c.bad, wrap: contentW });
    else if (this.meta && !this.isCreator) ui.text(left, y, L.waiting, { size: 15, color: T.c.dim });
    if (this.isCreator && !this.error) {
      ui.button(right - BTN_W, y - 8, BTN_W, 50, `${L.start}  >`, () => this.start(), { style: 'filled', size: 18, enabled: !this.starting && order.length >= 1 });
    }

    ui.button(left, H - Math.max(32, Math.round(H * 0.06)) - 50, 180, 50, L.leave, () => this.leave(), { style: 'outline', size: 18 });
    this.chat.layout({ x: chatX, y: chatTop, w: chatW, h: chatBottom - chatTop });
  }

  openInvites() {
    if (this.picker) return;
    this.picker = openInvitePicker(this, this.conn, this.code, {
      inRoom: () => new Set(Object.keys(this.players ?? {})),
      onClose: () => { this.picker = null; },
    });
  }

  start() {
    if (!this.isCreator || this.starting) return;
    this.starting = true;
    this.needsBuild = true;
    this.startWrite = startRoom(this.conn, this.code, playerOrder(this.meta, this.players));
    this.startWrite.catch((e) => {
      this.starting = false;
      this.error = S.newGameScreen.errors.offline(e?.message ?? e, useEmulator);
      this.needsBuild = true;
    });
  }

  toggleVisibility() {
    if (!this.isCreator || this.switching || !this.meta) return;
    this.switching = true;
    this.needsBuild = true;
    setVisibility(this.conn, this.code, this.meta.visibility === 'public' ? 'private' : 'public', this.meta.seed)
      .catch((e) => { this.error = S.newGameScreen.errors.offline(e?.message ?? e, useEmulator); })
      .finally(() => { this.switching = false; this.needsBuild = true; });
  }

  /** Leaves the room for the new game screen. @param {Record<string, any>} [next] its data (an invite: the room to join) */
  leave(next = { tab: 'multi' }) {
    if (this.left) return;
    this.left = true;
    this.offDisconnect?.();
    this.offDisconnect = null;
    if (this.meta?.state === 'lobby') leaveRoom(this.conn, this.code, this.isCreator, this.meta.slot);
    this.scene.start('NewGame', next);
  }
}
