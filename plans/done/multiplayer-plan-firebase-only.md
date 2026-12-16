# Multiplayer terv – C változat: csak Firebase, közös parancsnaplóval

> **Állapot:** alternatív terv, 2026-12-08 (2. változat), nincs jóváhagyva. **Nincs saját játékszerver**: a játék, a szobák, a chat és a közösségi funkciók kizárólag Firebase-szolgáltatásokra épülnek (Auth + Realtime Database).
>
> **2. változat (2026-12-08):** az 1. változatban mindenki csak a saját cégét futtatta, és a számait közzétette. Helyette most **minden böngésző minden játékos cégét futtatja** egy közös parancsnaplóból („shared ledger”), és a játékosok állapotát **többségi ellenőrzés** dönti el. Ez egyben a csalás elleni védelem is.
>
> **Spec-kiegészítések (2026-12-08):** a terv felhasználói felülete a [`spec/new-game.md`](../../spec/new-game.md) (új játék képernyő, mentések, felhős mentés, lobby), a [`spec/dashboard.md`](../../spec/dashboard.md) (az épület tulajdonosa, `RANKING` lap, HUD-játékoslista, seed) és a [`spec/multiplayer.md`](../../spec/multiplayer.md) szerint készül. A terv a fejezetekben hivatkozik rájuk (4.1, 4.7, 5.1, 5.6, 6, 7); ütközésnél a spec az irányadó.
>
> Az alapterv ([`multiplayer-plan.md`](../alt-plans/multiplayer-plan.md), A változat) **játékszabályai** (4. fejezet), a hatókör (1.), a szobák és a chat szabályai (6.3–6.4) és az új képernyők (6.5) itt is érvényesek, és nincsenek megismételve. A B változat: [`multiplayer-plan-firebase.md`](../alt-plans/multiplayer-plan-firebase.md).
>
> Munkaigény: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több. A Firebase árai, keretei és korlátai a megvalósítás előtt ellenőrizendők; a terv nem tartalmaz lekérdezett adatot.

## 1. Az alapötlet: közös napló, mindenki mindent futtat

Szerver nélkül nincs egyetlen gép, amely a játékot hitelesen futtatná. Ehelyett:

1. **Az adatbázisban nincs játékállapot, csak parancsok.** Minden játékosi lépés (építés, bontás, eladás, feloldás, be/ki kapcsolás, tartalék, szavazás) egy bejegyzés a szoba **parancsnaplójában**. A bejegyzés idejét a Firebase szervere adja, nem a kliens.
2. **Minden böngésző ugyanazt a szimulációt futtatja** ugyanabból a kezdőállapotból (a szoba `seed`-je), ugyanazokkal a parancsokkal, ugyanabban a sorrendben, **az összes játékos cégével együtt**. Ha a szimuláció determinisztikus (4.2), mindenkinél bitre azonos állapot jön ki.
3. **Időnként mindenki közzéteszi az állapota ellenőrző összegét** (hash). Ahol a többség egyezik, az az igazság; az eltérő böngésző visszaáll a többség állapotára (4.8).

Ebből sok minden **magától** adódik:

| Kérdés | Megoldás |
|---|---|
| Két játékos ugyanarra a mezőre épít | a naplóban előbb álló parancs nyer; a második mindenkinél ugyanúgy elbukik a `canPlace`-en, a játékos hibaüzenetet kap |
| Közös piac | a piaci telítődés a közös állapot része, mindenki ugyanazt számolja – nincs külön tranzakció |
| Közös időjárás | a `sim/weather.js` a `seed`-ből és a játékidőből számol – mindenkinél azonos |
| Kiesés | a 20% CO₂-t minden böngésző ugyanabban a tickben észleli – senki nem „jelenti” magát |
| Távol lévő játékos cége | **mindenki futtatja tovább**, nincs szükség helyettesre |
| Csalás | a játékos csak parancsot küldhet; a hamis számai csak az ő böngészőjében léteznek, a többség felülírja (2. fejezet) |

**Elvetett megoldások:**

- *1. változat: mindenki csak a saját cégét futtatja és közzéteszi.* Egyszerűbb, de a kliens a saját számait hamisíthatta, és a távollévő cégéhez helyettes kellett.
- *Host-kliens futtat mindent:* egy gépen múlik a játék és a hitelessége.
- *Cloud Functions mint szerver:* nem futtat folyamatos játékhurkot, és fizetős csomagot igényel.

## 2. Csalás elleni védelem: többségi ellenőrzés

A közös napló miatt a csalás nagy része **eleve lehetetlen**, külön munka nélkül:

- A játékos **csak parancsot** írhat a naplóba, állapotot nem. A pénzt, a készletet, a CO₂-t mindenki maga számolja.
- Szabálytalan parancsot (nincs rá pénz, foglalt a hely, nincs feloldva) **minden böngésző ugyanúgy elutasít** a szimulációban – hatástalan.
- A parancs idejét a Firebase szervere adja (`ServerValue.TIMESTAMP`), a Rules ezt kikényszeríti; visszadátumozni nem lehet.
- Ha valaki átírja a saját kliensét, és más állapotot számol, a hash-e **eltér a többségtől**: a böngészője visszaáll a többség állapotára, és a HUD-on, a chatben jelzés jelenik meg („X állapota eltért, helyreállítva”).

**Korlát: két játékosnál nincs többség.** Ha két hash eltér, nem dönthető el, ki számolt jól. **Jóváhagyva (2026-12-08):** ilyenkor a szoba létrehozójának állapota érvényes, és az eredménytábla „vitatott” jelzést kap. Három vagy négy játékosnál a többség dönt.

**Négy játékosnál 2–2 (jóváhagyva, 2026-12-08):** a két csoport két különböző teljes állapotot számolt, ezek nem átlagolhatók, ezért a **pénzek mediánja** választ: mindkét állapotban kiszámoljuk a négy játékos pénzének mediánját, és **a kisebb mediánú állapot** érvényes (az óvatosabb eredmény). Ha a két medián **pontosan egyenlő**, a szoba létrehozójának állapota érvényes. Mindkét esetben „vitatott” jelzést kap az eredménytábla.

Megjegyzés: az eltérést nemcsak csalás, hanem **programhiba** (nem determinisztikus számítás) is okozhatja. A helyreállítás mindkét esetben ugyanaz, és az eltérésről diagnosztikai bejegyzés készül (4.8).

## 3. Architektúra

```
 Böngésző A                                 Firebase                               Böngésző B, C …
 ┌─────────────────────────────┐          ┌───────────────────────────────┐      ┌─────────────────────────────┐
 │ Simulation: MINDEN cég      │          │ Auth (csak Google)            │      │ Simulation: MINDEN cég      │
 │  ← parancsnapló (sorrendben)│◄─ figyel─│ Realtime Database:            │─────►│  ← ugyanaz a napló          │
 │ saját parancs → napló       │─ hozzáír►│  rooms/{id}/log  (parancsok)  │◄─────│ saját parancs → napló       │
 │ hash naponta → hashes       │─────────►│  rooms/{id}/hashes, checkpoints│◄────│ hash naponta → hashes       │
 │ chat, barátok, jelenlét     │◄────────►│  chat, barátok, jelenlét, DM  │◄────►│ chat, barátok, jelenlét     │
 └─────────────────────────────┘          │ Security Rules + emulátor     │      └─────────────────────────────┘
                                           └───────────────────────────────┘
```

- **Kliens:** a meglévő `game/`, kiegészítve a Firebase JS SDK moduláris `firebase/app`, `firebase/auth`, `firebase/database` részeivel, lusta betöltéssel (dinamikus `import()` az új játék képernyő megnyitásakor, ha van mentett belépés, különben a `BELÉPÉS GOOGLE-LEL` gombra), külön chunkban.
- **Hosting:** marad a GitHub Pages. Firestore nem kell: minden a Realtime Database-ben van.
- Ha nincs `VITE_FIREBASE_*` beállítva, az új játék képernyőn nincs belépés gomb, felhős mentés és `TÖBBJÁTÉKOS` fül; az egyjátékos rész (seed, helyi mentések) változatlanul működik, és a Pages build Firebase nélkül is ép.

## 4. A játék működése

### 4.1 Közös állapot a szimulációban

- A szimuláció **ugyanazt a többjátékos `GameState`-et** használja, mint az A változat (5.2): `players` szerkezet játékosonkénti pénzzel, készlettel, CO₂-val, tech tree-vel, az épületeken `owner`, a piac és az idő közös. Így a C és az A változat szimulációja **ugyanaz a kód**; később a szinkronizáció cserélhető.
- A kezdőállapot a szoba `meta`-jából számolható: `seed`, a játékosok listája és sorrendje, a kezdőhelyek (egymástól legalább 1000 mezőre, `BALANCE.homeSpacing`, a `seed`-ből – A változat 4.3).
- **Kezdőhelyek (kész, 3. fázis):** `homesFor(seed, n)` a `sim/simulation.js`-ben; az 1. játékos a (0, 0)-n, a többiek egy `BALANCE.homeSpacing` (1000) mezős négyzet sarkain, seedből számolt, kifelé mutató, legfeljebb `homeJitter` (100) mezős eltolással (2026-12-08; korábban 3200 mezős sarkok, legalább 3000 mező). A települések, utak és díszítések minden kezdőhely körül szabadon hagyják a kezdőterületet.
- **Kamera és jelölők (jóváhagyva, 2026-12-08):** minden játékos kezdetben a **saját területét** látja (a kamera a saját kezdőhelyén indul). A HUD kis játékoslistájáról és az irányítópult `RANKING` lapjának goto ikonjáról a kamera **bármelyik játékos kezdőhelyére** ugorhat, a sajátjára is ([spec/dashboard.md](../../spec/dashboard.md#ranking-csak-többjátékos-módban)). A HUD épületjelölői (a `BUILDINGS` oldal szem ikonja) **csak a saját épületeket** mutatják. A más cégek épületei csak akkor rajzolódnak, ha a kamera a közelükben van.

### 4.2 Determinizmus – a változat alapfeltétele

**Jóváhagyva (2026-12-08):** a szimuláció **JavaScript marad** (Rust/WebAssembly nélkül indulunk; tartalékként lásd 4.10), és **egyetlen szimulációs kód** szolgálja ki az egyjátékos és a többjátékos módot – két változatot nem tartunk karban.

Minden böngészőben bitre azonos eredmény kell. A JavaScript számai IEEE 754 dupla pontosságúak; az összeadás, kivonás, szorzás, osztás és a `Math.sqrt` minden böngészőben azonos eredményt ad, de a **`Math.sin/cos/log/exp/pow/hypot`** eredménye motoronként eltérhet. Teendők:

| Hely (2026-12-08-i állapot) | Teendő |
|---|---|
| `sim/simulation.js:301` – `Math.log` (eladási bevétel a piaci telítődésnél) | saját, determinisztikus `log` a `sim/detmath.js`-ben (pl. polinomos közelítés csak alapműveletekkel), vagy zárt képlet átírása |
| `sim/settlements.js:61` – `Math.sin`, `Math.cos` (negyedfordulat, `Math.round`-dal kerekítve) | a kerekítés miatt valószínűleg már most azonos; biztonságból egy `[1,0],[0,1]…` táblázatra cserélendő |
| `sim/settlements.js:419, 435, 450` – `Math.hypot` | `Math.sqrt(x*x + y*y)` |
| `sim/simulation.js:60` – `Math.random` (alapértelmezett `seed`) | többjátékos módban a `seed` mindig a szoba `meta`-jából jön |

További szabályok: a szimulációban nincs `Date.now`, `performance.now`, `Math.random`; a léptetés fix lépésközű (`BALANCE.simStep`, ez már így van); a `Map`/`Set`/objektum bejárási sorrendje beszúrási sorrend (determinisztikus); a rendezés stabil. Egy **lint-ellenőrzés** a `sim/` és `config/` mappában tiltja a nem determinisztikus hívásokat. Az 1. fázis studyja Chrome, Edge és Firefox között méri az egyezést.

### 4.3 Web Worker a nehéz számításokhoz

> **Mérés (2026-12-11), egyelőre nincs worker:** a napló lejátszása 4 céggel kb. 40 ms játéknaponként (`npm run determinism`), a hash és a pillanatkép kb. 0,3 ms. A visszatérés és a visszaállás egy ellenőrzőpontból legfeljebb egy napot játszik le, a fő szál képkockánként legfeljebb 3000 ticket (2,5 napot) számol; ez nem indokolja a workert. Akkor jön, ha a mérés hosszú játékban vagy 8 céggel akadozást mutat.

A determinizmuson a Web Worker **nem változtat** (ugyanaz a JS-motor és ugyanazok a műveletek futnak benne), de a **folyamatos képkockaszámot** védi. Javaslat: a szimuláció futó példánya a fő szálon marad, mert a HUD, a dashboard, a 3D világ és az építési ghost (`canPlace` minden egérmozgásnál) szinkron olvassa; egy **worker** csak a ritka, nagy számításokat végzi:

- **csatlakozás és visszatérés:** a megerősített ellenőrzőpontból a jelenig tartó lejátszás (akár több játéknap);
- **visszagörgetés** késve érkező parancsnál (4.4);
- **hash és pillanatkép** készítése a napok végén (kanonikus JSON + hash).

A worker egy másolatot kap (pillanatkép + parancsok), kiszámolja az új állapotot és a hash-t, a fő szál pedig egy lépésben átveszi (a 3D világ az eltérések alapján frissül). A `sim/` modulok már most nem függenek a DOM-tól, a Phasertől és a Three.js-től (Node-ban is futnak), ezért változtatás nélkül betölthetők a workerbe. A Vite a `new Worker(new URL('./ledgerWorker.js', import.meta.url), { type: 'module' })` alakot a GitHub Pages alútvonallal is jól kezeli.

**Nem ezzel indulunk:** a teljes szimuláció áthelyezése a workerbe – minden UI-olvasást üzenetküldésre és állapottükörre kellene átírni, és a ghost-ellenőrzés késne. Tartalékként a 4.10 írja le.

### 4.4 Parancsnapló és idővonal

- **Bejegyzés:** `rooms/{id}/log/{pushId} = { uid, cmd, tick, at: ServerValue.TIMESTAMP }`. A `cmd` a parancsréteg (A változat 5.1) üzenete, pl. `{ type: 'build', slug, i, j, r }`.
- **Végrehajtási idő:** a parancs a `tick` mezőben megadott tickben hajtódik végre. Az író a saját pillanatnyi tickje + **K** értéket írja be (**K = 1 mp**, jóváhagyva 2026-12-08). K fedezi, hogy a bejegyzés minden böngészőbe megérkezzen. A saját parancs ennyi késéssel látszik (addig „függő” ghost) – a játék tempójánál ez nem zavaró. A Rules csak olyan `tick`-et fogad el, amely a szerver órája szerint 0,2–5 mp-cel a jövőben van, így múltbeli parancsot senki sem írhat.
  - **Eltérés az eredeti tervtől (2026-12-08):** a tick nem az `at` szerveridőből számolódik. Az író böngészője ugyanis a saját becslését tartja meg a szerveridőről, és ez néhány ms-mal eltér a tárolt értéktől, így az író más tickre tette volna a parancsot, mint a többiek (a böngészős próba ezt mutatta). Ugyanezért a szoba kezdőideje (`meta/startAt`) is sima szám: a létrehozó a START után 3 mp-re teszi, és a Rules a szerver órájához méri.
- **Sorrend:** (`tick`, `pushId`) szerint – mindenkinél ugyanaz.
- **Idővonal:** a játékidő a szerveridőből számolódik (`.info/serverTimeOffset`), a naplóban lévő sebesség- és szünetparancsok szakaszai szerint. Mivel ezek is naplóbejegyzések, az idővonal is mindenkinél azonos.
- **Késve érkező bejegyzés** (ha a hálózat K-nál lassabb volt): a böngésző a memóriában tartott legutóbbi pillanatképre (pl. 10 mp-enként) **visszaáll, és újraszámol** a parancs beillesztésével – ezt a worker végzi (4.3). A szimuláció gyors (a `simulate` szkript órákat számol másodpercek alatt), így ez nem érezhető; a 3D világ a végeredményre frissül.
- **Csatlakozás, visszatérés:** a kliens a legutóbbi megerősített ellenőrzőpontot (4.8) tölti be, és onnan lejátssza a napló későbbi bejegyzéseit.

### 4.5 Szavazások a naplóban

Minden szavazás naplóbejegyzés (`propose`, `vote`), az eredményt minden böngésző maga, ugyanúgy számolja; senkinek nem kell „kihirdetnie”.

- **Kiesés utáni szavazás** (A változat 4.2): a kiesés tickjében a játék megáll. A szavazás határideje a megállás szerverideje + 30 mp; az addig (`at` szerint) beérkezett szavazatok számítanak, **a hiányzó szavazat folytatás**. A határidő + K pillanatban a játék a döntés szerint folytatódik vagy véget ér.
- **Sebesség (1×/2×/5×) és szünet / folytatás** (A változat 4.4): bárki javasolhat; 20 mp a szavazásra; **aki nem szavaz, igennel szavaz**; a bent lévő játékosok többsége kell; egyenlőségnél marad a régi állapot.
- **Eredménytábla:** a játék végén minden böngésző ugyanazt a rangsort számolja (pillanatnyi pénz, egyenlőségnél a túlélt napok). Az első kliens történeti céllal beírja a `matchResults`-ba, a hash-ével együtt.

### 4.6 Távollét: a játék a játékos nélkül is folytatódik

- Mivel **mindenki minden céget futtat**, a távol lévő játékos cége a többiek böngészőjében magától tovább fut: termel, fogy a készlete, nő a CO₂-ja. Ha eléri a 20%-ot, kiesik, és jön a szavazás – mintha jelen lenne.
- A jelenlét is a naplóba kerül: csatlakozáskor `joined`, és a kliens előre beállít egy **`onDisconnect`** bejegyzést (`left`, szerveridővel), amelyet a Firebase szervere ír be, ha a kapcsolat megszakad. Így a megszakadás is mindenkinél ugyanabban a tickben „történik”.
- Szabály (javaslat): `left` után a játék legfeljebb **60 mp-re** megáll, aztán folytatódik a távollévő nélkül. Ha **senki** nincs jelen, a játék áll, amíg valaki vissza nem jön.
- A távollét önmagában nem kiesés; csak a 20% CO₂ vagy a `KILÉPÉS` gomb (egy `quit` parancs) ejti ki a játékost.

### 4.7 A játékállapot a böngészőben

- A HUD, a dashboard és a 3D világ a saját böngésző szimulációjából dolgozik, a saját cég adataival (`sim.me`); a HUD-játékoslista és a `RANKING` lap a többi cég ugyanebben a szimulációban számolt értékeiből (`sim.companies`).
- **Tulajdonos (jóváhagyva, 2026-12-08):** más cég épülete megnézhető, de nem módosítható. Az adatablak fejlécében a tulajdonos színe és neve (`SAJÁT` / `TULAJDONOS: Név#címke`) áll; más épületén nincs kikapcsolás és lebontás gomb, helyette `MÁSIK JÁTÉKOS ÉPÜLETE`. A pályán az egér alatti épület alapja körül a tulajdonos színével vékony keret jelenik meg (jóváhagyva: csak egérráhúzásra). A szimuláció a más tulajdonosú épületre adott parancsot `notOwner` okkal elutasítja (kész, 3. fázis). Egyjátékos módban nincs tulajdonos-jelzés.
- **`RANKING` lap (jóváhagyva, 2026-12-08):** a dashboardon a `TUTORIAL` felett, csak többjátékos módban. Soronként: szín, név, pénz, épületszám terméklánconként (Szén, Olaj, Gáz, Urán, Megújuló, Áru, Egyéb; rátétek nélkül), CO₂ %, bevétel/perc, szakosodás, állapot (online / távol / kiesett a kiesés napjával), goto ikon. Sorrend: pénz, egyenlőségnél a túlélt napok – ugyanaz, mint az eredménytábla (4.5).
  - Az **állapot** a naplóból jön (`joined` / `left` / kiesés, 4.6), ezért mindenkinél azonos.
  - A **bevétel/perc** (javaslat: az utolsó játéknap eladásai) a szimulációban, **játékosonként** gyűjtött érték (`players[].income`), a mentés és a hash része – így minden böngésző ugyanazt mutatja.
  - A **terméklánc** az épület configjában megadott mező (`chain`); a játék indításkor ellenőrzi, hogy minden épületnek van lánca.

### 4.8 Ellenőrzőpontok, hash, helyreállítás, mentés

- **Hash:** minden játéknap végén minden böngésző kiszámolja a teljes állapot hash-ét (kanonikus JSON → pl. 64 bites FNV vagy xxHash), és beírja: `rooms/{id}/hashes/{nap}/{uid}`.
  - **Megvalósítva (2026-12-11):** a hash `cyrb53` (`sim/replay.js`); a bejegyzés `{ h, m }`, ahol `m` a játékosok pénzének mediánja (a döntetlen szabályához). A döntés a `session/consensus.js` `decideDay` függvénye; a nap akkor dől el, ha minden `online` játékos szavazott, legkésőbb 2 perc után (a háttérbe tett lap nem fut, később szavaz), és 5 percig a későbbi szavazatok is számítanak.
- **Többség:** ha a jelen lévő játékosok többsége egyezik, az a nap **megerősített** állapota. Az első egyező böngésző feltölti a pillanatképet: `rooms/{id}/checkpoints/{nap} = { hash, tick, state }` (megvalósítva 2026-12-11, `net/checkpoints.js`; a `state` kanonikus JSON-szöveg, a Rules csak az író aznapi hash-ével engedi) (csak létrehozható, felülírni nem lehet). Bárki ellenőrizheti, hogy a feltöltött állapot hash-e egyezik-e a többségével – a pillanatkép így **önmagát hitelesíti**.
- **Eltérés:** a kisebbségben lévő böngésző letölti a megerősített pillanatképet, visszaáll rá, és a naplóból utoléri a jelent. Diagnosztikai bejegyzés: `rooms/{id}/desyncs/{pushId} = { uid, nap, hash }`. Két játékosnál a 2. fejezet szabálya dönt.
- **Mentés:** a szoba csomópontja (napló + ellenőrzőpontok) maga a mentés. Folytatáskor a legutóbbi megerősített ellenőrzőpontból és az utána következő naplóból áll helyre. Ritkításként elég minden 5. nap pillanatképét megtartani (javaslat). **Mérés (2026-12-11):** egy állapot 8 céggel, 6 óra után 13 KB, a kanonikus JSON és a hash együtt kb. 0,3 ms; ezért egyelőre minden nap pillanatképe megmarad.
- **Méret:** egy parancs néhány tucat bájt; egy többórás játék naplója is legfeljebb néhány száz KB. A kliens mindig csak a legutóbbi ellenőrzőpont utáni részt olvassa (megvalósítva: `orderByChild('tick').startAt(tick + 1)`, `.indexOn: tick`).

### 4.9 A játék adatainak jogosultságai (Rules)

- `log`: **csak hozzáírni** lehet (módosítás, törlés nincs); csak a szoba játékosa; `uid == auth.uid`; `at == now` (szerveridő); a `cmd` típusa az engedélyezett listából, méretkorláttal.
- A `left` bejegyzést az `onDisconnect` írja ugyanígy, a játékos saját jogán.
- `hashes/{nap}/{uid}`: csak a saját, egyszer.
- `checkpoints/{nap}`: csak létrehozni, a szoba játékosa.
- `meta`: a lobbyban a létrehozó írja; indítás után csak a `state` (lobby → running → ended) változhat.
- A debug panel többjátékos módban nem érhető el.

### 4.10 Tartalék megoldások

**Jóváhagyva (2026-12-08):** a terv három tartalékot tart készenlétben. Egyikkel sem indulunk; mindegyikhez egy **mérhető kiváltó ok** tartozik, és mindegyik megtartja az **egyetlen szimuláció** elvét (a tartalék a meglévő szimulációt váltja ki vagy egészíti ki, nem mellé kerül egy második).

| # | Tartalék | Mikor vesszük elő | Mit jelent | Ára |
|---|---|---|---|---|
| T1 | **Részleges Rust → WebAssembly** | az 1. fázis studyjában vagy később a böngészők között eltérés marad, amelyet a `detmath.js` (4.2) nem old meg, és az ok egy-egy matematikai függvény | csak a kényes függvények (pl. `log`, `sin/cos`, a hash) egy kis Rust-modulban (`sim-math`), Wasm-ra fordítva; a szimuláció JS marad, és ezeket a függvényeket hívja. Az egyjátékos mód is ezt használja. | kicsi: néhány függvény, `wasm-pack` és Rust a CI-ben; a hívás szinkron, gyors. A Wasm-modul betöltése aszinkron, ezért a játékindításkor be kell várni. |
| T2 | **Teljes Rust → WebAssembly** | a determinizmus JS-ben a T1 után sem tartható, **vagy** a szimuláció a játék bővülésével (több épület, több játékos) olyan lassú lesz, hogy az utánszámolás a workerben is érezhetően késik | a teljes `sim/` (most kb. 1900 sor: `simulation.js`, `settlements.js`, `industry.js`, `decor.js`, `weather.js`, `events.js`) Rustban, Wasm-ra fordítva, **az egyjátékos és a többjátékos mód közös szimulációjaként** – a JS szimuláció megszűnik, nem marad mellette. A `config/` adatai JSON-ként kerülnek át. | nagy (L+, becslés 3–5 hét): új nyelv és build; a JS–Wasm határon a HUD, a dashboard és a 3D világ olvasásait egy kötegelt „állapotnézetre” kell átalakítani, az eseményeket (`build`, `destroy` …) egy listában visszaadni. A [tech-stack spec](../../spec/tech-stack.md) „sima JavaScript” döntését módosítani kell. |
| T3 | **A teljes szimuláció Web Workerben** | a mérések szerint a fő szálon futó szimuláció (nem a rajzolás) miatt esik a képkockaszám 30 alá a [mérési körülmények](../../spec/tech-stack.md) között | a futó szimuláció is a workerben van; a fő szál egy **csak olvasható állapottükröt** kap (pl. tickenként a változások), a parancsok üzenetként mennek; a ghost-ellenőrzéshez a tükörben egy könnyű, foglaltsági térkép van | közepes–nagy (M–L): minden UI-olvasás a tükörből; az építés visszajelzése egy üzenetnyit késik. T2-vel kombinálható (a Wasm a workerben fut). |

**Sorrend, ha baj van:** determinizmus-hiba → T1, ha nem elég → T2. Teljesítményhiba → előbb profilozás (`phaser-debug-profiler`), aztán T3, ha a szimuláció a szűk keresztmetszet, és T2, ha maga a számítás lassú.

**Előkészítés most, kevés munkával**, hogy a tartalékok később olcsóbbak legyenek:

- a szimuláció **nyilvános felülete** (parancsok, olvasó függvények, események) a parancsrétegen át egy helyen legyen leírva (JSDoc), így Rust- vagy workeres megvalósítás is ugyanazt kínálhatja;
- a `sim/` maradjon DOM-, Phaser- és Three.js-mentes (már most így van);
- a determinisztikus matematika egy modulban legyen (`sim/detmath.js`), így T1-nél csak ennek a belseje cserélődik;
- az 1. fázis studyja mérje a lépésidőt 4 céggel is, hogy T2/T3 szükségessége számokkal dőljön el.

## 5. Közösségi funkciók a Realtime Database-ben

### 5.1 Belépés: csak Google

- **Jóváhagyva (2026-12-08):** belépés **csak Google-fiókkal** (Firebase Auth, Google szolgáltató). Vendég (anonim) és e-mail/jelszó belépés nincs.
- Az első belépéskor a játékos **maga választ játékosnevet** (név#címke); a Google-fiók valódi neve és képe nem jelenik meg mások előtt (javaslat).
- **Hol lehet belépni (jóváhagyva, 2026-12-08):** az új játék képernyő jobb felső sarkában, mindkét fülön ([spec/new-game.md](../../spec/new-game.md#fiók-jobb-felső-sarok)). Egyjátékos módhoz nem kell; a `TÖBBJÁTÉKOS` fülhöz és a felhős mentéshez igen. Belépve a választott név és szín, valamint a `KILÉPÉS` gomb látszik.
- A Firebase Auth engedélyezett domainjei közé fel kell venni a GitHub Pages domainjét és a `localhost`-ot.

### 5.2 Adatfa

```
profiles/{uid}          = { displayName, tag, color, icon }
handles/{name#tag}      = uid                                   -- név#címke keresés, egyediség
status/{uid}            = { state: online|lobby|ingame|offline, roomId?, at }
saves/{uid}/{saveId}      = { name, day, money, co2, seed, savedAt }   -- egyjátékos felhős mentés listája, saveId: s0…s9 (legfeljebb 10)
saveStates/{uid}/{saveId} = "GameState JSON"                          -- a mentett játék, csak betöltéskor olvasva (spec/new-game.md)

friendRequests/{to}/{from} = { name, at }
friends/{uid}/{friendUid}  = { name, color, since }
blocks/{uid}/{blockedUid}  = true
invites/{to}/{inviteId}    = { roomId, code, from, fromName, at, expiresAt }

dms/{uidA_uidB}/meta       = { lastMessage, lastAt, unread: { uidA, uidB } }   -- uidA < uidB
dms/{uidA_uidB}/messages/{pushId} = { from, body, at }

roomCodes/{code}        = roomId
rooms/{roomId}/meta     = { name, creator, visibility, maxPlayers, seed, order: [uid], createdAt, state: lobby|running|ended, slot }
rooms/{roomId}/online/{uid} = true                        -- a futó játékban lévő lap (onDisconnect törli); üres szoba törlése (2026-12-08)
slots/{0..9}            = roomId                              -- legfeljebb 10 szoba egyszerre (2026-12-08); üres szoba helye szabad
publicRooms/{roomId}    = { creator, seed, createdAt }       -- a nyitott nyilvános lobbyk listája (kész, 2026-12-08); induláskor, privátra állításkor és bezáráskor törlődik; a lobbyt elhagyó lap onDisconnect-tel kilép, a létrehozóé bezárja a szobát (state: closed)   -- seed: a létrehozó állítja, a lobbyban módosítható
rooms/{roomId}/players/{uid} = { name, color, ready, joinedAt, lastChat }
rooms/{roomId}/log/{pushId}  = { uid, cmd, at }                   -- 4.3
rooms/{roomId}/hashes/{nap}/{uid}, checkpoints/{nap}, desyncs/{pushId}   -- 4.7
rooms/{roomId}/chat/{pushId} = { from, name, body, at, system? }
matchResults/{roomId}   = { ranking, hash, endedAt }
reports/{pushId}        = { reporter, target, path, reason, at }
```

### 5.3 Barátok szerver nélkül

A kétoldalú műveleteket **többútvonalas írás + a Rules `root` ellenőrzése** teszi biztonságossá:

- **Kérés:** a küldő írja a `friendRequests/{to}/{me}`-t. Rules: nincs `blocks/{to}/{me}`, és még nem barátok.
- **Elfogadás:** a címzett egy írásban: `friends/{me}/{them}`, `friends/{them}/{me}` létrehozása és a `friendRequests/{me}/{them}` törlése. Rules: a `friends/{them}/{me}` csomópontot csak az írhatja, akinek **van függő kérése tőle** (`root.child('friendRequests/' + auth.uid + '/' + $them).exists()`).
- **Törlés:** bármelyik fél egy írásban törli mindkét oldalt (Rules: ha barátok).
- **Tiltás:** `blocks/{me}/{them}` + ugyanabban az írásban a barátság és a függő kérések törlése.
- **Online állapot:** `status/{uid}` az `onDisconnect` mintával; olvasni csak a barátok tudják (`root.child('friends/' + $uid + '/' + auth.uid).exists()`).
- **Meghívó:** az `invites/{to}` alá csak barát írhat, ha nincs tiltás; lejárt meghívót a kliensek figyelmen kívül hagynak, és a címzett törli.

### 5.4 Chat

- **Szobachat:** `rooms/{id}/chat`, `limitToLast(50)`. Rules: csak a szoba játékosai írhatnak és olvashatnak; `body` sima szöveg, ≤ 200 karakter; `at` a szerveridő; 1 mp-es sebességkorlát a `players/{uid}/lastChat` alapján. Rendszerüzenetek (kiesés, szavazás eredménye, eltérés) **nem** a chatbe íródnak: minden böngésző a saját szimulációjából generálja őket helyben.
- **DM:** `dms/{pár}/messages`, ugyanezekkel a korlátokkal; írni csak barátnak lehet, lapozva töltődik.
- **Trágárságszűrő (jóváhagyva, 2026-12-08, kötelező):** a chatüzenetekben és a DM-ekben a trágár szavak csillagozva jelennek meg (magyar és angol szólista, kliensoldalon, megjelenítéskor). A játékosnevet létrehozáskor ugyanez a lista ellenőrzi, trágár név nem választható. A szólista a `game/` alatt, könnyen bővíthető fájlban van.
- **Megőrzés:** a beszélgetés megnyitásakor a kliens törli a saját, **30 napnál** idősebb üzeneteit; a szobachat a szoba törlésével megy el.

### 5.5 Takarítás szerver nélkül

- Lobbyból kilépő vagy lecsatlakozó játékost az `onDisconnect` vesz ki a `players` alól (játék közben nem: ott a naplóba kerül `left`).
- Elhagyott szobák: a szobalista elrejti a 24 óránál régebben inaktív, be nem fejezett szobákat; a létrehozó kliense indításkor törli a saját régi, befejezett szobáit.

### 5.6 Felhős mentés (egyjátékos)

**Jóváhagyva (2026-12-08)**, részletek: [spec/new-game.md](../../spec/new-game.md#mentések).

- Belépve az egyjátékos játék a fiókba is menthető: `saves/{uid}/{saveId} = { name, day, money, co2, seed, savedAt, state }`, ahol a `state` a teljes `GameState` (2-es mentésverzió). **Legfeljebb 10** mentés fiókonként; a mentésnek neve van (alapból „Játék – 42. nap”).
- Az új játék képernyő `EGYJÁTÉKOS` fülén belépve két külön rész látszik: felül a felhős lista (név, napok, pénz, CO₂ %, seed, mentési idő; legfrissebb elöl), alatta a három helyi (`localStorage`) kártya. A `FOLYTATÁS` a kiválasztottat tölti be. A helyi mentések maguktól nem kerülnek a felhőbe.
- A pause menü mentési ablaka ugyanezt a két részt mutatja (új felhős mentés névvel, felülírás, törlés megerősítéssel).
- **Rules:** a `saves/{uid}` ágat csak a gazdája olvashatja és írhatja; legfeljebb 10 gyerek (a kliens új mentés előtt ellenőrzi, a Rules a `saveId` írásakor a `root` alapján); a `name` ≤ 40 karakter (javaslat); a `state` méretkorlátos.
- A lista csak a fejléc-mezőket kéri le (a `state` külön, betöltéskor töltődik le), hogy a lista gyors legyen: ehhez a fejléc és az állapot két ágban van (`saves/{uid}/{saveId}/meta` és `/state`) – **javaslat**.
- Kapcsolat nélkül a felhős rész helyén üzenet áll, a helyi mentések működnek (javaslat).

## 6. Változások a kódban

| Hely | Változás |
|---|---|
| `GameSession` | parancsréteg, mint az A változat 5.1 (`LocalDriver` / `LedgerDriver`) |
| `Simulation` | a többjátékos `GameState` (mint az A változat 3. fázisa), **plusz** determinizmus: `sim/detmath.js`, a 4.2 táblázat helyeinek átírása, kanonikus hash, pillanatkép-visszaállítás, parancsok tickre ütemezve |
| `World` | az egér alatti épület alapja körül a tulajdonos színével vékony keret (csak többjátékos módban); távoli cégek csak a kamera közelében |
| HUD | kis, összecsukható játékoslista (szín, név, CO₂ %, kattintásra ugrás a kezdőhelyre), jelölők csak saját épületre, szavazóablak, eltérés-jelzés, chat |
| Dashboard | `RANKING` lap (4.7) a `TUTORIAL` felett; a `SETTINGS` lap alján a seed másolás gombbal |
| Épület-adatablak | tulajdonos sor és színcsík; más épületén a gombok helyett `MÁSIK JÁTÉKOS ÉPÜLETE` |
| új: `NewGameScene` | az új játék képernyő: `EGYJÁTÉKOS` fül (seed kockával, helyi és felhős mentések, `FOLYTATÁS`), `TÖBBJÁTÉKOS` fül, fiók a jobb felső sarokban ([spec/new-game.md](../../spec/new-game.md)) |
| új: `LobbyScene` | játékoslista, kész jelzés, seed (a létrehozó módosíthatja), kód és link, barát meghívása, szobachat, indítás |
| `MainMenuScene` | a mentési kártyák és a `CONTINUE` kikerülnek; a `NEW GAME` (javaslat: `PLAY`) az új játék képernyőt nyitja |
| pause menü | seed másolás gombbal; belépve felhős mentés is |
| `config/buildings.js` | `chain` mező minden épületen (a `RANKING` laphoz) |
| `Simulation` / `Company` | játékosonkénti bevétel-gyűjtés a bevétel/perc oszlophoz (`players[].income`) |
| új | `net/ledger/` (napló olvasása/írása, idővonal, visszagörgetés, hash, ellenőrzőpont) és `ledgerWorker.js` (4.3), `net/social/` (Google-belépés, profil, barátok, jelenlét, DM, meghívók), `profanity/` szólista |
| repó | `database.rules.json`, `firebase.json` az emulátorhoz, Rules-tesztek; lint-szabály a `sim/` nem determinisztikus hívásaira |

**Nincs `server/` mappa**, nincs külön deploy; a Rules-t a `firebase deploy --only database` teszi ki.

## 7. Megvalósítási fázisok

| # | Fázis | Tartalom | Kész, ha | Munka |
|---|---|---|---|---|
| 0 | Döntések és spec | a nyitott pontok; Firebase projekt EU-s régióval | a gazda jóváhagyta | S |
| 1 | Study: determinizmus és napló | `study/multiplayer-ledger/`: a `simulate` szkript botos parancsnaplóval Chrome, Edge és Firefox alatt; két-három ablak a Firebase-emulátoron, késleltetett végrehajtás, visszagörgetés | 2 órányi játékidő után mindhárom böngészőben azonos a hash; mesterségesen késleltetett parancsnál a visszagörgetés után is; a lépésidő 4 céggel mérve. Ha nem azonos: döntés a T1/T2 tartalékról (4.10) | M–L |
| 2 | Parancsréteg | mint az A változat 2. fázisa | az egyjátékos mód változatlan | S–M |
| 3 | Többjátékos, determinisztikus szimuláció | `players`, `owner`, közös piac, kiesés (mint az A változat 3. fázisa) + `detmath`, hash, pillanatkép, lint | a régi mentések betöltenek; a botos `simulate` két futása bitre egyezik | L |
| 3b | Új játék képernyő, egyjátékos rész (**kész, 2026-12-08**) | `NewGameScene` `EGYJÁTÉKOS` füle: seed kockával, a három helyi mentés és a `FOLYTATÁS` átköltöztetése a főmenüből; seed a pause menüben, a mentési kártyán és a `SETTINGS` lap alján. Firebase nélkül megvalósítható | a főmenü `NEW GAME` gombja a képernyőt nyitja; ugyanaz a seed ugyanazt a pályát adja; a mentések innen töltődnek be | S–M |
| 4 | Napló és szoba (**első rész kész, 2026-12-08**: Firebase-projekt `turning-green-game`, emulátor, szoba és lobby kóddal, `LedgerDriver`, idővonal a szerver órájából 1×-es sebességgel, napi hash és eltérésjelzés, újraindulás késve érkező bejegyzésnél, Rules, `npm run nettest`; **második rész kész, 2026-12-11:** napi ellenőrzőpontok, többségi döntés és visszaállás, visszatérés ugyanabból a böngészőlapból, ellenőrzőpontból induló újraindulás késve érkező bejegyzésnél; a Web Worker a mérés alapján nem kell (4.3); a sebesség- és szünetszavazás a 9. fázisban elkészült) | `LedgerDriver`, idővonal, Web Worker a lejátszáshoz és a hash-hez, ellenőrzőpontok, többségi helyreállítás, csatlakozás és visszatérés | 3 gépről egy pályán játszanak; egy szándékosan elrontott kliens helyreáll | L |
| 4b | Többjátékos felület a játékban (**kész, 2026-12-08**; a nevek a profilokig „N. JÁTÉKOS”, az állapot a naplóig mindig „ONLINE”) | tulajdonos az adatablakban és keret a pályán, a `RANKING` lap (`chain` mező, `players[].income`), a HUD kis játékoslistája, kamera-ugrás a kezdőhelyekre | más épületén nincs kikapcsolás és lebontás gomb; a ranglista goto ikonja a kezdőhelyre visz; a ranglista minden böngészőben ugyanazt mutatja | M |
| 5 | Google-belépés, profil, felhős mentés (**első rész kész, 2026-12-11:** Google-belépés, a névtelen megszűnt, a Rules csak Google-fiókot enged; `profiles` és `handles`, névválasztó ablak, trágár nevek tiltása, nevek és színek a lobbyban és a játékban, a futó játék a profilban (visszatérés bármelyik gépről); felhős mentések: `saves` + `saveStates`, `s0`–`s9`, az új játék képernyőn, a pause menü mentési ablakában és a GAME OVER ablakban (**kész, 2026-12-11**)) | Firebase Auth (Google), névválasztás, `profiles`, `handles`, trágár nevek tiltása; az új játék képernyő fiókrésze és a felhős mentések (`saves`, legfeljebb 10, [spec/new-game.md](../../spec/new-game.md)) | első belépés után a választott név a játékban látszik; egy felhős mentés másik gépen betölthető | M |
| 6 | Lobby, meghívók, kód/link (**kész, 2026-12-11:** `invites`, `BARÁT MEGHÍVÁSA` a lobbyban, felugró meghívó minden képernyőn; szobanév és létszám, gyors játék, szobalink (`?room=`) és e-mail (`mailto:`), `KÉSZ` jelzés, kirúgás, indítás legalább 2 játékossal; nettest) | `roomCodes`, `invites`, az új játék képernyő `TÖBBJÁTÉKOS` füle, gyors játék, nyilvános szobák, `Lobby` scene ([spec/new-game.md](../../spec/new-game.md)) | meghívó linkről a lobbyba jut a játékos | M |
| 7 | Chat (**a játék szobachatje kész, 2026-12-11:** a HUD játékoslistájában, profilképpel és idővel, görgethető; Rules: csak a szoba játékosai, 200 karakter, 1 üzenet/mp; nettest. **DM nem lesz** (a projekt gazdájának döntése); a lobbyban ugyanez a chat folytatódik a játékban) | szobachat, DM, trágárságszűrő, korlátok a Rules-ban | trágár szó csillagozva jelenik meg; 1 mp-en belüli második üzenetet a Rules elutasít | M |
| 8 | Barátok és jelenlét (**kész, 2026-12-11:** kérés, elfogadás, elutasítás, törlés, tiltás, elküldött kérések listája és visszavonása (`sentRequests`), `status` csak barátoknak; `BARÁTOK` ablak a fiók sarkából; nettest) | 5.3 szerint, Rules-tesztekkel | tiltott játékos nem lát állapotot, nem küld kérést (teszt) | M |
| 9 | Szavazások és eredmény (**kész, 2026-12-11:** sebesség- és szünetszavazás (`votes`/`ballots`, `session/timeline.js`, szavazóablak a HUD-on); kiesés utáni szavazás (`outs`/`outBallots`, a szimuláció a kiesés tickjénél megáll, 30 mp, elsőbbség), megfigyelő mód, eredménytábla (`MatchEndScene`) „vitatott” jelzéssel; nettest) | kiesés, sebesség, szünet szavazása a naplóban, `MatchResult` | 3 játékossal két kiesés, sebességszavazás nem szavazóval, helyes rangsor | M |
| 10 | Megerősítés (**kész, 2026-12-11**: `npm run rulestest`, költség- és kapcsolatszám-becslés és figyelési teendők a [specben](../../spec/multiplayer.md#üzemeltetés-költség-és-kapcsolatok), fiók és adatok törlése a játékból) | Rules-tesztek minden csomópontra, költség- és kapcsolatszám-figyelés, adatvédelem (fiók és adatok törlése) | | M |

Becslés: kb. **9–12 hét** (a 3b és 4b fázissal együtt). A szimuláció átalakítása ugyanakkora, mint az A változatban, és a determinizmus is munka; cserébe nincs szerver és szerverdeploy.

## 8. Üzemeltetés, költség, adatvédelem

- **Nincs üzemeltetendő szerver.**
- **Költség (becslés, ellenőrizendő):** a Realtime Database a tárolt és a letöltött adatmennyiség szerint számláz. A forgalom nagyon kicsi: ritka parancsok, naponta egy hash játékosonként, időnként egy néhány tíz KB-os ellenőrzőpont. Az ingyenes csomag **egyidejű kapcsolatszám-korlátját** ellenőrizni kell.
- **Számítás a böngészőben:** minden böngésző legfeljebb 4 céget futtat; egy lépés ms alatti, így ez a gyengébb gépeken sem gond (a 30 kép/mp-es cél a rajzoláson múlik, nem ezen). A nagyobb utánszámolások a workerben futnak, így nem akasztják meg a képet (4.3).
- **Régió:** EU-s Realtime Database példány; később nem költöztethető.
- **Adatvédelem (GDPR):** adatvédelmi tájékoztató; a Google-fiókból csak az azonosító kell, név és kép nem jelenik meg; fiók törlése a kliensből (profil, barátságok mindkét oldala, `handles`, `status`, majd az Auth fiók; DM nincs). **Kész (2026-12-11):** [spec](../../spec/multiplayer.md#adatvédelem-fiók-törlése).
- **Korhatár:** a játék nem kér korhatár-nyilatkozatot (jóváhagyva, 2026-12-08); a Google-fiók saját korhatár-szabályai érvényesek.
- **Kötöttség:** a közösségi réteg Firebase-specifikus; a szimuláció és a parancsréteg ugyanaz, mint az A változatban, így a szinkronizáció később szerveresre cserélhető.

## 9. Későbbi lehetőségek

- **Két játékos vitája:** egy Cloud Function (fizetős csomag) vitás esetben a naplóból újraszámolhatja az állapotot, és dönthet.
- **Időzített takarítás** (régi szobák, lejárt meghívók, régi DM-ek) Cloud Functionnel.
- **Visszajátszás, megfigyelő mód:** a napló alapján bármikor újra lejátszható egy játék.

## 10. Összevetés és ajánlás

| | A: Colyseus + Supabase | B: Colyseus + Firebase | **C: csak Firebase, közös napló** |
|---|---|---|---|
| Saját szerver | kell | kell | **nincs** |
| Ki számolja a játékot | szerver | szerver | **minden böngésző mindent** |
| Csalás elleni védelem | szerver ellenőriz | szerver ellenőriz | **többségi ellenőrzés (≥ 3 játékos); 2 játékosnál csak jelzés** |
| Távollévő cége | fut a szerveren | fut a szerveren | **fut minden bent lévő böngészőben** |
| Determinizmus kell | nem | nem | **igen** (4.2) |
| Szimuláció átalakítása | `players` | `players` | `players` + determinizmus |
| Becsült munka | 8–12 hét | 8–12 hét | **9–12 hét** |
| Havi fix költség | szerver + szolgáltatás | szerver + szolgáltatás | **kis forgalomnál 0 lehet** |

**Ajánlás:** a C változat jó választás, ha a játék baráti szobákban, 2–4 játékossal megy, és nem akarunk szervert üzemeltetni. A közös napló miatt ugyanolyan hiteles lehet, mint egy szerveres megoldás (legalább 3 játékosnál), a fő kockázata a **determinizmus** – ezt az 1. fázis studyja igazolja vagy cáfolja, mielőtt nagyobb munka indul.

## 11. Nyitott kérdések (C változat)

Nincs nyitott játékszabályi kérdés. A felülettel kapcsolatos javaslatok (seed tartománya, gyors játék szabálya, lobby szabályai, bevétel/perc időablaka, `SZOBA ELHAGYÁSA`, `PLAY` felirat, felhős mentés törlése és kapcsolat nélküli állapota) a [spec/new-game.md](../../spec/new-game.md#nyitott-kérdések) és a [spec/dashboard.md](../../spec/dashboard.md#nyitott-kérdések) nyitott kérdései között vannak. A determinizmust (4.2) az 1. fázis studyja igazolja; ha JavaScriptben nem sikerül, a 4.10 tartalékai (T1, majd T2) jönnek.

**Eldöntve (2026-12-08):** saját CO₂ játékosonként; kiesés és szavazás minden kiesésnél (többség, egyenlőségnél vége, 30 mp után folytatás); rangsor a pillanatnyi pénz szerint, egyenlőségnél a túlélt napok; közös piac; közös időjárás; kezdőhelyek legalább 1000 mezőre (2026-12-08; korábban 3000), saját terület nélkül; sebesség és szünet szavazással, aki nem szavaz, igennel szavaz; a távol lévő cége tovább fut; minden böngésző minden játékost futtat (közös napló, többségi ellenőrzés); két játékosnál a létrehozó állapota érvényes; 2–2-nél a pénzek kisebb mediánjú állapota, pontos egyenlőségnél a létrehozóé – mindkettő „vitatott” jelzéssel; JavaScript marad, egyetlen szimulációs kód, Web Worker a nagy utánszámolásokhoz; tartalékként részleges és teljes Rust/WebAssembly, valamint a teljes szimuláció Web Workerben (4.10); K = 1 mp; a kamera a saját területen indul, a játékoslistáról odaugorhat a többiekhez, a jelölők csak a saját épületeket mutatják; csak Google-belépés; kötelező trágárságszűrő; nincs korhatár; DM-ek 30 napig. **Felület (2026-12-08):** új játék képernyő seeddel, Google-belépéssel a jobb felső sarokban és egyjátékos / többjátékos füllel; a mentések és a `FOLYTATÁS` a főmenüből az `EGYJÁTÉKOS` fülre költöznek; belépve felhős mentés (legfeljebb 10, névvel, külön a helyi kártyáktól); a szoba seedjét a létrehozó állítja; külön lobby; az épület tulajdonosa látszik, másét nem lehet kikapcsolni és lebontani; `RANKING` lap terméklánconkénti épületszámmal és goto ikonnal; kis HUD-játékoslista.
