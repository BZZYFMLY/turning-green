# Nuclear plant study

Interactive viewer for `assets/models/nuclear-plant/nuclear-plant.glb`: a nuclear power plant on a 20 x 20 m plot (front -Y), 16.6 m high to the top of the cooling towers: two domed reactor containment buildings (~10.4 m), a turbine hall (6.7 m) with steam pipes, two hyperboloid cooling towers, a control building with a radiation sign, a switchyard (2 transformers and a portal), a red/white 15 m vent stack, a fence and lamps. Two steam emitters (`Smoke_CoolingTower_A/B`, white steam at the tower rims) are in the GLB. Static, no animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Smoke: every `Smoke_*` marker in the GLB emits particles (`src/smoke.js`, parameters from the marker's glTF extras, see `spec/environment.md`). "Pause rotation" does not pause the smoke; there is no quality slider in the study.

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/nuclear-plant/scripts/nuclear-plant.py` builds the `.blend` and `.glb` in Blender.
