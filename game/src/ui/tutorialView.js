// Tutorial view (spec/tutorial.md): how to play, in short text chapters. A chapter list on the left, the chosen
// chapter on the right (the wheel scrolls a long one), PREVIOUS / NEXT below it. Shared by the main menu's
// Tutorial scene and the dashboard's TUTORIAL page. The texts are in src/i18n/texts.js under `tutorial`.
import { T } from './Ui.js';
import { S } from '../strings.js';

/**
 * Draws the tutorial into the rectangle R.
 * @param {import('./Ui.js').Ui} ui
 * @param {{ x: number, y: number, w: number, h: number }} R
 * @param {{ chapter?: number, scroll?: number }} state kept by the caller (chapter, scroll in px)
 * @param {() => void} rebuild called after the state changed
 * @returns {{ wheel: (dy: number, p: { x: number }) => void }}
 */
export function drawTutorial(ui, R, state, rebuild) {
  const L = S.tutorial;
  const chapters = L.chapters;
  state.chapter = Math.max(0, Math.min(chapters.length - 1, state.chapter ?? 0));
  state.scroll ??= 0;
  const go = (k) => { state.chapter = k; state.scroll = 0; rebuild(); };

  // Chapter list
  const listW = Math.min(300, Math.round(R.w * 0.3));
  const rowH = Math.max(30, Math.min(40, Math.floor(R.h / chapters.length)));
  ui.rect(R.x, R.y, listW, R.h, T.panel, 0.92, { radius: 8 });
  chapters.forEach((c, k) => {
    const y = R.y + 6 + k * rowH;
    const sel = k === state.chapter;
    if (sel) ui.rect(R.x + 4, y, listW - 8, rowH - 4, T.panel3, 1, { radius: 6 });
    ui.text(R.x + 14, y + (rowH - 4) / 2, `${k + 1}. ${c.title}`, { size: 15, bold: sel, color: sel ? T.c.accent : T.c.text, origin: [0, 0.5], wrap: listW - 24 });
    ui.zone(R.x, y, listW, rowH - 2).on('pointerup', () => go(k));
  });

  // Chapter text: cropped to the panel and scrolled with the wheel.
  const dx = R.x + listW + 20, dw = R.x + R.w - dx;
  ui.rect(dx, R.y, dw, R.h, T.panel, 0.92, { radius: 8 });
  const ch = chapters[state.chapter];
  ui.text(dx + 24, R.y + 18, `${state.chapter + 1}. ${ch.title}`.toUpperCase(), { size: 24, bold: true, color: T.c.accent, wrap: dw - 48 });
  const top = R.y + 62, navH = 56, viewH = R.h - (top - R.y) - navH;
  const body = ui.text(dx + 24, top, ch.body, { size: 16, wrap: Math.min(dw - 48, 860) });
  body.setLineSpacing(4);
  const maxScroll = Math.max(0, body.height - viewH);
  state.scroll = Math.min(state.scroll, maxScroll);
  body.setY(top - state.scroll);
  body.setCrop(0, state.scroll, body.width, viewH);
  if (maxScroll > 0) ui.text(dx + dw - 16, R.y + R.h - navH - 4, L.scroll, { size: 12, color: T.c.dim, origin: [1, 1] });

  // PREVIOUS / NEXT
  const by = R.y + R.h - navH + 8;
  if (state.chapter > 0) ui.button(dx + 24, by, 170, 40, `< ${L.prev}`, () => go(state.chapter - 1), { style: 'outline', size: 15 });
  if (state.chapter < chapters.length - 1) ui.button(dx + dw - 24 - 170, by, 170, 40, `${L.next} >`, () => go(state.chapter + 1), { style: 'filled', size: 15 });

  return {
    wheel(dy, p) {
      if (p.x < dx) return;
      const next = Math.max(0, Math.min(maxScroll, state.scroll + Math.sign(dy) * 60));
      if (next !== state.scroll) { state.scroll = next; rebuild(); }
    },
  };
}
