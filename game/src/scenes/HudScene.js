// HUD (spec/dashboard.md#hud-állandó-kijelző): money, energy balance, the single CO2 score, days,
// game speed (1x / 2x / 5x), pause/play emblem and a dashboard button; also the placement hint, the building
// info popup, toasts and the one-off scrubber tip. Also the camera's cell next to the storage, and a marker at the
// screen edge for every building whose eye is on (BUILDINGS page) while it is off the screen.
import Phaser from 'phaser';
import * as THREE from 'three';
import { Ui, T, money, num } from '../ui/Ui.js';
import { S, nameOf, effectOf, categoryName, reasonText } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { listRates, perMin, fmtAmount } from '../ui/describe.js';
import { BALANCE } from '../config/balance.js';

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
    this.markers = [];
    this.markerKey = null;
    this.markerPos = new THREE.Vector3();
    this.info = null;   // { id, x, y } of the open info popup
    this.debug = false;
    this.last = {};
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.input.keyboard.on('keydown-F3', () => { this.debug = !this.debug; this.needsBuild = true; });
    const s = this.session;
    const onSelect = (id, x, y) => { this.info = { id, x, y }; this.infoLayout = null; this.refreshInfo(); };
    const onDeselect = () => { this.info = null; this.infoLayout = null; this.infoUi.clear(); };
    const onToast = (text, kind) => this.toast(text, kind);
    const onTracked = () => { this.markerKey = null; };
    s.on('select', onSelect).on('deselect', onDeselect).on('toast', onToast).on('tracked', onTracked);
    // A new language redraws everything.
    this.offSettings = settings.on((k) => { if (k === 'language') { this.needsBuild = true; this.lastHint = null; this.infoLayout = null; if (this.info) this.refreshInfo(); } });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.onResize);
      s.off('select', onSelect).off('deselect', onDeselect).off('toast', onToast).off('tracked', onTracked);
      this.offSettings();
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
    const cells = [[H.money, 'money'], [H.energy, 'energy'], [H.co2(BALANCE.co2Lethal), 'co2'], [H.day, 'day'], [H.storage, 'storage'], [H.camera, 'camera']];
    const speeds = BALANCE.speeds, sw = 42;
    const speedX = W - 244 - speeds.length * (sw + 4);
    const cw = Math.min(190, (speedX - 24) / cells.length);
    this.fields = {};
    cells.forEach(([label, key], k) => {
      const x = 16 + k * cw;
      // Red flash behind the CO2 value from the warning level (spec/game-dilemma.md).
      if (key === 'co2') { this.co2Flash = ui.rect(x - 8, 4, cw - 10, BAR_H - 8, 0xff3030, 1, { radius: 6 }); this.co2Flash.setAlpha(0); }
      ui.text(x, 6, label, { size: 11, bold: true, color: T.c.dim });
      this.fields[key] = ui.text(x, 22, '', { size: 18, bold: true });
    });
    // Game speed: 1x / 2x / 5x (keys 1 / 2 / 3).
    speeds.forEach((v, k) => ui.button(speedX + k * (sw + 4), 9, sw, 34, `${v}×`, () => this.sim.setSpeed(v),
      { style: 'outline', size: 14, selected: this.sim.speed === v, fit: false }));
    this.shownSpeed = this.sim.speed;
    // Pause / play emblem instead of a text label.
    this.pauseBtn = ui.iconButton(W - 236, 9, 34, this.sim.paused ? 'play' : 'pause', () => this.session.togglePause());
    ui.button(W - 188, 9, 172, 34, `${S.dashboard} [Tab]`, () => this.session.toggleDashboard(), { style: 'filled', size: 14 });
    this.pausedLabel = ui.text(W / 2, BAR_H + 12, '', { size: 16, bold: true, color: T.c.warn, origin: [0.5, 0] });
    this.debugText = this.debug ? ui.text(12, this.scale.height - 28, '', { size: 13, color: T.c.dim }) : null;
    this.last = {};
  }

  set(key, value, color) {
    const f = this.fields[key];
    if (this.last[key] !== value) { f.setText(value); this.last[key] = value; }
    if (color && this.last[`${key}-c`] !== color) { f.setColor(color); this.last[`${key}-c`] = color; }
  }

  update(time, delta) {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
    const sim = this.sim;
    const bal = sim.energyBalance();
    this.set('money', money(sim.money));
    this.set('energy', `${bal >= 0 ? '+' : ''}${num(bal, 1)} ${S.perMin} · ${Math.floor(sim.stock('energy'))}`, bal >= 0 ? T.c.good : T.c.bad);
    const pct = sim.co2Percent;
    // Normal below 10%, yellow from 10%, flashing red from the warning level (15%); 20% is game over.
    const warn = pct >= BALANCE.co2Warn;
    const blink = warn && Math.floor(time / 350) % 2 === 0;
    this.set('co2', `${pct.toFixed(2)}%`, warn ? (blink ? '#ffffff' : T.c.bad) : pct >= BALANCE.co2Warn - 5 ? T.c.warn : T.c.text);
    this.co2Flash?.setAlpha(blink ? 0.55 : 0);
    this.set('day', String(sim.day));
    const used = sim.used(), cap = sim.capacity();
    this.set('storage', `${Math.floor(used)} / ${cap}`, used >= cap - 0.5 ? T.c.warn : T.c.text);
    const cam = this.session.world.cameraCell;
    this.set('camera', `${cam.x}, ${cam.z}`);
    this.updateMarkers();
    this.pauseBtn.setKind(sim.paused ? 'play' : 'pause');
    if (this.shownSpeed !== sim.speed) this.needsBuild = true;
    this.scrubTip(time);
    const pausedText = sim.playerPaused && !sim.ended ? S.hud.paused : '';
    if (this.last.paused !== pausedText) { this.pausedLabel.setText(pausedText); this.last.paused = pausedText; }
    if (this.debugText) {
      const st = this.session.world.stats;
      this.debugText.setText(`${Math.round(this.game.loop.actualFps)} fps · ${st.calls} draw calls · ${Math.round(st.triangles / 1000)}k triangles · particle cap ${st.particles} · fog ${sim.fogLevel().toFixed(2)}`);
    }
    this.updateHint();
    this.infoTimer = (this.infoTimer ?? 0) + delta;
    if (this.info && this.infoTimer > 400) { this.infoTimer = 0; this.refreshInfo(); }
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

  /** A tip when CO2 grows and no scrubber stands yet (spec/buildings-and-tech-tree.md#légszűrők). */
  scrubTip(time) {
    if (time - (this.tipChecked ?? 0) < 1000) return;   // real time: delta is smoothed on slow frames
    this.tipChecked = time;
    const sim = this.sim;
    const s = this.session;
    s.scrubTips ??= 0;
    if (s.scrubTips >= SCRUB_TIP_AT.length || sim.co2Percent < SCRUB_TIP_AT[s.scrubTips]) return;
    s.scrubTips++;
    if (sim.units.some((u) => u.def.scrub)) return;
    const unlocked = sim.isUnlocked('scrubber-dry') || sim.isUnlocked('scrubbers');
    this.toast(unlocked ? S.hud.scrubTipBuild : S.hud.scrubTipUnlock, 'info', TIP_MS);
  }

  // ---------- placement hint ----------
  updateHint() {
    const pl = this.session.placement;
    const info = pl.info;
    const key = pl.slug ? `${pl.slug}|${pl.rot}|${info?.total}|${info?.ok}|${info?.reason}|${info?.warning}|${this.scale.width}` : '';
    if (key === this.lastHint) return;
    this.lastHint = key;
    this.hintUi.clear();
    if (!pl.slug) return;
    const W = this.scale.width, H = this.scale.height;
    let text = S.hud.placing(nameOf(pl.slug));
    if (info) {
      text += ` · ${money(info.price)}`;
      if (info.fine) text += ` ${S.hud.fine(money(info.fine))}`;
      if (!info.ok) text += ` · ${reasonText(info.reason)}`;
      else if (info.warning) text += ` · ${reasonText(info.warning)}`;
    }
    const w = Math.min(W - (pl.canRotate ? 120 : 40), 860);   // room for the turn button
    this.hintUi.rect((W - w) / 2, H - 86, w, 66, T.navy, 0.9, { radius: 8 });
    this.hintUi.text(W / 2, H - 72, text, { size: 16, bold: true, color: info && !info.ok ? T.c.bad : info?.warning ? T.c.warn : T.c.text, origin: [0.5, 0] });
    this.hintUi.text(W / 2, H - 46, pl.canRotate ? `${S.hud.placeHelp} · ${S.hud.rotateHelp}` : S.hud.placeHelp, { size: 13, color: T.c.dim, origin: [0.5, 0] });
    // Turn button for pointer users (buildings only), right of the hint.
    if (pl.canRotate) {
      this.hintUi.button((W + w) / 2 + 10, H - 80, 54, 54, '⟳', () => pl.rotate(1), { style: 'outline', size: 26, fit: false });
    }
  }

  // ---------- building info popup (opened and closed through the session: 'select' / 'deselect') ----------
  /** [label, value, colour?] rows of the info popup for a unit. */
  infoLines(u) {
    const d = u.def, I = S.info, lines = [];
    const pct = u.ratio > 0 && u.ratio < 1 ? ` (${Math.round(u.ratio * 100)}%)` : '';
    lines.push([I.status, S.status[u.status] + pct, u.status === 'ok' ? T.c.good : u.ratio > 0 ? T.c.warn : T.c.bad]);
    const boost = u.excavator ? 1 + BALANCE.excavatorBoost : 1;
    if (Object.keys(d.produces).length) lines.push([I.produces, perMin(d.produces, u.ratio * boost)]);
    if (Object.keys(d.needs).length) lines.push([I.uses, `${perMin(d.needs, u.ratio)} ${I.needs(listRates(d.needs))}`]);
    if (effectOf(d.slug)) lines.push([I.effect, effectOf(d.slug)]);
    if (u.excavator) lines.push([I.excavator, I.excavatorBoost]);
    if (u.host) lines.push([I.on, `${nameOf(u.host.slug)} #${u.host.id}`]);
    if (u.attachments?.length) lines.push([I.carries, u.attachments.map((a) => nameOf(a.slug)).join(', ')]);
    if (d.pollution) lines.push([I.emission, `${fmtAmount(u.emission)} ${S.perMin}${u.scrub ? ` ${I.scrubbed(Math.round(u.scrub * 100))}` : ''}`]);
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
    const rows = lines.map(([k]) => k).join('|');
    if (!layout || layout.id !== u.id || layout.rows !== rows) { this.drawInfo(u, lines, rows); return; }
    lines.forEach(([, v, c], n) => {
      const t = layout.values[n];
      if (t.text !== v) t.setText(v);
      if (t.style.color !== (c ?? T.c.text)) t.setColor(c ?? T.c.text);
    });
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
    const w = 380, lineH = 24;
    const h = 64 + lines.length * lineH + 56;
    const x = Phaser.Math.Clamp(this.info.x + 18, 8, this.scale.width - w - 8);
    const y = Phaser.Math.Clamp(this.info.y - 20, BAR_H + 8, this.scale.height - h - 8);
    ui.rect(x, y, w, h, T.panel, 0.96, { stroke: 2, strokeColor: T.line, radius: 8 });
    ui.blocker(x, y, w, h);
    ui.text(x + 16, y + 12, nameOf(d.slug).toUpperCase(), { size: 18, bold: true, color: T.c.accent });
    ui.text(x + 16, y + 36, `${categoryName(d.category)}${u.p.starter ? ` · ${I.starting}` : ''}`, { size: 12, color: T.c.dim });
    ui.button(x + w - 40, y + 10, 28, 28, 'X', () => this.time.delayedCall(0, () => this.session.deselect()), { style: 'plain', size: 15 });
    const values = lines.map(([k, v, c], n) => {
      ui.text(x + 16, y + 62 + n * lineH, k.toUpperCase(), { size: 11, bold: true, color: T.c.dim });
      return ui.text(x + 118, y + 59 + n * lineH, v, { size: 14, color: c ?? T.c.text, wrap: w - 134 });
    });
    const refund = Math.floor(u.p.paid * BALANCE.destroyRefund);
    ui.button(x + 16, y + h - 48, w - 32, 36, `${S.destroy}  (+${money(refund)})`, () => {
      this.time.delayedCall(0, () => { sim.destroy(u.id); this.session.deselect(); });
    }, { style: 'danger', size: 15 });
    this.infoLayout = { id: u.id, rows, values };
  }

  // ---------- toasts ----------
  toast(message, kind = 'info', ms = 1800) {
    this.toastUi.clear();
    const W = this.scale.width;
    const t = this.toastUi.text(W / 2, BAR_H + 40, message, { size: 16, bold: true, color: kind === 'bad' ? T.c.bad : T.c.text, origin: [0.5, 0], align: 'center', wrap: Math.min(760, W - 80) });
    const bg = this.toastUi.rect(W / 2 - t.width / 2 - 14, BAR_H + 32, t.width + 28, t.height + 16, T.navy, 0.9, { radius: 6 });
    bg.setDepth(59);
    this.toastTimer?.remove();
    this.toastTimer = this.time.delayedCall(ms, () => this.toastUi.clear());
  }
}
