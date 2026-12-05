# Uranium enrichment plant study

Interactive viewer for `assets/models/uranium-enrichment-plant/uranium-enrichment-plant.glb`: a uranium enrichment plant on a 10 x 15 m pad, 13.7 m high to the top of the stack (gate on the -Y side): cascade hall with gabled roof, skylights, roller shutter door and roof vents; control building and guard booth; four UF6 transport cylinders on cradles; two cooling units with fans and pipework; a 13 m red/white striped stack; a transformer; a fence with a gate and radiation warning signs. A `Smoke_Stack` emitter (light grey steam) sits above the stack (rendered here and in `study/all-assets`). Static, no animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB and smoke emitters on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/uranium-enrichment-plant/scripts/uranium-enrichment-plant.py` builds the `.blend` and `.glb` in Blender.
