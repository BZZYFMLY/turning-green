# Solar farm study

Interactive viewer for `assets/models/solar-farm/solar-farm.glb`: a 10 x 15 m solar farm (~3.3 m high) with 2 x 14 rows of 5 panels tilted 30 degrees, a walkway through the field, cable trench, 2 inverters and a transformer on a concrete slab, 2 lamp posts at the entrance and a fence with a gate on the south (-Y) side. Built in the style of `solar-park`.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/solar-farm/scripts/solar-farm.py` builds `solar-farm.blend` and `.glb` in Blender.
