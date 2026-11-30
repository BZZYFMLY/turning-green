# Tree field study

Interactive viewer for `assets/models/tree-field/tree-field.glb`: a tileable 10 x 10 m meadow tile (4.5 m high, gently undulating ground with flat edges) with sparsely scattered vegetation: 7 trees (4 deciduous, 3 conifers, Poisson-distributed, min 3.2 m apart and 1.6 m from the edge), 5 bushes, 5 rocks and 7 flower patches, low-poly flat shading. Static, no animation.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/tree-field/scripts/tree-field.py` builds `tree-field.blend` and `.glb` in Blender.
