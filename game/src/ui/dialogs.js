// Save cards and modal dialogs shared by the main menu and the pause menu.
import { Ui, T } from './Ui.js';
import { S } from '../strings.js';
import { SLOTS, slotInfo, saveSlot, removeSlot } from '../state/saveStore.js';
import { textField } from './domInput.js';
import { drawCloudList, cloudListHeight } from './cloudList.js';
import { followCloudSaves, MAX_CLOUD_SAVES, SAVE_NAME_MAX } from '../net/cloudSaves.js';
import { firebaseConfigured } from '../net/config.js';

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
    // A short card (a low window with cloud saves) leaves out the seed line.
    const seedLine = info?.seed != null && h >= 90;
    const mid = Math.round(cx + cwRounded / 2), cy = Math.round(y + h / 2) - (seedLine ? 10 : 0);
    ui.text(mid, cy - 14, S.save(slot), { size: T.f.xl, bold: true, origin: [0.5, 0.5] });
    ui.text(mid, cy + 16, info ? S.days(info.days) : S.empty, { size: T.f.ml, bold: !!info, color: info ? (info.oldMap ? T.c.dim : '#ffffff') : T.c.dim, origin: [0.5, 0.5] });
    // a save of the old, flat map cannot be loaded: marked (it can be overwritten)
    if (seedLine) {
      const line = info.oldMap ? S.oldMapTag : [S.seedLine(info.seed), S.worldSizeKm[info.worldSize]].filter(Boolean).join(' · ');
      ui.text(mid, cy + 40, line, { size: T.f.s, bold: info.oldMap, color: info.oldMap ? T.c.bad : T.c.dim, origin: [0.5, 0.5] });
    }
    ui.zone(cx, y, cwRounded, h).on('pointerup', () => onSelect(slot));
  });
}

/** Yes/No dialog on top of everything. */
export function confirmDialog(scene, message, onYes, { yes = null, no = null, onNo = () => {} } = {}) {
  yes ??= S.confirm; no ??= S.cancel;
  const ui = new Ui(scene, 2000);
  const m = ui.modal(440, 190);
  ui.text(m.x + m.w / 2, m.y + 56, message, { size: T.f.l, bold: true, align: 'center', wrap: m.w - 48, origin: [0.5, 0.5] });
  const close = () => scene.time.delayedCall(0, () => ui.clear());
  ui.button(m.x + 24, m.y + m.h - 64, (m.w - 64) / 2, 42, no, () => { close(); onNo(); });
  ui.button(m.x + 40 + (m.w - 64) / 2, m.y + m.h - 64, (m.w - 64) / 2, 42, yes, () => { close(); onYes(); }, { style: 'filled' });
  return ui;
}

/**
 * CREATE SAVE window (spec/pause-menu.md#create-save): pick a card, then act with the bottom-right buttons.
 * Signed in (Firebase set), the account's cloud saves are on top: a name field with NEW SAVE, and a selected row can be
 * overwritten or removed (spec/new-game.md#felhős-mentések-belépve).
 * @param {() => object} getState  serializable game state
 * @param {{ onSaved?: () => void, onClose?: () => void, getInfo?: () => import('../net/cloudSaves.js').SaveInfo }} cb
 */
export function saveDialog(scene, getState, { onSaved = () => {}, onClose = () => {}, getInfo = null } = {}) {
  const ui = new Ui(scene, 1500);
  /** @type {number | null} */
  let selected = null;
  /** @type {string | null} */
  let cloudSel = null;
  let message = '', bad = false, busy = false;
  /** @type {import('../net/cloudSaves.js').CloudView} */
  let cloud = { uid: null, net: null, saves: undefined };
  const scroll = { top: 0 };
  let field = null, offCloud = null, closed = false;
  const defaultName = () => S.cloud.defaultName(getInfo ? getInfo().day : 0);
  const rebuild = () => scene.time.delayedCall(0, () => { if (!closed) build(); });
  // A resize (the CrazyGames frame settling, a window change) rebuilds the dialog, so the DOM field follows its row.
  const onResize = () => rebuild();
  const dispose = () => { closed = true; offCloud?.(); offCloud = null; field?.remove(); field = null; scene.scale.off('resize', onResize); };
  const close = () => { dispose(); scene.time.delayedCall(0, () => ui.clear()); };
  scene.events.once('shutdown', dispose);
  scene.scale.on('resize', onResize);
  const say = (text, isBad = false) => { message = text; bad = isBad; rebuild(); };
  const write = (slot) => {
    if (saveSlot(slot, getState())) { say(S.dialogs.saved(slot)); onSaved(slot); } else say(S.dialogs.refused, true);
  };
  /** @param {string | null} id null: a new cloud save */
  const writeCloud = async (id) => {
    if (busy || !cloud.net || !getInfo) return;
    busy = true;
    rebuild();
    const name = field?.value ?? '';
    try {
      const { writeCloudSave } = await import('../net/cloudSaves.js');
      cloudSel = await writeCloudSave(cloud.net, id, name, getState(), getInfo());
      selected = null;
      say(S.cloud.saved(name.trim()));
      onSaved();
    } catch (e) {
      field?.setInvalid(e?.code === 'name' || e?.code === 'profane');
      say(S.cloud.errors[e?.code] ?? S.cloud.errors.failed, true);
    } finally {
      busy = false;
      rebuild();
    }
  };
  const removeCloud = (c) => confirmDialog(scene, S.cloud.confirmRemove(c.name), async () => {
    try {
      const { removeCloudSave } = await import('../net/cloudSaves.js');
      if (cloud.net) await removeCloudSave(cloud.net, c.id);
      if (cloudSel === c.id) cloudSel = null;
      say(S.cloud.removed(c.name));
    } catch { say(S.cloud.errors.failed, true); }
  });
  if (firebaseConfigured() && getInfo) {
    offCloud = followCloudSaves((v) => {
      cloud = v;
      if (cloudSel && !v.saves?.some((c) => c.id === cloudSel)) cloudSel = null;
      rebuild();
    });
  }
  function build() {
    ui.clear();
    const signedIn = !!cloud.uid;
    // The cloud part fits the window: 340 when there is room, at least one cloud row on a low window (800 × 400).
    const cloudH = signedIn ? Math.max(cloudListHeight(1) + 102, Math.min(340, scene.scale.height - 40 - 330)) : 0;
    const m = ui.modal(signedIn ? 760 : 720, 330 + cloudH, { title: S.createSave });
    ui.button(m.x + m.w - 46, m.y + 14, 32, 32, 'X', () => { close(); onClose(); }, { style: 'plain', size: T.f.lg });
    let y = m.y + 70;
    if (signedIn) {
      // Name field + NEW SAVE, then the list.
      ui.text(m.x + 24, y, S.cloud.nameLabel, { size: T.f.sm, bold: true, color: T.c.accent });
      y += 22;
      const fw = m.w - 48 - 190;
      if (!field) field = textField(m.x + 24, y, fw, 44, { value: defaultName(), size: T.f.l, maxLength: SAVE_NAME_MAX, onInput: () => field?.setInvalid(false), onEnter: () => writeCloud(null) });
      else field.place(m.x + 24, y, fw, 44);
      const full = (cloud.saves?.length ?? 0) >= MAX_CLOUD_SAVES;
      ui.button(m.x + m.w - 24 - 176, y, 176, 44, S.cloud.newSave, () => writeCloud(null), { style: 'filled', size: T.f.ml, enabled: !busy && !!cloud.net && !full });
      y += 64;
      drawCloudList(ui, m.x + 24, y, m.w - 48, cloudH - 102, cloud, {
        selected: cloudSel,
        onSelect: (id) => { cloudSel = id; selected = null; message = ''; const c = cloud.saves?.find((x) => x.id === id); if (c && field) field.value = c.name; rebuild(); },
        onRemove: removeCloud,
        scroll, rebuild, empty: S.cloud.emptyHere,
      });
      y += cloudH - 92;
      ui.text(m.x + 24, y, S.cloud.local, { size: T.f.sm, bold: true, color: T.c.accent });
      y += 24;
    } else if (field) {
      field.remove();
      field = null;
    }
    drawSaveCards(ui, m.x + 24, y, m.w - 48, signedIn ? 120 : 140, selected, (slot) => { selected = slot; cloudSel = null; message = ''; rebuild(); });
    if (message) ui.text(m.x + 24, m.y + m.h - 54, message, { size: T.f.ml, color: bad ? T.c.bad : T.c.good, wrap: m.w - 400 });
    const bx = m.x + m.w - 24, by = m.y + m.h - 64;
    if (cloudSel !== null) {
      const c = cloud.saves?.find((x) => x.id === cloudSel);
      if (c) ui.button(bx - 160, by, 160, 42, S.overwrite, () => confirmDialog(scene, S.cloud.confirmOverwrite(c.name), () => writeCloud(c.id)), { style: 'filled', enabled: !busy });
      return;
    }
    if (selected === null) return;
    if (slotInfo(selected)) {
      ui.button(bx - 160, by, 160, 42, S.overwrite, () => confirmDialog(scene, S.confirmOverwrite(selected), () => write(selected)), { style: 'filled' });
      ui.button(bx - 336, by, 164, 42, S.removeSave, () => confirmDialog(scene, S.confirmRemove(selected), () => { removeSlot(selected); say(S.dialogs.removed(selected)); }), { style: 'danger' });
    } else {
      ui.button(bx - 160, by, 160, 42, S.saveGame, () => write(selected), { style: 'filled' });
    }
  }
  build();
  return ui;
}
