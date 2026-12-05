# Power plant study

Interactive viewer for `assets/models/powerplant/powerplant.glb`: an 11 x 11 m power plant with a machine hall, boiler house, stack (~18 m), hyperboloid cooling tower and pipework, plus parapet, HVAC units, skylights, bushings, ribs, windows, railings, ladders and flanges.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Smoke: every `Smoke_*` marker in the GLB emits particles (`src/smoke.js`, parameters from the marker's glTF extras, see `spec/environment.md`). "Pause rotation" does not pause the smoke; there is no quality slider in the study.

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/powerplant/scripts/powerplant.py` (Blender 5.2, headless) takes the original v1 model `scripts/powerplant_base.blend`, bakes its object scale and adds the extra detail; it writes `powerplant.blend` and `powerplant.glb`. Re-run:
`python .github/skills/blender-core/scripts/run_in_blender.py assets/models/powerplant/scripts/powerplant.py`
