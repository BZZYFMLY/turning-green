// Settings rows shared by the main menu and the pause menu (spec/pause-menu.md#settings).
// Every change is applied at once and stored per device.
import { settings, PARTICLE_LEVELS, SHADOW_LEVELS, RENDER_DISTANCES, LANGUAGE_CODES } from '../state/settingsStore.js';
import { TEXTS } from '../i18n/texts.js';
import { S } from '../strings.js';
import { T } from './Ui.js';
import { MUSIC_TRACKS, MUSIC_IDS } from '../config/music.js';

export const SETTINGS_ROW = 38;
/** The label column's width: the controls (and the seed line's COPY button) start this far right of the labels. */
export const SETTINGS_LABEL_W = 190;
/** The row height on a low window (plans/done/responsive-ui-plan.md: the pause menu fits 563 logical px). */
export const SETTINGS_ROW_COMPACT = 32;
/** The row height for a screen of the given logical height. @param {number} screenH */
export const settingsRowFor = (screenH) => (screenH < 700 ? SETTINGS_ROW_COMPACT : SETTINGS_ROW);
/** The track choice shows only when there is more than one track. */
const trackChoice = () => MUSIC_TRACKS.length > 1;
export const settingsHeight = (rowH = SETTINGS_ROW) => rowH * (10 + (trackChoice() ? 1 : 0)) + (settings.weak ? 22 : 0);

/** @param {import('./Ui.js').Ui} ui @param {{ rowH?: number }} [o] @returns {number} height used */
export function buildSettings(ui, x, y, w, { rowH = SETTINGS_ROW } = {}) {
  const SETTINGS_ROW = rowH;
  const L = S.settingLabels;
  const labelW = SETTINGS_LABEL_W, cw = w - labelW, valW = 54;
  const ctlH = Math.min(28, rowH - 4);
  let row = 0;
  const label = (k) => ui.text(x, y + row * SETTINGS_ROW + Math.round((rowH - 26) / 2), L[k], { size: T.f.m, bold: true, color: T.c.dim });

  const slider = (k, min, max, fmt) => {
    label(k);
    const ry = y + row * SETTINGS_ROW;
    const val = ui.text(x + w, ry + Math.round((rowH - 26) / 2), fmt(settings.get(k)), { size: T.f.m, origin: [1, 0] });
    ui.slider(x + labelW, ry + Math.round(rowH * 0.29), cw - valW - 12, (settings.get(k) - min) / (max - min), (t) => {
      const v = min + t * (max - min);
      const stored = k === 'fov' ? Math.round(v) : Math.round(v * 100) / 100;
      settings.set(k, stored);
      val.setText(fmt(stored));
    });
    row++;
  };
  // Choices show translated labels but store the fixed codes.
  const choice = (k, codes, labelOf = (c) => S.levels[c] ?? c) => {
    label(k);
    const labels = codes.map(labelOf);
    ui.choice(x + labelW, y + row * SETTINGS_ROW, cw, labels, labels[codes.indexOf(settings.get(k))], (o) => settings.set(k, codes[labels.indexOf(o)]), { h: ctlH, size: T.f.s });
    row++;
  };
  const pct = (v) => `${Math.round(v * 100)}%`;

  // Language first, each name written in its own language (spec/pause-menu.md#settings).
  choice('language', LANGUAGE_CODES, (c) => TEXTS[c].languageName);
  slider('mainVolume', 0, 1, pct);
  slider('musicVolume', 0, 1, pct);
  slider('sfxVolume', 0, 1, pct);
  label('music');
  ui.toggle(x + labelW, y + row * SETTINGS_ROW, settings.get('music'), (v) => settings.set('music', v), { labels: [S.levels.OFF, S.levels.ON] });
  row++;
  if (trackChoice()) choice('musicTrack', MUSIC_IDS, (id) => MUSIC_TRACKS.find((t) => t.id === id).name);
  slider('sensitivity', 0.25, 2, (v) => `${v.toFixed(2)}x`);
  slider('fov', 40, 80, (v) => `${Math.round(v)}°`);
  choice('renderDistance', RENDER_DISTANCES);
  choice('particles', PARTICLE_LEVELS);
  choice('shadows', SHADOW_LEVELS);
  let h = row * SETTINGS_ROW;
  if (settings.weak) {
    ui.text(x, y + h, S.weakNote, { size: T.f.s, color: T.c.warn });
    h += 22;
  }
  return h;
}
