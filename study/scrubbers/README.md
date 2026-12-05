# Gáztisztítók study

Interaktív nézegető az `assets/models/scrubbers/scrubbers.glb` modellhez: két függőleges gáztisztító torony (1,6 m sugarú) 5 x 10 m-es alapon, 13,65 m magas, a +X oldalon gázgyűjtő csővel összekötve, két szivattyúval, létrával, korlátos szervizplatformmal és kéménnyel. Az eleje −Y felé néz; csontváz és animáció nincs.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/scrubbers/scripts/scrubbers.py` készíti el Blenderben a `scrubbers.blend` és a `.glb` fájlt.
