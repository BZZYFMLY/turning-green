// MARKET page (spec/dashboard.md#market, formerly STATISTICS): pie of the stock by sale value and the storage use
// on the left; on the right SELL ALL and a row per product. Sellable products have a SELL button and an
// operating reserve; spent fuel has a REMOVE button instead: taking it away costs money (approved 2026-12-06).
// The list of placed buildings moved to the BUILDINGS page. Economy review (2026-12-06): each row shows the current
// price, which falls while a product floods the market and recovers over time (J2); the preview integrates it.
// Below the pie: the carbon budget left (J1) and the carbon fee (J6).
import { T, money, clipText } from '../../ui/Ui.js';
import { readableSize } from '../../ui/uiScale.js';
import { SELLABLE, MARKET_ROWS, spaceOf } from '../../config/products.js';
import { BALANCE } from '../../config/balance.js';
import { S, productName } from '../../strings.js';
import { CO2_BUDGET } from '../../sim/simulation.js';

const STEP = 0.1;   // one press adds or removes 10% of the stock (javaslat); the bar can also be clicked or dragged

export function buildMarket(ui, R, ctx) {
  const { sim, memory, session } = ctx;
  const L = S.stats;
  // Compact on a narrow page (small window, plans/done/responsive-ui-plan.md): narrower pie column and row parts.
  // Very narrow (821 px wide window): an even narrower pie column and no product icons (the colour dot stays).
  const compact = R.w < 950, tiny = R.w < 900;
  const pieW = tiny ? 150 : compact ? Math.max(170, Math.round(R.w * 0.24)) : Math.min(280, Math.round(R.w * 0.3));
  const x0 = R.x + pieW + 24, rowW = R.w - pieW - 24;
  const refreshers = [];
  // Dragging a bar: the setter of the bar being dragged, fed by scene-level pointer moves.
  let dragging = null;
  const onMove = (ptr) => { if (dragging && ptr.isDown) dragging(ptr.x); };
  const onUp = () => { dragging = null; };
  ctx.scene.input.on('pointermove', onMove);
  ctx.scene.input.on('pointerup', onUp);

  // ---- pie: share of each product's sale value in the stock ----
  const radius = Math.min(100, (pieW - 40) / 2);
  const pieTop = R.y + 16;
  const pcx = R.x + pieW / 2, pcy = pieTop + radius;
  const pie = ui.graphics();
  const pieLabel = ui.text(pcx, pcy, '', { size: T.f.s, bold: true, align: 'center', origin: [0.5, 0.5] });
  const capText = ui.text(R.x, pcy + radius + 22, '', { size: T.f.m });
  const budgetText = ui.text(R.x, pcy + radius + 48, '', { size: T.f.sm, wrap: pieW + 10 });
  const feeText = ui.text(R.x, pcy + radius + 90, '', { size: T.f.sm, color: T.c.dim, wrap: pieW + 10 });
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
    budgetText.setText(L.budget(Math.floor(sim.co2Left), CO2_BUDGET));
    feeText.setText(L.fee(money(sim.carbonFee), money(sim.rates.carbonFee)));
    feeText.y = budgetText.y + budgetText.height + 8;   // under the budget, however many lines it wraps to
  });

  // ---- SELL ALL: its top edge is level with the top of the pie (approved 2026-12-06) ----
  const sellAllW = 150, sellAllH = 26;
  const rowsTop = pieTop + sellAllH + 2;
  const bonus = sim.vehicleBonus();
  ui.text(x0, pieTop + 6, L.sellHeader(Math.round(bonus * 100)), { size: T.f.s, bold: true, color: T.c.dim });
  const sellAllBtn = ui.button(x0 + rowW - sellAllW, pieTop, sellAllW, sellAllH, L.sellAll, () => {
    const r = session.command({ type: 'sellAll' });
    if (r.ok) for (const p of SELLABLE) memory.sell[p.key] = 0;
    refresh();
  }, { style: 'filled', size: T.f.sm, fit: false });
  refreshers.push(() => sellAllBtn.setEnabled(SELLABLE.some((p) => sim.sellable(p.key) > 0)));

  // ---- product rows ----
  // Row: name | [-] gap bar gap [+] | SELL / REMOVE | reserve (or the removal fee). The gaps keep the knob clear of the buttons.
  const rowH = Math.max(46, Math.min(52, Math.floor((R.y + R.h - rowsTop - 8) / MARKET_ROWS.length)));
  const nameW = tiny ? 150 : compact ? 136 : 170, btn = 28, gapBtn = compact ? 12 : 20, sellW = tiny ? 96 : compact ? 100 : 112, gapSell = compact ? 10 : 18;
  const resW = compact ? 124 : 150;
  const minusX = x0 + nameW;
  const barX = minusX + btn + gapBtn;
  const barW = Math.max(80, rowW - nameW - (btn + gapBtn) * 2 - gapSell - sellW - gapSell - resW);
  const plusX = barX + barW + gapBtn;
  const sellX = plusX + btn + gapSell;
  const rx = sellX + sellW + gapSell;
  MARKET_ROWS.forEach((p, k) => {
    const y = rowsTop + k * rowH;
    const disposal = !!p.disposal;
    const has = () => Math.floor(sim.stock(p.key)) > 0;   // nothing in stock: the row is locked
    const frac = () => (has() ? memory.sell[p.key] ?? 0 : 0);
    const limit = () => (disposal ? sim.disposable(p.key) : sim.sellable(p.key));
    const amount = () => Math.min(Math.round(frac() * sim.stock(p.key)), limit());
    const dot = ui.graphics(); dot.fillStyle(p.color, 1); dot.fillCircle(x0 + 7, y + 22, 7);
    const icon = p.icon && !tiny;
    if (icon) ui.image(x0 + 26, y + 22, `icon-${p.icon}`, 20);
    // Long names (REAKTORFŰTŐANYAG) get a smaller font, then two lines, instead of running into the [-] button.
    const nameX = x0 + (icon ? 40 : 22), room = minusX - 10 - nameX;
    const name = ui.text(nameX, y + 22, productName(p.key).toUpperCase(), { size: T.f.m, bold: true, origin: [0, 0.5] });
    for (let fs = T.f.sm; name.width > room && fs >= readableSize(T.f.xs); fs--) name.setFontSize(fs);
    if (name.width > room) name.setWordWrapWidth(room);
    // One long word cannot wrap: cut it (a small window; the full name is on the WIKI page).
    if (name.width > room) clipText(name, room);
    const amountText = ui.text(barX, y, '', { size: T.f.sm, bold: true });
    const minus = ui.button(minusX, y + 16, btn, btn, '-', () => { if (has()) { memory.sell[p.key] = Math.max(0, +(frac() - STEP).toFixed(2)); refresh(); } }, { size: T.f.lg });
    const bar = ui.graphics();
    const setFrac = (px) => {
      if (!has()) return;
      memory.sell[p.key] = Math.round(Math.min(1, Math.max(0, (px - barX) / barW)) * 100) / 100;
      refresh();
    };
    ui.zone(barX - 10, y + 14, barW + 20, 32).on('pointerdown', (ptr) => { if (has()) { dragging = setFrac; setFrac(ptr.x); } });
    const plus = ui.button(plusX, y + 16, btn, btn, '+', () => { if (has()) { memory.sell[p.key] = Math.min(1, +(frac() + STEP).toFixed(2)); refresh(); } }, { size: T.f.lg });
    const actBtn = ui.button(sellX, y + 14, sellW, 32, disposal ? L.dispose : S.sell, () => {
      const r = session.command({ type: disposal ? 'dispose' : 'sell', product: p.key, amount: amount() });
      if (r.ok) memory.sell[p.key] = 0;
      refresh();
    }, { style: disposal ? 'danger' : 'filled', size: T.f.m, fit: false });
    let resText = null, resAmt = null;
    if (disposal) {
      // No reserve for waste: the fee and the storage places it takes instead.
      clipText(ui.text(rx, y + 6, L.feeEach(money(BALANCE.spentFuelRemovalFee)), { size: T.f.s, color: T.c.dim }), R.x + R.w - rx);
      clipText(ui.text(rx, y + 24, L.spaceEach(spaceOf(p.key)), { size: T.f.s, color: T.c.dim }), R.x + R.w - rx);
    } else {
      // The reserve label above the ‹ › arrows; the amount it keeps between them.
      resText = ui.text(compact ? rx : rx + 22, y + 6, '', { size: T.f.s, color: T.c.dim });
      ui.button(rx, y + 22, 20, 20, '‹', () => { session.command({ type: 'setReserve', product: p.key, minutes: sim.reserve(p.key) - 1 }); refresh(); }, { style: 'plain', size: T.f.m, fit: false });
      ui.button(rx + resW - 24, y + 22, 20, 20, '›', () => { session.command({ type: 'setReserve', product: p.key, minutes: sim.reserve(p.key) + 1 }); refresh(); }, { style: 'plain', size: T.f.m, fit: false });
      resAmt = ui.text(rx + 22, y + 24, '', { size: T.f.s });
    }
    refreshers.push(() => {
      const stock = Math.floor(sim.stock(p.key));
      const on = stock > 0;
      if (!on) memory.sell[p.key] = 0;
      const n = amount();
      const preview = n ? (disposal ? L.disposePreview(n, money(n * BALANCE.spentFuelRemovalFee)) : L.preview(n, money(sim.saleIncome(p.key, n)))) : '';
      // Current price of one unit and how much the flooded market takes off it.
      const cut = disposal ? 0 : Math.round((1 - sim.priceFactor(p.key)) * 100);
      const price = disposal ? '' : `   ${L.price(`$${sim.sellPrice(p.key).toFixed(2)}`, cut)}`;
      amountText.setText(`${stock}${price}${preview ? `   ${preview}` : ''}`);
      amountText.setAlpha(on ? 1 : 0.5);
      bar.clear();
      bar.fillStyle(T.line, on ? 1 : 0.45); bar.fillRoundedRect(barX, y + 22, barW, 16, 8);
      if (on) {
        if (frac() > 0) { bar.fillStyle(p.color, 1); bar.fillRoundedRect(barX, y + 22, Math.max(16, barW * frac()), 16, 8); }
        bar.fillStyle(0xffffff, 1); bar.fillCircle(barX + barW * frac(), y + 30, 9);
        bar.lineStyle(2, p.color, 1); bar.strokeCircle(barX + barW * frac(), y + 30, 9);
      }
      if (!disposal) {
        const reserve = sim.reserveAmount(p.key);
        if (reserve > 0 && on) {
          const rxp = barX + barW * Math.min(1, reserve / Math.max(1, sim.stock(p.key)));
          bar.lineStyle(2, 0xffffff, 0.8); bar.lineBetween(rxp, y + 19, rxp, y + 41);
        }
        clipText(resText, R.x + R.w - resText.x, L.reserve(sim.reserve(p.key)));
        resAmt.setText(L.keeps(Math.ceil(reserve)));
      }
      minus.setEnabled(on);
      plus.setEnabled(on);
      actBtn.setEnabled(n > 0);
    });
  });

  let timer = 0;
  const refresh = () => { for (const f of refreshers) f(); };
  refresh();
  return {
    destroy() { ctx.scene.input.off('pointermove', onMove); ctx.scene.input.off('pointerup', onUp); },
    refresh(dt) { timer += dt; if (timer > 250) { timer = 0; refresh(); } },
  };
}
