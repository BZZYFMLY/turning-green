// The play session's scene: creates and owns the Simulation, the World and the GameSession for its lifetime,
// turns pointer and keyboard input into camera moves and session commands, and runs the game loop.
// Scenes above it (Hud, Dashboard, Pause) get the pointer first; whatever they do not cover reaches
// this scene's full-screen zone and goes to the 3D world (raycast).
import Phaser from 'phaser';
import { services } from '../services.js';
import { Simulation, newGameState } from '../sim/simulation.js';
import { World } from '../world/World.js';
import { GameSession } from '../session/GameSession.js';
import { BALANCE } from '../config/balance.js';
import { rememberGame } from '../net/rooms.js';
import { setPresence } from '../net/connection.js';
import { setRoster } from '../ui/players.js';

const DRAG_THRESHOLD = 6;

import { setPlaying, reportRoom, reportLeftRoom, gameContext } from '../platform/crazyGames.js';
export class GameScene extends Phaser.Scene {
  constructor() { super('Game'); }

  init(data) {
    this.initState = data?.state ?? null;
    this.slot = data?.slot ?? null;
    /** seed of a new game from the new game screen; undefined: a random one */
    this.seed = data?.seed;
    /** @type {import('../session/LedgerDriver.js').NetGame | null} a multiplayer room's game (LobbyScene) */
    this.net = data?.net ?? null;
    /** @type {import('../sim/terrain/Terrain.js').Terrain | null} the game's map (MapLoadScene); the simulation and the
     *  world move onto it in steps 3–4 of plans/done/terrain-integration-plan.md */
    this.terrain = data?.terrain ?? null;
  }

  create() {
    const net = this.net;
    // Multiplayer: from the room's seed, or from a checkpoint (returning to the game, restoring the majority's state).
    const sim = net
      // A spectator sees the game from the first player's company (it has none of its own).
      ? new Simulation(net.checkpoint ? JSON.parse(net.checkpoint.state) : newGameState(net.seed, net.order, this.terrain?.size), { viewer: net.spectator ? net.order[0] : net.conn.uid, terrain: this.terrain ?? undefined })
      : new Simulation(this.initState ?? newGameState(this.seed, undefined, this.terrain?.size), { terrain: this.terrain ?? undefined });
    // The player can return to the game from any browser (net/rooms.js). CrazyGames: a running game can be joined, as
    // a spectator (2026-12-17).
    if (net) { if (!net.spectator) rememberGame(net.conn, net.code); setPresence('game'); reportRoom(net.code, true); }
    setRoster(net ? net.order : null, net?.roster ?? null);   // the players' names and colours (ui/players.js)
    const world = new World(services.worldRenderer, services.lib, sim);
    world.resize(this.scale.width, this.scale.height);
    this.sim = sim;
    this.world = world;
    /** @type {GameSession} the running session; null once this scene shut down */
    this.session = new GameSession(this.scene, sim, world, () => this.ndc(this.input.activePointer), net);
    // the camera starts over the own home (on the terrain the homes are the generator's, not the origin)
    world.lookAt({ x: sim.me.p.home.i + 2, z: sim.me.p.home.j });
    this.frame = 0;
    this.hoverAt = null;   // last pointer position not yet checked for the owner frame (multiplayer)

    this.zone = this.add.zone(0, 0, this.scale.width, this.scale.height).setOrigin(0).setInteractive();
    // main.js resizes the canvases; the scene follows with its input zone and the world camera.
    this.onResize = (size) => {
      this.zone.setSize(size.width, size.height).input.hitArea.setSize(size.width, size.height);
      this.world.resize(size.width, size.height);
    };
    this.scale.on('resize', this.onResize);
    this.setupPointer();
    this.setupKeys();

    // The session knows nothing about audio: its events become sounds here.
    this.session.on('menu', (open) => services.audio.setMusicDuck(open ? 0.5 : 1));
    this.session.on('placed', () => services.audio.playPlace());
    this.session.start();
    // A message for the HUD (e.g. restored to the majority's state); the HUD needs a moment to open.
    const notice = net?.notice;
    if (notice) this.time.delayedCall(600, () => this.session?.emit('toast', notice, 'info', 7000));
    services.audio.startEngines();
    this.world.fx.onLightning = (delay) => services.audio.playThunder(delay);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
  }

  get placement() { return this.session.placement; }

  ndc(p) { return { x: (p.x / this.scale.width) * 2 - 1, y: -(p.y / this.scale.height) * 2 + 1 }; }

  setupPointer() {
    this.drag = null;
    this.zone.on('pointerdown', (p) => {
      this.drag = { x: p.x, y: p.y, lastX: p.x, lastY: p.y, right: p.rightButtonDown(), moved: false };
    });
    this.input.on('pointermove', (p) => {
      const d = this.drag;
      if (d && p.isDown) {
        if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) > DRAG_THRESHOLD) d.moved = true;
        if (d.moved) {
          const dx = p.x - d.lastX, dy = p.y - d.lastY;
          if (d.right) { this.world.rig.tilt(dy * 0.006); this.world.rig.rotate(-dx * 0.006); } else this.world.rig.drag(dx, dy, this.scale.height);
        }
        d.lastX = p.x; d.lastY = p.y;
      }
    });
    this.zone.on('pointermove', (p) => { this.placement.update(this.ndc(p)); this.hover(p); });
    this.zone.on('pointerout', () => { this.placement.hidePreview(); this.hoverAt = null; this.world.owners.show(null); });
    this.zone.on('pointerup', (p) => {
      const d = this.drag;
      this.drag = null;
      if (!d || d.moved) return;
      if (d.right) { this.placement.stop(); return; }
      if (this.placement.active) this.placement.place(this.ndc(p), this.keys.SHIFT.isDown || !!p.event?.shiftKey);
      else this.select(p);
    });
    this.input.on('pointerup', () => { if (this.drag?.moved) this.drag = null; });
    this.zone.on('wheel', (_p, _dx, dy) => this.world.rig.zoom(dy > 0 ? 1.12 : 1 / 1.12));
  }

  setupKeys() {
    const kb = this.input.keyboard;
    this.keys = kb.addKeys('W,A,S,D,Q,E,UP,DOWN,LEFT,RIGHT,SHIFT');
    kb.addCapture('TAB');
    kb.on('keydown-ESC', () => this.session.escape());
    // P: the pause menu too (on CrazyGames Esc leaves the full screen first).
    kb.on('keydown-P', () => { if (this.session.sim.ended) return; if (this.session.isOpen('Pause')) this.session.closePause(); else this.session.openPause(); });
    kb.on('keydown-TAB', () => { if (!this.session.menuPaused && !this.sim.ended) this.session.toggleDashboard(); });
    // R turns the building being placed clockwise, Shift+R back.
    kb.on('keydown-R', (e) => { if (this.placement.active) this.placement.rotate(e.shiftKey ? -1 : 1); });
    // Game speed 1x / 2x / 5x.
    ['ONE', 'TWO', 'THREE'].forEach((key, k) => kb.on(`keydown-${key}`, () => { if (!this.session.menuPaused) this.session.command({ type: 'setSpeed', speed: BALANCE.speeds[k] }); }));
  }

  /**
   * Multiplayer: the owner's frame around the building under the pointer (World.owners). The ray is cast at most
   * every 80 ms and not while placing or dragging the camera.
   */
  hover(p) {
    if (this.world.owners.enabled) this.hoverAt = { x: p.x, y: p.y };   // checked in update(), the last position wins
  }

  updateHover() {
    const owners = this.world.owners;
    if (!this.hoverAt) return;
    if (this.placement.active || this.drag?.moved) { owners.show(null); this.hoverAt = null; return; }
    const now = performance.now();
    if (now - (this.hoverTime ?? 0) < 80) return;
    this.hoverTime = now;
    const n = this.ndc(this.hoverAt);
    this.hoverAt = null;
    owners.show(this.world.unitAt(n.x, n.y));
  }

  select(p) {
    const n = this.ndc(p);
    const id = this.world.unitAt(n.x, n.y);
    if (id) this.session.select(id, p.x, p.y); else this.session.deselect();
  }

  // ---------- loop ----------
  update(_t, delta) {
    const dt = Math.min(delta / 1000, 0.1);
    const running = this.session.running;
    // CrazyGames measures the playing time: a game screen without the pause menu over it.
    setPlaying(!this.session.isOpen('Pause'));
    // CrazyGames: what the player is doing, for the feedback players send (changes once a game day at most).
    gameContext({ mode: this.net ? (this.net.spectator ? 'spectator' : 'multiplayer') : 'single', ...(this.net ? { room: this.net.code, players: this.net.order.length } : {}), day: this.sim.day, seed: this.sim.state.seed });
    // Multiplayer: the room's clock and command log drive the game (LedgerDriver), menus do not stop it.
    if (this.session.net) /** @type {any} */ (this.session.driver).update();
    else if (running) this.sim.advance(dt);
    this.updateHover();

    const k = this.keys;
    const f = (k.W.isDown || k.UP.isDown ? 1 : 0) - (k.S.isDown || k.DOWN.isDown ? 1 : 0);
    const r = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const typing = this.session.isOpen('Pause');
    if (!typing && (f || r)) { this.world.rig.moveKeys(f, r, dt); this.placement.update(this.ndc(this.input.activePointer)); }
    if (!typing && k.Q.isDown) this.world.rig.rotate(-1.4 * dt);
    if (!typing && k.E.isDown) this.world.rig.rotate(1.4 * dt);

    this.world.update(dt, { running });
    // While the dashboard covers the map, the map is drawn less often (spec/dashboard.md); the logic is unaffected.
    this.frame++;
    if (!this.session.isOpen('Dashboard') || this.frame % 3 === 0) this.world.render();
    services.audio.updateEngines(this.world, running);
    services.audio.updateAmbient(this.world, this.sim.weatherNow, this.sim.speed, running, dt);
  }

  cleanup() {
    setPlaying(false);
    gameContext(null);
    if (this.net) reportLeftRoom();
    this.session.dispose();
    this.session = null;
    this.scale.off('resize', this.onResize);
    services.audio.stopEngines();
    services.audio.setMusicDuck(1);
    services.cards.hide();
    this.world.dispose();
    this.world = null;
    this.sim = null;
    this.initState = null;   // the loaded save, kept by the scene object until the next game otherwise
    this.net = null;
    setRoster(null);
    setPresence('online');
    this.drag = null;
  }
}
