# Excavator study

Interactive viewer for `assets/models/excavator/excavator.glb`: a tracked excavator, ~2.8 m wide, 8.4 m long (arm toward -Y in rest pose) and 4.0 m high, with an 11-bone skeleton (`Root`, `Swing` upper body with a full 360 degree turn, `Boom`, `Stick`, `Bucket`, and the hydraulic cylinder/rod pairs `BoomCyl/BoomRod`, `StickCyl/StickRod`, `BucketCyl/BucketRod`) and two looping clips at 24 fps, frames 0..120: `Dig` (reach, lower, curl, scoop, lift, swing 90 degrees, dump, swing back) and `Swing` (arm in transport pose, full turn). The clips drive the same bones, so the viewer plays one at a time (dropdown). A `Smoke_Exhaust` emitter is attached to the `Swing` bone (rendered here and in `study/all-assets`).
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB and smoke emitters and plays the clip with an `AnimationMixer`; the smoke follows the swinging exhaust.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, buttons to pause rotation/animation, dropdown to pick the clip, slider for playback speed.

Provenance: `assets/models/excavator/scripts/excavator.py` builds `excavator.blend` and `.glb` in Blender.
