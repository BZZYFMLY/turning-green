//! The industrial buildings of the study and their roads (study/terrain-gen/src/gen/industry.js), operation for
//! operation: the same candidate order, the same build probe, the same A* with the same binary heap (its ties decide
//! the road), and the network cells in their insertion order, so it places the same buildings and lays the same roads
//! as the JavaScript (which stays the reference; `npm run check` compares the two).
use std::collections::{HashMap, HashSet};
use std::hash::{BuildHasherDefault, Hasher};

use crate::fields::{Fields, Src};
use crate::noise::hash3;
use crate::probe::probe;
use crate::terrain::CELL;
use crate::veg::Bld;
use crate::world::is_water;

const RING_MIN: i64 = 45;
const RING_MAX: i64 = 80;
const STEP: usize = 3;
const LINK_REACH: i64 = 60;
const START_REACH: i64 = 400;
const DX: [i64; 4] = [0, 1, 0, -1];
const DZ: [i64; 4] = [-1, 0, 1, 0];
const TURN: f64 = 2.0;

/// A fast hasher for the search's integer keys (the std SipHash dominates otherwise).
#[derive(Default)]
struct Fast(u64);
impl Hasher for Fast {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, bytes: &[u8]) {
        for &b in bytes {
            self.0 = (self.0.rotate_left(5) ^ b as u64).wrapping_mul(0x51_7c_c1_b7_27_22_0a_95);
        }
    }
    fn write_i64(&mut self, v: i64) {
        self.0 = (self.0.rotate_left(5) ^ v as u64).wrapping_mul(0x51_7c_c1_b7_27_22_0a_95);
    }
}
type FastMap<K, V> = HashMap<K, V, BuildHasherDefault<Fast>>;

/// The water of a search box: whether lakes and rivers reach into it, and the corners already asked.
struct Wet {
    lakes: bool,
    rivers: bool,
    corners: FastMap<(i64, i64), bool>,
}

/// A building kind: its footprint (cells) and its road port's x offset from the footprint's middle (m).
#[derive(Clone, Copy)]
pub struct Kind {
    pub w: i64,
    pub d: i64,
    pub px: f64,
}

#[derive(Clone, Copy)]
pub struct Port {
    pub i: i64,
    pub j: i64,
    pub dir: i64,
}

/// A placed building: its kind (the start kinds first, then the industrial ones), footprint, home and port.
#[derive(Clone, Copy)]
pub struct Site {
    pub kind: usize,
    pub i: i64,
    pub j: i64,
    pub w: i64,
    pub d: i64,
    pub home: usize,
    pub port: Port,
}

/// A road: its cells (i, j, level) and the ports at its ends.
pub struct Link {
    pub path: Vec<(i64, i64, i64)>,
    pub pa: Port,
    pub pb: Port,
}

/// A home's network: its cells in the order they were added (industry.js iterates its Set in that order).
#[derive(Default)]
struct Net {
    order: Vec<(i64, i64)>,
    set: HashSet<(i64, i64)>,
    linked: bool,
}

impl Net {
    fn add(&mut self, c: (i64, i64)) {
        if self.set.insert(c) {
            self.order.push(c);
        }
    }
}

pub struct Industry {
    seed: i32,
    pub sites: Vec<Site>,
    /// the buildings standing (those of the page at place time, then the placed ones)
    blds: Vec<Bld>,
    nets: Vec<Net>,
    next: usize,
}

/// industry.js portOf (all ports face +z, unturned)
fn port_of(k: &Kind, i: i64, j: i64) -> Port {
    Port { i: (((i as f64 + k.w as f64 / 2.0) * CELL + k.px) / CELL).floor() as i64, j: j + k.d, dir: 2 }
}

fn overlaps(b: &Bld, i: i64, j: i64, w: i64, d: i64) -> bool {
    b.0 < i + w && b.0 + b.2 > i && b.1 < j + d && b.1 + b.3 > j
}

impl Industry {
    /// industry.js createIndustry: the start buildings (di, dj, kind) of every home first.
    pub fn new(s: &mut Src, seed: i32, starts: &[(i64, i64, Kind)], blds: Vec<Bld>) -> Industry {
        let mut sites = Vec::new();
        let homes = s.sm.homes.clone();
        for (k, &(hi, hj)) in homes.iter().enumerate() {
            for (n, &(di, dj, kind)) in starts.iter().enumerate() {
                let (i, j) = (hi + di, hj + dj);
                sites.push(Site { kind: n, i, j, w: kind.w, d: kind.d, home: k, port: port_of(&kind, i, j) });
            }
        }
        Industry { seed, sites, blds, nets: homes.iter().map(|_| Net::default()).collect(), next: 0 }
    }

    pub fn linked(&self) -> Vec<bool> {
        self.nets.iter().map(|n| n.linked).collect()
    }

    /// industry.js place: the industrial kinds (indices after the start kinds) around every home.
    pub fn place(&mut self, s: &mut Src, fs: &mut Fields, kinds: &[Kind], first: usize) {
        let homes = s.sm.homes.clone();
        for (k, &(hi, hj)) in homes.iter().enumerate() {
            let mut cand = Vec::new();
            for a in (-RING_MAX..=RING_MAX).step_by(STEP) {
                for b in (-RING_MAX..=RING_MAX).step_by(STEP) {
                    let r2 = a * a + b * b;
                    if r2 < RING_MIN * RING_MIN || r2 > RING_MAX * RING_MAX {
                        continue;
                    }
                    cand.push((a, b, r2, hash3(self.seed ^ 0x1d5, (hi + a) as i32, (hj + b) as i32)));
                }
            }
            cand.sort_by(|p, q| p.2.cmp(&q.2).then(p.3.cmp(&q.3)));
            for (n, kind) in kinds.iter().enumerate() {
                for &(a, b, _, _) in &cand {
                    let i = hi + a - (kind.w >> 1);
                    let j = hj + b - (kind.d >> 1);
                    if self.blds.iter().any(|r| overlaps(r, i - 1, j - 1, kind.w + 2, kind.d + 3)) {
                        continue;
                    }
                    let inside: Vec<Bld> = self.blds.iter().copied().filter(|r| overlaps(r, i, j, kind.w, kind.d + 1)).collect();
                    if probe(s, fs, &inside, i, j, kind.w, kind.d + 1).reasons != 0 {
                        continue;
                    }
                    self.blds.push((i, j, kind.w, kind.d));
                    self.sites.push(Site { kind: first + n, i, j, w: kind.w, d: kind.d, home: k, port: port_of(kind, i, j) });
                    break;
                }
            }
        }
    }

    /// industry.js cellLevel: dry, no building, settlement or cliff; its level
    fn cell_level(&self, s: &mut Src, wet: &mut Wet, i: i64, j: i64) -> Option<i64> {
        if self.blds.iter().any(|r| overlaps(r, i, j, 1, 1)) || !s.sm.settlements_in(s.t, i, j, 1, 1).is_empty() {
            return None;
        }
        let c = [s.level(i, j), s.level(i + 1, j), s.level(i, j + 1), s.level(i + 1, j + 1)];
        let hi = c[0].max(c[1]).max(c[2]).max(c[3]);
        let lo = c[0].min(c[1]).min(c[2]).min(c[3]);
        if hi - lo > 2.0 {
            return None;
        }
        for (q, (a, b)) in [(i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1)].into_iter().enumerate() {
            // (world.rs is_water; with no lake or river in the box only the sea)
            let w = if !wet.lakes && !wet.rivers {
                c[q] <= 0.0
            } else if let Some(&w) = wet.corners.get(&(a, b)) {
                w
            } else {
                let w = is_water(s.t, a, b, c[q], &mut s.buf);
                wet.corners.insert((a, b), w);
                w
            };
            if w {
                return None;
            }
        }
        Some(((c[0] + c[1] + c[2] + c[3]) / 4.0 + 0.5).floor() as i64)
    }

    /// industry.js roadLevel: a road cell's level; for a port, the ground
    fn road_level(&self, s: &mut Src, wet: &mut Wet, i: i64, j: i64) -> i64 {
        s.roads.roads_in(i, j, 1, 1, &mut s.tmp);
        if s.tmp.len() >= 4 {
            return s.tmp[3] as i64;
        }
        match self.cell_level(s, wet, i, j) {
            Some(l) => l,
            None => s.level(i, j) as i64,
        }
    }

    /// industry.js search: the cheapest road from a port to a target cell (A* with turns), in the box of `reach`.
    fn search(&self, s: &mut Src, port: Port, is_target: &dyn Fn(&mut Src, i64, i64) -> bool, reach: i64, goal: Option<(i64, i64)>) -> Option<Link> {
        let (i0, j0, w) = (port.i - reach, port.j - reach, 2 * reach + 1);
        let (x0, z0, x1, z1) = (i0 as f64 * CELL, j0 as f64 * CELL, (i0 + w + 1) as f64 * CELL, (j0 + w + 1) as f64 * CELL);
        let mut wet = Wet {
            lakes: !s.t.lakes_in(x0, z0, x1, z1).is_empty(),
            rivers: s.t.any_river_in(x0 - 50.0, z0 - 50.0, x1 + 50.0, z1 + 50.0),
            corners: FastMap::default(),
        };
        let mut lv: FastMap<(i64, i64), Option<i64>> = FastMap::default();
        let mut level = |s: &mut Src, i: i64, j: i64| -> Option<i64> {
            if let Some(&l) = lv.get(&(i, j)) {
                return l;
            }
            let l = if is_target(s, i, j) { Some(self.road_level(s, &mut wet, i, j)) } else { self.cell_level(s, &mut wet, i, j) };
            lv.insert((i, j), l);
            l
        };
        let h = |i: i64, j: i64| match goal {
            Some((gi, gj)) => ((i - gi).abs() + (j - gj).abs()) as f64,
            None => 0.0,
        };
        let key = |i: i64, j: i64, d: i64| ((i - i0) * w + (j - j0)) * 4 + d;
        let mut g: FastMap<i64, f64> = FastMap::default();
        let mut prev: FastMap<i64, i64> = FastMap::default();
        let mut heap: Vec<(f64, i64)> = Vec::new();
        // industry.js push and pop: the same binary heap, so the same ties come first
        let push = |heap: &mut Vec<(f64, i64)>, st: i64, f: f64| {
            heap.push((f, st));
            let mut k = heap.len() - 1;
            while k > 0 {
                let p = (k - 1) >> 1;
                if heap[p].0 <= heap[k].0 {
                    break;
                }
                heap.swap(p, k);
                k = p;
            }
        };
        let pop = |heap: &mut Vec<(f64, i64)>| -> (f64, i64) {
            let top = heap[0];
            let last = heap.pop().unwrap();
            if !heap.is_empty() {
                heap[0] = last;
                let mut k = 0;
                loop {
                    let (l, r) = (2 * k + 1, 2 * k + 2);
                    let mut m = k;
                    if l < heap.len() && heap[l].0 < heap[m].0 {
                        m = l;
                    }
                    if r < heap.len() && heap[r].0 < heap[m].0 {
                        m = r;
                    }
                    if m == k {
                        break;
                    }
                    heap.swap(m, k);
                    k = m;
                }
            }
            top
        };
        level(s, port.i, port.j)?;
        let s0 = key(port.i, port.j, port.dir);
        g.insert(s0, 0.0);
        push(&mut heap, s0, h(port.i, port.j));
        let mut expanded = 0;
        while !heap.is_empty() && { expanded += 1; expanded - 1 < 400000 } {
            let (_, st) = pop(&mut heap);
            let d = st & 3;
            let cell = st >> 2;
            let i = i0 + cell.div_euclid(w);
            let j = j0 + cell.rem_euclid(w);
            let gs = g[&st];
            if st != s0 && is_target(s, i, j) {
                let mut path = Vec::new();
                let mut q = Some(st);
                while let Some(qq) = q {
                    let c = qq >> 2;
                    let (ci, cj) = (i0 + c.div_euclid(w), j0 + c.rem_euclid(w));
                    path.push((ci, cj, level(s, ci, cj).unwrap()));
                    q = prev.get(&qq).copied();
                }
                path.reverse();
                let a = if path.len() >= 2 { path[path.len() - 2] } else { path[0] };
                let b = path[path.len() - 1];
                let din = if b.0 > a.0 { 1 } else if b.0 < a.0 { 3 } else if b.1 > a.1 { 2 } else { 0 };
                return Some(Link { pa: port, pb: Port { i: b.0, j: b.1, dir: din }, path });
            }
            let here = level(s, i, j).unwrap();
            for nd in 0..4 {
                if nd == (d + 2) % 4 && st != s0 {
                    continue;
                }
                let (ni, nj) = (i + DX[nd as usize], j + DZ[nd as usize]);
                if ni < i0 || nj < j0 || ni >= i0 + w || nj >= j0 + w {
                    continue;
                }
                let Some(nl) = level(s, ni, nj) else { continue };
                if (nl - here).abs() > 1 {
                    continue;
                }
                let ns = key(ni, nj, nd);
                let ng = gs + 1.0 + if nd == d { 0.0 } else { TURN };
                if ng >= *g.get(&ns).unwrap_or(&f64::INFINITY) {
                    continue;
                }
                g.insert(ns, ng);
                prev.insert(ns, st);
                push(&mut heap, ns, ng + h(ni, nj));
            }
        }
        None
    }

    /// industry.js nextRoad: Err(()) when every building has had its turn.
    pub fn next_road(&mut self, s: &mut Src) -> Result<Option<Link>, ()> {
        if self.next >= self.sites.len() {
            return Err(());
        }
        let site = self.sites[self.next];
        self.next += 1;
        let net = &self.nets[site.home];
        let link = if net.order.is_empty() {
            None
        } else {
            let cells = net.set.clone();
            self.search(s, site.port, &|_, i, j| cells.contains(&(i, j)), LINK_REACH, None)
        };
        let net = &mut self.nets[site.home];
        net.add((site.port.i, site.port.j));
        if let Some(l) = &link {
            for c in &l.path {
                net.add((c.0, c.1));
            }
        }
        Ok(link)
    }

    /// industry.js linkHome: the road from a home's network to the nearest settlement road.
    pub fn link_home(&mut self, s: &mut Src, k: usize) -> Option<Link> {
        if self.nets[k].linked {
            return None;
        }
        let (hi, hj) = s.sm.homes[k];
        s.roads.roads_in(hi - START_REACH, hj - START_REACH, 2 * START_REACH + 1, 2 * START_REACH + 1, &mut s.tmp);
        let mut best = None;
        let mut bd = i64::MAX;
        for c in s.tmp.chunks_exact(4) {
            let (ri, rj) = (c[0] as i64, c[1] as i64);
            if self.nets[k].set.contains(&(ri, rj)) {
                continue;
            }
            let dd = (ri - hi).abs() + (rj - hj).abs();
            if dd < bd {
                bd = dd;
                best = Some((ri, rj));
            }
        }
        let best = best?;
        let mut from = None;
        let mut fd = i64::MAX;
        for &(ci, cj) in &self.nets[k].order {
            let dd = (ci - best.0).abs() + (cj - best.1).abs();
            if dd < fd {
                fd = dd;
                from = Some((ci, cj));
            }
        }
        let from = from?;
        let cells = self.nets[k].set.clone();
        let is_road = |s: &mut Src, i: i64, j: i64| !cells.contains(&(i, j)) && s.any_road(i, j, 1, 1);
        let mut link = None;
        for dir in 0..4 {
            link = self.search(s, Port { i: from.0, j: from.1, dir }, &is_road, START_REACH.min(fd + 40), Some(best));
            if link.is_some() {
                break;
            }
        }
        let link = link?;
        let net = &mut self.nets[k];
        net.linked = true;
        for c in &link.path {
            net.add((c.0, c.1));
        }
        Some(link)
    }
}
