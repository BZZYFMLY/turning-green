// RANKING page (multiplayer only; spec/dashboard.md#ranking-csak-többjátékos-módban): every player's current
// standing, sorted by money (a tie: more days survived first). Per row: colour and name, money, buildings per
// product chain (attachments not counted), CO2 %, income per minute over the last game day, specialization,
// status, and a goto icon that closes the dashboard and moves the camera to the player's start.
import { T, money } from '../../ui/Ui.js';
import { readableSize } from '../../ui/uiScale.js';
import { BALANCE } from '../../config/balance.js';
import { CHAINS } from '../../config/buildings.js';
import { rankingRows } from '../../session/ranking.js';
import { S } from '../../strings.js';
import { playerColor, playerPhoto, playerName } from '../../ui/players.js';
import { drawAvatar } from '../../ui/avatar.js';

export function buildRankingPage(ui, R, ctx) {
  const { sim, session } = ctx;
  const K = S.ranking;
  ui.text(R.x, R.y, K.title, { size: T.f.xxl, bold: true, color: T.c.accent });
  ui.text(R.x, R.y + 34, K.note, { size: T.f.s, color: T.c.dim, wrap: R.w });

  // Columns: fixed ones, the seven chains share the rest of the width.
  const fixed = { rank: 28, player: 150, money: 100, co2: 62, income: 96, spec: 92, status: 128, go: 44 };
  const fixedW = Object.values(fixed).reduce((a, b) => a + b, 0);
  // A narrow page (a small window, plans/done/responsive-ui-plan.md 3.2) leaves out the chain columns, the least
  // important ones: below 44 px each their headers run into each other and the last columns leave the page.
  const chains = R.w - fixedW >= CHAINS.length * 44 ? CHAINS : [];
  const chainW = chains.length ? Math.floor((R.w - fixedW) / CHAINS.length) : 0;
  // Without them, the freed width goes to the three columns with long headers.
  if (!chains.length) { const add = Math.max(0, Math.floor((R.w - fixedW) / 3)); fixed.income += add; fixed.spec += add; fixed.status += add; }
  const cols = [];
  let x = R.x;
  const col = (key, w) => { cols.push({ key, x, w }); x += w; };
  col('rank', fixed.rank); col('player', fixed.player); col('money', fixed.money);
  for (const k of chains) col(k, chainW);
  col('co2', fixed.co2); col('income', fixed.income); col('spec', fixed.spec); col('status', fixed.status); col('go', fixed.go);
  const at = Object.fromEntries(cols.map((c) => [c.key, c]));

  const headY = R.y + 70;
  const head = { rank: '#', player: K.player, money: K.money, co2: K.co2, income: K.income, spec: K.spec, status: K.status, go: '' };
  for (const k of CHAINS) head[k] = K.chains[k];
  for (const c of cols) {
    const centred = CHAINS.includes(c.key);
    ui.text(centred ? c.x + c.w / 2 : c.x, headY, head[c.key], { size: T.f.xs, bold: true, color: T.c.dim, origin: [centred ? 0.5 : 0, 0] });
  }

  const rowH = 46, top = headY + 24;
  let rows = rankingRows(sim);
  const order = rows.map((r) => r.id).join('|');
  const cells = rows.map((r, k) => {
    const y = top + k * (rowH + 6);
    const mine = r.id === sim.viewer && !session.spectator;   // a spectator has no company of its own
    ui.rect(R.x - 8, y, R.w + 8, rowH, mine ? T.panel3 : T.panel2, 1, { radius: 8, stroke: mine ? 2 : 0, strokeColor: T.accent });
    const mid = y + rowH / 2;
    const t = (key, opt = {}) => {
      const c = at[key], centred = CHAINS.includes(key);
      return ui.text(centred ? c.x + c.w / 2 : c.x, mid, '', { size: T.f.m, origin: [centred ? 0.5 : 0, 0.5], ...opt });
    };
    ui.text(at.rank.x, mid, String(k + 1), { size: T.f.ml, bold: true, origin: [0, 0.5] });
    drawAvatar(ui, at.player.x + 8, mid, 11, playerColor(sim, r.id), playerPhoto(r.id));
    // The name fits its column (smaller type, then an ellipsis); the own row says (you) under it, not after it.
    const nameW = at.player.w - 30;
    const name = ui.text(at.player.x + 26, mine ? mid - 7 : mid, playerName(sim, r.id), { size: T.f.m, bold: true, origin: [0, 0.5] });
    for (let size = T.f.sm; name.width > nameW && size >= readableSize(T.f.xs); size--) name.setFontSize(size);
    while (name.width > nameW && name.text.length > 2) name.setText(name.text.slice(0, -2) + '…');
    if (mine) ui.text(at.player.x + 26, mid + 10, `(${S.players.you})`, { size: T.f.xs, bold: true, color: T.c.accent, origin: [0, 0.5] });
    const cell = { money: t('money', { bold: true }), co2: t('co2', { bold: true }), income: t('income'), spec: t('spec', { size: T.f.sm }), status: t('status', { size: T.f.s, bold: true }) };
    for (const ch of chains) cell[ch] = t(ch);
    ui.iconButton(at.go.x + 4, y + (rowH - 36) / 2, 36, 'goto', () => session.jumpToHome(r.id));
    return { id: r.id, cell };
  });

  const refresh = () => {
    rows = rankingRows(sim);
    if (rows.map((r) => r.id).join('|') !== order) { ctx.rebuild(); return; }   // the order changed: draw again
    rows.forEach((r, k) => {
      const { cell } = cells[k];
      const dim = r.out ? T.c.dim : null;
      cell.money.setText(money(r.money)).setColor(dim ?? T.c.text);
      for (const ch of chains) cell[ch].setText(String(r.chains[ch])).setColor(dim ?? (r.chains[ch] ? T.c.text : T.c.dim));
      cell.co2.setText(`${r.co2.toFixed(1)}%`).setColor(dim ?? (r.co2 >= BALANCE.co2Warn ? T.c.bad : r.co2 >= BALANCE.co2Warn - 5 ? T.c.warn : T.c.text));
      cell.income.setText(r.income === null || r.out ? '–' : money(r.income)).setColor(dim ?? T.c.text);
      cell.spec.setText(r.spec ? K.branches[r.spec] : '–').setColor(dim ?? T.c.text);
      const status = r.out ? K.out(Math.floor(r.outAt / BALANCE.secondsPerDay)) : session.presence(r.id) === 'away' ? K.away : K.online;
      cell.status.setText(status).setColor(r.out ? T.c.bad : session.presence(r.id) === 'away' ? T.c.warn : T.c.good);
    });
  };
  refresh();
  let timer = 0;
  return { refresh(dt) { timer += dt; if (timer > 1000) { timer = 0; refresh(); } } };
}
