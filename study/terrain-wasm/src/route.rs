// The road A* of study/terrain-gen/src/gen/settlements.js (SettlementMap.route, after grid()), operation for
// operation, so it finds the same road: the same state ids, the same heap order (smaller f first, ties to the larger
// g), the same g storage (f32 in the dense arrays, f64 otherwise), the same costs.
use crate::terrain::{Terrain, CELL};
use std::collections::HashMap;

const DX: [i64; 4] = [0, 1, 0, -1];
const DZ: [i64; 4] = [-1, 0, 1, 0];
/// settlements.js BRIDGE_MAX, BRIDGE_COST, BRIDGE_CLEAR, RAMP_MAX: a bridge over the river cells (wall 2), straight,
/// with its ramps, high enough for the ships.
pub const BRIDGE_MAX: i64 = 60;
pub const BRIDGE_COST: f64 = 6.0;
pub const BRIDGE_CLEAR: i64 = 7;
pub const RAMP_MAX: i64 = 12;
const NONE: i64 = 32767;

pub struct Params {
    pub i0: i64,
    pub j0: i64,
    pub w: i64,
    pub d: i64,
    pub pai: i64,
    pub paj: i64,
    pub padir: i64,
    pub pbi: i64,
    pub pbj: i64,
    pub run: i64,
    pub cut: i64,
    pub no_dir: bool,
    pub max_expanded: i64,
    pub near: i64,
    pub slope_cost: f64,
    pub turn_cost: f64,
    pub earth_cost: f64,
    pub h_weight: f64,
}

/// Min-heap as settlements.js Heap.
struct Heap {
    ids: Vec<i64>,
    f: Vec<f64>,
    g: Vec<f64>,
}

impl Heap {
    fn push(&mut self, id: i64, f: f64, g: f64) {
        self.ids.push(id);
        self.f.push(f);
        self.g.push(g);
        let mut k = self.ids.len() - 1;
        while k > 0 {
            let p = (k - 1) >> 1;
            if !(f < self.f[p] || (f == self.f[p] && g > self.g[p])) {
                break;
            }
            self.ids[k] = self.ids[p];
            self.f[k] = self.f[p];
            self.g[k] = self.g[p];
            k = p;
        }
        self.ids[k] = id;
        self.f[k] = f;
        self.g[k] = g;
    }
    fn pop(&mut self) -> i64 {
        let top = self.ids[0];
        let n = self.ids.len() - 1;
        let id = self.ids[n];
        let f = self.f[n];
        let g = self.g[n];
        self.ids.pop();
        self.f.pop();
        self.g.pop();
        if n == 0 {
            return top;
        }
        let mut k = 0;
        loop {
            let l = 2 * k + 1;
            if l >= n {
                break;
            }
            let mut m = l;
            let r = l + 1;
            if r < n && (self.f[r] < self.f[l] || (self.f[r] == self.f[l] && self.g[r] > self.g[l])) {
                m = r;
            }
            if !(self.f[m] < f || (self.f[m] == f && self.g[m] > g)) {
                break;
            }
            self.ids[k] = self.ids[m];
            self.f[k] = self.f[m];
            self.g[k] = self.g[m];
            k = m;
        }
        self.ids[k] = id;
        self.f[k] = f;
        self.g[k] = g;
        top
    }
}

/// The dense arrays of the searches, kept between them: a state's g and parent count only when its stamp is the
/// search's generation, so a search does not have to fill millions of entries first (the same values as the JS's
/// fresh Float32Array of Infinity and Int32Array of -1).
struct Dense {
    g: Vec<f32>,
    p: Vec<i32>,
    stamp: Vec<u32>,
    gen: u32,
}

thread_local! {
    static POOL: std::cell::RefCell<Option<Dense>> = const { std::cell::RefCell::new(None) };
}

impl Dense {
    fn take(n: usize) -> Dense {
        let mut d = POOL.with(|p| p.borrow_mut().take()).unwrap_or(Dense { g: Vec::new(), p: Vec::new(), stamp: Vec::new(), gen: 0 });
        if d.g.len() < n {
            d.g.resize(n, 0.0);
            d.p.resize(n, 0);
            d.stamp.resize(n, 0);
        }
        d.gen = d.gen.wrapping_add(1);
        if d.gen == 0 {
            d.stamp.iter_mut().for_each(|s| *s = 0);
            d.gen = 1;
        }
        d
    }
}

enum Store {
    Dense(Dense),
    Sparse { g: HashMap<i64, f64>, p: HashMap<i64, i64> },
}

impl Drop for Store {
    fn drop(&mut self) {
        if let Store::Dense(d) = self {
            let d = std::mem::replace(d, Dense { g: Vec::new(), p: Vec::new(), stamp: Vec::new(), gen: 0 });
            POOL.with(|p| *p.borrow_mut() = Some(d));
        }
    }
}

impl Store {
    #[inline]
    fn get_g(&self, s: i64) -> f64 {
        match self {
            Store::Dense(d) => if d.stamp[s as usize] == d.gen { d.g[s as usize] as f64 } else { f64::INFINITY },
            Store::Sparse { g, .. } => *g.get(&s).unwrap_or(&f64::INFINITY),
        }
    }
    #[inline]
    fn set(&mut self, s: i64, v: f64, par: i64) {
        match self {
            Store::Dense(d) => {
                d.g[s as usize] = v as f32;
                d.p[s as usize] = par as i32;
                d.stamp[s as usize] = d.gen;
            }
            Store::Sparse { g, p } => {
                g.insert(s, v);
                p.insert(s, par);
            }
        }
    }
    #[inline]
    fn get_p(&self, s: i64) -> i64 {
        match self {
            Store::Dense(d) => if d.stamp[s as usize] == d.gen { d.p[s as usize] as i64 } else { -1 },
            Store::Sparse { p, .. } => *p.get(&s).unwrap_or(&-1),
        }
    }
}

/// The road as (local cell index, level) pairs from pa to pb, or None (not found within max_expanded).
/// `l`: the (W + 1) × (D + 1) corner levels, `centre` / `wall`: per cell (W × D), row by row as grid() builds them.
/// `wtop`: the water surface level of the river cells (wall 2).
pub fn route(p: &Params, l: &[i16], centre: &[i16], wall: &[u8], wtop: &[i16]) -> Option<Vec<(i64, i64)>> {
    let (w, d) = (p.w, p.d);
    let dirs: i64 = if p.no_dir { 1 } else { 4 };
    let corner = |a: i64, b: i64, q: i64| l[((a + (q & 1)) * (d + 1) + b + (q >> 1)) as usize] as i64;
    let rr = p.run.max(1);
    let o_n = 2 * p.cut + 1;
    let n = w * d * dirs * rr * o_n;
    if n as f64 > 2e9 {
        return None;
    }
    let mut store = if n as f64 <= 16e6 {
        Store::Dense(Dense::take(n as usize))
    } else {
        Store::Sparse { g: HashMap::new(), p: HashMap::new() }
    };
    let sid = |cell: i64, dir: i64, k: i64, o: i64| ((cell * dirs + if p.no_dir { 0 } else { dir }) * rr + (k - 1)) * o_n + o;
    let near = |ci: i64, cj: i64| {
        (ci - p.pai).abs().max((cj - p.paj).abs()) <= p.near || (ci - p.pbi).abs().max((cj - p.pbj).abs()) <= p.near
    };
    let goal_level = centre[((p.pbi - p.i0) * d + (p.pbj - p.j0)) as usize] as i64;
    let h_est = |ci: i64, cj: i64, lvl: i64| ((ci - p.pbi).abs() + (cj - p.pbj).abs()).max((lvl - goal_level).abs()) as f64 * p.h_weight;
    let earth = |cell: i64, lvl: i64| {
        let a = cell / d;
        let b = cell % d;
        (corner(a, b, 0) - lvl).abs() + (corner(a, b, 1) - lvl).abs() + (corner(a, b, 2) - lvl).abs() + (corner(a, b, 3) - lvl).abs()
    };
    // the free cells straight ahead before a river cell, per direction (settlements.js toRiver)
    let has_river = wall.iter().any(|&x| x == 2);
    let mut to_river: Vec<Vec<i16>> = Vec::new();
    if has_river {
        for dd in 0..4usize {
            let mut tt = vec![0i16; (w * d) as usize];
            let (as_, ae, ad) = if DX[dd] > 0 { (w - 1, -1, -1) } else { (0, w, 1) };
            let (bs, be, bd) = if DZ[dd] > 0 { (d - 1, -1, -1) } else { (0, d, 1) };
            let mut a = as_;
            while a != ae {
                let mut b = bs;
                while b != be {
                    let (na, nb) = (a + DX[dd], b + DZ[dd]);
                    let mut v = NONE;
                    if na >= 0 && nb >= 0 && na < w && nb < d {
                        let n = (na * d + nb) as usize;
                        if wall[n] == 2 {
                            v = 0;
                        } else if wall[n] == 0 && (tt[n] as i64) < NONE {
                            v = tt[n] as i64 + 1;
                        }
                    }
                    tt[(a * d + b) as usize] = v as i16;
                    b += bd;
                }
                a += ad;
            }
            to_river.push(tt);
        }
    }
    let mut heap = Heap { ids: Vec::with_capacity(1024), f: Vec::with_capacity(1024), g: Vec::with_capacity(1024) };
    let start_cell = (p.pai - p.i0) * d + (p.paj - p.j0);
    let start = sid(start_cell, p.padir, rr, p.cut);
    store.set(start, 0.0, -1);
    heap.push(start, h_est(p.pai, p.paj, centre[start_cell as usize] as i64), 0.0);
    let mut expanded: i64 = 0;
    let mut goal: i64 = -1;
    while !heap.ids.is_empty() {
        let cur = heap.pop();
        let o = cur % o_n;
        let rest = (cur - o) / o_n;
        let k = rest % rr + 1;
        let rest2 = rest / rr;
        let dir = rest2 % dirs;
        let cell = rest2 / dirs;
        let li = cell / d;
        let lj = cell % d;
        let ci = li + p.i0;
        let cj = lj + p.j0;
        if ci == p.pbi && cj == p.pbj {
            goal = cur;
            break;
        }
        expanded += 1;
        if expanded > p.max_expanded {
            return None;
        }
        let gc = store.get_g(cur);
        let lvl = centre[cell as usize] as i64 + o - p.cut;
        let can_turn = k >= rr || near(ci, cj);
        let tn = if p.no_dir { 4 } else { 3 };
        for t in 0..tn {
            let nd = if p.no_dir {
                t
            } else if t == 0 {
                dir
            } else if t == 1 {
                (dir + 1) % 4
            } else {
                (dir + 3) % 4
            };
            if !p.no_dir && nd != dir && !can_turn {
                continue;
            }
            let ni = li + DX[nd as usize];
            let nj = lj + DZ[nd as usize];
            if ni < 0 || nj < 0 || ni >= w || nj >= d {
                continue;
            }
            let nc = ni * d + nj;
            if has_river && (to_river[nd as usize][cell as usize] as i64) <= RAMP_MAX {
                // a bridge from here (settlements.js route): ramp up, the river, ramp down to the landing cell
                'bridge: {
                    let u = to_river[nd as usize][cell as usize] as i64;
                    let (mut ca, mut cb, mut m, mut top) = (li + DX[nd as usize] * (u + 1), lj + DZ[nd as usize] * (u + 1), 0i64, -NONE);
                    while ca >= 0 && cb >= 0 && ca < w && cb < d && wall[(ca * d + cb) as usize] == 2 {
                        let wt = wtop[(ca * d + cb) as usize] as i64;
                        if wt > top {
                            top = wt;
                        }
                        m += 1;
                        if m > BRIDGE_MAX {
                            break 'bridge;
                        }
                        ca += DX[nd as usize];
                        cb += DZ[nd as usize];
                    }
                    let pp = (top + BRIDGE_CLEAR).max(lvl);
                    if lvl + u < pp {
                        break 'bridge;
                    }
                    for s in 1..=u {
                        let x = (li + DX[nd as usize] * s) * d + lj + DZ[nd as usize] * s;
                        if (lvl + s).min(pp) - centre[x as usize] as i64 + p.cut < 0 {
                            break 'bridge;
                        }
                    }
                    let (mut v, mut e, mut nl) = (1i64, -1i64, 0i64);
                    while v <= RAMP_MAX {
                        if ca < 0 || cb < 0 || ca >= w || cb >= d {
                            break 'bridge;
                        }
                        let c = ca * d + cb;
                        if wall[c as usize] != 0 {
                            break 'bridge;
                        }
                        let no = pp - v - centre[c as usize] as i64 + p.cut;
                        if no < 0 {
                            break 'bridge;
                        }
                        if no < o_n {
                            e = c;
                            nl = pp - v;
                            break;
                        }
                        v += 1;
                        ca += DX[nd as usize];
                        cb += DZ[nd as usize];
                    }
                    if e < 0 {
                        break 'bridge;
                    }
                    let n = u + m + v;
                    let ns = sid(e, nd, if nd == dir { (k + n).min(rr) } else { n.min(rr) }, nl - centre[e as usize] as i64 + p.cut);
                    let ng = gc + n as f64 + BRIDGE_COST * (n - 1) as f64 + (if p.no_dir || nd == dir { 0.0 } else { p.turn_cost }) + p.earth_cost * earth(e, nl) as f64;
                    if ng < store.get_g(ns) {
                        store.set(ns, ng, cur);
                        heap.push(ns, ng + h_est(ca + p.i0, cb + p.j0, nl), ng);
                    }
                }
            }
            if wall[nc as usize] != 0 {
                continue;
            }
            let nk = if nd == dir { (k + 1).min(rr) } else { 1 };
            for dl in -1..=1i64 {
                let nl = lvl + dl;
                let no = nl - centre[nc as usize] as i64 + p.cut;
                if no < 0 || no >= o_n {
                    continue;
                }
                let ns = sid(nc, nd, nk, no);
                let ng = gc + 1.0 + (if p.no_dir || nd == dir { 0.0 } else { p.turn_cost }) + (if dl != 0 { p.slope_cost } else { 0.0 }) + p.earth_cost * earth(nc, nl) as f64;
                if ng >= store.get_g(ns) {
                    continue;
                }
                store.set(ns, ng, cur);
                heap.push(ns, ng + h_est(ni + p.i0, nj + p.j0, nl), ng);
            }
        }
    }
    if goal < 0 {
        return None;
    }
    let mut path = Vec::new();
    let mut s = goal;
    while s >= 0 {
        let o = s % o_n;
        let cell = (s - o) / o_n / rr / dirs;
        path.push((cell, centre[cell as usize] as i64 + o - p.cut));
        s = store.get_p(s);
    }
    path.reverse();
    // the bridges filled in (settlements.js route): ramp up, the deck over the river, ramp down
    let mut out = Vec::with_capacity(path.len());
    for k in 0..path.len() {
        if k > 0 {
            let (a, b) = (path[k - 1], path[k]);
            let (ai, aj, bi, bj) = (a.0 / d, a.0 % d, b.0 / d, b.0 % d);
            let n = (bi - ai).abs() + (bj - aj).abs();
            let (di, dj) = ((bi - ai).signum(), (bj - aj).signum());
            let (mut top, mut r0, mut r1) = (-NONE, -1i64, -1i64);
            for s in 1..n {
                let c = ((ai + di * s) * d + aj + dj * s) as usize;
                if wall[c] == 2 {
                    if (wtop[c] as i64) > top {
                        top = wtop[c] as i64;
                    }
                    if r0 < 0 {
                        r0 = s;
                    }
                    r1 = s;
                }
            }
            let pp = (top + BRIDGE_CLEAR).max(a.1);
            for s in 1..n {
                let lv = if s < r0 { (a.1 + s).min(pp) } else if s <= r1 { pp } else { pp - (s - r1) };
                out.push(((ai + di * s) * d + aj + dj * s, lv));
            }
        }
        out.push(path[k]);
    }
    Some(out)
}

/// What grid() needs besides the levels (settlements.js grid()): the box, the walls' sources, the open ports.
pub struct GridSpec<'a> {
    pub i0: i64,
    pub j0: i64,
    pub w: i64,
    pub d: i64,
    pub cliff_span: i64,
    pub lake_bank: f64,
    pub road_clear: i64,
    /// the settlements in the box: i, j, w, d per settlement
    pub settlements: &'a [i32],
    /// the homes: i, j per home
    pub homes: &'a [i32],
    /// the playing area in cells: i0, j0, i1, j1
    pub area: [i64; 4],
    /// the two ports (kept open): i, j, i, j
    pub ports: [i64; 4],
}

/// The centre level and the walls of every cell of the box (settlements.js grid(), the same rules in the same order).
pub fn build_grid(t: &mut Terrain, g: &GridSpec, l: &[i16]) -> (Vec<i16>, Vec<u8>, Vec<i16>) {
    let (i0, j0, w, d) = (g.i0, g.j0, g.w, g.d);
    let corner = |a: i64, b: i64, q: i64| l[((a + (q & 1)) * (d + 1) + b + (q >> 1)) as usize] as i64;
    let n = (w * d) as usize;
    let mut centre = vec![0i16; n];
    let mut wall = vec![0u8; n];
    for a in 0..w {
        for b in 0..d {
            let (c00, c10, c01, c11) = (corner(a, b, 0), corner(a, b, 1), corner(a, b, 2), corner(a, b, 3));
            let lo = c00.min(c10).min(c01).min(c11);
            let hi = c00.max(c10).max(c01).max(c11);
            let k = (a * d + b) as usize;
            centre[k] = ((c00 + c10 + c01 + c11) as f64 / 4.0 + 0.5).floor() as i16;
            if lo <= 0 || hi - lo > g.cliff_span {
                wall[k] = 1;
            }
        }
    }
    // the river cells: wall 2 (bridged only), wtop their water surface level
    let mut wtop = vec![0i16; n];
    if t.any_river_in(i0 as f64 * CELL, j0 as f64 * CELL, (i0 + w) as f64 * CELL, (j0 + d) as f64 * CELL) {
        for a in 0..w {
            for b in 0..d {
                let k = (a * d + b) as usize;
                if wall[k] != 0 {
                    continue;
                }
                let Some(sf) = t.river_surface_at(((i0 + a) as f64 + 0.5) * CELL, ((j0 + b) as f64 + 0.5) * CELL) else { continue };
                let top = sf.floor() as i64;
                if corner(a, b, 0).min(corner(a, b, 1)).min(corner(a, b, 2)).min(corner(a, b, 3)) < top {
                    wall[k] = 2;
                    wtop[k] = top as i16;
                }
            }
        }
    }
    for s in g.settlements.chunks_exact(4) {
        let (si, sj, sw, sd) = (s[0] as i64, s[1] as i64, s[2] as i64, s[3] as i64);
        for x in si.max(i0)..(si + sw).min(i0 + w) {
            for z in sj.max(j0)..(sj + sd).min(j0 + d) {
                wall[((x - i0) * d + (z - j0)) as usize] = 1;
            }
        }
    }
    let lakes = t.lakes_in(i0 as f64 * CELL, j0 as f64 * CELL, (i0 + w) as f64 * CELL, (j0 + d) as f64 * CELL);
    for lk in &lakes {
        let r = lk.r * 1.4 + g.lake_bank * 2.0;
        let a0 = 0i64.max(((lk.x - r) / CELL).floor() as i64 - i0);
        let a1 = (w - 1).min(((lk.x + r) / CELL).floor() as i64 - i0);
        let b0 = 0i64.max(((lk.z - r) / CELL).floor() as i64 - j0);
        let b1 = (d - 1).min(((lk.z + r) / CELL).floor() as i64 - j0);
        for a in a0..=a1 {
            for b in b0..=b1 {
                let k = (a * d + b) as usize;
                if wall[k] == 0 && (t.lake_s(lk, ((i0 + a) as f64 + 0.5) * CELL, ((j0 + b) as f64 + 0.5) * CELL) - 1.0) * lk.r < g.lake_bank {
                    wall[k] = 1;
                }
            }
        }
    }
    let [ai0, aj0, ai1, aj1] = g.area;
    for a in 0..w {
        for b in 0..d {
            let (x, z) = (i0 + a, j0 + b);
            if x < ai0 || z < aj0 || x >= ai1 || z >= aj1 {
                wall[(a * d + b) as usize] = 1;
            }
        }
    }
    for h in g.homes.chunks_exact(2) {
        let (hi, hj) = (h[0] as i64, h[1] as i64);
        for x in hi - g.road_clear..=hi + g.road_clear {
            for z in hj - g.road_clear..=hj + g.road_clear {
                let (li, lj) = (x - i0, z - j0);
                if li >= 0 && li < w && lj >= 0 && lj < d {
                    wall[(li * d + lj) as usize] = 1;
                }
            }
        }
    }
    for p in [[g.ports[0], g.ports[1]], [g.ports[2], g.ports[3]]] {
        wall[((p[0] - i0) * d + (p[1] - j0)) as usize] = 0;
    }
    (centre, wall, wtop)
}

/// Whether pb can be reached from pa through cells that are not walls (settlements.js reachable()).
pub fn reachable(wall: &[u8], w: i64, d: i64, start: i64, goal: i64) -> bool {
    let mut seen = vec![0u8; (w * d) as usize];
    let mut queue: Vec<i64> = Vec::with_capacity(1024);
    let mut head = 0;
    queue.push(start);
    seen[start as usize] = 1;
    while head < queue.len() {
        let c = queue[head];
        head += 1;
        if c == goal {
            return true;
        }
        let a = c / d;
        let b = c % d;
        for k in 0..4 {
            let na = a + DX[k];
            let nb = b + DZ[k];
            if na < 0 || nb < 0 || na >= w || nb >= d {
                continue;
            }
            let n = na * d + nb;
            if seen[n as usize] != 0 || wall[n as usize] == 1 {
                continue;
            }
            seen[n as usize] = 1;
            queue.push(n);
        }
    }
    false
}
