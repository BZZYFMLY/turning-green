// BUILDINGS page (approved 2026-12-06): a card per placed building in build order, with its map coordinates
// (the cell of its centre, like the camera's on the HUD), status and production. The arrow closes the dashboard
// and moves the camera there; the eye (off by default) shows a HUD marker for the building (HudScene).
// Excavators and vehicles have no card of their own: they are listed on their host's card.
import { T } from '../../ui/Ui.js';
import { BALANCE } from '../../config/balance.js';
import { perMin, fmtAmount } from '../../ui/describe.js';
import { S, nameOf, effectOf } from '../../strings.js';

export function buildBuildingsPage(ui, R, ctx) {
  const { sim, memory, session } = ctx;
  const L = S.buildingsList;
  // Only the own buildings (spec/multiplayer.md: the markers show the own buildings only).
  const units = sim.me.units.filter((u) => !u.attached).sort((a, b) => a.id - b.id);
  const cardH = 66, gap = 8, top = R.y + 24;
  const visible = Math.max(1, Math.floor((R.y + R.h - top + gap) / (cardH + gap)));
  const maxScroll = Math.max(0, units.length - visible);
  const scroll = Math.min(memory.scroll.buildings ?? 0, maxScroll);
  ui.text(R.x, R.y, L.header(units.length, maxScroll > 0), { size: T.f.s, bold: true, color: T.c.dim });
  if (!units.length) ui.text(R.x, top + 10, L.none, { size: T.f.ml, color: T.c.dim });

  const refreshers = [];
  const btn = 36, textX = R.x + 60, midX = R.x + Math.max(330, Math.round(R.w * 0.34));
  const midW = R.x + R.w - (btn + 10) * 2 - 16 - midX;
  units.slice(scroll, scroll + visible).forEach((u, k) => {
    const d = u.def;
    const y = top + k * (cardH + gap);
    const tracked = session.tracked.has(u.id);
    ui.rect(R.x, y, R.w, cardH, T.panel2, 1, { radius: 8, stroke: tracked ? 2 : 0, strokeColor: T.accent });
    ui.image(R.x + 30, y + cardH / 2, `icon-${u.slug}`, 40);
    const carried = u.attachments.length ? `  + ${u.attachments.map((a) => nameOf(a.slug)).join(', ')}` : '';
    ui.text(textX, y + 10, `${nameOf(u.slug).toUpperCase()}  #${u.id}`, { size: T.f.ml, bold: true, wrap: midX - textX - 12 });
    const c = { x: Math.floor(u.center.x), z: Math.floor(u.center.z) };
    const second = ui.text(textX, y + 36, '', { size: T.f.sm, color: T.c.dim, wrap: midX - textX - 12 });
    const prod = ui.text(midX, y + 10, '', { size: T.f.sm, wrap: midW });
    const use = ui.text(midX, y + 36, '', { size: T.f.sm, color: T.c.dim, wrap: midW });
    refreshers.push(() => {
      const pct = u.ratio > 0 && u.ratio < 1 ? ` (${Math.round(u.ratio * 100)}%)` : '';
      second.setText(`${L.coords(c.x, c.z)} · ${S.status[u.status]}${pct}`);
      second.setColor(u.status === 'ok' ? T.c.dim : u.ratio > 0 ? T.c.warn : T.c.bad);
      const boost = u.excavator ? 1 + BALANCE.excavatorBoost : 1;
      const out = Object.keys(d.produces).length ? perMin(d.produces, u.ratio * boost) : effectOf(u.slug) || '–';
      prod.setText(`${L.produces(out)}${carried}`);
      const inputs = Object.keys(d.needs).length ? perMin(d.needs, u.ratio) : L.nothing;
      use.setText(`${L.uses(inputs)}${d.pollution ? `   ·   ${L.emission(`${fmtAmount(u.emission)} ${S.perMin}`)}` : ''}`);
    });
    // Arrow: jump there; eye: HUD marker on / off (crossed out = off, the default).
    const bx = R.x + R.w - (btn + 10) * 2 - 6, by = y + (cardH - btn) / 2;
    ui.iconButton(bx, by, btn, 'goto', () => session.jumpTo(u.id));
    ui.iconButton(bx + btn + 10, by, btn, tracked ? 'eye' : 'eyeOff', () => { session.toggleTracked(u.id); ctx.rebuild(); });
  });

  let timer = 0;
  const refresh = () => { for (const f of refreshers) f(); };
  refresh();
  return {
    refresh(dt) { timer += dt; if (timer > 300) { timer = 0; refresh(); } },
    wheel(dy) {
      memory.scroll.buildings = Math.max(0, Math.min(maxScroll, scroll + Math.sign(dy)));
      if (memory.scroll.buildings !== scroll) ctx.rebuild();
    },
  };
}
