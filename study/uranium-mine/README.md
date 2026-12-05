# Uranium Mine study

Interactive viewer for `assets/models/uranium-mine/uranium-mine.glb`: a 35 x 21 m stylised low-poly uranium mine (~19.7 m high, skirt bottom on `z = 0`):

- **Open-pit terraced quarry & underground adit** (`-X/+Y`): 3-bench rocky mesa with glowing uranium ore seams and crystal clusters, concrete blast portal, narrow-gauge rails, two glowing ore carts, ventilation ducting, and rim guardrails.
- **Assay lab, decon booth & generator yard** (`-X/-Y`): modular lab building with radiation signage, attached decon shower, diesel generator with `Smoke_Generator` emitter, fuel tank, and floodlight tower.
- **Radiation portal monitor & gate** (front haul road): twin scanner pillars with overhead gantry straddling the compacted gravel haul road.
- **Ore processing & tailings** (center-right): primary jaw crusher tower with grizzly bars, stairs, red/white striped exhaust stack (`Smoke_Vent` emitter), covered truss conveyor, ore stockpile with uranium nuggets, twin chemical leach tanks with catwalk & piping, and a bermed teal tailings pond.
- **Headframe & yellowcake yard** (`+X`): 16.5 m steel lattice headframe with skip, sheave wheel, aviation beacon, hoist house, haul truck, palletized yellowcake drums, and a forklift carrying a drum.

A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB and smoke emitters on the single visible canvas.

```sh
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause auto-rotation or reset the camera.

Provenance: `assets/models/uranium-mine/scripts/uranium-mine.py` builds `uranium-mine.blend` and `.glb` in Blender (headless).
