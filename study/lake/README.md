# Lake study

Interactive viewer for `assets/models/lake/lake.glb`: a tileable 10 x 10 m lake tile on the ground grid (0.74 m high, z 0..0.743 in Blender, nothing below z = 0): lake bed at z = 0.05, semi-transparent water surface at z = 0.22 (alpha 0.72, blended), shore at about z = 0.32, flat tile edges and a closed bottom, surrounded by 54 stones (5 larger, ~30 small along the shore, pebbles and a few stones in the shallows). Static, no animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/lake/scripts/lake.py` builds `lake.blend` and `.glb` in Blender.
