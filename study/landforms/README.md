# Landforms study

Viewer for the hills (`hill-500-a`, `hill-500-b`: 500 × 500 m, about 40 m high) and mountains (`mountain-1000-a`,
`mountain-1000-b`: 1000 × 1000 m, about 200 m high). The GLBs come straight from `assets/models/<slug>/`; the models are
built by `assets/models/<slug>/scripts/<slug>.py` (one generator, the SLUG line differs).

```
npm install
npm run dev
```

Pick a variant from the list; the camera auto-rotates (pause / reset with the buttons). Phaser runs the scene loop,
Three.js draws the model on a 50 m (or 5 m) grid.
