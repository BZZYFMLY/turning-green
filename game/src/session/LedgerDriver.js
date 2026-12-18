// @ts-check
// Multiplayer driver (plans/multiplayer-plan-firebase-only.md, 4.3–4.4 and 4.8): the same submit() as LocalDriver,
// but a command goes into the room's command log, rooms/{code}/log/{pushId} = { uid, cmd, tick, at }.
// Every browser applies every entry in its `tick`; entries of one tick run in push-key order, so the order is the
// same everywhere. The writer chooses the tick: its current tick + K (K = 1 s), the time the entry has to reach
// every browser. An entry is applied only if its tick is ahead of the room's clock at the server time it was written
// (`at`), so nobody can write a command into the past: every browser skips a late entry the same way
// (session/timeline.js onTime). (The tick itself cannot be the server's: the writer's own browser keeps its local
// estimate of the timestamp, which differs from the stored value by a few ms, so the writer would pick another tick.)
// The game time is the server's clock since the room's start (rooms/{code}/meta/startAt, a few seconds after START):
// one tick per 100 ms at 1×; speed (1×/2×/5×) and pause change by votes of the players (net/votes.js), which every
// browser turns into the same clock segments (session/timeline.js). A browser that falls behind
// (a slow tab, a late join) catches up by running the log fast. At the end of every game day it writes its state
// vote, { h: state hash, m: median money }, to rooms/{code}/hashes/{day}/{uid}; session/consensus.js decides the valid
// hash once every player in the room (rooms/{code}/online) voted, or VOTE_WAIT_MS after the day's end (a tab in the
// background does not run, so it votes late); votes that come later can still change it. A browser with the valid hash uploads the day's
// state as a checkpoint (net/checkpoints.js); a browser with another hash calls onDesync(day, hash), and the session
// restores the checkpoint. A browser that starts from a checkpoint (returning to the game, a restart) gets a
// simulation already at the checkpoint's tick and reads only the log entries after it.
// An entry that arrives (on time) after its tick already ran here, or one that the server refused after it ran here, means this browser no longer matches the others: onStale(tick) restarts the game from the latest valid
// checkpoint before that tick (or the seed) and replays the log from there.
// A spectator (game.spectator: entered a running game it is not a player of, 2026-12-17) runs the same log but writes
// nothing: no commands, votes, day hashes, checkpoints or online mark (the rules refuse them anyway).
import { parseCommand } from '../sim/commands.js';
import { runLog, tickOf, canonicalJson, hash53, TICK, TICKS_PER_DAY } from '../sim/replay.js';
import { markOnline, leaveGame } from '../net/rooms.js';
import { writeCheckpoint } from '../net/checkpoints.js';
import { decideDay, medianMoney } from './consensus.js';
import { buildTimeline, tickAt, segmentAt, onTime, delayTicks, VOTE_GAP_MS, VOTE_MS, OUT_VOTE_MS } from './timeline.js';
import { proposeVote, castBallot, proposeOut, castOutBallot } from '../net/votes.js';

/** Real milliseconds per tick (1× speed). */
export const TICK_MS = Math.round(TICK * 1000);
/** Most ticks run in one frame while catching up (about 5 game minutes). */
const MAX_CATCHUP = 3000;
/** A day is decided with the votes there are this long after its end, even if a player in the room has not voted. */
export const VOTE_WAIT_MS = 120000;
/** Votes arriving this long after the day's end are still followed: a late vote can change the valid hash. */
const VOTE_FOLLOW_MS = 300000;
/** Between the uploads of the browsers with the valid hash, in their player order (usually only the first uploads). */
const UPLOAD_STAGGER_MS = 2000;

/** A database list (an array, or an object with keys 0, 1, …) as an array by index. @param {any} v @returns {any[]} */
function byIndex(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  const out = [];
  for (const [k, x] of Object.entries(v)) if (/^\d+$/.test(k)) out[Number(k)] = x;
  return out;
}

/** The database cannot store Infinity ("sell everything"): it travels as the string 'inf'. */
const encode = (cmd) => Object.fromEntries(Object.entries(cmd).map(([k, v]) => [k, v === Infinity ? 'inf' : v]));
const decode = (cmd) => (cmd && typeof cmd === 'object' ? Object.fromEntries(Object.entries(cmd).map(([k, v]) => [k, v === 'inf' ? Infinity : v])) : cmd);

/**
 * @typedef {{ code: string, seed: number, order: string[], startAt: number, conn: import('../net/connection.js').Connection,
 *   checkpoint?: import('../net/checkpoints.js').Checkpoint | null, notice?: string, restoredDay?: number,
 *   roster?: import('../ui/players.js').Roster | null, spectator?: boolean }} NetGame
 *   spectator: this browser watches the game without being one of its players
 *   roster: the room's players with their names and colours (rooms/{code}/players);
 *   checkpoint: the game starts from this state instead of the seed; notice: a HUD message once the game is open;
 *   restoredDay: the last day this browser restored to the majority's state (no second restore for it)
 * @typedef {{ onRejected?: (reason: string) => void, onStale?: (tick: number) => void,
 *   onDesync?: (day: number, hash: string) => void,
 *   onSettled?: (key: string, ok: boolean) => void,
 *   onVoteResult?: (vote: import('./timeline.js').Vote, verdict: import('./timeline.js').Verdict) => void,
 *   onOutResult?: (out: import('./timeline.js').OutState) => void }} LedgerHooks
 * @typedef {{ tick: number, players: string[], n: number, yes: number, no: number, mine: boolean | null, endsAt: number,
 *   canVote: boolean }} OpenOut  the vote after an elimination; mine: this player's ballot (null: not voted)
 * @typedef {{ k: number, vote: import('./timeline.js').Vote, yes: number, no: number, mine: boolean | null,
 *   endsAt: number }} OpenVote  mine: this player's ballot (null: not voted)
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
    /** watches only: writes nothing to the room */
    this.spectator = !!game.spectator;
    /** @type {(import('../sim/replay.js').LogEntry & { key: string, at?: number, used?: boolean })[]} sorted by tick, then key; used: it counted when it ran */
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
    /** @type {import('./timeline.js').Vote[]} speed and pause votes, by k */
    this.votes = [];
    /** @type {import('./timeline.js').Ballots[]} */
    this.ballots = [];
    this.timeline = buildTimeline(game.startAt, [], []);
    this.timelineKey = '';
    /** votes whose result was already told (or decided before this browser came) */
    this.told = -1;
    /** @type {Record<string, any>} eliminations by tick (rooms/{code}/outs) and their ballots */
    this.outs = {};
    /** @type {Record<string, any>} */
    this.outBallots = {};
    /** elimination votes whose result was already told, by tick */
    this.outsTold = new Set();
    /** the elimination ticks this browser tried to open a vote for */
    this.outsSent = new Set();
    /** a proposal or ballot of this browser on its way */
    this.sending = false;

    const { D, db } = this.net;
    this.logRef = D.ref(db, `rooms/${game.code}/log`);
    this.roomRef = D.ref(db, `rooms/${game.code}`);
    /** the tick of this player's last command (rooms/{code}/logAt/{uid}): each command needs a later one (the rules'
     *  limit: one command a tick, plans/backend-security-fix-plan.md 2.) */
    this.lastTick = -1;
    // Only the entries after the simulation's tick (all of them for a new game; after the checkpoint otherwise).
    const logQuery = D.query(this.logRef, D.orderByChild('tick'), D.startAt(tickOf(sim) + 1));
    // A write the server refused is taken back by the SDK (it was shown locally at once): it leaves the log.
    const gone = (s) => {
      const k = this.log.findIndex((e) => e.key === s.key);
      if (k < 0) return;
      if (this.log[k].tick <= tickOf(this.sim)) this.staleTick = Math.min(this.staleTick, this.log[k].tick);
      if (this.log[k].uid === this.net.uid) this.hooks.onSettled?.(/** @type {string} */ (s.key), false);
      this.log.splice(k, 1);
      this.keys.delete(s.key);
    };
    this.offs = [
      D.onChildAdded(logQuery, (s) => this.add(s.key, s.val())),
      D.onValue(D.ref(db, `rooms/${game.code}/logAt/${this.net.uid}`), (s) => {
        const t = s.val()?.tick;
        if (typeof t === 'number' && t > this.lastTick) this.lastTick = t;
      }),
      D.onChildRemoved(logQuery, gone),
      // This browser is in the room (an empty room is deleted, net/rooms.js isEmptyRoom); a spectator does not count.
      this.spectator ? () => {} : markOnline(this.net, game.code),
      D.onValue(D.ref(db, `rooms/${game.code}/online`), (s) => {
        this.online = new Set(Object.keys(s.val() ?? {}));
        this.onlineKnown = true;
        for (const check of [...this.dayChecks]) check();
      }),
      // The writer's own entry first has a local estimate of `at`; the server's value follows.
      D.onChildChanged(logQuery, (s) => this.retime(s.key, s.val())),
      D.onValue(D.ref(db, `rooms/${game.code}/votes`), (s) => { this.votes = byIndex(s.val()); this.refreshTimeline(); }),
      D.onValue(D.ref(db, `rooms/${game.code}/ballots`), (s) => { this.ballots = byIndex(s.val()); this.refreshTimeline(); }),
      D.onValue(D.ref(db, `rooms/${game.code}/outs`), (s) => { this.outs = s.val() ?? {}; this.refreshTimeline(); }),
      D.onValue(D.ref(db, `rooms/${game.code}/outBallots`), (s) => { this.outBallots = s.val() ?? {}; this.refreshTimeline(); }),
    ];
    // The listener delivers the log written so far first; the game runs once that and the votes have arrived.
    Promise.all([
      D.get(logQuery),
      D.get(D.ref(db, `rooms/${game.code}/votes`)),
      D.get(D.ref(db, `rooms/${game.code}/ballots`)),
      D.get(D.ref(db, `rooms/${game.code}/outs`)),
      D.get(D.ref(db, `rooms/${game.code}/outBallots`)),
    ]).then(([snap, votes, ballots, outs, outBallots]) => {
      snap.forEach((c) => { this.add(c.key, c.val()); });
      this.votes = byIndex(votes.val());
      this.ballots = byIndex(ballots.val());
      this.outs = outs.val() ?? {};
      this.outBallots = outBallots.val() ?? {};
      this.refreshTimeline();
      this.told = this.timeline.verdicts.length - 1 - (this.timeline.open ? 1 : 0);
      for (const o of this.timeline.outs) if (o.verdict) this.outsTold.add(o.tick);
      this.ready = true;
    }).catch(() => { this.hooks.onRejected?.('offline'); });
  }

  /** The tick the room's clock is at now. */
  get clockTick() { return tickAt(this.timeline.segments, this.net.serverNow()); }

  /** The clock's speed and pause now. */
  get clock() { return segmentAt(this.timeline.segments, this.net.serverNow()); }

  /** An entry counts: it was written before its tick (every browser decides it the same way). @param {any} e */
  onTime(e) { return typeof e.at === 'number' && onTime(this.timeline.segments, e.at, e.tick); }

  /**
   * Rebuilds the clock from the votes. If that changes whether an entry that already ran counts, this browser
   * replays from there. Tells the results of newly decided votes.
   */
  refreshTimeline() {
    const outs = Object.entries(this.outs).map(([tick, vote]) => ({ tick: Number(tick), vote, ballots: this.outBallots[tick] }));
    const tl = buildTimeline(this.game.startAt, this.votes, this.ballots, this.net.serverNow(), outs);
    const key = tl.segments.map((s) => `${s.t0}:${s.tick0}:${s.speed}:${s.paused}`).join(',') + (tl.ended ? `|end${tl.ended.tick}` : '');
    this.timeline = tl;
    if (key !== this.timelineKey) {
      this.timelineKey = key;
      this.recheck();
    }
    const seg = this.clock;
    this.sim.setSpeed(seg.speed);
    this.sim.setPaused(seg.paused);
    if (!this.ready) return;
    for (let k = this.told + 1; k < tl.verdicts.length; k++) {
      const v = tl.verdicts[k];
      if (!v) break;
      this.told = k;
      this.hooks.onVoteResult?.(this.votes[k], v);
    }
    for (const o of tl.outs) {
      if (!o.verdict || this.outsTold.has(o.tick)) continue;
      this.outsTold.add(o.tick);
      this.hooks.onOutResult?.(o);
    }
  }

  /** The vote after an elimination, open now (null: none), for the HUD. @returns {OpenOut | null} */
  get openOut() {
    const o = this.timeline.outs.find((x) => !x.verdict);
    if (!o) return null;
    const vote = this.outs[o.tick];
    const ballots = this.outBallots[o.tick] ?? {};
    let yes = 0, no = 0;
    for (const b of Object.values(ballots)) if (b?.yes) yes++; else if (b) no++;
    const mine = ballots[this.net.uid];
    return {
      tick: o.tick, players: o.players, n: Number(vote?.n) || 1, yes, no, mine: mine ? !!mine.yes : null,
      endsAt: Number(vote?.at) + OUT_VOTE_MS, canVote: !this.spectator && !this.sim.me.out && !mine,
    };
  }

  /** This player's ballot after an elimination: yes = CONTINUE, no = END. @param {boolean} yes */
  voteOut(yes) {
    const open = this.openOut;
    if (!open || !open.canVote || this.sending) return;
    this.sending = true;
    castOutBallot(this.net, this.game.code, open.tick, yes)
      .catch(() => {})
      .finally(() => { this.sending = false; });
  }

  /** The players in the game now who are still in the race (they vote). */
  voters() {
    return Math.max(1, this.sim.companies.filter((c) => !c.out && (this.online.has(c.id) || c.id === this.net.uid)).length);
  }

  /** The entries that already ran here and changed whether they count: replay from the first. */
  recheck() {
    const now = tickOf(this.sim);
    for (const e of this.log) {
      if (e.tick > now) break;
      if (e.used !== undefined && e.used !== this.onTime(e)) this.staleTick = Math.min(this.staleTick, e.tick);
    }
  }

  /** The server's `at` of an entry arrived. @param {string | null} key @param {any} v */
  retime(key, v) {
    const e = this.log.find((x) => x.key === key);
    if (!e || typeof v?.at !== 'number' || e.at === v.at) return;
    e.at = v.at;
    if (e.used !== undefined && e.used !== this.onTime(e)) this.staleTick = Math.min(this.staleTick, e.tick);
  }

  /** The vote open now, for the HUD (null: none). @returns {OpenVote | null} */
  get openVote() {
    const open = this.timeline.open;
    if (!open) return null;
    const ballots = this.ballots[open.k] ?? {};
    let yes = 0, no = 0;
    for (const b of Object.values(ballots)) if (b?.yes) yes++; else if (b) no++;
    const mine = ballots[this.net.uid];
    return { k: open.k, vote: open.vote, yes, no, mine: mine ? !!mine.yes : null, endsAt: open.vote.at + VOTE_MS };
  }

  /**
   * Proposes a speed or pause vote (instead of changing it at once, as in single player).
   * @param {'speed' | 'pause'} kind @param {number | boolean} value @returns {import('../sim/commands.js').CommandResult}
   */
  propose(kind, value) {
    if (this.spectator) return { ok: false, reason: 'spectator' };
    if (this.sim.me.out) return { ok: false, reason: 'out' };
    if (!this.ready || this.sending) return { ok: false, reason: 'voteBusy' };
    const now = this.net.serverNow();
    const last = this.votes[this.votes.length - 1];
    if (this.timeline.open || this.openOut || this.sim.halt || (last && now < last.at + VOTE_GAP_MS)) return { ok: false, reason: 'voteBusy' };
    const seg = this.clock;
    if (kind === 'speed' && seg.speed === value) return { ok: false, reason: 'voteSame' };
    // The players in the game now who are still in the race.
    const n = this.voters();
    this.sending = true;
    proposeVote(this.net, this.game.code, this.votes.length, { kind, value, n })
      .catch(() => { if (!this.disposed) this.hooks.onRejected?.('voteBusy'); })
      .finally(() => { this.sending = false; });
    return { ok: true, pending: true };
  }

  /** This player's ballot on the open vote. @param {boolean} yes */
  vote(yes) {
    const open = this.openVote;
    if (!open || open.mine !== null || this.spectator || this.sim.me.out || this.sending) return;
    this.sending = true;
    castBallot(this.net, this.game.code, open.k, yes)
      .catch(() => {})
      .finally(() => { this.sending = false; });
  }

  /** Adds a log entry (once). @param {string | null} key @param {any} v */
  add(key, v) {
    if (!key || this.keys.has(key) || !v || !Number.isInteger(v.tick) || typeof v.uid !== 'string') return;
    this.keys.add(key);
    /** @type {import('../sim/replay.js').LogEntry & { key: string, at?: number, used?: boolean }} */
    const entry = { tick: v.tick, cmd: decode(v.cmd), uid: v.uid, key, at: typeof v.at === 'number' ? v.at : undefined };
    // A late entry is skipped everywhere; an entry on time whose tick already ran here means a replay.
    if (entry.tick <= tickOf(this.sim) && this.onTime(entry)) this.staleTick = Math.min(this.staleTick, entry.tick);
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
    if (c.type === 'setSpeed') return this.propose('speed', c.speed);
    if (c.type === 'togglePause') return this.propose('pause', !this.clock.paused);
    if (this.spectator) return { ok: false, reason: 'spectator' };
    if (this.sim.me.out) return { ok: false, reason: 'out' };
    const { D } = this.net;
    // one command a tick per player (a second one in the same frame goes to the next tick)
    const tick = Math.max(Math.max(this.clockTick, tickOf(this.sim)) + delayTicks(this.clock), this.lastTick + 1);
    this.lastTick = tick;
    const key = /** @type {string} */ (D.push(this.logRef).key);
    // the entry and the player's last tick together (the rules check them together)
    D.update(this.roomRef, { [`log/${key}`]: { uid: this.net.uid, cmd: encode(c), tick, at: D.serverTimestamp() }, [`logAt/${this.net.uid}`]: { tick, id: key } })
      .catch(() => { if (!this.disposed) { this.hooks.onRejected?.('offline'); this.hooks.onSettled?.(key, false); } });
    return { ok: true, pending: true, key };
  }

  /** Runs the game up to the room's clock (each frame). */
  update() {
    if (!this.ready || this.disposed) return;
    this.refreshTimeline();
    if (this.staleTick !== Infinity) {
      const t = this.staleTick;
      this.staleTick = Infinity;
      this.hooks.onStale?.(t);
      return;
    }
    // An elimination: the game waits at its tick for the vote (the first browser there opens it); once the vote is
    // in the room's data the clock holds the game, and an END stops it there.
    const halt = this.sim.halt;
    if (halt && halt.tick === tickOf(this.sim)) {
      if (!this.outs[halt.tick]) { this.openOutVote(halt); return; }
      this.sim.halt = null;
    }
    const ended = this.timeline.ended;
    if (ended && tickOf(this.sim) >= ended.tick) {
      if (!this.sim.ended) this.sim.endByVote();
      return;
    }
    const target = this.clockTick;
    const from = tickOf(this.sim);
    const to = Math.min(target, from + MAX_CATCHUP);
    this.catchingUp = target - to > 20;
    if (to <= from) return;
    // The entries of the ticks to run that count (a late one is skipped by every browser).
    let i = this.log.length;
    while (i > 0 && this.log[i - 1].tick > from) i--;
    const due = [];
    for (; i < this.log.length && this.log[i].tick <= to; i++) {
      const e = this.log[i];
      const first = e.used === undefined;
      e.used = this.onTime(e);
      if (e.used) due.push(e);
      else if (first && e.uid === this.net.uid) { this.hooks.onRejected?.('late'); this.hooks.onSettled?.(e.key, false); }
    }
    // Entries after an elimination's tick wait: the run stops there (they are marked again next time).
    const stopped = runLog(this.sim, due, to, {
      stopAtHalt: true,
      onTick: (t) => { if (t % TICKS_PER_DAY === 0) this.dayHash(t / TICKS_PER_DAY); },
      onResult: (e, res) => {
        if (e.uid !== this.net.uid) return;
        if (!res.ok) this.hooks.onRejected?.(res.reason ?? 'invalidCommand');
        this.hooks.onSettled?.(/** @type {any} */ (e).key, res.ok);
      },
    });
    if (stopped < to) for (const e of this.log) if (e.tick > stopped && e.tick <= to) delete e.used;
  }

  /** Opens the vote after an elimination (once; another browser may be first). @param {{ tick: number, players: string[] }} halt */
  openOutVote(halt) {
    if (this.spectator || this.outsSent.has(halt.tick)) return;
    this.outsSent.add(halt.tick);
    proposeOut(this.net, this.game.code, halt.tick, { players: halt.players, n: this.voters() }).catch(() => {});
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
    // Already written (a replay after a restart): the rules refuse it, the first vote stays. A spectator only reads
    // the players' votes (and restores the valid state if its own differs).
    if (!this.spectator) D.set(D.child(ref, uid), { h: mine, m: medianMoney(this.sim) }).catch(() => {});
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
      if (!uploading && !this.spectator) {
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
    return this.spectator ? Promise.resolve() : leaveGame(this.net, this.game.code);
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
