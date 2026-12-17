// @ts-check
// One play session: the Simulation, the World and the flow between the in-game screens.
// GameScene creates it and owns it; the scenes above the game (Hud, Dashboard, Pause, GameOver) get it in
// their launch data and talk to the game only through it. The session tells them about changes with events:
//   'select' (id, x, y)   a building was clicked: the HUD shows its info popup
//   'deselect'            the info popup closes
//   'toast' (text, kind, ms) a short message on the HUD (ms: how long, optional)
//   'menu' (open)         a menu that stops the game (pause, game over) opened or closed (GameScene ducks the music)
//   'placed' (slug)       a building or attachment was placed (GameScene plays the sound)
//   'tracked'             the set of buildings with a HUD marker changed (eye on the BUILDINGS page)
//   'bonus'               the CrazyGames money bonus button changed (an ad started or ended)
// The session knows nothing about audio or rendering; the GameScene turns these events into sounds.
import Phaser from 'phaser';
import { PlacementController } from './PlacementController.js';
import { LocalDriver } from './LocalDriver.js';
import { LedgerDriver } from './LedgerDriver.js';
import { S, reasonText } from '../strings.js';
import { latestCheckpoint, awaitCheckpoint } from '../net/checkpoints.js';
import { forgetGame, playAgain, RoomError } from '../net/rooms.js';
import { playerName } from '../ui/players.js';
import { happytime, rewardedAd, rewardedAvailable, submitWin } from '../platform/crazyGames.js';
import { rankingRows } from './ranking.js';
import { BALANCE } from '../config/balance.js';

/**
 * "Accepted: 5× speed (3 yes, 1 no)" for the result of a speed or pause vote.
 * @param {import('../sim/simulation.js').Simulation} sim @param {import('./timeline.js').Vote} vote
 * @param {import('./timeline.js').Verdict} verdict
 */
function voteResultText(sim, vote, verdict) {
  const V = S.votes;
  const what = vote.kind === 'speed' ? V.speedShort(vote.value) : vote.value ? V.pauseShort : V.resumeShort;
  return verdict.passed ? V.passed(what) : V.failed(what, playerName(sim, vote.by));
}

/** Screens launched on top of the game, stopped when the session ends. */
const OVERLAYS = ['Pause', 'Dashboard', 'Hud', 'GameOver', 'MatchEnd'];

export class GameSession extends Phaser.Events.EventEmitter {
  /**
   * @param {Phaser.Scenes.ScenePlugin} scenes the GameScene's scene plugin
   * @param {import('../sim/simulation.js').Simulation} sim
   * @param {import('../world/World.js').World} world
   * @param {() => {x: number, y: number}} pointerNdc
   * @param {import('./LedgerDriver.js').NetGame | null} [net] a multiplayer game of a room (null: single player)
   */
  constructor(scenes, sim, world, pointerNdc, net = null) {
    super();
    this.scenes = scenes;
    this.sim = sim;
    this.world = world;
    this.placement = new PlacementController(this, pointerNdc);
    /** the room of a multiplayer game, or null */
    this.net = net;
    /** multiplayer: watching a running game without being one of its players (spec/multiplayer.md#nézőmód) */
    this.spectator = !!net?.spectator;
    /** Applies the player's commands: at once in single player (LocalDriver); in multiplayer through the room's log. */
    this.driver = net
      ? new LedgerDriver(sim, net, {
        onRejected: (reason) => this.emit('toast', reasonText(reason), 'bad'),
        onStale: (tick) => this.restartNet(tick),
        onDesync: (day, hash) => this.restoreMajority(day, hash),
        // A sent build ran (the real building replaces the pending one) or was refused (it fades out in red).
        onSettled: (key, ok) => this.world.pending.settle(key, ok),
        onVoteResult: (vote, verdict) => this.emit('toast', voteResultText(sim, vote, verdict), verdict.passed ? 'info' : 'bad', 4000),
        // After an elimination: CONTINUE is told here; END closes the game (the 'gameover' event below).
        onOutResult: (o) => { if (o.verdict?.passed) this.emit('toast', S.outs.continued(o.verdict.yes, o.verdict.no), 'info', 4000); },
      })
      : new LocalDriver(sim);
    /** A menu (pause, game over) stops the game; the dashboard does not. */
    this.menuPaused = false;
    /** @type {{ id: number, x: number, y: number } | null} building whose info popup is open */
    this.selection = null;
    /** Dashboard page state that survives closing and reopening it; a new session starts fresh. */
    this.dashboardMemory = { page: 'market', sell: {}, scroll: {}, techSelected: null, buildSelected: null };
    /** the HUD player list (multiplayer) is open */
    this.playerListOpen = true;
    /** Buildings whose marker the HUD shows (eye switched on, BUILDINGS page); for this session only. */
    this.tracked = new Set();
    /** CrazyGames money bonus (single player): real time (ms) from when it can be taken; a rewarded ad is playing */
    this.bonusAt = Date.now() + BALANCE.rewardBonusFirstSec * 1000;
    this.adBusy = false;
    /** multiplayer: a restart (checkpoint or seed) is on its way */
    this.restarting = false;
    /** the session ended (its scene shut down) */
    this.disposed = false;

    const offDestroy = sim.on('destroy', (e) => {
      if (e.unit.id === this.selection?.id) this.deselect();
      if (this.tracked.delete(e.unit.id)) this.emit('tracked');
    });
    // Lethal CO2 ends the game (spec/game-dilemma.md): everything stops and the GAME OVER window opens.
    // Energy rule: when the stored energy runs out, the switched-off consumers are announced on the HUD.
    const offShutdown = sim.on('shutdown', (e) => { if (e.player === sim.viewer && !this.spectator) this.emit('toast', S.hud.shutdown(e.units.length), 'bad', 7000); });
    const offGameOver = sim.on('gameover', (e) => {
      this.placement.stop();
      this.toggleDashboard(false);
      this.scenes.stop('Pause');
      // Multiplayer: the final ranking of every player (spec/multiplayer.md#kiesés-és-a-játék-vége).
      if (this.net) {
        // CrazyGames leaderboard: a win of a multiplayer game (first place) adds 1 (spec/crazygames.md#ranglista).
        if (!this.spectator && !/** @type {any} */ (this.driver).catchingUp && rankingRows(sim)[0]?.id === sim.viewer) submitWin();
        this.scenes.stop('MatchEnd');
        this.scenes.launch('MatchEnd', { session: this, mode: 'result', byVote: !!e?.vote });
        return;
      }
      this.setMenuPaused(true);
      this.scenes.launch('GameOver', { session: this });
    });
    // Multiplayer: a company reached the lethal CO2. The others are told; this player becomes a spectator, unless the
    // game ends with it (one player left). A replay of an old elimination (catching up) shows nothing.
    const offOut = sim.on('out', (e) => {
      if (!this.net || /** @type {any} */ (this.driver).catchingUp) return;
      if (e.player !== sim.viewer || this.spectator) { this.emit('toast', S.outs.someone(playerName(sim, e.player)), 'bad', 5000); return; }
      queueMicrotask(() => {
        if (this.disposed || sim.ended) return;
        this.placement.stop();
        this.scenes.launch('MatchEnd', { session: this, mode: 'out' });
      });
    });
    // CrazyGames: the site celebrates this player's every technology unlock (not the others', not a replay).
    const offUnlock = sim.on('unlock', (e) => {
      if (e.player !== sim.viewer || this.spectator || /** @type {any} */ (this.driver)?.catchingUp) return;
      happytime();
    });
    this.offSim = () => { offDestroy(); offShutdown(); offGameOver(); offOut(); offUnlock(); };
  }

  /** @param {boolean} v */
  setMenuPaused(v) {
    if (this.menuPaused === v) return;
    this.menuPaused = v;
    this.emit('menu', v);
  }

  /** The game advances (no menu open, not paused by the player, not over). Multiplayer: menus do not stop it. */
  get running() { return this.net ? !this.sim.paused : !this.menuPaused && !this.sim.paused; }
  isOpen(key) { return this.scenes.isActive(key); }

  start() { this.scenes.launch('Hud', { session: this }); }

  // ---------- commands from the screens ----------
  /**
   * Every change the player makes to the game goes through here (src/sim/commands.js), never straight to the sim.
   * @param {import('../sim/commands.js').Command} cmd
   * @returns {import('../sim/commands.js').CommandResult}
   */
  command(cmd) {
    const res = this.driver.submit(cmd);
    // Multiplayer: speed and pause are votes; tell the player it started, or why not.
    if (this.net && (cmd.type === 'setSpeed' || cmd.type === 'togglePause')) {
      if (res.ok) this.emit('toast', S.votes.proposed, 'info');
      else this.emit('toast', reasonText(res.reason), 'bad');
    }
    return res;
  }

  togglePause() { this.command({ type: 'togglePause' }); }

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
    this.setMenuPaused(true);
    this.scenes.launch('Pause', { session: this });
  }

  closePause() {
    this.scenes.stop('Pause');
    this.setMenuPaused(false);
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

  /** Eye on the BUILDINGS page: shows or hides the HUD marker of a building. */
  toggleTracked(id) {
    if (!this.tracked.delete(id)) this.tracked.add(id);
    this.emit('tracked');
  }

  /** Arrow on the BUILDINGS page or a HUD marker: closes the dashboard and centres the camera on the building. */
  jumpTo(id) {
    const u = this.sim.unit(id);
    if (!u) return;
    this.toggleDashboard(false);
    this.world.lookAt(u.host?.center ?? u.center);
  }

  /**
   * Whether a player is connected: 'online' or 'away'. Single-browser games have everyone online; the room's
   * joined / left entries of the command log decide it once the log exists (plan C, 4.6).
   * @param {string} _playerId @returns {'online'|'away'}
   */
  presence(_playerId) { return 'online'; }

  /** Goto icon of the RANKING page or a row of the HUD player list: closes the dashboard, camera to a player's start. */
  jumpToHome(playerId) {
    const c = this.sim.company(playerId);
    if (!c) return;
    this.toggleDashboard(false);
    this.world.lookAt({ x: c.p.home.i, z: c.p.home.j });
  }

  select(id, x, y) { this.selection = { id, x, y }; this.emit('select', id, x, y); }
  deselect() { if (!this.selection) return; this.selection = null; this.emit('deselect'); }
  toast(text, kind = 'info') { this.emit('toast', text, kind); }

  /** Serializable copy of the game for a save slot. */
  snapshot() { return this.sim.snapshot(); }

  /** The list data of a cloud save (spec/new-game.md#felhős-mentések-belépve). */
  saveInfo() { return { day: this.sim.day, money: this.sim.money, co2: this.sim.co2Percent }; }

  /** Replaces the running game with a loaded save (from the GAME OVER window). */
  loadGame(state, slot) {
    this.stopOverlays();
    this.scenes.restart({ state, slot });
  }

  /**
   * Multiplayer: a log entry arrived after its tick ran here. The game restarts from the latest valid checkpoint
   * before that tick (or from the seed) and replays the log from there. @param {number} [beforeTick]
   */
  async restartNet(beforeTick) {
    const net = this.net;
    if (!net || this.restarting) return;
    this.restarting = true;
    const cp = await latestCheckpoint(net.conn, net.code, net.order, beforeTick).catch(() => null);
    if (this.disposed) return;
    this.stopOverlays();
    this.scenes.restart({ net: { ...net, checkpoint: cp, notice: undefined } });
  }

  /**
   * Multiplayer: this browser's state differs from the valid one of a day (session/consensus.js). It waits for that
   * day's checkpoint, then restarts from it and catches up with the log. Once per day: a second difference on the
   * same day only reports the desync. @param {number} day @param {string} hash the valid hash
   */
  async restoreMajority(day, hash) {
    const net = this.net;
    if (!net || this.restarting) return;
    if ((net.restoredDay ?? -1) >= day) { this.emit('toast', S.net.desync(day), 'bad', 8000); return; }
    this.restarting = true;
    this.emit('toast', S.net.restoring(day), 'bad', 6000);
    const cp = await awaitCheckpoint(net.conn, net.code, day, hash).catch(() => null);
    if (this.disposed) return;
    if (!cp) {
      this.restarting = false;
      this.emit('toast', S.net.desync(day), 'bad', 8000);
      return;
    }
    this.stopOverlays();
    this.scenes.restart({ net: { ...net, checkpoint: cp, restoredDay: day, notice: S.net.restored(day) } });
  }

  quitToMenu() {
    // Multiplayer: the company keeps running; the player can come back while the room exists (the profile remembers
    // it), except after the end of the game. The last player to leave deletes the room (net/rooms.js).
    if (this.net) {
      if (this.sim.ended) forgetGame(this.net.conn);
      /** @type {any} */ (this.driver).leave().catch(() => {});
    }
    this.stopOverlays();
    this.scenes.start('MainMenu');
  }

  /**
   * PLAY AGAIN TOGETHER after the end of a game: into the lobby of the room's players (net/rooms.js playAgain; the
   * first one creates it). The finished game is left and forgotten. @returns {Promise<void>}
   */
  async playAgain() {
    const net = this.net;
    if (!net || this.spectator || this.joiningNext) return;
    this.joiningNext = true;
    try {
      const code = await playAgain(net.conn, net.code);
      if (this.disposed) return;
      forgetGame(net.conn);
      /** @type {any} */ (this.driver).leave().catch(() => {});
      this.stopOverlays();
      this.scenes.start('Lobby', { conn: net.conn, code });
    } catch (e) {
      const errors = /** @type {Record<string, any>} */ (S.newGameScreen.errors);
      this.emit('toast', e instanceof RoomError ? errors[e.code] ?? errors.failed : errors.failed, 'bad', 5000);
    } finally {
      this.joiningNext = false;
    }
  }

  // ---------- CrazyGames rewarded ads (single player; spec/crazygames.md#reklám) ----------
  /** The Phaser game (the ad mutes its sound). */
  get phaserGame() { return /** @type {any} */ (this.scenes).systems.game; }

  /** The money bonus button can be shown: single player, the build and the session allow rewarded ads. */
  get bonusOffered() { return !this.net && rewardedAvailable() && !this.sim.ended; }

  /** Real ms until the money bonus can be taken (0: now). */
  bonusWait() { return Math.max(0, this.bonusAt - Date.now()); }

  /** Single player: a rewarded ad, then the money bonus. Nothing if the ad did not play to the end. */
  async claimBonus() {
    if (!this.bonusOffered || this.bonusWait() > 0 || this.adBusy) return;
    this.adBusy = true;
    this.emit('bonus');
    try {
      const ok = await rewardedAd(this.phaserGame);
      if (this.disposed) return;
      const amount = ok ? this.sim.grantBonus() : 0;
      if (amount > 0) {
        this.bonusAt = Date.now() + BALANCE.rewardBonusEverySec * 1000;
        this.emit('toast', S.rewards.bonusGot(amount), 'good', 5000);
      } else this.emit('toast', S.rewards.noAd, 'bad', 4000);
    } finally {
      this.adBusy = false;
      this.emit('bonus');
    }
  }

  /** The second chance can be offered at GAME OVER (single player, once per game, rewarded ads allowed). */
  get reviveOffered() { return !this.net && rewardedAvailable() && this.sim.canRevive; }

  /** Single player at GAME OVER: a rewarded ad, then the CO2 falls back and the game goes on. @returns {Promise<boolean>} */
  async reviveByAd() {
    if (!this.reviveOffered || this.adBusy) return false;
    this.adBusy = true;
    try {
      const ok = await rewardedAd(this.phaserGame);
      if (this.disposed || !ok || !this.sim.revive()) {
        if (!this.disposed && !ok) this.emit('toast', S.rewards.noAd, 'bad', 4000);
        return false;
      }
      this.scenes.stop('GameOver');
      this.setMenuPaused(false);
      this.emit('toast', S.rewards.revived(BALANCE.secondChanceCo2), 'good', 6000);
      return true;
    } finally {
      this.adBusy = false;
    }
  }

  stopOverlays() { for (const k of OVERLAYS) this.scenes.stop(k); }

  dispose() {
    this.disposed = true;
    this.driver.dispose();
    this.offSim();
    this.placement.stop();
    this.removeAllListeners();
  }
}
