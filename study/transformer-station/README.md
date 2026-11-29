# Transformer station study

Interactive viewer for `assets/models/transformer-station/transformer-station.glb`: a 10 x 10 m transformer station with two buildings (transformer hall, control house) and one large lattice pylon (~18.4 m).
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: built by `assets/models/transformer-station/scripts/transformer-station.py` (Blender 5.2, headless); source `.blend` next to the GLB. Re-run the script and refresh the page to regenerate.
