# Atomerőmű study

Interaktív nézegető az `assets/models/nuclear-plant/nuclear-plant.glb` modellhez: egy atomerőmű 20 x 20 m-es telken (eleje −Y), a hűtőtornyok tetejéig 16,6 m magas: két kupolás reaktor-védőépület (kb. 10,4 m), turbinacsarnok (6,7 m) gőzvezetékekkel, két hiperboloid hűtőtorony, vezérlőépület sugárveszély-táblával, kapcsolóudvar (2 transzformátor és egy portál), piros-fehér 15 m-es szellőzőkémény, kerítés és lámpák. A GLB-ben két gőzkibocsátó van (`Smoke_CoolingTower_A/B`, fehér gőz a toronyperemeken). Statikus, animáció nélkül.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Füst: a GLB minden `Smoke_*` jelölője részecskéket bocsát ki (`src/smoke.js`, a paraméterek a jelölő glTF extras mezőjéből jönnek, lásd `spec/environment.md`). A „Pause rotation” a füstöt nem állítja meg; a studyban nincs minőségcsúszka.

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/nuclear-plant/scripts/nuclear-plant.py` készíti el Blenderben a `.blend` és a `.glb` fájlt.
