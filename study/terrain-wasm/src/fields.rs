//! The farm fields along the roads of study/terrain-gen/src/gen/fields.js, operation for operation: the same hashes,
//! the same draws in the same order, the same f64 arithmetic, so it lays the same fields as the JavaScript (which stays
//! the reference; `npm run check` compares the two). Per world: the candidates and the fields by tile, computed on
//! demand and forgotten near a new road (invalidate).
use crate::fasthash::FastMap;

use crate::mesh::Roads;
use crate::noise::{hash3, unit};
use crate::terrain::{Lake, Terrain, CELL};
use crate::world::{is_water, Sm};

const TILE: f64 = 450.0;
const GAP: f64 = 16.0;
const AXIS_R: i64 = 24;
const HOME_CLEAR: f64 = 700.0;
const BLOCK: i64 = 64;
const R2: f64 = std::f64::consts::FRAC_1_SQRT_2;
const PI: f64 = std::f64::consts::PI;
const AXES: [[f64; 2]; 4] = [[1.0, 0.0], [R2, R2], [0.0, 1.0], [-R2, R2]];
const YAW: [f64; 4] = [0.0, -PI / 4.0, -PI / 2.0, -3.0 * PI / 4.0];
/// fields.js CROPS.length
const CROPS: f64 = 7.0;

/// A farm field (fields.js Field): middle, direction along the road, size, yaw, crop, priority.
#[derive(Clone, Copy)]
pub struct Field {
    pub x: f64,
    pub z: f64,
    pub ux: f64,
    pub uz: f64,
    pub len: f64,
    pub wid: f64,
    pub yaw: f64,
    pub crop: i64,
    pub pri: f64,
}

impl Field {
    /// fields.js inside
    pub fn inside(&self, x: f64, z: f64, m: f64) -> bool {
        let dx = x - self.x;
        let dz = z - self.z;
        (dx * self.ux + dz * self.uz).abs() <= self.len / 2.0 + m && (-dx * self.uz + dz * self.ux).abs() <= self.wid / 2.0 + m
    }

    /// fields.js bounds
    pub fn bounds(&self) -> [f64; 4] {
        let ex = self.ux.abs() * self.len / 2.0 + self.uz.abs() * self.wid / 2.0;
        let ez = self.uz.abs() * self.len / 2.0 + self.ux.abs() * self.wid / 2.0;
        [self.x - ex, self.z - ez, self.x + ex, self.z + ez]
    }
}

/// fields.js overlaps: separating axes of two rotated rectangles (x, z, ux, uz, len, wid), with a margin.
fn overlaps(f: [f64; 6], g: [f64; 6], margin: f64) -> bool {
    let ax = [[f[2], f[3]], [-f[3], f[2]], [g[2], g[3]], [-g[3], g[2]]];
    for [px, pz] in ax {
        let r = |h: [f64; 6]| (h[2] * px + h[3] * pz).abs() * h[4] / 2.0 + (-h[3] * px + h[2] * pz).abs() * h[5] / 2.0;
        if ((g[0] - f[0]) * px + (g[1] - f[1]) * pz).abs() > r(f) + r(g) + margin {
            return false;
        }
    }
    true
}

fn rect(f: &Field) -> [f64; 6] {
    [f.x, f.z, f.ux, f.uz, f.len, f.wid]
}

/// fields.js overlapsBox (no margin; touching is no overlap)
pub fn overlaps_box(f: &Field, x0: f64, z0: f64, x1: f64, z1: f64) -> bool {
    overlaps(rect(f), [(x0 + x1) / 2.0, (z0 + z1) / 2.0, 1.0, 0.0, x1 - x0, z1 - z0], -0.5)
}

/// The fields of a world (fields.js createFields).
pub struct Fields {
    seed: i32,
    chance: f64,
    cand: FastMap<(i64, i64), Option<Field>>,
    done: FastMap<(i64, i64), Option<Field>>,
}

/// The world's data the fields read.
pub struct Src<'a> {
    pub t: &'a mut Terrain,
    pub sm: &'a mut Sm,
    pub roads: &'a Roads,
    pub buf: Vec<Lake>,
    pub tmp: Vec<i32>,
}

impl Src<'_> {
    pub fn level(&mut self, i: i64, j: i64) -> f64 {
        let bi = i.div_euclid(BLOCK);
        let bj = j.div_euclid(BLOCK);
        self.sm.block(self.t, bi, bj)[((i - bi * BLOCK) * BLOCK + (j - bj * BLOCK)) as usize] as f64
    }
    pub fn any_road(&mut self, i: i64, j: i64, w: i64, d: i64) -> bool {
        self.roads.roads_in(i, j, w, d, &mut self.tmp);
        !self.tmp.is_empty()
    }
    pub fn roads_in(&mut self, i: i64, j: i64, w: i64, d: i64) -> Vec<(i64, i64)> {
        self.roads.roads_in(i, j, w, d, &mut self.tmp);
        self.tmp.chunks_exact(4).map(|c| (c[0] as i64, c[1] as i64)).collect()
    }
}

impl Fields {
    pub fn new(seed: i32, chance: f64) -> Fields {
        Fields { seed, chance, cand: FastMap::default(), done: FastMap::default() }
    }

    fn candidate(&mut self, s: &mut Src, ti: i64, tj: i64) -> Option<Field> {
        if let Some(f) = self.cand.get(&(ti, tj)) {
            return *f;
        }
        let mut f = None;
        let h = hash3(self.seed ^ 0xf1e1d, ti as i32, tj as i32);
        let mut q = 0;
        let mut next = || {
            q += 1;
            unit(hash3(h as i32, q, 31))
        };
        if next() < self.chance {
            let i0 = (ti as f64 * TILE / CELL).floor() as i64;
            let j0 = (tj as f64 * TILE / CELL).floor() as i64;
            let n = (TILE / CELL) as i64;
            let cells = s.roads_in(i0, j0, n, n);
            if cells.len() >= 8 {
                let a = cells[(next() * cells.len() as f64).floor() as usize];
                f = place(s, a, &mut next, h);
            }
        }
        self.cand.insert((ti, tj), f);
        f
    }

    fn field_of(&mut self, s: &mut Src, ti: i64, tj: i64) -> Option<Field> {
        if let Some(f) = self.done.get(&(ti, tj)) {
            return *f;
        }
        let mut f = self.candidate(s, ti, tj);
        'outer: for a in -1..=1 {
            if f.is_none() {
                break;
            }
            for b in -1..=1 {
                if a == 0 && b == 0 {
                    continue;
                }
                let g = self.candidate(s, ti + a, tj + b);
                if let (Some(gf), Some(ff)) = (g, f) {
                    if gf.pri > ff.pri && overlaps(rect(&ff), rect(&gf), 10.0) {
                        f = None;
                        break 'outer;
                    }
                }
            }
        }
        self.done.insert((ti, tj), f);
        f
    }

    /// fields.js fieldsIn: the fields reaching into the rectangle (metres)
    pub fn fields_in(&mut self, s: &mut Src, x0: f64, z0: f64, x1: f64, z1: f64) -> Vec<Field> {
        let mut out = Vec::new();
        let r = 300.0;
        let ti0 = ((x0 - r - 120.0) / TILE).floor() as i64;
        let ti1 = ((x1 + r + 120.0) / TILE).floor() as i64;
        let tj0 = ((z0 - r - 120.0) / TILE).floor() as i64;
        let tj1 = ((z1 + r + 120.0) / TILE).floor() as i64;
        for ti in ti0..=ti1 {
            for tj in tj0..=tj1 {
                let Some(f) = self.field_of(s, ti, tj) else { continue };
                let [a, b, c, d] = f.bounds();
                if c >= x0 && a <= x1 && d >= z0 && b <= z1 {
                    out.push(f);
                }
            }
        }
        out
    }

    /// fields.js invalidate: forget the tiles near a rectangle of cells
    pub fn invalidate(&mut self, i0: i64, j0: i64, i1: i64, j1: i64) {
        let m = AXIS_R as f64 * CELL + TILE;
        let c = |v: i64| v as f64 * CELL;
        for ti in ((c(i0) - m) / TILE).floor() as i64 - 1..=((c(i1) + m) / TILE).floor() as i64 + 1 {
            for tj in ((c(j0) - m) / TILE).floor() as i64 - 1..=((c(j1) + m) / TILE).floor() as i64 + 1 {
                self.cand.remove(&(ti, tj));
                self.done.remove(&(ti, tj));
            }
        }
        self.done.retain(|&(ti, tj), _| {
            let (x, z) = (ti as f64 * TILE, tj as f64 * TILE);
            !(x >= c(i0) - m - 2.0 * TILE && x <= c(i1) + m + 2.0 * TILE && z >= c(j0) - m - 2.0 * TILE && z <= c(j1) + m + 2.0 * TILE)
        });
    }
}

/// fields.js place: a field beside the road at the anchor cell, or None when it does not fit.
fn place(s: &mut Src, a: (i64, i64), next: &mut impl FnMut() -> f64, h: u32) -> Option<Field> {
    let near = s.roads_in(a.0 - AXIS_R, a.1 - AXIS_R, 2 * AXIS_R + 1, 2 * AXIS_R + 1);
    if near.len() < 10 {
        return None;
    }
    let (mut mi, mut mj) = (0.0, 0.0);
    for &(i, j) in &near {
        mi += i as f64;
        mj += j as f64;
    }
    mi /= near.len() as f64;
    mj /= near.len() as f64;
    let (mut sxx, mut szz, mut sxz) = (0.0, 0.0, 0.0);
    for &(i, j) in &near {
        let di = i as f64 - mi;
        let dj = j as f64 - mj;
        sxx += di * di;
        szz += dj * dj;
        sxz += di * dj;
    }
    let half = (sxx - szz) / 2.0;
    let lam = (sxx + szz) / 2.0 + (half * half + sxz * sxz).sqrt();
    let small = sxx + szz - lam;
    if lam <= 0.0 || small > 0.08 * lam {
        return None;
    }
    let (mut ux, mut uz) = (sxz, lam - sxx);
    if ux.abs() + uz.abs() < 1e-9 {
        ux = if sxx >= szz { 1.0 } else { 0.0 };
        uz = if sxx >= szz { 0.0 } else { 1.0 };
    }
    let (mut best, mut dir) = (-1.0, 0);
    for (k, [ax, az]) in AXES.iter().enumerate() {
        let d = (ux * ax + uz * az).abs();
        if d > best {
            best = d;
            dir = k;
        }
    }
    let [ux, uz] = AXES[dir];
    let len = 200.0 + (next() * 7.0).floor() * 50.0;
    let wid = ((len * (0.35 + 0.15 * next()) / 10.0).floor() * 10.0).max(100.0).min(200.0);
    let side = if next() < 0.5 { -1.0 } else { 1.0 };
    let crop = (next() * CROPS).floor() as i64;
    let ax = (mi + 0.5) * CELL;
    let az = (mj + 0.5) * CELL;
    let t = ((a.0 as f64 + 0.5) * CELL - ax) * ux + ((a.1 as f64 + 0.5) * CELL - az) * uz;
    let nx = -uz * side;
    let nz = ux * side;
    let off = GAP + wid / 2.0;
    let f = Field { x: ax + ux * t + nx * off, z: az + uz * t + nz * off, ux, uz, yaw: YAW[dir], len, wid, crop, pri: unit(hash3(h as i32, 99, 7)) };
    if fits(s, &f) { Some(f) } else { None }
}

/// fields.js fits: on land, gentle, dry, clear of roads, settlements and homes.
fn fits(s: &mut Src, f: &Field) -> bool {
    for &(hi, hj) in &s.sm.homes {
        let dx = hi as f64 * CELL - f.x;
        let dz = hj as f64 * CELL - f.z;
        let r = HOME_CLEAR + f.len / 2.0;
        if dx * dx + dz * dz < r * r {
            return false;
        }
    }
    let [x0, z0, x1, z1] = f.bounds();
    let i0 = (x0 / CELL).floor() as i64;
    let j0 = (z0 / CELL).floor() as i64;
    let i1 = (x1 / CELL).floor() as i64;
    let j1 = (z1 / CELL).floor() as i64;
    let sets = s.sm.settlements_in(s.t, i0, j0, i1 - i0 + 1, j1 - j0 + 1);
    for k in sets {
        let st = &s.sm.sets[k];
        let (rx0, rz0, rx1, rz1) = (st.i as f64 * CELL, st.j as f64 * CELL, (st.i + st.w) as f64 * CELL, (st.j + st.d) as f64 * CELL);
        if overlaps(rect(f), [(rx0 + rx1) / 2.0, (rz0 + rz1) / 2.0, 1.0, 0.0, rx1 - rx0, rz1 - rz0], 10.0) {
            return false;
        }
    }
    for (ri, rj) in s.roads_in(i0, j0, i1 - i0 + 1, j1 - j0 + 1) {
        if f.inside((ri as f64 + 0.5) * CELL, (rj as f64 + 0.5) * CELL, CELL) {
            return false;
        }
    }
    let nu = (f.len / 20.0).ceil();
    let nv = (f.wid / 20.0).ceil();
    for a in 0..=nu as i64 {
        for b in 0..=nv as i64 {
            let u = (a as f64 / nu - 0.5) * f.len;
            let v = (b as f64 / nv - 0.5) * f.wid;
            let i = ((f.x + f.ux * u - f.uz * v) / CELL).floor() as i64;
            let j = ((f.z + f.uz * u + f.ux * v) / CELL).floor() as i64;
            let l = s.level(i, j);
            if is_water(s.t, i, j, l, &mut s.buf) || (l - s.level(i + 1, j)).abs() > 1.0 || (l - s.level(i, j + 1)).abs() > 1.0 {
                return false;
            }
            if s.t.river_surface_near((i as f64 + 0.5) * CELL, (j as f64 + 0.5) * CELL, 2.0 * CELL).is_some() {
                return false;
            }
        }
    }
    true
}
