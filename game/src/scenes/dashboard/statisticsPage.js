// STATISTICS page (spec/dashboard.md#statistics, spec/in-game-menu/statistics.md):
// pie of the stock by sale value, a sell row per product, non-sellable stock, a card per building type.
import { T, money } from '../../ui/Ui.js';
import { SELLABLE, NON_SELLABLE } from '../../config/products.js';
import { DEF } from '../../config/buildings.js';
import { BALANCE } from '../../config/balance.js';
import { listRates } from '../../ui/describe.js';
import { S } from '../../strings.js';

const STEP = 0.1;   // one press adds or removes 10% of the stock (javaslat)

export function buildStatistics(ui, R, ctx) {
  const { sim, memory } = ctx;
  const pieW = Math.min(280, Math.round(R.w * 0.3));
  const rowH = 52;
  const rowsTop = R.y;
  const x0 = R.x + pieW + 24, rowW = R.w - pieW - 24;
  const refreshers = [];

  // ---- pie: share of each product's sale value in the stock ----
  const radius = Math.min(100, (pieW - 40) / 2);
  const pcx = R.x + pieW / 2, pcy = R.y + radius + 16;
  const pie = ui.graphics();
  const pieLabel = ui.text(pcx, pcy, '', { size: 14, bold: true, align: 'center', origin: [0.5, 0.5] });
  const capText = ui.text(R.x, pcy + radius + 22, '', { size: 14 });
  refreshers.push(() => {
    pie.clear();
    const values = SELLABLE.map((p) => ({ p, v: sim.state.stock[p.key] * p.price }));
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
    pieLabel.setText(`STOCK VALUE\n${money(total)}`);
    capText.setText(`Storage: ${Math.floor(sim.used())} / ${sim.capacity()} units`);
  });

  // ---- non-sellable stock (read-only) ----
  const nsY = pcy + radius + 50;
  ui.text(R.x, nsY, 'NOT FOR SALE', { size: 12, bold: true, color: T.c.dim });
  const nsTexts = NON_SELLABLE.map((p, k) => ui.text(R.x, nsY + 20 + k * 22, '', { size: 14 }));
  refreshers.push(() => NON_SELLABLE.forEach((p, k) => {
    const v = Math.floor(sim.state.stock[p.key]);
    nsTexts[k].setText(p.key === 'spentFuel' ? `${p.name}: ${v} / ${BALANCE.spentFuelCapacity}` : `${p.name}: ${v}`);
  }));

  // ---- sell rows ----
  const bonus = sim.vehicleBonus();
  ui.text(x0, rowsTop - 2, `SELL${bonus ? `  (vehicle bonus +${Math.round(bonus * 100)}%)` : ''}`, { size: 12, bold: true, color: T.c.dim });
  const nameW = 112, btn = 28, sellW = 74, resW = 150;
  const barX = x0 + nameW + btn + 6;
  const barW = Math.max(80, rowW - nameW - btn * 2 - 12 - sellW - resW - 24);
  SELLABLE.forEach((p, k) => {
    const y = rowsTop + 18 + k * rowH;
    const frac = () => memory.sell[p.key] ?? 0;
    const amount = () => Math.min(Math.round(frac() * sim.state.stock[p.key]), sim.sellable(p.key));
    const dot = ui.graphics(); dot.fillStyle(p.color, 1); dot.fillCircle(x0 + 7, y + 22, 7);
    ui.image(x0 + 26, y + 22, `icon-${p.icon}`, 20);
    ui.text(x0 + 40, y + 13, p.name.toUpperCase(), { size: 14, bold: true });
    const amountText = ui.text(barX, y, '', { size: 13, bold: true });
    ui.button(barX - btn - 4, y + 16, btn, btn, '-', () => { memory.sell[p.key] = Math.max(0, +(frac() - STEP).toFixed(2)); refresh(); }, { size: 18 });
    const bar = ui.graphics();
    ui.button(barX + barW + 4, y + 16, btn, btn, '+', () => { memory.sell[p.key] = Math.min(1, +(frac() + STEP).toFixed(2)); refresh(); }, { size: 18 });
    const sellBtn = ui.button(barX + barW + btn + 12, y + 14, sellW, 32, S.sell, () => {
      const r = sim.sell(p.key, amount());
      if (r.ok) memory.sell[p.key] = 0;
      refresh();
    }, { style: 'filled', size: 14 });
    const rx = barX + barW + btn + 12 + sellW + 12;
    const resText = ui.text(rx + 22, y + 6, '', { size: 12, color: T.c.dim });
    ui.button(rx, y + 22, 20, 20, '‹', () => { sim.setReserve(p.key, (sim.state.reserves[p.key] ?? 0) - 1); refresh(); }, { style: 'plain', size: 14 });
    ui.button(rx + resW - 24, y + 22, 20, 20, '›', () => { sim.setReserve(p.key, (sim.state.reserves[p.key] ?? 0) + 1); refresh(); }, { style: 'plain', size: 14 });
    const resAmt = ui.text(rx + 22, y + 24, '', { size: 12 });
    refreshers.push(() => {
      const stock = Math.floor(sim.state.stock[p.key]);
      const n = amount();
      amountText.setText(`${stock}${n ? `   sell ${n} → ${money(n * sim.sellPrice(p.key))}` : ''}`);
      bar.clear();
      bar.fillStyle(T.line, 1); bar.fillRoundedRect(barX, y + 22, barW, 16, 8);
      if (frac() > 0) { bar.fillStyle(p.color, 1); bar.fillRoundedRect(barX, y + 22, Math.max(16, barW * frac()), 16, 8); }
      const reserve = sim.reserveAmount(p.key);
      if (reserve > 0 && stock > 0) {
        const rxp = barX + barW * Math.min(1, reserve / Math.max(1, sim.state.stock[p.key]));
        bar.lineStyle(2, 0xffffff, 0.8); bar.lineBetween(rxp, y + 19, rxp, y + 41);
      }
      sellBtn.setEnabled(n > 0);
      resText.setText(`RESERVE ${sim.state.reserves[p.key] ?? 0} MIN`);
      resAmt.setText(`keeps ${Math.ceil(reserve)}`);
    });
  });

  // ---- building type cards ----
  const cardsTop = Math.max(rowsTop + 18 + SELLABLE.length * rowH + 16, nsY + 20 + NON_SELLABLE.length * 22 + 16);
  const types = [...new Set(sim.units.map((u) => u.p.slug))].sort((a, b) => DEF[a].tier - DEF[b].tier || a.localeCompare(b));
  const cardH = 66, gap = 8;
  const visible = Math.max(1, Math.floor((R.y + R.h - cardsTop - 20) / (cardH + gap)));
  const maxScroll = Math.max(0, types.length - visible);
  const scroll = Math.min(memory.scroll.stats ?? 0, maxScroll);
  ui.text(R.x, cardsTop, `BUILDINGS (${sim.units.length})${maxScroll ? '  · scroll for more' : ''}`, { size: 12, bold: true, color: T.c.dim });
  types.slice(scroll, scroll + visible).forEach((slug, k) => {
    const d = DEF[slug];
    const y = cardsTop + 20 + k * (cardH + gap);
    ui.rect(R.x, y, R.w, cardH, T.panel2, 1, { radius: 8 });
    ui.image(R.x + 30, y + cardH / 2, `icon-${slug}`, 40);
    ui.text(R.x + 60, y + 10, d.name.toUpperCase(), { size: 15, bold: true });
    const count = ui.text(R.x + 60, y + 34, '', { size: 13, color: T.c.dim });
    const prod = ui.text(R.x + 300, y + 10, '', { size: 13, wrap: R.w - 320 });
    const use = ui.text(R.x + 300, y + 34, '', { size: 13, color: T.c.dim, wrap: R.w - 320 });
    refreshers.push(() => {
      const us = sim.units.filter((u) => u.p.slug === slug);
      const avg = us.reduce((s, u) => s + u.ratio, 0) / Math.max(1, us.length);
      count.setText(`${us.length} × · ${d.category}${Object.keys(d.needs).length ? ` · running ${Math.round(avg * 100)}%` : ''}`);
      const produced = {}, inputs = {}, energy = {};
      for (const u of us) {
        const boost = u.excavator ? 1 + BALANCE.excavatorBoost : 1;
        for (const [p, q] of Object.entries(d.produces)) produced[p] = (produced[p] ?? 0) + q * u.ratio * boost;
        for (const [p, q] of Object.entries(d.needs)) (p === 'energy' ? energy : inputs)[p] = ((p === 'energy' ? energy : inputs)[p] ?? 0) + q * u.ratio;
      }
      prod.setText(`Produces: ${Object.keys(produced).length ? `${listRates(produced)} / min` : d.effect || '–'}`);
      use.setText(`Uses: ${Object.keys(inputs).length ? `${listRates(inputs)} / min` : '–'}   ·   Needs to run: ${Object.keys(energy).length ? `${listRates(energy)} / min` : 'nothing'}`);
    });
  });

  let timer = 0;
  const refresh = () => { for (const f of refreshers) f(); };
  refresh();
  return {
    refresh(dt) { timer += dt; if (timer > 250) { timer = 0; refresh(); } },
    wheel(dy, p) {
      if (p.y < cardsTop) return;
      memory.scroll.stats = Math.max(0, Math.min(maxScroll, scroll + Math.sign(dy)));
      if (memory.scroll.stats !== scroll) ctx.rebuild();
    },
  };
}
