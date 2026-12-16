// BUILD page (spec/dashboard.md#build, spec/in-game-menu/build-menu.md): one card per unlocked technology
// with a live 3D model. First click: PRICE turns into PURCHASE; second click: the dashboard closes and
// the ghost follows the mouse.
import { T, money } from '../../ui/Ui.js';
import { TECHS } from '../../config/buildings.js';
import { perMin } from '../../ui/describe.js';
import { services } from '../../services.js';
import { S, nameOf, effectOf } from '../../strings.js';

export function buildBuildPage(ui, R, ctx) {
  const { sim, memory } = ctx;
  const list = TECHS.filter((b) => sim.isUnlocked(b.slug));
  const gap = 14;
  const cols = R.w >= 860 ? 2 : 1;
  const cardW = (R.w - gap * (cols - 1)) / cols;
  const cardH = Math.min(170, Math.max(130, Math.round(R.h / 4.2)));
  const rows = Math.ceil(list.length / cols);
  const visibleRows = Math.max(1, Math.floor((R.h - 28 + gap) / (cardH + gap)));
  const maxScroll = Math.max(0, rows - visibleRows);
  const scroll = Math.min(memory.scroll.build ?? 0, maxScroll);
  const spec = sim.specialization();
  ui.text(R.x, R.y, S.buildPage.header(list.length, spec ? S.branch[spec] : '', maxScroll > 0),
    { size: T.f.s, bold: true, color: T.c.dim });

  const cards = [];
  const priceTexts = [];
  list.slice(scroll * cols, (scroll + visibleRows) * cols).forEach((b, k) => {
    const x = R.x + (k % cols) * (cardW + gap);
    const y = R.y + 24 + Math.floor(k / cols) * (cardH + gap);
    const sel = memory.buildSelected === b.slug;
    ui.rect(x, y, cardW, cardH, sel ? T.panel3 : T.panel2, 1, { stroke: sel ? 3 : 1, strokeColor: sel ? T.accent : T.line, radius: 8 });
    const m = cardH - 16;
    ui.rect(x + 8, y + 8, m, m, T.navy, 0.9, { radius: 6 });
    cards.push({ slug: b.slug, x: x + 8, y: y + 8, w: m, h: m });
    const tx = x + m + 22, tw = cardW - m - 34;
    ui.text(tx, y + 12, nameOf(b.slug).toUpperCase(), { size: T.f.l, bold: true, color: T.c.accent, wrap: tw });
    const P = S.buildPage;
    const needs = Object.keys(b.needs).length ? P.needs(perMin(b.needs)) : P.needsNothing;
    const out = Object.keys(b.produces).length ? P.output(perMin(b.produces)) : effectOf(b.slug);
    ui.text(tx, y + 42, `${needs}\n${out}${b.pollution ? `\n${P.emission(`${b.pollution} ${S.perMin}`)}` : ''}`, { size: T.f.sm, wrap: tw, color: T.c.text });
    const price = sim.buildPrice(b.slug);
    const label = sel ? S.purchase : S.price;
    ui.text(tx, y + cardH - 34, label, { size: T.f.ml, bold: true, color: sel ? T.c.good : T.c.dim });
    // Discounts: specialisation (-10%) and, for clean buildings, the falling green price (J4).
    const pctOff = Math.round((1 - price / b.build) * 100);
    const pt = ui.text(tx + (sel ? 104 : 64), y + cardH - 34, money(price) + (pctOff > 0 ? ` (−${pctOff}%)` : ''), { size: T.f.ml, bold: true });
    priceTexts.push({ pt, price });
    ui.text(x + cardW - 12, y + cardH - 32, P.built(sim.count(b.slug)), { size: T.f.s, color: T.c.dim, origin: [1, 0] });
    ui.zone(x, y, cardW, cardH).on('pointerup', () => {
      if (memory.buildSelected === b.slug) { memory.buildSelected = null; ctx.place(b.slug); } else { memory.buildSelected = b.slug; ctx.rebuild(); }
    });
  });
  services.cards.setCards(cards);

  // ---- scrollbar right of the cards: drag the thumb, or click the track to page ----
  const setScroll = (v) => {
    memory.scroll.build = Math.max(0, Math.min(maxScroll, Math.round(v)));
    if (memory.scroll.build !== scroll) ctx.rebuild();
  };
  const scene = ctx.scene;
  const onMove = (ptr) => {
    const d = memory.buildDrag;
    if (!d || !ptr.isDown) return;
    setScroll(d.s0 + ((ptr.y - d.y0) / Math.max(1, d.span)) * maxScroll);
  };
  const onUp = () => { memory.buildDrag = null; };
  if (maxScroll > 0) {
    const tx = R.x + R.w + 16, ty = R.y + 44, tw = 12, th = R.h - 44;   // starts below the X button
    const thumbH = Math.max(40, th * visibleRows / rows);
    const thumbY = ty + (th - thumbH) * (scroll / maxScroll);
    ui.rect(tx, ty, tw, th, T.navy, 0.9, { radius: 6 });
    const dragging = !!memory.buildDrag;
    ui.rect(tx, thumbY, tw, thumbH, dragging ? 0xb5e3ff : T.accent, 1, { radius: 6 });
    ui.zone(tx - 6, ty, tw + 12, th).on('pointerdown', (ptr) => {
      if (ptr.y >= thumbY && ptr.y <= thumbY + thumbH) memory.buildDrag = { y0: ptr.y, s0: scroll, span: th - thumbH };
      else setScroll(scroll + (ptr.y < thumbY ? -visibleRows : visibleRows));
    });
    scene.input.on('pointermove', onMove);
    scene.input.on('pointerup', onUp);
  }

  let timer = 0;
  const refresh = () => { for (const { pt, price } of priceTexts) pt.setColor(sim.money >= price ? T.c.text : T.c.bad); };
  refresh();
  return {
    refresh(dt) { timer += dt; if (timer > 300) { timer = 0; refresh(); } },
    wheel(dy) { setScroll(scroll + Math.sign(dy)); },
    destroy() { scene.input.off('pointermove', onMove); scene.input.off('pointerup', onUp); },
  };
}
