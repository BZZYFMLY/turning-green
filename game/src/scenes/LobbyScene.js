// Lobby of a multiplayer room (spec/new-game.md#többjátékos-fül, plan C 5.): the room code to send to the others,
// the players who joined, and START GAME for the creator. When the creator starts, every browser in the room opens
// the game at once (the room's meta turns to 'running' with the player order and the start time on the server).
// LEAVE (or Esc) leaves the lobby and goes back to the new game screen; the creator's LEAVE closes the room, and the
// others are sent back with a message. Closing the browser tab does the same (onDisconnect). The creator can switch
// the room between public (in the list of open rooms) and private (code only) and remove a player. The others say READY; START needs 2 players and everyone READY (spec/new-game.md#lobby).
// A full lobby can be watched (spec/multiplayer.md#nézőmód, 2026-12-17): the spectator sees the players and reads the
// chat, writes nothing and takes no seat; JOIN AS PLAYER when a seat frees up; at START it watches the game.
// The room's map (its seed and world size) is prepared here, while the players wait (plans/done/terrain-integration-plan.md
// 4.): READY and START wait for it, so at START every browser has it and the game opens at once.
import Phaser from 'phaser';
import { Ui, T, clipText } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { copyText } from '../ui/domInput.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { PLAYER_COLORS } from '../config/players.js';
import { useEmulator } from '../net/config.js';
import {
  watchRoom, leaveRoom, startRoom, playerOrder, leaveOnDisconnect, setVisibility, roomSize, setReady, isReady,
  kickPlayer, canStart, roomLink, MIN_PLAYERS,
} from '../net/rooms.js';
import { rosterColors } from '../ui/players.js';
import { drawAvatar } from '../ui/avatar.js';
import { setPresence } from '../net/connection.js';
import { openInvitePicker } from '../ui/invitePicker.js';
import { ChatView, UNKNOWN_SENDER_COLOR } from '../ui/chatView.js';
import { reportRoom, reportLeftRoom } from '../platform/crazyGames.js';
import { starProfanity, starHandle } from '../net/profanity.js';
import { startGame } from './MapLoadScene.js';
import { prepareMap } from '../map/prepareMap.js';

/** The buttons on the right (public/private, invite a friend, start) share one column and width. */
const BTN_W = 240;

const css = (c) => `#${c.toString(16).padStart(6, '0')}`;

export class LobbyScene extends Phaser.Scene {
  constructor() { super('Lobby'); }

  /** @param {{ conn: import('../net/connection.js').Connection, code: string, watching?: boolean }} data */
  init(data) {
    this.conn = data.conn;
    this.code = data.code;
    /** a spectator of a full lobby (not one of its players) */
    this.watching = !!data.watching;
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
    /** the map being prepared ("seed:size"), whether it is ready, its progress (0..1) and its error */
    this.mapFor = null;
    this.mapReady = false;
    this.mapValue = 0;
    this.mapError = '';
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    /** the INVITE FRIENDS window */
    this.picker = null;
    this.input.keyboard.on('keydown-ESC', () => (this.picker ? this.picker.close() : this.leave()));
    this.offRoom = watchRoom(this.conn, this.code, (meta, players) => this.onRoom(meta, players));
    /** cancels the leave-on-disconnect (set once the creator is known) */
    this.offDisconnect = null;
    if (!this.watching) setPresence('lobby');   // the friends see it (spec/multiplayer.md#közösség)
    // The room chat: the same conversation goes on in the game.
    this.chat = new ChatView(this, this.conn, this.code, {
      depth: 5, me: this.conn.uid, readOnly: this.watching,
      avatar: (uid) => {
        if (!this.players?.[uid]) return { color: UNKNOWN_SENDER_COLOR, photo: null };   // left or was kicked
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
      reportLeftRoom();
      this.scene.start('NewGame', { tab: 'multi', notice: S.lobby.closed });
      return;
    }
    if (meta.state === 'running') { this.enterGame(); return; }
    this.prepare(meta);
    if (this.watching) { this.needsBuild = true; return; }
    // The creator removed this player: back to the tab with a notice.
    if (meta.state === 'lobby' && !players?.[this.conn.uid] && meta.creator !== this.conn.uid) {
      this.left = true;
      this.offDisconnect?.();
      this.offDisconnect = null;
      reportLeftRoom();
      this.scene.start('NewGame', { tab: 'multi', notice: S.lobby.kicked });
      return;
    }
    this.offDisconnect ??= leaveOnDisconnect(this.conn, this.code, meta.creator === this.conn.uid, meta.slot);
    // CrazyGames' Join / Invite: friends may join while a seat is free.
    reportRoom(this.code, Object.keys(players ?? {}).length < roomSize(meta));
    this.needsBuild = true;
  }

  /** Prepares the room's map (again when the creator changes the seed or the size). @param {any} meta */
  prepare(meta) {
    const key = `${meta.seed}:${meta.worldSize}`;
    if (key === this.mapFor) return;
    this.mapFor = key;
    this.mapReady = false;
    this.mapValue = 0;
    this.mapError = '';
    let shown = -1;
    prepareMap(meta.seed, meta.worldSize, (p) => {
      if (this.mapFor !== key || !this.sys.isActive()) return;
      this.mapValue = p.phase === 'roads' ? 0.05 + 0.85 * (p.done / Math.max(1, p.total)) : p.phase === 'world' ? 0.95 : 0.03;
      const pct = Math.floor(this.mapValue * 100);
      if (pct !== shown) { shown = pct; this.needsBuild = true; }
    }).then(() => {
      if (this.mapFor !== key) return;
      this.mapReady = true;
      this.needsBuild = true;
    }, (e) => {
      console.error(e);
      if (this.mapFor !== key) return;
      this.mapError = S.mapLoad.failed(e?.message ?? String(e));
      this.needsBuild = true;
    });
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
        this.left = true;
        this.offDisconnect?.();   // in the game the company keeps running: closing the tab no longer leaves the room
        this.offDisconnect = null;
        // Not one of the game's players (a spectator of the lobby, or left out): watches the game.
        const spectator = !meta.order.includes(this.conn.uid);
        startGame(this, { net: { conn: this.conn, code: this.code, seed: meta.seed, worldSize: meta.worldSize, order: meta.order, startAt: meta.startAt, roster: playersSnap.val(), spectator } });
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
    ui.text(chatX, chatTop - 30, S.chat.title, { size: T.f.ml, bold: true, color: T.c.accent });

    // A low window (plans/done/responsive-ui-plan.md): smaller title and code, seed and visibility on one line,
    // players in two columns, LEAVE and START/READY on one bottom row.
    const compact = H < 700;
    const bottomY = H - Math.max(32, Math.round(H * 0.06)) - 50;
    let y = Math.max(40, Math.round(H * 0.08));
    const title = ui.text(left, y, this.meta?.name ? starProfanity(this.meta.name) : L.title, { size: compact ? T.f.h2 : T.f.display, bold: true, color: T.c.accent });
    if (title.width > contentW) title.setScale(contentW / title.width);
    y += compact ? 54 : 78;
    const lobby = this.meta?.state === 'lobby' && !this.left;
    const player = lobby && !this.watching;

    // Room code, large, with COPY, COPY LINK and E-MAIL.
    ui.text(left, y, L.code, { size: T.f.ml, bold: true, color: T.c.accent });
    y += compact ? 24 : 28;
    const codeText = ui.text(left, y, this.code, { size: compact ? T.f.h2 : T.f.display, bold: true, color: T.c.text });
    let bx = Math.round(left + codeText.width + 20);
    const by = compact ? y : y + 4;
    const copyBtn = (w, label, text) => {
      const b = ui.button(bx, by, w, 40, label, () => {
        copyText(text()).then((ok) => {
          if (!ok || !b.label.scene) return;
          b.setLabel(L.copied);
          this.time.delayedCall(1200, () => { if (b.label.scene) b.setLabel(label); });
        });
      }, { style: 'outline', size: T.f.sm });
      bx += w + 8;
    };
    copyBtn(110, L.copy, () => this.code);
    copyBtn(160, L.copyLink, () => roomLink(this.code));
    ui.button(bx, by, 90, 40, L.email, () => this.email(), { style: 'outline', size: T.f.sm });
    y += compact ? 50 : 60;

    // The seed (set when the room was created).
    const seed = this.meta ? ui.text(left, y, `${S.seedInfo(this.meta.seed)}  ·  ${S.worldSizes[this.meta.worldSize] ?? this.meta.worldSize}`, { size: T.f.m, color: T.c.dim }) : null;
    if (!compact) y += 30;
    // Public (listed) or private (code only); the creator switches it.
    const isPublic = this.meta?.visibility === 'public';
    const visX = compact && seed ? Math.round(left + seed.width + 28) : left;
    const vis = ui.text(visX, y, isPublic ? L.public : L.private, { size: T.f.m, bold: true, color: isPublic ? T.c.accent : T.c.text });
    clipText(vis, (this.isCreator && player ? right - BTN_W - 12 : right) - visX);
    if (this.isCreator && player) {
      ui.button(right - BTN_W, y - 8, BTN_W, 32, isPublic ? L.makePrivate : L.makePublic, () => this.toggleVisibility(), { style: 'outline', size: T.f.s, enabled: !this.switching });
    }
    y += 32;
    ui.text(left, y, L.hint, { size: T.f.sm, color: T.c.dim, wrap: contentW });
    y += compact ? 40 : 44;

    // Players in the game's order: colour, name, creator / you, READY or WAITING; the creator can remove the others.
    const order = playerOrder(this.meta, this.players);
    const colors = rosterColors(order, this.players);
    const size = roomSize(this.meta);
    const g = ui.graphics();
    g.lineStyle(2, T.accent, 1);
    g.lineBetween(left, y, right, y);
    y += compact ? 18 : 24;
    ui.text(left, y, L.players(order.length, size), { size: T.f.ml, bold: true, color: T.c.accent });
    // Any player of the room invites friends while it is in the lobby and has room (not a guest: no friends).
    if (player && order.length < size && !this.conn.guest) {
      ui.button(right - BTN_W, y - 10, BTN_W, 40, S.invites.inviteFriend, () => this.openInvites(), { style: 'outline', size: T.f.m });
    }
    y += compact ? 30 : 36;
    // Over 4 players on a low window: two columns.
    // Two columns also when one would run into the bottom row (8 players on a medium window).
    const rowH = compact ? 28 : 34;
    const oneColFits = y + order.length * rowH + 20 + 50 <= bottomY;
    const cols = order.length > 4 && (compact || !oneColFits) ? 2 : 1, perCol = Math.ceil(order.length / cols);
    const colW = cols === 2 ? (contentW - 20) / 2 : contentW;
    order.forEach((id, k) => {
      const cx = left + Math.floor(k / perCol) * (colW + 20), rr = cx + colW;
      const ry = y + (k % perCol) * rowH;
      const color = PLAYER_COLORS[colors.get(id) ?? k % PLAYER_COLORS.length];
      drawAvatar(ui, cx + 11, ry + 11, 13, color, this.players?.[id]?.photo);
      const tags = [id === this.meta?.creator ? L.creator : '', id === this.conn.uid ? S.players.you : ''].filter(Boolean);
      const name = typeof this.players?.[id]?.name === 'string' ? starHandle(this.players[id].name) : S.players.name(k + 1);
      const kick = this.isCreator && player && id !== this.meta?.creator;
      const nameT = ui.text(cx + 34, ry, `${name}${tags.length ? `  (${tags.join(', ')})` : ''}`, { size: compact ? T.f.l : T.f.lg, bold: id === this.conn.uid, color: css(color) });
      if (id !== this.meta?.creator) {
        const ready = isReady(this.meta, this.players?.[id]);
        const sx = kick ? rr - 110 : rr;
        const st = ui.text(sx, ry + 11, ready ? L.isReady : L.isWaiting, { size: T.f.m, bold: true, color: ready ? T.c.good : T.c.dim }).setOrigin(1, 0.5);
        clipText(nameT, sx - st.width - 12 - nameT.x);
        if (kick) ui.button(rr - 96, ry - (compact ? 2 : 4), 96, compact ? 25 : 30, L.kick, () => this.kick(id), { style: 'outline', size: T.f.xs });
      } else clipText(nameT, rr - nameT.x);
    });
    y += perCol * rowH + 20;
    // The bottom row with LEAVE when there is no room above it: the status text between LEAVE and the button.
    const footer = compact || y + 50 > bottomY - 10;
    const statusX = footer ? left + 200 : left, statusW = footer ? contentW - BTN_W - 220 : contentW - BTN_W - 20;
    if (footer) y = Math.max(y, bottomY + 8);

    // START for the creator (2 players, everyone READY); READY for the others.
    const startable = canStart(this.meta, this.players) && this.mapReady;
    const status = { size: footer ? T.f.sm : T.f.ml, wrap: statusW };
    if (this.error) ui.text(statusX, y, this.error, { ...status, color: T.c.bad });
    else if (this.mapError) ui.text(statusX, y, this.mapError, { ...status, color: T.c.bad });
    else if (this.meta && !this.mapReady) ui.text(statusX, y, L.preparing(Math.floor(this.mapValue * 100)), { ...status, color: T.c.dim });
    else if (this.watching) ui.text(statusX, y, L.watching, { ...status, color: T.c.dim });
    else if (this.isCreator && !startable) ui.text(statusX, y, order.length < MIN_PLAYERS ? L.needTwo : L.needReady, { ...status, color: T.c.dim });
    else if (this.meta && !this.isCreator) ui.text(statusX, y, L.waiting, { ...status, color: T.c.dim });
    if (this.watching) {
      // A seat freed up: the spectator can take it.
      if (lobby && order.length < size) ui.button(right - BTN_W, y - 8, BTN_W, 50, L.joinAsPlayer, () => this.joinAsPlayer(), { style: 'filled', size: T.f.l, enabled: !this.switching });
    } else if (this.isCreator) {
      ui.button(right - BTN_W, y - 8, BTN_W, 50, `${L.start}  >`, () => this.start(), { style: 'filled', size: T.f.lg, enabled: !this.starting && startable });
    } else if (lobby && this.meta) {
      const me = isReady(this.meta, this.players?.[this.conn.uid]);
      ui.button(right - BTN_W, y - 8, BTN_W, 50, me ? L.notReady : L.ready, () => this.toggleReady(), { style: me ? 'outline' : 'filled', size: T.f.l, enabled: !this.switching && (me || this.mapReady) });
    }

    ui.button(left, bottomY, 180, 50, L.leave, () => this.leave(), { style: 'outline', size: T.f.lg });
    this.chat.layout({ x: chatX, y: chatTop, w: chatW, h: chatBottom - chatTop });
  }

  openInvites() {
    if (this.picker) return;
    this.picker = openInvitePicker(this, this.conn, this.code, {
      inRoom: () => new Set(Object.keys(this.players ?? {})),
      onClose: () => { this.picker = null; },
    });
  }

  /** Opens the player's e-mail program with the room link (mailto:, nothing is sent from here). */
  email() {
    const L = S.lobby;
    const name = this.meta?.name || this.code;
    const href = `mailto:?subject=${encodeURIComponent(L.emailSubject(name))}&body=${encodeURIComponent(L.emailBody(name, this.code, roomLink(this.code)))}`;
    window.location.href = href;
  }

  /** Runs a room write; an error goes to the status line. @param {() => Promise<any>} job */
  write(job) {
    if (this.switching) return;
    this.switching = true;
    this.needsBuild = true;
    job()
      .catch((e) => { this.error = S.newGameScreen.errors.offline(e?.message ?? e, useEmulator); })
      .finally(() => { this.switching = false; this.needsBuild = true; });
  }

  /** The spectator takes a free seat: the lobby opens again as one of its players. */
  joinAsPlayer() {
    if (!this.watching || this.switching) return;
    this.switching = true;
    this.needsBuild = true;
    import('../net/rooms.js').then(({ joinRoom }) => joinRoom(this.conn, this.code))
      .then((r) => {
        if (this.left || !this.sys.isActive()) return;
        if (r === null) { this.left = true; this.scene.restart({ conn: this.conn, code: this.code }); return; }
        if (!r.lobby) { this.enterGame(); return; }
        this.error = S.lobby.seatGone;
      })
      .catch((e) => { this.error = S.newGameScreen.errors.offline(e?.message ?? e, useEmulator); })
      .finally(() => { this.switching = false; this.needsBuild = true; });
  }

  toggleReady() {
    if (this.isCreator || !this.meta) return;
    const ready = isReady(this.meta, this.players?.[this.conn.uid]);
    if (!ready && !this.mapReady) return;   // READY only with the room's map prepared
    const meta = this.meta;
    this.write(() => setReady(this.conn, this.code, meta, !ready));
  }

  /** @param {string} who */
  kick(who) {
    if (!this.isCreator) return;
    this.write(() => kickPlayer(this.conn, this.code, who));
  }

  start() {
    if (!this.isCreator || this.starting || !this.mapReady || !canStart(this.meta, this.players)) return;
    this.starting = true;
    this.needsBuild = true;
    this.startWrite = startRoom(this.conn, this.code, playerOrder(this.meta, this.players), this.meta?.visibility === 'public');
    this.startWrite.catch((e) => {
      this.starting = false;
      this.error = S.newGameScreen.errors.offline(e?.message ?? e, useEmulator);
      this.needsBuild = true;
    });
  }

  toggleVisibility() {
    if (!this.isCreator || !this.meta) return;
    this.write(() => setVisibility(this.conn, this.code, this.meta.visibility === 'public' ? 'private' : 'public', this.meta));
  }

  /** Leaves the room for the new game screen. @param {Record<string, any>} [next] its data (an invite: the room to join) */
  leave(next = { tab: 'multi' }) {
    if (this.left) return;
    this.left = true;
    this.offDisconnect?.();
    this.offDisconnect = null;
    if (this.meta?.state === 'lobby' && !this.watching) leaveRoom(this.conn, this.code, this.isCreator, this.meta.slot);
    reportLeftRoom();
    this.scene.start('NewGame', next);
  }
}
