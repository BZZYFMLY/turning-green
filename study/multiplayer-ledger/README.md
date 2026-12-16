# Study: multiplayer command log determinism

Az 1. fázis studyja a [C változatú multiplayer tervhez](../../plans/done/multiplayer-plan-firebase-only.md) (4.2, 4.3).

Egy determinisztikus bot (`game/scripts/detBot.js`) 90 játéknapot játszik a 4242-es seedből, és a lépéseit parancsnaplóként rögzíti. Az oldal:

1. lefuttatja a botot a fő szálon;
2. csak a naplóból újrajátssza a játékot a fő szálon;
3. ugyanezt egy Web Workerben is megteszi;
4. egy négyjátékos botos játékot (1 játékóra) is lejátszik a Web Workerben;

és mind a négy végső hash-t összeveti a Node-ban (`cd game && npm run determinism`) kapott hash-ekkel (`src/expected.js`). Napi hash-ek is összevetésre kerülnek.

A szimulációt **nem másolja**: közvetlenül a `game/src/sim/` modulokat importálja (egyetlen szimuláció).

## Futtatás

```
npm install
npm run dev
```

Nyisd meg a kiírt címet Chrome-ban, Edge-ben és Firefoxban, és kattints a **Futtatás** gombra. Mind a négy sorban `EGYEZIK` kell álljon.

Ha a szimuláció szabályai változnak, a `src/expected.js` hash-ét a `npm run determinism` új kimenetére kell frissíteni.
