# All assets - scale check

Vite + Three.js page that renders every `assets/models/<slug>/<slug>.glb` side by side on a 1 m grid next to a 1.8 m human, with bounding-box sizes. The asset named in `new-asset.json` is highlighted.

```
npm install
npm run dev     # then open the printed URL
npm run build
```

Highlight a new asset: `python study/all-assets/scripts/set_new_asset.py --new <model-slug>` (writes `new-asset.json`).
