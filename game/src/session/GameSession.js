// @ts-check
// One play session: the Simulation, the World and the flow between the in-game screens.
// GameScene creates it and owns it; the scenes above the game (Hud, Dashboard, Pause, GameOver) get it in
// their launch data and talk to the game only through it. The session tells them about changes with events:
//   'select' (id, x, y)   a building was clicked: the HUD shows its info popup
//   'deselect'            the info popup closes
//   'toast' (text, kind)  a short message on the HUD
import Phaser from 'phaser';
import { services } from '../services.js';
import { PlacementController } from './PlacementController.js';

/** Screens launched on top of the game, stopped when the session ends. */
const OVERLAYS = ['Pause', 'Dashboard', 'Hud', 'GameOver'];

export class GameSession extends Phaser.Events.EventEmitter {
  /**
   * @param {Phaser.Scenes.ScenePlugin} scenes the GameScene's scene plugin
   * @param {import('../sim/simulation.js').Simulation} sim
   * @param {import('../world/World.js').World} world
   * @param {() => {x: number, y: number}} pointerNdc
   */
  constructor(scenes, sim, world, pointerNdc) {
    super();
    this.scenes = scenes;
    this.sim = sim;
    this.world = world;
    this.placement = new PlacementController(this, pointerNdc);
    /** A menu (pause, game over) stops the game; the dashboard does not. */
    this.menuPaused = false;
    /** @type {{ id: number, x: number, y: number } | null} building whose info popup is open */
    this.selection = null;

    this.offSim = sim.on((e) => {
      if (e.type === 'destroy' && e.unit.id === this.selection?.id) this.deselect();
      // Lethal CO2 ends the game (spec/game-dilemma.md): everything stops and the GAME OVER window opens.
      if (e.type === 'gameover') {
        this.placement.stop();
        this.toggleDashboard(false);
        this.scenes.stop('Pause');
        this.menuPaused = true;
        this.scenes.launch('GameOver', { session: this });
      }
    });
  }

  /** The game advances (no menu open, not paused by the player, not over). */
  get running() { return !this.menuPaused && !this.sim.paused; }
  isOpen(key) { return this.scenes.isActive(key); }

  start() { this.scenes.launch('Hud', { session: this }); }

  // ---------- commands from the screens ----------
  togglePause() { this.sim.togglePause(); }

  toggleDashboard(force) {
    const open = this.isOpen('Dashboard');
    const want = force ?? !open;
    if (want === open) return;
    if (want) {
      this.placement.stop();
      this.deselect();
      this.scenes.launch('Dashboard', { session: this });
    } else {
      this.scenes.stop('Dashboard');
    }
  }

  openPause() {
    this.placement.stop();
    this.toggleDashboard(false);
    this.menuPaused = true;
    services.audio.setMusicDuck(0.5);
    this.scenes.launch('Pause', { session: this });
  }

  closePause() {
    this.scenes.stop('Pause');
    this.menuPaused = false;
    services.audio.setMusicDuck(1);
  }

  /** Esc: cancel placement, then close the dashboard or the info popup, then open/close the pause menu. */
  escape() {
    if (this.sim.ended) return;
    if (this.isOpen('Pause')) this.closePause();
    else if (this.placement.active) this.placement.stop();
    else if (this.isOpen('Dashboard')) this.toggleDashboard(false);
    else if (this.selection) this.deselect();
    else this.openPause();
  }

  startPlacing(slug) {
    this.toggleDashboard(false);
    this.placement.start(slug);
  }

  select(id, x, y) { this.selection = { id, x, y }; this.emit('select', id, x, y); }
  deselect() { if (!this.selection) return; this.selection = null; this.emit('deselect'); }
  toast(text, kind = 'info') { this.emit('toast', text, kind); }

  /** Serializable copy of the game for a save slot. */
  snapshot() { return this.sim.snapshot(); }

  /** Replaces the running game with a loaded save (from the GAME OVER window). */
  loadGame(state, slot) {
    this.stopOverlays();
    this.scenes.restart({ state, slot });
  }

  quitToMenu() {
    this.stopOverlays();
    this.scenes.start('MainMenu');
  }

  stopOverlays() { for (const k of OVERLAYS) this.scenes.stop(k); }

  dispose() {
    this.offSim();
    this.placement.stop();
    this.removeAllListeners();
  }
}
