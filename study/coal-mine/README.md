# Coal Mine study

Interactive viewer for `assets/models/coal-mine/coal-mine.glb`: a 35 x 30 m coal mine site (~21.4 m high, ground level on the grid): a two-peaked stepped hill with rock colors and grass, dirt road with wheel tracks, curbstones and signs, railed shaft rim, a detailed tunnel portal (concrete wall, timber frame, lamps, rails, carts, wheelbarrow), a headframe with ladder, railing and cables, an open steel-frame conveyor with stairs, a brick machine house with chimney, an office container, a dump truck, barrels, a log-pile shed, 34 trees, 30 bushes, 260 grass tufts and a pond with reeds. The +X side has a 5 m gravel work yard with a yellow-marked excavator parking bay.  Static, no animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/coal-mine/scripts/coal-mine.py` builds `coal-mine.blend` and `.glb` in Blender (headless).
