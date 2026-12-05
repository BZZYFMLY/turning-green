// Settings rows shared by the main menu and the pause menu (spec/pause-menu.md#settings).
// Every change is applied at once and stored per device.
import { settings, PARTICLE_LEVELS, SHADOW_LEVELS, RENDER_DISTANCES } from '../state/settingsStore.js';
import { S } from '../strings.js';
import { T } from './Ui.js';

export const SETTINGS_ROW = 38;
export const settingsHeight = () => SETTINGS_ROW * 9 + (settings.weak ? 22 : 0);

/** @param {import('./Ui.js').Ui} ui @returns {number} height used */
export function buildSettings(ui, x, y, w) {
  const L = S.settingLabels;
  const labelW = 190, cw = w - labelW, valW = 54;
  let row = 0;
  const label = (k) => ui.text(x, y + row * SETTINGS_ROW + 6, L[k], { size: 14, bold: true, color: T.c.dim });

  const slider = (k, min, max, fmt) => {
    label(k);
    const ry = y + row * SETTINGS_ROW;
    const val = ui.text(x + w, ry + 6, fmt(settings.get(k)), { size: 14, origin: [1, 0] });
    ui.slider(x + labelW, ry + 11, cw - valW - 12, (settings.get(k) - min) / (max - min), (t) => {
      const v = min + t * (max - min);
      const stored = k === 'fov' ? Math.round(v) : Math.round(v * 100) / 100;
      settings.set(k, stored);
      val.setText(fmt(stored));
    });
    row++;
  };
  const choice = (k, opts) => {
    label(k);
    ui.choice(x + labelW, y + row * SETTINGS_ROW, cw, opts, settings.get(k), (o) => settings.set(k, o), { h: 28, size: 12 });
    row++;
  };
  const pct = (v) => `${Math.round(v * 100)}%`;

  slider('mainVolume', 0, 1, pct);
  slider('musicVolume', 0, 1, pct);
  slider('sfxVolume', 0, 1, pct);
  label('music');
  ui.toggle(x + labelW, y + row * SETTINGS_ROW, settings.get('music'), (v) => settings.set('music', v));
  row++;
  slider('sensitivity', 0.25, 2, (v) => `${v.toFixed(2)}x`);
  slider('fov', 40, 80, (v) => `${Math.round(v)}°`);
  choice('renderDistance', RENDER_DISTANCES);
  choice('particles', PARTICLE_LEVELS);
  choice('shadows', SHADOW_LEVELS);
  let h = row * SETTINGS_ROW;
  if (settings.weak) {
    ui.text(x, y + h, 'No graphics acceleration detected: graphics started on low settings.', { size: 12, color: T.c.warn });
    h += 22;
  }
  return h;
}
