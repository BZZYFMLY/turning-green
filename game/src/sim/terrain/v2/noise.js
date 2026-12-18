// @ts-check
// Deterministic hash and noise for the terrain generator (plans/done/map-generation-plan.md 3.1).
// Only operations that give the same bits in every JavaScript engine: + - * /, Math.floor, Math.abs, Math.sqrt,
// Math.imul and integer bit operations (game/src/sim/detmath.js). No Math.sin/cos/exp/log/pow/hypot and no **.

/** 32-bit hash of three integers. */
export function hash3(a, b, c) {
  let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b9)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A hash as a number in [0, 1). */
export const unit = (h) => h / 4294967296;

/** Seeded PRNG (mulberry32; also the weather's and the bots'). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** 0 below e0, 1 above e1, smooth (cubic) between. */
export function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Value noise on the integer lattice, in [0, 1). */
export function value2(seed, x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  let fx = x - xi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = unit(hash3(seed, xi, zi)), b = unit(hash3(seed, xi + 1, zi));
  const c = unit(hash3(seed, xi, zi + 1)), d = unit(hash3(seed, xi + 1, zi + 1));
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
  return ab + (cd - ab) * fz;
}

// Each octave is rotated (by an exact rational rotation, 3-4-5) so the lattice axes do not line up.
const RC = 0.8, RS = 0.6;

/** Fractal value noise, in [0, 1). */
export function fbm(seed, x, z, octaves) {
  let sum = 0, amp = 0.5, norm = 0, px = x, pz = z;
  for (let k = 0; k < octaves; k++) {
    sum += amp * value2(seed + k * 1013, px, pz);
    norm += amp;
    amp *= 0.5;
    const nx = (RC * px - RS * pz) * 2.03, nz = (RS * px + RC * pz) * 2.03;
    px = nx + 17.3; pz = nz - 9.1;
  }
  return sum / norm;
}

/** Ridged fractal noise (sharp crests, round valleys), in [0, 1]. */
export function ridged(seed, x, z, octaves) {
  let sum = 0, amp = 0.5, norm = 0, px = x, pz = z;
  for (let k = 0; k < octaves; k++) {
    let n = 1 - Math.abs(2 * value2(seed + k * 1013, px, pz) - 1);
    n *= n;
    sum += amp * n;
    norm += amp;
    amp *= 0.5;
    const nx = (RC * px - RS * pz) * 2.03, nz = (RS * px + RC * pz) * 2.03;
    px = nx + 17.3; pz = nz - 9.1;
  }
  return sum / norm;
}
