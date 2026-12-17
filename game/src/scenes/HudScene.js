// HUD (spec/dashboard.md#hud-állandó-kijelző): money, energy balance, the single CO2 score, days,
// game speed (1x / 2x / 5x), pause/play emblem and a dashboard button; also the placement hint, the building
// info popup (with the production switch), toasts and the one-off scrubber tip. The CO2 value shows the days left
// until 20% at the current emission, the weather field the weather and the next change (wind and solar depend on it).
// Also the camera's cell next to the storage, and a marker at the
// screen edge for every building whose eye is on (BUILDINGS page) while it is off the screen.
import Phaser from 'phaser';
import * as THREE from 'three';
import { Ui, T, money, num, clipText } from '../ui/Ui.js';
import { readableSize } from '../ui/uiScale.js';
import { S, nameOf, effectOf, categoryName, reasonText } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { listRates, perMin, fmtAmount } from '../ui/describe.js';
import { BALANCE } from '../config/balance.js';
import { isMultiplayer, playerColor, playerPhoto, playerCss, playerName } from '../ui/players.js';
import { drawAvatar } from '../ui/avatar.js';
import { copyText } from '../ui/domInput.js';
import { ChatView, UNKNOWN_SENDER_COLOR } from '../ui/chatView.js';
import { Minimap } from '../ui/Minimap.js';

/** Height of the chat window (messages and field) in the player list. */
const CHAT_H = 230;

const BAR_H = 52;
/** CO2 levels (%) at which the scrubber tip is shown once each, while no scrubber stands (approved 2026-12-06). */
const SCRUB_TIP_AT = [3, 10];
const TIP_MS = 7000;
const MARKER_R = 22;   // marker radius (px)

export class HudScene extends Phaser.Scene {
  constructor() { super('Hud'); }

  /** @param {{ session: import('../session/GameSession.js').GameSession }} data */
  init(data) { this.session = data.session; }

  create() {
    this.ui = new Ui(this);
    this.infoUi = new Ui(this, 50);
    this.hintUi = new Ui(this, 40);
    this.toastUi = new Ui(this, 60);
    this.markerUi = new Ui(this, 30);
    this.playersUi = new Ui(this, 35);
    this.voteUi = new Ui(this, 55);
    /** CrazyGames money bonus (single player, rewarded ad; spec/crazygames.md#reklám) */
    this.bonusUi = new Ui(this, 35);
    this.bonusKey = null;
    this.voteKey = null;
    this.markers = [];
    this.markerKey = null;
    this.markerPos = new THREE.Vector3();
    this.info = null;   // { id, x, y } of the open info popup
    this.hint = null;   // the placement hint's layout key and its changing texts
    this.lastHint = null;
    this.debug = false;
    this.last = {};
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.input.keyboard.on('keydown-F3', () => { this.debug = !this.debug; this.needsBuild = true; });
    const s = this.session;
    const onSelect = (id, x, y) => { this.info = { id, x, y }; this.infoLayout = null; this.refreshInfo(); };
    const onDeselect = () => { this.info = null; this.infoLayout = null; this.infoUi.clear(); };
    const onToast = (text, kind, ms) => this.toast(text, kind, ms);
    const onTracked = () => { this.markerKey = null; };
    s.on('select', onSelect).on('deselect', onDeselect).on('toast', onToast).on('tracked', onTracked);
    // Room chat (multiplayer): the same conversation as in the lobby, under the player list.
    this.chat = s.net ? new ChatView(this, s.net.conn, s.net.code, {
      depth: 36, me: s.net.conn.uid, readOnly: s.spectator,
      avatar: (uid) => (this.sim.companies.some((c) => c.id === uid)
        ? { color: playerColor(this.sim, uid), photo: playerPhoto(uid) }
        : { color: UNKNOWN_SENDER_COLOR, photo: null }),
      onChange: () => { if (this.session && !this.session.playerListOpen) this.buildPlayers(); },   // the unread count
      onError: (text) => this.toast(text, 'bad'),
    }) : null;
    // The minimap (on the terrain's map): the playing area, the starts, the own buildings and the view.
    this.minimap = s.world.surface ? new Minimap(this, s) : null;
    // A new language redraws everything.
    this.offSettings = settings.on((k) => { if (k === 'language') { this.needsBuild = true; this.lastHint = null; this.hint = null; this.infoLayout = null; if (this.info) this.refreshInfo(); } });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.onResize);
      s.off('select', onSelect).off('deselect', onDeselect).off('toast', onToast).off('tracked', onTracked);
      this.offSettings();
      this.chat?.destroy();
      this.chat = null;
      this.minimap?.destroy();
      this.minimap = null;
      // The scene object outlives the game: let go of the session (its Simulation and World) and the destroyed objects.
      this.session = null;
      this.markers = [];
      this.playerRows = null;
      this.hint = null;
      this.infoLayout = null;
    });
  }

  get sim() { return this.session.sim; }

  build() {
    const ui = this.ui;
    ui.clear();
    const W = this.scale.width;
    ui.rect(0, 0, W, BAR_H, T.navy, 0.88);
    ui.blocker(0, 0, W, BAR_H);
    const H = S.hud;
    // A narrow window (plans/done/responsive-ui-plan.md): narrower buttons, no [Tab] on DASHBOARD, no CAMERA field.
    const narrow = W < 1200;
    const cells = [[H.money, 'money'], [H.energy, 'energy'], [H.co2(BALANCE.co2Lethal), 'co2'], [H.day, 'day'], [H.weather, 'weather'],
      [H.storage, 'storage'], ...(narrow ? [] : [[H.camera, 'camera']])];
    const speeds = BALANCE.speeds, sw = narrow ? 36 : 42, dashW = narrow ? 128 : 172;
    const speedX = W - dashW - 72 - speeds.length * (sw + 4);
    // The weather field gets more room: its label carries the forecast ("WEATHER · rain in 2 d"); energy and CO2
    // values grow long in a long game ("+123.4 /min · 12345", "12.34% · 999+ days"), money and day stay short.
    const WEIGHTS = { money: 0.85, energy: 1.3, co2: 1.6, day: 0.6, weather: 1.8, storage: 1, camera: 0.85 };
    const weight = (key) => WEIGHTS[key] ?? 1;
    const units = cells.reduce((a, [, key]) => a + weight(key), 0);
    const cw = Math.min(180, (speedX - 24) / units);
    this.fields = {};
    this.labels = {};
    this.weatherLabel = null;
    let x = 16;
    cells.forEach(([label, key]) => {
      const cellW = cw * weight(key);
      const cx = x;
      x += cellW;
      // Red flash behind the CO2 value from the warning level (spec/game-dilemma.md).
      if (key === 'co2') { this.co2Flash = ui.rect(cx - 8, 4, cellW - 10, BAR_H - 8, 0xff3030, 1, { radius: 6 }); this.co2Flash.setAlpha(0); }
      this.labels[key] = clipText(ui.text(cx, 6, label, { size: T.f.xs, bold: true, color: T.c.dim }), cellW - 12);
      this.labels[key].maxW = cellW - 12;
      // Seven fields: the font follows the field width so the values never run into each other.
      const fs = cw >= 150 ? T.f.lg : cw >= 125 ? T.f.ml : T.f.sm;
      const size = key === 'weather' ? Math.min(T.f.ml, fs) : fs;
      const f = ui.text(cx, 22, '', { size, bold: true });
      f.baseSize = size; f.maxW = cellW - 12;   // a value wider than its cell gets a smaller font (fit)
      this.fields[key] = f;
    });
    // Game speed: 1x / 2x / 5x (keys 1 / 2 / 3).
    speeds.forEach((v, k) => ui.button(speedX + k * (sw + 4), 9, sw, 34, `${v}×`, () => this.session.command({ type: 'setSpeed', speed: v }),
      { style: 'outline', size: T.f.m, selected: this.sim.speed === v, fit: false }));
    this.shownSpeed = this.sim.speed;
    // Pause / play emblem instead of a text label.
    this.pauseBtn = ui.iconButton(W - dashW - 64, 9, 34, this.sim.paused ? 'play' : 'pause', () => this.session.togglePause());
    ui.button(W - dashW - 16, 9, dashW, 34, narrow ? S.dashboard : `${S.dashboard} [Tab]`, () => this.session.toggleDashboard(), { style: 'filled', size: T.f.m });
    this.pausedLabel = ui.text(W / 2, BAR_H + 12, '', { size: T.f.l, bold: true, color: T.c.warn, origin: [0.5, 0] });
    this.debugText = this.debug ? ui.text(12, this.scale.height - 28, '', { size: T.f.sm, color: T.c.dim }) : null;
    this.last = {};
    this.buildPlayers();
    this.minimap?.layout(BAR_H);
  }

  // ---------- player list (multiplayer only) ----------
  /**
   * Small collapsible list under the bar's right end (spec/dashboard.md#hud-állandó-kijelző): colour, name, CO2 %
   * of every player; a row moves the camera to that player's start. Open or closed is kept in the session.
   */
  buildPlayers() {
    const ui = this.playersUi;
    ui.clear();
    this.playerRows = null;
    const sim = this.sim, s = this.session;
    if (!isMultiplayer(sim)) return;
    const P = S.players;
    this.chat?.layout(null);
    const chat = !!this.chat;
    const w = chat ? 300 : 220, rowH = 26, x = this.scale.width - w - 16, y = BAR_H + 8;
    const open = s.playerListOpen;
    const chatH = chat ? CHAT_H + 14 : 0;
    // The room code under the title (click: copy), so the others can be told where to join or watch.
    const head = s.net ? 52 : 32;
    const h = head + (open ? sim.companies.length * rowH + 6 + chatH : 0);
    ui.rect(x, y, w, h, T.navy, 0.85, { radius: 8 });
    ui.blocker(x, y, w, h);
    const unread = chat && !open ? this.chat.unread : 0;
    ui.text(x + 12, y + 9, unread ? `${P.title} · ${S.chat.unread(unread)}` : P.title, { size: T.f.s, bold: true, color: unread ? T.c.warn : T.c.dim });
    ui.button(x + w - 34, y + 4, 28, 24, open ? '▾' : '▸', () => { s.playerListOpen = !open; this.buildPlayers(); }, { style: 'plain', size: T.f.m, fit: false });
    if (s.net) {
      const codeT = ui.text(x + 12, y + 30, P.room(s.net.code), { size: T.f.s, bold: true, color: T.c.accent });
      const cz = ui.zone(x + 4, y + 26, w - 44, 22);
      cz.on('pointerup', () => copyText(s.net?.code ?? '').then((ok) => {
        if (!ok || !codeT.scene) return;
        codeT.setText(P.roomCopied);
        this.time.delayedCall(1200, () => { if (codeT.scene && s.net) codeT.setText(P.room(s.net.code)); });
      }));
    }
    if (!open) return;
    if (chat) {
      const cy = y + head + sim.companies.length * rowH + 6;
      ui.rect(x + 8, cy, w - 16, 1, T.line, 1);
      this.chat.layout({ x: x + 8, y: cy + 6, w: w - 16, h: CHAT_H });
    }
    this.playerRows = sim.companies.map((c, k) => {
      const ry = y + head + k * rowH;
      drawAvatar(ui, x + 18, ry + rowH / 2, Math.min(10, rowH / 2 - 2), playerColor(sim, c.id), playerPhoto(c.id));
      // A spectator sees the game from another player's company: that player is not "you".
      const me = c.id === sim.viewer && !s.spectator;
      ui.text(x + 32, ry + rowH / 2, me ? `${playerName(sim, c.id)} (${P.you})` : playerName(sim, c.id), { size: T.f.sm, bold: me, origin: [0, 0.5] });
      const co2 = ui.text(x + w - 12, ry + rowH / 2, '', { size: T.f.sm, bold: true, origin: [1, 0.5] });
      const z = ui.zone(x + 4, ry, w - 8, rowH);
      z.on('pointerup', () => s.jumpToHome(c.id));
      return { id: c.id, co2, last: '' };
    });
    this.refreshPlayers();
  }

  /** The chat field is hidden while a menu or the dashboard covers the game. */
  updateChatField() {
    if (!this.chat) return;
    this.chat.cover(this.scene.manager.getScenes(true).some((sc) => !['Game', 'Hud', 'Invite'].includes(sc.scene.key)));
  }

  /** CO2 % of the list's rows; red from the warning level, dim once the player is out. */
  refreshPlayers() {
    if (!this.playerRows) return;
    for (const r of this.playerRows) {
      const c = this.sim.company(r.id);
      const pct = c.co2Percent;
      const text = `${pct.toFixed(1)}%`;
      const color = c.out ? T.c.dim : pct >= BALANCE.co2Warn ? T.c.bad : pct >= BALANCE.co2Warn - 5 ? T.c.warn : T.c.text;
      if (r.last !== text + color) { r.co2.setText(text).setColor(color); r.last = text + color; }
    }
  }

  set(key, value, color) {
    const f = this.fields[key];
    if (!f) return;   // a field left out on a narrow window (CAMERA)
    if (this.last[key] !== value) { f.setText(value); this.last[key] = value; this.fit(f); }
    if (color && this.last[`${key}-c`] !== color) { f.setColor(color); this.last[`${key}-c`] = color; }
  }

  /** Shrinks a HUD value's font until it fits its cell, so long values never run into the next field. */
  fit(f) {
    const cur = f.fitSize ?? f.baseSize;
    // Back to the full size when the value got short again.
    let size = cur < f.baseSize && f.width * (f.baseSize / cur) <= f.maxW ? f.baseSize : cur;
    if (size !== cur) f.setFontSize(size);
    const min = readableSize(T.f.xs);
    while (f.width > f.maxW && size > min) f.setFontSize(--size);
    f.fitSize = size;
    // Still too wide at the readable minimum (a small window): cut with an ellipsis.
    if (f.width > f.maxW) clipText(f, f.maxW);
  }

  update(time, delta) {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
    this.minimap?.update();
    const sim = this.sim;
    const bal = sim.energyBalance();
    this.set('money', money(sim.money));
    this.set('energy', `${bal >= 0 ? '+' : ''}${num(bal, 1)} ${S.perMin} · ${Math.floor(sim.stock('energy'))}`, bal >= 0 ? T.c.good : T.c.bad);
    const pct = sim.co2Percent;
    // Normal below 10%, yellow from 10%, flashing red from the warning level (15%); 20% is game over.
    const warn = pct >= BALANCE.co2Warn;
    const blink = warn && Math.floor(time / 350) % 2 === 0;
    // J1: the days left at the current emission (∞ when nothing pollutes).
    const days = sim.daysToLethal();
    this.set('co2', `${pct.toFixed(2)}% · ${Number.isFinite(days) ? S.hud.days(days) : '∞'}`, warn ? (blink ? '#ffffff' : T.c.bad) : pct >= BALANCE.co2Warn - 5 ? T.c.warn : T.c.text);
    this.updateWeather(time);
    this.co2Flash?.setAlpha(blink ? 0.55 : 0);
    this.set('day', String(sim.day));
    const used = sim.used(), cap = sim.capacity();
    this.set('storage', `${Math.floor(used)} / ${cap}`, used >= cap - 0.5 ? T.c.warn : T.c.text);
    const cam = this.session.world.cameraCell;
    this.set('camera', `${cam.x}, ${cam.z}`);
    this.updateMarkers();
    if (this.playerRows && time - (this.playersRefreshed ?? 0) > 500) { this.playersRefreshed = time; this.refreshPlayers(); }
    this.pauseBtn.setKind(sim.paused ? 'play' : 'pause');
    if (this.shownSpeed !== sim.speed) this.needsBuild = true;
    this.scrubTip(time);
    this.updateBonus();
    const pausedText = sim.playerPaused && !sim.ended ? S.hud.paused : '';
    if (this.last.paused !== pausedText) { this.pausedLabel.setText(pausedText); this.last.paused = pausedText; }
    if (this.debugText) {
      const st = this.session.world.stats;
      this.debugText.setText(`${Math.round(this.game.loop.actualFps)} fps · ${st.calls} draw calls · ${Math.round(st.triangles / 1000)}k triangles · particle cap ${st.particles} · fog ${sim.fogLevel().toFixed(2)}`);
    }
    this.updateVote();
    this.updateChatField();
    this.updateHint();
    // Real time: Phaser smooths `delta` on slow frames, which would make the popup lag behind the game.
    if (this.info && time - (this.infoRefreshed ?? 0) > 400) { this.infoRefreshed = time; this.refreshInfo(); }
  }

  // ---------- markers of tracked buildings ----------
  /**
   * A marker with the building's icon for every tracked building (eye on, BUILDINGS page). It hides while the
   * building's centre is on the screen and otherwise sits on the screen edge in the building's direction (where
   * the camera has to move: WASD or the arrow keys that way), with a small arrow pointing outwards. A building in
   * the screen's direction but beyond the render distance (not drawn) gets the marker over its place, without the
   * arrow. Clicking a marker moves the camera there.
   */
  updateMarkers() {
    const s = this.session, sim = this.sim, world = s.world;
    const ids = [...s.tracked].filter((id) => sim.unit(id));
    const W = this.scale.width, H = this.scale.height;
    const key = `${ids.join(',')}|${W}x${H}`;
    if (key !== this.markerKey) {
      this.markerKey = key;
      this.markerUi.clear();
      this.markers = ids.map((id) => {
        const u = sim.unit(id);
        const g = this.markerUi.graphics();
        const img = this.markerUi.image(0, 0, `icon-${u.slug}`, MARKER_R * 1.25);
        const z = this.markerUi.zone(0, 0, MARKER_R * 2, MARKER_R * 2);
        z.on('pointerup', () => s.jumpTo(id));
        return { id, g, img, z };
      });
    }
    const cx = W / 2, cy = (BAR_H + H) / 2;
    const edge = MARKER_R + 10;
    const left = edge, right = W - edge, top = BAR_H + edge, bottom = H - edge;
    for (const mk of this.markers) {
      const u = sim.unit(mk.id);
      const c = world.units.center(mk.id);
      const p = u && c ? world.viewOf(this.markerPos.set(c.x, u.def.h / 2, c.z)) : null;
      const inView = !!p && !p.behind && p.x >= 0 && p.x <= W && p.y >= BAR_H && p.y <= H;
      const hidden = !p || (inView && !p.far);
      mk.g.setVisible(!hidden); mk.img?.setVisible(!hidden); mk.z.input.enabled = !hidden;
      if (hidden) continue;
      let mx, my, a = null;
      if (inView) {
        // Ahead but beyond the render distance: over its place, kept inside the screen.
        mx = Math.min(right, Math.max(left, p.x)); my = Math.min(bottom, Math.max(top, p.y));
      } else {
        // Off the screen: on the edge, in the direction seen from the camera (right ahead and behind).
        let dx = p.behind ? p.dirX : p.x - cx, dy = p.behind ? p.dirY : p.y - cy;
        if (!dx && !dy) dy = 1;
        const t = Math.min(dx ? ((dx > 0 ? right : left) - cx) / dx : Infinity, dy ? ((dy > 0 ? bottom : top) - cy) / dy : Infinity);
        mx = cx + dx * t; my = cy + dy * t;
        a = Math.atan2(dy, dx);
      }
      const g = mk.g;
      g.clear();
      g.fillStyle(T.accent, 1);
      const tip = MARKER_R + 9, base = MARKER_R - 2, half = 0.42;
      if (a !== null) {
        g.fillTriangle(mx + Math.cos(a) * tip, my + Math.sin(a) * tip,
          mx + Math.cos(a + half) * base, my + Math.sin(a + half) * base, mx + Math.cos(a - half) * base, my + Math.sin(a - half) * base);
      }
      g.fillStyle(T.navy, 0.92); g.fillCircle(mx, my, MARKER_R);
      g.lineStyle(2, T.accent, 1); g.strokeCircle(mx, my, MARKER_R);
      mk.img?.setPosition(mx, my);
      mk.z.setPosition(mx - MARKER_R, my - MARKER_R);
    }
  }

  /** Weather field: what falls now (and what stands because of it) and the next change of the calendar (J10). */
  updateWeather(time) {
    if (time - (this.weatherChecked ?? -1e9) < 1000) return;
    this.weatherChecked = time;
    const sim = this.sim, H = S.hud;
    const w = sim.weatherNow;
    const now = w.kind === 'rain' ? H.rain : w.kind === 'snow' ? H.snowing : w.snowCover > 0.05 ? H.snowCover : H.clear;
    this.set('weather', now, w.kind || w.snowCover > 0.05 ? T.c.warn : T.c.text);
    const f = sim.forecast();
    const next = Number.isFinite(f.inDays) ? H.next(f.kind === 'rain' ? H.rainWord : f.kind === 'snow' ? H.snowWord : H.clearWord, f.inDays) : '';
    const label = `${H.weather}${next ? ` · ${next}` : ''}`;
    if (this.weatherLabel !== label) { this.weatherLabel = label; clipText(this.labels.weather, this.labels.weather.maxW, label); }
  }

  /** A tip when CO2 grows and no scrubber stands yet (spec/buildings-and-tech-tree.md#légszűrők). */
  scrubTip(time) {
    if (time - (this.tipChecked ?? 0) < 1000) return;   // real time: delta is smoothed on slow frames
    this.tipChecked = time;
    const sim = this.sim;
    const s = this.session;
    s.scrubTips ??= 0;
    if (s.scrubTips >= SCRUB_TIP_AT.length || sim.co2Percent < SCRUB_TIP_AT[s.scrubTips]) return;
    s.scrubTips++;
    if (sim.me.units.some((u) => u.def.scrub)) return;
    const unlocked = sim.isUnlocked('scrubber-dry') || sim.isUnlocked('scrubbers');
    this.toast(unlocked ? S.hud.scrubTipBuild : S.hud.scrubTipUnlock, 'info', TIP_MS);
  }

  // ---------- placement hint ----------
  /**
   * The hint under the map while placing. Its panel is laid out again only when its shape changes (another building,
   * the turn button, the CO2 line appearing, the window); while the pointer moves only the texts change, so moving
   * the ghost creates no objects.
   */
  updateHint() {
    const pl = this.session.placement;
    const info = pl.info;
    const key = pl.slug ? `${pl.slug}|${pl.rot}|${info?.total}|${info?.ok}|${info?.reason}|${info?.warning}|${info?.co2?.toFixed(2)}|${this.scale.width}` : '';
    if (key === this.lastHint) return;
    this.lastHint = key;
    if (!pl.slug) { this.hintUi.clear(); this.hint = null; return; }
    const W = this.scale.width, H = this.scale.height;
    let text = S.hud.placing(nameOf(pl.slug));
    if (info) {
      text += ` · ${money(info.price)}`;
      if (info.fine) text += ` ${S.hud.fine(money(info.fine))}`;
      // levelling the ground under it (spec "Építés a terepen"): its price with the day's carbon fee
      const ew = info.earthwork;
      if (ew && ew.cost + ew.fee >= 0.5) text += ` ${S.hud.earthwork(money(ew.cost + ew.fee))}`;
      if (!info.ok) text += ` · ${reasonText(info.reason)}`;
      else if (info.warning) text += ` · ${reasonText(info.warning)}`;
    }
    // CO2 forecast (J1): how the days left until 20% change if it is built here.
    let co2Line = '';
    if (info?.co2 && Math.abs(info.co2) > 1e-6) {
      const sim = this.sim, e = sim.rates.emission;
      const fmtDays = (d) => (Number.isFinite(d) ? S.hud.days(d) : '∞');
      co2Line = S.hud.co2Forecast(`${info.co2 > 0 ? '+' : '−'}${fmtAmount(Math.abs(info.co2))}`, fmtDays(sim.daysToLethal(e)), fmtDays(sim.daysToLethal(Math.max(0, e + info.co2))));
    }
    const color = info && !info.ok ? T.c.bad : info?.warning ? T.c.warn : T.c.text;
    const co2Color = info?.co2 > 0 ? T.c.warn : T.c.good;
    const layout = `${pl.slug}|${pl.canRotate}|${!!co2Line}|${W}x${H}`;
    if (this.hint?.layout === layout) {
      const h = this.hint;
      if (h.text.text !== text) h.text.setText(text);
      if (h.text.style.color !== color) h.text.setColor(color);
      if (h.co2) {
        if (h.co2.text !== co2Line) h.co2.setText(co2Line);
        if (h.co2.style.color !== co2Color) h.co2.setColor(co2Color);
      }
      return;
    }
    this.hintUi.clear();
    const w = Math.min(W - (pl.canRotate ? 120 : 40), 860);   // room for the turn button
    const extra = co2Line ? 22 : 0;
    this.hintUi.rect((W - w) / 2, H - 86 - extra, w, 66 + extra, T.navy, 0.9, { radius: 8 });
    const main = this.hintUi.text(W / 2, H - 72 - extra, text, { size: T.f.l, bold: true, color, origin: [0.5, 0] });
    const co2 = co2Line ? this.hintUi.text(W / 2, H - 70, co2Line, { size: T.f.m, bold: true, color: co2Color, origin: [0.5, 0] }) : null;
    this.hintUi.text(W / 2, H - 46, pl.canRotate ? `${S.hud.placeHelp} · ${S.hud.rotateHelp}` : S.hud.placeHelp, { size: T.f.sm, color: T.c.dim, origin: [0.5, 0] });
    // Turn button for pointer users (buildings only), right of the hint.
    if (pl.canRotate) {
      this.hintUi.button((W + w) / 2 + 10, H - 80, 54, 54, '⟳', () => pl.rotate(1), { style: 'outline', size: T.f.h2, fit: false });
    }
    this.hint = { layout, text: main, co2 };
  }

  // ---------- building info popup (opened and closed through the session: 'select' / 'deselect') ----------
  /** [label, value, colour?] rows of the info popup for a unit. */
  infoLines(u) {
    const d = u.def, I = S.info, lines = [];
    const pct = u.ratio > 0 && u.ratio < 1 ? ` (${Math.round(u.ratio * 100)}%)` : '';
    if (u.sold) { lines.push([I.status, S.status.sold, T.c.bad]); return lines; }
    lines.push([I.status, S.status[u.status] + pct, u.status === 'ok' ? T.c.good : u.ratio > 0 ? T.c.warn : T.c.bad]);
    const boost = u.excavator ? 1 + BALANCE.excavatorBoost : 1;
    if (Object.keys(d.produces).length) lines.push([I.produces, perMin(d.produces, u.ratio * boost)]);
    if (Object.keys(d.needs).length) lines.push([I.uses, `${perMin(d.needs, u.ratio)} ${I.needs(listRates(d.needs))}`]);
    if (effectOf(d.slug)) lines.push([I.effect, effectOf(d.slug)]);
    if (u.excavator) lines.push([I.excavator, I.excavatorBoost]);
    if (u.host) lines.push([I.on, `${nameOf(u.host.slug)} #${u.host.id}`]);
    if (u.attachments?.length) lines.push([I.carries, u.attachments.map((a) => nameOf(a.slug)).join(', ')]);
    if (d.pollution) {
      lines.push([I.emission, `${fmtAmount(u.emission)} ${S.perMin}${u.scrub ? ` ${I.scrubbed(Math.round(u.scrub * 100))}` : ''}`]);
      // J6: what this building pays in carbon fees now.
      lines.push([I.carbonFee, `${money(u.emission * this.sim.carbonFee)} ${S.perMin}`]);
    }
    return lines;
  }

  /**
   * Refreshes the open popup: only the values change while the rows stay the same (no objects are created);
   * a new row set (an attachment added, the language changed) or another building builds it again.
   */
  refreshInfo() {
    const u = this.info && this.sim.unit(this.info.id);
    if (!u) { this.closeInfo(); return; }
    const lines = this.infoLines(u);
    const layout = this.infoLayout;
    // The switch label follows the state, and whether an energy shutdown may be switched on again.
    const mine = u.owner === this.sim.viewer && !this.session.spectator;   // a spectator owns nothing
    const rows = `${lines.map(([k]) => k).join('|')}|${u.off}|${mine && u.off && this.sim.canSwitchOn(u.id).ok}`;
    if (!layout || layout.id !== u.id || layout.rows !== rows) { this.drawInfo(u, lines, rows); return; }
    for (const [n, [, v, c]] of lines.entries()) {
      const t = layout.values[n];
      if (t.text !== v) t.setText(v);
      // A value that wraps onto more or fewer lines moves the rows below it: lay the popup out again.
      if (t.height !== layout.heights[n]) { this.drawInfo(u, lines, rows); return; }
      if (t.style.color !== (c ?? T.c.text)) t.setColor(c ?? T.c.text);
    }
  }

  closeInfo() {
    this.info = null;
    this.infoLayout = null;
    this.infoUi.clear();
    this.session.deselect();
  }

  drawInfo(u, lines, rows) {
    const sim = this.sim;
    const d = u.def;
    const ui = this.infoUi;
    ui.clear();
    const I = S.info;
    const w = 380, lineH = 24, rowGap = 6;
    // Multiplayer (spec/dashboard.md#tulajdonos-többjátékos-mód-jóváhagyva-2026-12-08): a strip in the owner's colour
    // and an owner line; another player's building shows its data but has no switch and no DESTROY.
    const multi = isMultiplayer(sim);
    const mine = u.owner === sim.viewer && !this.session.spectator;   // a spectator gets no switch and no DESTROY
    const ownerH = multi ? 22 : 0;
    const ctl = mine && !u.sold;   // a sold unit (multiplayer, out or game over) cannot be switched or destroyed
    const sw = ctl && u.switchable;   // production switch above DESTROY (not for vehicles)
    // Values are made first, so a value wrapping onto several lines pushes the rows below it down.
    const values = lines.map(([, v, c]) => ui.text(0, 0, v, { size: T.f.m, color: c ?? T.c.text, wrap: w - 134, lineSpacing: 4 }));
    const heights = values.map((t) => t.height);
    const rowH = heights.map((th) => Math.max(lineH, th + rowGap));
    const rowsH = rowH.reduce((a, b) => a + b, 0);
    const h = 64 + ownerH + rowsH + (ctl ? 56 : 44) + (sw ? 44 : 0);
    const x = Phaser.Math.Clamp(this.info.x + 18, 8, this.scale.width - w - 8);
    const y = Phaser.Math.Clamp(this.info.y - 20, BAR_H + 8, this.scale.height - h - 8);
    // The panel sits under the values made above (same Ui depth, so a lower depth for the background).
    const bg = ui.rect(x, y, w, h, T.panel, 0.96, { stroke: 2, strokeColor: T.line, radius: 8 });
    bg.setDepth(ui.depth - 0.5);
    ui.blocker(x, y, w, h);
    ui.text(x + 16, y + 12, nameOf(d.slug).toUpperCase(), { size: T.f.lg, bold: true, color: T.c.accent });
    ui.text(x + 16, y + 36, `${categoryName(d.category)}${u.p.starter ? ` · ${I.starting}` : ''}`, { size: T.f.s, color: T.c.dim });
    ui.button(x + w - 40, y + 10, 28, 28, 'X', () => this.time.delayedCall(0, () => this.session.deselect()), { style: 'plain', size: T.f.ml });
    if (multi) {
      ui.rect(x + 2, y + 2, w - 4, 5, playerColor(sim, u.owner), 1, { radius: 3 });
      const P = S.players;
      ui.text(x + 16, y + 56, mine ? P.yours : P.owner(playerName(sim, u.owner)), { size: T.f.s, bold: true, color: playerCss(sim, u.owner) });
    }
    let rowY = y + 59 + ownerH;
    lines.forEach(([k], n) => {
      ui.text(x + 16, rowY + 3, k.toUpperCase(), { size: T.f.xs, bold: true, color: T.c.dim });
      values[n].setPosition(x + 118, rowY);
      rowY += rowH[n];
    });
    if (sw) {
      // A consumer the energy rule switched off goes back on only if the production can sustain it.
      const chk = u.off ? sim.canSwitchOn(u.id) : { ok: true };
      const label = u.off ? (chk.ok ? S.info.switchOn : S.info.switchOnNeed(fmtAmount(chk.deficit), Math.ceil(chk.storedNeeded))) : S.info.switchOff;
      ui.button(x + 16, y + h - 92, w - 32, 36, label, () => {
        this.time.delayedCall(0, () => {
          const r = this.session.command({ type: 'setOff', id: u.id, off: !u.off });
          if (!r.ok && r.reason) this.toast(reasonText(r.reason), 'bad');
          this.infoLayout = null; this.refreshInfo();
        });
      }, { style: u.off ? 'filled' : 'outline', size: u.off && !chk.ok ? T.f.sm : T.f.ml, enabled: chk.ok, fit: false });
    }
    if (!ctl) {
      ui.text(x + w / 2, y + h - 26, mine ? S.status.sold : S.players.foreign, { size: T.f.sm, bold: true, color: T.c.dim, origin: [0.5, 0.5] });
      this.infoLayout = { id: u.id, rows, values, heights };
      return;
    }
    const refund = Math.floor(u.p.paid * BALANCE.destroyRefund);
    ui.button(x + 16, y + h - 48, w - 32, 36, `${S.destroy}  (+${money(refund)})`, () => {
      this.time.delayedCall(0, () => { this.session.command({ type: 'destroy', id: u.id }); this.session.deselect(); });
    }, { style: 'danger', size: T.f.ml });
    this.infoLayout = { id: u.id, rows, values, heights };
  }

  // ---------- toasts ----------
  // ---------- speed and pause votes (multiplayer) ----------
  /**
   * The open vote under the bar (spec/multiplayer.md#idő-sebesség-szünet): who proposed what, the ballots so far and
   * the time left, with YES / NO for a player who has not voted. Redrawn only when one of these changes.
   */
  updateVote() {
    const drv = this.session.net ? /** @type {any} */ (this.session.driver) : null;
    // The vote after an elimination comes first; a spectator without a vote to watch gets a strip instead.
    /** @type {import('../session/LedgerDriver.js').OpenOut | null} */
    const out = drv?.openOut ?? null;
    if (out) { this.drawOutVote(drv, out); return; }
    /** @type {import('../session/LedgerDriver.js').OpenVote | null} */
    const open = drv?.openVote ?? null;
    if (!open && drv && (this.sim.me.out || this.session.spectator) && !this.sim.ended) { this.drawSpectator(); return; }
    if (!open) { if (this.voteKey !== null) { this.voteKey = null; this.voteUi.clear(); } return; }
    const left = Math.max(0, Math.ceil((open.endsAt - this.session.net.conn.serverNow()) / 1000));
    const canVote = open.mine === null && !this.sim.me.out && !this.session.spectator;
    const key = `${open.k}|${open.yes}|${open.no}|${open.mine}|${left}|${canVote}|${this.scale.width}|${S.hud.paused}`;
    if (key === this.voteKey) return;
    this.voteKey = key;
    const V = S.votes, ui = this.voteUi;
    ui.clear();
    const W = this.scale.width, w = 440, h = canVote ? 112 : 74, x = (W - w) / 2, y = BAR_H + 74;
    ui.rect(x, y, w, h, T.navy, 0.94, { stroke: 1, radius: 10 });
    ui.blocker(x, y, w, h);
    const v = open.vote;
    const who = playerName(this.sim, v.by);
    const what = v.kind === 'speed' ? V.speed(who, v.value) : v.value ? V.pause(who) : V.resume(who);
    ui.text(x + 16, y + 12, what, { size: T.f.l, bold: true, wrap: w - 32 });
    const mine = open.mine === null ? '' : ` · ${open.mine ? V.youYes : V.youNo}`;
    ui.text(x + 16, y + 42, `${V.tally(open.yes, open.no, v.n)} · ${V.left(left)}${mine}`, { size: T.f.sm, color: T.c.dim });
    if (canVote) {
      const bw = (w - 44) / 2;
      ui.button(x + 16, y + 66, bw, 34, V.no, () => drv.vote(false), { style: 'outline', size: T.f.m });
      ui.button(x + 28 + bw, y + 66, bw, 34, V.yes, () => drv.vote(true), { style: 'filled', size: T.f.m });
    }
  }

  /**
   * The vote after an elimination (spec/multiplayer.md#kiesés-és-a-játék-vége): who is out, CONTINUE / END for the
   * players still in the race, the ballots so far and the time left. The game stands meanwhile.
   * @param {any} drv @param {import('../session/LedgerDriver.js').OpenOut} out
   */
  drawOutVote(drv, out) {
    const left = Math.max(0, Math.ceil((out.endsAt - this.session.net.conn.serverNow()) / 1000));
    const key = `out|${out.tick}|${out.yes}|${out.no}|${out.mine}|${left}|${out.canVote}|${this.scale.width}|${S.outs.go}`;
    if (key === this.voteKey) return;
    this.voteKey = key;
    const O = S.outs, ui = this.voteUi;
    ui.clear();
    const W = this.scale.width, w = Math.min(520, W - 40), h = out.canVote ? 150 : 108, x = (W - w) / 2, y = BAR_H + 74;
    ui.rect(x, y, w, h, T.navy, 0.96, { stroke: 1, radius: 10 });
    ui.blocker(x, y, w, h);
    const who = out.players.map((id) => playerName(this.sim, id)).join(', ');
    ui.text(x + 16, y + 12, O.question(who), { size: T.f.l, bold: true, color: T.c.warn, wrap: w - 32 });
    const mine = out.mine === null ? '' : ` · ${out.mine ? O.youYes : O.youNo}`;
    ui.text(x + 16, y + 42, `${O.tally(out.yes, out.no, out.n)}${mine}`, { size: T.f.sm, color: T.c.text });
    ui.text(x + 16, y + 64, O.waiting, { size: T.f.s, color: T.c.dim, wrap: w - 32 });
    ui.text(x + 16, y + 82, O.left(left), { size: T.f.s, color: T.c.dim, wrap: w - 32 });
    if (out.canVote) {
      const bw = (w - 44) / 2;
      ui.button(x + 16, y + 104, bw, 34, O.end, () => drv.voteOut(false), { style: 'outline', size: T.f.m });
      ui.button(x + 28 + bw, y + 104, bw, 34, O.go, () => drv.voteOut(true), { style: 'filled', size: T.f.m });
    }
  }

  /** A strip for a player who is out and watches the others. */
  drawSpectator() {
    // A player who is out, or a spectator who came into the running game (it sees the first player's company).
    const label = this.session.spectator ? S.outs.watching(playerName(this.sim, this.sim.viewer)) : S.outs.spectator;
    const key = `spectator|${this.scale.width}|${label}`;
    if (key === this.voteKey) return;
    this.voteKey = key;
    const ui = this.voteUi;
    ui.clear();
    const W = this.scale.width;
    const t = ui.text(W / 2, BAR_H + 84, label, { size: T.f.m, bold: true, color: T.c.warn, origin: [0.5, 0] });
    ui.rect(W / 2 - t.width / 2 - 14, BAR_H + 76, t.width + 28, t.height + 16, T.navy, 0.9, { radius: 6 }).setDepth(54);   // under the text (layer 55)
  }

  /**
   * The money bonus button under the bar's right end (single player, CrazyGames, rewarded ads allowed): BONUS +$X
   * when it can be taken, a countdown until then (docs/crazy-games/requirements/04-ads.md: not too often, with a timer).
   */
  updateBonus() {
    const s = this.session;
    const offered = s.bonusOffered;
    const wait = offered ? s.bonusWait() : 0;
    const R = S.rewards;
    const label = !offered ? '' : s.adBusy ? R.playing : wait > 0 ? R.bonusIn(Math.ceil(wait / 1000)) : R.bonus(money(this.sim.rewardBonus));
    const key = `${label}|${this.scale.width}`;
    if (key === this.bonusKey) return;
    this.bonusKey = key;
    this.bonusUi.clear();
    if (!label) return;
    const w = 220, x = this.scale.width - w - 16;
    this.bonusUi.blocker(x, BAR_H + 8, w, 36);
    this.bonusUi.button(x, BAR_H + 8, w, 36, label, () => s.claimBonus(), { style: wait > 0 || s.adBusy ? 'outline' : 'filled', size: T.f.m, enabled: wait <= 0 && !s.adBusy });
  }

  toast(message, kind = 'info', ms = 1800) {
    this.toastUi.clear();
    const W = this.scale.width;
    const t = this.toastUi.text(W / 2, BAR_H + 40, message, { size: T.f.l, bold: true, color: kind === 'bad' ? T.c.bad : T.c.text, origin: [0.5, 0], align: 'center', wrap: Math.min(760, W - 80) });
    const bg = this.toastUi.rect(W / 2 - t.width / 2 - 14, BAR_H + 32, t.width + 28, t.height + 16, T.navy, 0.9, { radius: 6 });
    bg.setDepth(59);
    this.toastTimer?.remove();
    this.toastTimer = this.time.delayedCall(ms, () => this.toastUi.clear());
  }
}
