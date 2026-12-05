// HUD (spec/dashboard.md#hud-állandó-kijelző): money, energy balance, the single CO2 score, days,
// PAUSE/START and a dashboard button; also the placement hint, the building info popup and toasts.
import Phaser from 'phaser';
import { Ui, T, money, num } from '../ui/Ui.js';
import { services } from '../services.js';
import { S } from '../strings.js';
import { listRates, fmtAmount } from '../ui/describe.js';
import { BALANCE } from '../config/balance.js';
import { DEF } from '../config/buildings.js';

const BAR_H = 52;

export class HudScene extends Phaser.Scene {
  constructor() { super('Hud'); }

  create() {
    this.ui = new Ui(this);
    this.infoUi = new Ui(this, 50);
    this.hintUi = new Ui(this, 40);
    this.toastUi = new Ui(this, 60);
    this.infoId = null;
    this.debug = false;
    this.last = {};
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.input.keyboard.on('keydown-F3', () => { this.debug = !this.debug; this.needsBuild = true; });
    this.offSim = services.sim.on((e) => { if (e.type === 'destroy' && e.unit.id === this.infoId) this.hideInfo(); });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.scale.off('resize', this.onResize); this.offSim(); });
  }

  get game3() { return this.scene.get('Game'); }

  build() {
    const ui = this.ui;
    ui.clear();
    const W = this.scale.width;
    ui.rect(0, 0, W, BAR_H, T.navy, 0.88);
    ui.blocker(0, 0, W, BAR_H);
    const cells = [['MONEY', 'money'], ['ENERGY', 'energy'], ['CO₂', 'co2'], ['DAY', 'day'], ['STORAGE', 'storage']];
    const cw = Math.min(190, (W - 360) / cells.length);
    this.fields = {};
    cells.forEach(([label, key], k) => {
      const x = 16 + k * cw;
      ui.text(x, 6, label, { size: 11, bold: true, color: T.c.dim });
      this.fields[key] = ui.text(x, 22, '', { size: 18, bold: true });
    });
    this.pauseBtn = ui.button(W - 330, 9, 130, 34, S.pause, () => this.game3.togglePause(), { style: 'outline', size: 15 });
    ui.button(W - 188, 9, 172, 34, `${S.dashboard} [Tab]`, () => this.game3.toggleDashboard(), { style: 'filled', size: 14 });
    this.pausedLabel = ui.text(W / 2, BAR_H + 12, '', { size: 16, bold: true, color: T.c.warn, origin: [0.5, 0] });
    this.debugText = this.debug ? ui.text(12, this.scale.height - 28, '', { size: 13, color: T.c.dim }) : null;
    this.last = {};
  }

  set(key, value, color) {
    const f = this.fields[key];
    if (this.last[key] !== value) { f.setText(value); this.last[key] = value; }
    if (color && this.last[`${key}-c`] !== color) { f.setColor(color); this.last[`${key}-c`] = color; }
  }

  update(_t, delta) {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
    const sim = services.sim, g = this.game3;
    if (!sim || !g) return;
    const bal = sim.energyBalance();
    this.set('money', money(sim.money));
    this.set('energy', `${bal >= 0 ? '+' : ''}${num(bal, 1)}/min · ${Math.floor(sim.state.stock.energy)}`, bal >= 0 ? T.c.good : T.c.bad);
    this.set('co2', num(sim.state.co2, 1));
    this.set('day', String(sim.day));
    const used = sim.used(), cap = sim.capacity();
    this.set('storage', `${Math.floor(used)} / ${cap}`, used >= cap - 0.5 ? T.c.warn : T.c.text);
    const label = sim.paused ? S.start : S.pause;
    if (this.last.pause !== label) { this.pauseBtn.setLabel(label); this.last.pause = label; }
    const pausedText = sim.paused ? 'PAUSED' : '';
    if (this.last.paused !== pausedText) { this.pausedLabel.setText(pausedText); this.last.paused = pausedText; }
    if (this.debugText) {
      const st = services.world.stats;
      this.debugText.setText(`${Math.round(this.game.loop.actualFps)} fps · ${st.calls} draw calls · ${Math.round(st.triangles / 1000)}k triangles · particle cap ${st.particles} · fog ${sim.fogLevel().toFixed(2)}`);
    }
    this.updateHint();
    this.infoTimer = (this.infoTimer ?? 0) + delta;
    if (this.infoId && this.infoTimer > 400) { this.infoTimer = 0; this.drawInfo(); }
  }

  // ---------- placement hint ----------
  updateHint() {
    const g = this.game3;
    const key = g.placing ? `${g.placing}|${g.ghostInfo?.total}|${g.ghostInfo?.ok}|${g.ghostInfo?.reason}|${g.ghostInfo?.warning}|${this.scale.width}` : '';
    if (key === this.lastHint) return;
    this.lastHint = key;
    this.hintUi.clear();
    if (!g.placing) return;
    const W = this.scale.width, H = this.scale.height;
    const info = g.ghostInfo;
    let text = `Placing ${DEF[g.placing].name}`;
    if (info) {
      text += ` · ${money(info.price)}`;
      if (info.fine) text += ` + ${money(info.fine)} fine (decorated cells)`;
      if (!info.ok) text += ` · ${info.reason}`;
      else if (info.warning) text += ` · ${info.warning}`;
    }
    const w = Math.min(W - 40, 860);
    this.hintUi.rect((W - w) / 2, H - 86, w, 66, T.navy, 0.9, { radius: 8 });
    this.hintUi.text(W / 2, H - 72, text, { size: 16, bold: true, color: info && !info.ok ? T.c.bad : info?.warning ? T.c.warn : T.c.text, origin: [0.5, 0] });
    this.hintUi.text(W / 2, H - 46, 'Click to build · hold SHIFT to build more · right click or Esc to cancel', { size: 13, color: T.c.dim, origin: [0.5, 0] });
  }

  // ---------- building info popup ----------
  showInfo(id, x, y) {
    this.infoId = id;
    this.infoPos = { x, y };
    this.drawInfo();
  }

  hideInfo() {
    this.infoId = null;
    this.infoUi.clear();
  }

  drawInfo() {
    const sim = services.sim;
    const u = sim?.unit(this.infoId);
    this.infoUi.clear();
    if (!u) { this.infoId = null; return; }
    const d = u.def;
    const ui = this.infoUi;
    const lines = [];
    const pct = u.ratio > 0 && u.ratio < 1 ? ` (${Math.round(u.ratio * 100)}%)` : '';
    lines.push(['Status', S.status[u.status] + pct, u.status === 'ok' ? T.c.good : u.ratio > 0 ? T.c.warn : T.c.bad]);
    const boost = u.excavator ? 1 + BALANCE.excavatorBoost : 1;
    if (Object.keys(d.produces).length) lines.push(['Produces', `${listRates(d.produces, u.ratio * boost)} / min`]);
    if (Object.keys(d.needs).length) lines.push(['Uses', `${listRates(d.needs, u.ratio)} / min (needs ${listRates(d.needs)})`]);
    if (d.effect) lines.push(['Effect', d.effect]);
    if (u.excavator) lines.push(['Excavator', '+50% output']);
    if (d.excavator) lines.push(['Mine', u.mine ? `Coal mine #${u.mine.id}` : 'NO MINE']);
    if (d.pollution) lines.push(['Emission', `${fmtAmount(u.emission)} / min${u.scrub ? ` (scrubbed -${Math.round(u.scrub * 100)}%)` : ''}`]);
    const w = 380, lineH = 24;
    const h = 64 + lines.length * lineH + 56;
    const x = Phaser.Math.Clamp(this.infoPos.x + 18, 8, this.scale.width - w - 8);
    const y = Phaser.Math.Clamp(this.infoPos.y - 20, BAR_H + 8, this.scale.height - h - 8);
    ui.rect(x, y, w, h, T.panel, 0.96, { stroke: 2, strokeColor: T.line, radius: 8 });
    ui.blocker(x, y, w, h);
    ui.text(x + 16, y + 12, d.name.toUpperCase(), { size: 18, bold: true, color: T.c.accent });
    ui.text(x + 16, y + 36, `${d.category}${u.p.starter ? ' · starting building' : ''}`, { size: 12, color: T.c.dim });
    ui.button(x + w - 40, y + 10, 28, 28, 'X', () => this.time.delayedCall(0, () => this.hideInfo()), { style: 'plain', size: 15 });
    lines.forEach(([k, v, c], n) => {
      ui.text(x + 16, y + 62 + n * lineH, k.toUpperCase(), { size: 11, bold: true, color: T.c.dim });
      ui.text(x + 104, y + 59 + n * lineH, v, { size: 14, color: c ?? T.c.text, wrap: w - 120 });
    });
    const refund = Math.floor(u.p.paid * BALANCE.destroyRefund);
    ui.button(x + 16, y + h - 48, w - 32, 36, `${S.destroy}  (+${money(refund)})`, () => {
      this.time.delayedCall(0, () => { sim.destroy(u.id); this.hideInfo(); });
    }, { style: 'danger', size: 15 });
  }

  // ---------- toasts ----------
  toast(message, kind = 'info') {
    this.toastUi.clear();
    const W = this.scale.width;
    const t = this.toastUi.text(W / 2, BAR_H + 40, message, { size: 16, bold: true, color: kind === 'bad' ? T.c.bad : T.c.text, origin: [0.5, 0] });
    const bg = this.toastUi.rect(W / 2 - t.width / 2 - 14, BAR_H + 32, t.width + 28, t.height + 16, T.navy, 0.9, { radius: 6 });
    bg.setDepth(59);
    this.toastTimer?.remove();
    this.toastTimer = this.time.delayedCall(1800, () => this.toastUi.clear());
  }
}
