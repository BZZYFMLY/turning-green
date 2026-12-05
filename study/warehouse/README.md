# Raktár study

Interaktív nézegető az `assets/models/warehouse/warehouse.glb` modellhez: egy nagy, 10 x 20 m-es raktárcsarnok (befoglaló doboz kb. 11,1 x 22,4 x 8,9 m, eresz 6,5 m, gerinc 8,2 m) a `loading-warehouse` stílusában: téglafalak, nyitott kék kapu a −Y rövid oldalon, acélkék tető, bent 3 sor állvány raklapokkal, személyzeti ajtó a −X oldalon, oldalanként 8 ablak és 4 tetőablak. Animáció és füstkibocsátó nincs.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/warehouse/scripts/warehouse.py` készíti el Blenderben a `warehouse.blend` és a `.glb` fájlt.
