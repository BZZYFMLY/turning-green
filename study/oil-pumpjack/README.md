# Oil pumpjack study

Interactive viewer for `assets/models/oil-pumpjack/oil-pumpjack.glb`: a 5 x 10 m oil pumpjack ("nodding donkey", ~7 m high) with a skeleton and a looping `Pumping` clip (4 s, 96 frames @ 24 fps).
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB on the single visible canvas and plays the glTF skeletal clip with `THREE.AnimationMixer` (Phaser's sprite animations do not play glTF skeletons).

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom; buttons pause/resume the pumping, show the skeleton, toggle auto-rotation and reset the camera; the slider scales the animation speed.

## Skeleton

`Root` (pad, skid, Samson post, gearbox, motor, wellhead) with children `Beam` (-> `Horsehead`), `Crank`, `Pitman`, `PolishedRod`, `Cable`.
The beam angle of every frame is solved from the real crank / pitman four-bar linkage, the rod moves by `R * beam_angle` (arc length unwound at the horsehead) and the cable bone stretches so its top stays on the arc.

## Provenance

Built by `assets/models/oil-pumpjack/scripts/oil-pumpjack.py` (Blender 5.2, headless); the source `.blend` is next to the GLB. Re-run it with
`python .github/skills/blender-core/scripts/run_in_blender.py assets/models/oil-pumpjack/scripts/oil-pumpjack.py`
and refresh the page to regenerate.
