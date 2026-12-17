// Multiplayer end screens (spec/multiplayer.md#kiesés-és-a-játék-vége):
//   mode 'out':    this player's company reached the lethal CO2 while the others play on. The player stays as a
//                  spectator (chat, watching the others; no building, no selling, no votes) or quits.
//   mode 'result': the game is over for everyone (one player left, or the players voted END after an elimination):
//                  every player ranked by money, then by days survived, with "disputed" if the valid state of any
//                  day was decided by the two-player or the tie rule (session/consensus.js).
import Phaser from 'phaser';
import { Ui, T, money } from '../ui/Ui.js';
import { BALANCE } from '../config/balance.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { rankingRows } from '../session/ranking.js';
import { playerName, playerCss, playerColor, playerPhoto } from '../ui/players.js';
import { drawAvatar } from '../ui/avatar.js';
import { decideDay } from '../session/consensus.js';

import { midgameAd } from '../platform/crazyGames.js';
import { watchNext } from '../net/rooms.js';
export class MatchEndScene extends Phaser.Scene {
  constructor() { super('MatchEnd'); }

  /** @param {{ session: import('../session/GameSession.js').GameSession, mode: 'out' | 'result', byVote?: boolean }} data */
  init(data) {
    this.session = data.session;
    this.mode = data.mode;
    this.byVote = !!data.byVote;
  }

  create() {
    // The end of a game is the one place for a CrazyGames midgame ad (it decides whether one comes): the screen takes
    // no input until it is over (platform/crazyGames.js).
    this.input.enabled = false;
    midgameAd(this.game).then(() => { if (this.sys.isActive()) this.input.enabled = true; });
    this.ui = new Ui(this);
    /** null: still checking the day votes */
    this.disputed = null;
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.input.keyboard.on('keydown-ESC', () => this.close());
    if (this.mode === 'result') this.checkDisputed();
    // PLAY AGAIN TOGETHER: whether another player already opened the lobby of the next game.
    /** @type {string | null} */
    this.next = null;
    const net = this.session.net;
    this.offNext = this.mode === 'result' && net && !this.session.spectator
      ? watchNext(net.conn, net.code, (next) => { this.next = next; this.needsBuild = true; })
      : () => {};
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offNext();
      this.offLang();
      this.scale.off('resize', this.onResize);
      this.session = null;
    });
  }

  update() {
    if (!this.needsBuild || !this.session) return;
    this.needsBuild = false;
    this.ui.clear();
    if (this.mode === 'out') this.buildOut(); else this.buildResult();
  }

  /** The player is out; the others go on. */
  buildOut() {
    const ui = this.ui;
    const M = S.matchEnd, G = S.gameOver;
    const sim = this.session.sim;
    const m = ui.modal(600, 380, { dim: 0.55 });
    ui.text(m.x + m.w / 2, m.y + 50, M.outTitle, { size: T.f.h1, bold: true, color: T.c.bad, origin: [0.5, 0.5] });
    ui.text(m.x + m.w / 2, m.y + 104, G.reason(BALANCE.co2Lethal), { size: T.f.l, wrap: m.w - 48, align: 'center', origin: [0.5, 0.5] });
    const days = Math.floor((sim.me.outAt ?? sim.state.elapsed) / BALANCE.secondsPerDay);
    ui.text(m.x + m.w / 2, m.y + 140, G.lasted(days), { size: T.f.l, bold: true, color: T.c.accent, origin: [0.5, 0.5] });
    ui.text(m.x + m.w / 2, m.y + 182, M.soldNote(money(sim.me.soldFor)), { size: T.f.m, bold: true, color: T.c.good, wrap: m.w - 56, align: 'center', origin: [0.5, 0.5] });
    ui.text(m.x + m.w / 2, m.y + 236, M.spectateNote, { size: T.f.sm, color: T.c.dim, wrap: m.w - 56, align: 'center', origin: [0.5, 0.5] });
    const bw = (m.w - 72) / 2;
    ui.button(m.x + 24, m.y + m.h - 74, bw, 48, M.quit, () => this.session?.quitToMenu(), { style: 'outline', size: T.f.ml });
    ui.button(m.x + 48 + bw, m.y + m.h - 74, bw, 48, M.spectate, () => this.close(), { style: 'filled', size: T.f.ml });
  }

  /** The final ranking of every player. */
  buildResult() {
    const ui = this.ui;
    const M = S.matchEnd;
    const sim = this.session.sim;
    const rows = rankingRows(sim);
    const W = this.scale.width;
    const rowH = 38;
    const w = Math.min(860, W - 40);
    const again = !this.session.spectator;
    const m = ui.modal(w, 236 + rows.length * rowH + (again ? 30 : 0), { dim: 0.6 });
    ui.text(m.x + m.w / 2, m.y + 44, M.resultTitle, { size: T.f.h1, bold: true, color: T.c.accent, origin: [0.5, 0.5] });
    const why = this.byVote ? M.endedByVote : M.endedLastOne;
    const disputed = this.disputed === null ? M.checking : this.disputed ? M.disputed : '';
    ui.text(m.x + m.w / 2, m.y + 82, [why, M.soldAll, disputed].filter(Boolean).join(' · '), { size: T.f.sm, color: this.disputed ? T.c.warn : T.c.dim, origin: [0.5, 0.5], wrap: m.w - 40, align: 'center' });
    // Columns: place, name, money, days survived, CO2 %, in or out.
    const x0 = m.x + 28, inner = m.w - 56;
    const cols = [0, 0.07, 0.42, 0.6, 0.73, 0.84].map((f) => x0 + Math.round(f * inner));
    let y = m.y + 112;
    M.columns.forEach((label, k) => ui.text(cols[k], y, label, { size: T.f.s, bold: true, color: T.c.accent }));
    y += 26;
    rows.forEach((r, k) => {
      const me = r.id === sim.viewer && !this.session.spectator;   // a spectator has no company of its own
      ui.rect(x0 - 10, y - 6, inner + 20, rowH - 4, me ? T.panel2 : T.panel, me ? 1 : 0.55, { radius: 6 });
      const days = Math.floor(r.survived / BALANCE.secondsPerDay);
      ui.text(cols[0], y, `${k + 1}.`, { size: T.f.l, bold: true });
      drawAvatar(ui, cols[1] + 11, y + 12, 12, playerColor(sim, r.id), playerPhoto(r.id));
      ui.text(cols[1] + 30, y, `${playerName(sim, r.id)}${me ? `  (${S.players.you})` : ''}`, { size: T.f.l, bold: me, color: playerCss(sim, r.id) });
      ui.text(cols[2], y, money(r.money), { size: T.f.l, bold: true });
      ui.text(cols[3], y, String(days), { size: T.f.l });
      ui.text(cols[4], y, `${r.co2.toFixed(1)}%`, { size: T.f.l, color: r.co2 >= BALANCE.co2Lethal ? T.c.bad : T.c.text });
      ui.text(cols[5], y, r.out ? M.out : M.in, { size: T.f.m, bold: true, color: r.out ? T.c.bad : T.c.good });
      y += rowH;
    });
    // CLOSE, MAIN MENU and (players only) PLAY AGAIN TOGETHER: the same group in a new lobby
    // (spec/multiplayer.md#a-játék-vége-új-játék-együtt).
    if (again && this.next) ui.text(m.x + m.w / 2, m.y + m.h - 92, M.nextOpen, { size: T.f.sm, color: T.c.good, origin: [0.5, 0.5] });
    const n = again ? 3 : 2, gap = 16;
    const bw = Math.min(240, (m.w - 48 - gap * (n - 1)) / n);
    const bx = (k) => m.x + 24 + k * (bw + gap);
    ui.button(bx(0), m.y + m.h - 70, bw, 46, M.close, () => this.close(), { style: 'outline', size: T.f.ml });
    ui.button(bx(1), m.y + m.h - 70, bw, 46, M.menu, () => this.session?.quitToMenu(), { style: 'outline', size: T.f.ml });
    if (again) ui.button(bx(2), m.y + m.h - 70, m.x + m.w - 24 - bx(2), 46, this.next ? M.joinNext : M.playAgain, () => this.session?.playAgain(), { style: 'filled', size: T.f.ml });
  }

  /** Whether any day's valid state was decided by the two-player or the tie rule (the same in every browser). */
  async checkDisputed() {
    const net = this.session?.net;
    if (!net) { this.disputed = false; return; }
    try {
      const { D, db } = net.conn;
      const all = (await D.get(D.ref(db, `rooms/${net.code}/hashes`))).val() ?? {};
      const days = Array.isArray(all) ? all : Object.values(all);
      this.disputed = days.some((votes) => votes && decideDay(votes, net.order)?.disputed);
    } catch {
      this.disputed = false;
    }
    this.needsBuild = true;
  }

  /** Closes the window: the spectator watches on; after the end the map and the chat stay. */
  close() { this.scene.stop(); }
}
