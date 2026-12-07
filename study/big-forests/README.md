# Big forests study (100 m and 200 m)

Standalone Phaser 3 + Three.js viewer for `forest-100` (100 × 100 m) and `forest-200` (200 × 200 m), the large forest
tiles the game scatters between the settlements. Colours follow the small 15 × 15 m `forest` model.

## Run

```
cd study/big-forests
npm install
npm run dev
```

## Model provenance

The GLBs are imported from `assets/models/<slug>/<slug>.glb`; both scripts are the same bpy generator with a
different `SLUG` line. Rebuild with `blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py`.
Scale: 1 BU = 1 m, centred on the origin, ground top 0.3 m. Contents: pines, spruces, broadleaves (some autumn),
clearings, a trail, ferns, stumps, fallen logs, mossy rocks, mushrooms, meadow rim with bushes (pond in `forest-200`).
