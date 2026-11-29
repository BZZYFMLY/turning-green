---
name: model-phaser-study
description: "Whenever a user asks to create or modify a 3D character, creature, prop, scene asset, rig, or animation for this project, create or update a matching runnable Phaser 3 study under study/<model-slug>/ as well as the requested source and runtime model files. Use for Blender/MCP modeling, GLB export, skeletal animation, model revisions, and visual previews. Skip only when the user explicitly opts out."
---

# 3D Model to Phaser Study

## Purpose

Keep authored 3D assets reviewable in context. A model creation or revision is paired
with a runnable, isolated Phaser 3 study so the user can see the model and its
animation in a browser without depending on the production game or a running Blender
instance.

## Use When

- Creating or changing a 3D model, character, creature, prop, or environment asset.
- Rigging, animating, or revising an existing Blender asset.
- Exporting a model for Three.js/Phaser use.

Do not run this workflow when the user explicitly says not to create a Phaser study.
Do not turn every unrelated gameplay or UI change into a new study.

## Workflow

1. Read `AGENTS.md`, the relevant `spec/` requirements, and inspect the target model,
   asset scripts, installed framework versions, and existing studies before editing.
2. Keep the editable Blender source and game-ready model in the established asset
   tree. Preserve existing models and user work; make a separate version when the
   request is to create another variant.
3. Give the study a concise, stable kebab-case slug based on the model. Create
   `study/<model-slug>/` for a new study or update the matching existing study; never
   overwrite a different study just to reuse its folder.
4. Include the exact model version used by the demo in that study, or reference it
   with a reliable Vite asset import. Do not rely on an absolute machine-specific path
   or a live Blender/MCP process at runtime.
5. Provide an isolated Vite app with a real Phaser 3 Scene. Use Three.js to load and
   display GLB models, rigged meshes, and glTF animation clips; do not imply that
   Phaser's sprite AnimationManager plays glTF skeletal animations.
6. Make renderer ownership explicit. Prefer one visible canvas and one render loop.
   If Phaser owns the scene/update loop and Three.js renders the model, update the
   Three.js renderer from the Phaser lifecycle and clean up listeners, actions, and
   GPU resources on scene shutdown.
7. Add small, relevant controls when they help the user inspect the asset: play/pause,
   animation speed, camera orbit/zoom, or variant selection. Keep the study focused
   on the requested model rather than building unrelated gameplay.
8. Add a short `README.md` with run instructions, controls, model provenance, and
   regeneration steps. Keep the study independent from production-game scripts and
   dependencies.
9. Verify both deliverables: validate model exports (including skins and animation
   clips when requested), run the study build, launch it in a browser, inspect the
   actual rendered model and controls, and resolve console/network errors.

## Asset and Scope Rules

- Check `assets/` and `study/` before generating files. Do not replace authored assets
  unless the user requested a replacement.
- Use Blender MCP or the project's available Blender tooling when possible. Keep
  reusable Blender scripts with their model deliverables and document assumptions.
- Export browser-ready GLB files with required materials, skins, and animation clips.
- Keep study-only packages inside `study/<model-slug>/`; do not add them to the
  production `game/` project unless requested.
- When a model is revised, update its matching study and model copy so they cannot
  silently show different versions.
- If a required generator, framework, or browser tool is unavailable, state the
  limitation and complete the best verifiable local workflow without claiming visual
  validation that was not performed.

## Completion Report

Link the model source/export and the study folder. Summarize the model or animation
change, provide the study's run command, and report build/browser validation and any
remaining limitation.
