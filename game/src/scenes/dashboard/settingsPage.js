// SETTINGS page of the dashboard (approved 2026-12-06): the same settings rows as the main menu's SETTINGS
// window (ui/SettingsPanel.js). Every change applies at once and is stored per device.
import { T } from '../../ui/Ui.js';
import { buildSettings, settingsRowFor, SETTINGS_LABEL_W } from '../../ui/SettingsPanel.js';
import { seedLine } from '../../ui/seedLine.js';
import { S } from '../../strings.js';

export function buildSettingsPage(ui, R, { sim }) {
  // A low window: denser rows and a smaller gap under the title, so the seed line stays on the page.
  const rowH = settingsRowFor(ui.scene.scale.height), top = rowH < 38 ? 40 : 48;
  ui.text(R.x, R.y, S.settings, { size: T.f.xxl, bold: true, color: T.c.accent });
  const h = buildSettings(ui, R.x, R.y + top, Math.min(620, R.w), { rowH });
  // The game's seed at the bottom of the page, with a copy button (spec/dashboard.md#settings-lap-alja).
  // Lined up with the settings: the text in the labels' column, COPY at the controls' left edge.
  seedLine(ui, R.x, Math.max(R.y + top + h + (rowH < 38 ? 12 : 28), R.y + R.h - 34), sim.state.seed, { buttonX: R.x + SETTINGS_LABEL_W });
  return {};
}
