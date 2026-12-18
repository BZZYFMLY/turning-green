// The build test (plans/done/map-generation-plan.md 4.3, "Építés lejtőn"): may a building stand on a footprint, and if so,
// on which base level, with how much earthwork, at what price and how many CO₂ points. Pure and deterministic (whole
// numbers only): the game's canPlace will use the same rules (plan 8.).
import { CELL, CLIFF_LEVELS } from './terrain.js';
import { overlapsBox } from './fields.js';
import { wasmBuildProbe } from './wasm.js';

/** $ per earthwork unit (one corner 1 m off the base level, about 25 m³); approved 2026-12-14, BALANCE.earthworkCostPerUnit later */
export const EARTHWORK_COST = 4;
/** CO₂ points per earthwork unit (the machines), paid once with the carbon fee of the day; BALANCE.earthworkCo2PerUnit later */
export const EARTHWORK_CO2 = 0.05;

/**
 * The largest level span a footprint may bridge: 20% of its shorter side (cells × 5 m × 0.2, rounded down), 2..12.
 * @param {number} w @param {number} d cells
 */
export function spanLimit(w, d) {
  const metres = Math.min(w, d) * CELL;
  return Math.min(12, Math.max(2, Math.floor(metres / 5)));   // metres × 0.2 without a fraction
}

/**
 * @typedef {object} Probe
 * @property {number} i @property {number} j @property {number} w @property {number} d  the footprint (cells)
 * @property {number} base      the base level: the mean of the corner levels, rounded (Math.floor(mean + 0.5))
 * @property {number} units     earthwork: Σ |corner level − base| over every corner of the footprint
 * @property {number} cost      $ (units × EARTHWORK_COST)
 * @property {number} co2       CO₂ points (units × EARTHWORK_CO2)
 * @property {number} low @property {number} high  the lowest and highest corner level
 * @property {number} limit     spanLimit(w, d)
 * @property {string[]} reasons why it cannot be built (empty: it can)
 */

/**
 * @param {any} world   createWorld's result (levelAt, isWater, settlements)
 * @param {number} i @param {number} j  the footprint's first cell
 * @param {number} w @param {number} d  its size in cells
 * @returns {Probe}
 */
export function buildProbe(world, i, j, w, d) {
  // the Rust engine: the probe in Rust (probe.rs; buildProbeJs is its reference, npm run check compares them)
  if (world.engine === 'wasm' && world.fields?.rust) {
    const r = wasmBuildProbe(world.wasmHandle, i, j, w, d, world.buildings?.in(i, j, w, d) ?? []);
    const reasons = [];
    for (const [bit, text] of /** @type {[number, string][]} */ ([[1, 'a játéktéren kívül'], [2, 'víz'], [4, 'sziklafal'],
      [8, `túl nagy szintkülönbség: ${r.high - r.low} > ${r.limit}`], [16, 'település'], [32, 'út'], [64, 'épület'], [128, 'mezőgazdasági terület']]))
      if (r.bits & bit) reasons.push(text);
    return { i, j, w, d, base: r.base, units: r.units, cost: r.units * EARTHWORK_COST, co2: r.units * EARTHWORK_CO2, low: r.low, high: r.high, limit: r.limit, reasons };
  }
  return buildProbeJs(world, i, j, w, d);
}

/** buildProbe in JavaScript: the reference of the Rust probe. @returns {Probe} */
export function buildProbeJs(world, i, j, w, d) {
  const W = w + 1, D = d + 1, lv = new Int32Array(W * D);
  let sum = 0, low = Infinity, high = -Infinity, water = false;
  for (let a = 0; a < W; a++) for (let b = 0; b < D; b++) {
    const l = world.levelAt(i + a, j + b);
    lv[a * D + b] = l; sum += l;
    if (l < low) low = l;
    if (l > high) high = l;
    if (world.isWater(i + a, j + b)) water = true;
  }
  const base = Math.floor(sum / (W * D) + 0.5);
  let units = 0, cliff = false;
  for (let k = 0; k < W * D; k++) units += Math.abs(lv[k] - base);
  for (let a = 0; a < w && !cliff; a++) for (let b = 0; b < d; b++) {
    const p = lv[a * D + b], q = lv[(a + 1) * D + b], r = lv[a * D + b + 1], s = lv[(a + 1) * D + b + 1];
    if (Math.max(Math.abs(p - q), Math.abs(p - r), Math.abs(s - q), Math.abs(s - r)) > CLIFF_LEVELS) { cliff = true; break; }
  }
  const limit = spanLimit(w, d);
  const reasons = [];
  const A = world.settlements.area;
  if (i < A.i0 || j < A.j0 || i + w > A.i1 || j + d > A.j1) reasons.push('a játéktéren kívül');
  if (water) reasons.push('víz');
  if (cliff) reasons.push('sziklafal');
  if (high - low > limit) reasons.push(`túl nagy szintkülönbség: ${high - low} > ${limit}`);
  if (world.settlements.settlementsIn(i, j, w, d).length) reasons.push('település');
  if (world.settlements.roadsIn(i, j, w, d).length) reasons.push('út');
  if (world.buildings?.in(i, j, w, d).length) reasons.push('épület');
  // a farm field (fields.js): its rectangle, not the cells under its edge
  if (world.fields && world.fields.fieldsIn(i * CELL, j * CELL, (i + w) * CELL, (j + d) * CELL).some((f) => overlapsBox(f, i * CELL, j * CELL, (i + w) * CELL, (j + d) * CELL))) reasons.push('mezőgazdasági terület');
  return { i, j, w, d, base, units, cost: units * EARTHWORK_COST, co2: units * EARTHWORK_CO2, low, high, limit, reasons };
}
