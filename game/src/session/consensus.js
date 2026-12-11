// @ts-check
// Majority check of the day hashes (plans/multiplayer-plan-firebase-only.md, 2. and 4.8; spec/multiplayer.md,
// "Közös parancsnapló és hitelesség"). At the end of every game day each browser writes its state hash and the median
// of the players' money in that state: rooms/{code}/hashes/{day}/{uid} = { h, m }. Every browser decides from the same
// votes which state is valid, without a server:
//   - the hash most players have wins;
//   - two players who differ: the room creator's state (order[0]);
//   - a tie between the largest groups (2–2 of 4, 3–3 of 6, 4–4 of 8, or 1–1–1…): the state whose median money is
//     smaller; if the medians are exactly equal, the creator's; if the creator is in neither, the smaller hash text
//     (only so the answer is the same everywhere).
// Pure functions: no Firebase, no Phaser; scripts/netTest.mjs checks them in Node too.

/** @typedef {{ h: string, m: number }} DayVote */

/** Median of every player's money in a simulation (the tie rule compares it). @param {import('../sim/simulation.js').Simulation} sim */
export function medianMoney(sim) {
  const v = sim.state.players.map((p) => p.money).sort((a, b) => a - b);
  if (!v.length) return 0;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** A vote as stored, or null if it has the wrong shape. @param {any} v @returns {DayVote | null} */
export function parseVote(v) {
  return v && typeof v.h === 'string' && typeof v.m === 'number' && Number.isFinite(v.m) ? { h: v.h, m: v.m } : null;
}

/**
 * The valid state hash of a day from the players' votes (only players of the room count), or null without votes.
 * @param {Record<string, any> | null} votes rooms/{code}/hashes/{day}
 * @param {string[]} order the room's player order, the creator first
 * @returns {{ hash: string, disputed: boolean } | null} disputed: decided by the two-player or the tie rule
 */
export function decideDay(votes, order) {
  /** @type {Map<string, { count: number, m: number, creator: boolean }>} */
  const groups = new Map();
  let total = 0;
  for (const uid of order) {
    const v = parseVote(votes?.[uid]);
    if (!v) continue;
    total++;
    const g = groups.get(v.h) ?? { count: 0, m: v.m, creator: false };
    g.count++;
    if (uid === order[0]) g.creator = true;
    groups.set(v.h, g);
  }
  if (!groups.size) return null;
  const top = Math.max(...[...groups.values()].map((g) => g.count));
  const best = [...groups].filter(([, g]) => g.count === top);
  if (best.length === 1) return { hash: best[0][0], disputed: false };
  if (total === 2) {
    const c = best.find(([, g]) => g.creator);
    if (c) return { hash: c[0], disputed: true };
  }
  best.sort(([ha, a], [hb, b]) => a.m - b.m || Number(b.creator) - Number(a.creator) || (ha < hb ? -1 : ha > hb ? 1 : 0));
  return { hash: best[0][0], disputed: true };
}
