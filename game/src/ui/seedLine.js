// "SEED: 1834201992  [COPY]" line of the pause menu and the dashboard's SETTINGS page (spec/new-game.md#a-seed-később-is-látszik).
import { T } from './Ui.js';
import { copyText } from './domInput.js';
import { S } from '../strings.js';

/** Small dim seed text with a copy button after it; the button says COPIED for a moment after a copy. */
export function seedLine(ui, x, y, seed) {
  const t = ui.text(x, y + 15, S.seedInfo(seed), { size: 14, color: T.c.dim, origin: [0, 0.5] });
  const b = ui.button(Math.round(x + t.width + 14), y, 110, 30, S.copy, () => {
    copyText(String(seed)).then((ok) => {
      if (!ok || !b.label.scene) return;
      b.setLabel(S.copied);
      ui.scene.time.delayedCall(1200, () => { if (b.label.scene) b.setLabel(S.copy); });
    });
  }, { style: 'outline', size: 12 });
  return b;
}
