---
name: model-script-and-scale-sheet
description: "MANDATORY whenever the user asks to create or modify a Blender/3D model. Saves each model in its own folder assets/models/<slug>/ (.blend, .glb, previews and scripts/<slug>.py with the exact Python (bpy) code that built it), and updates the study/all-assets/ Vite project, a Three.js scale-comparison page that renders every GLB in assets/models/*/ side by side with the new one highlighted, so all proportions can be checked. Use together with blender-* skills and model-phaser-study."
---

# Model script + scale sheet

Required for every model creation or revision request. Do not skip unless the user explicitly opts out.

## Workflow

1. Build the model with Blender MCP following the `blender-*` skills (start with `blender-core`).
2. **Persist the code.** Save the Python that produced the model to `assets/models/<model-slug>/scripts/<model-slug>.py`
   (same slug as the asset name). It must be reproducible: a header comment with inputs, outputs
   (`assets/models/<model-slug>/<model-slug>.blend` / `.glb`), units (1 BU = 1 m) and Blender/MCP assumptions.
   If you iterated, save the final consolidated script, not fragments. On a revision, update the
   existing script instead of creating a duplicate.
3. **Save the Blender file** to `assets/models/<model-slug>/<model-slug>.blend` (e.g. `bpy.ops.wm.save_as_mainfile(filepath=..., copy=False)`; on a revision overwrite the same file after checking it). It must be saved before the export and the final state must match the script and the GLB.
   Then export the GLB to `assets/models/<model-slug>/<model-slug>.glb` (real-world scale in metres).
   **The model is the folder `assets/models/<model-slug>/`, nothing else counts.** The script you write
   must itself save the `.blend` and export the `.glb` into that same folder (so re-running it
   reproduces all deliverables); never leave them only in a temp dir, the scene's default path, or
   next to an old script. Do not write outputs to `assets/` root or another model's folder.
4. Run `blender-asset-qa` before finishing.
5. **Verify and update the scale sheet** (this step fails if the deliverables are missing):
   `python study/all-assets/scripts/set_new_asset.py --new <model-slug>`
   It first checks that `<slug>.blend`, `<slug>.glb` (non-empty) and a `scripts/*.py` exist in the model folder and exits with an error otherwise; fix and re-run until it prints `OK`. It then compresses the GLB in place (meshopt, `game/scripts/compressModels.mjs`; needs `npm --prefix game install` once): the GLBs in `assets/models/` are stored compressed, and every loader must use `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`. Re-exporting from Blender writes an uncompressed GLB again, so always finish with this step. Do not report the task as done before that. It then marks the asset in `study/all-assets/new-asset.json`; the Vite page `study/all-assets/` auto-loads every `assets/models/*/*.glb` (all assets in a row on a 1 m grid,
   with a 1.8 m human reference, bounding-box dimensions per asset, and the new asset highlighted).
6. Run it: `cd study/all-assets && npm install && npm run dev` (first time only for install), open the printed URL.
   Run `npm run build` to verify it compiles.
   Check the new model's size against the others and the human reference; if the scale is off, fix it,
   re-export and re-run step 5. Report the saved `.blend`, script and GLB paths, the displayed dimensions and any limitation (e.g. no browser available).
7. Every model has its own folder `assets/models/<slug>/` containing everything of that model: `<slug>.blend`, `<slug>.glb`, preview images and `scripts/`. Nothing model-specific lives loose in `assets/models/`.
8. Still follow `model-phaser-study` for the per-model study.

## Rules

- Final report must list the three existing files (`.blend`, `.glb`, script) with their paths, confirmed by the `OK` from step 5. If another model folder is reported as incomplete, tell the user.

- Never delete or overwrite other models' folders or scripts; inspect before editing.
- The scale sheet is a normal Vite project in `study/all-assets/`; edit its `src/`, not generated output. Never commit `node_modules/` or `dist/`.
- Every study lives in its own `study/<slug>/` folder as a small standalone Vite project (own `package.json`, `vite.config.js`, `index.html`, `src/`, `README.md`).
- The scale sheet pins its three.js version via a CDN import map and is independent of `game/`.
- **Smoke emitters:** a model with chimneys/stacks/cooling towers gets one Blender Empty per outlet named
  `Smoke_<Part>`, placed just above the rim (measure the height from the mesh) with custom properties
  `emitter="smoke"`, `rate`, `radius`, `speed`, `life`, `grow`, `color`. Export with `export_extras=True` and the
  empties selected next to the mesh, so the game can spawn smoke on every instance by scanning for `Smoke_*`
  nodes (`node.userData`). Reference implementation: `assets/models/factory/scripts/factory_smoke.py`.
