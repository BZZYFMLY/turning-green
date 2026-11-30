# All assets - scale check

Vite + Three.js page that renders every `assets/models/<slug>/<slug>.glb` side by side on a 1 m grid next to a 1.8 m human, with bounding-box sizes. Nothing is selected by default: click a model (or its row in the list) to outline it in yellow and show its name label; the other models show no label. `new-asset.json` is still written by the script but the page no longer highlights it.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Verify a new asset and register it: `python study/all-assets/scripts/set_new_asset.py --new <model-slug>` (writes `new-asset.json`).
