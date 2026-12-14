// The hash and the noise of study/terrain-gen/src/gen/noise.js, operation for operation: the same f64 operations in
// the same order give the same bits as JavaScript (IEEE 754; Rust never fuses or reorders float operations).
// JavaScript `x | 0` on an integral double is a wrap to 32 bits (wrapping i32 arithmetic here), Math.imul is
// wrapping_mul, `>>>` an unsigned shift.

/// JavaScript ToInt32 of an integral double (|v| < 2^63): the low 32 bits.
#[inline]
pub fn to_i32(v: f64) -> i32 {
    (v as i64) as i32
}

/// 32-bit hash of three integers (noise.js hash3).
#[inline]
pub fn hash3(a: i32, b: i32, c: i32) -> u32 {
    let mut h: u32 = (a as u32).wrapping_mul(0x27d4eb2d) ^ (b as u32).wrapping_mul(0x165667b1) ^ (c as u32).wrapping_mul(0x9e3779b9);
    h = (h ^ (h >> 15)).wrapping_mul(0x85ebca6b);
    h = (h ^ (h >> 13)).wrapping_mul(0xc2b2ae35);
    h ^ (h >> 16)
}

#[inline]
pub fn unit(h: u32) -> f64 {
    h as f64 / 4294967296.0
}

/// Seeded PRNG (mulberry32, noise.js rng).
pub struct Rng {
    a: u32,
}

impl Rng {
    pub fn new(seed: u32) -> Rng {
        Rng { a: seed }
    }
    #[inline]
    pub fn next(&mut self) -> f64 {
        self.a = self.a.wrapping_add(0x6d2b79f5);
        let mut t = self.a;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        (t ^ (t >> 14)) as f64 / 4294967296.0
    }
}

#[inline]
pub fn clamp01(x: f64) -> f64 {
    if x < 0.0 {
        0.0
    } else if x > 1.0 {
        1.0
    } else {
        x
    }
}

#[inline]
pub fn smoothstep(e0: f64, e1: f64, x: f64) -> f64 {
    let t = clamp01((x - e0) / (e1 - e0));
    t * t * (3.0 - 2.0 * t)
}

/// Value noise on the integer lattice, in [0, 1).
#[inline]
pub fn value2(seed: i32, x: f64, z: f64) -> f64 {
    let xi = x.floor();
    let zi = z.floor();
    let mut fx = x - xi;
    let mut fz = z - zi;
    fx = fx * fx * (3.0 - 2.0 * fx);
    fz = fz * fz * (3.0 - 2.0 * fz);
    let (ix, iz) = (to_i32(xi), to_i32(zi));
    let a = unit(hash3(seed, ix, iz));
    let b = unit(hash3(seed, ix.wrapping_add(1), iz));
    let c = unit(hash3(seed, ix, iz.wrapping_add(1)));
    let d = unit(hash3(seed, ix.wrapping_add(1), iz.wrapping_add(1)));
    let ab = a + (b - a) * fx;
    let cd = c + (d - c) * fx;
    ab + (cd - ab) * fz
}

const RC: f64 = 0.8;
const RS: f64 = 0.6;

/// Fractal value noise, in [0, 1).
pub fn fbm(seed: i32, x: f64, z: f64, octaves: i32) -> f64 {
    let (mut sum, mut amp, mut norm, mut px, mut pz) = (0.0, 0.5, 0.0, x, z);
    for k in 0..octaves {
        sum += amp * value2(seed.wrapping_add(k.wrapping_mul(1013)), px, pz);
        norm += amp;
        amp *= 0.5;
        let nx = (RC * px - RS * pz) * 2.03;
        let nz = (RS * px + RC * pz) * 2.03;
        px = nx + 17.3;
        pz = nz - 9.1;
    }
    sum / norm
}

/// Ridged fractal noise, in [0, 1].
pub fn ridged(seed: i32, x: f64, z: f64, octaves: i32) -> f64 {
    let (mut sum, mut amp, mut norm, mut px, mut pz) = (0.0, 0.5, 0.0, x, z);
    for k in 0..octaves {
        let mut n = 1.0 - (2.0 * value2(seed.wrapping_add(k.wrapping_mul(1013)), px, pz) - 1.0).abs();
        n *= n;
        sum += amp * n;
        norm += amp;
        amp *= 0.5;
        let nx = (RC * px - RS * pz) * 2.03;
        let nz = (RS * px + RC * pz) * 2.03;
        px = nx + 17.3;
        pz = nz - 9.1;
    }
    sum / norm
}
