# Terv: a terepgenerátor beépítése a játékba

> **Állapot:** megvalósítva, 2026-12-18 (a 0–6. lépés kész, a 10. fejezet táblázata szerint; a `develop` ágon). Kimaradt, későbbre: a világítótorony forgó fénye és a járművek árnyékfoltja (4d). Eredetileg: javaslat, 2026-12-16. Ág: `feature/terrain-generation`. A [pályagenerálási terv](./map-generation-plan.md) 7–9. fejezetének (megjelenítés, szimuláció, mentések, többjátékos mód) részletes végrehajtási terve a mai kód felmérése alapján. Két új elem a projekt gazdájának kérésére (2026-12-16): a **látóhatár köde** a tanulmányból (11.) és a **minitérkép** a bal felső sarokban (12.).
>
> **Döntések (a projekt gazdája, 2026-12-17):**
> - **A tanulmány minden funkciója bekerül a játékba:** terep, víz (tenger, tavak, folyók, források), települések, úthálózat hidakkal és alagutakkal, ipari utak, szántóföldek, növényzet, vízparti díszek (stég, világítótorony forgó fénnyel), forgalom (autók, teherautók, repülők, hajók a tengeren, a folyókon és a tavakon), füst, árnyékfoltok. Ami a tanulmányban elkészül, az a játékban is megjelenik.
> - **A játék a Rust/WASM motort futtatja** (`study/terrain-wasm/`, `terrain.wasm`). A JavaScript-generátor (`study/terrain-gen/src/gen/`) a **referencia**, és **tartalékként** a játékba is bekerül (döntés, 2026-12-17): ha a WASM nem tölthető be, az számol. A kettő bitre ugyanazt adja (`npm run check`, `npm run check:browsers`), így egy JS-sel futó játékos sem tér el a többiektől.
>
> **Előfeltétel:** a tanulmány elfogadása ([`map-generation-plan.md` 3.4](./map-generation-plan.md#34-a-tanulmány-elfogadási-feltételei-a-projekt-gazdája-dönti-el)). A köd és a minitérkép ettől függetlenül, előre is bekerülhet (13.).
>
> A **(döntés kell)** jelölésű pontokról a projekt gazdája dönt. Munkaigény: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több.

## 1. Röviden: mi kell hozzá

| Kérdés | Válasz |
|---|---|
| Kell-e **szimulációs** változás? | **Igen, ez a munka nagy része.** A pálya ma a szimuláció része (`sim/settlements.js`, `sim/decor.js`, `sim/industry.js`, `homesFor`, `canPlace`), és mind a terepre épül át (3.). |
| Kell-e **backend** változás? | **Csak szabályváltozás**, szerveroldali logika nem. A szoba-, a nyilvános szoba- és a mentéslista-csomópontban `$other: false` áll, így az új `worldSize` és `mapVersion` mezőt a `database.rules.json` engedélyezi. Ezt a fájlt a Firebase és a Cloudflare-szerver (`game/server/rules.js`) is kiértékeli, ezért egy változtatás mindkettőre érvényes (5.). |
| Kell-e a **szerveren** pályát generálni? | **Nem.** A pálya a seedből, a méretből és a pályaváltozatból minden kliensen bitre azonosan jön létre (a tanulmány generátora determinisztikus, a JS és a Rust ugyanazt adja). A szerver ma is csak parancsokat, hash-eket és ellenőrzőpontokat tárol. |
| Mi lassú? | Az úthálózat előre számolása a játéktérre: közepes méretnél kb. 4 s a Rust/WASM motorral, 4 workerrel (a JS-referenciával 7–8 s), Chromebookon ennek többszöröse. Ezért a pálya **betöltéskor, workerekben** készül, és a gépen gyorsítótárba kerül (4.). |

## 2. Kiindulópont (a felmérés)

**Tanulmány** (`study/terrain-gen/`, `study/terrain-wasm/`):
- `src/gen/` (~3 700 sor): tiszta, determinisztikus generátor a játék szabályai szerint (`detmath`): terep (`terrain.js`), folyók, tavak, települések és úthálózat terep-A*-gal, hidak, alagutak, ipari utak, szántóföldek, növényzet-osztályok (`vegAt`), építési próba (`buildProbe.js`), világméret.
- Rust/WASM motor (`terrain.wasm`, 337 KB), ugyanazokkal a bitekkel, ~1,5–2× gyorsabb; az `npm run check` minden futáskor összeveti a kettőt.
- Megjelenítés: quadtree-terepháló workerben (`meshBuild.js`, `view3d.js`), útelemek a terephez hajlítva, hidak, alagútszájak, növényzet 56 változattal és LOD-dal (`vegLayer.js`), forgalom (`trafficLayer.js`), füst, 2D-térkép csempékből (`map2d.js`, `mapTile.js`).
- A játék konfigurációi már közösek: `game/src/config/mapgen.js` (a tanulmány MENTÉS gombja írja) és `game/src/config/worldSizes.js`.

**Játék** (`game/src/`):
- `sim/simulation.js` (641 sor): `homesFor(seed, n)` a `BALANCE.homeSpacing` szerint; `SettlementMap` régiónként, lustán; `DecorMap` a díszítő foltokkal; `IndustryRoads` az ipari utakhoz; `cleared`: a beépített díszítések azonosítói a mentésben.
- `world/World.js`: vízszintes talajsík a kamera alatt; `SettlementLayer`, `DecorLayer`, `TrafficLayer`, `AirTrafficLayer` a `renderDistance`-en belül.
- **Köd** (`world/Atmosphere.js`): `FogExp2`, alapsűrűség `0,3 / R`. A látótávolság szélén ez csak kb. 9%-os takarás, ezért a világ ott **élesen elvágva** ér véget.
- **Többjátékos mód:** lockstep, a szerver csak tárol. A szoba `meta` csomópontja: `seed`, `state`, `startAt` (legfeljebb 15 mp-cel előre), `maxPlayers` stb.; ellenőrzőpont-állapot legfeljebb 250 000 karakter.

## 3. Szimuláció (`game/src/sim/`) (L)

1. **A motor: Rust/WASM, JS-tartalékkal** (döntés, 2026-12-17). A játékba a `terrain.wasm` és az illesztője (a tanulmány `src/gen/wasm.js`-e), valamint a JS-generátor kerül, a `game/src/sim/terrain/v2/` alá; a Rust forrása a `study/terrain-wasm/` marad, a JS-generátor egyetlen példánya a játékban lesz, a tanulmány onnan importálja.
   - A WASM az alapértelmezett; ha nem tölthető be (régi böngésző, letiltott WASM), a JS számol, figyelmeztetés nélkül, csak lassabban. Az `npm run check` és az `npm run check:browsers` (Node, Chrome, Edge, Firefox; 100 seed) bitre összeveti a kettőt, így a generátor szabálya (csak `+ − × /`, `floor`, `sqrt`, egész műveletek) mindkettőre érvényes.
   - A szimuláció tesztjei (`simulate`, `determinism`) Node-ban ugyanazt a `.wasm`-ot töltik be.
   - A `homesFor(seed, n, worldSize)` a játékban marad; a Rust-motor ugyanazt a képletet használja, a `check` összeveti őket.
2. **`Terrain` réteg:** egy osztály a szimuláció és a világ számára: `levelAt`, `heightAt`, `cellSlope`, `waterAt`, `cliffAt`, `biomeAt`, `vegAt`, `roadAt` (fajtával és saját szinttel), `settlementAt`, `fieldAt`, `inPlayArea`.
3. **A régi pályarétegek cseréje:**
   - `SettlementMap` → a generátor települései és úthálózata (a játéktérre egyszer, előre, 4.);
   - `DecorMap` → `vegAt` (a szimuláció csak a cella osztályát ismeri, a fák helye megjelenítés);
   - `IndustryRoads` → a tanulmány `industry.js`-e (terep-A*, a régi utak sosem mozdulnak).
4. **Építés** (`company.js`): a `canPlace` tiltja a vizet, a sziklát, a szántóföldet, a játéktéren kívüli helyet és a tiltási határ fölötti szintkülönbséget; a földmunka ára és CO₂-ja a `buildProbe.js` szerint (4 $ és 0,05 pont egységenként). Ezek az építési parancs következményei, így a napló visszajátszása ugyanazt adja.
5. **Állapot és mentés:**
   - új mezők: `mapVersion: 2`, `worldSize`;
   - a `cleared` (díszítés-azonosítók) helyett a beépített **növényzeti cellák** halmaza, mert a díszítő foltok megszűnnek;
   - a szintbe hozott alapok listája (helyük, méretük, szintjük) a mentés része, mert a bontás után is megmaradnak ([spec](../../spec/buildings-and-tech-tree.md#terep)); a többjátékos naplóból ugyanez jön ki, mert az építési parancs következménye;
   - a `SAVE_VERSION` nő; a `mapVersion` nélküli (sík pályás) mentés érthető üzenettel elutasítva, a listában „régi pálya” jelöléssel.
6. **Pályaváltozatok:** a `gen/v2/` a kiadás után nem változhat. Ami más pályát ad, az `gen/v3/` lesz, `mapVersion: 3`-mal ([map-generation-plan 8.](./map-generation-plan.md#8-3-lépés-szimuláció-mentések-többjátékos-mód-a-tanulmány-jóváhagyása-után)).
7. **Tesztek:**
   - `determinism`: a `sim/terrain/` szabályellenőrzése, és rögzített seedek pálya-hash-e (szintek, víz, utak) mindkét motorral;
   - `simulate`: a tanulmány `check.mjs` szabályai (kezdőhelyek, utak emelkedője, semmi vízen); a gyorsaság miatt `tiny` mérettel;
   - **új:** az úthálózat ugyanaz 1, 2 és 4 workerrel, és közös várólistával meg nélküle is. A szimuláció ettől függ, ezért ezt ellenőrizni kell, nem elég feltételezni.

## 4. A pálya előkészítése és a betöltés (M)

- A szintek, a települések és az úthálózat a játéktérre **a játék indulása előtt** készülnek, workerekben (a tanulmány `routeWorker.js`-e és `workerPool.js`-e), folyamatjelzővel a betöltőképernyőn.
- **Motor:** Rust/WASM, JS-tartalékkal (3.1); a workerek ugyanazt használják, mint az oldal.
- **Gyorsítótár:** a kész pálya (szintblokkok, utak, települések) az IndexedDB-be kerül, kulcsa `seed + worldSize + mapVersion`, így egy mentés újratöltése vagy egy újracsatlakozás azonnali. A gyorsítótár csak gyorsít; ha hiányzik vagy sérült, a pálya újra elkészül.
- **Közös várólista (`SharedArrayBuffer`)** csak akkor, ha az oldal elszigetelt (COOP/COEP). A CrazyGames iframe-jében és a GitHub Pages-en ez nem biztos, ezért ott a workerek régiónként osztoznak (a tanulmányban ez a `?noshare`-rel azonos út, kb. 1,5× lassabb).
- **Többjátékos mód:** a pálya már **a lobbyban** elkészül, amint a seed és a méret ismert (ha a létrehozó változtat rajtuk, újrakezdődik). A játékos „kész” jelzése addig nem kapcsolható be, így az indításkor (`startAt`, legfeljebb 15 mp) mindenkinél kész a pálya.
- **(döntés kell)** Elfogadható-e Chromebookon a `large` méret betöltési ideje (becslés: 30–60 s)? Ha nem: a `large` csak asztali gépen választható, vagy a régiók a kezdőhelyektől kifelé, menet közben készülnek.
- **Mérés (2026-12-18), Chrome headless, 4× lassított CPU (8 mag), üres gyorsítótár, seed 4242:** a pálya előkészítése `tiny` 5,5 s, `medium` 8,5 s, `large` 21,6 s (lassítás nélkül a `medium` 6 s). Egy 2–4 magos Chromebookon a kevesebb route worker miatt a `large` becsülten 30–45 s. A döntés: a `large` mindenhol választható (a projekt alapértelmezése); a második indítás a gyorsítótárból azonnali.

## 5. Backend: szabályok, mindkét szerverre (S)

A szerveroldali kód nem változik: a Cloudflare-szerver ugyanazt a `database.rules.json`-t tölti be. A `develop` telepítése a szabályokat a játék előtt viszi ki a Firebase-be, a `main` a Worker új változatával a Cloudflare-re.

| Csomópont | Változás |
|---|---|
| `rooms/$room/meta` | új mezők: `worldSize` (`tiny` / `small` / `medium` / `large`, a lobbyban változtatható, mint a seed), `mapVersion` (egész szám, létrehozáskor kötelező, utána nem változik) |
| `publicRooms/$room` | `worldSize` (a szobalistában látszik), `mapVersion` |
| `rooms/$room/players/$uid` | belépéskor `mapVersion`, amely egyezik a szobáéval; így **régi kliens nem léphet be új szobába**, és fordítva sem |
| `saves/$uid/$id` (a mentéslista) | `mapVersion`, `worldSize` (opcionális: a régi bejegyzéseknél hiányzik, ebből látszik a „régi pálya” jelölés a mentés letöltése nélkül) |
| ellenőrzőpontok | a 250 000 karakteres határ elég: a mentés a terep miatt alig nő (3.5) |

- Tesztek: `npm run nettest` mindkét backenddel (Firebase-emulátor, `dev:cf`), plusz egy próba: egy régi kliens (mező nélkül) nem lép be új szobába.
- **Sorrend:** a szabályok előbb mennek ki, mint az új kliens. Az új mezők opcionálisak, amíg az új kliens ki nem megy; utána kötelezők (második szabályváltozás).
- **Kész (2026-12-17):** a szabályok a fenti mezőkkel. Egy második szabályváltozás nem kell: a szoba `mapVersion`-je kötelezővé teszi a játékosok `mapVersion`-jét, így régi kliens nem léphet be új szobába, a régi (mező nélküli) szobák pedig a régi klienseké maradnak; az új kliens nem lép be ezekbe, és a listában sem mutatja őket. A `ready` értéke `"seed:worldSize"` (régi szobában szám, a seed), így a méret változása is visszavonja a KÉSZ-t. A pálya a lobbyban készül (`LobbyScene.prepare`), a KÉSZ és az INDÍTÁS addig nem aktív. A méretet a szoba létrehozásakor lehet választani (6. lépés), a lobbyban a seeddel együtt rögzített (a projekt gazdájának 2026-12-11-es döntése a seedről); a `setWorldSize` és a szabályok a seedhez hasonlóan megengedik a változtatást. Tesztek: `nettest` Firebase-emulátoron (219 ok; a 3 slot-ellenőrzés a már futó emulátor maradék szobái miatt a változtatás nélkül is elbukik) és `nettest:cf` (230 ok, mind átment), `rulestest` (mind átment).

## 6. Megjelenítés (`game/src/world/`) (L)

- **Terepháló:** a vízszintes sík helyett a tanulmány quadtree-je (`meshBuild.js` workerben, `view3d.js` csomópontjai), a havazás (`snow.js`) és a köd (11.) a shaderben.
- **Víz:** tenger, tavak, folyószalag, part.
- **Utak:** a `road-*` elemek a terephez hajlítva; hidak (gerenda, rácsos, függő), alagútszájak; a forgalom (`TrafficLayer`) követi az út szintjét, alagútban rejtve.
- **Települések** a szintbe hozott alapjukon, **árnyékfolt épületenként** (`buildingBlobs`, [map-generation-plan 7.](./map-generation-plan.md#7-2-lépés-megjelenítés-az-éles-játékban-a-tanulmány-jóváhagyása-után)).
- **Növényzet:** `vegLayer.js` (56 változat, LOD, virágos rétek); a mai `DecorLayer` és a díszítő foltmodellek kikerülnek.
- **Kamera és kijelölés:** a `CameraRig` a terep fölött marad és a játéktéren belül; a kijelölés és az építési előnézet a terepet metszi; az előnézet mutatja az alapszintet, a földmunkát és az árát.
- **Épületek, járművek, repülők** a terep magasságán; a talaj a talp alatt szintbe hozva (`flattenPads`).
- **Csomagméret:** a növényzet GLB-i és a WASM növelik a CG-csomagot (ma 21,6 MB, a határ 50 MB). A növényzet a betöltés után, lustán töltődhet.

- **Vízparti díszek és hajók** ([`done/map-water-decor-plan.md`](./map-water-decor-plan.md)): a stég és a világítótorony a növényzet szórásával kerül a partra; a világítótorony forgó fénye éjjel látszik (a napszakok bevezetésével, [`lighting-shadows-particles.md`](../../spec/lighting-shadows-particles.md)); a hajók a forgalom részeként a tengeren, a folyókon és a tavakon (a tanulmány `trafficLayer.js`-e). Ezek csak a megjelenítés részei, a szimulációban nincsenek.

## 7. Felület (S–M)

- **Új játék képernyő és lobby:** világméret-választó (`TINY` / `SMALL` / `MEDIUM` / `LARGE`) a seed mellett; a szobalistában a méret is látszik.
- **Betöltőképernyő** folyamatjelzővel (4.).
- **Építés:** a hibaüzenetek új okai (víz, szikla, szántóföld, túl meredek, a játéktéren kívül), a földmunka ára az építési panelen.
- **Mentéslista:** „régi pálya, nem tölthető be” jelölés, törölhető.
- **Minitérkép** (12.).
- Minden szöveg az `src/i18n/` alatt, angolul és magyarul.

## 8. Spec (S)

Átírandó: [`buildings-and-tech-tree.md#pálya`](../../spec/buildings-and-tech-tree.md#pálya) (a terep, a víz, az utak, a növényzet, a világméret, az építés lejtőn), [`new-game.md`](../../spec/new-game.md) (méretválasztó), [`multiplayer.md`](../../spec/multiplayer.md) (méret a szobában, pályaváltozat, betöltés a lobbyban), [`lighting-shadows-particles.md`](../../spec/lighting-shadows-particles.md) (a látóhatár köde), [`main-menu.md`](../../spec/main-menu.md) (régi mentések), és új szakasz a minitérképnek a HUD specjében.

## 9. Kockázatok

| Kockázat | Kezelés |
|---|---|
| Az úthálózat függ a workerek számától vagy sorrendjétől → többjátékos szétcsúszás | új teszt (3.7); a napi hash-ek a pálya-hash-t is tartalmazzák |
| Lassú betöltés gyenge gépen | gyorsítótár, előkészítés a lobbyban, a `large` korlátozása (4.) |
| A Rust és a JS eltér egy seeden (egy JS-tartalékkal futó játékos szétcsúszna) | a `check`, a `check:browsers` és a `determinism` rögzített seedjei jelzik, ha a kettő szétválik; ez kiadást blokkoló hiba |
| Régi kliens új szobában | szabály: belépéskor egyező `mapVersion` (5.) |
| Csomagméret és memória (Chromebook, 4 GB) | lusta növényzet, LOD, a látótávolság alapértéke mobilon és gyenge gépen kisebb |

## 10. Végrehajtás

| Lépés | Tartalom | Igény |
|---|---|---|
| 0 | köd és minitérkép a mai pályán (11–12.), a terep nélkül is hasznosak | M |
| 1 | a WASM-motor, az illesztője és a JS-tartalék a játékba (`sim/terrain/v2/`), a tanulmány innen importál; `determinism`, `check`, `check:browsers` zöld. **Kész (2026-12-17):** a generátor és a `terrain.wasm` a `game/src/sim/terrain/v2/` alatt (egy példány), a hangolás egyetlen forrása a `game/src/config/mapgen.js`; a `determinism` a mappát is ellenőrzi, és rögzített seedeken (1, 2, 4242; `tiny`, `medium`) összeveti a JS-t és a WASM-ot | M |
| 2 | `Terrain` réteg, előkészítés workerekben, gyorsítótár, betöltőképernyő (3.2, 4.). **Kész (2026-12-17):** `sim/terrain/Terrain.js` (a cellás felület), `sim/terrain/map.js` (útvonalazás, a linkek exportja és **id-sorrendű** visszarakása: egy közös útcella szintje az elsőként lerakott útét kapja, ezért a workerek érkezési sorrendje nem számíthat), `src/map/` (WASM vagy JS-tartalék, 1–4 route worker, IndexedDB-gyorsítótár), `MapLoadScene` minden játékindítás előtt. A `determinism` ellenőrzi: 1, 2, 4 worker, közös várólistával és nélküle, a gyorsítótár formája és a JS = WASM ugyanazt a pálya-hash-t adja. Böngészőben (Chrome, 8 mag, elszigetelés nélkül) a `medium` pálya 5 s, a memóriából 0,3 s, az IndexedDB-ből 0,6 s; a hash egyezik a Node-éval | M |
| 3 | szimuláció: települések, utak, növényzet-osztályok, építés lejtőn, `mapVersion`, mentések (3.3–3.6). **Kész (2026-12-17):** a `Simulation` a `Terrain`-en fut (`sim/terrain/provider.js`: a böngészőben az előkészített pálya, Node-ban `scripts/terrainNode.js`; a szabály- és gazdaságtesztek egy sík, üres pályán, `flatTerrain.js`). Az építés tiltott vízen, sziklafalon, szántón, településen, úton, sűrű erdőben és a játéktéren kívül; a földmunka (`ground.js`: 4 $ és 0,05 CO₂ egységenként, rá a napi szén-díj) a pad-del együtt mentésbe kerül, a bontás után is megmarad; a növényzeti bírság egyszeri (`cleared`). Az ipari utak cellánként legfeljebb egy szintet lépnek, és a település saját útkapujára is csatlakozhatnak (ha a település szigeten van). `SAVE_VERSION` 3, `mapVersion` 2; a sík pálya mentései `oldMap` kóddal, lefordított üzenettel nem tölthetők be. A régi sík-pálya rétegek (`settlements.js`, `decor.js` és a `world/` rétegei) a 4. lépésig maradnak, de nem futnak. A `simulate` terep-szakasza a `tiny` pályán ellenőrzi a szabályokat; a `determinism` botja is ezen játszik (új hash-ek: 174cc65cf98472 és 1ae97c268a9542, a `multiplayer-ledger` tanulmányban is) | L |
| 4 | megjelenítés: terep, víz, utak, hidak, növényzet, kamera, kijelölés (6.). **4a kész (2026-12-17):** `world/terrain/TerrainSurface.js` (a tanulmány quadtree-je, a csomópontok a játék saját `meshWorker`-ében, a telepített linkekből; tenger, tavak, folyók, források), az épületek, az előnézet és a tulajdonoskeret a talp alapszintjén, a talaj a talp alatt szintbe hozva (`state.pads` → `flattenPads`), a kijelölés a terepet metszi, a kamera célpontja a terepen és a játéktéren belül marad, és a saját kezdőhely fölött indul. A `meshBuild`, `mapTile`, `colors`, `modelFit` egy példányban a `game/src/world/terrain/` alatt (a tanulmány onnan importál). A látóhatár köde (11.) is kész: `Atmosphere.js` `HorizonFog`. **4b kész:** `world/terrain/SettlementLayer.js` (a települések a szintbe hozott alapjukon, az úthálózat a terephez hajlított elemekkel, gerenda-, rácsos és függőhidak, alagútszájak; a tanulmány `settlementLayer.js`-e ezt bővíti a saját útkereső workereivel), az ipari utak a települések útjaival összefésülve rajzolódnak (a csatlakozásnál a megfelelő elem), és a mesh workerek a talajt hozzájuk is bevágják; `MapModels.js`: a települések kéményfüstje a látótávolságon belül, árnyéka (MEDIUM) vagy épületenkénti árnyékfoltja (LOW). **4c kész:** `world/terrain/VegLayer.js` (a tanulmányból áthelyezve: 56 változat, LOD-sávok, lombkorona-csempék, virágszőnyeg, szántók, télen lombtalan fák); a növényzet a játékban egy csak a rajzé épület-nyilvántartást olvas (az épületek, a `cleared` téglalapok és az ipari utak a padkájukkal), így a szimuláció növényzeti osztályai (`vegAt`) nem függnek a rajztól; a minőség a látótávolsághoz igazodik (NEAR → low, MEDIUM → medium, FAR → high). **4d kész:** `world/terrain/MapTraffic.js` (a tanulmány forgalma: autók és buszok a települések között, teherautók az ipari épületek útkapuinál az ipari és a települési utakon, repülők a terep és a települések fölött, hajók a tengeren, a folyókon és a tavakon; a kipufogók és a kémények füstje), a sík pálya `AirTrafficLayer`-e helyett; a hang a `world.planes`-t hallja. A tanulmány Vite-konfigja egyetlen three.js-t használ (`resolve.dedupe`), a `game/src/world/terrain/` moduljaival együtt. **Még hátra:** a világítótorony forgó fénye (a napszakokkal jön), a járművek árnyékfoltja, és a háromszögszám mérése (a sűrű erdő a kezdőhely körül 2 M fölött, MEDIUM-on): a 6. lépés teljesítménymérése. **4e kész, a 4. lépés kész:** a sík pálya rétegei (`DecorLayer`, a régi `SettlementLayer` és `TrafficLayer`, `AirTrafficLayer`, `fleet.js`, a rácsos talajsík) és a szimuláció régi térképe (`sim/settlements.js`, `sim/decor.js`, `HOME_GAP`, `BALANCE.homeSpacing`) kikerültek; a véletlenszám-generátor (`rng`) a `v2/noise.js`-é (ugyanaz a függvény, a hash-ek nem változtak) | L |
| 5 | szabályok és többjátékos mód: méret a lobbyban, előkészítés a lobbyban, `nettest` (5., 4.). **Kész (2026-12-17):** lásd az 5. szakasz végét | M |
| 6 | felület, spec, teljesítménymérés Chromebook-szinten, `uishots` (7–8.). **6d–6f kész (2026-12-18):** minitérkép (12.), spec (8.), teljesítmény: 4× lassított CPU-n a képkocka a forgalom miatt volt lassú (270 rajzhívás, 26 fps); az üres járműflották már nem rajzolódnak, egy modell átlátszatlan, textúra nélküli részei egy geometriába olvadnak (a színük csúcsszín): 149 rajzhívás, 40 fps (lassítás nélkül 57–60). **A 6. lépés kész, a terep-integráció kész.** **6a–6c kész (2026-12-17):** pályaméret-gomb a seed mellett (egy kattintás a következő méret; mindkét fülön, 800×400-ban is elfér), a méret a szobalistában és a lobbyban; a régi pálya mentései megjelölve („RÉGI PÁLYA: NEM TÖLTHETŐ BE”, a FOLYTATÁS nem aktív, felülírható / törölhető); az elhelyezési sorban a földmunka ára a napi szén-díjjal | M |

Minden lépés után `typecheck`, `simulate`, `determinism`, `build`; az 5. lépéstől `nettest` is.

## 11. A látóhatár köde (a tanulmányból) (S)

**Kész (2026-12-17):** `world/Atmosphere.js` `HorizonFog`: a látóhatár lineáris köde 0,55·R-től R-ig és a kibocsátási köd (exponenciális) együtt; a pixel takarása a kettő közül a nagyobb, a köd színe az ég felé húz. (A döntés: 55%, mint a tanulmányban.)

**Most:** a `FogExp2` alapsűrűsége (`0,3 / R`) a látótávolság szélén csak kb. 9%-ot takar, így ott a terep, a települések és a fák **élesen** érnek véget.

**A tanulmányban:** lineáris köd a látótávolság 55%-ától a 100%-áig (`THREE.Fog(SKY, 0,55·R, R)`): a világ a szél felé fokozatosan beleolvad az égbe, és a széle nem látszik.

**Javaslat:**
- **Két köd együtt:** a látóhatár lineáris köde (0,55·R → R, mindig) és a mai kibocsátási köd (`FogExp2`, a szennyezéstől függő sűrűséggel). A pixel takarása a kettő közül a nagyobb; a szín a kibocsátási köd színe (tiszta időben az ég). A Three.js jelenetenként egy ködöt ismer, ezért ez egy kis shader-kiegészítés (`fog_fragment` csere az anyagokon, a `snow.js` mintájára).
- A háttér és az ég színe a köd színével egyezik, így a horizonton nincs vonal.
- A tárgyak (települések, fák, forgalom) a látótávolság szélén már teljesen a ködben vannak, így a megjelenésük sem villan.
- A kibocsátási köd szabályai ([`lighting-shadows-particles.md`](../../spec/lighting-shadows-particles.md)) nem változnak: teljes ködnél a kamera célpontja legalább 70%-ban látható marad.
- **(döntés kell)** A köd kezdete a látótávolság 55%-a (mint a tanulmányban), vagy hosszabb tiszta sáv (pl. 65%)?

## 12. Minitérkép a bal felső sarokban (M)

**A tanulmányban:** HTML `<canvas>` a lap fölött, DOM-gombokkal (kicsinyítés, nagyítás, nagy térkép, összecsukás). **A játékban** ehelyett **Phaser-vásznon** rajzolódik, mint a felület többi része (`Ui`, `HudScene`); DOM-elem nem lesz.

**Elrendezés:**
- A HUD felső sávja alatt, a bal szélen; összecsukható, mint a többjátékos játékoslista (fejléc `▾` / `▸` gombbal, `session.minimapOpen`, a beállításokban megjegyezve).
- Mérete a felületi skálához igazodik: 180–240 logikai px, kis ablakban (800×400) is elfér a HUD és az építési panel mellett; az `uishots` ellenőrzi.
- Többjátékos módban a játékoslista a jobb oldalon marad, a kettő nem fedi egymást.

**Tartalom:**
- a mai pályán: rét, erdők és tavak (a `DecorMap`-ből), települések, utak, a kezdőhelyek a játékosok színeivel, a saját épületek; a terep után: tájegység-színek, domborzati árnyékolás, víz, folyók (a tanulmány `mapTile.js`-éből);
- a kamera látómezeje (trapéz) és iránya;
- kattintásra a kamera odaugrik; húzással mozgatható a kamera; a görgő nagyít.

**Megvalósítás:**
- A térkép csempéi workerben készülnek (a tanulmány `mapTile.js`-e), a Phaser egy `CanvasTexture`-be rajzolja őket. A keret, a gombok és a jelölők a `Ui`-val készülnek, egy saját maszk mögött.
- A csempék gyorsítótárban maradnak, a mozgatáskor csak a hiányzók készülnek el; a képkockaidőt a térkép nem rontja (néhány csempe képkockánként).
- A térkép megjelenítés; a szimulációt nem érinti.
- **(döntés kell)** Legyen-e a minitérképen nagyítás és a tanulmány „nagy térkép” nézete (a dashboardon egy TÉRKÉP lap), vagy elég egy rögzített lépték (a játéktér egésze)?
- **Kész (2026-12-17), rögzített léptékkel** (a projekt alapértelmezett döntése): `ui/Minimap.js`. A játéktér egésze egy 256 px-es képen (a hosszabb oldal mentén), a csempéket a nézet mesh workerei számolják (`TerrainSurface.tile`, `mapTile.js`), rájuk egyszer az utak és a települések; fölötte képkockánként a kezdőhelyek a játékosok színeivel, a saját épületek és a kamera látómezeje (a képernyő sarkainak talppontjai, a dobozra vágva: a WebGL-es Phaser 4 nem maszkol `Graphics`-t). Kattintás és húzás: a kamera odaugrik. A HUD sávja alatt bal oldalt, 160–240 px, összecsukható (a `minimap` beállítás megmarad); 800×400-ban is elfér (`uishots`). Az `uishots` HUD-képe most a `MapLoad`-on át indul (a 3. lépés óta a játék csak előkészített pályán indul).

## 13. Sorrend és függés

- A **köd** (11.) és a **minitérkép** (12.) a mai, sík pályán is bevezethető, a terep elfogadása előtt. A minitérkép csempéi ekkor a mai pályából készülnek, a terep után a tanulmány csempéiből; a felület és a vezérlés ugyanaz marad.
- A terep beépítése (1–6. lépés) a tanulmány elfogadása után kezdődik.
- **(döntés kell)** Induljon-e a 0. lépés (köd és minitérkép) most, a tanulmány elfogadása előtt?
