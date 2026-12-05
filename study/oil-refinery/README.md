# Oil refinery study

Interactive viewer for `assets/models/oil-refinery/oil-refinery.glb`: a 20 x 20 m oil refinery, 18.9 m high to the flare tip, with two distillation columns (16 m and 11.5 m) with ladders and platforms, fired heater with stack, two storage tanks in a bund, a spherical tank, air cooler, pipe rack, control room, flare tower, fence and lamps. Two smoke emitters (`Smoke_Stack`, `Smoke_Flare`) are in the GLB; no animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

Smoke rises from every marked `Smoke_*` node (`src/smoke.js`, parameters from the node's glTF extras; see `spec/environment.md`).

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/oil-refinery/scripts/oil-refinery.py` builds `oil-refinery.blend` and `.glb` in Blender.
