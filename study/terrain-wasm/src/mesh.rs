// The 3D view's node arrays (study/terrain-gen/src/meshBuild.js buildNodeArrays) and the roads they are graded to
// (settlements.js addRoad / roadCorners), with the settlements' pads (world.js padBlend). Presentation only: the same
// steps as the JavaScript, so the two engines draw the same terrain.
use crate::noise::{fbm, hash3, smoothstep, unit};

/// Math.min for two numbers that are never NaN.
#[inline]
fn js_min_f(a: f64, b: f64) -> f64 {
    if b < a { b } else { a }
}
use crate::terrain::{Lake, Terrain, CELL};
use crate::fasthash::FastMap;
use crate::route::KIND_TUNNEL;

pub const QUADS: i64 = 32;
const GRADE_SLOPE: f64 = 1.0;
const PAD_EDGE: f64 = 10.0;
const CLIFF_LEVELS: f64 = 4.0;
/// meshBuild.js MARGIN, WALL_MIN, FOOT_MIN, SCREE, SCREE_MIX
const MARGIN: i64 = 4;
const WALL_MIN: i32 = 8;
const FOOT_MIN: i32 = 6;
const SCREE: [f64; 3] = [146.0, 138.0, 124.0];
const SCREE_MIX: f64 = 0.5;
const DX: [i64; 4] = [0, 1, 0, -1];
const DZ: [i64; 4] = [-1, 0, 1, 0];

/// colors.js BIOME_COLOR, in biome.js BIOMES order (sea, shore, meadow, steppe, woodland, conifer, rock, snow, cliff).
pub const BIOME_RGB: [[f64; 3]; 9] = [
    [61.0, 107.0, 138.0],
    [214.0, 200.0, 152.0],
    [127.0, 163.0, 90.0],
    [181.0, 174.0, 104.0],
    [93.0, 134.0, 67.0],
    [69.0, 102.0, 62.0],
    [140.0, 135.0, 128.0],
    [242.0, 246.0, 251.0],
    [116.0, 109.0, 102.0],
];

/// vegetation.js FLOOR_TINT, FLOOR_COLOR
const FLOOR_TINT: [f64; 5] = [0.0, 0.15, 0.3, 0.55, 0.75];
const FLOOR_CONIFER: [f64; 3] = [50.0, 72.0, 42.0];
const FLOOR_OTHER: [f64; 3] = [62.0, 90.0, 44.0];

/// vegetation.js forestClass: the class of the forest patch noise at a point of a landscape type (BIOMES index).
pub fn forest_class(seed: i32, x: f64, z: f64, biome: usize, moist: f64) -> usize {
    let th: &[f64] = match biome {
        1 => &[0.66],
        2 => &[0.5, 0.57, 0.64, 0.74],
        3 => &[0.56, 0.68],
        4 => &[0.37, 0.43, 0.5, 0.6],
        5 => &[0.34, 0.4, 0.48, 0.58],
        6 => &[0.6],
        _ => return 0,
    };
    let f = fbm(seed.wrapping_add(91), x / 700.0, z / 700.0, 3) + 0.25 * (fbm(seed.wrapping_add(92), x / 160.0, z / 160.0, 2) - 0.5) + (moist - 0.5) * 0.2;
    let mut c = 0;
    for (q, &v) in th.iter().enumerate() {
        if f > v { c = q + 1; }
    }
    c
}

/// biome.js biomeOf, as the index into BIOMES.
pub fn biome_ix(level: f64, steep: f64, moisture: f64, snow_line: f64) -> usize {
    if level <= 0.0 {
        return 0;
    }
    if steep > CLIFF_LEVELS {
        return 8;
    }
    if level >= snow_line {
        return if steep >= 3.0 { 6 } else { 7 };
    }
    if steep >= 3.0 {
        return 6;
    }
    if level <= 2.0 {
        return 1;
    }
    if level >= 260.0 {
        return 5;
    }
    if moisture < 0.42 && level < 150.0 {
        return 3;
    }
    if moisture > 0.56 || level >= 120.0 {
        return 4;
    }
    2
}

/// The road cells of a world: level and kind (the first road to a cell sets them) and connection mask. Two layers
/// (plan 4.6): the surface (on the ground, on bridges) and under it (tunnels); roads_in and corners see the surface.
#[derive(Default)]
pub struct Roads {
    cells: FastMap<(i64, i64), (f64, u8, u8)>,
    /// the road cells per 16 × 16 chunk, in the order they were added (settlements.js roadChunks)
    chunks: FastMap<(i64, i64), Vec<(i64, i64)>>,
}

impl Roads {
    fn set(&mut self, i: i64, j: i64, level: f64, kind: u8, dir: i64) {
        let mut new = false;
        let e = self.cells.entry((i, j)).or_insert_with(|| {
            new = true;
            (level, 0, kind)
        });
        e.1 |= 1 << dir;
        if new {
            self.chunks.entry((i.div_euclid(16), j.div_euclid(16))).or_default().push((i, j));
        }
    }

    pub fn count(&self) -> usize {
        self.cells.len()
    }

    /// settlements.js roadsIn: the road cells of the surface layer in a cell rectangle (i, j, mask, level).
    pub fn roads_in(&self, i: i64, j: i64, w: i64, d: i64, out: &mut Vec<i32>) {
        out.clear();
        self.each_in(i, j, w, d, false, |ci, cj, lv, mask, _| out.extend_from_slice(&[ci as i32, cj as i32, mask as i32, lv as i32]));
    }

    /// The same with the kind (i, j, mask, level, kind); `all`: the cells under the ground (tunnels) too.
    pub fn roads_in_kind(&self, i: i64, j: i64, w: i64, d: i64, all: bool, out: &mut Vec<i32>) {
        out.clear();
        self.each_in(i, j, w, d, all, |ci, cj, lv, mask, kind| {
            out.extend_from_slice(&[ci as i32, cj as i32, mask as i32, lv as i32, kind as i32])
        });
    }

    fn each_in(&self, i: i64, j: i64, w: i64, d: i64, all: bool, mut f: impl FnMut(i64, i64, f64, u8, u8)) {
        for cx in i.div_euclid(16)..=(i + w - 1).div_euclid(16) {
            for cz in j.div_euclid(16)..=(j + d - 1).div_euclid(16) {
                let Some(list) = self.chunks.get(&(cx, cz)) else { continue };
                for &(ci, cj) in list {
                    if ci >= i && ci < i + w && cj >= j && cj < j + d {
                        let (lv, mask, kind) = self.cells[&(ci, cj)];
                        if all || kind as i64 != KIND_TUNNEL {
                            f(ci, cj, lv, mask, kind);
                        }
                    }
                }
            }
        }
    }

    /// settlements.js addRoad: path as (i, j, level, kind).
    pub fn add(&mut self, path: &[(i64, i64, f64, u8)], pa_dir: i64, pb_dir: i64) {
        let dir_of = |dx: i64, dz: i64| if dz < 0 { 0 } else if dx > 0 { 1 } else if dz > 0 { 2 } else { 3 };
        let f = path[0];
        self.set(f.0, f.1, f.2, f.3, (pa_dir + 2) % 4);
        let l = path[path.len() - 1];
        self.set(l.0, l.1, l.2, l.3, (pb_dir + 2) % 4);
        for k in 0..path.len() - 1 {
            let (a, b) = (path[k], path[k + 1]);
            let d = dir_of(b.0 - a.0, b.1 - a.1);
            self.set(a.0, a.1, a.2, a.3, d);
            self.set(b.0, b.1, b.2, b.3, (d + 2) % 4);
        }
    }

    pub fn is_empty(&self) -> bool {
        self.cells.is_empty()
    }

    /// settlements.js roadCorners: NW, NE, SW, SE; None without a road on the surface there (a tunnel cell).
    pub fn corners(&self, i: i64, j: i64) -> Option<[f64; 4]> {
        let &(lv, mask, kind) = self.cells.get(&(i, j))?;
        if kind as i64 == KIND_TUNNEL {
            return None;
        }
        let side = |dir: usize| -> Option<f64> {
            if mask & (1 << dir) != 0 { self.cells.get(&(i + DX[dir], j + DZ[dir])).map(|c| c.0) } else { None }
        };
        let (n, e, so, w) = (side(0), side(1), side(2), side(3));
        let avg = |p: Option<f64>, q: Option<f64>| {
            let (mut sum, mut k) = (lv, 1.0);
            if let Some(p) = p {
                sum += p;
                k += 1.0;
            }
            if let Some(q) = q {
                sum += q;
                k += 1.0;
            }
            sum / k
        };
        Some([avg(n, w), avg(n, e), avg(so, w), avg(so, e)])
    }

    /// meshBuild.js gradeAt.
    fn grade(&self, x: f64, z: f64, mut y: f64, wet: bool) -> f64 {
        let i = (x / CELL).floor() as i64;
        let j = (z / CELL).floor() as i64;
        let (mut hi, mut lo) = (f64::INFINITY, f64::NEG_INFINITY);
        for a in i - 2..=i + 1 {
            for b in j - 2..=j + 1 {
                let Some(q) = self.corners(a, b) else { continue };
                let dx = (a as f64 * CELL - x).max(0.0).max(x - (a + 1) as f64 * CELL);
                let dz = (b as f64 * CELL - z).max(0.0).max(z - (b + 1) as f64 * CELL);
                let d = (dx * dx + dz * dz).sqrt();
                hi = hi.min(q[0].min(q[1]).min(q[2]).min(q[3]) - 0.15 + d * GRADE_SLOPE);
                lo = lo.max(q[0].max(q[1]).max(q[2]).max(q[3]) - 0.6 - d * GRADE_SLOPE);
            }
        }
        if lo > y && !wet {
            y = lo;
        }
        if hi < y {
            y = hi;
        }
        y
    }
}

/// A settlement's pad: i, j, w, d (cells), its level; sorted by id (the first one wins a tie, as world.js).
#[derive(Clone, Copy)]
pub struct Pad {
    pub i: f64,
    pub j: f64,
    pub w: f64,
    pub d: f64,
    pub pad: f64,
}

/// world.js padBlend.
pub fn pad_blend(x: f64, z: f64, h: f64, pads: &[Pad]) -> f64 {
    let edge = PAD_EDGE * CELL;
    let (mut out, mut best_w) = (h, 1.0);
    for s in pads {
        let (x0, z0, x1, z1) = (s.i * CELL, s.j * CELL, (s.i + s.w) * CELL, (s.j + s.d) * CELL);
        let dx = (x0 - x).max(0.0).max(x - x1);
        let dz = (z0 - z).max(0.0).max(z - z1);
        let d = (dx * dx + dz * dz).sqrt();
        if d >= edge {
            continue;
        }
        let w = smoothstep(0.0, edge, d);
        if w < best_w {
            best_w = w;
            out = s.pad + (h - s.pad) * w;
        }
    }
    out
}

pub fn lake_at(t: &mut Terrain, x: f64, z: f64, buf: &mut Vec<Lake>) -> Option<Lake> {
    t.lakes_near(x, z, buf);
    buf.iter().find(|l| t.lake_s(l, x, z) < 1.0).copied()
}

/// meshBuild.js cliffMarks: the cliff, wall, foot and rock marks of the corners -3..n+3 (n + 7 per row).
fn cliff_marks(raw: &[f32], nn: i64, n: i64, step: i64) -> (Vec<u8>, Vec<u8>, Vec<u8>, Vec<f32>) {
    let w = n + 7;
    let lv = |a: i64, b: i64| (raw[((b + MARGIN) * nn + (a + MARGIN)) as usize] as f64 + 0.5).floor();
    let mut cliff = vec![0u8; (w * w) as usize];
    let mut wall = vec![0u8; (w * w) as usize];
    let mut foot = vec![0u8; (w * w) as usize];
    let mut rock = vec![0f32; (w * w) as usize];
    for b in -3..=n + 3 {
        for a in -3..=n + 3 {
            let l = lv(a, b);
            let s = (lv(a + 1, b) - l).abs().max((lv(a - 1, b) - l).abs()).max((lv(a, b + 1) - l).abs()).max((lv(a, b - 1) - l).abs()) / step as f64;
            if s > CLIFF_LEVELS {
                cliff[((b + 3) * w + (a + 3)) as usize] = 1;
            }
        }
    }
    for b in -1..=n + 1 {
        for a in -1..=n + 1 {
            let m = (b + 3) * w + (a + 3);
            let l = lv(a, b);
            let mut cnt = 0;
            let mut above = false;
            for db in -2..=2 {
                for da in -2..=2 {
                    if cliff[(m + db * w + da) as usize] == 0 {
                        continue;
                    }
                    cnt += 1;
                    if lv(a + da, b + db) >= l + 3.0 {
                        above = true;
                    }
                }
            }
            if cliff[m as usize] != 0 {
                wall[m as usize] = (cnt >= WALL_MIN) as u8;
            } else {
                foot[m as usize] = (cnt >= FOOT_MIN && above) as u8;
            }
        }
    }
    for b in 0..=n {
        for a in 0..=n {
            let m = (b + 3) * w + (a + 3);
            if wall[m as usize] != 0 {
                rock[m as usize] = 1.0;
                continue;
            }
            for db in -1..=1 {
                for da in -1..=1 {
                    if wall[(m + db * w + da) as usize] != 0 {
                        rock[m as usize] = 0.5;
                    }
                }
            }
        }
    }
    (cliff, wall, foot, rock)
}

/// pos, nor, col, rock of a node (meshBuild.js buildNodeArrays), one after the other in `out`.
pub fn node_arrays(t: &mut Terrain, roads: &Roads, pads: &[Pad], i0: i64, j0: i64, cells: i64, out: &mut Vec<f32>) {
    let step = cells / QUADS;
    let n = QUADS;
    let nn = n + 1 + 2 * MARGIN;
    let span = (step as f64) * CELL;
    let mut raw = vec![0f32; (nn * nn) as usize];
    for b in 0..nn {
        for a in 0..nn {
            let x = ((i0 + (a - MARGIN) * step) as f64) * CELL;
            let z = ((j0 + (b - MARGIN) * step) as f64) * CELL;
            let h = if step <= 4 { t.raw_at(x, z) } else { t.raw_approx(x, z) };
            raw[(b * nn + a) as usize] = pad_blend(x, z, h, pads) as f32;
        }
    }
    let lv = |raw: &[f32], idx: i64| (raw[idx as usize] as f64 + 0.5).floor();
    let v_n = (n + 1) * (n + 1);
    let s_n = 4 * (n + 1);
    let total = ((v_n + s_n) * 3) as usize;
    let (cliff, wall, foot, rock_m) = cliff_marks(&raw, nn, n, step);
    out.clear();
    out.resize(total * 3 + (v_n + s_n) as usize, 0.0);
    let (pos, rest) = out.split_at_mut(total);
    let (nor, rest) = rest.split_at_mut(total);
    let (col, rock) = rest.split_at_mut(total);
    let lakes_here = t.lakes_in(i0 as f64 * CELL, j0 as f64 * CELL, (i0 + cells) as f64 * CELL, (j0 + cells) as f64 * CELL);
    let rivers_here = t.any_river_in(i0 as f64 * CELL, j0 as f64 * CELL, (i0 + cells) as f64 * CELL, (j0 + cells) as f64 * CELL);
    let graded = step <= 2 && !roads.is_empty();
    let mut buf = Vec::new();
    let seed = t.seed;
    for b in 0..=n {
        for a in 0..=n {
            let idx = (b + MARGIN) * nn + (a + MARGIN);
            let v = (b * (n + 1) + a) as usize;
            let level = lv(&raw, idx);
            let (x, z) = (((i0 + a * step) as f64) * CELL, ((j0 + b * step) as f64) * CELL);
            let lake = if lakes_here.is_empty() { None } else { lake_at(t, x, z, &mut buf) };
            let rs = if rivers_here && level > 0.0 { t.river_surface_at(x, z) } else { None };
            let in_lake = matches!(lake, Some(l) if level < l.surface) || matches!(rs, Some(s) if level < s);
            let mut y = if level > 0.0 { if in_lake { level - 1.5 } else { level } } else { level - 2.5 };
            if step >= 2 && rivers_here && level > 0.0 {
                if let Some(s) = t.river_surface_near(x, z, js_min_f((step as f64) * CELL * 0.75, 40.0)) {
                    if y > s - 1.5 {
                        y = s - 1.5;
                    }
                }
            }
            if graded {
                y = roads.grade(x, z, y, matches!(rs, Some(s) if level < s));
            }
            pos[v * 3] = (a as f64 * span) as f32;
            pos[v * 3 + 1] = y as f32;
            pos[v * 3 + 2] = (b as f64 * span) as f32;
            let r = |k: i64| raw[k as usize] as f64;
            let hx = (r(idx + 1) - r(idx - 1)) / (2.0 * span);
            let hz = (r(idx + nn) - r(idx - nn)) / (2.0 * span);
            let il = 1.0 / (hx * hx + 1.0 + hz * hz).sqrt();
            nor[v * 3] = (-hx * il) as f32;
            nor[v * 3 + 1] = il as f32;
            nor[v * 3 + 2] = (-hz * il) as f32;
            let mut steep = (lv(&raw, idx + 1) - level).abs().max((lv(&raw, idx - 1) - level).abs())
                .max((lv(&raw, idx + nn) - level).abs()).max((lv(&raw, idx - nn) - level).abs()) / step as f64;
            // a cliff fragment is drawn as the steep rocky slope around it
            let m = ((b + 3) * (n + 7) + (a + 3)) as usize;
            if cliff[m] != 0 && wall[m] == 0 {
                steep = CLIFF_LEVELS;
            }
            let (gi, gj) = (i0 + a * step, j0 + b * step);
            let moisture = fbm(seed.wrapping_add(51), gi as f64 * CELL / 5200.0, gj as f64 * CELL / 5200.0, 3);
            let bi = biome_ix(if in_lake { 0.0 } else { level }, steep, moisture, f64::INFINITY);
            let c = BIOME_RGB[bi];
            let k = (0.93 + 0.12 * unit(hash3(seed, gi as i32, gj as i32))) / 255.0;
            // the forest floor under the vegetation (vegetation.js forestClass)
            let ft = FLOOR_TINT[forest_class(seed, gi as f64 * CELL, gj as f64 * CELL, bi, moisture)];
            let fc = if bi == 5 { FLOOR_CONIFER } else { FLOOR_OTHER };
            let mut rgb = [c[0] + (fc[0] - c[0]) * ft, c[1] + (fc[1] - c[1]) * ft, c[2] + (fc[2] - c[2]) * ft];
            // scree at the foot of a wall
            if foot[m] != 0 && !in_lake && level > 0.0 {
                for q in 0..3 {
                    rgb[q] += (SCREE[q] - rgb[q]) * SCREE_MIX;
                }
            }
            col[v * 3] = (rgb[0] * k) as f32;
            col[v * 3 + 1] = (rgb[1] * k) as f32;
            col[v * 3 + 2] = (rgb[2] * k) as f32;
            rock[v] = if in_lake { 0.0 } else { rock_m[m] };
        }
    }
    // the skirts: every edge vertex again, lowered
    let mut edges = Vec::with_capacity(s_n as usize);
    for a in 0..=n { edges.push(a); }
    for a in 0..=n { edges.push(n * (n + 1) + a); }
    for b in 0..=n { edges.push(b * (n + 1)); }
    for b in 0..=n { edges.push(b * (n + 1) + n); }
    let drop = 8.0 + span * 2.0;
    for (e, &src) in edges.iter().enumerate() {
        let v = (v_n as usize + e) * 3;
        let s = src as usize * 3;
        pos[v] = pos[s];
        pos[v + 1] = (pos[s + 1] as f64 - drop) as f32;
        pos[v + 2] = pos[s + 2];
        for q in 0..3 {
            nor[v + q] = nor[s + q];
            col[v + q] = col[s + q];
        }
        rock[v_n as usize + e] = rock[src as usize];
    }
}
