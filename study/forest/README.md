# Erdő study

Interaktív nézegető az `assets/models/forest/forest.glb` modellhez: egy 15 x 15 m-es rét erdővel (a legmagasabb fa 6,9 m): 1 m-es fűcellás talaj, L alakú erdő (hátul és bal oldalt) 22 fával (ritkább, mint az első változat; tűlevelűek, lombhullatók és nyírfák, néhány őszi színekben), tisztás egy farönkkel, tuskókkal és gombákkal, elöl jobbra rét virágokkal, fűcsomókkal, bokrokkal és kövekkel. Nincs út és nincs tó. Statikus, animáció és füstkibocsátó nélkül.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/forest/scripts/forest.py` készíti el Blenderben a `forest.blend` és a `.glb` fájlt.
