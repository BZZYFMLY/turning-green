# Technológiai stack

> **Állapot:** a három alaptechnológia (**Three.js, Phaser, Vite**) a projekt kért stackje. A [jóváhagyott döntések](#jóváhagyott-döntések) kötelezők. Minden **(javaslat)** jelölésű rész még nincs jóváhagyva. A verzió-, licenc- és karbantartottsági adatok 2026-12-05-i lekérdezésből származnak (npm registry, GitHub API). A munkaigény becslés, kipróbálás nélkül.

Kapcsolódó specek: [Menürendszer](./ui_menu-sys.md) · [Főmenü](./main-menu.md) · [Irányítópult](./dashboard.md) · [Pause menü](./pause-menu.md) · [Zene és hangeffektek](./sfx.md) · [Fény, árnyék és részecskék](./lighting-shadows-particles.md) · [Játékmeneti dilemma](./game-dilemma.md) · [Épületek és tech tree](./buildings-and-tech-tree.md) · [Többjátékos mód](./multiplayer.md) · [CrazyGames-csomag](./crazygames.md)

## Jóváhagyott döntések

| Téma | Döntés |
|---|---|
| Phaser verzió | **Phaser 4** |
| Programnyelv | **sima JavaScript**, TypeScript nélkül |
| Játékelemek | **minden játékelem saját objektum** |
| Képernyők | **minden képernyő külön Phaser scene** |
| Célgép | asztali számítógép; a játék **GPU nélküli (dedikált videokártya nélküli, integrált grafikás) gépeken is fusson jól**, de nem csak azokra készül |
| Grafikai igény | a füst és a részecskék igénye a menüben [csúszkán állítható](./pause-menu.md#füst-és-részecskék): `OFF` 0 / `LOW` 500 / `MEDIUM` 1500 (alap) / `HIGH` 3000 / `ULTRA` 4000 részecske |
| Árnyék | a menüben [külön állítható](./pause-menu.md#árnyékok) |
| Füst és részecskék | **kötelező alapfunkció**, alapból bekapcsolva (`MEDIUM`, gyenge gépen `LOW`); a játékos `OFF`-ra állíthatja |
| Gyenge gép | grafikus gyorsítás nélkül (szoftveres rajzolás) a játék [`LOW` részecskével, árnyék nélkül indul](./pause-menu.md#gyenge-gépek) |
| Képfrissítés | legalább 30 kép/mp |
| `BUILD` kártyák | [élő 3D modellek](./dashboard.md#élő-3d-modell-a-kártyán), canvasra rajzolva |
| Canvasok | több canvas megengedett, ha mindegyik szándékos és egyértelmű gazdája van |
| Telepítés | **Kettős deploy (2026-12-16, [terv](../plans/done/dual-deploy-plan.md)):** a `develop` ágra érkező push (merge is) a Firebase-buildet teszi ki a GitHub Pagesre, a Firebase-szabályokkal (`deploy-pages.yml`); a `main` ágra érkező a Cloudflare-szervert (`deploy-cloudflare.yml`), és utána elkészíti a CrazyGames-csomagot (`npm run build:cg`, artefakt: `turning-green-crazygames`). Minden pushra mindkét backend tesztje lefut (`ci.yml`). A `study/all-assets/` projekt nem lesz publikálva |
| Ablak | a játék mindig kitölti a teljes böngészőablakot; külön felbontásbeállítás nincs |
| Mérés | 30 kép/mp 1080p-n, 50 épülettel, átlagos integrált grafikás laptopon |
| Böngészők | friss Chrome, Edge és Firefox |
| Mobil | lesz érintéses vezérlés, külön terv szerint ([`plans/mobile-plan.md`](../plans/mobile-plan.md)); addig mobilon csak egy tájékoztató képernyő jelenik meg, lásd [Főmenü](./main-menu.md#mobil-eszközök). A CrazyGames-en a játék addig „desktop only” ([CrazyGames-csomag](./crazygames.md)) |
| Többjátékos háttér | **Két változat, ugyanazzal a kliens- és szabálykóddal (2026-12-16):** (1) **Firebase** (webes build, GitHub Pages): Authentication Google-belépéssel és vendégként (névtelen belépés), Realtime Database; (2) **Cloudflare** (CrazyGames-csomag): egy Worker és egyetlen World Durable Object (`game/server/`), amely ugyanazt az adatfát tárolja, és minden olvasást és írást ugyanazzal a `database.rules.json`-nal ellenőriz (`game/server/rules.js`); a kliens a `firebase/database` általa használt részét WebSocketen kapja (`game/src/net/cf/`). Azonosítás: CrazyGames-fiók (RS256-token, `CG_GAME_ID`-ellenőrzés) vagy a szerver vendégtokenje. Élesben a Worker csak backend (`/api/*`, `/db`). Buildek: `npm run build` (Firebase), `npm run build:cf` és `npm run dev:cf` (Cloudflare), `npm run build:cg` (CrazyGames-csomag). Mindkét build csak a saját backendjének kódját tartalmazza. A Firebase-változatban belépve az egyjátékos mentések is a fiókba kerülhetnek ([felhős mentések](./new-game.md#felhős-mentések-belépve)). Az egyjátékos mód Firebase nélkül, statikusan működik tovább. A Firebase SDK külön, lusta chunk: csak a `TÖBBJÁTÉKOS` fül tölti be. Projekt: `turning-green-game` (Realtime Database: `europe-west1`); helyi fejlesztés a Firebase-emulátorral (`npm run mp`, [helyi tesztelés](./multiplayer.md#helyi-tesztelés)). Részletek: [Többjátékos mód](./multiplayer.md), [C terv](../plans/done/multiplayer-plan-firebase-only.md) |
| Determinizmus | a szimuláció (`src/sim/`, `src/config/`) nem használ böngészőfüggő matematikát (`Math.log/exp/pow/sin/hypot…`, `**`), órát és `Math.random`-ot; helyettük `src/sim/detmath.js`. A `npm run determinism` ellenőrzi, a deploy workflow is futtatja |

## Jelenlegi állapot

- A `game/` első játszható verziója elkészült (2026-12-05): `phaser ^4.2.1`, `three ^0.187.0`, `vite ^8.4.1`; leírás és a megvalósítási döntések: [`game/README.md`](../game/README.md), állapot: [implementációs terv](../plans/done/implementation-plan.md#10-megvalósítás-állapota-2026-12-05).
- A `.github/workflows/deploy-pages.yml` a `game/` projektet építi és `game/dist`-et teszi ki.
- Architektúra-refaktor (2026-12-05): a játékmenet a `GameSession`-ön keresztül megy a scene-ek között (nincs globális `sim`/`world`), a `World` három részre bontva, a build a GLB-ket meshopt-tal tömöríti (16,3 MB → 5,1 MB, a forrás GLB-k változatlanok), a Phaser és a Three.js külön chunk, a zene a betöltőképernyő után töltődik. Második review (2026-12-05, [`plans/done/architecture-review.md`](../plans/done/architecture-review.md)): a világ renderer-e is az oldal teljes élettartamára szól (játékmenetenkénti új WebGL-kontextus ~16 menet után a Phaser felület elvesztéséhez vezetett), a deploy előtt lefut a `simulate` és a `typecheck`, a `@types/three` fejlesztői függőség lett. A 9. javaslat (GLB tömörítés) így build-időben megvalósult, a `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions` és `meshoptimizer` fejlesztői függőségként; a típusellenőrzés (`npm run typecheck`) JSDoc-ra és a TypeScript fordítóra épül, a játék sima JavaScript marad. Részletek: [`game/README.md`](../game/README.md).
- A `study/` projektek a `three ^0.187.0`, `vite ^8.4.0` és (ahol van Phaser) `phaser ^3.90.0` verziókat adják meg.
- Elkészült eszközök: GLB modellek (`assets/models/`, 46 MB a forrásfájlokkal együtt), zene és hangeffektek (`assets/music/`, `assets/sfx/`), ikonok (`assets/icons/`).

### Modellek tömörítése

- **Jóváhagyva (2026-12-07):** a modelleket a webes letöltéshez a build tömöríti (`game/scripts/compressGlb.js`); a forrás GLB-k az `assets/models/` alatt változatlanok. A lépések:
  1. a textúra nélküli anyagú primitívekről lekerülnek a textúrakoordináták (`TEXCOORD_*`): minden modell sima színes, a Blender-export UV-jait semmi nem olvassa, és a tömörített méret kb. felét adták;
  2. a nem használt adatok törlődnek, de minden csomópont (a `Smoke_*`, `RoadPort_*` és `Streets` jelölők) és attribútum megmarad;
  3. meshopt `high` szint: kvantált pozíció (14 bit; 2026-12-14 óta nem, lásd lent), a normálok 8 bites oktaéderes szűrővel, `EXT_meshopt_compression`.
- Eredmény (2026-12-07): az összes GLB a buildben 16,8 MB → 8,2 MB; például a `city-300-a` 2,3 MB → 0,96 MB, a `forest-200` 2,3 MB → 0,97 MB. Mind az 54 modellnél ellenőrizve, hogy a név szerinti csomópontok az extrákkal, az animációk, a háromszögszám és az anyagok megegyeznek a forrással.
- **Módosítva (2026-12-14, a projekt gazdájának döntése):** a forrás GLB-k is tömörítve vannak tárolva az `assets/models/` alatt, ugyanezekkel a lépésekkel (`game/scripts/compressModels.mjs`; a `set_new_asset.py` minden Blender-export után lefuttatja a modellre). A repóban az összes GLB 64,7 MB → 18,6 MB. A build a már tömörített fájlt nem tömöríti újra. Minden betöltő (a játék, a tanulmányok, a `footprints.js`) `MeshoptDecoder`-t használ. A Blender-forrás a `.blend` marad.
  - **A pozíciók nincsenek kvantálva** (a 3. lépés 14 bites pozíciója kimarad, a normálok 8 bites szűrője és a meshopt marad): a kvantálás a modell méretarányát és eltolását a csomópontra teszi, és a terepgenerálás növényzete, amely a csomópont nélkül csak a geometriát példányosítja, egységnyi méretű fákat kapott. Így a csúcspontok a modell saját koordinátáiban maradnak, és a méretek a forrással azonosak.
- Háromszögcsökkentés (simplify) nincs: 0,05%-os hibahatárral is alig hozott valamit (a városnál kb. 1%), a szénbányánál pedig látható részleteket vett volna el.

## Alaptechnológiák

| Csomag | Legfrissebb stabil | Licenc | Karbantartás | Szerep |
|---|---|---|---|---|
| `three` | 0.187.0 (2026-10-30) | MIT | aktív | 3D világ |
| `phaser` | 4.2.1 (2026-07-09); a 3-as ág utolsó kiadása 3.90.0 (2025-05-23) | MIT | aktív | 2D felület és játékkeret |
| `vite` | 8.4.1 (2026-12-02) | MIT | aktív | fejlesztői szerver és build |

A Vite 8 Node `^20.19.0` vagy `>=22.12.0` verziót kér; a workflow Node 22-t használ.

### Phaser 4

Az éles játék Phaser 4-gyel készül (4.0.0: 2026-04-10). A meglévő studyk 3.90-re épülnek, ezért a kódjuk nem feltétlenül vehető át változtatás nélkül. A `.github/skills/` alatt 3-as és 4-es útmutatók is vannak; a `game/` munkáihoz a 4-es API az irányadó.

## Együttműködés (javaslat)

| Réteg | Felelős | Tartalom |
|---|---|---|
| 3D világ (alsó canvas) | Three.js | pálya, épületek, kamera, ghost előnézet, fények, effektek |
| 2D felület (átlátszó középső canvas) | Phaser | főmenü, irányítópult, pause menü, asset-wiki felülete, kördiagram, csúszkák, beállítások, 2D ikonok, hang |
| Kártyamodellek (felső canvas, a `BUILD` oldalon és az [asset-wikiben](./Wiki_page.md)) | Three.js | az épületkártyák és a wiki élő 3D modelljei |
| Játéklogika | sima JavaScript (ES) modulok | gazdaság, energia, szennyezés, tech tree, mentés; egyik renderelőtől sem függ |
| Build | Vite | fejlesztés, csomagolás, eszközök URL-jei |

Szabályok:

- **Egyetlen játékhurok:** a Phaser léptetése hívja a logikát és a Three.js rendereléseit (pálya és kártyák); nincs második `requestAnimationFrame`.
- **Több canvas, szándékosan, egy közös konténerben** (jóváhagyva, hogy több lehet): mindegyiknek rögzített gazdája van, véletlen duplikátum nincs. A pálya és a Phaser felület esetében az alternatíva a közös WebGL-kontextus, de a két renderelő állapotkezelése törékeny, ezért nem ez az ajánlott kiindulás.
- **Épületkártyák** (`BUILD` oldal): élő 3D modellek canvason (jóváhagyva). GPU nélküli gépekhez egy megosztott kártya-renderer, kártyánkénti WebGL-kontextus nélkül, csak a látható kártyák rajzolásával; részletek az [irányítópulton](./dashboard.md#élő-3d-modell-a-kártyán). A kártya-canvas a Phaser fölött van, ezért a kártyákra kinyúló felugró elemeket külön kell kezelni.
- **Wiki:** az [asset-wiki](./Wiki_page.md) forgó modelljét ugyanaz a közös kártya-renderer rajzolja.
- **Bemenet:** az egeret és a billentyűket a Phaser canvas kapja (a kártya-canvas átengedi); ha a kattintás nem UI-elemet ér, a koordináta a Three.js raycasternek megy.
- **Átméretezés és takarítás:** egy helyen kezelve minden canvasra; jelenetváltáskor a Three.js geometriákat, anyagokat, textúrákat fel kell szabadítani (`dispose`).
- A fenti rétegezést még nem próbáltuk ki ebben a projektben, **először kis study kell rá**.

## Vite és GitHub Pages alútvonal

- A `vite.config`-ban `base: './'` (a studyk is így csinálják), vagy a workflow-ból átadott `--base` (a mostani workflow ezt teszi a `game/` buildjénél). A kettő közül a `--base` felülírja a konfigurációt.
- Az eszközöket importtal vagy `new URL(..., import.meta.url)` / `import.meta.glob` segítségével kell hivatkozni. `/assets/...` kezdetű, beégetett útvonal alútvonalon eltörik.
- A `public/` mappába tett fájlokat `import.meta.env.BASE_URL` előtaggal kell betölteni.
- A közös `assets/` mappa a `game/`-en kívül van: a fejlesztői szerverhez `server.fs.allow` kell.
- A `localStorage` az egész `*.github.io` eredeten közös, ezért a mentéskulcsok kapjanak projekt-előtagot (pl. `turning-green:`).
- Élesítés előtt `vite build`, majd `vite preview` alútvonalas `--base` értékkel ellenőrizve.

## Teljesítmény

A mérce a GPU nélküli gép: az alapbeállításnak ott is jól kell futnia. Erősebb gépen a játékos nagyobb grafikai igényt választhat. Dedikált GPU nélkül a szűk keresztmetszet várhatóan a kitöltött pixelek száma és a draw callok száma. A **legalább 30 kép/mp** jóváhagyott cél; a mérési körülmények is jóváhagyottak (1080p, 50 épület), a többi keret **(javaslat)**, mérés előtti becslés, a [fény, árnyék és részecske tervvel](./lighting-shadows-particles.md) egyeztetve:

- a 30 kép/mp mérése **(javaslat)**: stabilan, 1080p-n, 50 épülettel, `LOW` árnyékkal és alap (`MEDIUM`) részecske-fokozaton;
- legfeljebb 300 draw call és 500 000 háromszög;
- pixel ratio legfeljebb 1; ha ez sem elég, csökkentett 3D renderfelbontás (pl. 75%), a felület teljes felbontásban marad;
- alapértelmezésben folt-árnyék, `MEDIUM` részecske-fokozat (legfeljebb 1500), utófeldolgozás nélkül; a további szintek a [csúszka leírásában](./pause-menu.md#füst-és-részecskék);
- a Phaser felület csak a szükséges elemeket rajzolja a 3D réteg fölé;
- a `BUILD` kártyák élő modelljei is beleférnek a legalább 30 kép/mp-be: csak a látható kártyák rajzolódnak, és közben a pálya rajzolása ritkítható.

A kereteket valódi, integrált grafikás gépen kell ellenőrizni, még a látvány bővítése előtt. A fény, árnyék és részecskék részletei a hivatkozott tervben vannak.

## Rangsorolt javaslatok (javaslat)

Munka: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több. Rangsor: haszon a ráfordításhoz képest, a GPU nélküli gépet mércének véve.

| # | Javaslat | Mire jó | Munka | Kockázat |
|---|---|---|---|---|
| 1 | **Különválasztott játéklogika (javaslat):** a gazdaság, energia és tech tree renderelőtől független JavaScript modulokban, JSDoc megjegyzésekkel | Átláthatóbb, önállóan tesztelhető kód | S az elején | Típusellenőrzés nélkül az elgépelések futás közben derülnek ki; a bemeneti adatokat érdemes ellenőrizni |
| 2 | **Instancing és draw call csökkentés (javaslat):** `InstancedMesh` / `BatchedMesh`, azonos anyagok összevonása | GPU nélküli gépen ez a folyamatosság alapja. Pl. a `coal-mine.glb` 80 primitívet és 55 anyagot tartalmaz | M | Egyedi példány kiválasztása, fejlesztése és animációja bonyolultabb lesz; érdemes az építési rendszerrel együtt tervezni |
| 3 | **Olcsó, jó megvilágítás (javaslat):** hemisphere + egy irányfény, a renderelő beépített Neutral vagy AgX tone mappingje | A modelleken nincs képtextúra, így a látványt főleg a fény adja | S | A modellek színei módosulhatnak. Környezeti fény (`RoomEnvironment`) és PBR anyagok csak mérés után; ha lassú, egyszerűbb anyag (`MeshLambertMaterial`) |
| 4 | **Minőség- és mérőeszközök (javaslat):** a jóváhagyott részecske-csúszka és árnyékbeállítás mellett a belső felbontás is kapcsolható; fejlesztői buildben `stats-gl` | A lassulás korán látszik, a gyengébb gépen is játszható marad | S | A felbontáskapcsoló új beállítás a [pause menüben](./pause-menu.md#settings), jóváhagyás kell |
| 5 | **A szennyezés látható a világon (javaslat):** ég-, köd- és fényszín, növényzet árnyalata a terhelés szerint, fokozatosan | A játék fő dilemmája szemmel követhető, kevés GPU-költséggel | M | A köd a CO₂-számtól függ (jóváhagyva); ne rontsa az olvashatóságot |
| 6 | **Egyszerű árnyék (javaslat):** előre elkészített, elmosott folt az épületek alatt | Az épületek „leülnek” a talajra, szinte ingyen | S | Nem követi a formát. Opcionálisan egy kis felbontású (pl. 1024) árnyéktérkép, csak építéskor frissítve, alapból kikapcsolva; ekkor a mozgó alkatrészek árnyéka nem frissül. `CSM` nem javasolt |
| 7 | **Hang (javaslat):** Phaser hangkezelő; külön zene- és effekthangerő; váltakozó lerakáshang; távolságfüggő gépzaj ([sfx.md](./sfx.md)) | Erős hangulat és visszajelzés kevés munkából | S (térhatás: M) | A böngésző csak felhasználói művelet után enged hangot. A meglévő hangfájlok licencét rögzíteni kell (nem ellenőriztük) |
| 8 | **Animáció:** a meglévő klipek (`excavator`, `oil-pumpjack`, `wind-turbine`) `AnimationMixer`-rel – jóváhagyva: ami a studyban animál, a játékban is ([animációk](./animations.md)); a többi javaslat: lerakáskor felépülési tween; sima kameramozgás (`camera-controls`) | Élő gyárváros, jobb visszajelzés | S–M | Sok mixer terheli a CPU-t; képen kívül és távol ritkítani |
| 9 | **GLB tömörítés (javaslat):** `@gltf-transform/cli` + meshopt | Gyorsabb letöltés (a kép/mp-t önmagában nem javítja); a dekóder a Three.js-sel jön | S | Az automatikus összevonás eltüntethet node-okat és elronthatja az animációt; a forrás GLB maradjon meg |
| 10 | **Visszafogott részecskék** (a funkció kötelező, a megoldás javaslat): kevés füst-sprite a kéményeken (a termeléshez kötve), saját instanced megoldással | A termelés és szennyezés látványos jele | M | Az átlátszó túlrajzolás integrált grafikán drága; darab- és méretkorlát a [csúszka](./pause-menu.md#füst-és-részecskék) szintjei szerint |
| 11 | **Mentés verziózása és ellenőrzése (javaslat):** verziószám a mentésben, opcionálisan `zod` séma | Régi mentés frissítés után is betölthető | S | Elhagyott migráció esetén mentésvesztés |
| 12 | **Tesztek (javaslat):** `vitest` a logikára; `@playwright/test` füstteszt a buildre | Balanszmódosítás és mentés nem törik el észrevétlenül | M | Karbantartási teher; az AGENTS.md szerint tesztet csak kérésre adunk hozzá |
| 13 | **Hangolópanel (javaslat):** `lil-gui`, csak fejlesztői buildben | Fények gyors beállítása | S | Ne kerüljön az éles buildbe |

### Javasolt sorrend (javaslat)

1. Study a Phaser 4 + Three.js együttműködésre a kártya-canvasszal együtt, mérve egy integrált grafikás gépen.
2. `game/` váz (Vite, JavaScript), mobil tájékoztató képernyő, alútvonalas build (a telepítés ehhez már be van állítva).
3. Fény, egyszerű árnyék, minőség- és mérőeszközök (3, 4, 6).
4. Játéklogika és építés, instancinggal (1, 2), mentéssel (11).
5. Szennyezés látványa, hang, animáció (5, 7, 8).
6. Tömörítés és részecskék a csúszkával (9, 10).

## Javasolt kiegészítő csomagok (javaslat)

Semmi nincs telepítve; csak akkor kerüljön be, ha a hozzá tartozó javaslatot elfogadtuk.

| Csomag | Verzió (kiadás) | Licenc | Karbantartás / megjegyzés |
|---|---|---|---|
| `camera-controls` | 3.1.2 (2025-11-17) | MIT | kb. egy éve nem volt kiadás; Node `>=22` |
| `three-mesh-bvh` | 0.10.0 (2026-11-24) | MIT | csak ha a raycast lassúnak mérhető |
| `@gltf-transform/cli` | 4.5.1 (2026-09-28) | MIT | aktív; fejlesztői eszköz, Node `>=20` |
| `meshoptimizer` | 1.3.0 (2026-09-25) | MIT | aktív |
| `vitest` | 5.1.2 (2026-11-25) | MIT | aktív; Node `^22.12.0` vagy újabb, Vite 8 támogatott |
| `@playwright/test` | 1.65.2 (2026-12-01) | Apache-2.0 | aktív |
| `zod` | 4.6.7 (2026-10-12) | MIT | aktív |
| `lil-gui` | 0.21.0 (2025-10-12) | MIT | kis eszköz, ritka kiadás |
| `stats-gl` | 4.2.3 (2026-07-10) | MIT | fejlesztői eszköz |

**Most nem javasolt:**

- `postprocessing` (6.39.6, 2026-11-01, Zlib) és `n8ao` (2.1.0, 2026-11-15, npm: ISC, GitHub: CC0-1.0): a teljes képernyős utófeldolgozás és ambient occlusion GPU nélküli gépen túl drága; erősebb gépekre később, külön kapcsolóval újra mérlegelhető.
- `three.quarks` (0.18.0, 2026-11-17, MIT): a visszafogott részecskékhez saját megoldás elég.
- `howler` (2.2.4, 2023-09-19, MIT): a Phaser hangkezelője elég, és régóta nem volt kiadás.
- `gsap` (3.15.1): a Phaser tweenjei elegendők; a licence saját „no charge” licenc, nem szokványos nyílt forráskódú.
- Three.js `WebGPURenderer`: GPU nélküli gépen az előnye bizonytalan; a klasszikus WebGL renderelő a kiindulás.

## Nem ellenőrzött

- A Phaser 4 + Three.js együttműködés, a javasolt csomagok egymással való működése és a teljesítményhatás (különösen integrált grafikán): nincs kipróbálva.
- Csomagméretek, ismert sebezhetőségek, a közvetett függőségek licencei.
- A „aktív” jelölés a legutóbbi kiadás és (a nagyobb projekteknél) a legutóbbi GitHub-feltöltés dátumán alapul.

## Nyitott kérdések

- A pontos referencia-laptop kiválasztása.
