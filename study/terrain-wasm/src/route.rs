// The road A* of study/terrain-gen/src/gen/settlements.js (SettlementMap.route, after grid()), operation for
// operation, so it finds the same road: the same state ids, the same heap order (smaller f first, ties to the larger
// g), the same g storage (f32 in the dense arrays, f64 otherwise), the same costs.
use crate::terrain::{Terrain, CELL, RIVER_BLOCK};

const DX: [i64; 4] = [0, 1, 0, -1];
const DZ: [i64; 4] = [-1, 0, 1, 0];
/// settlements.js BRIDGE_MAX, BRIDGE_CLEAR, RAMP_MAX: a bridge over the river cells (wall 2), straight,
/// with its ramps, high enough for the ships.
pub const BRIDGE_MAX: i64 = 60;
pub const BRIDGE_CLEAR: i64 = 7;
pub const RAMP_MAX: i64 = 12;
const NONE: i64 = 32767;

/// settlements.js ROAD_COSTS: the A* step costs in one table (plan 4.6), on top of 1 per step. `tunnel`: per cell
/// under the ground, `portal`: once per tunnel (only with cfg.tunnels).
pub struct RoadCosts {
    pub slope: f64,
    pub turn: f64,
    pub earth: f64,
    pub bridge: f64,
    pub tunnel: f64,
    pub portal: f64,
}
pub const ROAD_COSTS: RoadCosts = RoadCosts { slope: 2.0, turn: 2.0, earth: 0.5, bridge: 6.0, tunnel: 1.5, portal: 40.0 };
/// settlements.js TUNNEL_MIN, TUNNEL_COVER, TUNNEL_MAX.
pub const TUNNEL_MIN: i64 = 4;
pub const TUNNEL_COVER: i64 = 12;
pub const TUNNEL_MAX: i64 = 300;
pub const PORTAL_COVER: i64 = 5;

/// settlements.js ROAD_KIND: a road cell on the ground, on a bridge, (later) in a tunnel.
pub const KIND_SURFACE: i64 = 0;
pub const KIND_BRIDGE: i64 = 1;
pub const KIND_TUNNEL: i64 = 2;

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
    pub bridge_cost: f64,
    pub h_weight: f64,
    /// tunnels allowed (cfg.tunnels), their cost per cell and per tunnel
    pub tunnels: bool,
    pub tunnel_cost: f64,
    pub portal_cost: f64,
    /// the steepest road in % (cfg.roadMaxGrade; grade_rule)
    pub grade: i64,
}

/// settlements.js gradeRule: the steepest road as a leaky bucket in quarter levels: (rate, m, cap, e_n, g).
pub fn grade_rule(grade: i64) -> (i64, i64, i64, i64, i64) {
    let rate = ((grade as f64 / 5.0).round() as i64).max(1);
    let m = (rate + 3) / 4;
    let cap = 4 * (m - 1) + rate + 3;
    let g = (4 + rate - 1) / rate;
    let mut e_n = 1;
    let mut grew = true;
    while grew {
        grew = false;
        for e in 0..e_n {
            for dl in 0..=m {
                let d = e + 4 * dl;
                if d <= cap && d - rate + 1 > e_n {
                    e_n = d - rate + 1;
                    grew = true;
                }
            }
        }
    }
    (rate, m, cap, e_n, g)
}

/// settlements.js rampDebt: what is left in the bucket after a ramp of v cells, one level per g cells.
pub fn ramp_debt(v: i64, g: i64, rate: i64) -> i64 {
    let mut e = 0;
    for s in 1..=v {
        e = (e + if (s - 1) % g == 0 { 4 } else { 0 } - rate).max(0);
    }
    e
}

/// settlements.js rampUp: the levels a ramp has climbed s cells from its foot, one level per g cells: ceil(s / g).
#[inline]
pub fn ramp_up(s: i64, g: i64) -> i64 {
    (s + g - 1).div_euclid(g)
}

/// A heap entry: f, g and the state id next to each other (one cache line for the comparisons of a step).
#[derive(Clone, Copy)]
struct Node {
    f: f64,
    g: f64,
    id: i64,
}

/// Min-heap as settlements.js Heap: the same comparisons, the same moves (the ties decide the road).
struct Heap {
    v: Vec<Node>,
}

impl Heap {
    #[inline]
    fn push(&mut self, id: i64, f: f64, g: f64) {
        let v = &mut self.v;
        v.push(Node { f, g, id });
        let mut k = v.len() - 1;
        while k > 0 {
            let p = (k - 1) >> 1;
            let q = v[p];
            if !(f < q.f || (f == q.f && g > q.g)) {
                break;
            }
            v[k] = q;
            k = p;
        }
        v[k] = Node { f, g, id };
    }
    #[inline]
    fn pop(&mut self) -> i64 {
        let v = &mut self.v;
        let top = v[0].id;
        let last = v.pop().unwrap();
        let n = v.len();
        if n == 0 {
            return top;
        }
        let (f, g) = (last.f, last.g);
        let mut k = 0;
        loop {
            let l = 2 * k + 1;
            if l >= n {
                break;
            }
            let mut m = l;
            let r = l + 1;
            if r < n && (v[r].f < v[l].f || (v[r].f == v[l].f && v[r].g > v[l].g)) {
                m = r;
            }
            let c = v[m];
            if !(c.f < f || (c.f == f && c.g > g)) {
                break;
            }
            v[k] = c;
            k = m;
        }
        v[k] = last;
        top
    }
}

/// The g, the parent and the expanded mark of the search states.
trait Store {
    fn get_g(&self, s: i64) -> f64;
    fn set(&mut self, s: i64, v: f64, par: i64);
    fn get_p(&self, s: i64) -> i64;
    /// Marks the state expanded with its present g; true if it already was (and its g has not dropped since).
    fn expand(&mut self, s: i64) -> bool;
}

/// One state of the dense store: g as f32 (as the JS's Float32Array), the parent, the search's stamp.
#[derive(Clone, Copy, Default)]
struct DenseEntry {
    g: f32,
    p: i32,
    stamp: u32,
}

/// The dense array of the searches, kept between them: a state's g and parent count only when its stamp is the
/// search's generation, so a search does not have to fill millions of entries first (the same values as the JS's
/// fresh Float32Array of Infinity and Int32Array of -1). One entry per state, so a state is one cache line.
struct Dense {
    e: Vec<DenseEntry>,
    gen: u32,
}

thread_local! {
    static POOL: std::cell::RefCell<Option<Vec<DenseEntry>>> = const { std::cell::RefCell::new(None) };
    static GEN: std::cell::Cell<u32> = const { std::cell::Cell::new(0) };
}

impl Dense {
    fn take(n: usize) -> Dense {
        let mut e = POOL.with(|p| p.borrow_mut().take()).unwrap_or_default();
        if e.len() < n {
            e.resize(n, DenseEntry::default());
        }
        let mut gen = GEN.with(|g| g.get()).wrapping_add(1);
        if gen == 0 {
            e.iter_mut().for_each(|x| x.stamp = 0);
            gen = 1;
        }
        GEN.with(|g| g.set(gen));
        Dense { e, gen }
    }
}

impl Drop for Dense {
    fn drop(&mut self) {
        let e = std::mem::take(&mut self.e);
        POOL.with(|p| *p.borrow_mut() = Some(e));
    }
}

impl Store for Dense {
    #[inline]
    fn get_g(&self, s: i64) -> f64 {
        let x = &self.e[s as usize];
        if x.stamp == self.gen { x.g as f64 } else { f64::INFINITY }
    }
    #[inline]
    fn set(&mut self, s: i64, v: f64, par: i64) {
        self.e[s as usize] = DenseEntry { g: v as f32, p: par as i32, stamp: self.gen };
    }
    #[inline]
    fn get_p(&self, s: i64) -> i64 {
        let x = &self.e[s as usize];
        if x.stamp == self.gen { x.p as i64 } else { -1 }
    }
    /// Never skips: with g rounded to f32 (upwards, at times) a second expansion with the same g can push a state
    /// again, and the heap's ties would then differ from the JavaScript's.
    #[inline]
    fn expand(&mut self, _: i64) -> bool {
        false
    }
}

/// The sparse store (the JS's Maps, g as f64) of the big searches, as pages of states allocated when first touched.
struct Paged {
    pages: Vec<Option<Box<[PagedEntry]>>>,
}

#[derive(Clone, Copy)]
struct PagedEntry {
    g: f64,
    p: i32,
    /// expanded with this g
    done: bool,
}

const PAGE_BITS: u32 = 12;
const PAGE: usize = 1 << PAGE_BITS;
const EMPTY: PagedEntry = PagedEntry { g: f64::INFINITY, p: -1, done: false };

impl Paged {
    fn new(n: i64) -> Paged {
        let np = ((n as usize) >> PAGE_BITS) + 1;
        let mut pages = Vec::with_capacity(np);
        pages.resize_with(np, || None);
        Paged { pages }
    }
    #[inline]
    fn at(&self, s: i64) -> &PagedEntry {
        let s = s as usize;
        match &self.pages[s >> PAGE_BITS] {
            Some(p) => &p[s & (PAGE - 1)],
            None => &EMPTY,
        }
    }
    #[inline]
    fn at_mut(&mut self, s: i64) -> &mut PagedEntry {
        let s = s as usize;
        let p = self.pages[s >> PAGE_BITS].get_or_insert_with(|| vec![EMPTY; PAGE].into_boxed_slice());
        &mut p[s & (PAGE - 1)]
    }
}

impl Store for Paged {
    #[inline]
    fn get_g(&self, s: i64) -> f64 {
        self.at(s).g
    }
    #[inline]
    fn set(&mut self, s: i64, v: f64, par: i64) {
        *self.at_mut(s) = PagedEntry { g: v, p: par as i32, done: false };
    }
    #[inline]
    fn get_p(&self, s: i64) -> i64 {
        self.at(s).p as i64
    }
    /// With g in f64 a second expansion with the same g relaxes every neighbour to the same value it already holds
    /// (or a smaller one), so it pushes nothing: it is skipped (it still counts against the search's budget).
    #[inline]
    fn expand(&mut self, s: i64) -> bool {
        let e = self.at_mut(s);
        std::mem::replace(&mut e.done, true)
    }
}

/// The road as (local cell index, level, kind) from pa to pb, or None (not found within max_expanded).
/// `l`: the (W + 1) × (D + 1) corner levels, `centre` / `wall`: per cell (W × D), row by row as grid() builds them.
/// `wtop`: the water surface level of the river cells (wall 2).
pub fn route(p: &Params, l: &[i16], centre: &[i16], wall: &[u8], wtop: &[i16]) -> Option<Vec<(i64, i64, i64)>> {
    let dirs: i64 = if p.no_dir { 1 } else { 4 };
    let n = p.w * p.d * dirs * p.run.max(1) * grade_rule(p.grade).3 * (2 * p.cut + 1);
    if n as f64 > 2e9 {
        return None;
    }
    if n as f64 <= 16e6 {
        search(p, l, centre, wall, wtop, Dense::take(n as usize))
    } else {
        search(p, l, centre, wall, wtop, Paged::new(n))
    }
}

fn search<S: Store>(p: &Params, l: &[i16], centre: &[i16], wall: &[u8], wtop: &[i16], mut store: S) -> Option<Vec<(i64, i64, i64)>> {
    let (w, d) = (p.w, p.d);
    let dirs: i64 = if p.no_dir { 1 } else { 4 };
    let rr = p.run.max(1);
    let o_n = 2 * p.cut + 1;
    // the steepest road (settlements.js route, gradeRule): a state also carries what is left in the grade's bucket
    // (0..e_n-1); the bridges' ramps one level per gg cells
    let (rate, ms, cap, e_n, gg) = grade_rule(p.grade);
    // the four corner levels of every cell, next to each other (earth() reads them for every neighbour)
    let mut quad = vec![[0i16; 4]; (w * d) as usize];
    for a in 0..w {
        for b in 0..d {
            let r0 = (a * (d + 1) + b) as usize;
            let r1 = ((a + 1) * (d + 1) + b) as usize;
            quad[(a * d + b) as usize] = [l[r0], l[r1], l[r0 + 1], l[r1 + 1]];
        }
    }
    let sid = |cell: i64, dir: i64, k: i64, e: i64, o: i64| (((cell * dirs + if p.no_dir { 0 } else { dir }) * rr + (k - 1)) * e_n + e) * o_n + o;
    let near = |ci: i64, cj: i64| {
        (ci - p.pai).abs().max((cj - p.paj).abs()) <= p.near || (ci - p.pbi).abs().max((cj - p.pbj).abs()) <= p.near
    };
    let goal_level = centre[((p.pbi - p.i0) * d + (p.pbj - p.j0)) as usize] as i64;
    let h_est = |ci: i64, cj: i64, lvl: i64| (((ci - p.pbi).abs() + (cj - p.pbj).abs()) as f64).max(((lvl - goal_level).abs() * 4) as f64 / rate as f64) * p.h_weight;
    let earth = |cell: i64, lvl: i64| {
        let q = &quad[cell as usize];
        (q[0] as i64 - lvl).abs() + (q[1] as i64 - lvl).abs() + (q[2] as i64 - lvl).abs() + (q[3] as i64 - lvl).abs()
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
    let mut heap = Heap { v: Vec::with_capacity(1024) };
    let start_cell = (p.pai - p.i0) * d + (p.paj - p.j0);
    let start = sid(start_cell, p.padir, rr, 0, p.cut);
    store.set(start, 0.0, -1);
    heap.push(start, h_est(p.pai, p.paj, centre[start_cell as usize] as i64), 0.0);
    let mut expanded: i64 = 0;
    let mut goal: i64 = -1;
    while !heap.v.is_empty() {
        let cur = heap.pop();
        let o = cur % o_n;
        let rest0 = (cur - o) / o_n;
        let wait = rest0 % e_n;
        let rest = rest0 / e_n;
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
        if store.expand(cur) {
            continue;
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
            if has_river && wait == 0 && (to_river[nd as usize][cell as usize] as i64) <= RAMP_MAX * gg {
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
                    if lvl + ramp_up(u, gg) < pp {
                        break 'bridge;
                    }
                    if gg > 1 && (if pp > lvl { u - (pp - lvl - 1) * gg - 1 } else { gg - 1 + u }) + m < gg - 1 {
                        break 'bridge;
                    }
                    for s in 1..=u {
                        let x = (li + DX[nd as usize] * s) * d + lj + DZ[nd as usize] * s;
                        if (lvl + ramp_up(s, gg)).min(pp) - centre[x as usize] as i64 + p.cut < 0 {
                            break 'bridge;
                        }
                    }
                    let (mut v, mut e, mut nl) = (1i64, -1i64, 0i64);
                    while v <= RAMP_MAX * gg {
                        if ca < 0 || cb < 0 || ca >= w || cb >= d {
                            break 'bridge;
                        }
                        let c = ca * d + cb;
                        if wall[c as usize] != 0 {
                            break 'bridge;
                        }
                        let no = pp - ramp_up(v, gg) - centre[c as usize] as i64 + p.cut;
                        if no < 0 {
                            break 'bridge;
                        }
                        if no < o_n {
                            e = c;
                            nl = pp - ramp_up(v, gg);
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
                    let ns = sid(e, nd, if nd == dir { (k + n).min(rr) } else { n.min(rr) }, ramp_debt(v, gg, rate), nl - centre[e as usize] as i64 + p.cut);
                    let ng = gc + n as f64 + p.bridge_cost * (n - 1) as f64 + (if p.no_dir || nd == dir { 0.0 } else { p.turn_cost }) + p.earth_cost * earth(e, nl) as f64;
                    if ng < store.get_g(ns) {
                        store.set(ns, ng, cur);
                        heap.push(ns, ng + h_est(ca + p.i0, cb + p.j0, nl), ng);
                    }
                }
            }
            if p.tunnels {
                // a tunnel from here (settlements.js route): straight on at this level under the ground, to the exit
                'tunnel: {
                    let (dx, dz) = (DX[nd as usize], DZ[nd as usize]);
                    let (mut ca, mut cb, mut m, mut cover) = (li + dx, lj + dz, 0i64, 0i64);
                    while ca >= 0 && cb >= 0 && ca < w && cb < d {
                        let c = (ca * d + cb) as usize;
                        if wall[c] == 1 || wall[c] == 2 {
                            break 'tunnel;
                        }
                        let over = centre[c] as i64 - lvl;
                        if over <= p.cut {
                            break;
                        }
                        if over > cover {
                            cover = over;
                        }
                        m += 1;
                        if m > TUNNEL_MAX {
                            break 'tunnel;
                        }
                        ca += dx;
                        cb += dz;
                    }
                    if m < TUNNEL_MIN || cover < TUNNEL_COVER || ca < 0 || cb < 0 || ca >= w || cb >= d {
                        break 'tunnel;
                    }
                    let e = ca * d + cb;
                    if wall[e as usize] != 0 {
                        break 'tunnel;
                    }
                    let no = lvl - centre[e as usize] as i64 + p.cut;
                    if no < 0 || no >= o_n {
                        break 'tunnel;
                    }
                    let n = m + 1;
                    let ns = sid(e, nd, if nd == dir { (k + n).min(rr) } else { n.min(rr) }, (wait - rate * n).max(0), no);
                    let ng = gc + n as f64 + p.tunnel_cost * m as f64 + p.portal_cost + (if p.no_dir || nd == dir { 0.0 } else { p.turn_cost }) + p.earth_cost * earth(e, lvl) as f64;
                    if ng < store.get_g(ns) {
                        store.set(ns, ng, cur);
                        heap.push(ns, ng + h_est(ca + p.i0, cb + p.j0, lvl), ng);
                    }
                }
            }
            if wall[nc as usize] != 0 {
                continue;
            }
            let nk = if nd == dir { (k + 1).min(rr) } else { 1 };
            for dl in -ms..=ms {
                let bucket = wait + 4 * dl.abs();
                if bucket > cap {
                    continue;
                }
                let nl = lvl + dl;
                let no = nl - centre[nc as usize] as i64 + p.cut;
                if no < 0 || no >= o_n {
                    continue;
                }
                let ns = sid(nc, nd, nk, (bucket - rate).max(0), no);
                let ng = gc + 1.0 + (if p.no_dir || nd == dir { 0.0 } else { p.turn_cost }) + (if dl != 0 { p.slope_cost * dl.abs() as f64 } else { 0.0 }) + p.earth_cost * earth(nc, nl) as f64;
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
        let cell = (s - o) / o_n / e_n / rr / dirs;
        path.push((cell, centre[cell as usize] as i64 + o - p.cut, KIND_SURFACE));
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
            if r0 < 0 {
                // a tunnel: level, under the ground
                for s in 1..n {
                    let c = (ai + di * s) * d + aj + dj * s;
                    let deep = centre[c as usize] as i64 - a.1 >= PORTAL_COVER || wall[c as usize] == 3;
                    out.push((c, a.1, if deep { KIND_TUNNEL } else { KIND_SURFACE }));
                }
                out.push(path[k]);
                continue;
            }
            let pp = (top + BRIDGE_CLEAR).max(a.1);
            for s in 1..n {
                let lv = if s < r0 { (a.1 + ramp_up(s, gg)).min(pp) } else if s <= r1 { pp } else { pp - ramp_up(s - r1, gg) };
                let c = (ai + di * s) * d + aj + dj * s;
                out.push((c, lv, if wall[c as usize] == 2 { KIND_BRIDGE } else { KIND_SURFACE }));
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
    /// with tunnels a cliff is a wall of its own (3): no road on it, but a tunnel under it
    pub tunnels: bool,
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
            if lo <= 0 {
                wall[k] = 1;
            } else if hi - lo > g.cliff_span {
                wall[k] = if g.tunnels { 3 } else { 1 };
            }
        }
    }
    // the river cells: wall 2 (bridged only), wtop their water surface level
    let mut wtop = vec![0i16; n];
    // (the surfaces at the cell centres, per block: Terrain::river_cells keeps them for the next search)
    if t.any_river_in(i0 as f64 * CELL, j0 as f64 * CELL, (i0 + w) as f64 * CELL, (j0 + d) as f64 * CELL) {
        for bi in i0.div_euclid(RIVER_BLOCK)..=(i0 + w - 1).div_euclid(RIVER_BLOCK) {
            for bj in j0.div_euclid(RIVER_BLOCK)..=(j0 + d - 1).div_euclid(RIVER_BLOCK) {
                let Some(rc) = t.river_cells(bi, bj) else { continue };
                let (ci0, ci1) = (i0.max(bi * RIVER_BLOCK), (i0 + w).min((bi + 1) * RIVER_BLOCK));
                let (cj0, cj1) = (j0.max(bj * RIVER_BLOCK), (j0 + d).min((bj + 1) * RIVER_BLOCK));
                for ci in ci0..ci1 {
                    for cj in cj0..cj1 {
                        let (a, b) = (ci - i0, cj - j0);
                        let k = (a * d + b) as usize;
                        if wall[k] != 0 {
                            continue;
                        }
                        let sf = rc[((ci - bi * RIVER_BLOCK) * RIVER_BLOCK + (cj - bj * RIVER_BLOCK)) as usize];
                        if sf.is_nan() {
                            continue;
                        }
                        let top = (sf as f64).floor() as i64;
                        if corner(a, b, 0).min(corner(a, b, 1)).min(corner(a, b, 2)).min(corner(a, b, 3)) < top {
                            wall[k] = 2;
                            wtop[k] = top as i16;
                        }
                    }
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
