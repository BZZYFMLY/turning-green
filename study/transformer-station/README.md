# Transzformátorállomás study

Interaktív nézegető az `assets/models/transformer-station/transformer-station.glb` modellhez: egy 10 x 10 m-es transzformátorállomás két épülettel (transzformátorcsarnok, vezérlőház) és egy nagy rácsos oszloppal (kb. 18,4 m).
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/transformer-station/scripts/transformer-station.py` készíti (Blender 5.2, headless); a forrás `.blend` a GLB mellett van. Az újrageneráláshoz futtasd újra a szkriptet, és frissítsd az oldalt.
