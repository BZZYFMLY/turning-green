# Olajfúró torony study

Interaktív nézegető az `assets/models/oil-drilling-rig/oil-drilling-rig.glb` modellhez: egy olajfúró torony 10 x 15 m-es betonalapon, 34,05 m magas (eleje −Y), nagyobb a `gas-drilling-rig`-nél, piros-fehér-sötétkék festéssel: 28 m-es piros rácsos fúrótorony (koronablokkal, csigával és jelzőfénnyel), korlátos fúrópadló, V-ajtós rámpa, fúrómesteri kabin, forgóasztal kitörésgátlóval (BOP), gépház két kipufogóval (`Smoke_Exhaust_A/B` kibocsátók), iszapszivattyú-ház, csőköteg, 3 iszaptartály, üzemanyagtartály és egy daru. Statikus, animáció nélkül.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

Minden `Smoke_*` jelölésű node-ból füst száll fel (`src/smoke.js`, a paraméterek a node glTF extras mezőjéből jönnek; lásd `spec/environment.md`).

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/oil-drilling-rig/scripts/oil-drilling-rig.py` készíti el Blenderben a `oil-drilling-rig.blend` és a `.glb` fájlt.
