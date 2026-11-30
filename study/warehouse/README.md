# Warehouse study

Interactive viewer for `assets/models/warehouse/warehouse.glb`: a large 10 x 20 m warehouse hall (bounding box ~11.1 x 22.4 x 8.9 m, eaves 6.5 m, ridge 8.2 m) in the style of `loading-warehouse`: brick walls, open blue gate on the -Y short side, steel-blue roof, 3 rows of racks with pallets inside, staff door on the -X side, 8 windows per side and 4 skylights. No animation or smoke emitters.
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/warehouse/scripts/warehouse.py` builds `warehouse.blend` and `.glb` in Blender.
