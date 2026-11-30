# Forest study

Interactive viewer for `assets/models/forest/forest.glb`: a 15 x 15 m meadow with forest (6.9 m to the tallest tree): 1 m grass-cell ground, an L-shaped forest (back and left) of 22 trees (sparser than the first version; conifers, deciduous and birch, a few in autumn colors), a clearing with a log, stumps and mushrooms, a front-right meadow with flowers, grass tufts, bushes and rocks. No road and no pond. Static, no animation or smoke emitters.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/forest/scripts/forest.py` builds `forest.blend` and `.glb` in Blender.
