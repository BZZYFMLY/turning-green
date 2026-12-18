# Terrain-generation study

The first step of [`plans/done/map-generation-plan.md`](../../plans/done/map-generation-plan.md) (chapter 3): a playable prototype of
the new map generation. Nothing in the game changes until the project owner accepts this study (3.4).

```
npm install
npm run dev      # the study page; the SAVE button writes game/src/config/mapgen.js and src/config.js (dev server only)
npm run check    # self-check on 100 seeds (or: npm run check -- 20)
npm run check:browsers   # the map of seeds 1–100 bit for bit the same in Node, Chrome, Edge and Firefox, JS = Rust
npm run build
```

## Layout

- [`game/src/sim/terrain/v2/`](../../game/src/sim/terrain/v2/): the generator, **in the game since 2026-12-17**
  (plans/done/terrain-integration-plan.md step 1; the study imports it from there, there is one copy). Pure, deterministic
  functions with the game's rules (`game/src/sim/detmath.js`): only `+ − × /`, `Math.floor`, `Math.abs`, `Math.sqrt`,
  `Math.imul` and integer bit operations (the game's `npm run determinism` lints it and compares JS and WASM on fixed
  seeds). `terrain.wasm` (the Rust engine, built from `../terrain-wasm`) is in the same folder.
  - `noise.js`: integer hash, seeded PRNG (the same mulberry32 as `sim/decor.js`), value noise, fbm, ridged noise.
  - `terrain.js`: `createTerrain(seed, cfg)` → `levelAt(i, j)` (whole-number corner level, 1 level = 1 m, the sea is
    level 0), `heightAt(x, z)` (bilinear between the corner levels, plan 4.1), `rawAt`, `moistureAt`, the homes, the
    mountain chains. `levelHash()` for the determinism check.
  - `homes.js`: a copy of the game's `homesFor()` (keep the two in step).
  - `biome.js`: the landscape types (plan 4.2).
  - `vegetation.js`: the vegetation class per cell (`vegAt`: none, scrub, sparse, forest, denseForest) and the element
    scatter per 32 × 32-cell chunk (plan 4.4).
  - `config.js`: re-exports the tuning, the game's `game/src/config/mapgen.js` (`MAPGEN` as `CONFIG`).
- `src/config.js`: the study's own start settings (`STUDY`: seed, size, winter, view distance, field of view,
  particles, shadows, game renderer) and the tuning re-exported. The SAVE button writes `STUDY` here and the tuning
  into `game/src/config/mapgen.js`, so every setting of the panel goes into a file.
- `src/view3d.js`: the 3D view, a quadtree of terrain nodes (32 × 32 quads each; near the camera one vertex per cell
  corner, so the surface is exactly the simulation's levels), skirts against cracks, snow in the shader.
- `src/map2d.js`: the 2D map (landscape colours, hill shading, contours every 100 m, chains, homes, the 3D view).
- `scripts/check.mjs`: the self-check (plan 3.2).

## What it shows now (milestone 1 + settlements)

- Seed and random seed; the same seed always gives the same map (the page shows the level hash, `npm run check` prints
  the hashes of seeds 1–5: Chrome and Node gave the same, 2026-12-14).
- Sea, coast and land from the continentality (the start area leans to land, plan 4.2), about 20% sea.
- Plains and hill country, mountain groups (ridged noise) and long **mountain chains** (30 km regions, 20–50 km long
  ridge lines with passes and side ridges, plan 4.5); about 18% of the land is above 150 m, peaks up to 800 m.
- Rare **terraced** areas (plateaus and scarps).
- **Build test** (plan 4.3, `game/src/sim/terrain/v2/buildProbe.js`): pick a building (and a quarter turn, and the game day for the
  carbon fee) in the panel, then click the terrain: its footprint goes on the clicked cell, with the base level (the
  mean of the corner levels, rounded), the earthwork (Σ |corner − base|), its price (4 $ a unit), its CO₂ points
  (0.05 a unit) and the carbon fee of that day (the game's `BALANCE`), or why it cannot be built (water, cliff, a
  bigger level span than 20% of the shorter side, 2..12, a settlement, a road, outside the playing area). A green or
  red slab shows the footprint at its base level in the 3D view. `npm run check` compares it with the plan's table
  and checks that the start buildings of every home can be built.
- The start **pumpjack and warehouse** of every home are the game's models (`assets/models/`), on the base level of
  their footprint. Every placed model (start, industrial, settlement) is centred on its footprint by its bounding box
  as in the game (`src/modelFit.js`, ModelLibrary.js: several GLBs have their origin off the middle, the coal mine's
  by half a cell both ways) and copied with its own bones (the skinned pumpjack was not drawn). In the 3D view the
  ground under the start and industrial buildings is levelled to their base level, blending back over a cell around
  them (`meshBuild.js flattenPads`, presentation only: the levels stay), so on a slope it no longer rises through
  their floor. Every port opens towards its building: the first building of a home (the pumpjack) gets no road of its own,
  the next ones' roads end on its port from their side, so once the industrial roads are laid a port without that
  branch gets a road of one cell (`industryLayer.js connectPorts`; the generator, and so the JS = Rust check, stay
  the same).
- **Canyons** (plan 4.5): meandering valleys with a flat floor and steep, cliffy sides, in the terraced areas and the dry
  land around them (the same mask noise, `CANYON_REACH` below the terrace threshold); on the terraces their sides are
  stepped. `canyonDepth` (default 70 m, 0 turns them off) sets the depth; the floor stays above 8 m, and the home zones
  smooth them away. About a quarter of the medium playing areas have one. The mask and the line are interpolated on the
  20 m lattice with the other smooth layers.
- A mountain 2–6 km from every home: where the seed gave none, a mountain group is added (on a crowded coast it rises
  from the shallow sea as a mountainous island).
- The **guarantee zone** around the 8 actual homes (600 m; its edge irregular, ±200 m by a 500 m noise, so it is no circle and is sure only to 400 m): land, gentle, no cliff; mountains stay 2 km away.
- Landscape colours, rock on steep slopes, the snow line in the shader with a winter slider (seasonal snow line).
- Tuning sliders, SAVE (writes the game's `game/src/config/mapgen.js`, the generator's only tuning, and the study's `src/config.js`), measurements over the map area (sea, land, mountains, landscape types, highest point, the
  nearest mountain from every home, FPS, node building time).
- **Settlements and roads** (`game/src/sim/terrain/v2/settlements.js`, taken over from the game's `game/src/sim/settlements.js`):
  the same 1 km regions, spawn chance, settlement weights, gaps, ports, street centrelines, links and road tiles.
  Changes for the terrain:
  - every settlement looks for the best of 14 sites in its region (dry, not too steep, coast is a plus), and the ground
    under it is levelled to one pad level with a 50 m soft edge (`game/src/sim/terrain/v2/world.js`, plan 4.3);
  - the road search (A* over cell, direction and straight run, as in the game) also carries the road's own level: it
    climbs at most one level per cell (20%) and lies at most 4 m below or above the ground, the difference being cut or
    embankment (its earthwork costs in the A*, so serpentines come by themselves). No road on water, through a
    settlement or on a cliff. It tries the game's long straight runs first, then free turns, cuts and wider boxes.
  - **Every settlement is on the network**: if none of its links found a road, a rescue link goes to the nearest
    settlement; a remote one (on a mountain) gets a long search without directions (seconds, in the worker), with
    deep cuts (8 m) through the rock bands as the very last chance. Only an island stays without road (bridges later).
  - The 3D terrain is graded to the roads (cuts and embankments with 45° slopes; presentation only, the levels stay).
- **World size and playing area** (plan 4.7): tiny / small / medium / large set the home spacing
  (`game/src/config/worldSizes.js`, shared with the game); the camera stays in a square around the 3 × 3 grid of home
  places, half the spacing beyond the outer ones (medium: 500 cells, about 16 × 16 km). Only the playing area is
  generated in detail (levels kept, settlements, roads, the 2D map); beyond it the 3D view shows a coarse backdrop.
  The mountain distances scale with the size; `npm run check` checks all four sizes.
- **Lakes** (plan 4.2): in every 4 km square a lake with the chance `lakeChance`, its radius between `lakeMinSize`
  and `lakeMaxSize` (sliders). Irregular outline, one water level 1 m under the lowest point of its rim. A lake is
  always a hollow: its bed is at least 1 m under the water even at the shore, and a rim at least 1 m above the water
  runs 80 m around it, then falls back to the terrain (exact per point, after the lattice and the terraces). Not near
  the sea, in the guarantee zones, on terraces, on steep ground or where the ground around falls away too deep.
  Roads and settlements keep 40 m off the shore line (`LAKE_BANK`). The check tests every corner of every lake:
  no dry bed, no open rim, no road on the bank.
- **Two engines**: the heights and the road A* run in this JavaScript (the reference, the default) or in the same
  code in Rust compiled to WebAssembly ([`../terrain-wasm`](../terrain-wasm/), the **Motor** select;
  `createWorld(seed, cfg, size, 'wasm')`). The two give the same bits; `npm run check` compares them on every run.
  The Rust version is about 1.5× faster. Rebuild the module with `npm run build:wasm` (needs Rust).
- **Fast levels**: the noise layers (all with waves of 70 m and more) are evaluated on a 20 m lattice and
  interpolated; per corner only the terraces, the peak limit and the guarantee zones are computed. The world keeps
  its levels in 64 × 64 blocks and gives a box at once (`levelsIn`, used by the road search); far, coarse drawing
  uses `rawApprox`. Seed 1: 1 M corners 3.3 s → 0.4 s, the road search 3× faster.
- Hills and mountain groups are domain-warped and mixed with ridges, so they are irregular instead of round mounds.
  - The roads of the whole playing area are routed in advance in 1–4 workers (`src/routeWorker.js`, each takes every n-th region; the page passes every link one worker decides on to the others), nearest to the camera first (the order follows the camera; medium seed 1: about 7 s in JS, 5 s in Rust; the stats show the progress); the road tiles (`road-*` GLBs) are
    instanced and bent to the terrain in the shader by the cell's four corner levels. The settlements are the game's
    `village-*`, `town-*`, `city-*` GLBs.
  - The 3D terrain nodes and the 2D map's tiles are built in two view workers (`src/workerPool.js`, `src/meshWorker.js`:
    `src/meshBuild.js`, `src/mapTile.js`); each builds the same world and gets every road, so it grades the terrain to
    them. The page only uploads the arrays: while the roads load, the longest frame went from about 2 s to 150 ms.
    With the Rust engine the node arrays, the map tiles, the settlements, the level blocks with their pads and the
    links are all built in Rust (`study/terrain-wasm/src/world.rs`); `npm run check` compares every one of them with
    the JavaScript, bit for bit (and the lakes, the chains, the moisture and the road cells are asked from Rust too).
  - The route workers take the regions from a shared queue (a SharedArrayBuffer, `Atomics.add`): whichever worker is
    free takes the next one, so the one that got the long mountain searches does not hold back the rest; the rescue
    links start when every region's links are done and passed on. The order is fixed when the routing starts (it does
    not follow the camera then). The level blocks are shared too (`game/src/sim/terrain/v2/sharedLevels.js`: a block one thread
    computed, the others read; a worker waits for a block another one is computing). Both need cross-origin isolation:
    `vite.config.js` sends the COOP / COEP headers; without it every worker takes every n-th region and keeps its own
    blocks. `?noshare` in the address turns the shared blocks off, for comparing.
  - Medium seed 1, 4 workers, the whole network: JS about 7–8 s, Rust about 4 s (before the queue 11–12 s and 6–7 s on
    the same machine). The shared blocks do not show in this time (with `?noshare` the same): the A* dominates.
  - `npm run check` checks the first 20 seeds: settlements on a dry, level pad; every road cell on land, at most one
    level per cell, never inside a settlement.
- The shore no longer flickers: the ground under the sea is drawn 2.5 m lower (presentation only).
- Rivers (plan 4.2, method A only for now: `game/src/sim/terrain/v2/rivers.js`, the same in `terrain-wasm/src/rivers.rs`): a priority
  flood over a 100 m grid around the playing area; sources in the mountains (sliders "Folyóforrások esélye",
  `riverSourceMin`), every river runs downhill to the sea, its surface never rises. The water is 7.5 m wide at the
  source and widens downstream (6 m per km of river above, 3 m per tributary, at most 160 m), with a 2.5 m bank; the
  terrain is carved under it. On the map they are blue, in 3D a ribbon at the surface (in sharp bends its inner edge
  does not fold back).
- Bridges (plan 6.1, models `road-bridge-span`, `road-bridge-pier`, `road-bridge-abutment`): the river cells are a
  wall of their own (2) for the road search; the A* crosses them straight in one step: a ramp up over at most 12
  cells (one level per cell), the deck flat over the river (at most 60 cells) at least 7 levels over the water so
  ships pass under it, then a ramp down to the first cell where the road may lie again (6 extra per raised cell). In 3D the deck cells get the span, the straight road cell at each
  end the bridge head, and under and around the deck the structure the bridge's length calls for
  (`settlementLayer.js bridgeStructure`, every bridge measured whole, also where it runs out of the shown roads):
  - up to 6 deck cells (30 m): the concrete beam bridge, a pier (footing in the bed, 1 m shafts up to the cap) under
    every 4th deck cell;
  - 7 to 18 cells: a steel through truss (`road-bridge-truss`: a Warren panel on every deck cell, the end panels with
    the inclined end posts and the portal at the two ends, 5.8 m clear over the road), a pier every 6th cell;
  - from 19 cells (95 m): a suspension bridge (`road-bridge-suspension`): two towers a fifth of the length from the
    ends, stacked from the river bed (footing, 1 m legs, the beam under the deck, struts, the top with the saddles)
    as high as the main span's sag (a ninth of it) needs; the cables in three parabolas over the saddles into the
    anchorages beside the bridge heads, a hanger down to the deck girders on every deck cell.
  The limits are `TRUSS_MIN` / `SUSPENSION_MIN` (`__layer.bridgeKinds` in the console, for trying them out). The
  pieces bend with the deck's corner levels as the road tiles do. Under a bridge the
  view does not fill the river (no embankment on river water). `npm run check` counts them and checks the deck.
- The steepest road (`cfg.roadMaxGrade`, the Utak tab's slider, 5–35 %, 20 % by default): settlements.js `gradeRule`, a
  leaky bucket in quarter levels: a step of n levels puts 4n in, every cell lets grade / 5 out, the bucket never holds
  more than its cap. At 20 % that is one level per cell (the roads of before, the A* states unchanged); at 35 % up to two
  levels in a cell (2-2-2-1 over 4 cells); below 20 % flat cells between the sloped ones. The bridges' ramps one level
  per ceil(20 / grade) cells. `npm run check` replays every road's bucket.
- The panel: tabs (Pálya, Hangolás, Utak, Mérések, Pont, Grafika), the sliders in groups, a collapsible panel and
  minimap (kept in the browser); Mérések: tiles, the shares of the map with bars, landscapes, settlements and roads (km,
  sloped share, bridges, tunnels, climb), vegetation and traffic, frame rate.
- Tunnels (plan 4.6, `cfg.tunnels`, on by default; the panel's "Alagút" switch turns them off and regenerates):
  - the A* jumps through a mountain in one step, straight and level (both engines, bit for bit): at least 4 cells
    under the ground, 12 levels of it over the road at the deepest, at most 300 cells; never under water, a
    settlement or out of the playing area. With tunnels a cliff is a wall of its own (3): no road on it, a tunnel
    under it. Cost: `ROAD_COSTS.tunnel` per cell, `ROAD_COSTS.portal` per tunnel; where less than 5 levels of ground
    cover it the cells stay on the surface (a cut before the portal);
  - the portal (`assets/models/road-tunnel-portal`, part `TunnelPortal`) stands on the boundary between the last
    surface cell and the first tunnel cell; the head wall's rectangular block runs on behind it (part `TunnelTube`, one per
    cell) on the first tunnel cell behind each portal and on every tunnel cell the drawn ground (graded to the road)
    does not cover, so on a gentle slope the block runs on into the hill, not a wall with a hole; the two parts have no polygon offset (the hillside covers
    them where it does); the ground over the tunnel stays; the vehicles run at the road's level in a tunnel and are
    hidden there;
  - `npm run check` checks every tunnel cell (straight, level, under the ground, at most 300 cells), counts the
    tunnels, and routes two links of seed 1 that have one in the JavaScript reference too (JS = Rust);
  - the panel lists the tunnels (a click takes the camera to the first portal).
- Tunnel preparation (plan 4.6):
  - every road cell has a kind (`ROAD_KIND`: surface, bridge, tunnel), set by the road search (the deck over the
    river cells is a bridge) and kept with the road like its level (`roadKindAt`, `roadsIn` give it, in Rust too);
    the drawing takes the bridges from it, not from the heights; `npm run check` checks that it is the river test;
  - the A* step costs are one table, `ROAD_COSTS` (slope, turn, earth, bridge, tunnel, portal), the same
    in Rust (`route.rs ROAD_COSTS`, the bridge cost goes across with the others);
  - the road cells have two layers: `roadsIn` and `roadCorners` see the surface only (what takes the place of a
    building, a field or a tree, and what the ground is graded to), `roadsIn(..., true)` the cells under the ground
    too; `npm run check` tries it on a made-up tunnel in both engines;
  - under the "Alagút" switch the measurement: the roads between
    the settlements, ranked by the A* cost of their detour and climb (`src/tunnelStats.js`: length against the
    shortest possible road, climb, pass height; a click takes the camera to the road's highest point).
- The 2D map cannot be zoomed out or panned past the generated map (the playing area and its 1 km rim).
- Vegetation (plan 4.4, 6.4; all 11 families: `veg-broadleaf`, `veg-conifer`, `veg-solitary`, `veg-dead`, `veg-bush`,
  `veg-steppe`, `veg-wetland`, `veg-ground`, `veg-rock`, `veg-alpine`, `veg-shore`: 56 variants, LOD0 + LOD1 (small
  ones LOD0 only), the broadleaf and lone field trees also leafless; `veg-rock` has mountain blocks and 9–16 m rock
  columns too): `vegAt` gives the class of a cell from the landscape type, the
  moisture, the slope and a forest patch noise (groves and clearings at 700 m, a ragged edge at 160 m); no vegetation
  in water, on cliffs, on snow or within 12 cells of a home. The view (`src/vegLayer.js`) scatters per chunk from the
  chunk's hash (trees, bushes, ground cover, rocks by a table of landscape type × class; jittered, any yaw, ±20%
  size, smaller trees at forest edges), never on a road, next to one or in a settlement. One `InstancedMesh` per
  variant and step: LOD0 within 300 m of the camera, LOD1 (trees, big rocks, bushes to 600 m) to 1200 m. The chunks
  of a new road are scattered again. `npm run check` compares JS and Rust and checks the forbidden places.
  - Lone field trees (wild pear, acacia, mulberry) on open meadow and steppe; dead wood (snags, fallen logs, stumps)
    in the woods; thorn bushes, blackthorn, feather grass and wormwood on the dry steppe; reeds, sedge, cattails and
    willow shrubs on the river and lake banks, water lilies on the lakes' edges (on the surface); dwarf pine shrubs,
    rock shrubs and alpine tussocks near the snow line; driftwood, pebbles and dune grass on the beaches.
  - Small flower meadows (patches of a 250 m noise on open ground): a flower carpet draped over them (one mesh per
    chunk on the levels, transparent but for its flowers, which the shader draws as dots thinning out to the
    meadow's edge, a faint wash of their colour from afar; to 150 m beyond the near step, not in winter, not within
    3 cells of a road), with fewer single flower tufts on it; blocks on the rocky mountain sides, at the foot of
    the cliff walls and in the high conifer belt, rock columns in groups (a 400 m noise). Nothing on a cliff cell: at
    a wall's foot (3 cliff cells in the 5 × 5 around, one 4 m above) its scree: more rocks and boulders, fewer plants.
  - Beyond the LOD1 step a merged canopy per 640 m tile to 4 km: low-poly, smooth-shaded crowns (round over the
    broadleaf woods, cones over the conifers), one or two per wooded 20 m spot, fewer on the lower quality levels. The
    steps change over by dithering (complementary screen-door pixels), so nothing pops.
  - The terrain colour goes over to a forest floor under the woods (the same patch noise, in JS and Rust).
  - The set pieces (6.2, 6.3): `reeds` (a reed bed with its pool) on flat banks, `shore-rocks` on the beaches,
    `rock-outcrop-a` / `-b` on the rocky mountain sides, `boulder-cluster` at the foot of the walls and on rocky
    ground; at most one a cell, none within 3 cells of a road or a settlement, placed 0.3 m low (their ground level,
    K6).
  - Waterside pieces (plans/done/map-water-decor-plan.md): a `jetty` (with its rowboat) on low flat land 2–3 cells from a
    lake or the sea, built out over the water at its surface and turned to it; a `lighthouse` on the sea's shore.
  - Farm fields (`gen/fields.js`, decision 2026-12-14): rectangles of 200 × 100 to 500 × 200 m beside the roads, their
    long side along the road (its direction: the main axis of the road cells around an anchor, snapped to 0°, 45°,
    90° or 135°), 16 m from its middle; on dry, gentle land clear of roads, settlements and the homes (700 m), never
    overlapping. At most one a 450 m tile, with the chance of the "Szántóföldek gyakorisága" slider (config
    `fieldChance`). They come from the seed and the routed roads (a road arriving re-lays the fields near it). The view
    draws the field's ground (rows of the crop in a shader, a headland) and the `veg-crops` patches on it (4 × 4 m of
    rows: wheat, corn, lettuce, sunflower, rapeseed, potato; a ploughed field has none) to 105 m in detail and to
    360 m as plain rows; no other vegetation on a field, harvested in winter. **Not buildable**: the build probe says
    "mezőgazdasági terület".
  - Buildings (`gen/buildings.js`, `world.buildings`): the registry of the buildings standing on the map, built and
    demolished during a game (`add(slug, i, j, w, d)`, `remove(id)`, `in(...)`, `onChange`). The start buildings
    (`START_BUILDINGS` in `settlements.js`) are its first entries. No vegetation or flower carpet in their cells (the
    view scatters the chunks of a changed building again; after a demolition the plants come back), and the build
    probe refuses them ("épület").
  - Camera (2026-12-15): the game's (`cameraRig.js`, game/src/world/CameraRig.js): left drag / WASD move, the wheel
    zooms (12–320 m), Q / E rotate, a right drag tilts and rotates; never below the ground or into a settlement or a
    building. The panel's top: the view distance (200–9000 m; the game's 260 / 420 / 700) and the field of view
    (40–80°, the game's 55), kept in the browser; the terrain, the fog, the far plane and the traffic follow them.
  - The vegetation ends at the view distance too (the fog hides everything beyond it): at 1.2 km of trees the GPU
    drew 9.5 M unseen triangles and the page fell to 15 fps, so a jump took over 15 s to fill with trees at 6 ms a
    frame. Now 14 ms a frame while more than 12 pieces are missing: filled in 1–2 s.
  - The game's graphics settings under the camera (`gfx.js`, spec/pause-menu.md), to measure the performance as the
    game would run: the RENDER DISTANCE levels (260 / 420 / 700 m, setting the slider), PARTICLE QUALITY (OFF–ULTRA,
    0–4000 particles), SHADOWS (OFF; LOW: soft blobs under the buildings, in a village, town or city one under every building (the pieces of its `_Buildings` mesh), and under the road vehicles; MEDIUM: a 1024 sun
    shadow map 220 m wide around the target, from the buildings and the vehicles, not the trees, as in the game,
    redrawn every frame while vehicles move (drawn every 6th frame, the trucks' shadows jumped after them); the cars,
    buses and trucks beyond it keep their blobs, as the traffic lives up to 900 m out) and the game's renderer
    (pixel ratio 1, no antialiasing; off: the screen's ratio, antialiased after a reload). A line shows fps, frame
    time, draw calls and triangles. Measured (seed 1, Chrome): FAR/OFF/OFF 49 fps, FAR/MEDIUM/ULTRA 42 fps,
    MEDIUM/LOW/MEDIUM 56 fps, NEAR/OFF/LOW 66 fps.
  - Smoke (`smoke.js`: the game's SmokeSystem): the Smoke_* outlets of the settlements, the start and industrial
    buildings within the view distance, and the exhausts and funnels of the trucks and ships.
  - The vegetation quality is a setting (`vegQuality` in config.js and mapgen.js), saved by MENTÉS.
  - Industry and traffic (`gen/industry.js`, `industryLayer.js`, `trafficLayer.js`): around every home one of each
    industrial building with a road (spec "Ipari utak"; 45–80 cells from the home, on buildable ground, in
    `world.buildings`), their industrial roads by the spec (each building to the nearest earlier road or port within
    60 cells, the network to the nearest settlement road within 400 cells), drawn and graded like the settlement roads.
    The traffic follows the game's rules (spec "Közúti forgalom", "Teherforgalom", "Légi forgalom"): cars and buses
    between the settlements through their streets (never on industrial roads), trucks between the industrial
    buildings and to the settlements, three aeroplanes at most, 45 m above the ground. Ships (the study's proposal): the
    passenger ship and the container ship only on the open sea (at least 6 m deep, turning away from the coast), the
    smaller boats on the sea and on the rivers wide enough for them, at the river's surface. Not yet: the spinning
    propellers.
  - The rest of the generation in Rust (2026-12-15), each part bit for bit as its JavaScript reference, which
    `npm run check` compares: the farm fields (`fields.rs`, also read by the Rust scatter directly), the vegetation
    classes of a cell box (`veg.rs classes`: `vegAt`, the far canopy; 1 × 1: 4–5 µs instead of 13–18 µs), the build
    probe (`probe.rs`) and the industry (`industry.rs`: placing, roads with the same A* heap, links to the settlement
    roads; `npm run bench:industry`: seed 1, 104 roads in 0.31 s instead of 1.3 s).
  - The scatter runs in Rust on the Rust engine (`terrain-wasm/src/veg.rs`, the same elements bit for bit as
    `vegetation.js`, which stays the reference; `npm run check` compares them). The farm fields and the buildings of
    a chunk are passed in from JavaScript. `npm run bench:veg [seed]` times both on 256 chunks (2.6 × 2.6 km,
    best of 7 rounds, the levels already computed): 2026-12-15, seeds 645959 / 1 / 7: JS 0.94 / 1.19 / 1.36 ms,
    Rust 0.55 / 0.60 / 0.83 ms per chunk, 1.6–2.0 × as fast (the noise, the lakes and the rivers it reads were in
    Rust already).
  - Winter: snow on the vegetation's surfaces facing up (the conifers' tiers, rocks, the canopy), in clumps so the
    green shows through, growing with the "Hó (tél)" slider.
  - "Növényzet" select: high / medium / low (shorter steps, fewer elements; for a Chromebook) / off. "Hó (tél)" ≥ 0.5:
    leafless broadleaf trees, no ground cover.
  - All of it comes from the seed (and the roads, which come from the seed too): every player sees the same plants
    and rocks. The simulation reads only `vegAt`.

- **Cliff walls** (plan 4.5): a corner more than 4 levels per cell from a neighbour is a cliff corner; with at least
  8 of them in the 5 × 5 around it, it is a wall (`meshBuild.js cliffMarks`, the same in Rust). The terrain shader
  draws every steep face on and next to a wall as layered rock: 1–3 m bands in the rock's shades, gently dipping, a
  dark seam between bands, some iron-stained layers, with the face normal (a sharp rim and sharp facets, no
  smoothing). Below a wall the ground is scree-coloured. The small fragments (fewer cliff corners around) are drawn as
  the steep rocky slope around them, not as a wall ("no stone dots"); their cells stay unbuildable (more than 4
  levels), the levels are not changed. Limits: the walls follow the 5 m corner grid, so a diagonal wall's foot is
  stepped (softened by blending on the face slope), and a wall over a few cells reads as a steep (40–60°) layered
  slope rather than a vertical face.

## Not yet (next milestones)

1. Rivers: the river arm through the big cities (city-300-b has RiverPort_W/E for it); later a river runs in the
   canyons. (The method is decided: A, the river graph of today; method B of plan 4.2 is not built, 2026-12-14.)
2. Tunnels (plan 4.6; in the study since 2026-12-15, see above): into the game with the `mapVersion` and the spec.
   Bridges stay over rivers only: there will be no valley bridges (decided 2026-12-15).
3. Rust: the whole generation runs in Rust on the Rust engine (since 2026-12-15 the homes and the added mountain
   groups too; JavaScript does not compute them again); JavaScript keeps the reference of every part and the page
   (three.js, the workers, the registry of the buildings, the traffic).
- Waterside decor ([`plans/done/map-water-decor-plan.md`](../../plans/done/map-water-decor-plan.md)): the small boats
  also sail round the lakes big enough for them (radius at least 7 boat lengths; they keep inside the shore and turn
  about when boxed in; `trafficLayer.js spawnLakeBoat`). The lighthouses' light piece (`Beacon_Light`) is drawn lit and
  two beams sweep round it, a turn in 10 s, brighter as the **Napszak** slider (Pálya tab; 0 day, 1 night) darkens the
  scene (`beaconLayer.js`; no light source, as spec/lighting-shadows-particles.md asks for the night).
