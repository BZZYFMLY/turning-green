# Fás mező study

Interaktív nézegető az `assets/models/tree-field/tree-field.glb` modellhez: egy illeszthető 10 x 10 m-es rét csempe (4,5 m magas, enyhén hullámos talaj egyenes szélekkel) ritkán elszórt növényzettel: 7 fa (4 lombhullató, 3 tűlevelű, Poisson-eloszlással, egymástól legalább 3,2 m-re és a széltől 1,6 m-re), 5 bokor, 5 kő és 7 virágfolt, low-poly lapos árnyalással. Statikus, animáció nélkül.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/tree-field/scripts/tree-field.py` készíti el Blenderben a `tree-field.blend` és a `.glb` fájlt.
