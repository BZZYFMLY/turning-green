# Tó study

Interaktív nézegető az `assets/models/lake/lake.glb` modellhez: egy illeszthető 10 x 10 m-es tó csempe a talajrácson (0,74 m magas, Blenderben z 0..0,743, z = 0 alatt semmi): tómeder z = 0,05-ön, félig átlátszó vízfelszín z = 0,22-n (alfa 0,72, keverve), part kb. z = 0,32-n, egyenes csempeszélek és zárt alj, körülötte 54 kő (5 nagyobb, kb. 30 kisebb a part mentén, kavicsok és néhány kő a sekély vízben). Statikus, animáció nélkül.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/lake/scripts/lake.py` készíti el Blenderben a `lake.blend` és a `.glb` fájlt.
