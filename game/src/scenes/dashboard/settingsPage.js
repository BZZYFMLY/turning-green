// SETTINGS page of the dashboard (approved 2026-12-06): the same settings rows as the main menu's SETTINGS
// window (ui/SettingsPanel.js). Every change applies at once and is stored per device.
import { T } from '../../ui/Ui.js';
import { buildSettings } from '../../ui/SettingsPanel.js';
import { seedLine } from '../../ui/seedLine.js';
import { S } from '../../strings.js';

export function buildSettingsPage(ui, R, { sim }) {
  ui.text(R.x, R.y, S.settings, { size: 22, bold: true, color: T.c.accent });
  const h = buildSettings(ui, R.x, R.y + 48, Math.min(620, R.w));
  // The game's seed at the bottom of the page, with a copy button (spec/dashboard.md#settings-lap-alja).
  seedLine(ui, R.x, Math.max(R.y + 48 + h + 28, R.y + R.h - 34), sim.state.seed);
  return {};
}
