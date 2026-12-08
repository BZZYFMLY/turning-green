// Save cards and modal dialogs shared by the main menu and the pause menu.
import { Ui, T } from './Ui.js';
import { S } from '../strings.js';
import { SLOTS, slotInfo, saveSlot, removeSlot } from '../state/saveStore.js';

/** Three equal save cards side by side (spec/new-game.md#helyi-mentések-ezen-a-gépen): name, days, seed. */
export function drawSaveCards(ui, x, y, w, h, selected, onSelect) {
  const gap = 16;
  const cw = (w - gap * 2) / 3;
  SLOTS.forEach((slot, k) => {
    const info = slotInfo(slot);
    const cx = Math.round(x + k * (cw + gap));
    const cwRounded = Math.round(cw);
    const sel = selected === slot;
    ui.rect(cx, y, cwRounded, h, sel ? T.panel3 : T.panel2, 0.95, { stroke: sel ? 3 : 1, strokeColor: sel ? T.accent : T.line, radius: 8 });
    const mid = Math.round(cx + cwRounded / 2), cy = Math.round(y + h / 2) - (info?.seed != null ? 10 : 0);
    ui.text(mid, cy - 14, S.save(slot), { size: 20, bold: true, origin: [0.5, 0.5] });
    ui.text(mid, cy + 16, info ? S.days(info.days) : S.empty, { size: 15, bold: !!info, color: info ? '#ffffff' : T.c.dim, origin: [0.5, 0.5] });
    if (info?.seed != null) ui.text(mid, cy + 40, S.seedLine(info.seed), { size: 12, color: T.c.dim, origin: [0.5, 0.5] });
    ui.zone(cx, y, cwRounded, h).on('pointerup', () => onSelect(slot));
  });
}

/** Yes/No dialog on top of everything. */
export function confirmDialog(scene, message, onYes, { yes = null, no = null, onNo = () => {} } = {}) {
  yes ??= S.confirm; no ??= S.cancel;
  const ui = new Ui(scene, 2000);
  const m = ui.modal(440, 190);
  ui.text(m.x + m.w / 2, m.y + 56, message, { size: 17, bold: true, align: 'center', wrap: m.w - 48, origin: [0.5, 0.5] });
  const close = () => scene.time.delayedCall(0, () => ui.clear());
  ui.button(m.x + 24, m.y + m.h - 64, (m.w - 64) / 2, 42, no, () => { close(); onNo(); });
  ui.button(m.x + 40 + (m.w - 64) / 2, m.y + m.h - 64, (m.w - 64) / 2, 42, yes, () => { close(); onYes(); }, { style: 'filled' });
  return ui;
}

/**
 * CREATE SAVE window (spec/pause-menu.md#create-save): pick a card, then act with the bottom-right buttons.
 * @param {() => object} getState  serializable game state
 * @param {{ onSaved?: () => void, onClose?: () => void }} cb
 */
export function saveDialog(scene, getState, { onSaved = () => {}, onClose = () => {} } = {}) {
  const ui = new Ui(scene, 1500);
  let selected = null, message = '';
  const rebuild = () => scene.time.delayedCall(0, build);
  const close = () => scene.time.delayedCall(0, () => ui.clear());
  const write = (slot) => {
    if (saveSlot(slot, getState())) { message = S.dialogs.saved(slot); rebuild(); onSaved(slot); } else { message = S.dialogs.refused; rebuild(); }
  };
  function build() {
    ui.clear();
    const m = ui.modal(720, 330, { title: S.createSave });
    ui.button(m.x + m.w - 46, m.y + 14, 32, 32, 'X', () => { close(); onClose(); }, { style: 'plain', size: 18 });
    drawSaveCards(ui, m.x + 24, m.y + 70, m.w - 48, 140, selected, (slot) => { selected = slot; message = ''; rebuild(); });
    if (message) ui.text(m.x + 24, m.y + m.h - 54, message, { size: 15, color: T.c.good });
    if (selected === null) return;
    const bx = m.x + m.w - 24;
    if (slotInfo(selected)) {
      ui.button(bx - 160, m.y + m.h - 64, 160, 42, S.overwrite, () => confirmDialog(scene, S.confirmOverwrite(selected), () => write(selected)), { style: 'filled' });
      ui.button(bx - 336, m.y + m.h - 64, 164, 42, S.removeSave, () => confirmDialog(scene, S.confirmRemove(selected), () => { removeSlot(selected); message = S.dialogs.removed(selected); rebuild(); }), { style: 'danger' });
    } else {
      ui.button(bx - 160, m.y + m.h - 64, 160, 42, S.saveGame, () => write(selected), { style: 'filled' });
    }
  }
  build();
  return ui;
}
