# Dry scrubber study

Interactive viewer for `assets/models/scrubber-dry/scrubber-dry.glb`: a dry flue-gas cleaning plant on an 8 x 12 m foundation, 17.05 m high (front -Y): spray-dryer absorber, baghouse filter, ID fan, 17 m stack, lime slurry tank and pump, in the same style as `scrubbers` (grey lathe shells, steel rings, yellow railings, blue pipes). The wet-scrubber counterpart is `scrubbers`. Static, no animation, no smoke emitter.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/scrubber-dry/scripts/scrubber-dry.py` builds `scrubber-dry.blend` and `.glb` in Blender.
