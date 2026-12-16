//! Rivers (terrain-gen/src/gen/rivers.js, plans/map-generation-plan.md 4.2 method A): the same drainage, sources,
//! surfaces, polylines and carving, with the same operations in the same order (the same bits).
use crate::noise::{hash3, unit, Rng};
use crate::fasthash::FastMap;

pub const RIVER_G: f64 = 100.0;
pub const RIVER_MARGIN: f64 = 8000.0;
const SOURCE_CELL: f64 = 3000.0;
const JITTER: f64 = 35.0;
pub const RIVER_BANK: f64 = 2.5;
const MIN_WATER: f64 = 7.5;
pub const MAX_WATER: f64 = 160.0;
const WIDEN: f64 = 0.006;
const LEVEE: f64 = 10.0;
const LEVEE_FALL: f64 = 0.4;
const VALLEY_SLOPE: f64 = 0.8;
pub const RIVER_REACH: f64 = 150.0;
const TILE: f64 = 200.0;
const HOME_CLEAR: f64 = 150.0;
pub const STRIDE: usize = 4;
const NB: [[i64; 2]; 8] = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
const MAX_NEAR: usize = 64;

/// A smoothed polyline: per point x, z, surface (float), half water width.
pub struct River {
    pub pts: Vec<f64>,
    pub x0: f64,
    pub z0: f64,
    pub x1: f64,
    pub z1: f64,
}

pub struct Rivers {
    pub rivers: Vec<River>,
    tiles: FastMap<(i64, i64), Vec<Seg>>,
}

/// A river piece of a tile's list, with what nearest() reads of it next to each other: its start, its vector and
/// squared length, the surface and the half width at its start and their change along it (the same differences
/// nearest() took from the polyline, so the same bits).
#[derive(Clone, Copy)]
struct Seg {
    id: i32,
    ax: f64,
    az: f64,
    vx: f64,
    vz: f64,
    len2: f64,
    s: f64,
    ds: f64,
    w: f64,
    dw: f64,
}

/// The playing-area box and the inputs of the build.
pub struct Domain {
    pub x0: f64,
    pub z0: f64,
    pub x1: f64,
    pub z1: f64,
}

/// Builds the rivers; `sample` gives the height before the lakes and the metres to the nearest home at a point.
pub fn build(
    seed: i32,
    chance: f64,
    source_min: f64,
    clear: f64,
    area: &Domain,
    sample: &mut dyn FnMut(f64, f64) -> (f64, f64),
) -> Rivers {
    let g = RIVER_G;
    let gi0 = ((area.x0 - RIVER_MARGIN) / g).floor() as i64;
    let gj0 = ((area.z0 - RIVER_MARGIN) / g).floor() as i64;
    let w = ((area.x1 + RIVER_MARGIN) / g).floor() as i64 - gi0 + 1;
    let d = ((area.z1 + RIVER_MARGIN) / g).floor() as i64 - gj0 + 1;
    let n_all = (w * d) as usize;
    let mut hgt = vec![0.0f64; n_all];
    let mut blocked = vec![false; n_all];
    let clear = clear + HOME_CLEAR;
    for a in 0..w {
        for b in 0..d {
            let x = (gi0 + a) as f64 * g;
            let z = (gj0 + b) as f64 * g;
            let n = (a * d + b) as usize;
            let (gh, hd) = sample(x, z);
            hgt[n] = gh;
            if hd < clear {
                blocked[n] = true;
            }
        }
    }
    let mut down = vec![-1i64; n_all];
    let mut seen = vec![false; n_all];
    let mut sea = vec![false; n_all];
    let mut order: Vec<usize> = Vec::with_capacity(n_all);
    let mut heap = FloodHeap::new(n_all);
    for a in 0..w {
        for b in 0..d {
            let n = (a * d + b) as usize;
            if blocked[n] {
                continue;
            }
            let wet = hgt[n] <= 0.0;
            if wet || a == 0 || b == 0 || a == w - 1 || b == d - 1 {
                seen[n] = true;
                sea[n] = wet;
                heap.push(hgt[n], n as i32);
            }
        }
    }
    while heap.size > 0 {
        let k = heap.top_key();
        let n = heap.pop() as usize;
        order.push(n);
        let a = n as i64 / d;
        let b = n as i64 - a * d;
        for nb in NB.iter() {
            let na = a + nb[0];
            let nbb = b + nb[1];
            if na < 0 || nbb < 0 || na >= w || nbb >= d {
                continue;
            }
            let m = (na * d + nbb) as usize;
            if seen[m] || blocked[m] {
                continue;
            }
            seen[m] = true;
            down[m] = n as i64;
            sea[m] = sea[n];
            heap.push(if hgt[m] > k { hgt[m] } else { k }, m as i32);
        }
    }
    let mut cnt = vec![0i32; n_all];
    let mut traces: Vec<Vec<usize>> = Vec::new();
    let cx0 = ((gi0 as f64 * g) / SOURCE_CELL).floor() as i64;
    let cx1 = (((gi0 + w - 1) as f64 * g) / SOURCE_CELL).floor() as i64;
    let cz0 = ((gj0 as f64 * g) / SOURCE_CELL).floor() as i64;
    let cz1 = (((gj0 + d - 1) as f64 * g) / SOURCE_CELL).floor() as i64;
    for cx in cx0..=cx1 {
        for cz in cz0..=cz1 {
            let mut r = Rng::new(hash3(seed ^ 0x51ce, cx as i32, cz as i32));
            if r.next() >= chance {
                continue;
            }
            let mut best: i64 = -1;
            let mut bh = f64::NEG_INFINITY;
            let a0 = 0.max(((cx as f64 * SOURCE_CELL) / g).ceil() as i64 - gi0);
            let a1 = w.min((((cx + 1) as f64 * SOURCE_CELL) / g).ceil() as i64 - gi0);
            let b0 = 0.max(((cz as f64 * SOURCE_CELL) / g).ceil() as i64 - gj0);
            let b1 = d.min((((cz + 1) as f64 * SOURCE_CELL) / g).ceil() as i64 - gj0);
            for a in a0..a1 {
                for b in b0..b1 {
                    let n = (a * d + b) as usize;
                    if seen[n] && sea[n] && hgt[n] >= source_min && hgt[n] > bh {
                        best = n as i64;
                        bh = hgt[n];
                    }
                }
            }
            if best < 0 {
                continue;
            }
            let mut path = Vec::new();
            let mut n = best;
            while n >= 0 {
                let u = n as usize;
                path.push(u);
                cnt[u] += 1;
                if hgt[u] <= 0.0 {
                    break;
                }
                n = down[u];
            }
            traces.push(path);
        }
    }
    let mut len = vec![0.0f64; n_all];
    for &n in order.iter().rev() {
        let m = down[n];
        if cnt[n] == 0 || m < 0 {
            continue;
        }
        let m = m as usize;
        let (na, ma) = (n as i64 / d, m as i64 / d);
        let diag = na != ma && n as i64 - na * d != m as i64 - ma * d;
        let v = len[n] + if diag { g * 1.4142135623730951 } else { g };
        if v > len[m] {
            len[m] = v;
        }
    }
    let mut surf = vec![0.0f64; n_all];
    for n in 0..n_all {
        if cnt[n] != 0 {
            let v = (hgt[n] - 2.0).floor();
            surf[n] = if v > 0.0 { v } else { 0.0 };
        }
    }
    for &n in order.iter().rev() {
        let m = down[n];
        if cnt[n] != 0 && m >= 0 {
            let m = m as usize;
            if cnt[m] != 0 && surf[n] < surf[m] {
                surf[m] = surf[n];
            }
        }
    }
    let mut used = vec![false; n_all];
    let mut rivers: Vec<River> = Vec::new();
    for path in &traces {
        let mut nodes: Vec<usize> = Vec::new();
        for &n in path {
            nodes.push(n);
            if used[n] {
                if down[n] >= 0 {
                    nodes.push(down[n] as usize);
                }
                break;
            }
            used[n] = true;
        }
        if nodes.len() < 2 {
            continue;
        }
        let mut pts = vec![0.0f64; nodes.len() * STRIDE];
        for (k, &n) in nodes.iter().enumerate() {
            let a = n as i64 / d;
            let b = n as i64 - a * d;
            let gi = gi0 + a;
            let gj = gj0 + b;
            pts[k * STRIDE] = gi as f64 * g + (unit(hash3(seed ^ 0x71e, gi as i32, gj as i32)) - 0.5) * 2.0 * JITTER;
            pts[k * STRIDE + 1] = gj as f64 * g + (unit(hash3(seed ^ 0x72e, gi as i32, gj as i32)) - 0.5) * 2.0 * JITTER;
            pts[k * STRIDE + 2] = surf[n];
            let ww = MIN_WATER + len[n] * WIDEN + 3.0 * (cnt[n] - 1) as f64;
            pts[k * STRIDE + 3] = (if ww < MAX_WATER { ww } else { MAX_WATER }) / 2.0;
        }
        for _ in 0..3 {
            pts = chaikin(&pts);
        }
        let (mut x0, mut z0, mut x1, mut z1) = (f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY);
        let mut k = 0;
        while k < pts.len() {
            if pts[k] < x0 {
                x0 = pts[k];
            }
            if pts[k] > x1 {
                x1 = pts[k];
            }
            if pts[k + 1] < z0 {
                z0 = pts[k + 1];
            }
            if pts[k + 1] > z1 {
                z1 = pts[k + 1];
            }
            k += STRIDE;
        }
        rivers.push(River { pts, x0, z0, x1, z1 });
    }
    let mut tiles: FastMap<(i64, i64), Vec<Seg>> = FastMap::default();
    for (id, rv) in rivers.iter().enumerate() {
        let p = &rv.pts;
        let n = p.len() / STRIDE;
        for k in 0..n.saturating_sub(1) {
            let o = k * STRIDE;
            let q = o + STRIDE;
            let reach = (if p[o + 3] > p[q + 3] { p[o + 3] } else { p[q + 3] }) + RIVER_BANK + RIVER_REACH;
            let tx0 = (((if p[o] < p[q] { p[o] } else { p[q] }) - reach) / TILE).floor() as i64;
            let tx1 = (((if p[o] > p[q] { p[o] } else { p[q] }) + reach) / TILE).floor() as i64;
            let tz0 = (((if p[o + 1] < p[q + 1] { p[o + 1] } else { p[q + 1] }) - reach) / TILE).floor() as i64;
            let tz1 = (((if p[o + 1] > p[q + 1] { p[o + 1] } else { p[q + 1] }) + reach) / TILE).floor() as i64;
            for tx in tx0..=tx1 {
                for tz in tz0..=tz1 {
                    let (vx, vz) = (p[q] - p[o], p[q + 1] - p[o + 1]);
                    tiles.entry((tx, tz)).or_default().push(Seg {
                        id: id as i32,
                        ax: p[o],
                        az: p[o + 1],
                        vx,
                        vz,
                        len2: vx * vx + vz * vz,
                        s: p[o + 2],
                        ds: p[q + 2] - p[o + 2],
                        w: p[o + 3],
                        dw: p[q + 3] - p[o + 3],
                    });
                }
            }
        }
    }
    Rivers { rivers, tiles }
}

impl Rivers {
    /// The nearest piece of every river near a point into `near`: distance, surface, half width; returns how many.
    fn nearest(&self, x: f64, z: f64, near: &mut [[f64; 3]; MAX_NEAR]) -> usize {
        let list = match self.tiles.get(&((x / TILE).floor() as i64, (z / TILE).floor() as i64)) {
            Some(l) => l,
            None => return 0,
        };
        let mut count = 0;
        let mut cur: i32 = -1;
        let (mut bd, mut bs, mut bw) = (f64::INFINITY, 0.0, 0.0);
        let mut e = 0;
        loop {
            let id = if e < list.len() { list[e].id } else { -2 };
            if id != cur {
                if cur >= 0 && count < MAX_NEAR {
                    near[count] = [bd.sqrt(), bs, bw];
                    count += 1;
                }
                cur = id;
                bd = f64::INFINITY;
                if id < 0 {
                    break;
                }
            }
            let sg = &list[e];
            let (vx, vz, len2) = (sg.vx, sg.vz, sg.len2);
            let mut t = if len2 > 0.0 { ((x - sg.ax) * vx + (z - sg.az) * vz) / len2 } else { 0.0 };
            t = if t < 0.0 { 0.0 } else if t > 1.0 { 1.0 } else { t };
            let dx = sg.ax + vx * t - x;
            let dz = sg.az + vz * t - z;
            let d2 = dx * dx + dz * dz;
            if d2 < bd {
                bd = d2;
                bs = sg.s + sg.ds * t;
                bw = sg.w + sg.dw * t;
            }
            e += 1;
        }
        count
    }

    /// rivers.js carve.
    pub fn carve(&self, x: f64, z: f64, mut h: f64) -> f64 {
        let mut near = [[0.0; 3]; MAX_NEAR];
        let n = self.nearest(x, z, &mut near);
        if n == 0 {
            return h;
        }
        let (mut wet, mut cap, mut floor) = (f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY);
        for e in near.iter().take(n) {
            let (d, s, hw) = (e[0], e[1].floor(), e[2]);
            if d < hw {
                let u = d / hw;
                let bed = s - 1.0 - 1.5 * (1.0 - u * u);
                if bed < wet {
                    wet = bed;
                }
                continue;
            }
            let out = d - hw - RIVER_BANK;
            if out >= RIVER_REACH {
                continue;
            }
            let c = s + 1.0 + if out > 0.0 { out * VALLEY_SLOPE } else { 0.0 };
            if c < cap {
                cap = c;
            }
            if s > 1.0 {
                let f = s + 1.0 - if out > LEVEE { (out - LEVEE) * LEVEE_FALL } else { 0.0 };
                if f > floor {
                    floor = f;
                }
            }
        }
        if wet < f64::INFINITY {
            return if h < wet { h } else { wet };
        }
        if h > cap {
            h = cap;
        }
        if h < floor {
            h = floor;
        }
        h
    }

    /// rivers.js surfaceAt (None: not in a river's water).
    pub fn surface_at(&self, x: f64, z: f64) -> Option<f64> {
        let mut near = [[0.0; 3]; MAX_NEAR];
        let n = self.nearest(x, z, &mut near);
        let mut s = f64::NEG_INFINITY;
        for e in near.iter().take(n) {
            if e[0] < e[2] {
                let v = e[1].floor();
                if v > s {
                    s = v;
                }
            }
        }
        if s == f64::NEG_INFINITY {
            None
        } else {
            Some(s)
        }
    }

    /// rivers.js surfaceNear.
    pub fn surface_near(&self, x: f64, z: f64, extra: f64) -> Option<f64> {
        let mut near = [[0.0; 3]; MAX_NEAR];
        let n = self.nearest(x, z, &mut near);
        let mut s = f64::NEG_INFINITY;
        for e in near.iter().take(n) {
            if e[0] < e[2] + extra {
                let v = e[1].floor();
                if v > s {
                    s = v;
                }
            }
        }
        if s == f64::NEG_INFINITY {
            None
        } else {
            Some(s)
        }
    }

    /// rivers.js within.
    pub fn within(&self, x: f64, z: f64, r: f64) -> bool {
        for rv in &self.rivers {
            if x < rv.x0 - r - 20.0 || x > rv.x1 + r + 20.0 || z < rv.z0 - r - 20.0 || z > rv.z1 + r + 20.0 {
                continue;
            }
            let p = &rv.pts;
            let mut k = 0;
            while k < p.len() {
                let dx = p[k] - x;
                let dz = p[k + 1] - z;
                let rr = r + p[k + 3] + RIVER_BANK;
                if dx * dx + dz * dz < rr * rr {
                    return true;
                }
                k += STRIDE;
            }
        }
        false
    }

    /// rivers.js riversIn: the ids of the rivers whose reach touches a box.
    pub fn rivers_in(&self, x0: f64, z0: f64, x1: f64, z1: f64) -> Vec<usize> {
        let r = MAX_WATER / 2.0 + RIVER_BANK + RIVER_REACH;
        (0..self.rivers.len())
            .filter(|&k| {
                let v = &self.rivers[k];
                v.x0 - r < x1 && v.x1 + r > x0 && v.z0 - r < z1 && v.z1 + r > z0
            })
            .collect()
    }
}

fn chaikin(p: &[f64]) -> Vec<f64> {
    let n = p.len() / STRIDE;
    let mut out = vec![0.0f64; (2 * (n - 1) + 2) * STRIDE];
    out[..STRIDE].copy_from_slice(&p[..STRIDE]);
    let mut w = STRIDE;
    for k in 0..n - 1 {
        let o = k * STRIDE;
        let q = o + STRIDE;
        for c in 0..STRIDE {
            out[w + c] = p[o + c] * 0.75 + p[q + c] * 0.25;
        }
        w += STRIDE;
        for c in 0..STRIDE {
            out[w + c] = p[o + c] * 0.25 + p[q + c] * 0.75;
        }
        w += STRIDE;
    }
    out[w..w + STRIDE].copy_from_slice(&p[(n - 1) * STRIDE..n * STRIDE]);
    out
}

/// rivers.js FloodHeap: a min-heap by key, ties by the smaller id.
struct FloodHeap {
    keys: Vec<f64>,
    ids: Vec<i32>,
    size: usize,
}

impl FloodHeap {
    fn new(cap: usize) -> FloodHeap {
        FloodHeap { keys: vec![0.0; cap], ids: vec![0; cap], size: 0 }
    }
    #[inline]
    fn less(&self, i: usize, j: usize) -> bool {
        let (a, b) = (self.keys[i], self.keys[j]);
        a < b || (a == b && self.ids[i] < self.ids[j])
    }
    #[inline]
    fn swap(&mut self, i: usize, j: usize) {
        self.keys.swap(i, j);
        self.ids.swap(i, j);
    }
    fn push(&mut self, key: f64, id: i32) {
        let mut i = self.size;
        self.size += 1;
        self.keys[i] = key;
        self.ids[i] = id;
        while i > 0 {
            let p = (i - 1) >> 1;
            if !self.less(i, p) {
                break;
            }
            self.swap(i, p);
            i = p;
        }
    }
    fn top_key(&self) -> f64 {
        self.keys[0]
    }
    fn pop(&mut self) -> i32 {
        let top = self.ids[0];
        self.size -= 1;
        if self.size > 0 {
            self.keys[0] = self.keys[self.size];
            self.ids[0] = self.ids[self.size];
            let mut i = 0;
            loop {
                let l = 2 * i + 1;
                let r = l + 1;
                let mut m = i;
                if l < self.size && self.less(l, m) {
                    m = l;
                }
                if r < self.size && self.less(r, m) {
                    m = r;
                }
                if m == i {
                    break;
                }
                self.swap(i, m);
                i = m;
            }
        }
        top
    }
}
