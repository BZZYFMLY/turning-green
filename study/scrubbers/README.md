# Scrubbers study

Interactive viewer for `assets/models/scrubbers/scrubbers.glb`: two vertical gas scrubber towers (radius 1.6 m) on a 5 x 10 m foundation, 13.65 m high, connected by a gas header pipe on the +X side, with two pumps, a ladder, a railed service platform and a stack. Front faces -Y; no skeleton or animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/scrubbers/scripts/scrubbers.py` builds `scrubbers.blend` and `.glb` in Blender.
