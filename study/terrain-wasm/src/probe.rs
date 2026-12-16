//! The build test of study/terrain-gen/src/gen/buildProbe.js (plans/map-generation-plan.md 4.3): the base level, the
//! earthwork and why a footprint cannot be built, with the same whole-number arithmetic as the JavaScript (which
//! stays the reference; `npm run check` compares the two).
use crate::fields::{overlaps_box, Fields, Src};
use crate::terrain::CELL;
use crate::veg::Bld;
use crate::world::is_water;

const CLIFF_LEVELS: f64 = 4.0;

// the reasons, in the order buildProbe.js lists them
pub const OUTSIDE: u32 = 1;
pub const WATER: u32 = 2;
pub const CLIFF: u32 = 4;
pub const SPAN: u32 = 8;
pub const SETTLEMENT: u32 = 16;
pub const ROAD: u32 = 32;
pub const BUILDING: u32 = 64;
pub const FIELD: u32 = 128;

/// buildProbe.js spanLimit
pub fn span_limit(w: i64, d: i64) -> i64 {
    let metres = w.min(d) as f64 * CELL;
    ((metres / 5.0).floor() as i64).clamp(2, 12)
}

/// The probe: base, earthwork units, lowest and highest corner level, the span limit, the reasons (bits).
pub struct Probe {
    pub base: i64,
    pub units: i64,
    pub low: i64,
    pub high: i64,
    pub limit: i64,
    pub reasons: u32,
}

/// buildProbe.js buildProbe (the buildings standing: blds).
pub fn probe(s: &mut Src, fs: &mut Fields, blds: &[Bld], i: i64, j: i64, w: i64, d: i64) -> Probe {
    let (cw, cd) = (w + 1, d + 1);
    let mut lv = vec![0i64; (cw * cd) as usize];
    let (mut sum, mut low, mut high, mut water) = (0i64, i64::MAX, i64::MIN, false);
    for a in 0..cw {
        for b in 0..cd {
            let l = s.level(i + a, j + b);
            let li = l as i64;
            lv[(a * cd + b) as usize] = li;
            sum += li;
            low = low.min(li);
            high = high.max(li);
            if is_water(s.t, i + a, j + b, l, &mut s.buf) {
                water = true;
            }
        }
    }
    let base = (sum as f64 / (cw * cd) as f64 + 0.5).floor() as i64;
    let units: i64 = lv.iter().map(|&l| (l - base).abs()).sum();
    let mut cliff = false;
    'outer: for a in 0..w {
        for b in 0..d {
            let p = lv[(a * cd + b) as usize];
            let q = lv[((a + 1) * cd + b) as usize];
            let r = lv[(a * cd + b + 1) as usize];
            let t = lv[((a + 1) * cd + b + 1) as usize];
            if (p - q).abs().max((p - r).abs()).max((t - q).abs()).max((t - r).abs()) as f64 > CLIFF_LEVELS {
                cliff = true;
                break 'outer;
            }
        }
    }
    let limit = span_limit(w, d);
    let mut reasons = 0;
    let ar = s.sm.area;
    if i < ar[0] || j < ar[1] || i + w > ar[2] || j + d > ar[3] {
        reasons |= OUTSIDE;
    }
    if water {
        reasons |= WATER;
    }
    if cliff {
        reasons |= CLIFF;
    }
    if high - low > limit {
        reasons |= SPAN;
    }
    if !s.sm.settlements_in(s.t, i, j, w, d).is_empty() {
        reasons |= SETTLEMENT;
    }
    if s.any_road(i, j, w, d) {
        reasons |= ROAD;
    }
    if blds.iter().any(|b| b.0 < i + w && b.0 + b.2 > i && b.1 < j + d && b.1 + b.3 > j) {
        reasons |= BUILDING;
    }
    let (x0, z0, x1, z1) = (i as f64 * CELL, j as f64 * CELL, (i + w) as f64 * CELL, (j + d) as f64 * CELL);
    if fs.fields_in(s, x0, z0, x1, z1).iter().any(|f| overlaps_box(f, x0, z0, x1, z1)) {
        reasons |= FIELD;
    }
    Probe { base, units, low, high, limit, reasons }
}
