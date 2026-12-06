// STATISTICS page (spec/dashboard.md#statistics, spec/in-game-menu/statistics.md):
// pie of the stock by sale value, a sell row per product with SELL ALL above them, non-sellable stock,
// a card per building type.
import { T, money } from '../../ui/Ui.js';
import { SELLABLE, NON_SELLABLE, spaceOf } from '../../config/products.js';
import { DEF } from '../../config/buildings.js';
import { BALANCE } from '../../config/balance.js';
import { perMin } from '../../ui/describe.js';
import { S, nameOf, effectOf, productName, categoryName } from '../../strings.js';

const STEP = 0.1;   // one press adds or removes 10% of the stock (javaslat); the bar can also be clicked or dragged

export function buildStatistics(ui, R, ctx) {
  const { sim, memory } = ctx;
  const L = S.stats;
  const pieW = Math.min(280, Math.round(R.w * 0.3));
  const rowH = 52;
  const rowsTop = R.y;
  const x0 = R.x + pieW + 24, rowW = R.w - pieW - 24;
  const refreshers = [];
  // Dragging a sell bar: the setter of the bar being dragged, fed by scene-level pointer moves.
  let dragging = null;
  const onMove = (ptr) => { if (dragging && ptr.isDown) dragging(ptr.x); };
  const onUp = () => { dragging = null; };
  ctx.scene.input.on('pointermove', onMove);
  ctx.scene.input.on('pointerup', onUp);

  // ---- pie: share of each product's sale value in the stock ----
  const radius = Math.min(100, (pieW - 40) / 2);
  const pcx = R.x + pieW / 2, pcy = R.y + radius + 16;
  const pie = ui.graphics();
  const pieLabel = ui.text(pcx, pcy, '', { size: 12, bold: true, align: 'center', origin: [0.5, 0.5] });
  const capText = ui.text(R.x, pcy + radius + 22, '', { size: 14 });
  refreshers.push(() => {
    pie.clear();
    const values = SELLABLE.map((p) => ({ p, v: sim.stock(p.key) * p.price }));
    const total = values.reduce((s, x) => s + x.v, 0);
    if (total <= 0) {
      pie.lineStyle(14, T.line, 1); pie.strokeCircle(pcx, pcy, radius - 7);
    } else {
      let a = -Math.PI / 2;
      for (const { p, v } of values) {
        if (v <= 0) continue;
        const b = a + (v / total) * Math.PI * 2;
        pie.fillStyle(p.color, 1); pie.slice(pcx, pcy, radius, a, b, false); pie.fillPath();
        a = b;
      }
      pie.fillStyle(T.panel, 1); pie.fillCircle(pcx, pcy, radius * 0.55);
    }
    pieLabel.setText(`${L.stockValue}\n${money(total)}`);
    capText.setText(L.storage(Math.floor(sim.used()), sim.capacity()));
  });

  // ---- non-sellable stock (read-only) ----
  const nsY = pcy + radius + 50;
  ui.text(R.x, nsY, L.notForSale, { size: 12, bold: true, color: T.c.dim });
  const nsTexts = NON_SELLABLE.map((p, k) => ui.text(R.x, nsY + 20 + k * 22, '', { size: 14 }));
  refreshers.push(() => NON_SELLABLE.forEach((p, k) => {
    const v = Math.floor(sim.stock(p.key));
    nsTexts[k].setText(spaceOf(p.key) > 1 ? `${productName(p.key)}: ${v}  ${L.spaceEach(spaceOf(p.key))}` : `${productName(p.key)}: ${v}`);
  }));

  // ---- sell rows ----
  const bonus = sim.vehicleBonus();
  ui.text(x0, rowsTop - 2, L.sellHeader(Math.round(bonus * 100)), { size: 12, bold: true, color: T.c.dim });
  // SELL ALL: everything above the operating reserves (approved 2026-12-06).
  const sellAllW = 150;
  const sellAllBtn = ui.button(x0 + rowW - sellAllW, rowsTop - 12, sellAllW, 26, L.sellAll, () => {
    const r = sim.sellAll();
    if (r.ok) for (const p of SELLABLE) memory.sell[p.key] = 0;
    refresh();
  }, { style: 'filled', size: 13, fit: false });
  refreshers.push(() => sellAllBtn.setEnabled(SELLABLE.some((p) => sim.sellable(p.key) > 0)));
  // Row: name | [-] gap bar gap [+] | SELL | reserve. The gaps keep the knob (radius 9) clear of the buttons.
  const nameW = 136, btn = 28, gapBtn = 20, sellW = 74, gapSell = 18, resW = 150;
  const minusX = x0 + nameW;
  const barX = minusX + btn + gapBtn;
  const barW = Math.max(80, rowW - nameW - (btn + gapBtn) * 2 - gapSell - sellW - gapSell - resW);
  const plusX = barX + barW + gapBtn;
  const sellX = plusX + btn + gapSell;
  const rx = sellX + sellW + gapSell;
  SELLABLE.forEach((p, k) => {
    const y = rowsTop + 18 + k * rowH;
    const has = () => Math.floor(sim.stock(p.key)) > 0;   // nothing to sell: the row is locked
    const frac = () => (has() ? memory.sell[p.key] ?? 0 : 0);
    const amount = () => Math.min(Math.round(frac() * sim.stock(p.key)), sim.sellable(p.key));
    const dot = ui.graphics(); dot.fillStyle(p.color, 1); dot.fillCircle(x0 + 7, y + 22, 7);
    ui.image(x0 + 26, y + 22, `icon-${p.icon}`, 20);
    ui.text(x0 + 40, y + 13, productName(p.key).toUpperCase(), { size: 14, bold: true });
    const amountText = ui.text(barX, y, '', { size: 13, bold: true });
    const minus = ui.button(minusX, y + 16, btn, btn, '-', () => { if (has()) { memory.sell[p.key] = Math.max(0, +(frac() - STEP).toFixed(2)); refresh(); } }, { size: 18 });
    const bar = ui.graphics();
    const setFrac = (px) => {
      if (!has()) return;
      memory.sell[p.key] = Math.round(Math.min(1, Math.max(0, (px - barX) / barW)) * 100) / 100;
      refresh();
    };
    ui.zone(barX - 10, y + 14, barW + 20, 32).on('pointerdown', (ptr) => { if (has()) { dragging = setFrac; setFrac(ptr.x); } });
    const plus = ui.button(plusX, y + 16, btn, btn, '+', () => { if (has()) { memory.sell[p.key] = Math.min(1, +(frac() + STEP).toFixed(2)); refresh(); } }, { size: 18 });
    const sellBtn = ui.button(sellX, y + 14, sellW, 32, S.sell, () => {
      const r = sim.sell(p.key, amount());
      if (r.ok) memory.sell[p.key] = 0;
      refresh();
    }, { style: 'filled', size: 14, fit: false });
    const resText = ui.text(rx + 22, y + 6, '', { size: 12, color: T.c.dim });
    ui.button(rx, y + 22, 20, 20, '‹', () => { sim.setReserve(p.key, sim.reserve(p.key) - 1); refresh(); }, { style: 'plain', size: 14, fit: false });
    ui.button(rx + resW - 24, y + 22, 20, 20, '›', () => { sim.setReserve(p.key, sim.reserve(p.key) + 1); refresh(); }, { style: 'plain', size: 14, fit: false });
    const resAmt = ui.text(rx + 22, y + 24, '', { size: 12 });
    refreshers.push(() => {
      const stock = Math.floor(sim.stock(p.key));
      const on = stock > 0;
      if (!on) memory.sell[p.key] = 0;
      const n = amount();
      amountText.setText(`${stock}${n ? `   ${L.preview(n, money(n * sim.sellPrice(p.key)))}` : ''}`);
      amountText.setAlpha(on ? 1 : 0.5);
      bar.clear();
      bar.fillStyle(T.line, on ? 1 : 0.45); bar.fillRoundedRect(barX, y + 22, barW, 16, 8);
      if (on) {
        if (frac() > 0) { bar.fillStyle(p.color, 1); bar.fillRoundedRect(barX, y + 22, Math.max(16, barW * frac()), 16, 8); }
        bar.fillStyle(0xffffff, 1); bar.fillCircle(barX + barW * frac(), y + 30, 9);
        bar.lineStyle(2, p.color, 1); bar.strokeCircle(barX + barW * frac(), y + 30, 9);
      }
      const reserve = sim.reserveAmount(p.key);
      if (reserve > 0 && on) {
        const rxp = barX + barW * Math.min(1, reserve / Math.max(1, sim.stock(p.key)));
        bar.lineStyle(2, 0xffffff, 0.8); bar.lineBetween(rxp, y + 19, rxp, y + 41);
      }
      minus.setEnabled(on);
      plus.setEnabled(on);
      sellBtn.setEnabled(n > 0);
      resText.setText(L.reserve(sim.reserve(p.key)));
      resAmt.setText(L.keeps(Math.ceil(reserve)));
    });
  });

  // ---- building type cards ----
  const cardsTop = Math.max(rowsTop + 18 + SELLABLE.length * rowH + 16, nsY + 20 + NON_SELLABLE.length * 22 + 16);
  const types = [...new Set(sim.units.map((u) => u.slug))].sort((a, b) => DEF[a].tier - DEF[b].tier || a.localeCompare(b));
  const cardH = 66, gap = 8;
  const visible = Math.max(1, Math.floor((R.y + R.h - cardsTop - 20) / (cardH + gap)));
  const maxScroll = Math.max(0, types.length - visible);
  const scroll = Math.min(memory.scroll.stats ?? 0, maxScroll);
  ui.text(R.x, cardsTop, L.buildings(sim.units.length, maxScroll > 0), { size: 12, bold: true, color: T.c.dim });
  types.slice(scroll, scroll + visible).forEach((slug, k) => {
    const d = DEF[slug];
    const y = cardsTop + 20 + k * (cardH + gap);
    ui.rect(R.x, y, R.w, cardH, T.panel2, 1, { radius: 8 });
    ui.image(R.x + 30, y + cardH / 2, `icon-${slug}`, 40);
    ui.text(R.x + 60, y + 10, nameOf(slug).toUpperCase(), { size: 15, bold: true });
    const count = ui.text(R.x + 60, y + 34, '', { size: 13, color: T.c.dim });
    const prod = ui.text(R.x + 300, y + 10, '', { size: 13, wrap: R.w - 320 });
    const use = ui.text(R.x + 300, y + 34, '', { size: 13, color: T.c.dim, wrap: R.w - 320 });
    refreshers.push(() => {
      const us = sim.unitsOf(slug);
      const avg = us.reduce((s, u) => s + u.ratio, 0) / Math.max(1, us.length);
      count.setText(`${us.length} × · ${categoryName(d.category)}${Object.keys(d.needs).length ? ` · ${L.running(Math.round(avg * 100))}` : ''}`);
      const produced = {}, inputs = {}, energy = {};
      for (const u of us) {
        const boost = u.excavator ? 1 + BALANCE.excavatorBoost : 1;
        for (const [p, q] of Object.entries(d.produces)) produced[p] = (produced[p] ?? 0) + q * u.ratio * boost;
        for (const [p, q] of Object.entries(d.needs)) (p === 'energy' ? energy : inputs)[p] = ((p === 'energy' ? energy : inputs)[p] ?? 0) + q * u.ratio;
      }
      prod.setText(L.produces(Object.keys(produced).length ? perMin(produced) : effectOf(slug) || '–'));
      use.setText(`${L.uses(Object.keys(inputs).length ? perMin(inputs) : '–')}   ·   ${L.needsToRun(Object.keys(energy).length ? perMin(energy) : L.nothing)}`);
    });
  });

  let timer = 0;
  const refresh = () => { for (const f of refreshers) f(); };
  refresh();
  return {
    destroy() { ctx.scene.input.off('pointermove', onMove); ctx.scene.input.off('pointerup', onUp); },
    refresh(dt) { timer += dt; if (timer > 250) { timer = 0; refresh(); } },
    wheel(dy, p) {
      if (p.y < cardsTop) return;
      memory.scroll.stats = Math.max(0, Math.min(maxScroll, scroll + Math.sign(dy)));
      if (memory.scroll.stats !== scroll) ctx.rebuild();
    },
  };
}
