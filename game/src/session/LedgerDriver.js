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
// hash to rooms/{code}/hashes/{day}/{uid}; if the majority has another hash, the HUD reports the desync.
// An entry that arrives after its tick already ran here (more than K late), or one that the server refused after it
// ran here, means this browser no longer matches the others: onStale() restarts the game from the seed and
// replays the whole log.
import { parseCommand } from '../sim/commands.js';
import { runLog, tickOf, stateHash, TICK, TICKS_PER_DAY } from '../sim/replay.js';
import { markOnline, leaveGame } from '../net/rooms.js';

/** Real milliseconds per tick (1× speed). database.rules.json uses the same 100. */
export const TICK_MS = Math.round(TICK * 1000);
/** K = 1 s in ticks: the time an entry has to reach every browser before it is applied. */
export const DELAY_TICKS = Math.round(1 / TICK);
/** Most ticks run in one frame while catching up (about 5 game minutes). */
const MAX_CATCHUP = 3000;

/** The database cannot store Infinity ("sell everything"): it travels as the string 'inf'. */
const encode = (cmd) => Object.fromEntries(Object.entries(cmd).map(([k, v]) => [k, v === Infinity ? 'inf' : v]));
const decode = (cmd) => (cmd && typeof cmd === 'object' ? Object.fromEntries(Object.entries(cmd).map(([k, v]) => [k, v === 'inf' ? Infinity : v])) : cmd);

/**
 * @typedef {{ code: string, seed: number, order: string[], startAt: number, conn: import('../net/connection.js').Connection }} NetGame
 * @typedef {{ onRejected?: (reason: string) => void, onStale?: () => void, onDesync?: (day: number) => void }} LedgerHooks
 */

export class LedgerDriver {
  /**
   * @param {import('../sim/simulation.js').Simulation} sim a new game of the room (seed and player order), not run yet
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
    this.stale = false;
    /** the log written before this browser joined is loaded (until then the game does not run) */
    this.ready = false;
    /** this browser is more than a few ticks behind the room's clock */
    this.catchingUp = true;
    this.disposed = false;

    const { D, db } = this.net;
    this.logRef = D.ref(db, `rooms/${game.code}/log`);
    // A write the server refused is taken back by the SDK (it was shown locally at once): it leaves the log.
    const gone = (s) => {
      const k = this.log.findIndex((e) => e.key === s.key);
      if (k < 0) return;
      if (this.log[k].tick <= tickOf(this.sim)) this.stale = true;
      this.log.splice(k, 1);
      this.keys.delete(s.key);
    };
    this.offs = [
      D.onChildAdded(this.logRef, (s) => this.add(s.key, s.val())),
      D.onChildRemoved(this.logRef, gone),
      // This browser is in the room (an empty room is deleted, net/rooms.js isEmptyRoom).
      markOnline(this.net, game.code),
    ];
    // The listener delivers the log written so far first; the game runs once that has arrived.
    D.get(this.logRef).then((snap) => {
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
    if (entry.tick <= tickOf(this.sim)) this.stale = true;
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
    if (this.stale) { this.stale = false; this.hooks.onStale?.(); return; }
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

  /** End of a game day: writes this browser's hash and compares it with the others' once all are in. @param {number} day */
  dayHash(day) {
    const { D, db, uid } = this.net;
    const mine = stateHash(this.sim);
    const ref = D.ref(db, `rooms/${this.game.code}/hashes/${day}`);
    D.set(D.child(ref, uid), mine).catch(() => {});   // already written (replay after a restart): the rules refuse it
    const off = D.onValue(ref, (s) => {
      const all = /** @type {Record<string, string>} */ (s.val() ?? {});
      const values = this.game.order.map((id) => all[id]).filter((v) => typeof v === 'string');
      if (values.length < this.game.order.length) return;
      off();
      const count = (h) => values.filter((v) => v === h).length;
      const best = values.reduce((a, b) => (count(b) > count(a) ? b : a));
      if (count(mine) < count(best) && !this.disposed) this.hooks.onDesync?.(day);
    });
    setTimeout(off, 60000);   // a player who left never writes: stop waiting after a minute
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
  }
}
