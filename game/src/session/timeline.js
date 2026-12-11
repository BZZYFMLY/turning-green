// @ts-check
// The room's clock with speed and pause votes (spec/multiplayer.md#idő-sebesség-szünet). Pure functions: every browser
// computes the same timeline from the same data, so nobody has to announce a result.
//   rooms/{code}/votes/{k}      = { by, kind: 'speed' | 'pause', value, n, at }   (k = 0, 1, 2 …, one at a time)
//   rooms/{code}/ballots/{k}/{uid} = { yes, at }
// `n` is the number of players in the game when the vote was proposed (the proposer counts them); `at` values are
// server timestamps. A vote passes when more than half of n vote yes; it fails when at least half vote no (a tie keeps
// the old state); a player who does not vote counts as yes, so at the deadline (VOTE_MS) a vote that did not fail
// passes. The result takes effect APPLY_MS after the moment it was decided, so the deciding ballot reaches every
// browser before the clock changes.
// Eliminations (spec/multiplayer.md#kiesés-és-a-játék-vége): when a company reaches the lethal CO2 and at least two
// players are left, every simulation stops at that tick X (sim.halt) and the first browser there writes
//   rooms/{code}/outs/{X}          = { by, players: { uid: true }, n, at }
//   rooms/{code}/outBallots/{X}/{uid} = { yes, at }   yes: CONTINUE, no: END
// The clock stands at tick X from the moment it reaches it until the vote is decided (OUT_VOTE_MS; a missing ballot
// counts as CONTINUE, a tie ends the game). CONTINUE: the clock runs on APPLY_MS after the decision; END: it stays at X
// and the game is over (`ended`). Speed and pause votes decided meanwhile change the speed and the pause underneath.

/** Real milliseconds per tick at 1×. */
export const TICK_MS = 100;
/** Time to vote. */
export const VOTE_MS = 20000;
/** A decided vote changes the clock this long after its deciding ballot (or the deadline). */
export const APPLY_MS = 1500;
/** The next vote can be proposed this long after the previous one (the rules check it too). */
export const VOTE_GAP_MS = VOTE_MS + APPLY_MS;
/** Time to vote after an elimination. */
export const OUT_VOTE_MS = 30000;
/** Allowed speeds (BALANCE.speeds). */
export const SPEEDS = [1, 2, 5];

/**
 * @typedef {{ by: string, kind: 'speed' | 'pause', value: number | boolean, n: number, at: number }} Vote
 * @typedef {Record<string, { yes: boolean, at: number }>} Ballots
 * @typedef {{ passed: boolean, at: number, yes: number, no: number }} Verdict  at: when it was decided
 * @typedef {{ t0: number, tick0: number, speed: number, paused: boolean }} Segment
 * @typedef {{ by: string, players: Record<string, boolean>, n: number, at: number }} OutVote
 * @typedef {{ tick: number, vote: OutVote, ballots: Ballots | null | undefined }} Out  an elimination at a tick
 * @typedef {{ tick: number, players: string[], verdict: Verdict | null }} OutState
 *   verdict null: the vote is open; passed: the game goes on; not passed: the game ended at the tick
 */

/**
 * The verdict of a vote, or null while it is open at `now` (pass Infinity for "as far as the ballots go").
 * @param {{ n: number, at: number }} vote @param {Ballots | null | undefined} ballots @param {number} now
 * @param {number} [ms] the time to vote
 * @returns {Verdict | null}
 */
export function decideVote(vote, ballots, now = Infinity, ms = VOTE_MS) {
  const end = vote.at + ms;
  const list = Object.entries(ballots ?? {})
    .filter(([, b]) => b && typeof b.at === 'number' && b.at <= end)
    .sort(([ua, a], [ub, b]) => a.at - b.at || (ua < ub ? -1 : ua > ub ? 1 : 0))
    .slice(0, vote.n);
  let yes = 0, no = 0;
  for (const [, b] of list) {
    if (b.yes) yes++; else no++;
    if (yes * 2 > vote.n) return { passed: true, at: b.at, yes, no };
    if (no * 2 >= vote.n) return { passed: false, at: b.at, yes, no };
  }
  if (now < end) return null;
  return { passed: true, at: end, yes, no };   // the missing ballots count as yes
}

/** Ticks at time T within a segment. @param {Segment} s @param {number} T */
const ticksIn = (s, T) => s.tick0 + (s.paused ? 0 : Math.floor(((T - s.t0) * s.speed) / TICK_MS));

/**
 * The segments of the clock: from the start at 1×, then one for every passed vote from its effect time, and the
 * standstills of the eliminations. Speed and pause votes stop at the first one still open at `now` (later ones cannot
 * exist before it ends); an open elimination vote holds the clock at its tick.
 * @param {number} startAt @param {Vote[]} votes in their order k @param {Ballots[]} ballots by k @param {number} now
 * @param {Out[]} [outs] the eliminations, by tick
 * @returns {{ segments: Segment[], open: { k: number, vote: Vote } | null, verdicts: (Verdict | null)[],
 *   outs: OutState[], ended: OutState | null }}
 */
export function buildTimeline(startAt, votes, ballots, now = Infinity, outs = []) {
  /** @type {Segment[]} */
  const segments = [{ t0: startAt, tick0: 0, speed: 1, paused: false }];
  /** @type {(Verdict | null)[]} */
  const verdicts = [];
  /** @type {{ k: number, vote: Vote } | null} */
  let open = null;
  /** speed and pause votes that passed, with the time they take effect */
  const applies = [];
  for (let k = 0; k < votes.length; k++) {
    const vote = votes[k];
    if (!vote) break;
    const v = decideVote(vote, ballots[k], now);
    verdicts.push(v);
    if (!v) { open = { k, vote }; break; }
    if (v.passed) applies.push({ t: v.at + APPLY_MS, vote });
  }
  const sorted = outs.filter((o) => o && Number.isInteger(o.tick) && o.vote).sort((a, b) => a.tick - b.tick);
  /** @type {OutState[]} */
  const outStates = [];
  /** @type {OutState | null} */
  let ended = null;
  let speed = 1, userPaused = false, halted = false;
  /** the time a CONTINUE takes effect (the clock runs on) */
  let resumeAt = Infinity;
  let ai = 0, oi = 0;
  const last = () => segments[segments.length - 1];
  const push = (t) => {
    const l = last();
    const t0 = Math.max(t, l.t0);
    segments.push({ t0, tick0: ticksIn(l, t0), speed, paused: userPaused || halted });
  };
  for (;;) {
    const l = last();
    const ta = ai < applies.length ? applies[ai].t : Infinity;
    const tr = halted ? resumeAt : Infinity;
    // When the clock reaches the next elimination's tick (never while it stands).
    let tx = Infinity;
    if (!halted && !ended && oi < sorted.length && !l.paused) {
      tx = l.t0 + Math.max(0, Math.ceil(((sorted[oi].tick - l.tick0) * TICK_MS) / l.speed));
    }
    const t = Math.min(ta, tr, tx);
    if (t === Infinity) break;
    if (t === tr) {
      halted = false;
      resumeAt = Infinity;
      push(tr);
    } else if (t === ta) {
      const { vote } = applies[ai++];
      if (vote.kind === 'speed') speed = Number(vote.value); else userPaused = !!vote.value;
      push(ta);
    } else {
      const o = sorted[oi++];
      const verdict = decideVote(o.vote, o.ballots, now, OUT_VOTE_MS);
      const state = { tick: o.tick, players: Object.keys(o.vote.players ?? {}).sort(), verdict };
      outStates.push(state);
      halted = true;
      segments.push({ t0: Math.max(tx, l.t0), tick0: o.tick, speed, paused: true });
      if (!verdict) resumeAt = Infinity;   // open: the clock stands until it is decided
      else if (verdict.passed) resumeAt = Math.max(verdict.at + APPLY_MS, tx);
      else ended = state;
    }
  }
  return { segments, open, verdicts, outs: outStates, ended };
}

/** The segment in effect at time T. @param {Segment[]} segments @param {number} T */
export function segmentAt(segments, T) {
  let s = segments[0];
  for (const x of segments) if (x.t0 <= T) s = x;
  return s;
}

/** The game tick at server time T (negative before the start). @param {Segment[]} segments @param {number} T */
export function tickAt(segments, T) {
  if (T < segments[0].t0) return Math.floor((T - segments[0].t0) / TICK_MS);
  return ticksIn(segmentAt(segments, T), T);
}

/**
 * Whether a log entry written at server time `at` for `tick` is on time: after the tick the clock was at when it was
 * written, and not too far ahead. Every browser decides it the same way and skips late entries.
 * @param {Segment[]} segments @param {number} at @param {number} tick
 */
export function onTime(segments, at, tick) {
  const now = tickAt(segments, at);
  return tick > now && tick <= now + MAX_AHEAD_TICKS;
}
/** A command can be written at most this many ticks ahead of the clock (5 s at 5×). */
export const MAX_AHEAD_TICKS = 250;

/** How many ticks ahead a command is written at this speed: about 1 s of real time (at least 10 ticks). @param {Segment} s */
export const delayTicks = (s) => Math.max(10, Math.ceil((1000 * (s.paused ? 1 : s.speed)) / TICK_MS));
