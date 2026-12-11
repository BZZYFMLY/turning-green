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

/** Real milliseconds per tick at 1×. */
export const TICK_MS = 100;
/** Time to vote. */
export const VOTE_MS = 20000;
/** A decided vote changes the clock this long after its deciding ballot (or the deadline). */
export const APPLY_MS = 1500;
/** The next vote can be proposed this long after the previous one (the rules check it too). */
export const VOTE_GAP_MS = VOTE_MS + APPLY_MS;
/** Allowed speeds (BALANCE.speeds). */
export const SPEEDS = [1, 2, 5];

/**
 * @typedef {{ by: string, kind: 'speed' | 'pause', value: number | boolean, n: number, at: number }} Vote
 * @typedef {Record<string, { yes: boolean, at: number }>} Ballots
 * @typedef {{ passed: boolean, at: number, yes: number, no: number }} Verdict  at: when it was decided
 * @typedef {{ t0: number, tick0: number, speed: number, paused: boolean }} Segment
 */

/**
 * The verdict of a vote, or null while it is open at `now` (pass Infinity for "as far as the ballots go").
 * @param {Vote} vote @param {Ballots | null | undefined} ballots @param {number} now
 * @returns {Verdict | null}
 */
export function decideVote(vote, ballots, now = Infinity) {
  const end = vote.at + VOTE_MS;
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
 * The segments of the clock: from the start at 1×, then one for every passed vote, from its effect time.
 * Stops at the first vote that is still open at `now` (later votes cannot exist before it ends).
 * @param {number} startAt @param {Vote[]} votes in their order k @param {Ballots[]} ballots by k @param {number} now
 * @returns {{ segments: Segment[], open: { k: number, vote: Vote } | null, verdicts: (Verdict | null)[] }}
 */
export function buildTimeline(startAt, votes, ballots, now = Infinity) {
  /** @type {Segment[]} */
  const segments = [{ t0: startAt, tick0: 0, speed: 1, paused: false }];
  /** @type {(Verdict | null)[]} */
  const verdicts = [];
  for (let k = 0; k < votes.length; k++) {
    const vote = votes[k];
    if (!vote) break;
    const v = decideVote(vote, ballots[k], now);
    verdicts.push(v);
    if (!v) return { segments, open: { k, vote }, verdicts };
    if (!v.passed) continue;
    const last = segments[segments.length - 1];
    const t0 = Math.max(v.at + APPLY_MS, last.t0);
    const next = { ...last, t0, tick0: ticksIn(last, t0) };
    if (vote.kind === 'speed') next.speed = Number(vote.value);
    else next.paused = !!vote.value;
    segments.push(next);
  }
  return { segments, open: null, verdicts };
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
