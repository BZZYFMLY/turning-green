# Oil drilling rig study

Interactive viewer for `assets/models/oil-drilling-rig/oil-drilling-rig.glb`: an oil drilling rig on a 10 x 15 m concrete pad, 34.05 m high (front -Y), larger than `gas-drilling-rig` and painted red/white/dark blue: 28 m red lattice derrick (with crown block, sheave and beacon), drill floor with railing, V-door ramp, dog house, rotary table with BOP, engine house with two exhausts (`Smoke_Exhaust_A/B` emitters), mud pump house, pipe stack, 3 mud tanks, fuel tank and a crane. Static, no animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

Smoke rises from every marked `Smoke_*` node (`src/smoke.js`, parameters from the node's glTF extras; see `spec/environment.md`).

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/oil-drilling-rig/scripts/oil-drilling-rig.py` builds `oil-drilling-rig.blend` and `.glb` in Blender.
