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
    ui.text(R.x + 14, y + (rowH - 4) / 2, `${k + 1}. ${c.title}`, { size: T.f.ml, bold: sel, color: sel ? T.c.accent : T.c.text, origin: [0, 0.5], wrap: listW - 24 });
    ui.zone(R.x, y, listW, rowH - 2).on('pointerup', () => go(k));
  });

  // Chapter text: cropped to the panel and scrolled with the wheel.
  const dx = R.x + listW + 20, dw = R.x + R.w - dx;
  ui.rect(dx, R.y, dw, R.h, T.panel, 0.92, { radius: 8 });
  const ch = chapters[state.chapter];
  ui.text(dx + 24, R.y + 18, `${state.chapter + 1}. ${ch.title}`.toUpperCase(), { size: T.f.xxl, bold: true, color: T.c.accent, wrap: dw - 48 });
  const top = R.y + 62, navH = 56, viewH = R.h - (top - R.y) - navH;
  const maxScroll = drawBody(ui, ch.body, dx + 24, top, Math.min(dw - 48, 880), viewH, state);

  // PREVIOUS / NEXT, the scroll hint between them (below the text, never over it)
  const by = R.y + R.h - navH + 8;
  if (maxScroll > 0) ui.text(dx + dw / 2, by + 20, L.scroll, { size: T.f.s, color: T.c.dim, origin: [0.5, 0.5] });
  if (state.chapter > 0) ui.button(dx + 24, by, 170, 40, `< ${L.prev}`, () => go(state.chapter - 1), { style: 'outline', size: T.f.ml });
  if (state.chapter < chapters.length - 1) ui.button(dx + dw - 24 - 170, by, 170, 40, `${L.next} >`, () => go(state.chapter + 1), { style: 'filled', size: T.f.ml });

  return {
    wheel(dy, p) {
      if (p.x < dx) return;
      const next = Math.max(0, Math.min(maxScroll, state.scroll + Math.sign(dy) * 60));
      if (next !== state.scroll) { state.scroll = next; rebuild(); }
    },
  };
}

const BODY_SIZE = 16;
const LINE_GAP = 5;      // extra space between wrapped lines
const ITEM_GAP = 8;      // space between two bullets or paragraphs
const BLANK_GAP = 10;    // extra space for an empty line in the text
const INDENT = 22;       // list item text indent: wrapped lines line up under the text, not the marker
const MARKER = /^(•|\d+\.)\s+/;   // '• ' bullet or '1. ' numbered step

/**
 * Draws a chapter body: one text object per paragraph, bullets ('• ') with a hanging indent. Clipped to the
 * viewH-high window from y and scrolled by state.scroll (clamped here). Returns the largest scroll.
 */
function drawBody(ui, body, x, y, w, viewH, state) {
  const items = [];
  let h = 0;
  for (const line of body.split('\n')) {
    if (!line.trim()) { h += BLANK_GAP; continue; }
    const m = line.match(MARKER);
    const indent = m ? INDENT : 0;
    const t = ui.text(x + indent, 0, m ? line.slice(m[0].length) : line, { size: BODY_SIZE, wrap: w - indent });
    t.setLineSpacing(LINE_GAP);
    const dot = m ? ui.text(x + 2, 0, m[1], { size: BODY_SIZE, bold: true, color: T.c.accent }) : null;
    if (h > 0) h += ITEM_GAP;
    items.push({ t, dot, at: h });
    h += t.height;
  }
  const maxScroll = Math.max(0, Math.ceil(h - viewH));
  state.scroll = Math.max(0, Math.min(state.scroll, maxScroll));
  for (const { t, dot, at } of items) {
    for (const o of dot ? [t, dot] : [t]) clipY(o, y + at - state.scroll, y, y + viewH);
  }
  return maxScroll;
}

/** Places a text object at screen y and shows only its part between top and bottom (hidden if none). */
function clipY(o, oy, top, bottom) {
  o.setY(Math.round(oy));
  const from = Math.max(0, top - oy), to = Math.min(o.height, bottom - oy);
  if (to <= from) { o.setVisible(false); return; }
  if (from === 0 && to === o.height) return;
  // The crop is in texture pixels, and the text texture is drawn at its resolution (Ui.text): scale to it.
  const res = o.style.resolution || 1;
  o.setCrop(0, from * res, o.width * res, (to - from) * res);
}
