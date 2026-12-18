# Vehicles study (road traffic)

Standalone Phaser 3 + Three.js viewer for the 7 traffic models (decorations driving between the settlements):
`car-sedan`, `car-hatchback`, `car-suv`, `car-pickup`, `car-van`, `bus-city`, `bus-coach`.
One study covers all of them; the dropdown picks the model.

## Run

```
cd study/vehicles
npm install
npm run dev
```

Controls: dropdown switches models; drag to orbit, wheel to zoom; *Pause rotation*, *Reset camera*. The info line
shows the size and triangle count.

## Model provenance

The GLBs are imported from `assets/models/<slug>/<slug>.glb`. All 7 scripts (`assets/models/<slug>/scripts/<slug>.py`)
are the same parametric bpy generator; only the `SLUG` line differs. Rebuild with
`blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py` (Blender 5.3, headless).
Scale: 1 BU = 1 m, front = +Y in Blender (-Z in three.js), wheels on z = 0.
In the game MapTraffic (`game/src/world/terrain/MapTraffic.js`) drives them on the terrain's roads; see
`spec/buildings-and-tech-tree.md#terep` (Forgalom).
