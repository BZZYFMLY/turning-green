# Power station study

Interactive viewer for `assets/models/power-station/power-station.glb`: a coal-fired thermal power station on a 20 x 15 m plot (half scale), 26.35 m high: turbine hall (front, -Y), 12 m boiler house, 25 m red/white banded chimney, coal pile with inclined coal conveyor, two 15 m hyperboloid cooling towers, pipework and a transformer yard with gate and insulators. Three smoke emitters (`Smoke_Stack`, `Smoke_CoolingTower_A`, `Smoke_CoolingTower_B`) are in the GLB; no animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Smoke: every `Smoke_*` marker in the GLB emits particles (`src/smoke.js`, parameters from the marker's glTF extras, see `spec/environment.md`). "Pause rotation" does not pause the smoke; there is no quality slider in the study.

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/power-station/scripts/power-station.py` builds `power-station.blend` and `.glb` in Blender.
