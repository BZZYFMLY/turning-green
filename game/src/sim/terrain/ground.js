// @ts-check
// The ground of a game: the map's corner levels with the levelled pads of the buildings on top (spec "Építés a
// terepen"): a building's footprint is brought to its base level, and the pad stays after a demolition, so a building
// put there again needs no earthwork. The pads are in the game state (state.pads, [i, j, w, d, level] each, in the
// order they were made; a later pad wins where two meet).
import { spanLimit, EARTHWORK_COST, EARTHWORK_CO2 } from './v2/buildProbe.js';

export { EARTHWORK_COST, EARTHWORK_CO2 };
const CHUNK = 16;

export class Ground {
  /** @param {{ levelAt: (i: number, j: number) => number, levelsIn: (i: number, j: number, w: number, d: number) => Int16Array }} terrain @param {number[][]} pads */
  constructor(terrain, pads) {
    this.terrain = terrain;
    this.pads = pads;
    /** chunk -> indices of the pads touching it */
    this.index = new Map();
    pads.forEach((p, k) => this.indexPad(p, k));
  }

  /** @private */
  indexPad(p, k) {
    const [i, j, w, d] = p;
    for (let cx = Math.floor(i / CHUNK); cx <= Math.floor((i + w) / CHUNK); cx++) {
      for (let cz = Math.floor(j / CHUNK); cz <= Math.floor((j + d) / CHUNK); cz++) {
        const key = cx * 65536 + cz;
        if (!this.index.has(key)) this.index.set(key, []);
        this.index.get(key).push(k);
      }
    }
  }

  /** Adds a pad (the caller keeps it in the state). @param {number[]} p [i, j, w, d, level] */
  add(p) { this.pads.push(p); this.indexPad(p, this.pads.length - 1); }

  /** The level of a corner: the latest pad covering it (its edge included), else the map's. */
  levelAt(i, j) {
    const list = this.index.get(Math.floor(i / CHUNK) * 65536 + Math.floor(j / CHUNK));
    if (list) {
      for (let k = list.length - 1; k >= 0; k--) {
        const [pi, pj, pw, pd, l] = this.pads[list[k]];
        if (i >= pi && i <= pi + pw && j >= pj && j <= pj + pd) return l;
      }
    }
    return this.terrain.levelAt(i, j);
  }

  /**
   * The build test of a footprint on this ground (v2/buildProbe.js rules): the base level (the mean corner level,
   * rounded), the earthwork (Σ |corner − base|), its price and CO₂, the level span and its limit.
   * @param {number} i @param {number} j @param {number} w @param {number} d
   */
  probe(i, j, w, d) {
    const lv = this.terrain.levelsIn(i, j, w, d);
    let sum = 0, low = Infinity, high = -Infinity;
    const n = (w + 1) * (d + 1);
    const at = new Int32Array(n);
    for (let a = 0; a <= w; a++) for (let b = 0; b <= d; b++) {
      const k = a * (d + 1) + b;
      const padded = this.index.size ? this.levelAt(i + a, j + b) : lv[k];
      at[k] = padded;
      sum += padded;
      if (padded < low) low = padded;
      if (padded > high) high = padded;
    }
    const base = Math.floor(sum / n + 0.5);
    let units = 0;
    for (let k = 0; k < n; k++) units += Math.abs(at[k] - base);
    return { base, units, cost: units * EARTHWORK_COST, co2: units * EARTHWORK_CO2, low, high, limit: spanLimit(w, d) };
  }
}
