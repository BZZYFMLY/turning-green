// @ts-check
// Multiplayer driver (plans/multiplayer-plan-firebase-only.md, 4.3–4.4 and 4.8): the same submit() as LocalDriver,
// but a command goes into the room's command log, rooms/{code}/log/{pushId} = { uid, cmd, tick, at }.
// Every browser applies every entry in its `tick`; entries of one tick run in push-key order, so the order is the
// same everywhere. The writer chooses the tick: its current tick + K (K = 1 s), the time the entry has to reach
// every browser. The rules accept the entry only if that tick is 0.2–5 s ahead of the server's clock, so nobody can
// write a command into the past. (A server timestamp cannot be used for this: the writer's own browser keeps its
// local estimate of it, which differs from the stored value by a few ms, so the writer would pick another tick.)
// The game time is the server's clock since the room's start (rooms/{code}/meta/startAt, a few seconds after START):
// one tick per 100 ms, at speed 1×, with no pause (speed and pause become votes later). A browser that falls behind
// (a slow tab, a late join) catches up by running the log fast. At the end of every game day it writes its state
// vote, { h: state hash, m: median money }, to rooms/{code}/hashes/{day}/{uid}; session/consensus.js decides the valid
// hash once every player in the room (rooms/{code}/online) voted, or VOTE_WAIT_MS after the day's end (a tab in the
// background does not run, so it votes late); votes that come later can still change it. A browser with the valid hash uploads the day's
// state as a checkpoint (net/checkpoints.js); a browser with another hash calls onDesync(day, hash), and the session
// restores the checkpoint. A browser that starts from a checkpoint (returning to the game, a restart) gets a
// simulation already at the checkpoint's tick and reads only the log entries after it.
// An entry that arrives after its tick already ran here (more than K late), or one that the server refused after it
// ran here, means this browser no longer matches the others: onStale(tick) restarts the game from the latest valid
// checkpoint before that tick (or the seed) and replays the log from there.
import { parseCommand } from '../sim/commands.js';
import { runLog, tickOf, canonicalJson, hash53, TICK, TICKS_PER_DAY } from '../sim/replay.js';
import { markOnline, leaveGame } from '../net/rooms.js';
import { writeCheckpoint } from '../net/checkpoints.js';
import { decideDay, medianMoney } from './consensus.js';

/** Real milliseconds per tick (1× speed). database.rules.json uses the same 100. */
export const TICK_MS = Math.round(TICK * 1000);
/** K = 1 s in ticks: the time an entry has to reach every browser before it is applied. */
export const DELAY_TICKS = Math.round(1 / TICK);
/** Most ticks run in one frame while catching up (about 5 game minutes). */
const MAX_CATCHUP = 3000;
/** A day is decided with the votes there are this long after its end, even if a player in the room has not voted. */
export const VOTE_WAIT_MS = 120000;
/** Votes arriving this long after the day's end are still followed: a late vote can change the valid hash. */
const VOTE_FOLLOW_MS = 300000;
/** Between the uploads of the browsers with the valid hash, in their player order (usually only the first uploads). */
const UPLOAD_STAGGER_MS = 2000;

/** The database cannot store Infinity ("sell everything"): it travels as the string 'inf'. */
const encode = (cmd) => Object.fromEntries(Object.entries(cmd).map(([k, v]) => [k, v === Infinity ? 'inf' : v]));
const decode = (cmd) => (cmd && typeof cmd === 'object' ? Object.fromEntries(Object.entries(cmd).map(([k, v]) => [k, v === 'inf' ? Infinity : v])) : cmd);

/**
 * @typedef {{ code: string, seed: number, order: string[], startAt: number, conn: import('../net/connection.js').Connection,
 *   checkpoint?: import('../net/checkpoints.js').Checkpoint | null, notice?: string, restoredDay?: number,
 *   roster?: import('../ui/players.js').Roster | null }} NetGame
 *   roster: the room's players with their names and colours (rooms/{code}/players);
 *   checkpoint: the game starts from this state instead of the seed; notice: a HUD message once the game is open;
 *   restoredDay: the last day this browser restored to the majority's state (no second restore for it)
 * @typedef {{ onRejected?: (reason: string) => void, onStale?: (tick: number) => void,
 *   onDesync?: (day: number, hash: string) => void }} LedgerHooks
 */

export class LedgerDriver {
  /**
   * @param {import('../sim/simulation.js').Simulation} sim the room's game: new from the seed and player order, or
   *   restored from game.checkpoint; the log entries up to its tick are already in it
   * @param {NetGame} game @param {LedgerHooks} hooks
   */
  constructor(sim, game, hooks) {
    this.sim = sim;
    this.game = game;
    this.net = game.conn;
    this.hooks = hooks;
    /** @type {(import('../sim/replay.js').LogEntry & { key: string })[]} sorted by tick, then key */
    this.log = [];
    this.keys = new Set();
    /** the smallest tick of an entry that arrived after its tick ran here (Infinity: none) */
    this.staleTick = Infinity;
    /** @type {Set<ReturnType<typeof setTimeout>>} */
    this.timers = new Set();
    /** @type {Set<() => void>} listeners of the day votes */
    this.voteOffs = new Set();
    /** @type {Set<() => void>} day decisions waiting for votes: checked again when somebody enters or leaves */
    this.dayChecks = new Set();
    /** players whose browser is in the game now (rooms/{code}/online) */
    this.online = new Set();
    /** the online list has arrived (until then nobody seems to be in the room) */
    this.onlineKnown = false;
    /** the log written before this browser joined is loaded (until then the game does not run) */
    this.ready = false;
    /** this browser is more than a few ticks behind the room's clock */
    this.catchingUp = true;
    this.disposed = false;

    const { D, db } = this.net;
    this.logRef = D.ref(db, `rooms/${game.code}/log`);
    // Only the entries after the simulation's tick (all of them for a new game; after the checkpoint otherwise).
    const logQuery = D.query(this.logRef, D.orderByChild('tick'), D.startAt(tickOf(sim) + 1));
    // A write the server refused is taken back by the SDK (it was shown locally at once): it leaves the log.
    const gone = (s) => {
      const k = this.log.findIndex((e) => e.key === s.key);
      if (k < 0) return;
      if (this.log[k].tick <= tickOf(this.sim)) this.staleTick = Math.min(this.staleTick, this.log[k].tick);
      this.log.splice(k, 1);
      this.keys.delete(s.key);
    };
    this.offs = [
      D.onChildAdded(logQuery, (s) => this.add(s.key, s.val())),
      D.onChildRemoved(logQuery, gone),
      // This browser is in the room (an empty room is deleted, net/rooms.js isEmptyRoom).
      markOnline(this.net, game.code),
      D.onValue(D.ref(db, `rooms/${game.code}/online`), (s) => {
        this.online = new Set(Object.keys(s.val() ?? {}));
        this.onlineKnown = true;
        for (const check of [...this.dayChecks]) check();
      }),
    ];
    // The listener delivers the log written so far first; the game runs once that has arrived.
    D.get(logQuery).then((snap) => {
      snap.forEach((c) => { this.add(c.key, c.val()); });
      this.ready = true;
    }).catch(() => { this.hooks.onRejected?.('offline'); });
  }

  /** The tick the room's clock is at now. */
  get clockTick() { return Math.floor((this.net.serverNow() - this.game.startAt) / TICK_MS); }

  /** Adds a log entry (once). @param {string | null} key @param {any} v */
  add(key, v) {
    if (!key || this.keys.has(key) || !v || !Number.isInteger(v.tick) || typeof v.uid !== 'string') return;
    this.keys.add(key);
    const entry = { tick: v.tick, cmd: decode(v.cmd), uid: v.uid, key };
    if (entry.tick <= tickOf(this.sim)) this.staleTick = Math.min(this.staleTick, entry.tick);
    let k = this.log.length;
    while (k > 0 && (this.log[k - 1].tick > entry.tick || (this.log[k - 1].tick === entry.tick && this.log[k - 1].key > key))) k--;
    this.log.splice(k, 0, entry);
  }

  /**
   * @param {import('../sim/commands.js').Command} cmd
   * @returns {import('../sim/commands.js').CommandResult}
   */
  submit(cmd) {
    const c = parseCommand(cmd);
    if (!c) return { ok: false, reason: 'invalidCommand' };
    if (c.type === 'setSpeed' || c.type === 'togglePause') return { ok: false, reason: 'mpFixedSpeed' };
    if (this.sim.me.out) return { ok: false, reason: 'out' };
    const { D } = this.net;
    const tick = Math.max(this.clockTick, tickOf(this.sim)) + DELAY_TICKS;
    D.push(this.logRef, { uid: this.net.uid, cmd: encode(c), tick, at: D.serverTimestamp() })
      .catch(() => { if (!this.disposed) this.hooks.onRejected?.('offline'); });
    return { ok: true, pending: true };
  }

  /** Runs the game up to the room's clock (each frame). */
  update() {
    if (!this.ready || this.disposed) return;
    if (this.staleTick !== Infinity) {
      const t = this.staleTick;
      this.staleTick = Infinity;
      this.hooks.onStale?.(t);
      return;
    }
    const target = this.clockTick;
    const from = tickOf(this.sim);
    const to = Math.min(target, from + MAX_CATCHUP);
    this.catchingUp = target - to > 20;
    if (to <= from) return;
    runLog(this.sim, this.log, to, {
      onTick: (t) => { if (t % TICKS_PER_DAY === 0) this.dayHash(t / TICKS_PER_DAY); },
      onResult: (e, res) => { if (!res.ok && e.uid === this.net.uid) this.hooks.onRejected?.(res.reason ?? 'invalidCommand'); },
    });
  }

  /**
   * End of a game day: writes this browser's vote, decides the day from the votes, then uploads the day's state
   * (valid hash) or reports the desync (another hash is valid). @param {number} day
   */
  dayHash(day) {
    const { D, db, uid } = this.net;
    const state = canonicalJson(this.sim.state);
    const mine = hash53(state);
    const tick = tickOf(this.sim);
    const order = this.game.order;
    const ref = D.ref(db, `rooms/${this.game.code}/hashes/${day}`);
    // Already written (a replay after a restart): the rules refuse it, the first vote stays.
    D.set(D.child(ref, uid), { h: mine, m: medianMoney(this.sim) }).catch(() => {});
    /** @type {Record<string, any>} */
    let votes = {};
    let timedOut = false, uploading = false, reported = false;
    const voted = (id) => !!votes[id];
    const evaluate = () => {
      if (this.disposed || reported) return;
      // Everyone in the room voted (a player who left does not count), or the wait is over.
      if (!timedOut && (!this.onlineKnown || !order.every((id) => voted(id) || !this.online.has(id)))) return;
      const verdict = decideDay(votes, order);
      if (!verdict) return;
      if (verdict.hash !== mine) {
        reported = true;
        stop();
        this.hooks.onDesync?.(day, verdict.hash);
        return;
      }
      if (!uploading) {
        uploading = true;
        // The first player (in the room's order) with the valid hash uploads; the next one a little later if needed.
        const rank = order.filter((id) => votes[id]?.h === verdict.hash).indexOf(uid);
        this.later(() => {
          writeCheckpoint(this.net, this.game.code, day, { hash: mine, tick, state }).catch(() => {});
        }, Math.max(0, rank) * UPLOAD_STAGGER_MS);
      }
      if (order.every(voted)) stop();
    };
    const off = D.onValue(ref, (s) => {
      votes = s.val() ?? {};
      evaluate();
    });
    const stop = () => { off(); this.voteOffs.delete(stop); this.dayChecks.delete(evaluate); };
    this.voteOffs.add(stop);
    this.dayChecks.add(evaluate);
    this.later(() => { timedOut = true; evaluate(); }, VOTE_WAIT_MS);
    this.later(stop, VOTE_FOLLOW_MS);
  }

  /** A timer that dispose() cancels. @param {() => void} fn @param {number} ms */
  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); if (!this.disposed) fn(); }, ms);
    this.timers.add(t);
  }

  /** Leaves the game for good (quit to the main menu): the room is deleted if nobody is in it any more. */
  leave() {
    this.dispose();
    return leaveGame(this.net, this.game.code);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.offs) off();
    for (const stop of [...this.voteOffs]) stop();
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }
}
