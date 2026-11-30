# Bush field study

Interactive viewer for `assets/models/bush-field/bush-field.glb`: a 5 x 5 m meadow tile (0.82 m high, grass top at 0.10 m) with 7 sparsely scattered bushes (two green shades, some with red berries, at least 1.1 m apart and kept inside the edge) plus grass tufts and pebbles. Seeded scatter, static, no animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/bush-field/scripts/bush-field.py` builds `bush-field.blend` and `.glb` in Blender.
