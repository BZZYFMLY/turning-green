# Többjátékos mód

> **Állapot:** a játékszabályok 2026-12-08-án jóváhagyva. A **(javaslat)** jelölésű pontok kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá. A megvalósítás terve: [C változat – csak Firebase, közös parancsnapló](../plans/multiplayer-plan-firebase-only.md) (a projekt gazdája 2026-12-08-án ezt választotta); a háttérben a [teljes terv](../plans/multiplayer-plan.md).

Kapcsolódó specek: [Új játék képernyő és lobby](./new-game.md) · [Játékmeneti dilemma](./game-dilemma.md) · [Technológiai stack](./tech-stack.md) · [Főmenü](./main-menu.md) · [Pause menü](./pause-menu.md) · [Irányítópult](./dashboard.md)

## Áttekintés

- A többjátékos mód **kiegészíti** az egyjátékos módot, nem váltja ki. Az egyjátékos mód továbbra is szerver nélkül, a GitHub Pagesről működik.
- 2–4 játékos játszik **egy közös pályán**, valós időben. Mindenki a saját **cégét** építi.
- Belépés **csak Google-fiókkal**. Vendég és e-mail/jelszó belépés nincs. Korhatár-nyilatkozat nincs; a Google-fiók saját szabályai érvényesek.
- A háttérszolgáltatás a **Firebase** (Authentication + Realtime Database); saját játékszerver nincs.

## Mi saját és mi közös

| Saját (játékosonként) | Közös |
|---|---|
| pénz, központi készlet és raktárkapacitás, tech tree, épületek, eladási tartalékok, szén-díj | a pálya és a díszítő elemek (a szoba `seed`-jéből) |
| **CO₂-szám** – ugyanazok a szabályok, mint egyjátékos módban: 100% = 6 240 pont, 15%-tól figyelmeztetés, 20%-nál kiesés ([game-dilemma](./game-dilemma.md#co₂-szám-a-hud-on)) | a játékidő |
| a köd a saját kibocsátásból **(javaslat)** | az **időjárás**: mindenkinél ugyanakkor esik az eső és a hó, és ugyanúgy hat a szélturbinákra és a napelemekre |
| | a **piaci telítődés**: aki sokat ad el egy termékből, mindenkinek lenyomja az árát |

- A gáztisztító csak a **saját** épületek kibocsátását csökkenti.
- Más játékos épületét nem lehet lebontani, kikapcsolni, és nem lehet rá csatolmányt tenni; megnézni lehet. Az adatablak és a pálya jelzi a tulajdonost ([lehelyezett épület](./dashboard.md#tulajdonos-többjátékos-mód-jóváhagyva-2026-12-08)).

## Kezdés és hely a pályán

- Minden játékos a kezdő pumpjackkel és raktárral indul, **legalább 3000 mezőre** a többiektől; a kezdőhelyek a szoba `seed`-jéből számolódnak.
- **Nincs saját terület:** bárki építhet a másik játékos környékére is. Csak a foglalt mező és a meglévő távolsági szabály korlátoz. Ha ketten ugyanoda építenének, aki előbb adta ki a parancsot, az nyer; a másik hibaüzenetet kap.
- A kamera kezdetben a **saját területen** áll. A HUD kis játékoslistájáról és az irányítópult [`RANKING`](./dashboard.md#ranking-csak-többjátékos-módban) lapjáról a kamera **odaugorhat** bármelyik játékos kezdőhelyére.
- A HUD épületjelölői (a `BUILDINGS` oldal szem ikonja) **csak a saját épületeket** mutatják.

## Idő, sebesség, szünet

- Egyéni szünet nincs: a pause menü megnyitása többjátékos módban **nem állítja meg** a játékot (eltér az egyjátékos [pause menütől](./pause-menu.md)).
- **Sebességváltás (1×/2×/5×), közös szünet és folytatás szavazással:** bármelyik bent lévő játékos javasolhatja; 20 mp a szavazásra **(javaslat)**; **aki nem szavaz, igennel szavaz**; a bent lévők többsége kell; egyenlőségnél marad a régi állapot. Egyszerre egy szavazás fut; a kiesés utáni szavazás elsőbbséget kap.
- Ha egy játékos kapcsolata megszakad, a játék legfeljebb 60 mp-re megáll **(javaslat)**, aztán folytatódik nélküle.

## Távollét

- A távol lévő játékos cége **tovább működik**: termel, fogy a készlete, nő a CO₂-ja, és ha eléri a 20%-ot, kiesik.
- A távollét önmagában nem kiesés. Csak a 20% CO₂ vagy a `KILÉPÉS` gomb ejti ki a játékost.
- Ha senki nincs jelen, a játék áll.

## Kiesés és a játék vége

1. Akinek a CO₂-ja eléri a 20%-ot, **kiesik**: a `GAME OVER` ablak jelenik meg neki (a túlélt napokkal, mentés és `FOLYTATÁS` gomb nélkül), a cége leáll, a pénze rögzül. Nézőként maradhat és chatelhet, vagy kiléphet.
2. **Minden kiesésnél** a játék megáll, és megkérdezi a bent maradtakat: „X kiesett. Folytatjátok a játékot?” (`FOLYTATÁS` / `BEFEJEZÉS`). A többség dönt; egyenlőségnél vége; aki 30 mp-ig nem szavaz, az folytatásnak számít.
3. Ha **csak egy játékos maradt**, a játék automatikusan véget ér.
4. A végén az eredménytábla az **összes** játékost (a kiesetteket is) a **pillanatnyi pénz** szerint rangsorolja; egyenlőségnél a több túlélt nap dönt. Oszlopok: helyezés, név, pénz, túlélt napok, CO₂ %, kiesett-e.
5. Aki a `KILÉPÉS` gombbal végleg kilép, kiesettnek számít a kilépéskori értékeivel.

## Közös parancsnapló és hitelesség

- A játékállapotot senki nem írja közvetlenül: minden lépés (építés, bontás, eladás, feloldás, be/ki kapcsolás, tartalék, szavazás) **parancs** a szoba közös naplójában, a Firebase szerverének idejével. A saját parancs **1 mp** késéssel hajtódik végre, hogy minden böngészőbe időben odaérjen.
- **Minden böngésző minden játékost futtat** ugyanabból a naplóból, ugyanazzal a szimulációval. Ehhez a szimulációnak minden böngészőben **bitre azonos** eredményt kell adnia (determinizmus).
- Naponta mindenki közzéteszi az állapota ellenőrző összegét (hash). **Ahol a többség egyezik, az érvényes**; az eltérő böngésző visszaáll rá.
  - **Két játékosnál** eltérés esetén a szoba létrehozójának állapota érvényes.
  - **Négy játékosnál 2–2** esetén a két állapot közül az érvényes, amelyikben a négy játékos pénzének **mediánja kisebb**; ha a két medián pontosan egyenlő, a szoba létrehozójáé.
  - Mindkét vitás esetben az eredménytábla „vitatott” jelzést kap.
- A szimuláció **JavaScript**, és **egyetlen** szimulációs kód szolgálja ki az egyjátékos és a többjátékos módot. Tartalékok (részleges vagy teljes Rust/WebAssembly, a teljes szimuláció Web Workerben) a [terv 4.10 pontja](../plans/multiplayer-plan-firebase-only.md) szerint, csak mérhető ok esetén.

## Közösség

- **Profil:** az első belépéskor választott játékosnév (név#címke) és szín; a Google-fiók valódi neve és képe nem jelenik meg mások előtt **(javaslat)**.
- **Barátok:** jelölés név#címke alapján, elfogadás, elutasítás, törlés, tiltás; online állapot (offline / online / lobbyban / játékban), csak barátoknak látható.
- **Szobák:** létrehozás (név, láthatóság, 2–4 játékos, seed), meghívás barátnak vagy kóddal/linkkel, gyors játék, nyilvános szobalista, lobby „kész” jelzéssel ([új játék képernyő és lobby](./new-game.md#többjátékos-fül-csak-specifikáció)).
- **Chat:** szobachat (lobby és játék), közvetlen üzenet barátok között; max. 200 karakter, 1 üzenet/mp. **Kötelező trágárságszűrő:** a trágár szavak csillagozva jelennek meg, trágár játékosnév nem választható. A közvetlen üzenetek **30 napig** maradnak meg.

## Elfogadási feltételek

1. Az egyjátékos mód a többjátékos mód nélkül, Firebase-beállítás nélkül is változatlanul működik és buildel.
2. A felület minden játékmódosító lépése parancsként megy a szimulációhoz (`src/sim/commands.js`); a felület nem hívja közvetlenül a szimuláció módosító függvényeit.
3. A `npm run determinism` (a `game/` mappában) zöld: a `src/sim/` és a `src/config/` nem használ böngészőfüggő matematikát; egy botos játék naplójának lejátszása és egy ellenőrzőpontból folytatott futás napról napra ugyanazt a hash-t adja.
4. A [`study/multiplayer-ledger/`](../study/multiplayer-ledger/) oldal Chrome-ban, Edge-ben és Firefoxban, a fő szálon és Web Workerben is a Node-ban kapott hash-t mutatja.
5. Két-három böngészőből egy szobában játszva mindenki ugyanazokat az épületeket, pénzeket és CO₂-értékeket látja; egy szándékosan elrontott kliens a többség állapotára áll vissza.
6. Kiesésnél, sebesség- és szünetjavaslatnál a szavazás a fenti szabályok szerint dől el, mindenkinél ugyanúgy.
