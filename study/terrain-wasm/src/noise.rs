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

/// unit(hash3) of the four corners of a lattice cell: (ix, iz), (ix + 1, iz), (ix, iz + 1), (ix + 1, iz + 1).
/// With WebAssembly SIMD the four hashes go through one i32x4 (wrapping 32-bit multiplies and logical shifts: the
/// same integers) and the four conversions through two f64x2 (exact: a u32 and a division by 2^32).
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
#[inline]
pub fn corners4(seed: i32, ix: i32, iz: i32) -> [f64; 4] {
    use core::arch::wasm32::*;
    let (ix1, iz1) = (ix.wrapping_add(1), iz.wrapping_add(1));
    let a = u32x4_splat((seed as u32).wrapping_mul(0x27d4eb2d));
    let b = i32x4_mul(i32x4(ix, ix1, ix, ix1), u32x4_splat(0x165667b1));
    let c = i32x4_mul(i32x4(iz, iz, iz1, iz1), u32x4_splat(0x9e3779b9));
    let mut h = v128_xor(v128_xor(a, b), c);
    h = i32x4_mul(v128_xor(h, u32x4_shr(h, 15)), u32x4_splat(0x85ebca6b));
    h = i32x4_mul(v128_xor(h, u32x4_shr(h, 13)), u32x4_splat(0xc2b2ae35));
    h = v128_xor(h, u32x4_shr(h, 16));
    let k = f64x2_splat(4294967296.0);
    let lo = f64x2_div(f64x2_convert_low_u32x4(h), k);
    let hi = f64x2_div(f64x2_convert_low_u32x4(i32x4_shuffle::<2, 3, 0, 1>(h, h)), k);
    [f64x2_extract_lane::<0>(lo), f64x2_extract_lane::<1>(lo), f64x2_extract_lane::<0>(hi), f64x2_extract_lane::<1>(hi)]
}

#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
#[inline]
pub fn corners4(seed: i32, ix: i32, iz: i32) -> [f64; 4] {
    let (ix1, iz1) = (ix.wrapping_add(1), iz.wrapping_add(1));
    [unit(hash3(seed, ix, iz)), unit(hash3(seed, ix1, iz)), unit(hash3(seed, ix, iz1)), unit(hash3(seed, ix1, iz1))]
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
    let [a, b, c, d] = corners4(seed, to_i32(xi), to_i32(zi));
    let ab = a + (b - a) * fx;
    let cd = c + (d - c) * fx;
    ab + (cd - ab) * fz
}

/// value2 of two seeds at the same point: the cell and the fade once, the same operations for each (the same bits).
#[inline]
pub fn value2_pair(sa: i32, sb: i32, x: f64, z: f64) -> (f64, f64) {
    let xi = x.floor();
    let zi = z.floor();
    let mut fx = x - xi;
    let mut fz = z - zi;
    fx = fx * fx * (3.0 - 2.0 * fx);
    fz = fz * fz * (3.0 - 2.0 * fz);
    let (ix, iz) = (to_i32(xi), to_i32(zi));
    let one = |seed: i32| {
        let [a, b, c, d] = corners4(seed, ix, iz);
        let ab = a + (b - a) * fx;
        let cd = c + (d - c) * fx;
        ab + (cd - ab) * fz
    };
    (one(sa), one(sb))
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

/// fbm of two seeds at the same point (the warp pairs): (fbm(sa, ..), fbm(sb, ..)), the same bits.
pub fn fbm_pair(sa: i32, sb: i32, x: f64, z: f64, octaves: i32) -> (f64, f64) {
    let (mut s1, mut s2, mut amp, mut norm, mut px, mut pz) = (0.0, 0.0, 0.5, 0.0, x, z);
    for k in 0..octaves {
        let (a, b) = value2_pair(sa.wrapping_add(k.wrapping_mul(1013)), sb.wrapping_add(k.wrapping_mul(1013)), px, pz);
        s1 += amp * a;
        s2 += amp * b;
        norm += amp;
        amp *= 0.5;
        let nx = (RC * px - RS * pz) * 2.03;
        let nz = (RS * px + RC * pz) * 2.03;
        px = nx + 17.3;
        pz = nz - 9.1;
    }
    (s1 / norm, s2 / norm)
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
