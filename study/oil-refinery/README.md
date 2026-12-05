# Olajfinomító study

Interaktív nézegető az `assets/models/oil-refinery/oil-refinery.glb` modellhez: egy 20 x 20 m-es olajfinomító, a fáklya csúcsáig 18,9 m magas, két desztillációs oszloppal (16 m és 11,5 m) létrákkal és platformokkal, csőkemencével és kéménnyel, két tárolótartállyal védőgátban, gömbtartállyal, léghűtővel, csőhíddal, vezérlőteremmel, fáklyatoronnyal, kerítéssel és lámpákkal. A GLB-ben két füstkibocsátó van (`Smoke_Stack`, `Smoke_Flare`); animáció nincs.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

Minden `Smoke_*` jelölésű node-ból füst száll fel (`src/smoke.js`, a paraméterek a node glTF extras mezőjéből jönnek; lásd `spec/environment.md`).

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/oil-refinery/scripts/oil-refinery.py` készíti el Blenderben a `oil-refinery.blend` és a `.glb` fájlt.
