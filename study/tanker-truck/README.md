# Tanker truck study

Interactive viewer for `assets/models/tanker-truck/tanker-truck.glb`: a long-nose (conventional cab) tanker truck, ~10.6 m long, ~2.5 m wide (3.1 m with mirrors), ~3.9 m high, with a tandem rear axle and a 6 m tank.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation, spin the wheels (`Wheel_*` nodes, origin at the wheel centre) or reset the camera.

Provenance: built by `assets/models/tanker-truck/scripts/tanker-truck.py` (Blender 5.2, headless); source `.blend` next to the GLB. Re-run the script and refresh the page to regenerate.
