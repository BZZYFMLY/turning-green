// Desktop entry point (loaded by index.html after the mobile check).
// Canvas layers in #root, each with one owner: world (Three.js, bottom, GameScene), UI (Phaser, middle,
// transparent), cards (Three.js, top, CardRenderer; pointer events pass through to Phaser).
// One game loop: Phaser steps the scenes; the scenes run the logic and call the Three.js renders.
import Phaser from 'phaser';
import { services } from './services.js';
import { settings } from './state/settingsStore.js';
import { detectWeakMachine } from './boot/weakMachine.js';
import { BootScene } from './scenes/BootScene.js';
import { MainMenuScene } from './scenes/MainMenuScene.js';
import { WikiScene } from './scenes/WikiScene.js';
import { GameScene } from './scenes/GameScene.js';
import { HudScene } from './scenes/HudScene.js';
import { DashboardScene } from './scenes/DashboardScene.js';
import { PauseScene } from './scenes/PauseScene.js';
import { GameOverScene } from './scenes/GameOverScene.js';

services.root = document.getElementById('root');
services.weak = detectWeakMachine();
settings.init(services.weak.weak);

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'ui-layer',
  transparent: true,
  banner: false,
  scale: { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight },
  input: { mouse: { preventDefaultWheel: true } },
  disableContextMenu: true,
  scene: [BootScene, MainMenuScene, WikiScene, GameScene, HudScene, DashboardScene, PauseScene, GameOverScene],
});

// Every canvas follows Phaser's resize event: Phaser resizes its own, GameScene the world canvas it owns,
// and the page-lifetime card canvas is resized here.
game.scale.on('resize', (size) => services.cards?.resize(size.width, size.height));

document.getElementById('loading')?.remove();

// Debug tools exist only on the local dev server (npm run dev): import.meta.env.DEV is false in the production
// build, so this branch and the panel module are removed from it.
if (import.meta.env.DEV) {
  /** The running play session, or null outside a game. */
  const session = () => game.scene.getScene('Game')?.session ?? null;
  window.__tg = { game, services, settings, get session() { return session(); } };
  import('./debug/DebugPanel.js').then((m) => m.mountDebugPanel(session));
}
