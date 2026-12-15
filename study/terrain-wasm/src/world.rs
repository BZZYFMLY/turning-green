// The world on top of the terrain (study/terrain-gen/src/gen/world.js and settlements.js): the settlements of the
// regions, the level blocks with their levelled pads, the links between the settlements and their roads (the search
// in route.rs), and the 2D map's tiles (src/mapTile.js). The same steps in the same order as the JavaScript, so both
// engines place the same settlements and route the same roads (npm run check compares them).
use crate::mesh::{biome_ix, lake_at, pad_blend, Pad, BIOME_RGB};
use crate::noise::{fbm, Rng};
use crate::route;
use crate::terrain::{Lake, Terrain, CELL};
use crate::fasthash::FastMap;

/// A road cell of a link: i, j, its level and its kind (route::KIND_*).
pub type RoadCell = (i64, i64, i64, i64);

pub const REGION: i64 = 200;
const MIN_GAP_CELLS: i64 = 100;
const RUN: i64 = 10;
const NEAR: i64 = 8;
const LAKE_BANK: f64 = 40.0;
pub const PAD_EDGE: i64 = 10;
const START_CLEAR: i64 = 40;
const ROAD_CLEAR: i64 = 12;
const ROUTE_MARGIN: i64 = 30;
const ROUTE_MARGIN_WIDE: i64 = 48;
const ROUTE_MARGIN_FAR: i64 = 110;
const ROUTE_MARGIN_LONG: i64 = 300;
const SPAWN_CHANCE: f64 = 0.8;
const LINK_CHANCE: f64 = 0.9;
const SITE_TRIES: usize = 14;
const CLIFF_SPAN: i64 = 4;
const CUT_SMALL: i64 = 1;
const CUT_BIG: i64 = 4;
const CUT_DEEP: i64 = 8;
const CLIFF_DEEP: i64 = 16;
const H_WEIGHT: f64 = 2.5;
const BLOCK: i64 = 64;
pub const TILE: usize = 128;

const DX: [i64; 4] = [0, 1, 0, -1];
const DZ: [i64; 4] = [-1, 0, 1, 0];
const TURN_COS: [f64; 4] = [1.0, 0.0, -1.0, -0.0];
const TURN_SIN: [f64; 4] = [-0.0, -1.0, -0.0, 1.0];

fn dir_of(dx: f64, dz: f64) -> i64 {
    if dz < 0.0 { 0 } else if dx > 0.0 { 1 } else if dz > 0.0 { 2 } else { 3 }
}

/// settlements.js turn: a centre-relative vector by r quarter turns.
fn turn(x: f64, z: f64, r: i64) -> (f64, f64) {
    let q = (((r % 4) + 4) % 4) as usize;
    let (c, s) = (TURN_COS[q], TURN_SIN[q]);
    (x * c + z * s, -x * s + z * c)
}

/// settlements.js hash.
fn hash(seed: i32, x: i64, z: i64, salt: i32) -> u32 {
    ((seed ^ salt).wrapping_mul(73856093) ^ (x as i32).wrapping_mul(19349663) ^ (z as i32).wrapping_mul(83492791)) as u32
}

/// What the page gives the module (wasm.js imports): the clock, and the level blocks shared by every worker of the
/// page (a SharedArrayBuffer: a block one worker computed is not computed again by another).
mod host {
    #[cfg(target_arch = "wasm32")]
    #[link(wasm_import_module = "env")]
    extern "C" {
        fn now() -> f64;
        fn queue_next(h: u32, phase: i32) -> i32;
        fn queue_load(h: u32, k: i32) -> i32;
        fn block_get(h: u32, bi: i32, bj: i32, ptr: *mut i16) -> i32;
        fn block_put(h: u32, bi: i32, bj: i32, ptr: *const i16);
    }
    #[cfg(target_arch = "wasm32")]
    pub fn clock() -> f64 {
        // SAFETY: an import without arguments
        unsafe { now() }
    }
    #[cfg(target_arch = "wasm32")]
    pub fn next(h: u32, phase: i32) -> i64 {
        // SAFETY: an import on numbers
        unsafe { queue_next(h, phase) as i64 }
    }
    #[cfg(target_arch = "wasm32")]
    pub fn load(h: u32, k: i32) -> i64 {
        // SAFETY: an import on numbers
        unsafe { queue_load(h, k) as i64 }
    }
    #[cfg(target_arch = "wasm32")]
    pub fn get(h: u32, bi: i64, bj: i64, out: &mut [i16]) -> bool {
        // SAFETY: out has room for the 4096 levels of a block
        unsafe { block_get(h, bi as i32, bj as i32, out.as_mut_ptr()) == 1 }
    }
    #[cfg(target_arch = "wasm32")]
    pub fn put(h: u32, bi: i64, bj: i64, levels: &[i16]) {
        // SAFETY: levels holds the 4096 levels of a block
        unsafe { block_put(h, bi as i32, bj as i32, levels.as_ptr()) }
    }
    #[cfg(not(target_arch = "wasm32"))]
    pub fn clock() -> f64 {
        use std::time::{SystemTime, UNIX_EPOCH};
        SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs_f64() * 1000.0).unwrap_or(0.0)
    }
    #[cfg(not(target_arch = "wasm32"))]
    pub fn next(_: u32, _: i32) -> i64 {
        i64::MAX
    }
    #[cfg(not(target_arch = "wasm32"))]
    pub fn load(_: u32, _: i32) -> i64 {
        i64::MAX
    }
    #[cfg(not(target_arch = "wasm32"))]
    pub fn get(_: u32, _: i64, _: i64, _: &mut [i16]) -> bool {
        false
    }
    #[cfg(not(target_arch = "wasm32"))]
    pub fn put(_: u32, _: i64, _: i64, _: &[i16]) {}
}

fn floor_div(a: i64, b: i64) -> i64 {
    a.div_euclid(b)
}

/// A settlement model: its footprint (cells), its spawn weight and its road ports (x, z, dx, dz).
pub struct Model {
    pub w: i64,
    pub d: i64,
    pub weight: f64,
    pub ports: Vec<[f64; 4]>,
}

#[derive(Clone, Copy)]
pub struct Port {
    pub i: i64,
    pub j: i64,
    pub dir: i64,
}

pub struct Settlement {
    pub id: String,
    pub model: usize,
    pub i: i64,
    pub j: i64,
    pub w: i64,
    pub d: i64,
    pub rot: i64,
    pub rx: i64,
    pub rz: i64,
    pub ports: Vec<Port>,
    pub pad: f64,
}

pub struct Link {
    pub a: usize,
    pub b: usize,
    pub pa: usize,
    pub pb: usize,
    pub path: Vec<RoadCell>,
}

/// A link key: region and axis (0, 1; 2 = the rescue link).
type Key = (i64, i64, u8);

pub struct Sm {
    handle: u32,
    seed: i32,
    models: Vec<Model>,
    pub homes: Vec<(i64, i64)>,
    /// the playing area in cells: i0, j0, i1, j1
    pub area: [i64; 4],
    regions: FastMap<(i64, i64), Option<usize>>,
    pub sets: Vec<Settlement>,
    blocks: FastMap<(i64, i64), (Vec<i16>, bool)>,
    outside: usize,
    pub links: FastMap<Key, Option<Link>>,
    /// the links decided here since the last drain
    pub log: Vec<(Key, bool)>,
    grid_buf: Vec<f64>,
    /// raw(): the regions of the last point's box and the pads of their settlements, sorted by id
    raw_pads: (Option<(i64, i64, i64, i64)>, Vec<Pad>),
    /// ensure_area: the steps of this part done and all of them
    pub progress: (usize, usize),
    /// with a shared queue: the phase (0 links, 1 rescues), the region taken but not finished, how many done
    queued: (i32, i64, usize),
    /// waiting for the other route workers' links (settlements.js waiting)
    pub waiting: bool,
}

pub fn level_at(t: &mut Terrain, i: i64, j: i64) -> f64 {
    (t.raw_at(i as f64 * CELL, j as f64 * CELL) + 0.5).floor()
}

pub fn is_water(t: &mut Terrain, i: i64, j: i64, level: f64, buf: &mut Vec<Lake>) -> bool {
    if level <= 0.0 {
        return true;
    }
    if let Some(s) = t.river_surface_at(i as f64 * CELL, j as f64 * CELL) {
        if level < s {
            return true;
        }
    }
    matches!(lake_at(t, i as f64 * CELL, j as f64 * CELL, buf), Some(l) if level < l.surface)
}

impl Sm {
    pub fn new(handle: u32, seed: i32, models: Vec<Model>, homes: Vec<(i64, i64)>, area: [i64; 4]) -> Sm {
        Sm {
            handle, seed, models, homes, area, progress: (0, 0), queued: (0, -1, 0), waiting: false,
            regions: FastMap::default(), sets: Vec::new(), blocks: FastMap::default(), outside: 0,
            links: FastMap::default(), log: Vec::new(), grid_buf: Vec::new(), raw_pads: (None, Vec::new()),
        }
    }

    /// settlements.js region: the settlement of a region (its index), or None.
    pub fn region(&mut self, t: &mut Terrain, rx: i64, rz: i64) -> Option<usize> {
        if let Some(v) = self.regions.get(&(rx, rz)) {
            return *v;
        }
        let a = self.area;
        if (rx + 1) * REGION <= a[0] || rx * REGION >= a[2] || (rz + 1) * REGION <= a[1] || rz * REGION >= a[3] {
            self.regions.insert((rx, rz), None);
            return None;
        }
        let mut r = Rng::new(hash(self.seed, rx, rz, 0x5e771e));
        let mut out = None;
        if r.next() < SPAWN_CHANCE {
            let total = self.models.iter().fold(0.0, |s, m| s + m.weight);
            let mut pick = r.next() * total;
            let mut mi = 0;
            for (k, m) in self.models.iter().enumerate() {
                pick -= m.weight;
                if pick <= 0.0 {
                    mi = k;
                    break;
                }
            }
            let rot = (r.next() * 4.0).floor() as i64;
            let (mw, md) = (self.models[mi].w, self.models[mi].d);
            let (w, d) = if rot % 2 != 0 { (md, mw) } else { (mw, md) };
            let inset = MIN_GAP_CELLS / 2;
            let (span_i, span_j) = (REGION - 2 * inset - w, REGION - 2 * inset - d);
            if span_i >= 0 && span_j >= 0 {
                let mut best: Option<(i64, i64, f64, f64)> = None;
                let mut buf = Vec::new();
                for _ in 0..SITE_TRIES {
                    let i = rx * REGION + inset + (r.next() * (span_i + 1) as f64).floor() as i64;
                    let j = rz * REGION + inset + (r.next() * (span_j + 1) as f64).floor() as i64;
                    let near_start = self.homes.iter().any(|h| {
                        i < h.0 + START_CLEAR && i + w > h.0 - START_CLEAR && j < h.1 + START_CLEAR && j + d > h.1 - START_CLEAR
                    });
                    if near_start {
                        continue;
                    }
                    if i < a[0] || j < a[1] || i + w > a[2] || j + d > a[3] {
                        continue;
                    }
                    if let Some((score, pad)) = site(t, i, j, w, d, &mut buf) {
                        if best.is_none_or(|b| score < b.2) {
                            best = Some((i, j, score, pad));
                        }
                    }
                }
                if let Some((i, j, _, pad)) = best {
                    let ports = self.ports_of(mi, i, j, w, d, rot);
                    self.sets.push(Settlement { id: format!("s{rx},{rz}"), model: mi, i, j, w, d, rot, rx, rz, ports, pad });
                    out = Some(self.sets.len() - 1);
                }
            }
        }
        self.regions.insert((rx, rz), out);
        out
    }

    fn ports_of(&self, m: usize, i: i64, j: i64, w: i64, d: i64, rot: i64) -> Vec<Port> {
        let cx = (i as f64 + w as f64 / 2.0) * CELL;
        let cz = (j as f64 + d as f64 / 2.0) * CELL;
        self.models[m].ports.iter().map(|p| {
            let pos = turn(p[0], p[1], rot);
            let dir = turn(p[2], p[3], rot);
            Port {
                i: ((cx + pos.0 + dir.0 * CELL / 2.0) / CELL).floor() as i64,
                j: ((cz + pos.1 + dir.1 * CELL / 2.0) / CELL).floor() as i64,
                dir: dir_of(dir.0, dir.1),
            }
        }).collect()
    }

    /// settlements.js settlementsIn: the settlements overlapping a cell rectangle.
    pub fn settlements_in(&mut self, t: &mut Terrain, i: i64, j: i64, w: i64, d: i64) -> Vec<usize> {
        let mut out = Vec::new();
        for rx in floor_div(i, REGION)..=floor_div(i + w - 1, REGION) {
            for rz in floor_div(j, REGION)..=floor_div(j + d - 1, REGION) {
                if let Some(k) = self.region(t, rx, rz) {
                    let s = &self.sets[k];
                    if i < s.i + s.w && s.i < i + w && j < s.j + s.d && s.j < j + d {
                        out.push(k);
                    }
                }
            }
        }
        out
    }

    /// The pads of the given settlements, sorted by id (pad_blend: the first one wins a tie, as world.js).
    fn pads(&self, list: &[usize]) -> Vec<Pad> {
        let mut l: Vec<&Settlement> = list.iter().map(|&k| &self.sets[k]).collect();
        l.sort_by(|a, b| a.id.cmp(&b.id));
        l.iter().map(|s| Pad { i: s.i as f64, j: s.j as f64, w: s.w as f64, d: s.d as f64, pad: s.pad }).collect()
    }

    /// world.js rawAt / rawApprox: the height with the pads.
    ///
    /// The pads come from the regions the point's box (PAD_EDGE cells around it) touches, the same regions
    /// settlements_in asks, kept while the next point touches the same ones (the map tiles ask point after point).
    /// They are all the settlements of those regions, not only the ones overlapping the box: one that does not
    /// overlap it is at least PAD_EDGE cells away, and pad_blend skips it, so the height is the same.
    pub fn raw(&mut self, t: &mut Terrain, x: f64, z: f64, approx: bool) -> f64 {
        let h = if approx { t.raw_approx(x, z) } else { t.raw_at(x, z) };
        let (i, j) = ((x / CELL).floor() as i64, (z / CELL).floor() as i64);
        let (i0, j0, n) = (i - PAD_EDGE, j - PAD_EDGE, 2 * PAD_EDGE + 1);
        let win = (floor_div(i0, REGION), floor_div(i0 + n - 1, REGION), floor_div(j0, REGION), floor_div(j0 + n - 1, REGION));
        if self.raw_pads.0 != Some(win) {
            let mut list = Vec::new();
            for rx in win.0..=win.1 {
                for rz in win.2..=win.3 {
                    if let Some(k) = self.region(t, rx, rz) {
                        list.push(k);
                    }
                }
            }
            self.raw_pads = (Some(win), self.pads(&list));
        }
        if self.raw_pads.1.is_empty() {
            return h;
        }
        pad_blend(x, z, h, &self.raw_pads.1)
    }

    /// world.js block: the levels of a block of BLOCK × BLOCK corners, with the pads.
    pub fn block(&mut self, t: &mut Terrain, bi: i64, bj: i64) -> &[i16] {
        if !self.blocks.contains_key(&(bi, bj)) {
            let mut arr = vec![0i16; (BLOCK * BLOCK) as usize];
            if host::get(self.handle, bi, bj, &mut arr) {
                self.keep_block(bi, bj, arr);
                return &self.blocks[&(bi, bj)].0;
            }
            let (i0, j0) = (bi * BLOCK, bj * BLOCK);
            let mut raw = std::mem::take(&mut self.grid_buf);
            t.raw_grid(i0 as i32, j0 as i32, (BLOCK - 1) as i32, (BLOCK - 1) as i32, &mut raw);
            let list = self.settlements_in(t, i0 - PAD_EDGE - 1, j0 - PAD_EDGE - 1, BLOCK + 2 * PAD_EDGE + 2, BLOCK + 2 * PAD_EDGE + 2);
            let pads = self.pads(&list);
            for a in 0..BLOCK {
                for b in 0..BLOCK {
                    let k = (a * BLOCK + b) as usize;
                    let h = raw[k];
                    let v = if pads.is_empty() { h } else { pad_blend((i0 + a) as f64 * CELL, (j0 + b) as f64 * CELL, h, &pads) };
                    arr[k] = (v + 0.5).floor() as i32 as i16;
                }
            }
            self.grid_buf = raw;
            host::put(self.handle, bi, bj, &arr);
            self.keep_block(bi, bj, arr);
        }
        &self.blocks[&(bi, bj)].0
    }

    /// Inside the playing area the blocks stay (it is bounded); outside, a few are kept (world.js block).
    fn keep_block(&mut self, bi: i64, bj: i64, arr: Vec<i16>) {
        let a = self.area;
        let inside = (bi + 1) * BLOCK > a[0] && bi * BLOCK < a[2] && (bj + 1) * BLOCK > a[1] && bj * BLOCK < a[3];
        if !inside {
            self.outside += 1;
            if self.outside > 400 {
                self.blocks.retain(|_, v| !v.1);
                self.outside = 0;
            }
        }
        self.blocks.insert((bi, bj), (arr, !inside));
    }

    /// The pads of the settlements near a box of cells, sorted by id (for the view's nodes).
    pub fn pads_near(&mut self, t: &mut Terrain, i: i64, j: i64, w: i64, d: i64) -> Vec<Pad> {
        let list = self.settlements_in(t, i, j, w, d);
        self.pads(&list)
    }

    /// settlements.js ensureQueued: the regions taken one by one from the route workers' shared queue.
    #[allow(clippy::too_many_arguments)]
    fn ensure_queued(&mut self, t: &mut Terrain, order: &[(i64, i64, f64)], rx0: i64, rz0: i64, t0: f64, budget_ms: f64, parts: usize) -> bool {
        self.progress = (self.queued.2, order.len() * 2 / parts.max(1));
        self.waiting = false;
        let rx1 = order.iter().fold(rx0, |m, o| m.max(o.0));
        let rz1 = order.iter().fold(rz0, |m, o| m.max(o.1));
        loop {
            if self.queued.0 == 1 && self.queued.1 < 0 && host::load(self.handle, 2) < order.len() as i64 {
                self.waiting = true;
                return false;
            }
            if self.queued.1 < 0 {
                self.queued.1 = host::next(self.handle, self.queued.0);
            }
            if self.queued.1 >= order.len() as i64 {
                if self.queued.0 == 1 {
                    self.queued.1 = -1;
                    return true;
                }
                self.queued = (1, -1, self.queued.2);
                continue;
            }
            let (rx, rz, _) = order[self.queued.1 as usize];
            if self.queued.0 == 0 {
                if self.region(t, rx, rz).is_some() {
                    for axis in [0u8, 1] {
                        if self.links.contains_key(&(rx, rz, axis)) {
                            continue;
                        }
                        if host::clock() - t0 > budget_ms {
                            return false;
                        }
                        self.link(t, rx, rz, axis);
                    }
                }
            } else if let Some(s) = self.region(t, rx, rz) {
                if rx > rx0 && rz > rz0 && !self.links.contains_key(&(rx, rz, 2)) {
                    let need = [(rx, rz, 0u8), (rx, rz, 1), (rx - 1, rz, 0), (rx, rz - 1, 1), (rx - 2, rz, 0), (rx, rz - 2, 1)];
                    for (x, z, a) in need {
                        if x >= rx0 && z >= rz0 && x <= rx1 && z <= rz1 && !self.links.contains_key(&(x, z, a)) && self.region(t, x, z).is_some() {
                            self.waiting = true;
                            return false;
                        }
                    }
                    if host::clock() - t0 > budget_ms {
                        return false;
                    }
                    self.rescue(t, s);
                }
            }
            if self.queued.0 == 0 {
                host::next(self.handle, 2);
            }
            self.queued.1 = -1;
            self.queued.2 += 1;
            self.progress.0 = self.queued.2;
        }
    }

    /// settlements.js ensureArea: routes every road that may cross the cell rectangle, the regions from the focus
    /// outwards, this part's share of them (every parts-th), up to budget_ms; false if some are left.
    #[allow(clippy::too_many_arguments)]
    pub fn ensure_area(&mut self, t: &mut Terrain, i: i64, j: i64, w: i64, d: i64, budget_ms: f64, focus: Option<(f64, f64)>, part: usize, parts: usize, queue: bool) -> bool {
        let t0 = host::clock();
        let a = self.area;
        let (ci0, cj0, ci1, cj1) = (i.max(a[0]), j.max(a[1]), (i + w).min(a[2]), (j + d).min(a[3]));
        if ci1 <= ci0 || cj1 <= cj0 {
            return true;
        }
        let (i, j, w, d) = (ci0, cj0, ci1 - ci0, cj1 - cj0);
        let (rx0, rx1) = (floor_div(i, REGION) - 2, floor_div(i + w - 1, REGION) + 1);
        let (rz0, rz1) = (floor_div(j, REGION) - 2, floor_div(j + d - 1, REGION) + 1);
        let (fx, fz) = focus.unwrap_or((i as f64 + w as f64 / 2.0, j as f64 + d as f64 / 2.0));
        let (mx, mz) = (fx / REGION as f64, fz / REGION as f64);
        let mut order = Vec::new();
        for rx in rx0..=rx1 {
            for rz in rz0..=rz1 {
                let (x, z) = (rx as f64 + 0.5 - mx, rz as f64 + 0.5 - mz);
                order.push((rx, rz, x * x + z * z));
            }
        }
        order.sort_by(|p, q| p.2.partial_cmp(&q.2).unwrap_or(std::cmp::Ordering::Equal));
        if queue {
            return self.ensure_queued(t, &order, rx0, rz0, t0, budget_ms, parts);
        }
        let mine: Vec<(i64, i64)> = order.iter().enumerate().filter(|(k, _)| k % parts == part).map(|(_, o)| (o.0, o.1)).collect();
        self.progress = (0, mine.len() * 2);
        for &(rx, rz) in &mine {
            if self.region(t, rx, rz).is_some() {
                for axis in [0u8, 1] {
                    if self.links.contains_key(&(rx, rz, axis)) {
                        continue;
                    }
                    if host::clock() - t0 > budget_ms {
                        return false;
                    }
                    self.link(t, rx, rz, axis);
                }
            }
            self.progress.0 += 1;
        }
        for &(rx, rz) in &mine {
            if let Some(s) = self.region(t, rx, rz) {
                if rx > rx0 && rz > rz0 && !self.links.contains_key(&(rx, rz, 2)) {
                    if host::clock() - t0 > budget_ms {
                        return false;
                    }
                    self.rescue(t, s);
                }
            }
            self.progress.0 += 1;
        }
        true
    }

    /// world.js levelsIn: the levels of the corners i0..i0+w × j0..j0+d ((w + 1) × (d + 1), row by row).
    pub fn levels_in(&mut self, t: &mut Terrain, i0: i64, j0: i64, w: i64, d: i64) -> Vec<i16> {
        let mut out = vec![0i16; ((w + 1) * (d + 1)) as usize];
        for bi in floor_div(i0, BLOCK)..=floor_div(i0 + w, BLOCK) {
            for bj in floor_div(j0, BLOCK)..=floor_div(j0 + d, BLOCK) {
                let arr = self.block(t, bi, bj);
                let (a0, a1) = (i0.max(bi * BLOCK), (i0 + w).min(bi * BLOCK + BLOCK - 1));
                let (b0, b1) = (j0.max(bj * BLOCK), (j0 + d).min(bj * BLOCK + BLOCK - 1));
                for a in a0..=a1 {
                    let src = (a - bi * BLOCK) * BLOCK - bj * BLOCK;
                    let dst = (a - i0) * (d + 1) - j0;
                    for b in b0..=b1 {
                        out[(dst + b) as usize] = arr[(src + b) as usize];
                    }
                }
            }
        }
        out
    }

    // ---------- roads ----------
    fn neighbour(&mut self, t: &mut Terrain, rx: i64, rz: i64, axis: u8) -> Option<usize> {
        let h = hash(self.seed, rx, rz, if axis == 1 { 0x50a7 } else { 0xea57 });
        if (h % 1000) as f64 / 1000.0 >= LINK_CHANCE {
            return None;
        }
        for k in 1..=2 {
            let s = if axis == 1 { self.region(t, rx, rz + k) } else { self.region(t, rx + k, rz) };
            if s.is_some() {
                return s;
            }
        }
        None
    }

    fn port_pair(&self, a: usize, b: usize) -> Option<(usize, usize)> {
        let (mut best, mut best_score) = (None, f64::INFINITY);
        for (ka, pa) in self.sets[a].ports.iter().enumerate() {
            for (kb, pb) in self.sets[b].ports.iter().enumerate() {
                let (vx, vz) = ((pb.i - pa.i) as f64, (pb.j - pa.j) as f64);
                let l = (vx * vx + vz * vz).sqrt();
                let len = if l == 0.0 { 1.0 } else { l };
                let (da, db) = (pa.dir as usize, pb.dir as usize);
                let face = DX[da] as f64 * vx / len + DZ[da] as f64 * vz / len - DX[db] as f64 * vx / len - DZ[db] as f64 * vz / len;
                let score = vx.abs() + vz.abs() - 40.0 * face;
                if score < best_score {
                    best_score = score;
                    best = Some((ka, kb));
                }
            }
        }
        best
    }

    /// The grid of the search box (settlements.js box() and grid()) and the search on it: mode 0 the A*, 1 the
    /// flood fill (Some(empty) when reachable).
    #[allow(clippy::too_many_arguments)]
    fn search(&mut self, t: &mut Terrain, mode: u8, pa: Port, pb: Port, margin: i64, cliff_span: i64, run: i64, cut: i64, no_dir: bool, max_expanded: i64) -> Option<Vec<RoadCell>> {
        let i0 = pa.i.min(pb.i) - margin;
        let j0 = pa.j.min(pb.j) - margin;
        let w = pa.i.max(pb.i) + margin - i0 + 1;
        let d = pa.j.max(pb.j) + margin - j0 + 1;
        let l = self.levels_in(t, i0, j0, w, d);
        let list = self.settlements_in(t, i0, j0, w, d);
        let sets: Vec<i32> = list.iter().flat_map(|&k| {
            let s = &self.sets[k];
            [s.i as i32, s.j as i32, s.w as i32, s.d as i32]
        }).collect();
        let homes: Vec<i32> = self.homes.iter().flat_map(|h| [h.0 as i32, h.1 as i32]).collect();
        let spec = route::GridSpec {
            i0, j0, w, d, cliff_span, road_clear: ROAD_CLEAR, lake_bank: LAKE_BANK, settlements: &sets, homes: &homes,
            area: self.area, ports: [pa.i, pa.j, pb.i, pb.j], tunnels: t.tunnels(),
        };
        let (centre, wall, wtop) = route::build_grid(t, &spec, &l);
        if mode == 1 {
            let start = (pa.i - i0) * d + (pa.j - j0);
            let goal = (pb.i - i0) * d + (pb.j - j0);
            return if route::reachable(&wall, w, d, start, goal) { Some(Vec::new()) } else { None };
        }
        let p = route::Params {
            i0, j0, w, d, pai: pa.i, paj: pa.j, padir: pa.dir, pbi: pb.i, pbj: pb.j, run, cut, no_dir, max_expanded, near: NEAR,
            slope_cost: route::ROAD_COSTS.slope, turn_cost: route::ROAD_COSTS.turn, earth_cost: route::ROAD_COSTS.earth,
            bridge_cost: route::ROAD_COSTS.bridge, h_weight: H_WEIGHT,
            tunnels: t.tunnels(), tunnel_cost: route::ROAD_COSTS.tunnel, portal_cost: route::ROAD_COSTS.portal, grade: t.max_grade(),
        };
        route::route(&p, &l, &centre, &wall, &wtop).map(|path| {
            path.iter().map(|&(cell, level, kind)| (cell / d + i0, cell % d + j0, level, kind)).collect()
        })
    }

    #[allow(clippy::too_many_arguments)]
    fn route(&mut self, t: &mut Terrain, pa: Port, pb: Port, run: i64, margin: i64, max_expanded: i64, cut: i64, cliff_span: i64, no_dir: bool) -> Option<Vec<RoadCell>> {
        self.search(t, 0, pa, pb, margin, cliff_span, run, cut, no_dir, max_expanded)
    }

    fn reachable(&mut self, t: &mut Terrain, pa: Port, pb: Port, margin: i64) -> bool {
        self.search(t, 1, pa, pb, margin, CLIFF_SPAN, 1, 0, false, 0).is_some()
    }

    /// settlements.js findPath.
    fn find_path(&mut self, t: &mut Terrain, pa: Port, pb: Port, last: bool) -> Option<Vec<RoadCell>> {
        if let Some(p) = self.route(t, pa, pb, RUN, ROUTE_MARGIN, 40000, 0, CLIFF_SPAN, false) {
            return Some(p);
        }
        if !self.reachable(t, pa, pb, ROUTE_MARGIN_FAR) {
            return if last { self.long_route(t, pa, pb) } else { None };
        }
        if let Some(p) = self.route(t, pa, pb, RUN, ROUTE_MARGIN_WIDE, 40000, 0, CLIFF_SPAN, false) {
            return Some(p);
        }
        if let Some(p) = self.route(t, pa, pb, 1, ROUTE_MARGIN_WIDE, 300000, CUT_SMALL, CLIFF_SPAN, false) {
            return Some(p);
        }
        if let Some(p) = self.route(t, pa, pb, 1, ROUTE_MARGIN_FAR, 500000, CUT_BIG, CLIFF_SPAN, false) {
            return Some(p);
        }
        if last { self.long_route(t, pa, pb) } else { None }
    }

    fn long_route(&mut self, t: &mut Terrain, pa: Port, pb: Port) -> Option<Vec<RoadCell>> {
        if !self.reachable(t, pa, pb, ROUTE_MARGIN_LONG) {
            return None;
        }
        if let Some(p) = self.route(t, pa, pb, 1, ROUTE_MARGIN_LONG, 30000000, CUT_BIG, CLIFF_SPAN, true) {
            return Some(p);
        }
        self.route(t, pa, pb, 1, ROUTE_MARGIN_LONG, 30000000, CUT_DEEP, CLIFF_DEEP, true)
    }

    /// settlements.js link: the road from a region's settlement to its neighbour along an axis; returns its ends.
    pub fn link(&mut self, t: &mut Terrain, rx: i64, rz: i64, axis: u8) -> Option<(usize, usize)> {
        let key = (rx, rz, axis);
        if let Some(v) = self.links.get(&key) {
            return v.as_ref().map(|l| (l.a, l.b));
        }
        let a = self.region(t, rx, rz);
        let b = if a.is_some() { self.neighbour(t, rx, rz, axis) } else { None };
        let pair = match (a, b) {
            (Some(a), Some(b)) => self.port_pair(a, b),
            _ => None,
        };
        let (Some(a), Some(b), Some((ka, kb))) = (a, b, pair) else {
            self.links.insert(key, None);
            self.log.push((key, false));
            return None;
        };
        let (pa, pb) = (self.sets[a].ports[ka], self.sets[b].ports[kb]);
        let path = self.find_path(t, pa, pb, false);
        let ok = path.is_some();
        self.links.insert(key, path.map(|path| Link { a, b, pa: ka, pb: kb, path }));
        self.log.push((key, !ok));
        if ok { Some((a, b)) } else { None }
    }

    /// settlements.js rescue: a link to the nearest reachable settlement if none of the settlement's links found a road.
    pub fn rescue(&mut self, t: &mut Terrain, s: usize) {
        let (rx, rz) = (self.sets[s].rx, self.sets[s].rz);
        let key = (rx, rz, 2);
        if self.links.contains_key(&key) {
            return;
        }
        let mut mine = vec![self.link(t, rx, rz, 0), self.link(t, rx, rz, 1)];
        for k in 1..=2 {
            mine.push(self.link(t, rx - k, rz, 0));
            mine.push(self.link(t, rx, rz - k, 1));
        }
        let mut link = None;
        let mut isolated = false;
        if !mine.iter().any(|l| matches!(l, Some((a, b)) if *a == s || *b == s)) {
            let mut others = Vec::new();
            for dx in -2..=2 {
                for dz in -2..=2 {
                    if dx != 0 || dz != 0 {
                        if let Some(o) = self.region(t, rx + dx, rz + dz) {
                            others.push(o);
                        }
                    }
                }
            }
            let me = &self.sets[s];
            let (cx, cz) = (me.i as f64 + me.w as f64 / 2.0, me.j as f64 + me.d as f64 / 2.0);
            let d2 = |o: &Settlement| {
                let (x, z) = (o.i as f64 + o.w as f64 / 2.0 - cx, o.j as f64 + o.d as f64 / 2.0 - cz);
                x * x + z * z
            };
            others.sort_by(|&a, &b| {
                let (sa, sb) = (&self.sets[a], &self.sets[b]);
                let diff = d2(sa) - d2(sb);
                if diff != 0.0 && !diff.is_nan() {
                    if diff < 0.0 { std::cmp::Ordering::Less } else { std::cmp::Ordering::Greater }
                } else if sa.id < sb.id {
                    std::cmp::Ordering::Less
                } else {
                    std::cmp::Ordering::Greater
                }
            });
            for &o in others.iter().take(4) {
                let Some((ka, kb)) = self.port_pair(s, o) else { continue };
                let (pa, pb) = (self.sets[s].ports[ka], self.sets[o].ports[kb]);
                if let Some(path) = self.find_path(t, pa, pb, true) {
                    link = Some(Link { a: s, b: o, pa: ka, pb: kb, path });
                    break;
                }
            }
            if link.is_none() {
                isolated = true;
            }
        }
        self.links.insert(key, link);
        self.log.push((key, isolated));
    }

    /// settlements.js accept: a link decided elsewhere (another route worker), kept so it is not searched again.
    pub fn accept(&mut self, t: &mut Terrain, key: Key, data: Option<(usize, usize, Vec<RoadCell>)>) {
        if self.links.contains_key(&key) {
            return;
        }
        let Some((ka, kb, path)) = data else {
            self.links.insert(key, None);
            return;
        };
        let a = self.region(t, key.0, key.1);
        let b = if a.is_some() { self.neighbour(t, key.0, key.1, key.2) } else { None };
        let link = match (a, b) {
            (Some(a), Some(b)) => Some(Link { a, b, pa: ka, pb: kb, path }),
            _ => None,
        };
        self.links.insert(key, link);
    }

    // ---------- the 2D map ----------
    /// mapTile.js computeTileArrays: the heights (f32, (TILE + 2)², with a 1 pixel border), then the colours (rgba),
    /// the class and the landscape type of every pixel, one after the other in `out`.
    #[allow(clippy::too_many_arguments)]
    pub fn tile(&mut self, t: &mut Terrain, mpp: f64, tx: f64, tz: f64, area: [f64; 4], snow_line: f64, out: &mut Vec<u8>) {
        let n = TILE + 2;
        let (x0, z0) = (tx * TILE as f64 * mpp, tz * TILE as f64 * mpp);
        let rim = 1000.0;
        let approx = mpp >= 20.0;
        let mut heights = vec![0f32; n * n];
        for y in 0..n {
            let z = z0 + (y as f64 - 1.0 + 0.5) * mpp;
            let z_in = z >= area[1] - rim && z <= area[3] + rim;
            for x in 0..n {
                let wx = x0 + (x as f64 - 1.0 + 0.5) * mpp;
                heights[y * n + x] = if z_in && wx >= area[0] - rim && wx <= area[2] + rim { self.raw(t, wx, z, approx) as f32 } else { f32::NAN };
            }
        }
        let px = TILE * TILE;
        out.clear();
        out.resize(n * n * 4 + px * 6, 0);
        let (hb, rest) = out.split_at_mut(n * n * 4);
        let (data, rest) = rest.split_at_mut(px * 4);
        let (kind, biome_ix_out) = rest.split_at_mut(px);
        for (k, h) in heights.iter().enumerate() {
            hb[k * 4..k * 4 + 4].copy_from_slice(&h.to_le_bytes());
        }
        let lakes = t.lakes_in(x0, z0, x0 + TILE as f64 * mpp, z0 + TILE as f64 * mpp);
        let rivers = t.any_river_in(x0, z0, x0 + TILE as f64 * mpp, z0 + TILE as f64 * mpp);
        let at = |x: i64, y: i64| heights[((y + 1) as usize) * n + (x + 1) as usize] as f64;
        let per_cell = CELL / mpp;
        let mut buf = Vec::new();
        let seed = t.seed;
        for y in 0..TILE as i64 {
            for x in 0..TILE as i64 {
                let h = at(x, y);
                let level = (h + 0.5).floor();
                let p = (y as usize * TILE + x as usize) * 4;
                if h.is_nan() {
                    data[p] = 0x1c;
                    data[p + 1] = 0x22;
                    data[p + 2] = 0x2c;
                    data[p + 3] = 255;
                    continue;
                }
                let gx = at(x + 1, y) - at(x - 1, y);
                let gz = at(x, y + 1) - at(x, y - 1);
                let steep = ((gx * gx + gz * gz).sqrt() / 2.0) * per_cell;
                let wx = x0 + (x as f64 + 0.5) * mpp;
                let wz = z0 + (y as f64 + 0.5) * mpp;
                let moisture = fbm(seed.wrapping_add(51), wx / 5200.0, wz / 5200.0, 3);
                let bi = biome_ix(level, steep, moisture, snow_line);
                let [mut r, mut g, mut b] = BIOME_RGB[bi];
                let lake = if level > 0.0 && !lakes.is_empty() { lake_at(t, wx, wz, &mut buf) } else { None };
                let q = y as usize * TILE + x as usize;
                let river = if level > 0.0 && rivers { t.river_surface_at(wx, wz) } else { None };
                match lake {
                    _ if matches!(river, Some(s) if level < s) => {
                        kind[q] = 2;
                        r = 74.0;
                        g = 134.0;
                        b = 184.0;
                    }
                    Some(l) if level < l.surface => {
                        kind[q] = 2;
                        let d = js_min(1.0, (l.surface - h) / 20.0);
                        r = 79.0 - 32.0 * d;
                        g = 136.0 - 48.0 * d;
                        b = 184.0 - 48.0 * d;
                    }
                    _ if level <= 0.0 => {
                        kind[q] = 1;
                        let d = js_min(1.0, -h / 120.0);
                        r = 79.0 - 32.0 * d;
                        g = 136.0 - 48.0 * d;
                        b = 184.0 - 48.0 * d;
                    }
                    _ => {
                        kind[q] = 3;
                        biome_ix_out[q] = bi as u8;
                        let shade = js_max(0.55, js_min(1.3, 1.0 + ((at(x - 1, y - 1) - at(x + 1, y + 1)) / (mpp * 2.0)) * 2.2));
                        r *= shade;
                        g *= shade;
                        b *= shade;
                        let c0 = (h / 100.0).floor();
                        if c0 != (at(x + 1, y) / 100.0).floor() || c0 != (at(x, y + 1) / 100.0).floor() {
                            r *= 0.7;
                            g *= 0.7;
                            b *= 0.7;
                        }
                    }
                }
                data[p] = clamp_u8(r);
                data[p + 1] = clamp_u8(g);
                data[p + 2] = clamp_u8(b);
                data[p + 3] = 255;
            }
        }
    }
}

/// Math.min / Math.max: NaN if either is NaN (Rust's min / max ignore it).
fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.min(b) }
}
fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.max(b) }
}

/// A Uint8ClampedArray store: NaN 0, clamped, rounded half to even.
fn clamp_u8(v: f64) -> u8 {
    if v.is_nan() || v <= 0.0 {
        0
    } else if v >= 255.0 {
        255
    } else {
        v.round_ties_even() as u8
    }
}

/// settlements.js site: how good a spot is (smaller is better) and its pad level, or None.
fn site(t: &mut Terrain, i: i64, j: i64, w: i64, d: i64, buf: &mut Vec<Lake>) -> Option<(f64, f64)> {
    let step = 1.max(w.min(d) / 4);
    let m = (PAD_EDGE + 2) as f64 * CELL;
    let lakes = t.lakes_in(i as f64 * CELL - m, j as f64 * CELL - m, (i + w) as f64 * CELL + m, (j + d) as f64 * CELL + m);
    for l in &lakes {
        let mut a = -PAD_EDGE - 2;
        while a <= w + PAD_EDGE + 2 {
            let mut b = -PAD_EDGE - 2;
            while b <= d + PAD_EDGE + 2 {
                if (t.lake_s(l, (i + a) as f64 * CELL, (j + b) as f64 * CELL) - 1.0) * l.r < LAKE_BANK {
                    return None;
                }
                b += 3;
            }
            a += 3;
        }
    }
    let (mut min, mut max, mut sum, mut n) = (f64::INFINITY, f64::NEG_INFINITY, 0.0, 0.0);
    let mut a = 0;
    while a <= w {
        let mut b = 0;
        while b <= d {
            let v = level_at(t, i + a, j + b);
            if is_water(t, i + a, j + b, v, buf) {
                return None;
            }
            if v < min {
                min = v;
            }
            if v > max {
                max = v;
            }
            sum += v;
            n += 1.0;
            b += step;
        }
        a += step;
    }
    let limit = 3.max(w.min(d) / 4) as f64;
    if max - min > limit {
        return None;
    }
    let mut coast = 0.0;
    for (ox, oz) in [(-1.0, 0.0), (1.0, 0.0), (0.0, -1.0), (0.0, 1.0)] {
        let ci = i as f64 + w as f64 / 2.0 + ox * (w as f64 / 2.0 + 120.0);
        let cj = j as f64 + d as f64 / 2.0 + oz * (d as f64 / 2.0 + 120.0);
        if level_at(t, ci.floor() as i64, cj.floor() as i64) <= 0.0 {
            coast = 1.0;
        }
    }
    let pad = 1.0f64.max((sum / n + 0.5).floor());
    Some(((max - min) / limit - coast * 0.6, pad))
}
