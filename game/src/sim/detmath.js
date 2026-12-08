// @ts-check
// Deterministic math for the simulation (plans/multiplayer-plan-firebase-only.md, 4.2).
// In multiplayer every browser runs the same simulation from the same command log, and the results must match bit for
// bit. JavaScript's + - * / and Math.sqrt are correctly rounded IEEE 754 operations, so they give the same result in
// every engine; Math.log/exp/pow/sin/... and the ** operator do not have to. The functions here use only the exact
// operations, in a fixed order with a fixed number of terms, so they give the same bits everywhere.
// Accuracy: within a few units in the last place of Math.log / Math.exp, plenty for the game.
// Rule (checked by scripts/determinism.js): src/sim/ and src/config/ use these instead of Math.log/exp/pow and **.

// ln 2 split in two (fdlibm): k * LN2_HI is exact for the k used here, LN2_LO carries the rest.
const LN2_HI = 6.93147180369123816490e-01;
const LN2_LO = 1.90821492927058770002e-10;
const LN2 = 0.6931471805599453;
const SQRT2 = 1.4142135623730951;

/** Natural logarithm. */
export function dLn(x) {
  if (Number.isNaN(x) || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  // x = m * 2^e with m in [sqrt(1/2), sqrt(2)); halving and doubling are exact.
  let m = x, e = 0;
  while (m >= 2) { m *= 0.5; e++; }
  while (m < 1) { m *= 2; e--; }
  if (m > SQRT2) { m *= 0.5; e++; }
  // ln m = 2 atanh(s), s = (m - 1) / (m + 1), |s| <= 0.1716: the series below is exact to the last bit.
  const s = (m - 1) / (m + 1), s2 = s * s;
  let term = s, sum = s;
  for (let k = 3; k <= 31; k += 2) { term *= s2; sum += term / k; }
  return e * LN2_HI + (e * LN2_LO + 2 * sum);
}

/** e to the power x. */
export function dExp(x) {
  if (Number.isNaN(x)) return NaN;
  if (x > 709.782712893384) return Infinity;
  if (x < -745.1332191019412) return 0;
  // x = k ln2 + r, |r| <= ln2 / 2; e^x = 2^k e^r.
  const k = Math.round(x / LN2);
  const r = (x - k * LN2_HI) - k * LN2_LO;
  let term = 1, sum = 1;
  for (let n = 1; n <= 22; n++) { term *= r / n; sum += term; }
  return scale2(sum, k);
}

/** v * 2^k by halving or doubling (exact while the result stays a normal number). */
function scale2(v, k) {
  let out = v;
  if (k > 0) for (let n = 0; n < k; n++) out *= 2;
  else for (let n = 0; n < -k; n++) out *= 0.5;
  return out;
}

/**
 * base to the power y for base > 0 (the simulation only needs positive bases).
 * Whole exponents up to 1024 use repeated squaring (only multiplications), the rest exp(y ln base).
 */
export function dPow(base, y) {
  if (y === 0) return 1;
  if (!(base > 0)) {
    if (base === 0) return y > 0 ? 0 : Infinity;
    return NaN;
  }
  if (Number.isInteger(y) && Math.abs(y) <= 1024) {
    let n = Math.abs(y), b = base, out = 1;
    while (n > 0) {
      if (n & 1) out *= b;
      b *= b;
      n >>>= 1;
    }
    return y < 0 ? 1 / out : out;
  }
  return dExp(y * dLn(base));
}
