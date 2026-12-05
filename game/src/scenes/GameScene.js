// The play session: owns the Simulation and the World for its lifetime, the camera input and placement.
// Scenes above it (Hud, Dashboard, Pause) get the pointer first; whatever they do not cover reaches
// this scene's full-screen zone and goes to the 3D world (raycast).
import Phaser from 'phaser';
import { services } from '../services.js';
import { Simulation, newGameState } from '../sim/simulation.js';
import { World } from '../world/World.js';
import { reasonText } from '../strings.js';
import { isAttachment } from '../config/attachments.js';

const DRAG_THRESHOLD = 6;

export class GameScene extends Phaser.Scene {
  constructor() { super('Game'); }

  init(data) {
    this.initState = data?.state ?? null;
    this.slot = data?.slot ?? null;
  }

  create() {
    const sim = new Simulation(this.initState ?? newGameState());
    services.sim = sim;
    services.world = new World(services.root, services.lib, sim);
    services.world.resize(this.scale.width, this.scale.height);
    this.sim = sim;
    this.world = services.world;
    this.placing = null;
    this.menuPaused = false;
    this.frame = 0;

    this.zone = this.add.zone(0, 0, this.scale.width, this.scale.height).setOrigin(0).setInteractive();
    this.onResize = (size) => this.zone.setSize(size.width, size.height).input.hitArea.setSize(size.width, size.height);
    this.scale.on('resize', this.onResize);
    this.setupPointer();
    this.setupKeys();

    this.scene.launch('Hud');
    // 50% CO2 ends the game (spec/game-dilemma.md): everything stops and the GAME OVER window opens.
    this.offSim = sim.on((e) => {
      if (e.type !== 'gameover') return;
      this.stopPlacing();
      this.toggleDashboard(false);
      this.scene.stop('Pause');
      this.menuPaused = true;
      this.scene.launch('GameOver');
    });
    services.audio.startEngines();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
  }

  get hud() { return this.scene.get('Hud'); }
  get running() { return !this.menuPaused && !this.sim.paused; }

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
    this.zone.on('pointermove', (p) => this.updateGhost(p));
    this.zone.on('pointerout', () => { this.world.ghost && (this.world.ghost.visible = false); });
    this.zone.on('pointerup', (p) => {
      const d = this.drag;
      this.drag = null;
      if (!d || d.moved) return;
      if (d.right) { if (this.placing) this.stopPlacing(); return; }
      if (this.placing) this.tryPlace(p); else this.select(p);
    });
    this.input.on('pointerup', () => { if (this.drag?.moved) this.drag = null; });
    this.zone.on('wheel', (_p, _dx, dy) => this.world.rig.zoom(dy > 0 ? 1.12 : 1 / 1.12));
  }

  setupKeys() {
    const kb = this.input.keyboard;
    this.keys = kb.addKeys('W,A,S,D,Q,E,UP,DOWN,LEFT,RIGHT,SHIFT');
    kb.addCapture('TAB');
    kb.on('keydown-ESC', () => this.onEsc());
    kb.on('keydown-TAB', () => { if (!this.menuPaused && !this.sim.gameOver) this.toggleDashboard(); });
  }

  onEsc() {
    if (this.sim.gameOver) return;
    if (this.scene.isActive('Pause')) { this.closePause(); return; }
    if (this.placing) { this.stopPlacing(); return; }
    if (this.scene.isActive('Dashboard')) { this.toggleDashboard(false); return; }
    if (this.hud?.infoId) { this.hud.hideInfo(); return; }
    this.openPause();
  }

  toggleDashboard(force) {
    const open = this.scene.isActive('Dashboard');
    const want = force ?? !open;
    if (want === open) return;
    if (want) {
      this.stopPlacing();
      this.hud?.hideInfo();
      this.scene.launch('Dashboard');
    } else {
      this.scene.stop('Dashboard');
    }
  }

  openPause() {
    this.stopPlacing();
    this.toggleDashboard(false);
    this.menuPaused = true;
    services.audio.setMusicDuck(0.5);
    this.scene.launch('Pause');
  }

  closePause() {
    this.scene.stop('Pause');
    this.menuPaused = false;
    services.audio.setMusicDuck(1);
  }

  togglePause() { if (!this.sim.gameOver) this.sim.paused = !this.sim.paused; }

  // ---------- placement ----------
  startPlacing(slug) {
    this.toggleDashboard(false);
    this.placing = slug;
    this.world.setGhost(slug);
    const p = this.input.activePointer;
    this.updateGhost(p);
  }

  stopPlacing() {
    if (!this.placing) return;
    this.placing = null;
    this.world.setGhost(null);
  }

  /** Building under the pointer that could take an attachment (pointing at a vehicle means its host). */
  hostUnder(p) {
    const id = this.world.unitAt(this.ndc(p).x, this.ndc(p).y);
    const u = id ? this.sim.unit(id) : null;
    return u?.host ?? u;
  }

  /** Excavator / vehicles: the ghost jumps onto a free place of the building under the pointer. */
  updateAttachGhost(p) {
    const host = this.hostUnder(p);
    const chk = this.sim.canAttach(this.placing, host?.id);
    if (chk.ok) {
      this.world.placeGhostPose(this.world.slotPose(chk.host, chk.slot, this.placing), 'ok');
    } else {
      const g = this.world.groundAt(this.ndc(p).x, this.ndc(p).y);
      if (!g) { this.world.ghost.visible = false; } else this.world.placeGhostPose({ pos: g, rot: 0 }, 'bad');
    }
    this.ghostInfo = { ok: chk.ok, reason: chk.reason, price: chk.price, fine: 0, total: chk.total, host: host?.id };
  }

  updateGhost(p) {
    if (!this.placing || !this.world.ghost) return;
    if (isAttachment(this.placing)) { this.updateAttachGhost(p); return; }
    const a = this.world.anchorUnder(this.ndc(p).x, this.ndc(p).y, this.placing);
    if (!a) { this.world.ghost.visible = false; return; }
    const chk = this.sim.canPlace(this.placing, a.i, a.j);
    this.world.placeGhost(a.i, a.j, !chk.ok ? 'bad' : chk.warning ? 'warn' : 'ok');
    this.ghostInfo = { ...chk, i: a.i, j: a.j };
  }

  tryPlace(p) {
    const slug = this.placing;
    let res;
    if (isAttachment(slug)) {
      res = this.sim.build(slug, 0, 0, { host: this.hostUnder(p)?.id });
    } else {
      const a = this.world.anchorUnder(this.ndc(p).x, this.ndc(p).y, slug);
      if (!a) return;
      res = this.sim.build(slug, a.i, a.j);
    }
    if (!res.ok) { this.hud?.toast(reasonText(res.reason), 'bad'); return; }
    services.audio.playPlace();
    const shift = this.keys.SHIFT.isDown || p.event?.shiftKey;
    if (!shift) this.stopPlacing(); else this.updateGhost(p);
  }

  select(p) {
    const id = this.world.unitAt(this.ndc(p).x, this.ndc(p).y);
    if (id) this.hud?.showInfo(id, p.x, p.y); else this.hud?.hideInfo();
  }

  // ---------- loop ----------
  update(_t, delta) {
    const dt = Math.min(delta / 1000, 0.1);
    if (this.running) this.sim.advance(dt);

    const k = this.keys;
    const f = (k.W.isDown || k.UP.isDown ? 1 : 0) - (k.S.isDown || k.DOWN.isDown ? 1 : 0);
    const r = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const typing = this.scene.isActive('Pause');
    if (!typing && (f || r)) { this.world.rig.moveKeys(f, r, dt); this.updateGhost(this.input.activePointer); }
    if (!typing && k.Q.isDown) this.world.rig.rotate(-1.4 * dt);
    if (!typing && k.E.isDown) this.world.rig.rotate(1.4 * dt);

    this.world.update(dt, { running: this.running });
    // While the dashboard covers the map, the map is drawn less often (spec/dashboard.md); the logic is unaffected.
    this.frame++;
    if (!this.scene.isActive('Dashboard') || this.frame % 3 === 0) this.world.render();
    services.audio.updateEngines(this.world, this.running);
  }

  snapshot() { return this.sim.snapshot(); }

  /** Replaces the running game with a loaded save (from the GAME OVER window). */
  loadGame(state, slot) {
    for (const k of ['Pause', 'Dashboard', 'Hud', 'GameOver']) this.scene.stop(k);
    this.scene.restart({ state, slot });
  }

  quitToMenu() {
    for (const k of ['Pause', 'Dashboard', 'Hud', 'GameOver']) this.scene.stop(k);
    this.scene.start('MainMenu');
  }

  cleanup() {
    this.offSim?.();
    this.scale.off('resize', this.onResize);
    services.audio.stopEngines();
    services.audio.setMusicDuck(1);
    services.cards.hide();
    this.world.dispose();
    services.world = null;
    services.sim = null;
  }
}

