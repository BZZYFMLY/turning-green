# Turnin' Green – production game

Browser game built with Phaser 4 (UI, game loop), Three.js (3D world, build cards, wiki) and Vite. Plain JavaScript.
The specification in [`../spec/`](../spec/) is the source of truth; the implementation plan is in [`../plans/implementation-plan.md`](../plans/implementation-plan.md).

## Commands

```bash
npm install
npm run dev          # dev server (reads the shared ../assets folder)
npm run build        # production build into dist/ (base './')
npm run preview      # serve dist/
npm run simulate     # rule and balance checks of the game logic in Node (no browser)
npm run typecheck    # JSDoc type check of the files marked // @ts-check (logic, session, config, state)
npm run footprints   # regenerate src/config/footprints.js after a model changes size
```

GitHub Pages builds with `npm run build -- --base=/<repo>/` (see `.github/workflows/deploy-pages.yml`).
To check the subpath build locally: `npx vite build --base=/turning-green/` then `npx vite preview --base=/turning-green/`
(in Git Bash prefix both with `MSYS_NO_PATHCONV=1`, otherwise the base path is turned into a Windows path).

## Debug tools (local only)

Only on the dev server (`npm run dev`): `import.meta.env.DEV` is false in `npm run build`, so none of this is in the production build.

- A small red **DEBUG** window bottom left (click its header to open): set money, stored energy and CO₂ %, and tick which technologies are unlocked (UNLOCK ALL / LOCK ALL).
- `window.__tg` (game, services, settings, session) for the browser console and automated checks; `session` is the running
  `GameSession` or `null` outside a game.

`F3` in game shows fps, draw calls and triangles (all builds).

## Structure

| Folder | Owns |
|---|---|
| `src/config/` | data from the spec tables: buildings, products, balance, generated footprints |
| `src/sim/` | renderer-independent logic (`Simulation`, decorations); runs in Node. `state` is changed only by `Simulation` methods (`debugSet` for the debug panel and the rule checks) |
| `src/session/` | `GameSession`: one play session (sim, world, the flow between HUD/dashboard/pause/game over, selection, events); `PlacementController`: ghost and building |
| `src/state/` | save slots and device settings (`localStorage`, `turning-green:` prefix) |
| `src/assets/` | `ModelLibrary`: loads every GLB once, merges static models per material class, reads `Smoke_*` markers |
| `src/world/` | Three.js world. `World` owns renderer, camera, ground, ghost and picking and puts together `UnitViews` (buildings: instanced or animated, smoke outlets, blob shadows), `DecorLayer` (decorations, near/far LOD) and `Atmosphere` (lights, sky, emission fog, sun shadow map) |
| `src/fx/` | pooled smoke particles |
| `src/cards/` | one shared renderer for the live models on the BUILD cards and in the wiki |
| `src/audio/` | music, placement sounds, distance-based engine sounds |
| `src/scenes/` | Phaser scenes: Boot, MainMenu, Wiki, Game, Hud, Dashboard (+ `dashboard/` pages), Pause, GameOver. Game owns the session; Hud, Dashboard, Pause and GameOver get it as `{ session }` in their launch data |
| `src/ui/` | small UI toolkit, settings panel, save dialogs |
| `src/i18n/texts.js` | **every user-facing text**, English and Hungarian, in one JavaScript object |
| `src/strings.js` | text lookup for the current language (`S.key`, `nameOf`, `productName`, ...) |
| `src/debug/` | local debug panel (dev server only) |
| `src/services.js` | page-lifetime objects only (model library, card renderer, audio, DOM root); no per-game state |
| `scripts/` | rule checks (`simulate.js`), footprint generator, build-time GLB compression (`compressGlb.js`) |

Canvas layers (all in `#root`): world (Three.js, owned by `GameScene`), UI (Phaser, transparent), cards (Three.js, owned by
`CardRenderer`, lets the pointer through). One loop: Phaser steps the scenes, the scenes run the logic and call the Three.js renders.
Each canvas follows Phaser's resize event: GameScene resizes the world canvas it owns, `main.js` the card canvas.

## Implementation decisions not fixed by the spec

- Grid cell 5 m; footprints from the GLB bounding boxes (`npm run footprints`); buildings are not rotated.
- Technologies with no unlock price and no prerequisite (coal mine, pumpjack, warehouse, wind turbine, solar park) are unlocked at the start.
- `DESTROY` refunds half of everything paid for the building, decoration fine included; the starting buildings refund $0.
- Decorations come from a per-save seed; near the camera (3×3 chunks) the full model, further out a low-poly stand-in.
- Render distances NEAR / MEDIUM / FAR = 260 / 420 / 700 m (to be tuned by measurement).
- World materials are Lambert and the world canvas has no MSAA: measured on an Intel UHD (integrated) at 1080p with 50 buildings
  this went from 17–29 fps to 31–39 fps. `?aa=1` turns MSAA on for comparison. Cards and the wiki keep the original PBR materials.
- The dashboard opens with `Tab` or the HUD button; `Esc` cancels placement, then closes the dashboard or info popup, then opens the pause menu.
- Card and wiki smoke has its own small pool (300 per model), outside the world's PARTICLE QUALITY budget.
- Language: English or Hungarian, chosen in the settings; default is the browser's language. The choice is stored only once the player picks one.
  The logic returns reason codes (e.g. `noMoney`), the UI translates them. Adding a language = adding a block to `texts.js`.
- CO₂ is shown in percent: 100% = 6 240 points (`BALANCE.co2Full`); from 15% (`co2Warn`) the HUD value flashes red, at 20%
  (`co2Lethal`) the game is over: no saving, only MAIN MENU or CONTINUE with another save.
- The tech tree is drawn at full size in its own Phaser camera that clips it to the page; drag to move, wheel to zoom.
- Attachments: excavators stand on coal/uranium mines, vehicles at warehouses (`config/attachments.js` holds the places, measured
  from the model scripts). They take no cells; destroying the host removes them. Old free-standing ones are refunded on load.
- Particle extras (flame, sparks, dust, scrubber steam, leaves, pollen, mist, construction dust, rain, snow) run in `fx/WorldEffects.js`
  with the presets in `fx/extras.js`, only from PARTICLE QUALITY = HIGH. Flames follow any `Smoke_Flare*` marker. The debug panel has
  RAIN / SNOW / CLEAR buttons.
- Production build: the GLBs in `dist/` are meshopt-compressed copies (quantized attributes + `EXT_meshopt_compression`,
  `scripts/compressGlb.js`, 16.3 MB -> 5.1 MB); the sources in `assets/models/` and the dev server stay uncompressed.
  `ModelLibrary` decodes them and turns quantized attributes back into floats before merging. Phaser and Three.js are
  separate chunks. The music (4.5 MB) is fetched after the boot screen and starts when it is decoded.
- The build cards keep one clone and a 300-particle smoke pool per model they have shown, for the whole page (the wiki can
  show every model); count this into the memory budget.
- Type checks: JSDoc + `// @ts-check` in the renderer-free modules, `npm run typecheck` (TypeScript only as a checker; the game stays plain JavaScript).
- Audio files (2026-12-05): MP3, joint stereo (mono stays mono), original sample rate, cover art removed; music 128 kbps,
  effects 96 kbps CBR (7.8 MB -> 4.2 MB, sample-exact lengths, so the loops keep their timing). Made with
  `ffmpeg -i <in> -map 0:a -c:a libmp3lame -b:a <128k|96k> -joint_stereo 1 -compression_level 0 <out>`; the earlier
  higher-bitrate files are in the git history.
