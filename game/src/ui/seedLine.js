// "SEED: 1834201992  [COPY]" line of the pause menu and the dashboard's SETTINGS page (spec/new-game.md#a-seed-később-is-látszik).
import { T } from './Ui.js';
import { copyText } from './domInput.js';
import { S } from '../strings.js';

/**
 * Small dim seed text with a copy button; the button says COPIED for a moment after a copy.
 * `buttonX`: the button's left edge (a settings row: the controls' column); default right after the text.
 * @param {{ buttonX?: number, h?: number }} [o]
 */
export function seedLine(ui, x, y, seed, { buttonX, h = 30 } = {}) {
  const t = ui.text(x, y + h / 2, S.seedInfo(seed), { size: T.f.m, color: T.c.dim, origin: [0, 0.5] });
  const b = ui.button(buttonX ?? Math.round(x + t.width + 14), y, 110, h, S.copy, () => {
    copyText(String(seed)).then((ok) => {
      if (!ok || !b.label.scene) return;
      b.setLabel(S.copied);
      ui.scene.time.delayedCall(1200, () => { if (b.label.scene) b.setLabel(S.copy); });
    });
  }, { style: 'outline', size: T.f.s });
  return b;
}
