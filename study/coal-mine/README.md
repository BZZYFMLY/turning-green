# Szénbánya study

Interaktív nézegető az `assets/models/coal-mine/coal-mine.glb` modellhez: egy 35 x 30 m-es szénbánya-telep (kb. 21,4 m magas, talajszint a rácson): kétcsúcsú, lépcsőzetes domb kőzetszínekkel és fűvel, földút keréknyomokkal, szegélykövekkel és táblákkal, korláttal védett aknaperem, részletes alagútbejárat (betonfal, ácsolat, lámpák, sínek, csillék, talicska), aknatorony létrával, korláttal és kábelekkel, nyitott acélvázas szállítószalag lépcsőkkel, téglából épült gépház kéménnyel, irodakonténer, billenős teherautó, hordók, fatároló fészer, 34 fa, 30 bokor, 260 fűcsomó és egy nádas tó. A +X oldalon egy 5 m-es kavicsos munkaudvar van sárgán jelölt kotróbeállóval. Statikus, animáció nélkül.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/coal-mine/scripts/coal-mine.py` készíti el Blenderben a `coal-mine.blend` és a `.glb` fájlt (fej nélküli, headless módban).
