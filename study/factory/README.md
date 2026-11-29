# Factory study

Interactive viewer for `assets/models/factory/factory.glb`: an 11 x 11 m brick factory with a sawtooth roof, two chimneys (one with a ladder), a dock door with awning and a side door, plus wall pilasters, plinth, window frames and downpipes.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/factory/scripts/factory.py` (Blender 5.2, headless) takes the original v1 model `scripts/factory_base.blend`, bakes its object scale and adds the extra detail; it writes `factory.blend` and `factory.glb`. Re-run:
`python .github/skills/blender-core/scripts/run_in_blender.py assets/models/factory/scripts/factory.py`
