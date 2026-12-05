// Main-menu look (spec/main-menu.md#megjelenés): dark blue with a white square grid.
import { T } from './Ui.js';

export function gridBackground(ui, W, H, step = 32) {
  ui.rect(0, 0, W, H, T.navy, 1);
  const g = ui.graphics();
  g.lineStyle(1, 0xffffff, 0.1);
  for (let x = 0; x <= W; x += step) g.lineBetween(x + 0.5, 0, x + 0.5, H);
  for (let y = 0; y <= H; y += step) g.lineBetween(0, y + 0.5, W, y + 0.5);
  return g;
}
