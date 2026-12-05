# Gázfúró torony study

Interaktív nézegető az `assets/models/gas-drilling-rig/gas-drilling-rig.glb` modellhez: egy 5 x 5 m-es földgázfúró torony, kb. 16 m magas, betonalappal, acél alépítménnyel és fúrópadlóval, rácsos fúrótoronnyal és koronablokkal, a kitörésgátló (BOP) fölötti forgóasztallal, fúrómesteri kabinnal, gépházzal két kipufogóval (`Smoke_Exhaust1/2` kibocsátók), iszapszivattyú-házzal, csőállvánnyal, létrával és korlátokkal.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

Minden `Smoke_*` jelölésű node-ból füst száll fel (`src/smoke.js`, a paraméterek a node glTF extras mezőjéből jönnek; lásd `spec/environment.md`).

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/gas-drilling-rig/scripts/gas-drilling-rig.py` készíti el Blenderben a `gas-drilling-rig.blend` és a `.glb` fájlt.
