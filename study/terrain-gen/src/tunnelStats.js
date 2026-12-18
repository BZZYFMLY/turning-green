// @ts-check
// The tunnel measurement (plans/done/map-generation-plan.md 4.6): where a tunnel would pay, so the later phase starts with
// data. For every road between two settlements: its length against the shortest possible road (the cells between its
// ends, no diagonals), its climb (every level up and down), and its pass (its highest point above the higher end).
// The roads ranked by what the A* paid for going round and over: the extra cells plus the slope cost of the climb
// (ROAD_COSTS: one level per sloping cell). Reads the links only; it changes nothing.
import { CELL } from '../../../game/src/sim/terrain/v2/terrain.js';
import { ROAD_COSTS, ROAD_KIND } from '../../../game/src/sim/terrain/v2/settlements.js';

/**
 * The tunnels the road search dug (cfg.tunnels): every run of tunnel cells, longest first.
 * @param {{ id?: string, path: { i: number, j: number, level: number, kind?: number }[] }[]} links
 * @returns {{ id: string, length: number, at: { x: number, z: number }, mid: { i: number, j: number } }[]}
 */
export function tunnelsOf(links) {
  const out = [];
  for (const l of links) {
    const P = l.path ?? [];
    for (let k = 0; k < P.length; k++) {
      if (P[k].kind !== ROAD_KIND.tunnel) continue;
      let e = k;
      while (e + 1 < P.length && P[e + 1].kind === ROAD_KIND.tunnel) e++;
      const m = P[(k + e) >> 1];
      // at: the first portal (the boundary between the road on the ground and the tunnel)
      const a = P[Math.max(0, k - 1)], b = P[k];
      out.push({ id: l.id ?? '', length: (e - k + 1) * CELL, at: { x: (a.i + b.i + 1) / 2 * CELL, z: (a.j + b.j + 1) / 2 * CELL }, mid: m });
      k = e;
    }
  }
  return out.sort((a, b) => b.length - a.length);
}

/**
 * @typedef {{ id: string, length: number, straight: number, extra: number, climb: number, pass: number,
 *   score: number, at: { x: number, z: number } }} TunnelCandidate  lengths and heights in metres, score in A* cost
 */

/**
 * @param {{ id?: string, a?: { id: string }, b?: { id: string }, industrial?: boolean,
 *   path: { i: number, j: number, level: number }[] }[]} links
 * @param {number} [top] how many of the best candidates
 * @returns {{ roads: number, km: number, extraKm: number, climb: number, best: TunnelCandidate[] }}
 */
export function tunnelCandidates(links, top = 6) {
  /** @type {TunnelCandidate[]} */
  const all = [];
  let km = 0, extraKm = 0, climbSum = 0;
  for (const l of links) {
    const P = l.path;
    if (l.industrial || !P || P.length < 2) continue;
    const a = P[0], b = P[P.length - 1];
    const straight = Math.abs(b.i - a.i) + Math.abs(b.j - a.j);
    let climb = 0, high = P[0];
    for (let k = 1; k < P.length; k++) {
      climb += Math.abs(P[k].level - P[k - 1].level);
      if (P[k].level > high.level) high = P[k];
    }
    const extra = P.length - 1 - straight;
    const c = {
      id: l.a && l.b ? `${l.a.id} – ${l.b.id}` : (l.id ?? '?'), length: (P.length - 1) * CELL, straight: straight * CELL, extra: extra * CELL, climb,
      pass: Math.max(0, high.level - Math.max(a.level, b.level)),
      score: extra + ROAD_COSTS.slope * climb,
      at: { x: (high.i + 0.5) * CELL, z: (high.j + 0.5) * CELL },
    };
    all.push(c);
    km += c.length / 1000; extraKm += c.extra / 1000; climbSum += climb;
  }
  all.sort((p, q) => q.score - p.score);
  return { roads: all.length, km, extraKm, climb: climbSum, best: all.slice(0, top) };
}
