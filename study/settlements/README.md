# Settlements study (villages and small towns)

Standalone Phaser 3 + Three.js viewer for the 10 settlement tiles:

| Size | Village | Small town |
|---|---|---|
| 50 × 50 m | `village-50-a`, `village-50-b` | `town-50-a`, `town-50-b` |
| 100 × 100 m | `village-100-a`, `village-100-b` | `town-100-a`, `town-100-b` |
| 300 × 300 m (city) | – | `city-300-a`, `city-300-b` (skyscraper downtowns; b: river with bridges) |

One study covers all 10 variants (a dropdown picks the model) instead of 10 near-identical studies.

## Run

```
cd study/settlements
npm install
npm run dev
```

Controls: the **Settlement** dropdown switches models; drag to orbit, wheel to zoom; *Pause rotation*, *Reset camera*.
The info line shows the footprint, height and triangle count of the loaded GLB.

## Model provenance and regeneration

The GLBs are imported straight from `assets/models/<slug>/<slug>.glb` (Vite `import.meta.glob`), so the study always
shows the current export. Each model folder holds its `.blend`, `.glb`, `_preview.png` and `scripts/<slug>.py`.
All 10 scripts are the same parametric bpy generator; only the `SLUG` line differs, and the `PRESETS` table in it
holds every layout (roads, squares, ponds, parks, landmarks, seed). Rebuild one model with:

```
blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py
```

Built headless with Blender 5.3 (Blender MCP was not connected). Scale: 1 BU = 1 m, tile centred on the origin,
ground top at 0.3 m above the grid (0.3 m soil skirt), roads run to the tile edge so tiles can be placed side by side.
