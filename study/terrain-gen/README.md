# Terrain-generation study

The first step of [`plans/map-generation-plan.md`](../../plans/map-generation-plan.md) (chapter 3): a playable prototype of
the new map generation. Nothing in the game changes until the project owner accepts this study (3.4).

```
npm install
npm run dev      # the study page; the SAVE button writes src/gen/config.js (dev server only)
npm run check    # self-check on 100 seeds (or: npm run check -- 20)
npm run build
```

## Layout

- `src/gen/`: the generator. Pure, deterministic functions with the game's rules (`game/src/sim/detmath.js`): only
  `+ − × /`, `Math.floor`, `Math.abs`, `Math.sqrt`, `Math.imul` and integer bit operations. After acceptance it moves to
  `game/src/sim/` unchanged.
  - `noise.js`: integer hash, seeded PRNG (the same mulberry32 as `sim/decor.js`), value noise, fbm, ridged noise.
  - `terrain.js`: `createTerrain(seed, cfg)` → `levelAt(i, j)` (whole-number corner level, 1 level = 1 m, the sea is
    level 0), `heightAt(x, z)` (bilinear between the corner levels, plan 4.1), `rawAt`, `moistureAt`, the homes, the
    mountain chains. `levelHash()` for the determinism check.
  - `homes.js`: a copy of the game's `homesFor()` (keep the two in step).
  - `biome.js`: the landscape types (plan 4.2).
  - `config.js`: the tuning; rewritten by the SAVE button.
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
- A mountain 2–6 km from every home: where the seed gave none, a mountain group is added (on a crowded coast it rises
  from the shallow sea as a mountainous island).
- The **guarantee zone** around the 8 actual homes (600 m): land, gentle, no cliff; mountains stay 2 km away.
- Landscape colours, rock on steep slopes, the snow line in the shader with a winter slider (seasonal snow line).
- Tuning sliders, SAVE (writes `src/gen/config.js` and the game's `game/src/config/mapgen.js` together; `npm run check` fails if they differ), measurements over the map area (sea, land, mountains, landscape types, highest point, the
  nearest mountain from every home, FPS, node building time).
- **Settlements and roads** (`src/gen/settlements.js`, taken over from the game's `game/src/sim/settlements.js`):
  the same 1 km regions, spawn chance, settlement weights, gaps, ports, street centrelines, links and road tiles.
  Changes for the terrain:
  - every settlement looks for the best of 14 sites in its region (dry, not too steep, coast is a plus), and the ground
    under it is levelled to one pad level with a 50 m soft edge (`src/gen/world.js`, plan 4.3);
  - the road search (A* over cell, direction and straight run, as in the game) cannot go on water, through a settlement
    or on a cell whose corners differ by more than one level (20%); a slope costs more, so roads follow the contours and
    cross over passes. It tries the game's long straight runs first, then free turns, then a wider box.
  - The roads are routed in a worker (`src/routeWorker.js`) around the camera; the road tiles (`road-*` GLBs) are
    instanced and bent to the terrain in the shader by the cell's four corner levels. The settlements are the game's
    `village-*`, `town-*`, `city-*` GLBs.
  - `npm run check` checks the first 20 seeds: settlements on a dry, level pad; every road cell on land, at most one
    level per cell, never inside a settlement.
- The shore no longer flickers: the ground under the sea is drawn 2.5 m lower (presentation only).

## Not yet (next milestones)

1. Rivers (both methods of plan 4.2, switchable) and lakes; canyons in the terraced areas.
2. Cliff walls as layered rock faces (plan 4.5); the cliff threshold is already used for the colours and the checks.
3. Bridges and cuts/embankments for the roads (plan 4.3); today a link that finds no road on land stays without road.
4. Vegetation: classes per cell and the element scatter with three LOD steps (plan 4.4), with stand-in boxes until the
   `veg-*` models exist.
5. Build test (earthworks, cost, CO₂, plan 4.3), the start pumpjack and warehouse as real models.
