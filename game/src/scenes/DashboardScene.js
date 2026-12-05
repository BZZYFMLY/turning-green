// In-game dashboard (spec/dashboard.md): navigation on the left (STATISTICS, TECH TREE, BUILD),
// the selected page on the right, X to close. The game keeps running behind it.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { services } from '../services.js';
import { S } from '../strings.js';
import { buildStatistics } from './dashboard/statisticsPage.js';
import { buildTechTree } from './dashboard/techTreePage.js';
import { buildBuildPage } from './dashboard/buildPage.js';

const PAGES = [
  { key: 'statistics', label: S.statistics, build: buildStatistics },
  { key: 'techtree', label: S.techTree, build: buildTechTree },
  { key: 'build', label: S.build, build: buildBuildPage },
];
/** Page state that survives closing and reopening the dashboard within a session. */
const memory = { page: 'statistics', sell: {}, scroll: {}, techSelected: null, buildSelected: null };

export class DashboardScene extends Phaser.Scene {
  constructor() { super('Dashboard'); }

  create() {
    this.ui = new Ui(this);
    this.pageUi = new Ui(this, 10);
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offSim = services.sim.on((e) => { if (['build', 'destroy', 'unlock', 'sell'].includes(e.type)) this.pageDirty = true; });
    this.input.on('wheel', (p, _over, _dx, dy) => this.page?.wheel?.(dy, p));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.onResize);
      this.offSim();
      services.cards.hide();
    });
  }

  get rect() {
    const W = this.scale.width, H = this.scale.height;
    return { x: 20, y: 64, w: W - 40, h: H - 84 };
  }

  build() {
    const ui = this.ui;
    ui.clear();
    const r = this.rect, navW = 200;
    ui.blocker(0, 52, this.scale.width, this.scale.height - 52);
    ui.rect(r.x, r.y, r.w, r.h, T.panel, 0.96, { stroke: 2, strokeColor: T.line, radius: 10 });
    ui.rect(r.x, r.y, navW, r.h, T.navy, 0.9, { radius: 10 });
    PAGES.forEach((p, k) => {
      ui.button(r.x + 14, r.y + 18 + k * 56, navW - 28, 44, p.label, () => { memory.page = p.key; this.needsBuild = true; },
        { style: 'outline', size: 15, selected: memory.page === p.key });
    });
    ui.text(r.x + 16, r.y + r.h - 70, 'The game keeps running.\nTab or Esc closes.', { size: 12, color: T.c.dim });
    const sim = services.sim;
    this.pauseBtn = ui.button(r.x + 14, r.y + r.h - 34 - 4, navW - 28, 30, sim.paused ? S.start : S.pause, () => this.scene.get('Game').togglePause(), { style: 'outline', size: 13 });
    ui.button(r.x + r.w - 48, r.y + 10, 36, 36, 'X', () => this.scene.get('Game').toggleDashboard(false), { style: 'plain', size: 20 });
    this.pageRect = { x: r.x + navW + 20, y: r.y + 16, w: r.w - navW - 76, h: r.h - 32 };
    this.buildPage();
  }

  buildPage() {
    this.pageDirty = false;
    this.pageUi.clear();
    services.cards.hide();
    const def = PAGES.find((p) => p.key === memory.page) ?? PAGES[0];
    this.page = def.build(this.pageUi, this.pageRect, {
      scene: this,
      sim: services.sim,
      memory,
      rebuild: () => { this.pageDirty = true; },
      place: (slug) => this.scene.get('Game').startPlacing(slug),
    });
  }

  update(_t, delta) {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
    if (this.pageDirty) this.buildPage();
    const label = services.sim.paused ? S.start : S.pause;
    if (this.lastPause !== label) { this.pauseBtn?.setLabel(label); this.lastPause = label; }
    this.page?.refresh?.(delta);
    services.cards.render(delta);
  }
}
