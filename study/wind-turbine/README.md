# Wind turbine study

Interactive viewer for `assets/models/wind-turbine/wind-turbine.glb`: a ~20 m, 3-blade wind turbine on a 5 x 5 m foundation with a skeleton (`Root > Tower > Nacelle > Rotor`) and the looping glTF clip `Rotor_Spin` (4 s per revolution, linear).
A Phaser 3 scene owns the lifecycle/update loop; Three.js renders the GLB and plays the clip with an `AnimationMixer`.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Controls: drag to orbit, wheel to zoom, pause/play the blades, speed slider (mixer timeScale), pause camera auto-rotation, reset camera.
Game use: play `Rotor_Spin` and scale `timeScale` with wind speed; rotate the `Nacelle` bone around its local Y axis (= world up) to yaw into the wind.

Provenance: built by `assets/models/wind-turbine/scripts/wind-turbine.py` (Blender 5.2, headless); source `.blend` next to the GLB.
