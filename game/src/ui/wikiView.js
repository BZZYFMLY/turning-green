// Asset wiki view (spec/Wiki_page.md): a list of every asset and the selected one's slowly turning live
// 3D model with its numbers. Shared by the main menu's Wiki scene and the dashboard's WIKI page.
import { T } from './Ui.js';
import { BUILDINGS } from '../config/buildings.js';
import { describe } from './describe.js';
import { services } from '../services.js';
import { S, nameOf } from '../strings.js';

export const WIKI_ORDER = [
  ...BUILDINGS.filter((b) => b.kind === 'building' || b.kind === 'vehicle').sort((a, b) => a.tier - b.tier),
  ...BUILDINGS.filter((b) => b.kind === 'decoration'),
];

/**
 * Draws the wiki into the rectangle R.
 * @param {import('./Ui.js').Ui} ui
 * @param {{ x: number, y: number, w: number, h: number }} R
 * @param {{ selected?: string, scroll?: number }} state kept by the caller (selected asset, list scroll)
 * @param {() => void} rebuild called after the state changed
 * @returns {{ wheel: (dy: number, p: { x: number }) => void }}
 */
export function drawWiki(ui, R, state, rebuild) {
  state.selected ??= WIKI_ORDER[0].slug;
  state.scroll ??= 0;
  const rowH = 34;
  const listW = Math.min(300, Math.round(R.w * 0.3));
  const visibleRows = Math.max(1, Math.floor((R.h - 22) / rowH));
  const maxScroll = Math.max(0, WIKI_ORDER.length - visibleRows);
  state.scroll = Math.min(state.scroll, maxScroll);

  // List
  ui.rect(R.x, R.y, listW, visibleRows * rowH, T.panel, 0.92, { radius: 8 });
  WIKI_ORDER.slice(state.scroll, state.scroll + visibleRows).forEach((b, k) => {
    const y = R.y + k * rowH;
    const sel = b.slug === state.selected;
    if (sel) ui.rect(R.x + 4, y + 2, listW - 8, rowH - 4, T.panel3, 1, { radius: 6 });
    ui.image(R.x + 22, y + rowH / 2, `icon-${b.slug}`, 22);
    ui.text(R.x + 42, y + rowH / 2, nameOf(b.slug), { size: 15, bold: sel, color: sel ? T.c.accent : T.c.text, origin: [0, 0.5] });
    ui.text(R.x + listW - 12, y + rowH / 2, b.kind === 'decoration' ? S.wikiPage.deco : S.wikiPage.tier(b.tier), { size: 12, color: T.c.dim, origin: [1, 0.5] });
    ui.zone(R.x, y, listW, rowH).on('pointerup', () => { state.selected = b.slug; rebuild(); });
  });
  if (maxScroll > 0) ui.text(R.x, R.y + visibleRows * rowH + 4, S.wikiPage.more, { size: 12, color: T.c.dim });

  // Detail: live model + numbers from the config tables
  const dx = R.x + listW + 20, dw = R.x + R.w - dx;
  ui.rect(dx, R.y, dw, R.h, T.panel, 0.92, { radius: 8 });
  const info = describe(state.selected);
  const size = Math.max(80, Math.min(Math.round(dw * 0.5), R.h - 40, 460));
  ui.rect(dx + 20, R.y + 20, size, size, T.panel2, 1, { radius: 8 });
  services.cards.setCards([{ slug: state.selected, x: dx + 20, y: R.y + 20, w: size, h: size }]);
  const tx = dx + 40 + size;
  const textW = dx + dw - tx - 20;
  let ty = R.y + 24;
  const stacked = textW < 240;
  const lx = stacked ? dx + 20 : tx;
  if (stacked) ty = R.y + size + 36;
  ui.text(lx, ty, info.title.toUpperCase(), { size: 24, bold: true, color: T.c.accent, wrap: stacked ? dw - 40 : textW });
  ty += 44;
  for (const [k, v] of info.lines) {
    if (k) ui.text(lx, ty, k.toUpperCase(), { size: 12, bold: true, color: T.c.dim });
    const t = ui.text(lx + (k ? 130 : 0), ty - 2, v, { size: 16, wrap: (stacked ? dw - 40 : textW) - 130 });
    ty += Math.max(30, t.height + 10);
  }

  return {
    wheel(dy, p) {
      if (p.x > R.x + listW) return;
      const next = Math.max(0, Math.min(maxScroll, state.scroll + Math.sign(dy) * 3));
      if (next !== state.scroll) { state.scroll = next; rebuild(); }
    },
  };
}
