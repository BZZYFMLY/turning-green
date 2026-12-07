# Road kit study

Standalone Phaser 3 + Three.js viewer for the road tiles that join settlements in the game:

| Model | Connects (unturned) | Used for |
|---|---|---|
| `road-straight` | N–S | horizontal and vertical roads (turned 90°) |
| `road-curve` | S–E | every left and right turn (turned in 90° steps) |
| `road-t` | W–E–S | T junction where two roads meet |
| `road-cross` | N–E–S–W | crossroads |
| `road-end` | S | dead end |

N = -Z in three.js (+Y in Blender). Each tile is one 5 × 5 m game cell: 4.4 m asphalt on a 0.3 m gravel embankment,
dashed centre line with a 2.5 m rhythm, so the asphalt top is flush with the settlement tiles' ground (0.3 m).

Views: **Kit** (the five pieces side by side) and **Sample network**: two `village-50-a` tiles joined from their
road ports (east port of one, west port of the other) with curves, a T branch ending in a dead end and a crossroads.
The tile for each cell is picked from its connection mask exactly as in the game (`game/src/sim/settlements.js`,
`ROAD_TILE`): the canonical masks above turned by the game's quarter-turn convention.

## Run

```
cd study/road-kit
npm install
npm run dev
```

## Model provenance and regeneration

All five scripts (`assets/models/road-*/scripts/road-*.py`) are the same bpy generator; only the `SLUG` line
differs. Rebuild with `blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py`.
Built headless with Blender 5.3 (Blender MCP was not connected).
