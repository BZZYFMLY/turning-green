# Tartálykocsi study

Interaktív nézegető az `assets/models/tanker-truck/tanker-truck.glb` modellhez: egy hosszú orrú (hagyományos fülkés) tartálykocsi, kb. 10,6 m hosszú, kb. 2,5 m széles (tükrökkel 3,1 m), kb. 3,9 m magas, tandem hátsó tengellyel és 6 m-es tartállyal.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

Minden `Smoke_*` jelölésű node-ból füst száll fel (`src/smoke.js`, a paraméterek a node glTF extras mezőjéből jönnek; lásd `spec/environment.md`).

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, megforgathatók a kerekek (`Wheel_*` node-ok, origójuk a kerék közepén), vagy visszaállítható a kamera.

Eredet: az `assets/models/tanker-truck/scripts/tanker-truck.py` készíti (Blender 5.2, headless); a forrás `.blend` a GLB mellett van. Az újrageneráláshoz futtasd újra a szkriptet, és frissítsd az oldalt.
