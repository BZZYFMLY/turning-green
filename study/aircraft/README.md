# Aircraft study (air traffic)

Standalone Phaser 3 + Three.js viewer for the 3 aeroplanes (sky decorations flying 45 m above the ground, climbing over the skyscraper cities):
`plane-small` (single-engine high-wing, 11 m span), `plane-medium` (twin turboprop, 27 m span),
`plane-large` (twin-jet airliner, 52 m span).

## Run

```
cd study/aircraft
npm install
npm run dev
```

## Model provenance

The GLBs are imported from `assets/models/<slug>/<slug>.glb`. The three scripts are the same bpy generator with a
different `SLUG` line (`PRESETS` holds the fuselage rings, wings, tail and engines). Rebuild with
`blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py`. Scale: 1 BU = 1 m, nose = +Y in
Blender (-Z in three.js), lowest point on z = 0. In the game the AirTrafficLayer (`game/src/world/TrafficLayer.js`)
flies them at 45 m (higher over the cities).

## Animation

`plane-small` (nose propeller, object `Prop`) and `plane-medium` (`Prop_L`, `Prop_R`) carry the clip `Prop_Spin`:
the propellers turn around the nacelle axis, one turn in 0.4 s, looping. The study plays it on load; the game's
AirTrafficLayer plays the same clip (spec/animations.md). `plane-large` (jet) is static.
