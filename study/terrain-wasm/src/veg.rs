//! The vegetation scatter of study/terrain-gen/src/gen/vegetation.js (plans/map-generation-plan.md 4.4), operation for
//! operation: the same hashes, the same draws in the same order, the same f64 arithmetic, so it gives the same
//! elements as the JavaScript (which stays the reference; `npm run check` compares the two).
//!
//! The world's data comes from this module (levels with the pads, lakes, rivers, moisture, roads, settlements, homes);
//! the farm fields and the buildings live in JavaScript (fields.js, buildings.js) and are passed in per chunk.
use crate::fields::Field;
use crate::mesh::{biome_ix, forest_class, lake_at, Roads};
use crate::noise::{fbm, hash3, unit};
use crate::terrain::{Lake, Terrain, CELL};
use crate::world::{is_water, Sm};

pub const CHUNK: i64 = 32;
const CLEAR_RADIUS: i64 = 12;
const CLIFF_LEVELS: f64 = 4.0;
const PIECE_CLEAR: i64 = 3;
const CROP_PATCH: f64 = 4.0;
const FOOT_CELLS: i32 = 3;
const BLOOM: f64 = 0.66;
const BLOCK: i64 = 64;
const PI: f64 = std::f64::consts::PI;

// the variants, in the order of vegetation.js VEG_VARIANTS (JavaScript checks the count: veg_variant_count)
const OAK: u8 = 0;
const BEECH: u8 = 1;
const BIRCH: u8 = 2;
const MAPLE: u8 = 3;
const WILLOW: u8 = 4;
const POPLAR: u8 = 5;
const SPRUCE: u8 = 6;
const SCOTS_PINE: u8 = 7;
const FIR: u8 = 8;
const LARCH: u8 = 9;
const DWARF_PINE: u8 = 10;
const HAZEL: u8 = 11;
const ROSEHIP: u8 = 12;
const HAWTHORN: u8 = 13;
const JUNIPER: u8 = 14;
const BLUEBERRY: u8 = 15;
const FLOWERS_YELLOW: u8 = 16;
const FLOWERS_WHITE: u8 = 17;
const FLOWERS_PURPLE: u8 = 18;
const TALL_GRASS: u8 = 19;
const FERN: u8 = 20;
const MOSS: u8 = 21;
const SMALL_A: u8 = 22;
const SMALL_B: u8 = 23;
const SMALL_C: u8 = 24;
const BOULDER_A: u8 = 25;
const BOULDER_B: u8 = 26;
const FLAT_ROCK: u8 = 27;
const MOSSY_ROCK: u8 = 28;
const BLOCK_A: u8 = 29;
const BLOCK_B: u8 = 30;
const PILLAR_A: u8 = 31;
const PILLAR_B: u8 = 32;
const PILLAR_C: u8 = 33;
const WILD_PEAR: u8 = 34;
const ACACIA: u8 = 35;
const MULBERRY: u8 = 36;
const SNAG: u8 = 37;
const FALLEN_LOG: u8 = 38;
const STUMP_A: u8 = 39;
const STUMP_B: u8 = 40;
const THORN_BUSH: u8 = 41;
const BLACKTHORN: u8 = 42;
const FEATHER_GRASS: u8 = 43;
const WORMWOOD: u8 = 44;
const REED: u8 = 45;
const CATTAIL: u8 = 46;
const WILLOW_SHRUB: u8 = 47;
const SEDGE: u8 = 48;
const WATER_LILY: u8 = 49;
const DWARF_PINE_SHRUB: u8 = 50;
const ROCK_SHRUB: u8 = 51;
const ALPINE_GRASS: u8 = 52;
const DRIFTWOOD: u8 = 53;
const PEBBLE_PATCH: u8 = 54;
const DUNE_GRASS: u8 = 55;
const REEDS: u8 = 56;
const SHORE_ROCKS: u8 = 57;
const OUTCROP_A: u8 = 58;
const OUTCROP_B: u8 = 59;
const BOULDERS: u8 = 60;
const CROP_WHEAT: u8 = 61;
const CROP_CORN: u8 = 62;
const CROP_LETTUCE: u8 = 63;
const CROP_SUNFLOWER: u8 = 64;
const CROP_RAPESEED: u8 = 65;
const CROP_POTATO: u8 = 66;
const JETTY: u8 = 67;
const LIGHTHOUSE: u8 = 68;
pub const VARIANTS: u32 = 69;

/// VEG_VARIANTS[v].y0: the set pieces stand 0.3 m lower (their ground is 0.3 m above their origin)
fn y0(v: u8) -> f64 {
    if (REEDS..=BOULDERS).contains(&v) || v == JETTY || v == LIGHTHOUSE { -0.3 } else { 0.0 }
}

/// fields.js CROPS index → the crop patch variant (none: ploughed)
const CROP_VARIANT: [Option<u8>; 7] =
    [Some(CROP_WHEAT), Some(CROP_CORN), Some(CROP_LETTUCE), Some(CROP_SUNFLOWER), Some(CROP_RAPESEED), None, Some(CROP_POTATO)];

type Table = &'static [(u8, f64)];
const T_WOODLAND: Table = &[(OAK, 3.0), (BEECH, 3.0), (MAPLE, 2.0), (BIRCH, 2.0), (POPLAR, 0.5), (SPRUCE, 0.5)];
const T_WET: Table = &[(WILLOW, 3.0), (POPLAR, 1.0), (BIRCH, 1.0), (OAK, 2.0), (BEECH, 1.0)];
const T_MEADOW: Table = &[(OAK, 3.0), (MAPLE, 2.0), (BIRCH, 2.0), (POPLAR, 1.0), (WILLOW, 0.5)];
const T_STEPPE: Table = &[(OAK, 1.0), (POPLAR, 2.0), (BIRCH, 1.0)];
const T_CONIFER: Table = &[(SPRUCE, 4.0), (FIR, 3.0), (SCOTS_PINE, 3.0), (LARCH, 2.0), (BIRCH, 0.5)];
const T_HIGH: Table = &[(DWARF_PINE, 4.0), (SCOTS_PINE, 1.0), (LARCH, 1.0)];
const T_ROCK: Table = &[(DWARF_PINE, 3.0), (SCOTS_PINE, 1.0)];
const B_BROADLEAF: Table = &[(HAZEL, 3.0), (ROSEHIP, 2.0), (HAWTHORN, 2.0), (JUNIPER, 0.5)];
const B_DRY: Table = &[(JUNIPER, 3.0), (ROSEHIP, 2.0), (HAWTHORN, 1.0)];
const B_CONIFER: Table = &[(JUNIPER, 2.0), (BLUEBERRY, 3.0), (HAZEL, 0.5)];
const G_OPEN: Table = &[(FLOWERS_YELLOW, 2.0), (FLOWERS_WHITE, 2.0), (FLOWERS_PURPLE, 1.5), (TALL_GRASS, 4.0)];
const G_FOREST: Table = &[(FERN, 4.0), (MOSS, 2.0), (FLOWERS_WHITE, 0.5)];
const G_CONIFER: Table = &[(MOSS, 3.0), (FERN, 2.0), (BLUEBERRY, 1.0)];
const ROCKS_SMALL: Table = &[(SMALL_A, 3.0), (SMALL_B, 2.0), (SMALL_C, 3.0), (FLAT_ROCK, 1.0)];
const ROCKS_BIG: Table = &[(BOULDER_A, 2.0), (BOULDER_B, 1.0), (FLAT_ROCK, 2.0), (MOSSY_ROCK, 2.0)];
const BLOCKS: Table = &[(BLOCK_A, 3.0), (BLOCK_B, 2.0), (BOULDER_B, 1.0)];
const PILLARS: Table = &[(PILLAR_A, 3.0), (PILLAR_B, 2.0), (PILLAR_C, 1.0)];
const SOL_MEADOW: Table = &[(WILD_PEAR, 3.0), (MULBERRY, 2.0), (ACACIA, 1.0), (OAK, 2.0)];
const SOL_STEPPE: Table = &[(ACACIA, 3.0), (WILD_PEAR, 2.0), (MULBERRY, 1.0)];
const DEAD: Table = &[(SNAG, 2.0), (FALLEN_LOG, 3.0), (STUMP_A, 2.0), (STUMP_B, 2.0)];
const STEPPE_BUSHES: Table = &[(THORN_BUSH, 3.0), (BLACKTHORN, 2.0), (JUNIPER, 1.0), (ROSEHIP, 1.0)];
const STEPPE_GROUND: Table = &[(FEATHER_GRASS, 3.0), (WORMWOOD, 2.0), (TALL_GRASS, 2.0), (FLOWERS_YELLOW, 0.5)];
const BANK_GROUND: Table = &[(REED, 4.0), (SEDGE, 3.0), (CATTAIL, 2.0)];
const ALPINE_BUSHES: Table = &[(DWARF_PINE_SHRUB, 3.0), (ROCK_SHRUB, 2.0), (JUNIPER, 1.0)];
const ALPINE_GROUND: Table = &[(ALPINE_GRASS, 4.0), (MOSS, 1.0)];
const SHORE_GROUND: Table = &[(DUNE_GRASS, 3.0), (PEBBLE_PATCH, 2.0)];
const SHORE_ROCKS_T: Table = &[(DRIFTWOOD, 3.0), (SMALL_A, 1.0), (FLAT_ROCK, 1.0)];
const FLOWERS: Table = &[(FLOWERS_YELLOW, 3.0), (FLOWERS_WHITE, 3.0), (FLOWERS_PURPLE, 3.0), (TALL_GRASS, 1.0)];

// expected count per cell by class: trees, bushes, ground cover, rocks
const DENSITY: [[f64; 4]; 5] = [
    [0.0, 0.03, 0.35, 0.01],
    [0.04, 0.5, 0.3, 0.02],
    [0.16, 0.2, 0.3, 0.02],
    [0.5, 0.12, 0.35, 0.03],
    [0.8, 0.08, 0.4, 0.03],
];

// landscape types (biome.js BIOMES)
const SEA: u8 = 0;
const SHORE: u8 = 1;
const MEADOW: u8 = 2;
const STEPPE: u8 = 3;
const WOODLAND: u8 = 4;
const CONIFER: u8 = 5;
const ROCK: u8 = 6;
const SNOW: u8 = 7;
const CLIFF: u8 = 8;

/// vegetation.js pick: a weighted pick
fn pick(list: Table, r: f64) -> u8 {
    let mut sum = 0.0;
    for &(_, w) in list {
        sum += w;
    }
    let mut u = r * sum;
    for &(v, w) in list {
        u -= w;
        if u <= 0.0 {
            return v;
        }
    }
    list[list.len() - 1].0
}

/// A building's footprint (buildings.js): i, j, w, d.
pub type Bld = (i64, i64, i64, i64);

/// The scatter of a chunk (vegetation.js scatter's return).
#[derive(Default)]
pub struct Out {
    pub v: Vec<u8>,
    pub p: Vec<f32>,
    pub cls: Vec<u8>,
    pub meadow: Vec<u8>,
    pub lv: Vec<i16>,
}

struct Ctx<'a> {
    t: &'a mut Terrain,
    sm: &'a mut Sm,
    roads: &'a Roads,
    seed: i32,
    snow: f64,
    buf: Vec<Lake>,
    tmp: Vec<i32>,
}

impl Ctx<'_> {
    /// world.js levelAt: from the level blocks with the pads
    fn level(&mut self, i: i64, j: i64) -> f64 {
        let bi = i.div_euclid(BLOCK);
        let bj = j.div_euclid(BLOCK);
        self.sm.block(self.t, bi, bj)[((i - bi * BLOCK) * BLOCK + (j - bj * BLOCK)) as usize] as f64
    }

    /// world.js levelsIn: (w + 1) × (d + 1) corners, row by row
    fn levels_in(&mut self, i0: i64, j0: i64, w: i64, d: i64) -> Vec<i16> {
        let mut out = vec![0i16; ((w + 1) * (d + 1)) as usize];
        for bi in i0.div_euclid(BLOCK)..=(i0 + w).div_euclid(BLOCK) {
            for bj in j0.div_euclid(BLOCK)..=(j0 + d).div_euclid(BLOCK) {
                let arr = self.sm.block(self.t, bi, bj);
                let a0 = i0.max(bi * BLOCK);
                let a1 = (i0 + w).min(bi * BLOCK + BLOCK - 1);
                let b0 = j0.max(bj * BLOCK);
                let b1 = (j0 + d).min(bj * BLOCK + BLOCK - 1);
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

    /// world.js isWater
    fn water(&mut self, i: i64, j: i64) -> bool {
        let lv = self.level(i, j);
        is_water(self.t, i, j, lv, &mut self.buf)
    }

    fn lake_at(&mut self, x: f64, z: f64) -> Option<Lake> {
        lake_at(self.t, x, z, &mut self.buf)
    }

    /// settlements.js roadsIn: the road cells (i, j)
    fn roads_in(&mut self, i: i64, j: i64, w: i64, d: i64) -> Vec<(i64, i64)> {
        self.roads.roads_in(i, j, w, d, &mut self.tmp);
        self.tmp.chunks_exact(4).map(|c| (c[0] as i64, c[1] as i64)).collect()
    }

    fn any_road(&mut self, i: i64, j: i64, w: i64, d: i64) -> bool {
        self.roads.roads_in(i, j, w, d, &mut self.tmp);
        !self.tmp.is_empty()
    }

    /// settlements.js settlementsIn: the footprints
    fn sets_in(&mut self, i: i64, j: i64, w: i64, d: i64) -> Vec<Bld> {
        let ks = self.sm.settlements_in(self.t, i, j, w, d);
        ks.iter().map(|&k| { let s = &self.sm.sets[k]; (s.i, s.j, s.w, s.d) }).collect()
    }

    /// vegetation.js classesIn: the classes, the landscape types and the corner levels of a cell box
    fn classes_in(&mut self, i0: i64, j0: i64, cw: i64, cd: i64, fs: &[Field], blds: &[Bld]) -> (Vec<u8>, Vec<u8>, Vec<i16>, Vec<f64>) {
        let lv = self.levels_in(i0, j0, cw, cd);
        let mut cls = vec![0u8; (cw * cd) as usize];
        let mut biome = vec![0u8; (cw * cd) as usize];
        let mut moists = vec![0f64; (cw * cd) as usize];
        let x0 = i0 as f64 * CELL;
        let z0 = j0 as f64 * CELL;
        let x1 = (i0 + cw) as f64 * CELL;
        let z1 = (j0 + cd) as f64 * CELL;
        let rivers = self.t.any_river_in(x0 - 50.0, z0 - 50.0, x1 + 50.0, z1 + 50.0);
        let lakes = !self.t.lakes_in(x0, z0, x1, z1).is_empty();
        let sets = self.sets_in(i0, j0, cw, cd);
        let roads = self.roads_in(i0 - 1, j0 - 1, cw + 2, cd + 2);
        let in_rect = |i: i64, j: i64, r: &Bld| i >= r.0 && i < r.0 + r.2 && j >= r.1 && j < r.1 + r.3;
        let homes: Vec<(i64, i64)> = self.sm.homes.iter().copied()
            .filter(|&(hi, hj)| hi > i0 - CLEAR_RADIUS - 1 && hi < i0 + cw + CLEAR_RADIUS + 1 && hj > j0 - CLEAR_RADIUS - 1 && hj < j0 + cd + CLEAR_RADIUS + 1)
            .collect();
        let n1 = cd + 1;
        for a in 0..cw {
            for b in 0..cd {
                let i = i0 + a;
                let j = j0 + b;
                let k = (a * cd + b) as usize;
                let c0 = lv[(a * n1 + b) as usize] as f64;
                let c1 = lv[((a + 1) * n1 + b) as usize] as f64;
                let c2 = lv[(a * n1 + b + 1) as usize] as f64;
                let c3 = lv[((a + 1) * n1 + b + 1) as usize] as f64;
                let lo = c0.min(c1).min(c2).min(c3);
                let steep = (c0 - c1).abs().max((c0 - c2).abs()).max((c3 - c1).abs()).max((c3 - c2).abs());
                let x = (i as f64 + 0.5) * CELL;
                let z = (j as f64 + 0.5) * CELL;
                let mut wet = false;
                if lakes {
                    wet = self.water(i, j) || self.water(i + 1, j) || self.water(i, j + 1) || self.water(i + 1, j + 1);
                }
                if !wet && rivers {
                    if let Some(s) = self.t.river_surface_near(x, z, CELL) {
                        wet = lo < s + 1.0;
                    }
                }
                let moist = self.t.moisture_at(x, z);
                moists[k] = moist;
                let bi = biome_ix(if wet { 0.0 } else { lo }, steep, moist, self.snow);
                biome[k] = bi as u8;
                if wet || steep > CLIFF_LEVELS {
                    continue;
                }
                if homes.iter().any(|&(hi, hj)| (hi - i) * (hi - i) + (hj - j) * (hj - j) < CLEAR_RADIUS * CLEAR_RADIUS) {
                    continue;
                }
                let cleared = (!fs.is_empty() && fs.iter().any(|f| f.inside(x, z, CELL)))
                    || sets.iter().any(|r| in_rect(i, j, r))
                    || roads.iter().any(|&(ri, rj)| (ri - i).abs() <= 1 && (rj - j).abs() <= 1)
                    || blds.iter().any(|r| in_rect(i, j, r));
                if cleared {
                    continue;
                }
                cls[k] = forest_class(self.seed, x, z, bi, moist) as u8;
            }
        }
        (cls, biome, lv, moists)
    }
}

/// vegetation.js scatter: the elements of the chunk (ci, cj), with the farm fields and the buildings over it.
#[allow(clippy::too_many_arguments)]
/// vegetation.js classesIn: the classes, the landscape types (cw × cd, row by row) and the corner levels of a cell box.
#[allow(clippy::too_many_arguments)]
pub fn classes(t: &mut Terrain, sm: &mut Sm, roads: &Roads, seed: i32, snow: f64, i0: i64, j0: i64, cw: i64, cd: i64, fs: &[Field], blds: &[Bld]) -> (Vec<u8>, Vec<u8>, Vec<i16>) {
    let mut cx = Ctx { t, sm, roads, seed, snow, buf: Vec::new(), tmp: Vec::new() };
    let (cls, biome, lv, _) = cx.classes_in(i0, j0, cw, cd, fs, blds);
    (cls, biome, lv)
}

pub fn scatter(t: &mut Terrain, sm: &mut Sm, roads: &Roads, seed: i32, snow: f64, ci: i64, cj: i64, fs: &[Field], blds: &[Bld]) -> Out {
    let mut cx = Ctx { t, sm, roads, seed, snow, buf: Vec::new(), tmp: Vec::new() };
    let n = CHUNK as usize;
    let i0 = ci * CHUNK;
    let j0 = cj * CHUNK;
    let (cls, biome, lv, moists) = cx.classes_in(i0, j0, CHUNK, CHUNK, fs, blds);
    let mut blocked = vec![0u8; n * n];
    let mut mark = |i: i64, j: i64| {
        if i >= i0 && i < i0 + CHUNK && j >= j0 && j < j0 + CHUNK {
            blocked[((i - i0) * CHUNK + (j - j0)) as usize] = 1;
        }
    };
    for r in cx.sets_in(i0, j0, CHUNK, CHUNK).iter().chain(blds.iter()) {
        for i in i0.max(r.0)..(i0 + CHUNK).min(r.0 + r.2) {
            for j in j0.max(r.1)..(j0 + CHUNK).min(r.1 + r.3) {
                mark(i, j);
            }
        }
    }
    for (ri, rj) in cx.roads_in(i0 - 1, j0 - 1, CHUNK + 2, CHUNK + 2) {
        for i in ri - 1..=ri + 1 {
            for j in rj - 1..=rj + 1 {
                mark(i, j);
            }
        }
    }
    // the cliff cells two cells around the chunk and their top (the scree at the walls' foot)
    let m = CHUNK + 4;
    let wl = cx.levels_in(i0 - 2, j0 - 2, m, m);
    let mut wtop = vec![i16::MIN; (m * m) as usize];
    for a in 0..m {
        for b in 0..m {
            let c0 = wl[(a * (m + 1) + b) as usize];
            let c1 = wl[((a + 1) * (m + 1) + b) as usize];
            let c2 = wl[(a * (m + 1) + b + 1) as usize];
            let c3 = wl[((a + 1) * (m + 1) + b + 1) as usize];
            let st = (c0 - c1).abs().max((c0 - c2).abs()).max((c3 - c1).abs()).max((c3 - c2).abs());
            if st as f64 > CLIFF_LEVELS {
                wtop[(a * m + b) as usize] = c0.max(c1).max(c2).max(c3);
            }
        }
    }
    let x0 = i0 as f64 * CELL;
    let z0 = j0 as f64 * CELL;
    let x1 = (i0 + CHUNK) as f64 * CELL;
    let z1 = (j0 + CHUNK) as f64 * CELL;
    let rivers_here = cx.t.any_river_in(x0 - 50.0, z0 - 50.0, x1 + 50.0, z1 + 50.0);
    let lakes_here = !cx.t.lakes_in(x0 - 20.0, z0 - 20.0, x1 + 20.0, z1 + 20.0).is_empty();
    let mut o = Out { meadow: vec![0u8; n * n], ..Default::default() };
    if !fs.is_empty() {
        for a in 0..CHUNK {
            for b in 0..CHUNK {
                let x = ((i0 + a) as f64 + 0.5) * CELL;
                let z = ((j0 + b) as f64 + 0.5) * CELL;
                if fs.iter().any(|f| f.inside(x, z, CELL)) {
                    blocked[(a * CHUNK + b) as usize] = 1;
                }
            }
        }
    }
    let n1 = CHUNK + 1;
    let lvi = |a: i64, b: i64| lv[(a * n1 + b) as usize] as f64;
    for a in 0..CHUNK {
        for b in 0..CHUNK {
            let k = (a * CHUNK + b) as usize;
            let bn = biome[k];
            if blocked[k] != 0 {
                continue;
            }
            if bn == SEA && lakes_here {
                lilies(&mut cx, i0 + a, j0 + b, &mut o);
                continue;
            }
            if bn == SEA || bn == SNOW || bn == CLIFF {
                continue;
            }
            let i = i0 + a;
            let j = j0 + b;
            let c = cls[k] as usize;
            let h = hash3(seed ^ 0x5eed, i as i32, j as i32);
            let mut q = 0i32;
            let mut next = || {
                q += 1;
                unit(hash3(h as i32, q, 77))
            };
            let x = (i as f64 + 0.5) * CELL;
            let z = (j as f64 + 0.5) * CELL;
            let moist = moists[k];   // (the same point as in classes_in: computed once)
            let lo = lvi(a, b).min(lvi(a + 1, b)).min(lvi(a, b + 1)).min(lvi(a + 1, b + 1));
            let d = DENSITY[c];
            let mut walls = 0;
            let mut under = false;
            for da in 0..5 {
                for db in 0..5 {
                    let top = wtop[((a + da) * m + b + db) as usize];
                    if top == i16::MIN {
                        continue;
                    }
                    walls += 1;
                    if top as f64 >= lo + 4.0 {
                        under = true;
                    }
                }
            }
            let scree = walls >= FOOT_CELLS && under;
            let rocky = bn == ROCK;
            let shore = bn == SHORE;
            let mut bank = false;
            if rivers_here {
                if let Some(rs) = cx.t.river_surface_near(x, z, 2.0 * CELL) {
                    bank = lo < rs + 2.0;
                }
            }
            if !bank && lakes_here {
                bank = cx.water(i - 2, j) || cx.water(i + 3, j) || cx.water(i, j - 2) || cx.water(i, j + 3);
            }
            let alpine = lo > snow - 150.0 && (rocky || bn == CONIFER);
            let dry = bn == STEPPE;
            let open = c <= 1 && (bn == MEADOW || bn == WOODLAND || bn == STEPPE);
            let bloom = open && fbm(seed.wrapping_add(95), x / 250.0, z / 250.0, 2) > BLOOM;
            if open && !scree && !bank {
                o.meadow[k] = 1;
            }
            let mountain = rocky || scree || (bn == CONIFER && lo > 300.0);
            let pillars = (rocky || scree) && fbm(seed.wrapping_add(97), x / 400.0, z / 400.0, 2) > 0.6;
            let flat = (lvi(a, b) - lvi(a + 1, b + 1)).abs().max((lvi(a + 1, b) - lvi(a, b + 1)).abs()) <= 1.0;
            // a jetty or a lighthouse: water 2–3 cells away in one of the four directions
            let mut dock: Option<(i64, i64, f64, f64)> = None;
            if (bank && lakes_here) || shore {
                for (di, dj) in [(1i64, 0i64), (-1, 0), (0, 1), (0, -1)] {
                    if !cx.water(i + 2 * di, j + 2 * dj) || !cx.water(i + 3 * di, j + 3 * dj) || cx.water(i, j)
                        || (cx.water(i + di, j + dj) && cx.water(i - di, j - dj))
                    {
                        continue;
                    }
                    let lake = cx.lake_at(((i + 3 * di) as f64 + 0.5) * CELL, ((j + 3 * dj) as f64 + 0.5) * CELL);
                    let surface = match lake {
                        Some(l) => Some(l.surface),
                        None => if cx.level(i + 3 * di, j + 3 * dj) <= 0.0 { Some(0.0) } else { None },
                    };
                    if let Some(s) = surface {
                        if lo <= s + 1.5 && flat {
                            let yaw = if di != 0 { -(di as f64) * PI / 2.0 } else if dj > 0 { PI } else { 0.0 };
                            dock = Some((di, dj, s, yaw));
                            break;
                        }
                    }
                }
            }
            let sea_shore = shore && matches!(dock, Some(dk) if dk.2 == 0.0);
            let piece: Option<u8> = if dock.is_some() && next() < (if sea_shore { 0.25 } else { 1.0 }) {
                Some(JETTY)
            } else if sea_shore {
                Some(LIGHTHOUSE)
            } else if bank && flat && c <= 2 {
                Some(REEDS)
            } else if shore {
                Some(SHORE_ROCKS)
            } else if scree {
                Some(BOULDERS)
            } else if rocky {
                Some(if next() < 0.6 { BOULDERS } else if next() < 0.5 { OUTCROP_A } else { OUTCROP_B })
            } else {
                None
            };
            let piece_dens = match piece {
                Some(JETTY) => 0.03,
                Some(LIGHTHOUSE) => 0.004,
                Some(REEDS) => 0.012,
                Some(SHORE_ROCKS) => 0.01,
                Some(BOULDERS) => if scree { 0.02 } else { 0.006 },
                Some(_) => 0.004,
                None => 0.0,
            };
            let dens: [f64; 9] = if scree {
                [d[0] * 0.5, d[1] * 0.5, d[2] * 0.4, d[3] + 0.7, 0.08, if pillars { 0.06 } else { 0.0 }, 0.0, 0.0, piece_dens]
            } else {
                [
                    d[0],
                    d[1] * (if rocky { 0.4 } else { 1.0 }) + (if bank { 0.08 } else { 0.0 }),
                    if bank { 1.1 } else if bloom { 0.9 } else if rocky { if alpine { 0.3 } else { 0.08 } } else if shore { 0.35 } else { d[2] },
                    d[3] + (if rocky { 0.35 } else { 0.0 }) + (if shore { 0.05 } else { 0.0 }),
                    if mountain { if rocky { 0.07 } else { 0.02 } } else { 0.0 },
                    if pillars { 0.04 } else { 0.0 },
                    if c == 0 && (bn == MEADOW || dry) && !bank { 0.006 } else { 0.0 },
                    if c >= 3 && (bn == WOODLAND || bn == CONIFER) { 0.05 } else { 0.0 },
                    piece_dens,
                ]
            };
            for (kind, &dk) in dens.iter().enumerate() {
                let mut cnt = (dk + next()).floor() as i64;
                if kind == 8 && cnt != 0 {
                    let (pi, pj, pw) = (i - PIECE_CLEAR, j - PIECE_CLEAR, 2 * PIECE_CLEAR + 1);
                    if cx.any_road(pi, pj, pw, pw) || !cx.sets_in(pi, pj, pw, pw).is_empty() {
                        cnt = 0;
                    }
                }
                let reps = if kind == 8 { cnt.min(1) } else { cnt };
                for _ in 0..reps {
                    let v = match kind {
                        0 => {
                            let tbl = if rocky { T_ROCK } else if bn == CONIFER { if lo > snow - 150.0 { T_HIGH } else { T_CONIFER } }
                                else if moist > 0.7 { T_WET } else if bn == STEPPE { T_STEPPE } else if bn == MEADOW { T_MEADOW } else { T_WOODLAND };
                            pick(tbl, next())
                        }
                        1 => {
                            if bank && next() < 0.7 {
                                WILLOW_SHRUB
                            } else {
                                let tbl = if alpine { ALPINE_BUSHES } else if bn == CONIFER { B_CONIFER } else if dry { STEPPE_BUSHES } else if rocky { B_DRY } else { B_BROADLEAF };
                                pick(tbl, next())
                            }
                        }
                        2 if bank => pick(BANK_GROUND, next()),
                        2 if bloom => pick(FLOWERS, next()),
                        2 => {
                            let tbl = if alpine { ALPINE_GROUND } else if shore { SHORE_GROUND } else if dry { STEPPE_GROUND }
                                else if c >= 3 { if bn == CONIFER { G_CONIFER } else { G_FOREST } } else { G_OPEN };
                            pick(tbl, next())
                        }
                        3 => {
                            let tbl = if shore { SHORE_ROCKS_T } else if next() < (if scree { 0.4 } else if rocky { 0.35 } else { 0.15 }) { ROCKS_BIG } else { ROCKS_SMALL };
                            pick(tbl, next())
                        }
                        6 => pick(if dry { SOL_STEPPE } else { SOL_MEADOW }, next()),
                        7 => pick(DEAD, next()),
                        8 => piece.unwrap(),
                        _ => pick(if kind == 4 { BLOCKS } else { PILLARS }, next()),
                    };
                    let px = (i as f64 + 0.1 + 0.8 * next()) * CELL;
                    let pz = (j as f64 + 0.1 + 0.8 * next()) * CELL;
                    let fu = px / CELL - i as f64;
                    let fv = pz / CELL - j as f64;
                    let (ca, cb, cc, cd) = (lvi(a, b), lvi(a + 1, b), lvi(a, b + 1), lvi(a + 1, b + 1));
                    let py = (ca + (cb - ca) * fu) * (1.0 - fv) + (cc + (cd - cc) * fu) * fv + y0(v);
                    let s = (if kind == 0 && c <= 2 { 0.65 } else if kind == 2 && bloom { 1.1 } else if kind == 6 { 0.9 } else { 0.8 }) + 0.4 * next();
                    o.v.push(v);
                    let dk = dock.unwrap_or((0, 0, 0.0, 0.0));
                    let e: [f64; 5] = if v == JETTY {
                        [(i as f64 + 0.5) * CELL + (dk.0 * 6) as f64, dk.2 + 0.35 - 0.22, (j as f64 + 0.5) * CELL + (dk.1 * 6) as f64, dk.3, 1.0]
                    } else if v == LIGHTHOUSE {
                        [(i as f64 + 0.5) * CELL, py, (j as f64 + 0.5) * CELL, dk.3, 1.0]
                    } else {
                        [px, py, pz, next() * PI * 2.0, s]
                    };
                    o.p.extend(e.iter().map(|&q| q as f32));
                }
            }
        }
    }
    // the farm fields' crops: patches on the field's 4 m grid, in the chunk of their middle, 12 cm into the ground
    for f in fs {
        let Some(v) = CROP_VARIANT[f.crop as usize] else { continue };
        let nu = ((f.len - 6.0) / CROP_PATCH).floor() as i64;
        let nv = ((f.wid - 6.0) / CROP_PATCH / 2.0).floor() as i64 * 2;
        for a in 0..nu {
            for b in 0..nv {
                let u = (a as f64 - nu as f64 / 2.0 + 0.5) * CROP_PATCH;
                let w2 = (b as f64 - nv as f64 / 2.0 + 0.5) * CROP_PATCH;
                let px = f.x + f.ux * u - f.uz * w2;
                let pz = f.z + f.uz * u + f.ux * w2;
                let ca = (px / CELL).floor() as i64 - i0;
                let cb = (pz / CELL).floor() as i64 - j0;
                if ca < 0 || cb < 0 || ca >= CHUNK || cb >= CHUNK {
                    continue;
                }
                let fu = px / CELL - (i0 + ca) as f64;
                let fv = pz / CELL - (j0 + cb) as f64;
                let (q0, q1, q2, q3) = (lvi(ca, cb), lvi(ca + 1, cb), lvi(ca, cb + 1), lvi(ca + 1, cb + 1));
                o.v.push(v);
                let py = (q0 + (q1 - q0) * fu) * (1.0 - fv) + (q2 + (q3 - q2) * fu) * fv - 0.12;
                o.p.extend([px as f32, py as f32, pz as f32, f.yaw as f32, 1.0f32]);
            }
        }
    }
    o.cls = cls;
    o.lv = lv;
    o
}

/// vegetation.js lilies: water lilies in a lake cell next to the land, on the lake's surface
fn lilies(cx: &mut Ctx, i: i64, j: i64, o: &mut Out) {
    let x = (i as f64 + 0.5) * CELL;
    let z = (j as f64 + 0.5) * CELL;
    let Some(lake) = cx.lake_at(x, z) else { return };
    if !(cx.water(i, j) && cx.water(i + 1, j) && cx.water(i, j + 1) && cx.water(i + 1, j + 1)) {
        return;
    }
    if cx.water(i - 1, j) && cx.water(i + 2, j) && cx.water(i, j - 1) && cx.water(i, j + 2) {
        return;
    }
    let h = hash3(cx.seed ^ 0x1117, i as i32, j as i32);
    let mut q = 0i32;
    let mut next = || {
        q += 1;
        unit(hash3(h as i32, q, 79))
    };
    let n = (0.3 + next()).floor() as i64;
    for _ in 0..n {
        o.v.push(WATER_LILY);
        let px = (i as f64 + 0.2 + 0.6 * next()) * CELL;
        let pz = (j as f64 + 0.2 + 0.6 * next()) * CELL;
        let yaw = next() * PI * 2.0;
        let s = 0.8 + 0.5 * next();
        o.p.extend([px as f32, lake.surface as f32, pz as f32, yaw as f32, s as f32]);
    }
}
