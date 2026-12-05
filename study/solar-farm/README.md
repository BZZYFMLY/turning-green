# Naperőmű study

Interaktív nézegető az `assets/models/solar-farm/solar-farm.glb` modellhez: egy 10 x 15 m-es naperőmű (kb. 3,3 m magas) 2 x 14 sor, soronként 5, 30 fokban döntött panellel, a mezőn átvezető gyalogúttal, kábelárokkal, 2 inverterrel és egy transzformátorral betonlapon, a bejáratnál 2 lámpaoszloppal, a déli (−Y) oldalon kapus kerítéssel. A `solar-park` stílusában készült.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/solar-farm/scripts/solar-farm.py` készíti el Blenderben a `solar-farm.blend` és a `.glb` fájlt.
