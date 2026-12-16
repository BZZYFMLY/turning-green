// The terrain generator of study/terrain-gen/src/gen/terrain.js (createTerrain), operation for operation, so the
// heights are the same bits as in JavaScript. Keep the two in step: `npm run check` in study/terrain-gen compares
// them (the added groups, the lakes and the levels of many boxes) on every run.
use crate::noise::{fbm, fbm_pair, hash3, ridged, smoothstep, to_i32, Rng};
use crate::rivers::{self, Domain, River, Rivers};
use crate::fasthash::FastMap;

pub const CELL: f64 = 5.0;
/// river_cells: cells per block side
pub const RIVER_BLOCK: i64 = 64;
const LAKE_REGION: f64 = 4000.0;
const LAKE_DAM: f64 = 80.0;
const LAKE_FALL: f64 = 150.0;
const LAKE_FALL_SLOPE: f64 = 0.4;
const LAT: f64 = 20.0;
// canyons (terrain.js)
const CANYON_SCALE: f64 = 3500.0;
const CANYON_FLOOR: f64 = 0.01;
const CANYON_SIDE: f64 = 0.033;
const CANYON_FLOOR_MIN: f64 = 8.0;
/// metres: the guarantee zone edge strays this far from its circle (terrain.js HOME_WARP)
const HOME_WARP: f64 = 200.0;
const CANYON_REACH: f64 = 0.07;
/// the smooth values per lattice point: height, continentality, terrace mask, canyon mask, canyon line
const LS: usize = 5;
const WARP: f64 = 1800.0;
const TILE: f64 = 2000.0;

#[inline]
fn lake_reach(r: f64) -> f64 {
    (r + LAKE_DAM + LAKE_FALL) / 0.75 + 10.0
}

/// The tuning (config.js), in the order of CFG_KEYS in study/terrain-gen/src/gen/wasm.js.
#[derive(Clone, Copy, Default)]
pub struct Cfg {
    pub sea_threshold: f64,
    pub cont_scale: f64,
    pub land_bias: f64,
    pub land_bias_radius: f64,
    pub coast_height: f64,
    pub sea_depth: f64,
    pub hill_scale: f64,
    pub hill_start: f64,
    pub hill_amount: f64,
    pub mount_start: f64,
    pub group_height: f64,
    pub chain_region: f64,
    pub chain_chance: f64,
    pub chain_min_len: f64,
    pub chain_max_len: f64,
    pub chain_half_width: f64,
    pub chain_peak_min: f64,
    pub chain_peak_max: f64,
    pub pass_drop: f64,
    pub max_peak: f64,
    pub terrace_start: f64,
    pub terrace_step: f64,
    pub home_zone: f64,
    pub home_band: f64,
    pub mountain_clear: f64,
    pub mountain_near: f64,
    pub lake_chance: f64,
    pub lake_min_size: f64,
    pub lake_max_size: f64,
    pub canyon_depth: f64,
    pub camera_range: f64,
    pub river_chance: f64,
    pub river_source_min: f64,
    /// settlements.js: the roads may go through tunnels (1) or not (0)
    pub tunnels: f64,
    /// settlements.js maxGrade: the steepest road in % (gradeRule)
    pub road_max_grade: f64,
}

pub const CFG_LEN: usize = 35;

impl Cfg {
    pub fn from_slice(v: &[f64]) -> Cfg {
        Cfg {
            sea_threshold: v[0],
            cont_scale: v[1],
            land_bias: v[2],
            land_bias_radius: v[3],
            coast_height: v[4],
            sea_depth: v[5],
            hill_scale: v[6],
            hill_start: v[7],
            hill_amount: v[8],
            mount_start: v[9],
            group_height: v[10],
            chain_region: v[11],
            chain_chance: v[12],
            chain_min_len: v[13],
            chain_max_len: v[14],
            chain_half_width: v[15],
            chain_peak_min: v[16],
            chain_peak_max: v[17],
            pass_drop: v[18],
            max_peak: v[19],
            terrace_start: v[20],
            terrace_step: v[21],
            home_zone: v[22],
            home_band: v[23],
            mountain_clear: v[24],
            mountain_near: v[25],
            lake_chance: v[26],
            lake_min_size: v[27],
            lake_max_size: v[28],
            canyon_depth: v[29],
            camera_range: v[30],
            river_chance: v[31],
            river_source_min: v[32],
            tunnels: v[33],
            road_max_grade: v[34],
        }
    }
}

#[derive(Clone, Copy)]
pub struct Segment {
    pub ax: f64,
    pub az: f64,
    pub bx: f64,
    pub bz: f64,
    ha: f64,
    hb: f64,
    pub w: f64,
}

#[derive(Clone, Copy)]
pub struct Bump {
    pub x: f64,
    pub z: f64,
    pub r: f64,
    pub h: f64,
}

#[derive(Clone, Copy)]
pub struct Lake {
    pub rx: i32,
    pub rz: i32,
    pub x: f64,
    pub z: f64,
    pub r: f64,
    pub surface: f64,
    pub depth: f64,
    pub scale: f64,
}

#[derive(Clone, Copy)]
struct Home {
    x: f64,
    z: f64,
}

pub struct Terrain {
    pub seed: i32,
    cfg: Cfg,
    sc: f64,
    mountain_clear: f64,
    homes: Vec<Home>,
    home_level: Vec<f64>,
    cx: f64,
    cz: f64,
    pub bumps: Vec<Bump>,
    dirs: [[f64; 2]; 16],
    chain_cache: FastMap<(i32, i32), Vec<Segment>>,
    tile_cache: FastMap<(i32, i32), Vec<Segment>>,
    /// the chain segments of the tile chain_height asked last
    last_tile: (Option<(i32, i32)>, Vec<Segment>),
    lake_cache: FastMap<(i32, i32), Option<Lake>>,
    /// the lattice values of single points (as terrain.js latPool: many queries share the lattice corners)
    lat_cache: FastMap<(i64, i64), [f64; LS]>,
    /// river_cells: the river surfaces at the cell centres, per block of cells
    river_blocks: FastMap<(i64, i64), Option<Box<[f32]>>>,
    /// raw_grid's lattice buffer, kept between the calls
    grid_lat: Vec<f64>,
    /// the playing area (terrain.js rules.area)
    pub area: Domain,
    rivers: Option<Rivers>,
}

/// homes.js homesFor: the cells of the n homes.
fn homes_for(seed: i32, n: usize, s: f64, j: f64) -> Vec<(f64, f64)> {
    let mut r = Rng::new((seed ^ 0x40e5) as u32);
    let cells: [(f64, f64); 8] = [(0.0, 0.0), (1.0, 0.0), (0.0, 1.0), (2.0, 2.0), (2.0, 0.0), (2.0, 1.0), (0.0, 2.0), (1.0, 2.0)];
    let mut out = Vec::new();
    for k in 0..n.min(8) {
        if k == 0 {
            out.push((0.0, 0.0));
            continue;
        }
        let (ci, cj) = cells[k];
        let mut at = |c: f64| {
            let x = (r.next() * (j + 1.0)).floor();
            if c != 0.0 { c * s + (c - 1.0) * j + x } else { -x }
        };
        let i = at(ci);
        let jj = at(cj);
        out.push((i, jj));
    }
    out
}

#[inline]
fn jmax(a: f64, b: f64) -> f64 {
    if b > a { b } else { a }
}
#[inline]
fn jmin(a: f64, b: f64) -> f64 {
    if b < a { b } else { a }
}

impl Terrain {
    /// Whether the roads may go through tunnels (cfg.tunnels).
    pub fn tunnels(&self) -> bool {
        self.cfg.tunnels != 0.0
    }

    /// The steepest road in % (settlements.js maxGrade; the route rounds it).
    pub fn max_grade(&self) -> i64 {
        self.cfg.road_max_grade.round() as i64
    }

    /// The number of homes (homes.js homesFor, computed in `new`).
    pub fn home_count(&self) -> usize {
        self.homes.len()
    }

    /// The k-th home's position in metres (x, z): its cell times CELL.
    pub fn home_xz(&self, k: usize) -> (f64, f64) {
        (self.homes[k].x, self.homes[k].z)
    }

    pub fn new(seed: i32, cfg: Cfg, home_spacing: f64, home_jitter: f64, players: usize) -> Terrain {
        let homes: Vec<Home> = homes_for(seed, players, home_spacing, home_jitter)
            .into_iter()
            .map(|(i, j)| Home { x: i * CELL, z: j * CELL })
            .collect();
        let sc = home_spacing / 1000.0;
        let clear = jmax(cfg.home_zone + cfg.home_band + 300.0, cfg.mountain_clear * sc);
        let mountain_free = clear - 200.0;
        let mountain_near = jmax(cfg.mountain_near * sc, clear + 3000.0);
        let bump_radius = jmax(800.0, 1600.0 * sc);
        let (mut cx, mut cz) = (0.0, 0.0);
        for h in &homes {
            cx += h.x;
            cz += h.z;
        }
        cx /= homes.len() as f64;
        cz /= homes.len() as f64;
        // 16 directions from an exact rotation by 22.5° (as terrain.js DIRS)
        let mut dirs = [[0.0; 2]; 16];
        {
            let (c, s) = (0.9238795325112867, 0.3826834323650898);
            let (mut x, mut z) = (1.0f64, 0.0f64);
            for d in dirs.iter_mut() {
                *d = [x, z];
                let nx = c * x - s * z;
                z = s * x + c * z;
                x = nx;
            }
        }
        let mut t = Terrain {
            seed,
            cfg,
            sc,
            mountain_clear: clear,
            homes,
            home_level: Vec::new(),
            cx,
            cz,
            bumps: Vec::new(),
            dirs,
            chain_cache: FastMap::default(),
            tile_cache: FastMap::default(),
            last_tile: (None, Vec::new()),
            lake_cache: FastMap::default(),
            lat_cache: FastMap::default(),
            grid_lat: Vec::new(),
            river_blocks: FastMap::default(),
            area: {
                let mid = |k: f64| (k * (home_spacing + home_jitter) - home_jitter / 2.0) * CELL;
                let cr = cfg.camera_range * sc;
                Domain { x0: mid(0.0) - cr, z0: mid(0.0) - cr, x1: mid(2.0) + cr, z1: mid(2.0) + cr }
            },
            rivers: None,
        };
        t.home_level = (0..t.homes.len())
            .map(|k| {
                let c = t.continent(t.homes[k].x, t.homes[k].z);
                jmin(40.0, jmax(4.0, c * cfg.coast_height + 2.0))
            })
            .collect();

        // a mountain group 2–6 km from every home where the seed gave none (4.5)
        for k in 0..t.homes.len() {
            let h = t.homes[k];
            let mut max = 0.0;
            let mut rad = mountain_free;
            while rad <= mountain_near {
                for d in 0..16 {
                    let [dx, dz] = t.dirs[d];
                    let x = h.x + dx * rad;
                    let z = h.z + dz * rad;
                    let c = t.continent(x, z);
                    let cl = t.mountain_clear_at(x, z);
                    let v = t.natural_full(x, z, c, cl);
                    if v > max {
                        max = v;
                    }
                }
                rad += 1000.0 * jmin(1.0, sc);
            }
            if max >= 150.0 {
                continue;
            }
            let mut r = Rng::new(hash3(seed ^ 0xb0b, k as i32, 7));
            let start = (r.next() * 16.0).floor() as usize;
            let height = 380.0 + 160.0 * r.next();
            let radius = bump_radius;
            let clearance = clear + 0.85 * radius;
            'search: for min_land in [0.02, -0.12, -0.3] {
                let mut dist = clear + 1200.0 * sc;
                while dist <= mountain_near - 200.0 {
                    for n in 0..16 {
                        let [dx, dz] = t.dirs[(start + n * 5) % 16];
                        let x = h.x + dx * dist;
                        let z = h.z + dz * dist;
                        let c = t.continent(x, z);
                        if c < min_land {
                            continue;
                        }
                        if t.nearest_home(x, z).0 < clearance {
                            continue;
                        }
                        let extra = if c < 0.0 { -c * cfg.sea_depth * 4.0 } else { 0.0 };
                        t.bumps.push(Bump { x, z, r: radius, h: height + extra });
                        break 'search;
                    }
                    dist += 400.0 * jmin(1.0, sc);
                }
            }
        }
        t
    }

    // ---- mountain chains ----
    fn chains_of(&mut self, rx: i32, rz: i32) -> Vec<Segment> {
        if let Some(s) = self.chain_cache.get(&(rx, rz)) {
            return s.clone();
        }
        let cfg = self.cfg;
        let mut segs = Vec::new();
        let mut r = Rng::new(hash3(self.seed ^ 0x5eed, rx, rz));
        if r.next() < cfg.chain_chance {
            let rr = cfg.chain_region;
            let mut x = (rx as f64 + r.next()) * rr;
            let mut z = (rz as f64 + r.next()) * rr;
            let (mut dx, mut dz, mut len2) = (0.0f64, 0.0f64, 0.0f64);
            while len2 < 0.05 || len2 > 1.0 {
                dx = 2.0 * r.next() - 1.0;
                dz = 2.0 * r.next() - 1.0;
                len2 = dx * dx + dz * dz;
            }
            let mut l = len2.sqrt();
            dx /= l;
            dz /= l;
            let length = cfg.chain_min_len + (cfg.chain_max_len - cfg.chain_min_len) * r.next();
            let n = jmax(3.0, (length / 2000.0).floor()) as i32;
            let peak = cfg.chain_peak_min + (cfg.chain_peak_max - cfg.chain_peak_min) * r.next();
            let w = cfg.chain_half_width * (0.8 + 0.4 * r.next());
            let mut pts: Vec<(f64, f64, f64)> = Vec::new();
            for k in 0..=n {
                let mut h = peak * (0.78 + 0.22 * r.next());
                if k > 0 && k < n && r.next() < 0.3 {
                    h -= cfg.pass_drop * (0.7 + 0.6 * r.next());
                }
                let taper = smoothstep(0.0, 2.5, k.min(n - k) as f64);
                pts.push((x, z, h * (0.25 + 0.75 * taper)));
                let turn = (r.next() - 0.5) * 0.5;
                let nx = dx - turn * dz;
                let nz = dz + turn * dx;
                l = (nx * nx + nz * nz).sqrt();
                dx = nx / l;
                dz = nz / l;
                x += dx * 2000.0;
                z += dz * 2000.0;
            }
            for k in 0..n as usize {
                let a = pts[k];
                let b = pts[k + 1];
                segs.push(Segment { ax: a.0, az: a.1, bx: b.0, bz: b.1, ha: a.2, hb: b.2, w });
                if k > 0 && r.next() < 0.28 {
                    let sign = if r.next() < 0.5 { 1.0 } else { -1.0 };
                    let (mut px, mut pz, mut ph) = (a.0, a.1, a.2 * 0.85);
                    let mut bx = -sign * (b.1 - a.1) / 2000.0;
                    let mut bz = sign * (b.0 - a.0) / 2000.0;
                    let steps = 2 + (r.next() * 4.0).floor() as i32;
                    for _ in 0..steps {
                        let t2 = (r.next() - 0.5) * 0.6;
                        let nx = bx - t2 * bz;
                        let nz = bz + t2 * bx;
                        let mut ll = (nx * nx + nz * nz).sqrt();
                        if ll == 0.0 || ll.is_nan() {
                            ll = 1.0;
                        }
                        bx = nx / ll;
                        bz = nz / ll;
                        let qx = px + bx * 1500.0;
                        let qz = pz + bz * 1500.0;
                        let qh = ph * (0.6 + 0.15 * r.next());
                        segs.push(Segment { ax: px, az: pz, bx: qx, bz: qz, ha: ph, hb: qh, w: w * 0.6 });
                        px = qx;
                        pz = qz;
                        ph = qh;
                    }
                }
            }
        }
        self.chain_cache.insert((rx, rz), segs.clone());
        segs
    }

    fn segments_for_tile(&mut self, tx: i32, tz: i32) -> Vec<Segment> {
        if let Some(l) = self.tile_cache.get(&(tx, tz)) {
            return l.clone();
        }
        let mut list = Vec::new();
        let x0 = tx as f64 * TILE;
        let z0 = tz as f64 * TILE;
        let x1 = x0 + TILE;
        let z1 = z0 + TILE;
        let rr = self.cfg.chain_region;
        let rx0 = to_i32((x0 / rr).floor()) - 2;
        let rx1 = to_i32((x1 / rr).floor()) + 2;
        let rz0 = to_i32((z0 / rr).floor()) - 2;
        let rz1 = to_i32((z1 / rr).floor()) + 2;
        for rx in rx0..=rx1 {
            for rz in rz0..=rz1 {
                for s in self.chains_of(rx, rz) {
                    if jmin(s.ax, s.bx) - s.w > x1 || jmax(s.ax, s.bx) + s.w < x0 {
                        continue;
                    }
                    if jmin(s.az, s.bz) - s.w > z1 || jmax(s.az, s.bz) + s.w < z0 {
                        continue;
                    }
                    list.push(s);
                }
            }
        }
        if self.tile_cache.len() > 4096 {
            self.tile_cache.clear();
        }
        self.tile_cache.insert((tx, tz), list.clone());
        list
    }

    fn chain_height(&mut self, x: f64, z: f64) -> f64 {
        let key = (to_i32((x / TILE).floor()), to_i32((z / TILE).floor()));
        // the last tile's list is kept: the points of a box ask the same tile again and again
        if self.last_tile.0 != Some(key) {
            let list = self.segments_for_tile(key.0, key.1);
            self.last_tile = (Some(key), list);
        }
        let segs = &self.last_tile.1;
        let mut best = 0.0;
        for s in segs {
            let vx = s.bx - s.ax;
            let vz = s.bz - s.az;
            let len2 = vx * vx + vz * vz;
            let mut t = if len2 > 0.0 { ((x - s.ax) * vx + (z - s.az) * vz) / len2 } else { 0.0 };
            t = if t < 0.0 { 0.0 } else if t > 1.0 { 1.0 } else { t };
            let px = s.ax + vx * t - x;
            let pz = s.az + vz * t - z;
            let d2 = px * px + pz * pz;
            if d2 >= s.w * s.w {
                continue;
            }
            let f = 1.0 - d2.sqrt() / s.w;
            let h = (s.ha + (s.hb - s.ha) * t) * f * f;
            if h > best {
                best = h;
            }
        }
        best
    }

    /// (distance, index) of the nearest home.
    #[inline]
    fn nearest_home(&self, x: f64, z: f64) -> (f64, usize) {
        let mut best = f64::INFINITY;
        let mut k = 0;
        for (n, h) in self.homes.iter().enumerate() {
            let dx = x - h.x;
            let dz = z - h.z;
            let d2 = dx * dx + dz * dz;
            if d2 < best {
                best = d2;
                k = n;
            }
        }
        (best.sqrt(), k)
    }

    #[inline]
    fn continent(&self, x: f64, z: f64) -> f64 {
        let cfg = &self.cfg;
        let c0 = fbm(self.seed.wrapping_add(11), x / cfg.cont_scale, z / cfg.cont_scale, 5);
        let dx = x - self.cx;
        let dz = z - self.cz;
        let bias = cfg.land_bias * (1.0 - smoothstep(0.0, cfg.land_bias_radius * self.sc, (dx * dx + dz * dz).sqrt()));
        c0 + bias - cfg.sea_threshold
    }

    #[inline]
    fn mountain_clear_at(&self, x: f64, z: f64) -> f64 {
        let (d, _) = self.nearest_home(x, z);
        smoothstep(self.mountain_clear, self.mountain_clear + 1500.0, d)
    }

    fn natural(&mut self, x: f64, z: f64, c: f64, clear: f64) -> f64 {
        let cfg = self.cfg;
        let seed = self.seed;
        let land = smoothstep(-0.01, 0.06, c);
        let mut h = if c < 0.0 { c * cfg.sea_depth * 4.0 } else { c * cfg.coast_height };
        let (n1, n2) = fbm_pair(seed.wrapping_add(51), seed.wrapping_add(52), x / 2400.0, z / 2400.0, 2);
        let wx = x + (n1 - 0.5) * WARP;
        let wz = z + (n2 - 0.5) * WARP;
        let hl = fbm(seed.wrapping_add(21), wx / cfg.hill_scale, wz / cfg.hill_scale, 3);
        let hill_shape = 0.55 * fbm(seed.wrapping_add(22), wx / 1500.0, wz / 1500.0, 4) + 0.45 * ridged(seed.wrapping_add(24), wx / 2100.0, wz / 2100.0, 3);
        let hills = smoothstep(cfg.hill_start, cfg.hill_start + 0.15, hl) * cfg.hill_amount * hill_shape;
        let group_mask = smoothstep(cfg.mount_start, cfg.mount_start + 0.12, hl);
        let detail = ridged(seed.wrapping_add(7), wx / 1900.0, wz / 1900.0, 5);
        let groups = if group_mask > 0.0 {
            group_mask * cfg.group_height * (0.35 + 0.65 * detail) * fbm(seed.wrapping_add(23), wx / 2600.0, wz / 2600.0, 2) * 1.6
        } else {
            0.0
        };
        let chains = self.chain_height(x, z) * (0.5 + 0.5 * detail);
        h += (hills * (0.4 + 0.6 * clear) + (if groups > chains { groups } else { chains }) * clear) * land;
        h
    }

    #[inline]
    fn detail_at(&self, x: f64, z: f64, land: f64) -> f64 {
        (fbm(self.seed.wrapping_add(31), x / 280.0, z / 280.0, 3) - 0.5) * 6.0 * land
    }

    fn natural_full(&mut self, x: f64, z: f64, c: f64, clear: f64) -> f64 {
        self.natural(x, z, c, clear) + self.detail_at(x, z, smoothstep(-0.01, 0.06, c))
    }

    // ---- lakes ----
    fn lake_of(&mut self, rx: i32, rz: i32) -> Option<Lake> {
        if let Some(l) = self.lake_cache.get(&(rx, rz)) {
            return *l;
        }
        let cfg = self.cfg;
        let seed = self.seed;
        let mut lake = None;
        let mut r = Rng::new(hash3(seed ^ 0x1a4e, rx, rz));
        if r.next() < cfg.lake_chance {
            let lo = jmin(cfg.lake_min_size, cfg.lake_max_size);
            let hi = jmax(cfg.lake_min_size, cfg.lake_max_size);
            let rad = jmin(lo + (hi - lo) * r.next(), (LAKE_REGION / 2.0 - 20.0) * 0.75 - LAKE_DAM - LAKE_FALL - 10.0);
            let margin = lake_reach(rad);
            let x = rx as f64 * LAKE_REGION + margin + r.next() * (LAKE_REGION - 2.0 * margin);
            let z = rz as f64 * LAKE_REGION + margin + r.next() * (LAKE_REGION - 2.0 * margin);
            let c = self.continent(x, z);
            let (mut min, mut max) = (f64::INFINITY, f64::NEG_INFINITY);
            for a in 0..16 {
                let px = x + self.dirs[a][0] * rad;
                let pz = z + self.dirs[a][1] * rad;
                let pc = self.continent(px, pz);
                let v = self.base_at(px, pz, pc);
                if v < min {
                    min = v;
                }
                if v > max {
                    max = v;
                }
            }
            let surface = min.floor() - 1.0;
            let mut outer_min = f64::INFINITY;
            for dist in [rad + LAKE_DAM, rad + LAKE_DAM + LAKE_FALL * 0.7, margin - 10.0] {
                let mut a = 0;
                while a < 16 {
                    let px = x + self.dirs[a][0] * dist;
                    let pz = z + self.dirs[a][1] * dist;
                    let pc = self.continent(px, pz);
                    let v = self.base_at(px, pz, pc);
                    if v < outer_min {
                        outer_min = v;
                    }
                    a += 2;
                }
            }
            let ok = c >= 0.04
                && min > 4.0
                && outer_min > surface + 1.0 - LAKE_FALL * LAKE_FALL_SLOPE * 0.8
                && max - min <= 12.0 + rad * 0.1
                && surface < cfg.max_peak * 0.8
                && self.nearest_home(x, z).0 > cfg.home_zone + cfg.home_band + margin
                && !self.rivers_within(x, z, margin)
                && smoothstep(cfg.terrace_start, cfg.terrace_start + 0.03, fbm(seed.wrapping_add(41), x / 14000.0, z / 14000.0, 3)) == 0.0;
            if ok {
                lake = Some(Lake { rx, rz, x, z, r: rad, surface, depth: jmin(14.0, 3.0 + rad * 0.02), scale: jmax(150.0, rad * 0.7) });
            }
        }
        self.lake_cache.insert((rx, rz), lake);
        lake
    }

    #[inline]
    /// terrain.js moistureAt.
    pub fn moisture_at(&self, x: f64, z: f64) -> f64 {
        fbm(self.seed.wrapping_add(51), x / 5200.0, z / 5200.0, 3)
    }

    /// terrain.js segmentsIn: the chain segments over a box (each once).
    pub fn segments_in(&mut self, x0: f64, z0: f64, x1: f64, z1: f64) -> Vec<Segment> {
        let mut out: Vec<Segment> = Vec::new();
        for tx in to_i32((x0 / TILE).floor())..=to_i32((x1 / TILE).floor()) {
            for tz in to_i32((z0 / TILE).floor())..=to_i32((z1 / TILE).floor()) {
                for sg in self.segments_for_tile(tx, tz) {
                    let same = |o: &Segment| o.ax == sg.ax && o.az == sg.az && o.bx == sg.bx && o.bz == sg.bz && o.w == sg.w;
                    if !out.iter().any(same) {
                        out.push(sg);
                    }
                }
            }
        }
        out
    }

    pub fn lake_s(&self, l: &Lake, x: f64, z: f64) -> f64 {
        let dx = x - l.x;
        let dz = z - l.z;
        let stretch = 0.75 + 0.6 * fbm(self.seed.wrapping_add(71), x / l.scale, z / l.scale, 3);
        (dx * dx + dz * dz).sqrt() * stretch / l.r
    }

    pub fn lakes_near(&mut self, x: f64, z: f64, out: &mut Vec<Lake>) {
        out.clear();
        let rx = to_i32((x / LAKE_REGION).floor());
        let rz = to_i32((z / LAKE_REGION).floor());
        for a in -1..=1 {
            for b in -1..=1 {
                if let Some(l) = self.lake_of(rx + a, rz + b) {
                    let dx = x - l.x;
                    let dz = z - l.z;
                    let rr = lake_reach(l.r);
                    if dx * dx + dz * dz < rr * rr {
                        out.push(l);
                    }
                }
            }
        }
    }

    pub fn lakes_in(&mut self, x0: f64, z0: f64, x1: f64, z1: f64) -> Vec<Lake> {
        let mut out = Vec::new();
        for rx in to_i32((x0 / LAKE_REGION).floor()) - 1..=to_i32((x1 / LAKE_REGION).floor()) + 1 {
            for rz in to_i32((z0 / LAKE_REGION).floor()) - 1..=to_i32((z1 / LAKE_REGION).floor()) + 1 {
                if let Some(l) = self.lake_of(rx, rz) {
                    let rr = lake_reach(l.r);
                    if l.x + rr > x0 && l.x - rr < x1 && l.z + rr > z0 && l.z - rr < z1 {
                        out.push(l);
                    }
                }
            }
        }
        out
    }

    fn carve_lakes(&self, x: f64, z: f64, mut h: f64, near: &[Lake]) -> f64 {
        for l in near {
            let s = self.lake_s(l, x, z);
            if s < 1.0 {
                let bed = l.surface - 1.0 - (l.depth - 1.0) * (1.0 - s * s);
                if h > bed {
                    h = bed;
                }
                continue;
            }
            let d = (s - 1.0) * l.r;
            if d >= LAKE_DAM + LAKE_FALL {
                continue;
            }
            let cap = l.surface + 1.0 + d * 0.15;
            if h > cap {
                h = cap + (h - cap) * smoothstep(0.0, LAKE_DAM, d);
            }
            let floor = l.surface + 1.0 - (if d > LAKE_DAM { (d - LAKE_DAM) * LAKE_FALL_SLOPE } else { 0.0 });
            if h < floor {
                h = floor;
            }
        }
        h
    }

    // ---- the height ----
    fn base_at(&mut self, x: f64, z: f64, c: f64) -> f64 {
        let cl = self.mountain_clear_at(x, z);
        let mut h = self.natural(x, z, c, cl);
        let seed = self.seed;
        for k in 0..self.bumps.len() {
            let b = self.bumps[k];
            let dx = x - b.x;
            let dz = z - b.z;
            let d2 = dx * dx + dz * dz;
            if d2 >= b.r * b.r {
                continue;
            }
            let stretch = 0.75 + 0.6 * fbm(seed.wrapping_add(53), x / 1100.0, z / 1100.0, 3);
            let q = d2 * stretch * stretch / (b.r * b.r);
            if q >= 1.0 {
                continue;
            }
            let f = (1.0 - q) * (1.0 - q * 0.5);
            h += b.h * f * (0.55 + 0.45 * ridged(seed.wrapping_add(7), x / 1500.0, z / 1500.0, 5));
        }
        h + self.detail_at(x, z, smoothstep(-0.01, 0.06, c))
    }

    /// [height, continentality, terrace mask, canyon mask, canyon line] at a point (terrain.js smoothAt).
    fn smooth_at(&mut self, x: f64, z: f64, near: &mut Vec<Lake>) -> [f64; LS] {
        self.lakes_near(x, z, near);
        self.smooth_with(x, z, near)
    }

    /// smooth_at with the lakes near the point already found.
    fn smooth_with(&mut self, x: f64, z: f64, near: &[Lake]) -> [f64; LS] {
        let c = self.continent(x, z);
        let b = self.base_at(x, z, c);
        let h = self.carve_lakes(x, z, b, near);
        let seed = self.seed;
        let cfg = self.cfg;
        let f = fbm(seed.wrapping_add(41), x / 14000.0, z / 14000.0, 3);
        let cs = cfg.terrace_start - CANYON_REACH;
        let tm = smoothstep(cfg.terrace_start, cfg.terrace_start + 0.03, f);
        let cm = if cfg.canyon_depth > 0.0 { smoothstep(cs, cs + 0.03, f) } else { 0.0 };
        let mut s = 1.0;
        if cfg.canyon_depth > 0.0 && f > cs - 0.01 {
            let (n1, n2) = fbm_pair(seed.wrapping_add(83), seed.wrapping_add(84), x / 2500.0, z / 2500.0, 2);
            let wx = x + (n1 - 0.5) * 1600.0;
            let wz = z + (n2 - 0.5) * 1600.0;
            s = fbm(seed.wrapping_add(81), wx / CANYON_SCALE, wz / CANYON_SCALE, 3) - 0.5;
        }
        [h, c, tm, cm, s]
    }

    /// The fine part; `near`: the lakes to carve (None: the ones near the point).
    #[allow(clippy::too_many_arguments)]
    fn fine_at(&mut self, x: f64, z: f64, mut h: f64, c: f64, tm: f64, cm: f64, cl: f64, near: Option<&[Lake]>) -> f64 {
        let cfg = self.cfg;
        // canyons (terrain.js fineAt)
        if cm > 0.0 && h > 6.0 {
            let e = cl.abs();
            if e < CANYON_SIDE {
                let k = 1.0 - smoothstep(CANYON_FLOOR, CANYON_SIDE, e);
                h = jmax(jmin(h, CANYON_FLOOR_MIN), h - cfg.canyon_depth * cm * k);
            }
        }
        if tm > 0.0 && h > 6.0 {
            let q = h / cfg.terrace_step;
            let fl = q.floor();
            let th = (fl + smoothstep(0.8, 0.97, q - fl)) * cfg.terrace_step;
            h += (th - h) * tm;
        }
        let top = cfg.max_peak * 0.85;
        if h > top {
            let u = (h - top) / (cfg.max_peak - top);
            h = top + (cfg.max_peak - top) * (u / (1.0 + u));
        }
        // the guarantee zone's edge is irregular: the distance warped by ±HOME_WARP (terrain.js)
        // (the warp moves the distance by HOME_WARP at most: farther than that from the zone it cannot reach it, and
        // its noise is not needed; d0 + max(-HOME_WARP, ..) >= d0 - HOME_WARP also after rounding)
        let (d0, k) = self.nearest_home(x, z);
        let zone = cfg.home_zone + cfg.home_band;
        let d = if d0 - HOME_WARP >= zone {
            d0
        } else {
            d0 + jmin(HOME_WARP, jmax(-HOME_WARP, (fbm(self.seed.wrapping_add(63), x / 500.0, z / 500.0, 2) - 0.5) * 4.0 * HOME_WARP))
        };
        if d < zone {
            let w = smoothstep(cfg.home_zone, cfg.home_zone + cfg.home_band, d);
            let base = jmin(60.0, jmax(jmax(3.0, self.home_level[k] - 15.0), c * cfg.coast_height + 2.0));
            let target = base + (fbm(self.seed.wrapping_add(61), x / 400.0, z / 400.0, 2) - 0.5) * 3.0;
            h = target + (h - target) * w;
        }
        if cfg.river_chance > 0.0 {
            self.ensure_rivers();
            h = self.rivers.as_ref().unwrap().carve(x, z, h);
        }
        match near {
            Some(list) => {
                if !list.is_empty() {
                    h = self.carve_lakes(x, z, h, list);
                }
            }
            None => {
                let mut v = Vec::new();
                self.lakes_near(x, z, &mut v);
                h = self.carve_lakes(x, z, h, &v);
            }
        }
        h
    }

    fn ensure_rivers(&mut self) {
        if self.rivers.is_some() {
            return;
        }
        let cfg = self.cfg;
        let seed = self.seed;
        let area = Domain { x0: self.area.x0, z0: self.area.z0, x1: self.area.x1, z1: self.area.z1 };
        let r = {
            let mut sample = |x: f64, z: f64| {
                let c = self.continent(x, z);
                (self.base_at(x, z, c), self.nearest_home(x, z).0)
            };
            rivers::build(seed, cfg.river_chance, cfg.river_source_min, cfg.home_zone + cfg.home_band, &area, &mut sample)
        };
        self.rivers = Some(r);
    }

    fn rivers_within(&mut self, x: f64, z: f64, r: f64) -> bool {
        if self.cfg.river_chance <= 0.0 {
            return false;
        }
        self.ensure_rivers();
        self.rivers.as_ref().unwrap().within(x, z, r)
    }

    /// terrain.js riverSurfaceAt.
    pub fn river_surface_at(&mut self, x: f64, z: f64) -> Option<f64> {
        if self.cfg.river_chance <= 0.0 {
            return None;
        }
        self.ensure_rivers();
        self.rivers.as_ref().unwrap().surface_at(x, z)
    }

    /// The river surfaces (river_surface_at, NaN: none) at the centres of the RIVER_BLOCK × RIVER_BLOCK cells of a
    /// block, a row per i; None when no river reaches the block. Kept: the road searches ask the same cells again and
    /// again (every step of findPath builds its grid anew, and the boxes of the links overlap).
    pub fn river_cells(&mut self, bi: i64, bj: i64) -> Option<&[f32]> {
        if self.cfg.river_chance <= 0.0 {
            return None;
        }
        if !self.river_blocks.contains_key(&(bi, bj)) {
            let (i0, j0) = (bi * RIVER_BLOCK, bj * RIVER_BLOCK);
            let x0 = i0 as f64 * CELL;
            let z0 = j0 as f64 * CELL;
            let x1 = (i0 + RIVER_BLOCK) as f64 * CELL;
            let z1 = (j0 + RIVER_BLOCK) as f64 * CELL;
            // (no river's reach touches the block: no surface anywhere in it, as surface_at needs the water)
            let v = if self.any_river_in(x0, z0, x1, z1) {
                let r = self.rivers.as_ref().unwrap();
                let mut out = vec![f32::NAN; (RIVER_BLOCK * RIVER_BLOCK) as usize];
                for a in 0..RIVER_BLOCK {
                    for b in 0..RIVER_BLOCK {
                        // (a surface is a whole number of metres: exact in f32)
                        if let Some(sf) = r.surface_at(((i0 + a) as f64 + 0.5) * CELL, ((j0 + b) as f64 + 0.5) * CELL) {
                            out[(a * RIVER_BLOCK + b) as usize] = sf as f32;
                        }
                    }
                }
                Some(out.into_boxed_slice())
            } else {
                None
            };
            if self.river_blocks.len() >= 8192 {
                self.river_blocks.clear();
            }
            self.river_blocks.insert((bi, bj), v);
        }
        self.river_blocks[&(bi, bj)].as_deref()
    }

    /// terrain.js riverSurfaceNear.
    pub fn river_surface_near(&mut self, x: f64, z: f64, extra: f64) -> Option<f64> {
        if self.cfg.river_chance <= 0.0 {
            return None;
        }
        self.ensure_rivers();
        self.rivers.as_ref().unwrap().surface_near(x, z, extra)
    }

    /// The rivers (none when they are off).
    pub fn rivers(&mut self) -> &[River] {
        if self.cfg.river_chance <= 0.0 {
            return &[];
        }
        self.ensure_rivers();
        &self.rivers.as_ref().unwrap().rivers
    }

    /// terrain.js riversIn: whether any river reaches into a box.
    pub fn any_river_in(&mut self, x0: f64, z0: f64, x1: f64, z1: f64) -> bool {
        if self.cfg.river_chance <= 0.0 {
            return false;
        }
        self.ensure_rivers();
        !self.rivers.as_ref().unwrap().rivers_in(x0, z0, x1, z1).is_empty()
    }

    #[inline]
    fn lerp2(a: f64, b: f64, c: f64, d: f64, u: f64, v: f64) -> f64 {
        (a + (b - a) * u) * (1.0 - v) + (c + (d - c) * u) * v
    }

    /// The exact height (terrain.js rawAt).
    pub fn raw_at(&mut self, x: f64, z: f64) -> f64 {
        let fx = x / LAT;
        let fz = z / LAT;
        let gi = fx.floor();
        let gj = fz.floor();
        let u = fx - gi;
        let v = fz - gj;
        let a = self.lattice(gi, gj);
        let b = self.lattice(gi + 1.0, gj);
        let c = self.lattice(gi, gj + 1.0);
        let d = self.lattice(gi + 1.0, gj + 1.0);
        let h = Self::lerp2(a[0], b[0], c[0], d[0], u, v);
        let cc = Self::lerp2(a[1], b[1], c[1], d[1], u, v);
        let tm = Self::lerp2(a[2], b[2], c[2], d[2], u, v);
        let cm = Self::lerp2(a[3], b[3], c[3], d[3], u, v);
        let cl = Self::lerp2(a[4], b[4], c[4], d[4], u, v);
        self.fine_at(x, z, h, cc, tm, cm, cl, None)
    }

    fn lattice(&mut self, gi: f64, gj: f64) -> [f64; LS] {
        let key = (gi as i64, gj as i64);
        if let Some(v) = self.lat_cache.get(&key) {
            return *v;
        }
        if self.lat_cache.len() >= 1 << 19 {
            self.lat_cache.clear();
        }
        let mut near = Vec::new();
        let v = self.smooth_at(gi * LAT, gj * LAT, &mut near);
        self.lat_cache.insert(key, v);
        v
    }

    /// The approximate height (terrain.js rawApprox).
    pub fn raw_approx(&mut self, x: f64, z: f64) -> f64 {
        let mut near = Vec::new();
        let s = self.smooth_at(x, z, &mut near);
        self.fine_at(x, z, s[0], s[1], s[2], s[3], s[4], None)
    }

    /// The exact heights of the corners i0..i0+w × j0..j0+d, row by row (terrain.js rawGrid).
    pub fn raw_grid(&mut self, i0: i32, j0: i32, w: i32, d: i32, out: &mut Vec<f64>) {
        let x0 = i0 as f64 * CELL;
        let z0 = j0 as f64 * CELL;
        let x1 = (i0 + w) as f64 * CELL;
        let z1 = (j0 + d) as f64 * CELL;
        let gi0 = (x0 / LAT).floor();
        let gj0 = (z0 / LAT).floor();
        let gw = ((x1 / LAT).floor() - gi0 + 2.0) as usize;
        let gd = ((z1 / LAT).floor() - gj0 + 2.0) as usize;
        let mut l = std::mem::take(&mut self.grid_lat);
        l.clear();
        l.resize(gw * gd * LS, 0.0);
        // the lakes of the lattice's box; a point's are those within their reach (lakes_near: the same lakes in the
        // same order, as a lake never reaches beyond the regions next to its own)
        let lat_lakes = self.lakes_in(gi0 * LAT, gj0 * LAT, (gi0 + (gw - 1) as f64) * LAT, (gj0 + (gd - 1) as f64) * LAT);
        let mut near = Vec::new();
        for a in 0..gw {
            for b in 0..gd {
                let (gi, gj) = (gi0 + a as f64, gj0 + b as f64);
                let key = (gi as i64, gj as i64);
                let s = match self.lat_cache.get(&key) {
                    Some(v) => *v,
                    None => {
                        let (x, z) = (gi * LAT, gj * LAT);
                        near.clear();
                        for lk in &lat_lakes {
                            let (dx, dz) = (x - lk.x, z - lk.z);
                            let rr = lake_reach(lk.r);
                            if dx * dx + dz * dz < rr * rr {
                                near.push(*lk);
                            }
                        }
                        let v = self.smooth_with(x, z, &near);
                        if self.lat_cache.len() >= 1 << 19 {
                            self.lat_cache.clear();
                        }
                        self.lat_cache.insert(key, v);
                        v
                    }
                };
                let k = (a * gd + b) * LS;
                l[k..k + LS].copy_from_slice(&s);
            }
        }
        out.clear();
        out.resize(((w + 1) * (d + 1)) as usize, 0.0);
        let lakes = self.lakes_in(x0, z0, x1, z1);
        for a in 0..=w {
            let x = (i0 + a) as f64 * CELL;
            let fx = x / LAT;
            let gi = fx.floor();
            let u = fx - gi;
            let la = (gi - gi0) as usize;
            for b in 0..=d {
                let z = (j0 + b) as f64 * CELL;
                let fz = z / LAT;
                let gj = fz.floor();
                let v = fz - gj;
                let lb = (gj - gj0) as usize;
                let p = (la * gd + lb) * LS;
                let q = ((la + 1) * gd + lb) * LS;
                let r = (la * gd + lb + 1) * LS;
                let t = ((la + 1) * gd + lb + 1) * LS;
                let h = Self::lerp2(l[p], l[q], l[r], l[t], u, v);
                let c = Self::lerp2(l[p + 1], l[q + 1], l[r + 1], l[t + 1], u, v);
                let tm = Self::lerp2(l[p + 2], l[q + 2], l[r + 2], l[t + 2], u, v);
                let cm = Self::lerp2(l[p + 3], l[q + 3], l[r + 3], l[t + 3], u, v);
                let cl = Self::lerp2(l[p + 4], l[q + 4], l[r + 4], l[t + 4], u, v);
                out[(a * (d + 1) + b) as usize] = self.fine_at(x, z, h, c, tm, cm, cl, Some(&lakes));
            }
        }
        self.grid_lat = l;
    }
}
