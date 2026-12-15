//! Turnin' Green terrain-generation study, Rust half: the terrain generator and the road A* of
//! study/terrain-gen/src/gen/ compiled to WebAssembly, giving the same bits as the JavaScript (which stays the
//! reference; study/terrain-gen/src/gen/wasm.js loads this module, `npm run check` compares the two).
//!
//! The interface is plain exported functions on numbers and pointers into the module's memory (no wasm-bindgen; a few
//! imports from `env`, see world.rs `host`):
//! terrains are kept in slots by a handle; buffers are owned here and read by JavaScript right after the call.
pub mod mesh;
pub mod noise;
pub mod rivers;
pub mod route;
pub mod terrain;
pub mod veg;
pub mod world;

use std::cell::RefCell;
use terrain::{Cfg, Terrain, CFG_LEN};

thread_local! {
    static SLOTS: RefCell<Vec<Option<Terrain>>> = const { RefCell::new(Vec::new()) };
    static OUT: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
    static PATH: RefCell<Vec<i32>> = const { RefCell::new(Vec::new()) };
    static SCRATCH: RefCell<Vec<u64>> = const { RefCell::new(Vec::new()) };
    static ROADS: RefCell<Vec<mesh::Roads>> = const { RefCell::new(Vec::new()) };
    static OUT32: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
    static WORLDS: RefCell<Vec<Option<world::Sm>>> = const { RefCell::new(Vec::new()) };
    static OUT8: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static OUT16: RefCell<Vec<i16>> = const { RefCell::new(Vec::new()) };
    static VEG: RefCell<veg::Out> = RefCell::new(veg::Out::default());
}

fn with_world<R>(h: u32, f: impl FnOnce(&mut Terrain, &mut world::Sm) -> R) -> R {
    WORLDS.with(|w| {
        let mut w = w.borrow_mut();
        let sm = w[h as usize].as_mut().expect("no world");
        with_terrain(h, |t| f(t, sm))
    })
}

fn with_terrain<R>(h: u32, f: impl FnOnce(&mut Terrain) -> R) -> R {
    SLOTS.with(|s| f(s.borrow_mut()[h as usize].as_mut().expect("freed terrain")))
}

/// A scratch buffer of at least `bytes` bytes (8-aligned) for passing arrays in; valid until the next call.
#[no_mangle]
pub extern "C" fn scratch(bytes: u32) -> *mut u8 {
    SCRATCH.with(|s| {
        let mut s = s.borrow_mut();
        let words = (bytes as usize).div_ceil(8);
        if s.len() < words {
            s.resize(words, 0);
        }
        s.as_mut_ptr() as *mut u8
    })
}

/// A new terrain; the tuning is read from the scratch buffer (CFG_LEN f64s). Returns its handle.
#[no_mangle]
pub extern "C" fn terrain_new(seed: i32, home_spacing: f64, home_jitter: f64, players: u32) -> u32 {
    let cfg = SCRATCH.with(|s| {
        let s = s.borrow();
        let v: Vec<f64> = s[..CFG_LEN].iter().map(|w| f64::from_bits(*w)).collect();
        Cfg::from_slice(&v)
    });
    let t = Terrain::new(seed, cfg, home_spacing, home_jitter, players as usize);
    let h = SLOTS.with(|s| {
        let mut s = s.borrow_mut();
        if let Some(k) = s.iter().position(|x| x.is_none()) {
            s[k] = Some(t);
            k as u32
        } else {
            s.push(Some(t));
            (s.len() - 1) as u32
        }
    });
    ROADS.with(|r| {
        let mut r = r.borrow_mut();
        while r.len() <= h as usize {
            r.push(mesh::Roads::default());
        }
        r[h as usize] = mesh::Roads::default();
    });
    h
}

#[no_mangle]
pub extern "C" fn terrain_free(h: u32) {
    SLOTS.with(|s| {
        if let Some(x) = s.borrow_mut().get_mut(h as usize) {
            *x = None;
        }
    });
    WORLDS.with(|w| {
        if let Some(x) = w.borrow_mut().get_mut(h as usize) {
            *x = None;
        }
    });
}

#[no_mangle]
pub extern "C" fn raw_at(h: u32, x: f64, z: f64) -> f64 {
    with_terrain(h, |t| t.raw_at(x, z))
}

#[no_mangle]
pub extern "C" fn raw_approx(h: u32, x: f64, z: f64) -> f64 {
    with_terrain(h, |t| t.raw_approx(x, z))
}

/// The heights of a box of corners ((w + 1) × (d + 1) f64s, row by row); returns the pointer to them.
#[no_mangle]
pub extern "C" fn raw_grid(h: u32, i0: i32, j0: i32, w: i32, d: i32) -> *const f64 {
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        with_terrain(h, |t| t.raw_grid(i0, j0, w, d, &mut o));
        o.as_ptr()
    })
}

#[no_mangle]
pub extern "C" fn bump_count(h: u32) -> u32 {
    with_terrain(h, |t| t.bumps.len() as u32)
}

/// One added mountain group: x, z, r, h into the output buffer; returns its pointer.
#[no_mangle]
pub extern "C" fn bump(h: u32, k: u32) -> *const f64 {
    let b = with_terrain(h, |t| t.bumps[k as usize]);
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        o.clear();
        o.extend_from_slice(&[b.x, b.z, b.r, b.h]);
        o.as_ptr()
    })
}

/// The road A* on a grid passed in the scratch buffer: the corner levels ((w + 1) × (d + 1) i16), then the centre
/// levels (w × d i16), then the walls (w × d u8). Returns the path length (pairs of local cell, level in
/// path_ptr()), or -1 if there is none.
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn route(
    i0: i32, j0: i32, w: i32, d: i32,
    pai: i32, paj: i32, padir: i32, pbi: i32, pbj: i32,
    run: i32, cut: i32, no_dir: i32, max_expanded: f64, near: i32,
    slope_cost: f64, turn_cost: f64, earth_cost: f64, h_weight: f64,
) -> i32 {
    let (nl, nc) = (((w + 1) * (d + 1)) as usize, (w * d) as usize);
    let p = route::Params {
        i0: i0 as i64, j0: j0 as i64, w: w as i64, d: d as i64,
        pai: pai as i64, paj: paj as i64, padir: padir as i64, pbi: pbi as i64, pbj: pbj as i64,
        run: run as i64, cut: cut as i64, no_dir: no_dir != 0, max_expanded: max_expanded as i64, near: near as i64,
        slope_cost, turn_cost, earth_cost, h_weight,
    };
    let res = SCRATCH.with(|s| {
        let s = s.borrow();
        let base = s.as_ptr() as *const u8;
        // SAFETY: JavaScript wrote nl + nc i16 and nc u8 into a scratch buffer of at least that size
        let (l, centre, wall) = unsafe {
            (
                std::slice::from_raw_parts(base as *const i16, nl),
                std::slice::from_raw_parts((base as *const i16).add(nl), nc),
                std::slice::from_raw_parts(base.add((nl + nc) * 2), nc),
            )
        };
        route::route(&p, l, centre, wall, &vec![0i16; nc])
    });
    match res {
        None => -1,
        Some(path) => PATH.with(|o| {
            let mut o = o.borrow_mut();
            o.clear();
            for (cell, level) in &path {
                o.push(*cell as i32);
                o.push(*level as i32);
            }
            path.len() as i32
        }),
    }
}

#[no_mangle]
pub extern "C" fn path_ptr() -> *const i32 {
    PATH.with(|o| o.borrow().as_ptr())
}

/// The road search with the grid built here (settlements.js grid() + route()). The scratch buffer holds, at the
/// given byte offsets: the corner levels ((w + 1) × (d + 1) i16) at 0, the settlements in the box (i, j, w, d i32
/// each) at `s_off`, the homes (i, j i32 each) at `h_off`. `mode` 0: the A* (returns the path length, -1 if none);
/// 1: only whether pb is reachable (1 / 0). `spec`: i0, j0, w, d, cliff span, road clear, area i0 j0 i1 j1,
/// pa i j dir, pb i j, run, cut, no_dir, near (19 i32) and lake bank, max expanded, slope, turn, earth, h weight (6 f64),
/// read from the scratch buffer at `spec_off`.
#[no_mangle]
pub extern "C" fn grid_route(h: u32, mode: i32, s_off: u32, ns: u32, h_off: u32, nh: u32, spec_off: u32) -> i32 {
    let res: Option<Option<Vec<(i64, i64)>>> = SCRATCH.with(|s| {
        let s = s.borrow();
        let base = s.as_ptr() as *const u8;
        // SAFETY: JavaScript wrote these arrays into the scratch buffer at these offsets (wasm.js gridRoute)
        let (iv, fv) = unsafe {
            (
                std::slice::from_raw_parts(base.add(spec_off as usize) as *const i32, 19),
                std::slice::from_raw_parts(base.add(spec_off as usize + 80) as *const f64, 6),
            )
        };
        let (w, d) = (iv[2] as i64, iv[3] as i64);
        let (l, sets, homes) = unsafe {
            (
                std::slice::from_raw_parts(base as *const i16, ((w + 1) * (d + 1)) as usize),
                std::slice::from_raw_parts(base.add(s_off as usize) as *const i32, ns as usize * 4),
                std::slice::from_raw_parts(base.add(h_off as usize) as *const i32, nh as usize * 2),
            )
        };
        let spec = route::GridSpec {
            i0: iv[0] as i64, j0: iv[1] as i64, w, d, cliff_span: iv[4] as i64, road_clear: iv[5] as i64,
            lake_bank: fv[0], settlements: sets, homes,
            area: [iv[6] as i64, iv[7] as i64, iv[8] as i64, iv[9] as i64],
            ports: [iv[10] as i64, iv[11] as i64, iv[13] as i64, iv[14] as i64],
        };
        let (centre, wall, wtop) = with_terrain(h, |t| route::build_grid(t, &spec, l));
        let start = (iv[10] as i64 - spec.i0) * d + (iv[11] as i64 - spec.j0);
        let goal = (iv[13] as i64 - spec.i0) * d + (iv[14] as i64 - spec.j0);
        if mode == 1 {
            return if route::reachable(&wall, w, d, start, goal) { Some(Some(Vec::new())) } else { Some(None) };
        }
        let p = route::Params {
            i0: spec.i0, j0: spec.j0, w, d,
            pai: iv[10] as i64, paj: iv[11] as i64, padir: iv[12] as i64, pbi: iv[13] as i64, pbj: iv[14] as i64,
            run: iv[15] as i64, cut: iv[16] as i64, no_dir: iv[17] != 0, max_expanded: fv[1] as i64, near: iv[18] as i64,
            slope_cost: fv[2], turn_cost: fv[3], earth_cost: fv[4], h_weight: fv[5],
        };
        Some(route::route(&p, l, &centre, &wall, &wtop))
    });
    match res.flatten() {
        None => if mode == 1 { 0 } else { -1 },
        Some(path) => {
            if mode == 1 {
                return 1;
            }
            PATH.with(|o| {
                let mut o = o.borrow_mut();
                o.clear();
                for (cell, level) in &path {
                    o.push(*cell as i32);
                    o.push(*level as i32);
                }
                path.len() as i32
            })
        }
    }
}

/// A road for the view's grading (settlements.js addRoad): its path from the scratch buffer as n × (i, j, level) i32.
#[no_mangle]
pub extern "C" fn road_add(h: u32, n: u32, pa_dir: i32, pb_dir: i32) {
    let path: Vec<(i64, i64, f64)> = SCRATCH.with(|s| {
        let s = s.borrow();
        // SAFETY: JavaScript wrote n × 3 i32 at the start of the scratch buffer
        let a = unsafe { std::slice::from_raw_parts(s.as_ptr() as *const i32, n as usize * 3) };
        a.chunks_exact(3).map(|c| (c[0] as i64, c[1] as i64, c[2] as f64)).collect()
    });
    if path.is_empty() {
        return;
    }
    ROADS.with(|r| r.borrow_mut()[h as usize].add(&path, pa_dir as i64, pb_dir as i64));
}

/// The arrays of a 3D view node (meshBuild.js buildNodeArrays): pos, nor, col one after the other (3 × 1221 × 3 f32),
/// then rock (1221 f32),
/// with the pads of the world's settlements near it.
#[no_mangle]
pub extern "C" fn node_arrays(h: u32, i0: i32, j0: i32, cells: i32) -> *const f32 {
    let m = 4 * (cells as i64) / mesh::QUADS + world::PAD_EDGE + 1;   // (the node samples 4 corners around it)
    let pads = with_world(h, |t, sm| sm.pads_near(t, i0 as i64 - m, j0 as i64 - m, cells as i64 + 2 * m, cells as i64 + 2 * m));
    OUT32.with(|o| {
        let mut o = o.borrow_mut();
        ROADS.with(|r| {
            let r = r.borrow();
            with_terrain(h, |t| mesh::node_arrays(t, &r[h as usize], &pads, i0 as i64, j0 as i64, cells as i64, &mut o));
        });
        o.as_ptr()
    })
}

/// The road cells added (road_add): how many.
#[no_mangle]
pub extern "C" fn road_count(h: u32) -> u32 {
    ROADS.with(|r| r.borrow()[h as usize].count() as u32)
}

/// A road cell's four corner heights (settlements.js roadCorners) into out_ptr(); 0 if no road there.
#[no_mangle]
pub extern "C" fn road_corners(h: u32, i: i32, j: i32) -> i32 {
    ROADS.with(|r| match r.borrow()[h as usize].corners(i as i64, j as i64) {
        None => 0,
        Some(q) => {
            OUT.with(|o| {
                let mut o = o.borrow_mut();
                o.clear();
                o.extend_from_slice(&q);
            });
            1
        }
    })
}

/// The road cells in a rectangle (settlements.js roadsIn) into path_ptr(): i, j, mask, level each; returns how many.
#[no_mangle]
pub extern "C" fn roads_in(h: u32, i: i32, j: i32, w: i32, d: i32) -> u32 {
    PATH.with(|o| {
        let mut o = o.borrow_mut();
        ROADS.with(|r| r.borrow()[h as usize].roads_in(i as i64, j as i64, w as i64, d as i64, &mut o));
        (o.len() / 4) as u32
    })
}

fn put_lakes(lakes: &[terrain::Lake]) {
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        o.clear();
        for l in lakes {
            o.extend_from_slice(&[l.rx as f64, l.rz as f64, l.x, l.z, l.r, l.surface, l.depth, l.scale]);
        }
    });
}

/// The lakes reaching into a box (terrain.js lakesIn) into out_ptr(): rx, rz, x, z, r, surface, depth, scale each.
#[no_mangle]
pub extern "C" fn lakes_in(h: u32, x0: f64, z0: f64, x1: f64, z1: f64) -> u32 {
    let l = with_terrain(h, |t| t.lakes_in(x0, z0, x1, z1));
    put_lakes(&l);
    l.len() as u32
}

/// The lake at a point (terrain.js lakeAt) into out_ptr(); 0 if none.
#[no_mangle]
pub extern "C" fn lake_at(h: u32, x: f64, z: f64) -> u32 {
    let l = with_terrain(h, |t| mesh::lake_at(t, x, z, &mut Vec::new()));
    match l {
        None => 0,
        Some(l) => {
            put_lakes(&[l]);
            1
        }
    }
}

/// terrain.js lakeS: the lake's stretched distance at a point (1 on the shore).
#[no_mangle]
pub extern "C" fn lake_s(h: u32, lx: f64, lz: f64, r: f64, scale: f64, x: f64, z: f64) -> f64 {
    let l = terrain::Lake { rx: 0, rz: 0, x: lx, z: lz, r, surface: 0.0, depth: 0.0, scale };
    with_terrain(h, |t| t.lake_s(&l, x, z))
}

/// All rivers into out_ptr(): per river the point count, its box (x0, z0, x1, z1), then x, z, surface, half width per
/// point (rivers.js); returns how many rivers.
#[no_mangle]
pub extern "C" fn rivers_all(h: u32) -> u32 {
    with_terrain(h, |t| {
        let rs = t.rivers();
        OUT.with(|o| {
            let mut o = o.borrow_mut();
            o.clear();
            for r in rs {
                o.extend_from_slice(&[(r.pts.len() / rivers::STRIDE) as f64, r.x0, r.z0, r.x1, r.z1]);
                o.extend_from_slice(&r.pts);
            }
        });
        rs.len() as u32
    })
}

/// terrain.js riverSurfaceAt: the water level of the river at a point, NaN if none.
#[no_mangle]
pub extern "C" fn river_surface(h: u32, x: f64, z: f64) -> f64 {
    with_terrain(h, |t| t.river_surface_at(x, z)).unwrap_or(f64::NAN)
}

/// terrain.js riverSurfaceNear (NaN if none).
#[no_mangle]
pub extern "C" fn river_surface_near(h: u32, x: f64, z: f64, extra: f64) -> f64 {
    with_terrain(h, |t| t.river_surface_near(x, z, extra)).unwrap_or(f64::NAN)
}

#[no_mangle]
pub extern "C" fn moisture_at(h: u32, x: f64, z: f64) -> f64 {
    with_terrain(h, |t| t.moisture_at(x, z))
}

/// The chain segments over a box (terrain.js segmentsIn) into out_ptr(): ax, az, bx, bz, w each; returns how many.
#[no_mangle]
pub extern "C" fn segments_in(h: u32, x0: f64, z0: f64, x1: f64, z1: f64) -> u32 {
    let segs = with_terrain(h, |t| t.segments_in(x0, z0, x1, z1));
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        o.clear();
        for sg in &segs {
            o.extend_from_slice(&[sg.ax, sg.az, sg.bx, sg.bz, sg.w]);
        }
    });
    segs.len() as u32
}

// ---------- the world (world.rs): the settlements, the level blocks with their pads, the links, the map tiles ----------

/// The world of a terrain. In the scratch buffer as f64: the number of models, per model w, d, weight, the number of
/// ports and 4 numbers per port (x, z, dx, dz); then the number of homes and i, j per home; then the playing area in
/// cells (i0, j0, i1, j1).
#[no_mangle]
pub extern "C" fn world_init(h: u32) {
    let (models, homes, area) = SCRATCH.with(|s| {
        let s = s.borrow();
        let mut k = 0;
        let mut next = || {
            let v = f64::from_bits(s[k]);
            k += 1;
            v
        };
        let nm = next() as usize;
        let mut models = Vec::with_capacity(nm);
        for _ in 0..nm {
            let (w, d, weight, np) = (next() as i64, next() as i64, next(), next() as usize);
            let ports = (0..np).map(|_| [next(), next(), next(), next()]).collect();
            models.push(world::Model { w, d, weight, ports });
        }
        let nh = next() as usize;
        let homes = (0..nh).map(|_| (next() as i64, next() as i64)).collect();
        let area = [next() as i64, next() as i64, next() as i64, next() as i64];
        (models, homes, area)
    });
    let seed = with_terrain(h, |t| t.seed);
    WORLDS.with(|w| {
        let mut w = w.borrow_mut();
        while w.len() <= h as usize {
            w.push(None);
        }
        w[h as usize] = Some(world::Sm::new(h, seed, models, homes, area));
    });
}

/// A region's settlement: its model index (-1: none); i, j, w, d, its turn and its pad level in out_ptr() (f64).
#[no_mangle]
pub extern "C" fn world_region(h: u32, rx: i32, rz: i32) -> i32 {
    with_world(h, |t, sm| match sm.region(t, rx as i64, rz as i64) {
        None => -1,
        Some(k) => {
            let s = &sm.sets[k];
            OUT.with(|o| {
                let mut o = o.borrow_mut();
                o.clear();
                o.extend_from_slice(&[s.i as f64, s.j as f64, s.w as f64, s.d as f64, s.rot as f64, s.pad]);
            });
            s.model as i32
        }
    })
}

#[no_mangle]
pub extern "C" fn out_ptr() -> *const f64 {
    OUT.with(|o| o.borrow().as_ptr())
}

/// The levels of a block of 64 × 64 corners with the pads (world.js block); returns the pointer to 4096 i16.
#[no_mangle]
pub extern "C" fn world_block(h: u32, bi: i32, bj: i32) -> *const i16 {
    OUT16.with(|o| {
        let mut o = o.borrow_mut();
        with_world(h, |t, sm| {
            let b = sm.block(t, bi as i64, bj as i64);
            o.clear();
            o.extend_from_slice(b);
        });
        o.as_ptr()
    })
}

/// The height with the pads (world.js rawAt; approx != 0: rawApprox).
#[no_mangle]
pub extern "C" fn world_raw(h: u32, x: f64, z: f64, approx: i32) -> f64 {
    with_world(h, |t, sm| sm.raw(t, x, z, approx != 0))
}

/// A region's link along an axis (settlements.js link); what it decided is read with world_drain.
#[no_mangle]
pub extern "C" fn world_link(h: u32, rx: i32, rz: i32, axis: i32) {
    with_world(h, |t, sm| {
        sm.link(t, rx as i64, rz as i64, axis as u8);
    });
}

/// A region's rescue link (settlements.js rescue).
#[no_mangle]
pub extern "C" fn world_rescue(h: u32, rx: i32, rz: i32) {
    with_world(h, |t, sm| {
        if let Some(s) = sm.region(t, rx as i64, rz as i64) {
            sm.rescue(t, s);
        }
    });
}

/// A link decided elsewhere (settlements.js accept): has = 0 none; else its ports' indices and its path (n × i, j,
/// level i32) from the scratch buffer.
#[no_mangle]
pub extern "C" fn world_accept(h: u32, rx: i32, rz: i32, axis: i32, has: i32, pa: i32, pb: i32, n: u32) {
    let data = if has != 0 {
        let path = SCRATCH.with(|s| {
            let s = s.borrow();
            // SAFETY: JavaScript wrote n × 3 i32 at the start of the scratch buffer
            let a = unsafe { std::slice::from_raw_parts(s.as_ptr() as *const i32, n as usize * 3) };
            a.chunks_exact(3).map(|c| (c[0] as i64, c[1] as i64, c[2] as i64)).collect()
        });
        Some((pa as usize, pb as usize, path))
    } else {
        None
    };
    with_world(h, |t, sm| sm.accept(t, (rx as i64, rz as i64, axis as u8), data));
}

/// The links decided since the last call, into path_ptr() as i32: per link rx, rz, axis (2: rescue), its flag
/// (failed / isolated), whether it has a road, then a's and b's region, the ports' indices, the path length n and
/// n × (i, j, level). Returns the number of i32s.
#[no_mangle]
pub extern "C" fn world_drain(h: u32) -> u32 {
    with_world(h, |_, sm| {
        PATH.with(|o| {
            let mut o = o.borrow_mut();
            o.clear();
            for (key, flag) in sm.log.drain(..) {
                o.extend_from_slice(&[key.0 as i32, key.1 as i32, key.2 as i32, flag as i32]);
                match sm.links.get(&key).and_then(|l| l.as_ref()) {
                    None => o.extend_from_slice(&[0; 8]),
                    Some(l) => {
                        let (a, b) = (&sm.sets[l.a], &sm.sets[l.b]);
                        o.extend_from_slice(&[1, a.rx as i32, a.rz as i32, b.rx as i32, b.rz as i32, l.pa as i32, l.pb as i32, l.path.len() as i32]);
                        for &(i, j, lv) in &l.path {
                            o.extend_from_slice(&[i as i32, j as i32, lv as i32]);
                        }
                    }
                }
            }
            o.len() as u32
        })
    })
}

/// A 2D map tile (mapTile.js): the heights ((128 + 2)² f32), the colours (128² × 4), the classes and the landscape
/// types (128² each) one after the other; returns the pointer.
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn world_tile(h: u32, mpp: f64, tx: i32, tz: i32, x0: f64, z0: f64, x1: f64, z1: f64, snow_line: f64) -> *const u8 {
    OUT8.with(|o| {
        let mut o = o.borrow_mut();
        with_world(h, |t, sm| sm.tile(t, mpp, tx as f64, tz as f64, [x0, z0, x1, z1], snow_line, &mut o));
        o.as_ptr()
    })
}

/// settlements.js ensureArea in Rust (world.rs ensure_area): 1 when everything is done, 0 when the budget ran out;
/// read what it decided with world_drain, the progress with world_progress.
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn world_ensure(h: u32, i: i32, j: i32, w: i32, d: i32, budget_ms: f64, has_focus: i32, fi: f64, fj: f64, part: u32, parts: u32, queue: i32) -> i32 {
    let focus = if has_focus != 0 { Some((fi, fj)) } else { None };
    with_world(h, |t, sm| sm.ensure_area(t, i as i64, j as i64, w as i64, d as i64, budget_ms, focus, part as usize, parts as usize, queue != 0)) as i32
}

/// The progress of the last world_ensure into out_ptr(): done, total.
#[no_mangle]
pub extern "C" fn world_progress(h: u32) {
    let (p, waiting) = with_world(h, |_, sm| (sm.progress, sm.waiting));
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        o.clear();
        o.extend_from_slice(&[p.0 as f64, p.1 as f64, waiting as i32 as f64]);
    });
}

// ---------- the vegetation scatter (veg.rs, vegetation.js scatter) ----------

/// How many variants veg.rs knows (vegetation.js checks it against VEG_VARIANTS).
#[no_mangle]
pub extern "C" fn veg_variant_count() -> u32 {
    veg::VARIANTS
}

/// The scatter of the chunk (ci, cj). In the scratch buffer as f64: the number of fields, the number of buildings, then
/// per field x, z, ux, uz, len, wid, yaw, crop, then per building i, j, w, d. Returns the number of elements; the
/// arrays are read with veg_v (n u8, then the classes and the meadow flags, 1024 u8 each), veg_p (5 n f32) and
/// veg_lv (33 × 33 i16).
#[no_mangle]
pub extern "C" fn veg_scatter(h: u32, ci: i32, cj: i32, snow_line: f64) -> u32 {
    let (fs, blds) = SCRATCH.with(|s| {
        let s = s.borrow();
        // SAFETY: JavaScript wrote the counts and the records as f64 at the start of the scratch buffer
        let head = unsafe { std::slice::from_raw_parts(s.as_ptr() as *const f64, 2) };
        let (nf, nb) = (head[0] as usize, head[1] as usize);
        let a = unsafe { std::slice::from_raw_parts(s.as_ptr() as *const f64, 2 + nf * 8 + nb * 4) };
        let fs: Vec<veg::Field> = a[2..2 + nf * 8].chunks_exact(8)
            .map(|c| veg::Field { x: c[0], z: c[1], ux: c[2], uz: c[3], len: c[4], wid: c[5], yaw: c[6], crop: c[7] as i64 })
            .collect();
        let blds: Vec<veg::Bld> = a[2 + nf * 8..].chunks_exact(4).map(|c| (c[0] as i64, c[1] as i64, c[2] as i64, c[3] as i64)).collect();
        (fs, blds)
    });
    let out = ROADS.with(|r| {
        let r = r.borrow();
        with_world(h, |t, sm| {
            let seed = t.seed;
            veg::scatter(t, sm, &r[h as usize], seed, snow_line, ci as i64, cj as i64, &fs, &blds)
        })
    });
    let n = out.v.len() as u32;
    VEG.with(|v| {
        let mut v = v.borrow_mut();
        *v = out;
        let (cls, meadow) = (std::mem::take(&mut v.cls), std::mem::take(&mut v.meadow));
        v.v.extend_from_slice(&cls);
        v.v.extend_from_slice(&meadow);
    });
    n
}

#[no_mangle]
pub extern "C" fn veg_v() -> *const u8 {
    VEG.with(|v| v.borrow().v.as_ptr())
}

#[no_mangle]
pub extern "C" fn veg_p() -> *const f32 {
    VEG.with(|v| v.borrow().p.as_ptr())
}

#[no_mangle]
pub extern "C" fn veg_lv() -> *const i16 {
    VEG.with(|v| v.borrow().lv.as_ptr())
}
