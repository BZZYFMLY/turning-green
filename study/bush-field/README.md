# Bokros mező study

Interaktív nézegető az `assets/models/bush-field/bush-field.glb` modellhez: egy 5 x 5 m-es rét csempe (0,82 m magas, a fű teteje 0,10 m-en) 7 ritkán elszórt bokorral (két zöld árnyalat, némelyiken piros bogyók, egymástól legalább 1,1 m-re, a széltől beljebb), valamint fűcsomókkal és kavicsokkal. Seedelt szórás, statikus, animáció nélkül.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/bush-field/scripts/bush-field.py` készíti el Blenderben a `bush-field.blend` és a `.glb` fájlt.
