# Hőerőmű study

Interaktív nézegető az `assets/models/power-station/power-station.glb` modellhez: egy széntüzelésű hőerőmű 20 x 15 m-es telken (fél méretarányban), 26,35 m magas: turbinacsarnok (elöl, −Y), 12 m-es kazánház, 25 m-es piros-fehér csíkos kémény, szénhalom ferde szállítószalaggal, két 15 m-es hiperboloid hűtőtorony, csővezetékek és transzformátorudvar kapuval és szigetelőkkel. A GLB-ben három füstkibocsátó van (`Smoke_Stack`, `Smoke_CoolingTower_A`, `Smoke_CoolingTower_B`); animáció nincs.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Füst: a GLB minden `Smoke_*` jelölője részecskéket bocsát ki (`src/smoke.js`, a paraméterek a jelölő glTF extras mezőjéből jönnek, lásd `spec/environment.md`). A „Pause rotation” a füstöt nem állítja meg; a studyban nincs minőségcsúszka.

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/power-station/scripts/power-station.py` készíti el Blenderben a `power-station.blend` és a `.glb` fájlt.
