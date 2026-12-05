// TECH TREE page (spec/dashboard.md#tech-tree, spec/buildings-and-tech-tree.md#tech-tree):
// tiers as columns, prerequisite lines, click a technology to see its effect and price, then UNLOCK.
import { T, money } from '../../ui/Ui.js';
import { TECHS, DEF } from '../../config/buildings.js';
import { describe, prereqText } from '../../ui/describe.js';
import { S } from '../../strings.js';

export function buildTechTree(ui, R, ctx) {
  const { sim, memory } = ctx;
  const tiers = [0, 1, 2, 3, 4].map((t) => TECHS.filter((b) => b.tier === t));
  const detailH = 132;
  const treeH = R.h - detailH - 16;
  const colGap = 28;
  const colW = (R.w - colGap * 4) / 5;
  const maxRows = Math.max(...tiers.map((c) => c.length));
  const nodeH = Math.min(44, (treeH - 24 - (maxRows - 1) * 6) / maxRows);
  const pos = {};
  tiers.forEach((col, t) => {
    const x = R.x + t * (colW + colGap);
    ui.text(x, R.y, `TIER ${t}`, { size: 12, bold: true, color: T.c.dim });
    const totalH = col.length * nodeH + (col.length - 1) * 6;
    const y0 = R.y + 22 + Math.max(0, (treeH - 22 - totalH) / 2);
    col.forEach((b, k) => { pos[b.slug] = { x, y: y0 + k * (nodeH + 6), w: colW, h: nodeH }; });
  });

  // Prerequisite lines (slug prerequisites; "any ..." conditions are listed in the details).
  const lines = ui.graphics();
  for (const b of TECHS) {
    for (const p of b.prereq) {
      if (!pos[p]) continue;
      const a = pos[p], c = pos[b.slug];
      const done = sim.isUnlocked(p);
      lines.lineStyle(2, done ? T.accent : T.line, done ? 0.7 : 0.9);
      const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = c.x, y2 = c.y + c.h / 2;
      if (x2 > x1) {
        const mx = x1 + (x2 - x1) / 2;
        lines.beginPath(); lines.moveTo(x1, y1); lines.lineTo(mx, y1); lines.lineTo(mx, y2); lines.lineTo(x2, y2); lines.strokePath();
      } else {
        lines.lineBetween(a.x + a.w / 2, a.y + a.h, c.x + c.w / 2, c.y);
      }
    }
  }

  for (const b of TECHS) {
    const p = pos[b.slug];
    const unlocked = sim.isUnlocked(b.slug);
    const avail = !unlocked && sim.prereqMet(b.slug);
    const sel = memory.techSelected === b.slug;
    ui.rect(p.x, p.y, p.w, p.h, unlocked ? T.panel3 : T.panel2, unlocked || avail ? 1 : 0.55,
      { stroke: sel ? 3 : 1.5, strokeColor: sel ? 0xffffff : unlocked ? T.accent : avail ? T.warn : T.line, radius: 6 });
    const icon = Math.min(p.h - 10, 28);
    ui.image(p.x + 6 + icon / 2, p.y + p.h / 2, `icon-${b.slug}`, icon)?.setAlpha(unlocked || avail ? 1 : 0.45);
    ui.text(p.x + icon + 12, p.y + p.h / 2, b.name, { size: Math.min(14, Math.max(11, p.h * 0.32)), bold: true, color: unlocked || avail ? T.c.text : T.c.dim, origin: [0, 0.5] });
    ui.text(p.x + p.w - 6, p.y + p.h / 2, unlocked ? '✓' : b.unlock ? money(b.unlock) : 'free', { size: 12, bold: true, color: unlocked ? T.c.good : avail ? T.c.warn : T.c.dim, origin: [1, 0.5] });
    ui.zone(p.x, p.y, p.w, p.h).on('pointerup', () => { memory.techSelected = b.slug; ctx.rebuild(); });
  }

  // Details of the selected technology: main effect and costs before buying (spec/game-dilemma.md).
  const dy = R.y + R.h - detailH;
  ui.rect(R.x, dy, R.w, detailH, T.navy, 0.85, { radius: 8 });
  const slug = memory.techSelected;
  if (!slug) {
    ui.text(R.x + 16, dy + 16, 'Select a technology to see what it does and what it costs.', { size: 15, color: T.c.dim });
    ui.text(R.x + 16, dy + 44, 'Blue: unlocked · yellow: can be unlocked now · grey: prerequisites missing. Unlocked technologies appear on the BUILD page (this save only).', { size: 13, color: T.c.dim, wrap: R.w - 32 });
    return {};
  }
  const d = DEF[slug];
  const info = describe(slug);
  ui.text(R.x + 16, dy + 12, d.name.toUpperCase(), { size: 18, bold: true, color: T.c.accent });
  const get = (k) => info.lines.find(([n]) => n === k)?.[1] ?? '–';
  ui.text(R.x + 16, dy + 42, `Produces: ${get('Produces')}\nNeeds: ${get('Needs')}\nEmission: ${get('Emission')}`, { size: 14, wrap: R.w * 0.45 });
  ui.text(R.x + R.w * 0.48, dy + 42, `Build: ${money(sim.buildPrice(slug))} each\nRequires: ${prereqText(slug)}\nClass: ${get('Class')}`, { size: 14, wrap: R.w * 0.3 });
  const chk = sim.canUnlock(slug);
  const unlocked = sim.isUnlocked(slug);
  const bx = R.x + R.w - 200;
  if (unlocked) {
    ui.text(bx, dy + 20, 'UNLOCKED', { size: 16, bold: true, color: T.c.good });
    ui.button(bx, dy + 64, 184, 44, 'GO TO BUILD', () => { memory.page = 'build'; ctx.scene.needsBuild = true; }, { style: 'outline', size: 14 });
  } else {
    ui.text(bx, dy + 16, d.unlock ? money(d.unlock) : 'free', { size: 20, bold: true });
    if (!chk.ok) ui.text(bx, dy + 44, chk.reason, { size: 13, color: T.c.bad });
    ui.button(bx, dy + 70, 184, 44, S.unlock, () => { sim.unlock(slug); ctx.rebuild(); }, { style: 'filled', enabled: chk.ok });
  }
  // Money changes while the page is open: redraw when the UNLOCK button's state would change.
  let timer = 0;
  return {
    refresh(dt) {
      timer += dt;
      if (timer < 400) return;
      timer = 0;
      if (!unlocked && sim.canUnlock(slug).ok !== chk.ok) ctx.rebuild();
    },
  };
}
