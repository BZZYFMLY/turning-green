# terrain-wasm: the terrain generator in Rust / WebAssembly

The second engine of the [`terrain-gen`](../terrain-gen/) study. It contains the same terrain generator and the same
road A* as `terrain-gen/src/gen/`, written in Rust and compiled to WebAssembly. The JavaScript stays the reference and
the default, and the two run side by side. On the study page, the **Motor** select switches between them.

## The same bits

The engines must give the same levels and the same roads, bit for bit:

- the Rust performs the same f64 operations in the same order (Rust never fuses or reorders float operations);
- JavaScript `| 0` becomes wrapping i32 arithmetic, `Math.imul` becomes `wrapping_mul`, and `>>>` becomes an
  unsigned shift;
- the A* uses the same state ids and the same heap order, and stores g as f32 in the dense arrays, like the JavaScript.

`npm run check` in `terrain-gen` compares the two engines on every run:

- the added mountain groups;
- many boxes of corners and single points, in every world size;
- the roads of the first 5 seeds.

**A change to the generator must be made in both places** (`src/terrain.rs`, `src/noise.rs`, `src/route.rs`).

## Build

You need Rust with the `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`). Then run:

```sh
cd study/terrain-gen
npm run build:wasm   # cargo build --release, then copies the module to src/wasm/terrain.wasm
```

The built module (`terrain-gen/src/wasm/terrain.wasm`, about 80 kB) is committed, so the study runs without Rust.
There are no dependencies and no wasm-bindgen: the module exports plain functions on numbers and pointers into its
own memory, and `terrain-gen/src/gen/wasm.js` loads it with `WebAssembly.instantiate`. It imports a few functions
from `env` (wasm.js gives them): `now` (the routing budget), `queue_next` / `queue_load` (the route workers' shared
queue of regions) and `block_get` / `block_put` (the level blocks shared by every thread of the page,
`terrain-gen/src/gen/sharedLevels.js`). Outside the browser they fall back to doing nothing shared.

## What it does

| Export | What |
|---|---|
| `terrain_new(seed, spacing, jitter, players)` | A terrain (the tuning is read from `scratch`). Returns a handle. |
| `raw_at`, `raw_approx`, `raw_grid` | Heights: the exact one, the approximate one, a box of corners. |
| `bump_count`, `bump` | The added mountain groups, for the comparison. |
| `grid_route(...)` | The road search's grid (walls: water, cliffs, settlements, lake banks, the playing area, the start areas) and the A* or the flood fill on it (`settlements.js` `grid()`, `route()`, `reachable()`). Only the levels and the settlements' boxes go across. |
| `route(...)` | The A* alone, on a grid built in JavaScript. |
| `world_init`, `world_region`, `world_block`, `world_raw` | The world (`src/world.rs`, `world.js` + `settlements.js`): the settlement of a region (the same site search), the 64 × 64 level blocks with the settlements' levelled pads, a height with the pads. |
| `world_link`, `world_rescue`, `world_accept`, `world_drain` | The links between the settlements and the rescue links (port pair, the search steps of `findPath`, the grid and the A* on the world's own levels, nothing copied in); a link decided by another route worker; what was decided, for `SettlementMap` to keep. |
| `world_tile(...)` | A 2D map tile (`src/mapTile.js`): heights, colours, classes, landscape types. |
| `world_ensure`, `world_progress` | `ensureArea`: the region order around the camera, the time budget, every parts-th region or the next one from the shared queue, the links first and the rescues after (waiting for the other workers' links). |
| `lakes_in`, `lake_at`, `lake_s`, `moisture_at`, `segments_in` | The lakes, the moisture and the chain segments for the map and the view (`terrain.js`). |
| `road_add`, `road_count`, `road_corners`, `roads_in` | The road cells (`settlements.js` `addRoad`, `roadCorners`, `roadsIn`): the view grades the terrain to them and lays the road tiles from them. |
| `road_add(h, n, paDir, pbDir)`, `node_arrays(h, i0, j0, cells, np)` | The 3D view's terrain node (`src/meshBuild.js` `buildNodeArrays`): heights with the settlements' pads, lake lowering, grading to the roads (cuts and embankments), normals, biome colours and the tint, the skirts. The roads are sent once each (`road_add`); the pads near the node go with each call. Bit-identical with the JS (checked in `npm run check`). |

With the Rust engine the JavaScript `SettlementMap` only keeps a copy of what Rust decided (the settlements and the
links), so everything that reads it works the same; the road cells, the lakes, the chains and the moisture are asked
from Rust. JavaScript keeps the workers and the relay of their links, and everything drawn: Three.js, the shaders,
the water meshes, the map's canvas and the UI.

The A* itself keeps its dense arrays between the searches (a stamp per state instead of filling millions of entries
every time). It cannot be cut shorter without changing the roads: of the failing searches (the wide boxes with deep
cuts, about a quarter of the A* time) none is provably hopeless even with the road levels taken into account (a relaxed
fill over cell × level), they only run out of their expansion budget; and building the walls is 2% of the time.

## Measured (Node 24, seed 1–3)

| | JS | Rust / WASM |
|---|---|---|
| 1 M corner levels (`rawGrid`) | 0.16 s | 0.11 s |
| 200 k approximate points | 0.39 s | 0.27 s |
| The roads of 3 seeds (A* incl. its grid) | 2.4 s | 1.5 s (1.2 s with the grid in Rust) |
| A 3D view node, fine (32 cells) / coarse (512 cells) | 9.2 / 54 ms | 7.5 / 33 ms |
| The whole network of the small playing area (seed 1, 2, 3, 8) | 3.6, 2.4, 5.1, 2.0 s | 1.7, 1.4, 2.8, 1.0 s |
| Its levels with the pads (5 M corners) | 260–610 ms | 205–385 ms |
| 5 map tiles | 160–245 ms | 110–130 ms |

About **1.5×**. V8's JIT already runs the integer and float code of the JavaScript well, so WebAssembly gains little.
The bigger gains came from the algorithms (the 20 m lattice: 6–8×, the block levels).

In the browser, the whole road network of the medium playing area (seed 1, 185 roads, 4 route workers) takes
6.5–7 s with the JavaScript engine and 4.6–4.9 s with the Rust one. With 1 worker and the JavaScript engine it took
about 25 s.
