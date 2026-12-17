// In-game dashboard (spec/dashboard.md): navigation on the left (MARKET, BUILD, TECH TREE, BUILDINGS, [RANKING], TUTORIAL, WIKI, SETTINGS),
// the selected page on the right, X to close. The game keeps running behind it.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { services } from '../services.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { buildMarket } from './dashboard/marketPage.js';
import { buildBuildingsPage } from './dashboard/buildingsPage.js';
import { buildSettingsPage } from './dashboard/settingsPage.js';
import { buildTechTree } from './dashboard/techTreePage.js';
import { buildBuildPage } from './dashboard/buildPage.js';
import { buildWikiPage } from './dashboard/wikiPage.js';
import { buildTutorialPage } from './dashboard/tutorialPage.js';
import { buildRankingPage } from './dashboard/rankingPage.js';
import { isMultiplayer } from '../ui/players.js';

const PAGES = [
  { key: 'market', label: () => S.market, build: buildMarket },
  { key: 'build', label: () => S.build, build: buildBuildPage },
  { key: 'techtree', label: () => S.techTree, build: buildTechTree },
  { key: 'buildings', label: () => S.buildingsNav, build: buildBuildingsPage },
  // Multiplayer only: above TUTORIAL (approved 2026-12-08).
  { key: 'ranking', label: () => S.ranking.nav, build: buildRankingPage, multi: true },
  { key: 'tutorial', label: () => S.tutorialNav, build: buildTutorialPage },
  { key: 'wiki', label: () => S.wiki, build: buildWikiPage },
  { key: 'settings', label: () => S.settings, build: buildSettingsPage },
];

export class DashboardScene extends Phaser.Scene {
  constructor() { super('Dashboard'); }

  /** @param {{ session: import('../session/GameSession.js').GameSession }} data */
  init(data) { this.session = data.session; }

  create() {
    this.ui = new Ui(this);
    this.pageUi = new Ui(this, 10);
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    // What a page shows depends on these; selling only changes values, which the pages refresh themselves.
    this.offSim = this.session.sim.on(['build', 'destroy', 'unlock', 'toggle', 'debug'], () => { this.pageDirty = true; });
    this.input.on('wheel', (p, _over, dx, dy) => this.page?.wheel?.(dy, p, dx));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.page?.destroy?.();
      this.page = null;
      this.scale.off('resize', this.onResize);
      this.offLang();
      this.offSim();
      services.cards.hide();
      this.session = null;   // the scene object outlives the game: let go of its Simulation and World
      this.pauseBtn = null;
    });
  }

  /** The pages of this game: RANKING only with several players. */
  get pages() { return PAGES.filter((p) => !p.multi || isMultiplayer(this.session.sim)); }

  /** Page state that survives closing and reopening the dashboard; it belongs to the session. */
  get memory() { return this.session.dashboardMemory; }

  get rect() {
    const W = this.scale.width, H = this.scale.height;
    return { x: 20, y: 64, w: W - 40, h: H - 84 };
  }

  build() {
    const ui = this.ui;
    ui.clear();
    // A narrower navigation on a small window (plans/done/responsive-ui-plan.md).
    const r = this.rect, navW = r.w < 1200 ? 172 : 200;
    ui.blocker(0, 52, this.scale.width, this.scale.height - 52);
    ui.rect(r.x, r.y, r.w, r.h, T.panel, 0.96, { stroke: 2, strokeColor: T.line, radius: 10 });
    ui.rect(r.x, r.y, navW, r.h, T.navy, 0.9, { radius: 10 });
    // Seven pages (eight with RANKING): on a short window the buttons move closer so they stay above the note at the bottom.
    const pages = this.pages;
    const step = Math.max(40, Math.min(56, Math.floor((r.h - 120) / pages.length)));
    pages.forEach((p, k) => {
      ui.button(r.x + 14, r.y + 18 + k * step, navW - 28, Math.min(44, step - 6), p.label(), () => { this.memory.page = p.key; this.needsBuild = true; },
        { style: 'outline', size: T.f.ml, selected: this.memory.page === p.key });
    });
    ui.text(r.x + 16, r.y + r.h - 84, S.dash.keepsRunning, { size: T.f.s, color: T.c.dim });
    const session = this.session;
    this.pauseBtn = ui.iconButton(r.x + 14, r.y + r.h - 44, 34, session.sim.paused ? 'play' : 'pause', () => session.togglePause());
    // EXIT opens the pause menu (save, quit to the main menu), as Esc does: in a full-screen iframe (CrazyGames) Esc
    // leaves full screen instead of reaching the game (spec/dashboard.md).
    ui.button(r.x + 14 + 34 + 10, r.y + r.h - 44, navW - 28 - 44, 34, S.dash.exit, () => session.openPause(), { style: 'outline', size: T.f.m });
    ui.button(r.x + r.w - 48, r.y + 10, 36, 36, 'X', () => session.toggleDashboard(false), { style: 'plain', size: T.f.xl });
    this.pageRect = { x: r.x + navW + 20, y: r.y + 16, w: r.w - navW - 76, h: r.h - 32 };
    this.buildPage();
  }

  buildPage() {
    this.pageDirty = false;
    this.page?.destroy?.();
    this.pageUi.clear();
    services.cards.hide();
    const memory = this.memory;
    const def = this.pages.find((p) => p.key === memory.page) ?? this.pages[0];
    this.page = def.build(this.pageUi, this.pageRect, {
      scene: this,
      sim: this.session.sim,
      session: this.session,
      memory,
      rebuild: () => { this.pageDirty = true; },
      place: (slug) => this.session.startPlacing(slug),
    });
  }

  update(_t, delta) {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
    if (this.pageDirty) this.buildPage();
    this.pauseBtn?.setKind(this.session.sim.paused ? 'play' : 'pause');
    this.page?.refresh?.(delta);
    services.cards.render(delta);
  }
}
