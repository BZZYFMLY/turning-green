// Desktop entry point (loaded by index.html after the mobile check).
// Canvas layers in #root, each with one owner and one WebGL context for the whole page: world (Three.js, bottom,
// services.worldRenderer, drawn by the running GameScene's World), UI (Phaser, middle, transparent),
// cards (Three.js, top, CardRenderer; pointer events pass through to Phaser).
// One game loop: Phaser steps the scenes; the scenes run the logic and call the Three.js renders.
import Phaser from 'phaser';
import { services } from './services.js';
import { settings } from './state/settingsStore.js';
import { detectWeakMachine } from './boot/weakMachine.js';
import { installHiDpi } from './ui/hidpi.js';
import { scaleFor, setUiScale, uiScale } from './ui/uiScale.js';
import { S } from './strings.js';
import { BootScene } from './scenes/BootScene.js';
import { MainMenuScene } from './scenes/MainMenuScene.js';
import { NewGameScene } from './scenes/NewGameScene.js';
import { LobbyScene } from './scenes/LobbyScene.js';
import { WikiScene } from './scenes/WikiScene.js';
import { TutorialScene } from './scenes/TutorialScene.js';
import { MapLoadScene } from './scenes/MapLoadScene.js';
import { GameScene } from './scenes/GameScene.js';
import { HudScene } from './scenes/HudScene.js';
import { DashboardScene } from './scenes/DashboardScene.js';
import { PauseScene } from './scenes/PauseScene.js';
import { GameOverScene } from './scenes/GameOverScene.js';
import { MatchEndScene } from './scenes/MatchEndScene.js';
import { InviteScene } from './scenes/InviteScene.js';
import { loadCrazyGames, followMuteSetting, setLoading, onCrazyJoinRoom, crazyGamesBuild, crazyDevice, platformLocale } from './platform/crazyGames.js';

// The CrazyGames package: the SDK first, its data module keeps the settings and saves (platform/crazyGames.js).
await loadCrazyGames();
// The CrazyGames package: phones and tablets by CrazyGames' device type (the user agent test of index.html only when
// the SDK does not tell): the mobile notice, and the game does not start.
if (crazyGamesBuild) {
  const device = crazyDevice();
  if (device ? device !== 'desktop' : /** @type {any} */ (window).__tgMobileUa) {
    if (/^hu/i.test(platformLocale())) document.querySelector('#mobile p').textContent = 'EZ A JÁTÉK CSAK ASZTALI SZÁMÍTÓGÉPEN MŰKÖDIK.';
    document.getElementById('loading')?.remove();
    document.getElementById('root')?.remove();
    document.getElementById('small')?.remove();
    document.getElementById('mobile').style.display = 'flex';
    await new Promise(() => {});   // nothing else starts
  }
}
setLoading(true);

services.root = document.getElementById('root');
services.weak = detectWeakMachine();
settings.init(services.weak.weak);

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'ui-layer',
  transparent: true,
  banner: false,
  render: { roundPixels: true },
  scale: { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight },
  input: { mouse: { preventDefaultWheel: true } },
  disableContextMenu: true,
  scene: [BootScene, MainMenuScene, NewGameScene, LobbyScene, WikiScene, TutorialScene, MapLoadScene, GameScene, HudScene, DashboardScene, PauseScene, GameOverScene, MatchEndScene, InviteScene],
});

followMuteSetting(game);
// CrazyGames: the player, already in the game, chose a friend's room in the CrazyGames UI (no page reload). While the
// game still loads, the boot scene takes it as its linked room; later the invite window handles it (it runs from the
// main menu or the boot's jump to the multiplayer tab on; without multiplayer the join is ignored).
onCrazyJoinRoom((code) => {
  const mgr = game.scene;
  if (mgr.isActive('Boot')) /** @type {any} */ (mgr.getScene('Boot')).linkedRoom = code.toUpperCase();
  else if (mgr.isActive('Invite')) /** @type {any} */ (mgr.getScene('Invite')).crazyJoin(code);
});

// The UI scale (ui/uiScale.js): Phaser's RESIZE mode sizes the game to its parent, so the parent is reported in
// logical pixels (CSS size / s). Same checks as Phaser's own getParentBounds: a change in size or scale, or a moved
// canvas, means a refresh.
{
  const sm = game.scale;
  sm.getParentBounds = function getParentBounds() {
    if (!this.parent) return false;
    const r = this.parent.getBoundingClientRect();
    const s = scaleFor(r.width, r.height);
    const w = r.width / s, h = r.height / s;
    if (s !== uiScale() || this.parentSize.width !== w || this.parentSize.height !== h) {
      setUiScale(s);
      this.parentSize.setSize(w, h);
      return true;
    }
    if (this.canvas) {
      const c = this.canvas.getBoundingClientRect();
      const x = c.left + (window.pageXOffset || 0) - (document.documentElement.clientLeft || 0);
      const y = c.top + (window.pageYOffset || 0) - (document.documentElement.clientTop || 0);
      if (x !== this.canvasBounds.x || y !== this.canvasBounds.y) return true;
    }
    return false;
  };
  sm.refresh();
}

// Sharp UI on high-DPI screens: the Phaser canvas renders at CSS size × devicePixelRatio (see ui/hidpi.js).
if (game.isRunning) installHiDpi(game); else game.events.once(Phaser.Core.Events.READY, () => installHiDpi(game));

// Window size gate (index.html, spec/main-menu.md#minimális-ablakméret): the game stops while the window is too small.
// Phaser measures the canvas while the layout is still changing (and not at all while paused), so after a resize it can
// keep the old canvas bounds and map pointer positions with a wrong scale: the HUD and the menus stop reacting to
// clicks (e.g. after DevTools made the window too small and closed again). Measuring again once the layout has
// settled, and on every resume, keeps the input in step with the canvas.
let remeasure = 0;
const remeasureSoon = () => {
  cancelAnimationFrame(remeasure);
  remeasure = requestAnimationFrame(() => requestAnimationFrame(() => game.scale.refresh()));
};
addEventListener('resize', remeasureSoon);
const onScreenSize = (small) => { if (small) game.pause(); else { game.resume(); remeasureSoon(); } };
addEventListener('tg:screensize', (e) => onScreenSize(e.detail.small));
if (window.__tgSmallScreen) onScreenSize(true);

// Every canvas follows Phaser's resize event: Phaser resizes its own, the two Three.js canvases are resized here.
// size is logical (ui/uiScale.js): the world renders at CSS size; the card canvas keeps logical pixels (the build
// page gives the cards logical rectangles) and CSS stretches it over the page (index.html .card-layer).
game.scale.on('resize', (size) => {
  services.worldRenderer?.setSize(Math.round(size.width * uiScale()), Math.round(size.height * uiScale()));
  services.cards?.resize(size.width, size.height);
});

// A lost WebGL context (driver reset, GPU memory pressure) leaves a canvas blank: say so instead of a silent black page.
// Three.js and Phaser stop drawing on their own; a reload brings everything back (the saves are in localStorage).
document.getElementById('root').addEventListener('webglcontextlost', () => {
  const el = document.getElementById('error');
  if (!el || el.style.display === 'block') return;
  el.textContent = S.contextLost;
  el.style.display = 'block';
}, true);

document.getElementById('loading')?.remove();

// Debug tools exist only on the local dev server (npm run dev): import.meta.env.DEV is false in the production
// build, so this branch and the panel module are removed from it.
if (import.meta.env.DEV) {
  /** The running play session, or null outside a game. */
  const session = () => game.scene.getScene('Game')?.session ?? null;
  window.__tg = { game, services, settings, get session() { return session(); } };
  // The UI audit of scripts/uishots.mjs (text size, texts outside the canvas or over each other).
  import('./debug/uiAudit.js').then((m) => { window.__tg.uiAudit = () => m.uiAudit(game); });
  // ?nodebug hides the panel (dev/frame.html: screenshots of the UI at the CrazyGames sizes).
  if (!/[?&]nodebug\b/.test(location.search)) import('./debug/DebugPanel.js').then((m) => m.mountDebugPanel(session, game));
}
