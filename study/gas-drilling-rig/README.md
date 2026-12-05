# Gas drilling rig study

Interactive viewer for `assets/models/gas-drilling-rig/gas-drilling-rig.glb`: a 5 x 5 m natural-gas drilling rig, ~16 m high, with concrete pad, steel substructure and drill floor, lattice derrick with crown block, rotary table over the BOP stack, dog house, engine house with two exhausts (`Smoke_Exhaust1/2` emitters), mud pump house, pipe rack, ladder and railings.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

Smoke rises from every marked `Smoke_*` node (`src/smoke.js`, parameters from the node's glTF extras; see `spec/environment.md`).

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/gas-drilling-rig/scripts/gas-drilling-rig.py` builds `gas-drilling-rig.blend` and `.glb` in Blender.
