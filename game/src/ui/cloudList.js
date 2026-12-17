// The cloud saves of the account as a list (spec/new-game.md#felhős-mentések-belépve): the new game screen, the
// CREATE SAVE window and the GAME OVER window draw it. Rows: name; days · money · CO2 % · seed · time of the save.
import { T } from './Ui.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { MAX_CLOUD_SAVES } from '../net/cloudSaves.js';

export const CLOUD_ROW = 46;
const GAP = 6;

const when = (t) => new Date(t).toLocaleString(settings.get('language') === 'hu' ? 'hu-HU' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });

/** The second line of a row. @param {import('../net/cloudSaves.js').CloudSave} s */
export const cloudLine = (s) => [s.mapVersion === null ? S.oldMapTag : null, S.days(s.day), `$${s.money.toLocaleString('en-US')}`, `CO₂ ${s.co2.toFixed(1)}%`,
  s.seed !== null ? S.seedLine(s.seed) : null, s.worldSize ? S.worldSizeKm[s.worldSize] : null, s.savedAt ? when(s.savedAt) : null]
  .filter(Boolean).join(' · ');

/** Height of a list showing `rows` rows (with its header). */
export const cloudListHeight = (rows) => 34 + rows * (CLOUD_ROW + GAP) + 10;

/**
 * @param {import('./Ui.js').Ui} ui
 * @param {import('../net/cloudSaves.js').CloudView} view
 * @param {{ selected: string | null, onSelect: (id: string) => void, onRemove?: (s: import('../net/cloudSaves.js').CloudSave) => void,
 *   scroll: { top: number }, rebuild: () => void, empty?: string }} opt
 */
export function drawCloudList(ui, x, y, w, h, view, { selected, onSelect, onRemove, scroll, rebuild, empty = null }) {
  const C = S.cloud;
  const saves = view.saves ?? [];
  ui.text(x, y, C.title(saves.length, MAX_CLOUD_SAVES), { size: T.f.ml, bold: true, color: T.c.accent });
  const top = y + 34;
  const visible = Math.max(1, Math.floor((h - 34 - 10 + GAP) / (CLOUD_ROW + GAP)));
  const maxScroll = Math.max(0, saves.length - visible);
  scroll.top = Math.max(0, Math.min(scroll.top, maxScroll));
  if (maxScroll > 0) {
    ui.button(x + w - 76, y - 6, 34, 30, '▲', () => { scroll.top--; rebuild(); }, { style: 'outline', size: T.f.s, enabled: scroll.top > 0 });
    ui.button(x + w - 36, y - 6, 34, 30, '▼', () => { scroll.top++; rebuild(); }, { style: 'outline', size: T.f.s, enabled: scroll.top < maxScroll });
  }
  ui.rect(x, top - 6, w, h - 28, T.panel, 0.55, { radius: 8 });
  const note = view.saves === undefined ? C.loading : view.saves === null ? C.unavailable : !saves.length ? empty ?? C.empty : '';
  if (note) ui.text(x + 16, top + 8, note, { size: T.f.m, color: view.saves === null ? T.c.bad : T.c.dim, wrap: w - 32 });
  saves.slice(scroll.top, scroll.top + visible).forEach((s, k) => {
    const ry = top + k * (CLOUD_ROW + GAP);
    const sel = s.id === selected;
    ui.rect(x + 6, ry, w - 12, CLOUD_ROW, sel ? T.panel3 : T.panel2, 1, { radius: 6, stroke: sel ? 2 : 0, strokeColor: T.accent });
    const textW = w - 12 - (onRemove ? 60 : 20);
    ui.zone(x + 6, ry, textW, CLOUD_ROW).on('pointerup', () => onSelect(s.id));
    const name = ui.text(x + 18, ry + 5, s.name, { size: T.f.ml, bold: true });
    if (name.width > textW - 20) name.setCrop(0, 0, textW - 20, 40);
    ui.text(x + 18, ry + 26, cloudLine(s), { size: T.f.s, color: T.c.dim });
    if (onRemove) {
      const b = ui.button(x + w - 52, ry + 7, 38, 32, '🗑', () => onRemove(s), { style: 'plain', size: T.f.ml });
      b.zone.on('pointerover', () => b.label.setColor(T.c.bad)).on('pointerout', () => b.label.setColor(T.c.text));
    }
  });
}
