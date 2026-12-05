// TECH TREE page (spec/dashboard.md#tech-tree, spec/buildings-and-tech-tree.md#tech-tree).
// The tree is laid out at full size far off the main camera's view and shown through a second camera
// that clips it to the page: drag with the left mouse button to move, wheel to zoom, it scrolls to the right.
// Click a technology to see its effect and price, then UNLOCK.
import Phaser from 'phaser';
import { T, money } from '../../ui/Ui.js';
import { TECHS, DEF } from '../../config/buildings.js';
import { describe, prereqText } from '../../ui/describe.js';
import { S, nameOf, reasonText } from '../../strings.js';

const OX = 20000, OY = 20000;            // tree space, outside the main camera's view
const NODE_W = 280, NODE_H = 50, COL_GAP = 120, ROW_GAP = 16, PAD = 40;
const MIN_ZOOM = 0.45, MAX_ZOOM = 1.8;
const DRAG_THRESHOLD = 6;

export function buildTechTree(ui, R, ctx) {
  const { sim, memory, scene } = ctx;
  const L = S.tree;
  const detailH = 132;
  const view = { x: R.x, y: R.y + 22, w: R.w, h: R.h - detailH - 34 };
  ui.text(R.x, R.y, L.help, { size: 12, color: T.c.dim });
  ui.rect(view.x, view.y, view.w, view.h, T.navy, 0.6, { radius: 8 });

  // ---- layout in tree space ----
  const tiers = [0, 1, 2, 3, 4].map((t) => TECHS.filter((b) => b.tier === t));
  const maxRows = Math.max(...tiers.map((c) => c.length));
  const contentH = 40 + maxRows * (NODE_H + ROW_GAP);
  const contentW = tiers.length * NODE_W + (tiers.length - 1) * COL_GAP;
  const pos = {};
  tiers.forEach((col, t) => {
    const x = OX + t * (NODE_W + COL_GAP);
    ui.text(x, OY, L.tier(t), { size: 14, bold: true, color: T.c.dim });
    const colH = col.length * (NODE_H + ROW_GAP) - ROW_GAP;
    const y0 = OY + 40 + (contentH - 40 - colH) / 2;
    col.forEach((b, k) => { pos[b.slug] = { x, y: y0 + k * (NODE_H + ROW_GAP), w: NODE_W, h: NODE_H }; });
  });

  // Prerequisite lines ("any ..." conditions are listed in the details).
  const lines = ui.graphics();
  for (const b of TECHS) {
    for (const p of b.prereq) {
      if (!pos[p]) continue;
      const a = pos[p], c = pos[b.slug];
      const done = sim.isUnlocked(p);
      lines.lineStyle(2, done ? T.accent : T.line, done ? 0.75 : 1);
      const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = c.x, y2 = c.y + c.h / 2;
      if (x2 > x1) {
        const mx = x2 - COL_GAP / 2;
        lines.beginPath(); lines.moveTo(x1, y1); lines.lineTo(mx, y1); lines.lineTo(mx, y2); lines.lineTo(x2, y2); lines.strokePath();
        lines.fillStyle(done ? T.accent : T.line, 1); lines.fillTriangle(x2, y2, x2 - 8, y2 - 5, x2 - 8, y2 + 5);
      } else {
        lines.lineBetween(a.x + a.w / 2, a.y + a.h, c.x + c.w / 2, c.y);
      }
    }
  }

  // ---- camera: pan and zoom ----
  const cam = scene.cameras.add(view.x, view.y, view.w, view.h);
  cam.setName('techtree');
  const st = memory.tree ?? (memory.tree = {
    zoom: 1,
    cx: OX - PAD + view.w / 2,                                   // left edge of the tree at the left of the view
    cy: OY + Math.min(contentH / 2, view.h / 2 - PAD + 20),
  });
  const clamp = () => {
    const halfW = view.w / 2 / st.zoom, halfH = view.h / 2 / st.zoom;
    const minX = OX - PAD + halfW, maxX = OX + contentW + PAD - halfW;
    const minY = OY - PAD + halfH, maxY = OY + contentH + PAD - halfH;
    st.cx = minX > maxX ? OX + contentW / 2 : Phaser.Math.Clamp(st.cx, minX, maxX);
    st.cy = minY > maxY ? OY + contentH / 2 : Phaser.Math.Clamp(st.cy, minY, maxY);
  };
  const apply = () => { clamp(); cam.setZoom(st.zoom); cam.centerOn(st.cx, st.cy); };
  apply();
  const inView = (ptr) => ptr.x >= view.x && ptr.x <= view.x + view.w && ptr.y >= view.y && ptr.y <= view.y + view.h;

  let drag = null;
  const onDown = (ptr) => { if (inView(ptr) && ptr.leftButtonDown()) drag = { x: ptr.x, y: ptr.y, cx: st.cx, cy: st.cy, moved: false }; };
  const onMove = (ptr) => {
    if (!drag || !ptr.isDown) return;
    const dx = ptr.x - drag.x, dy = ptr.y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) drag.moved = true;
    if (drag.moved) { st.cx = drag.cx - dx / st.zoom; st.cy = drag.cy - dy / st.zoom; apply(); }
  };
  const onUp = () => { setTimeout(() => { drag = null; }, 0); };
  scene.input.on('pointerdown', onDown);
  scene.input.on('pointermove', onMove);
  scene.input.on('pointerup', onUp);

  // ---- nodes ----
  for (const b of TECHS) {
    const p = pos[b.slug];
    const unlocked = sim.isUnlocked(b.slug);
    const avail = !unlocked && sim.prereqMet(b.slug);
    const sel = memory.techSelected === b.slug;
    ui.rect(p.x, p.y, p.w, p.h, unlocked ? T.panel3 : T.panel2, unlocked || avail ? 1 : 0.6,
      { stroke: sel ? 3 : 2, strokeColor: sel ? 0xffffff : unlocked ? T.accent : avail ? T.warn : T.line, radius: 8 });
    ui.image(p.x + 26, p.y + p.h / 2, `icon-${b.slug}`, 32)?.setAlpha(unlocked || avail ? 1 : 0.45);
    const price = ui.text(p.x + p.w - 10, p.y + p.h / 2, unlocked ? '✓' : b.unlock ? money(b.unlock) : L.free,
      { size: 14, bold: true, color: unlocked ? T.c.good : avail ? T.c.warn : T.c.dim, origin: [1, 0.5] });
    // The name never runs into the price: smaller font first, then two lines.
    const room = p.w - 50 - price.width - 14;
    const name = ui.text(p.x + 50, p.y + p.h / 2, nameOf(b.slug), { size: 15, bold: true, color: unlocked || avail ? T.c.text : T.c.dim, origin: [0, 0.5] });
    if (name.width > room) {
      name.setFontSize(13);
      if (name.width > room) name.setWordWrapWidth(room).setLineSpacing(-2);
    }
    ui.zone(p.x, p.y, p.w, p.h).on('pointerup', () => {
      if (drag?.moved) return;   // the end of a drag is not a click
      memory.techSelected = b.slug;
      ctx.rebuild();
    });
  }

  // ---- details of the selected technology (main camera, below the tree) ----
  const dy = R.y + R.h - detailH;
  ui.rect(R.x, dy, R.w, detailH, T.navy, 0.85, { radius: 8 });
  const slug = memory.techSelected;
  let refresh = () => {};
  if (!slug) {
    ui.text(R.x + 16, dy + 16, L.select, { size: 15, color: T.c.dim });
    ui.text(R.x + 16, dy + 44, L.legend, { size: 13, color: T.c.dim, wrap: R.w - 32 });
  } else {
    const d = DEF[slug];
    const info = describe(slug);
    ui.text(R.x + 16, dy + 12, nameOf(slug).toUpperCase(), { size: 18, bold: true, color: T.c.accent });
    ui.text(R.x + 16, dy + 42, `${L.produces}: ${info.produces}\n${L.needs}: ${info.needs}\n${L.emission}: ${info.emission}`, { size: 14, wrap: R.w * 0.45 });
    ui.text(R.x + R.w * 0.48, dy + 42, `${L.buildEach(money(sim.buildPrice(slug)))}\n${L.requires}: ${prereqText(slug)}\n${L.cls}: ${info.cls}`, { size: 14, wrap: R.w * 0.3 });
    const chk = sim.canUnlock(slug);
    const unlocked = sim.isUnlocked(slug);
    const bx = R.x + R.w - 200;
    if (unlocked) {
      ui.text(bx, dy + 20, L.unlocked, { size: 16, bold: true, color: T.c.good });
      ui.button(bx, dy + 64, 184, 44, L.goToBuild, () => { memory.page = 'build'; ctx.scene.needsBuild = true; }, { style: 'outline', size: 14 });
    } else {
      ui.text(bx, dy + 16, d.unlock ? money(d.unlock) : L.free, { size: 20, bold: true });
      if (!chk.ok) ui.text(bx, dy + 44, reasonText(chk.reason), { size: 13, color: T.c.bad });
      ui.button(bx, dy + 70, 184, 44, S.unlock, () => { sim.unlock(slug); ctx.rebuild(); }, { style: 'filled', enabled: chk.ok });
    }
    // Money changes while the page is open: redraw when the UNLOCK button's state would change.
    let timer = 0;
    refresh = (dt) => {
      timer += dt;
      if (timer < 400) return;
      timer = 0;
      if (!unlocked && sim.canUnlock(slug).ok !== chk.ok) ctx.rebuild();
    };
  }

  return {
    refresh,
    /** Wheel zooms around the pointer; a horizontal wheel (touchpad) scrolls sideways. */
    wheel(dyWheel, ptr, dxWheel = 0) {
      if (!inView(ptr)) return;
      if (Math.abs(dxWheel) > Math.abs(dyWheel)) { st.cx += dxWheel / st.zoom; apply(); return; }
      const vx = view.x + view.w / 2, vy = view.y + view.h / 2;
      const wx = st.cx + (ptr.x - vx) / st.zoom, wy = st.cy + (ptr.y - vy) / st.zoom;
      st.zoom = Phaser.Math.Clamp(st.zoom * (dyWheel > 0 ? 1 / 1.12 : 1.12), MIN_ZOOM, MAX_ZOOM);
      st.cx = wx - (ptr.x - vx) / st.zoom;
      st.cy = wy - (ptr.y - vy) / st.zoom;
      apply();
    },
    destroy() {
      scene.input.off('pointerdown', onDown);
      scene.input.off('pointermove', onMove);
      scene.input.off('pointerup', onUp);
      scene.cameras.remove(cam);
    },
  };
}
