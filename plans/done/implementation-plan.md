# Implementációs terv – Turnin' Green (`game/`)

> **Állapot:** terv, 2026-12-05 (2. változat). Forrás: a `spec/` mappa – `tech-stack.md`, `game-dilemma.md`, `economy.md`, `buildings-and-tech-tree.md`, `dashboard.md` és `in-game-menu/*`, `pause-menu.md`, `main-menu.md`, `Wiki_page.md`, `ui_menu-sys.md`, `sfx.md`, `animations.md`, `environment.md`, `lighting-shadows-particles.md`. Ha a terv és a spec eltér, **a spec az irányadó**; a terv a spec változásakor frissítendő.
>
> Munkaigény: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több (egy fejlesztő, becslés mérés nélkül).
> A **(döntés)** jelölésű pontok a terv saját, kis és visszafordítható választásai ott, ahol a spec nem dönt; a megvalósítás után a specbe is be kell írni őket, vagy a projekt gazdájával jóváhagyatni.

## 1. Cél és hatókör

Az első játszható, GitHub Pagesre telepített verzió (v1) a specben jóváhagyott tartalommal:

- mobil tájékoztató képernyő; főmenü három mentési hellyel, `SETTINGS` és `WIKI` gombbal;
- asset-wiki a 27 asset forgó 3D modelljével és adataival;
- végtelen, négyzetrácsos 3D pálya véletlen díszítő elemekkel, szabad kamerával;
- 27 épület/modell, központi készlet, energia- és alapanyaglánc, raktárkorlát, CO₂-szám, köd;
- HUD; irányítópult három füllel (`STATISTICS`, `TECH TREE`, `BUILD`), mögötte fut a játék; építés ghosttal, `DESTROY`;
- külön pause menü (`Esc`, a játék áll): beállítások, `CREATE SAVE`, `QUIT TO MAIN MENU`;
- kötelező füst és részecskék csúszkával, árnyékbeállítás, gyenge gép felismerése;
- zene és 6 hangeffekt a [hangspec](../../spec/sfx.md) szerint, külön zene- és effekthangerővel;
- [animációk](../../spec/animations.md): ami a studyjában animál (`excavator`, `oil-pumpjack`, `wind-turbine`), a játékban is; a járművek állnak;
- legalább 30 kép/mp a [mérési körülmények](../../spec/tech-stack.md#teljesítmény) között.

**Nincs benne (spec szerint):** `UPGRADE` és épületszintek, napszakok, időjárás, láng/szikra/por/levél/pára effektek, fiókos mentés, mobil támogatás, valamint az [economy.md elvetett ötletei](../../spec/economy.md#elvetett-korai-ötletek) (jármű az eladáshoz, vasbánya, eladható urán).

## 2. Jóváhagyott keretek (röviden)

| Téma | Döntés (spec) |
|---|---|
| Stack | Phaser 4, Three.js, Vite 8, **sima JavaScript** (JSDoc megjegyzésekkel) |
| Felépítés | minden képernyő külön Phaser scene, minden játékelem saját objektum |
| Képernyők | [menürendszer](../../spec/ui_menu-sys.md): Main Menu, Asset Wiki, Settings, Game 3D + HUD, Pause Menu, In-Game Menu |
| Canvasok | alul Three.js pálya, középen átlátszó Phaser UI, felül közös kártya-renderer (`BUILD` kártyák és wiki) |
| Hurok | egyetlen játékhurok: a Phaser léptet, onnan fut a logika és minden Three.js render |
| Idő | ráták valós percben; 1 játéknap = 2 valós perc; pause menüben, szünetben és bezárt játéknál nem telik; az irányítópult mögött fut |
| Deploy | `game/dist` a GitHub Pagesre, alútvonalon (`--base`), Node 22 |
| Teljesítmény | ≥ 30 kép/mp, 1080p, 50 épület, integrált grafika; pixel ratio ≤ 1 |

## 3. Architektúra

### 3.1 Mappaszerkezet (döntés)

```
game/
  index.html              # kis belépő szkript: mobil-felismerés, majd dinamikus import()
  package.json            # dev / build / preview szkriptek
  vite.config.js          # base: './', server.fs.allow: ['..'] (a közös ../assets miatt)
  scripts/                # simulate.js (balansz), footprints.js (GLB → lábnyom)
  src/
    boot/                 # mobileGate.js, startGame.js (Phaser.Game + canvas-konténer)
    config/               # buildings.js, techTree.js, prices.js, balance.js, footprints.json
    sim/                  # renderer-független játéklogika (lásd 3.4)
    state/                # gameState.js, saveStore.js, settingsStore.js
    world/                # Three.js: WorldRenderer, ChunkMap, BuildingViews, Ghost,
                          #   CameraController, Picking, Lighting, BlobShadows, Fog
    fx/                   # SmokeSystem.js, emitterScan.js, AnimationDriver.js (GLB-klipek)
    cards/                # CardRenderer.js (közös kártya-canvas: BUILD + wiki)
    assets/               # ModelLibrary.js (egyszeri GLB-betöltés, klónozás), assetUrls.js
    audio/                # AudioController.js (zene, effektek, térbeli gépzaj)
    scenes/               # Boot, Preload, MainMenu, Wiki, Game, Hud, Dashboard, Pause,
                          #   SettingsPanel, SaveSlotsDialog, ConfirmDialog
    ui/                   # újrahasznosítható Phaser UI-elemek: Button, StepSlider, Toggle, Card, Modal
    strings.js            # minden angol felületi szöveg egy helyen
```

### 3.2 Rétegek és felelősség

| Réteg | Tartalom | Függ |
|---|---|---|
| `config/` | épülettábla, árak, tech tree, balanszkonstansok – adat, kód nélkül; a wiki is ebből olvas | – |
| `sim/` | `Simulation.step(dtSec)`: idő, energia, termelés, készlet, CO₂, köd-mutató, szakosodás, kotró-hozzárendelés, hulladékelszállítás | `config/` |
| `state/` | `GameState` (sorosítható), mentés/betöltés verzióval, eszközszintű beállítások | `sim/`, `config/` |
| `world/`, `fx/`, `cards/`, `audio/` | a `GameState` **megjelenítése és hangja**; a logikát nem módosítja | `state/` (csak olvas), `assets/` |
| `scenes/`, `ui/` | bemenet, menük, HUD; parancsokat küld a `sim`-nek (`build`, `destroy`, `sell`, `unlock`, `pause`) | minden |

Szabály: a `sim/` modulok nem importálnak sem Phasert, sem Three.js-t, így Node-ban is futtathatók (balansz-szkriptek, opcionális tesztek).

### 3.3 Egy képkocka

```
Phaser GameScene.update(time, delta)
  ├─ sim.advance(delta)            # fix lépésköz (döntés: 100 ms), felhalmozott maradékkal;
  │                                #   szünetben és nyitott pause menüben 0
  ├─ world.sync(state)             # új/lerombolt épületek, ghost, köd, animációs sebesség
  ├─ anim.update(delta, state)      # mixerek a termelési aránnyal; kamerán kívül nem, távol ritkán
  ├─ smoke.update(delta)           # emitterek világpozíciója a jelölő node-okból (az animáció után)
  ├─ audio.update(camera, state)   # térbeli gépzaj a legközelebbi működő példányról
  ├─ worldRenderer.render()        # alsó canvas (ritkítva, ha az irányítópult takar)
  └─ cardRenderer.render()         # felső canvas, csak nyitott BUILD oldalon / wikiben, csak látható kártyák
Phaser saját renderje              # középső, átlátszó canvas (UI)
```

### 3.4 Szimulációs szabályok (spec → kód)

A ráták egység/percben, a futó játékidő **valós percében** (jóváhagyva); a termelés folyamatos, törtegységekben halmozódik. Egy lépés sorrendje:

1. **Energiatermelés** a termelőkből (szél, nap, erőművek, atomerőmű) a saját bemenetük elérhetősége szerint. Transzformátor nélkül −10% veszteség a megtermelt energiából; egy transzformátor teljesen megszünteti, nem halmozódik.
2. **Energiaigény** az összes működő fogyasztóra. Elérhető energia = **központi készlet + friss termelés** (jóváhagyva). Hiánynál minden fogyasztó `ratio = elérhető / igény` arányban kap; termelése és kibocsátása ugyanígy csökken; 0-nál leáll.
3. **Alapanyagok:** ha egy nem energia jellegű bemenet elfogyott, az épület leáll (`status: 'noInput'`), pótláskor újraindul. Automatikus vásárlás nincs.
4. **Termelés** a központi készletbe. **Kotró** (jóváhagyva: 1 kotró = 1 bánya): +50% egyetlen szénbánya kitermelésére; bányánként legfeljebb egy. Hozzárendelés (javaslat): a szomszédos, még kotró nélküli, legközelebbi bánya; ha nincs, `NO MINE` állapot; bányarombolásnál újra-hozzárendelés.
5. **Fogyasztás** előbb a friss termelésből, a maradék többlet kerül raktárba; a raktárkapacitás feletti rész **elvész**. Raktárkapacitás = Σ kis raktár 500 + nagy raktár 1000; az energia, az uránérc és a reaktorfűtőanyag is ezt foglalja.
6. **Kiégett fűtőelem:** külön, 100 egységes tár. Automatikus elszállítás 25 $/egység, ha van rá pénz; ha nincs, szünetel (adósság nincs). Tele tárnál az atomerőmű leáll.
7. **Kibocsátás:** `Σ szennyezés × ratio × (1 − tisztítás)` hozzáadva az összesített CO₂-számhoz. Tisztítás (javaslat, [spec](../../spec/buildings-and-tech-tree.md#épületek)): a szomszédos tisztítók hatása **szorzódik**, `1 − Π(1 − r_i × ratio_i)`, legfeljebb **90%**; nedves `r` = 0,8, száraz `r` = 0,5, `ratio_i` a tisztító energiaellátottsága.
8. **Köd-mutató** (javaslat, [spec](../../spec/lighting-shadows-particles.md#kibocsátás-és-köd-javaslat)): 120 rekeszes gyűrűs puffer (rekeszenként 5 s = 1 játékóra), `E5` = az utolsó 10 perc kibocsátása, `f = min(1, E5 / 500)`. A megjelenítés 3 s időállandóval közelít `f`-hez.
9. **Szakosodás:** az ágankénti épületszám (a kezdő szénbánya és a közös infrastruktúra, köztük a kotró nélkül) alapján; csak az egyedül vezető ág kap 10% építésiár-kedvezményt.
10. **Járműbónusz:** járművenként +1% eladási ár, legfeljebb +10%. Az eladáshoz nem kell jármű, és a járművek nem mozognak.

Parancsok: `sell(product, amount)` – működési tartalék (alapból 5 percnyi fogyasztás) alá nem enged; `unlock(tech)` – előfeltételek és pénz; `build(type, cell, rot)` – ár (szakosodási kedvezménnyel) + 20 $ / elfoglalt díszített mező; `destroy(id)` – a kifizetett összeg felét adja vissza.

### 3.5 Pálya (döntés)

- Rács **cellamérete** és az épületek **lábnyoma** (`footprints.json`) egyszeri szkripttel a GLB-k befoglaló dobozából, majd kézzel rögzítve; futásidőben a logika nem a modellből számol.
- A végtelen pálya **chunkokra** bontva (pl. 16×16 cella). A díszítő elemek egy mentésenkénti `seed`-ből determinisztikusan generálódnak; a mentés csak a seedet és a lebontott díszítésű cellákat tárolja.
- Látótávolság: 3 fokozat (közeli / **közepes** / távoli) = renderelt chunk-sugár; a pontos méterértékek méréssel (spec nyitott kérdés).
- Épületek renderelése modelltípusonként instancinggal, ahol a modell statikus; animált modellek (kotró, pumpjack, szélerőmű) külön példányok, távol ritkított `AnimationMixer`-rel.

### 3.6 Bemenet és képernyőváltás (döntés a [menürendszer](../../spec/ui_menu-sys.md) szerint)

| Billentyű / elem | Hatás |
|---|---|
| `Esc` | sorrendben: elhelyezés megszakítása → nyitott irányítópult vagy adatablak bezárása → pause menü nyitása/zárása |
| `Tab`, HUD-gomb | irányítópult nyitása/zárása (javaslat) |
| `PAUSE` / `START` | HUD-on és irányítópulton; a játékidő megáll, de nincs menü |
| `WASD`, egérhúzás, görgő, `Q`/`E`, jobb gomb | kamera |

## 4. Mérföldkövek

Sorrend a [tech-stack javasolt sorrendje](../../spec/tech-stack.md#javasolt-sorrend-javaslat) és a [részecske-fázisok](../../spec/lighting-shadows-particles.md#fázisok) alapján. Minden mérföldkő végén a `game/` buildelhető és a Pagesre telepíthető marad.

### M0 – Integrációs study és mérés (M)

`study/phaser4-three-layering/` (önálló Vite projekt, a `study/` szabályai szerint).

- Phaser 4 + Three.js három canvasa közös konténerben; egyetlen hurok; bemenet: Phaser kapja, a nem UI-találat a raycasterhez megy.
- Közös kártya-renderer `scissor`/`viewport`-tal, 12+ kártya, görgetés.
- Tesztpálya 50 épülettel (vegyes GLB-k), FPS / draw call / háromszög kijelző (`stats-gl` csak dev, jóváhagyás után).
- Szoftveres WebGL felismerésének kipróbálása (pl. `WEBGL_debug_renderer_info` → SwiftShader/llvmpipe/„Basic Render”, és `failIfMajorPerformanceCaveat` próba).
- **Kész, ha:** van mért alapérték integrált grafikán; tudjuk, hány draw call kell instancinggal; döntöttünk az anyag-összevonásról (a `coal-mine` 80, a `semi-truck` 104 primitív).

### M1 – `game/` váz és telepítés (S)

- `game/package.json` (`phaser@^4`, `three@^0.187`, `vite@^8`), `vite.config.js` (`base: './'`, `server.fs.allow`), `npm run build` → `game/dist`.
- `index.html` belépő szkript: mobil/táblagép felismerés ([main-menu: Mobil](../../spec/main-menu.md#mobil-eszközök)); mobilon csak a tájékoztató képernyő, a Phaser/Three/modellek/hangok nem töltődnek le.
- Asztali ágon dinamikus `import()`: Boot → Preload → MainMenu üres vázzal; a scene-kulcsok a menürendszer szerint.
- Eszköz-URL-ek `new URL(..., import.meta.url)` / `import.meta.glob` útján; ellenőrzés `vite build --base=/turning-green/` + `vite preview`.
- **Kész, ha:** a `main`-re küldött commit után a Pages oldal betölt; mobilon a tájékoztató jelenik meg (main-menu 5–6. feltétel).

### M2 – Játéklogika (`config/`, `sim/`, `state/`) (M–L)

- Épülettábla, árak, tech tree adatként; JSDoc típusok; induláskor adat-ellenőrzés (hiányzó slug, körkörös előfeltétel).
- A 3.4 pont összes szabálya; kezdőállapot: 1 000 $, 150 energia, 0 szén, megépített `coal-mine` + `warehouse`.
- `GameState` sorosítás, mentésverzió + migrációs hely; `localStorage` kulcsok `turning-green:` előtaggal; 3 mentési hely.
- Eszközszintű beállítások (`settingsStore`): hangerők, zene be/ki, érzékenység, FOV, látótávolság, `PARTICLE QUALITY`, `SHADOWS`; érvénytelen/hiányzó érték → alapérték (gyenge gépen `LOW` részecske, `OFF` árnyék, közeli látótáv).
- `game/scripts/simulate.js`: a kezdőállapotból N percet szimulál, és kiírja a készleteket, a CO₂-t és `f`-et.
- **Kész, ha:** a szkript visszaadja a spec példáit: 20 energiás gyár 10 energián 50%-on termel; a kezdő energia kb. 21 percig tart; megtelt raktárnál a készlet nem nő; a tartalék alá nem lehet eladni; nedves + száraz tisztító 90%-ot csökkent, két nedves is csak 90%-ot; a [köd-példatáblázat](../../spec/lighting-shadows-particles.md#kibocsátás-és-köd-javaslat) `f` értékei kijönnek.

### M3 – 3D pálya és kamera (M–L)

- `WorldRenderer`: renderer, pixel ratio ≤ 1, opcionálisan csökkentett belső felbontás; átméretezés minden canvasra egy helyen; teljes ablak kitöltése.
- `ModelLibrary`: minden GLB egyszer töltődik; a pálya, a kártyák és a wiki ugyanabból klónoznak.
- Chunkos végtelen talaj és rács, determinisztikus díszítők (`forest`, `lake`, `tree-field`, `bush-field`), látótávolság.
- Kamera: `WASD`/egérhúzás, görgő zoom, `Q`/`E` forgatás, jobb egérgombos dőlés; nem megy föld alá, nem hatol épületbe/járműbe (befoglaló dobozok elleni ütközés), `SENSITIVITY` és `FOV` beállítással.
- Alapfény (félgömbfény + irányfény, AgX vagy Neutral tónusleképezés), `LOW` blob árnyék (alapérték), `OFF`.
- **Kész, ha:** dashboard 12–14. feltétele teljesül; 50 épülettel ≥ 30 kép/mp a célgépen.

### M4 – Építés, rombolás, kijelölés (M)

- Ghost az egér alatt, cellára illesztve; piros, ha nincs pénz vagy foglalt; díszített cellák bírsága előre látszik; kotrónál figyelmeztetés, ha nincs szabad szomszédos bánya.
- Lerakás kattintásra, `SHIFT`-tel több; jobb klikk / `Esc` megszakít költség nélkül.
- Épületre kattintva kis ablak az adatokkal (állapot: normál / energiahiány % / nincs alapanyag / `NO MINE`) és `DESTROY` gombbal (`UPGRADE` nincs).
- **Kész, ha:** dashboard 4–5. feltétele teljesül.

### M5 – Phaser felület: HUD, irányítópult, pause menü, főmenü (L)

- **HUD** (`HudScene`): pénz, energiamérleg, CO₂-szám, napok száma, `PAUSE`/`START`, irányítópult-gomb.
- **Irányítópult** (`DashboardScene`, a játék fut): bal navigáció három füllel, `X`, `Tab`/`Esc`.
  - `STATISTICS`: kördiagram (eladási érték alapján, színnel és ikonnal, foglalt/teljes kapacitás), eladási sorok (`-`/`+` 10%-os lépés, `SELL`, tartalék jelölése), read-only urán/fűtőanyag/kiégett fűtőelem (x/100), épülettípus-kártyák.
  - `TECH TREE`: fa a tier-ek szerint, előfeltétel-vonalak, ár és fő hatás a feloldás előtt, csak teljesült előfeltétellel vehető.
  - `BUILD`: kártyák élő 3D modellel (M6), két kattintásos `PRICE` → `PURCHASE` → ghost.
- **Pause menü** (`PauseScene`, a játék áll): `SettingsPanel`, `CREATE SAVE`, `QUIT TO MAIN MENU` (`SAVE BEFORE QUITTING?` – `THANKS, NAH` / `YES, SURE`), `RESUME`/`X`.
- **Főmenü** ([main-menu](../../spec/main-menu.md)): sötétkék háló, cím, `NEW GAME >` (animált nyíl), `CONTINUE` (inaktív üres választásnál), `SETTINGS`, `WIKI`, három mentési kártya napszámmal; a `SettingsPanel` közös a pause menüvel.
- Mentési dialógus: üres helyen `SAVE GAME`, foglaltan `REMOVE SAVE` / `OVERWRITE` megerősítéssel.
- Minden felirat a `strings.js`-ből.
- **Kész, ha:** dashboard 1–3., 6. és 10., pause menü 1–2. és 7., valamint főmenü 1–4. feltétele teljesül.

### M6 – Közös kártya-renderer: `BUILD` kártyák és asset-wiki (M)

- `CardRenderer`: egy saját canvas, egy WebGL-kontextus, `scissor`/`viewport` kártyánként; `pointer-events: none`.
- Csak a látható kártya rajzolódik, és csak nyitott `BUILD` oldalnál vagy a wikiben; lassú forgás (a wikiben jobbra), animációs klip lejátszása, ≤ 30 kép/mp; pixel ratio 1, árnyék nélkül.
- A kártyákra kinyúló Phaser-felugrók kezelése (a kártya-canvas alatt vannak).
- Nyitott irányítópultnál a pálya renderje ritkítható.
- **Asset-wiki** (`WikiScene`, [spec](../../spec/Wiki_page.md)): lista tier szerint és a díszítő elemek, kiválasztott asset forgó modellel; termelés, igény, kibocsátás, feloldási és építési ár a `config/`-ból; díszítő elemnél `DECORATION`, járműnél a bónusz; `BACK`/`Esc` a főmenübe.
- **Kész, ha:** dashboard 8–9. feltétele, wiki 1–3. és főmenü 7. feltétele teljesül.

### M7 – Füst és részecskék (kötelező) (M)

Alap: `study/all-assets/src/main.js` pontfelhős rendszere, a spec szerint átdolgozva.

- `emitterScan.js`: GLB-ből a `Smoke_*` nevű, `userData.emitter === 'smoke'` node-ok; közös alapértékek (az `all-assets` értékei); új jelölt modell kódmódosítás nélkül füstöl.
- Példányonkénti emitterek a jelölő aktuális világpozíciójából (csont és jármű is); rombolásnál megszűnnek; jelenetváltáskor `dispose`.
- Poolozott `THREE.Points`, pontméret-korlát, `devicePixelRatio` figyelembe vétele; előmelegítés.
- `PARTICLE QUALITY` csúszka: `OFF` 0 / `LOW` 500 / `MEDIUM` 1500 / `HIGH` 3000 / `ULTRA` 4000; skálázza a rátát, az élettartamot és a pool-korlátot; azonnal érvényes; `OFF` felett egy látható jelölő sem némul el.
- Leállt épület is füstöl (halványabban); gáztisztító szomszédságában kevesebb és világosabb füst (a 3.4/7. pont tényezője szerint); a kamerán kívüli emitter leáll, a távoli ritkul.
- A `BUILD` kártyák és a wiki modelljei is füstölnek, a keretbe beszámítva.
- **Kész, ha:** az [environment.md elfogadási feltételei](../../spec/environment.md#elfogadási-feltételek), a dashboard 15. és a pause menü 3. feltétele teljesül, közeli, füstös nézetben is ≥ 30 kép/mp.

### M8 – Szennyezés-köd és árnyékbeállítás (S–M)

- Köd és égszín a köd-mutatóból a [javasolt leképezés](../../spec/lighting-shadows-particles.md#kibocsátás-és-köd-javaslat) szerint: `FogExp2`, a sűrűség `f`-fel arányos és a látótávolsághoz igazított; `f` = 1-nél barnás-szürke (`#8a8170`), ég 50%-kal fakóbb, nap −30%; a kamera célpontja legalább 70%-ban látszik.
- `SHADOWS`: `OFF` / `LOW` (blob) / `MEDIUM` (1024-es shadow map, csak építéskor/rombolásnál frissítve); azonnal érvényes, eszközszinten tárolva.
- Gyenge gép felismerése az M0-ban választott módszerrel → `LOW` részecske, `OFF` árnyék, közeli látótáv induló értékként (a mentett saját beállítás elsőbbséget élvez).
- **Kész, ha:** pause menü 4–5. feltétele és a [köd-fázis feltétele](../../spec/lighting-shadows-particles.md#fázisok) teljesül.

### M9 – Hang és animáció (S–M)

A [hangspec](../../spec/sfx.md) és az [animáció-spec](../../spec/animations.md) szerint:

- Phaser SoundManager; az első felhasználói művelet után indul; `MAIN`, `MUSIC`, `SFX` hangerő, `MUSIC ON/OFF`.
- Zene (`zene.mp3`) a főmenüben és játék közben, ismétlődve; a pause menüben halkabban.
- Lerakás: `elsolerakas` / `masodiklerakas` váltakozva, ±10% hangmagasság-eltéréssel.
- Térbeli gépzaj: `factorysound` (működő gyár), `windmill` (szélerőmű), `excavator` és `truck` (a kotró markolása és mozgása; a járművek csendesek, mert állnak). Típusonként egy hurok a legközelebbi működő példányról, távolsággal halkulva, a termelési aránnyal halkabban, leállt épületnél némán; szünetben elhallgat.
- `AnimationDriver`: a GLB első klipje automatikusan, ismétlődve játszódik (`excavator`: `Dig`, `oil-pumpjack`: `Pumping`, `wind-turbine`: `Rotor_Spin`), kódba írt modelllista nélkül. Sebesség = termelési arány (kotró: a hozzá rendelt bányáé; szélerőmű: mindig 1); szünetben és pause menüben áll; a kártyákon és a wikiben mindig 1. Kamerán kívül nem frissül, távol ritkán; a kotró csontvázas mesh-énél a frustum culling kezelése.
- Járművek: állnak, a `Wheel_*` kerekek nem forognak.
- Lerakáskor felépülési tween (nem modellanimáció).
- Ellenőrzés: a három modell mozgása egyezik a saját studyja alapállapotával (`study/excavator`, `study/oil-pumpjack`, `study/wind-turbine`).
- **Kész, ha:** az sfx 1–4., az animációk 1–6. és a pause menü 6. feltétele teljesül.

### M10 – Optimalizálás és kiadás (M)

- GLB-k meshopt tömörítése a build előtt (`@gltf-transform/cli`, jóváhagyás után); a forrás GLB megmarad.
- Mérés a célgépen: 1080p, 50 épület, `LOW` árnyék, `MEDIUM` részecske; ≤ 300 draw call, ≤ 500e háromszög.
- QA-kör a `phaser-qa-release` skill ellenőrzőlistájával; Chrome, Edge, Firefox.
- A spec frissítése a terv **(döntés)** pontjaival.
- **Kész, ha:** dashboard 7. feltétele teljesül, és minden elfogadási feltételről rögzítve van, mi ellenőrzött és mi nem.

## 5. Függőségek

```
M0 ─► M1 ─► M2 ─┬─► M4 ─► M5 ─► M6
                └─► M3 ─┘        │
                    M3 ─► M7 ◄───┘
                    M3 ─► M8
          M5 ─► M9      (mind) ─► M10
```

M2 (logika) és M3 (pálya) párhuzamosan haladhat; az M4 mindkettőt igényli. Az M7 a kötelező alap része: ne csússzon a v1 utánra.

## 6. Elfogadási feltételek nyomon követése

| Spec | Feltételek | Mérföldkő |
|---|---|---|
| [main-menu.md](../../spec/main-menu.md#elfogadási-feltételek) | 1–4 | M5 |
| | 5–6 | M1 |
| | 7 | M6 |
| [dashboard.md](../../spec/dashboard.md#elfogadási-feltételek) | 1–3, 6, 10 | M5 |
| | 4–5 | M4 |
| | 7 | M10 |
| | 8–9 | M6 |
| | 11 | M2 |
| | 12–14 | M3 |
| | 15 | M7 |
| [pause-menu.md](../../spec/pause-menu.md#elfogadási-feltételek) | 1–2, 7 | M5 |
| | 3 | M7 |
| | 4–5 | M8 |
| | 6 | M9 |
| [Wiki_page.md](../../spec/Wiki_page.md#elfogadási-feltételek) | 1–3 | M6 |
| [sfx.md](../../spec/sfx.md#elfogadási-feltételek) | 1–4 | M9 |
| [animations.md](../../spec/animations.md#elfogadási-feltételek) | 1, 3–6 | M9 |
| | 2 | M6 (kártya, wiki) + M9 |
| [environment.md](../../spec/environment.md#elfogadási-feltételek) | mind | M7 (a `.blend`/`.glb` egyezés modellmunka) |
| [lighting-shadows-particles.md](../../spec/lighting-shadows-particles.md#fázisok) | 0., 3., 4. fázis | M0, M7, M8 |

## 7. Ellenőrzés

- Minden mérföldkő végén: `npm run build` + `vite preview --base=/turning-green/`; böngészős ellenőrzés Chrome-ban.
- Logika: a `game/scripts/simulate.js` forgatókönyvei (M2). Automatikus tesztek (`vitest`, `@playwright/test`) csak a projekt gazdájának kérésére (AGENTS.md).
- Teljesítmény: az M0, M3, M7 és M10 végén a célgépen, ugyanazzal a tesztpályával; az eredményt a study vagy a `plans/` mappában rögzítjük.
- Amit nem ellenőriztünk (pl. valódi integrált GPU, nagy DPI), azt a jelentésben ki kell mondani.

## 8. Kockázatok

| Kockázat | Hatás | Kezelés |
|---|---|---|
| Phaser 4 + Three.js rétegezés még nincs kipróbálva | az egész felépítés | M0 study elsőként |
| Nehéz GLB-k (`coal-mine` ~58e háromszög, 80 draw call) | 30 kép/mp bukik | instancing, anyag-összevonás, LOD, tömörítés |
| Átlátszó füst túlrajzolása közeli nézetben | kép/mp esés | pontméret-korlát, részecskekeret, távoli ritkítás |
| Phaser 3-as studyk kódja nem vihető át változatlanul | lassabb haladás | csak a Three.js részeket vesszük át; a UI-t a 4-es API-ra írjuk |
| `truck` jelölője csak a GLB-ben van | újraexportáláskor eltűnhet | modellmunka: `.blend` pótlása (külön feladat) |
| Hangfájlok licence ismeretlen | publikálás akadálya | M9 előtt tisztázni |
| `localStorage` közös a `*.github.io` eredeten | ütköző kulcsok | `turning-green:` előtag |
| Sok egyszerre szóló gépzaj | zaj, CPU | típusonként egy hurok, távolsági halkítás |

## 9. Döntések és nyitott kérdések

**Eldöntve (2026-12-05), a specbe beírva:**

- 1 kotró = 1 bánya; a ráták valós percben; az energiahiánynál a tárolt energia is számít.
- Az economy.md korai ötletei helyett a meglévő spec az irányadó; `UPGRADE` nincs a v1-ben.
- Külön pause menü (`Esc`, a játék áll), az irányítópult három fülből áll.
- Az asset-wiki a v1 része, `WIKI` gombbal a főmenüben.
- Ami a studyjában animál, a játékban is animál (`excavator` `Dig`, `oil-pumpjack`, `wind-turbine`); a járművek állnak, a kerekük nem forog, a kamionhang csak a kotróhoz szól.

**Javaslatként a specben, jóváhagyásra vár:**

1. Gáztisztítók halmozódása: szorzódó hatás, legfeljebb 90% ([spec](../../spec/buildings-and-tech-tree.md#épületek)).
2. Kibocsátás → köd: `E_ref` = 500 pont, 120 rekesz, 3 s simítás, látvány-korlátok ([spec](../../spec/lighting-shadows-particles.md#kibocsátás-és-köd-javaslat)).
3. Kotró hozzárendelése a szomszédos, legközelebbi szabad bányához.
4. `Tab` és HUD-gomb az irányítópulthoz; az `Esc` sorrendje.
5. A kotró animációja a hozzá rendelt bánya termelési arányát követi; szünetben a pálya animációi állnak ([animations.md](../../spec/animations.md)).

**Nyitott:**

5. **Lábnyomok és cellaméret** nincsenek a specben (döntés: GLB-ből generált, rögzített `footprints.json`).
6. **Látótávolság** három fokozatának méterértékei (spec: méréssel).
7. A Base44 látványterv bejelentkezést igényelhet; a UI-t a spec szöveges leírása alapján építjük.
8. A referencia-laptop kiválasztása a mérésekhez.
9. A hangfájlok licence.

## 10. Megvalósítás állapota (2026-12-05)

Az első játszható verzió elkészült a `game/` mappában; felépítés és döntések: [`game/README.md`](../../game/README.md).

| Mérföldkő | Állapot |
|---|---|
| M0 study | **kihagyva**: a rétegezés közvetlenül a `game/`-ben készült, és ott mértük egy integrált GPU-n (Intel UHD, D3D11) |
| M1 váz, mobil, alútvonal | kész; mobilon csak a tájékoztató, nehéz fájl nem töltődik le (ellenőrizve) |
| M2 logika, mentés, beállítások | kész; `npm run simulate`: 22 spec-példa ellenőrizve |
| M3 pálya, kamera, fény, folt-árnyék | kész; díszítő-LOD a háromszögszám miatt |
| M4 építés, rombolás, kijelölés | kész (forgatás nincs) |
| M5 HUD, irányítópult, pause, főmenü | kész |
| M6 kártya-renderer, wiki | kész |
| M7 füst | kész, csúszkával, a kártyákon és a wikiben is |
| M8 köd, árnyékbeállítás, gyenge gép | kész; SwiftShader alatt `LOW` / `OFF` / `NEAR` indulás ellenőrizve |
| M9 hang, animáció | kész; a hang hallhatóságát nem ellenőriztük (headless böngésző) |
| M10 optimalizálás, kiadás | részben: GLB-tömörítés nincs; QA-kör csak Chrome-ban |

**Mérés** (Chrome, Intel UHD integrált GPU, 1920×1080, 50 épület, `LOW` árnyék, `MEDIUM` részecske): 31–39 kép/mp, kb. 205–220 draw call, kb. 600–630 ezer háromszög. A háromszögszám a keret (500 ezer) felett van, főleg a `coal-mine` (58 ezer) és az `uranium-mine` (45 ezer) miatt; a 30 kép/mp ettől még teljesült, de kis tartalékkal. A mérés zajos volt (ugyanaz a nézet 17–39 kép/mp között szórt a módosítások előtt és után).

**Nem ellenőrzött (1. kör):** Edge és Firefox; valódi (nem headless) böngészőablak; a hangok hallhatósága és a térbeli gépzaj; GitHub Pages-telepítés (csak helyi alútvonalas `vite preview`); hosszú játékmenet és balansz.

## 11. Második kör (2026-12-05): változások

A „first release” commit utáni módosítások. A döntések a specben is rögzítve vannak.

| Változás | Spec | Kód |
|---|---|---|
| A kezdőépület szénbánya helyett **pumpjack** (+ kis raktár); a kezdő energia 30 percig tart, közben 240 olaj termelődik | [Kezdőállapot](../../spec/buildings-and-tech-tree.md#kezdőállapot) | `sim/simulation.js` `newGameState` |
| A CO₂ **százalékban** látszik, nagyon lassan nő (100% = 6 240 pont; erős fosszilis bázissal 50% kb. 60 perc alatt; a 15. pont szerint később 20%-ra módosult) | [CO₂-szám](../../spec/game-dilemma.md#co₂-szám-a-hud-on) | `config/balance.js`, `HudScene` |
| **50% CO₂ = game over**: a játék megáll, `GAME OVER` ablak a napszámmal, onnan főmenü. Felülírja a korábbi „nincs game over” döntést | [Dilemma](../../spec/game-dilemma.md#a-dilemma-működése) | `GameOverScene`, `Simulation.gameOver` |
| A HUD-on és az irányítópulton **pause / play ikon** felirat helyett | [HUD](../../spec/dashboard.md#hud-állandó-kijelző) | `Ui.iconButton` |
| Az eladási csúszka **húzható és kattintható** is, nem csak `-`/`+` | [Eladás](../../spec/dashboard.md#eladás) | `dashboard/statisticsPage.js` |
| A **tech tree** teljes méretű, jobbra görgethető, **bal egérgombbal húzható, görgővel zoomolható** (saját Phaser-kamera) | [Tech Tree](../../spec/dashboard.md#tech-tree) | `dashboard/techTreePage.js` |
| **Debug-panel** csak helyben (`npm run dev`): pénz, energia, CO₂ %, tech tree feloldások; az éles buildben nincs benne | – (fejlesztői eszköz) | `debug/DebugPanel.js`, `main.js` |
| **Angol és magyar** nyelv, választható a beállításokban (főmenü és pause menü), alapértelmezés a böngésző nyelve; minden szöveg egy JS-objektumban | [Settings](../../spec/pause-menu.md#settings) | `i18n/texts.js`, `strings.js` |
| A gombok a feliratukhoz méreteződnek (a hover-háttér nem keskenyebb a szövegnél); a választósorok betűmérete szükség szerint kisebb | – | `ui/Ui.js` |

**Ellenőrizve:** `npm run simulate` (25 ellenőrzés, köztük a pumpjackes kezdés és az 50%-os game over); Chrome-ban a fejlesztői szerveren: magyar alapnyelv magyar böngészőben, nyelvváltás, csúszka kattintás és húzás, tech tree húzás és zoom, debug-panel (pénz, feloldások; a panelbe gépelés nem mozgatja a kamerát), game over; az éles buildben nincs debug-kód.
**Nem ellenőrzött:** Edge és Firefox; a teljes magyar szöveg minden képernyőn kis ablakméretnél.

## 12. Ami az első körből kimaradt

A 4. pont mérföldköveihez és a spec elfogadási feltételeihez képest. A lista a második kör után is érvényes.

**A tervből kihagyva vagy részben kész**

1. **M0 integrációs study:** kihagyva; a rétegezést közvetlenül a `game/`-ben mértük.
2. **GLB-tömörítés** (meshopt, `@gltf-transform/cli`): nincs; a modellek tömörítés nélkül, kb. 16 MB-ban töltődnek le.
3. **Háromszögkeret:** 50 épülettel kb. 600–630 ezer háromszög az 500 ezres keret helyett; a `coal-mine` (58 ezer) és az `uranium-mine` (45 ezer) modellhez egyszerűsített (LOD) változat kellene.
4. **Épületforgatás:** nincs; minden épület egy irányba néz.
5. **Csökkentett renderfelbontás és automatikus visszaminősítés tartósan alacsony FPS-nél** (spec: javaslat): nincs.
6. **Tesztek** (`vitest`, `@playwright/test`): nincsenek a repóban (AGENTS.md: csak kérésre); a logikát az `npm run simulate`, a felületet ideiglenes puppeteer-szkriptek ellenőrizték.

**A specből még hiányzik**

7. **Előrejelzés** (game-dilemma.md): „a játék jelezze előre, ha egy döntés ellátási hiányhoz vagy nagyobb kibocsátáshoz vezethet” – a ghost csak az árat és a bírságot mutatja, a várható energiamérleget és kibocsátást nem.
8. **Az energiaveszteség** (10% transzformátor nélkül) a felületen nem látszik külön, csak a mérlegben.
9. **Tech tree:** a „bármely energiatermelő / szennyező technológia” feltételek nincsenek vonallal jelölve, csak a részleteknél szövegesen.
10. **Napszakok:** a spec szerint későbbre halasztva. (Az extra részecskék és az időjárás a 13. pont szerint elkészültek.)
11. **Fiókos mentés:** a spec szerint később.

**Nem ellenőrzött**

12. Edge és Firefox; valódi (nem headless) ablak; a hangok hallhatósága és a távolságfüggő gépzaj; a GitHub Pages-telepítés (csak helyi, alútvonalas `vite preview`); hosszú játékmenet és balansz.

**Eszköz- és tartalomoldali teendők**

13. A hangfájlok forrása és licence nincs rögzítve (spec: publikálás előtt tisztázandó).
14. A `truck` modellnek nincs `.blend` forrása; a füstjelölőt egy utólagos szkript írja a GLB-be, egy újraexportálás eltüntetheti.
15. A látótávolság-fokozatok méterértékei (260 / 420 / 700 m) és a köd `E_ref` = 500 értéke mérés, illetve játékteszt nélküli becslések.

## 13. Részecske-extrák (2026-12-05)

A spec által későbbre halasztott extrák elkészültek, `HIGH` részecske-fokozattól; leírás: [Részecske-extrák](../../spec/lighting-shadows-particles.md#részecske-extrák-megvalósítva).

- Láng a finomító fáklyáján (minden `Smoke_Flare*` jelölőn), a kártyán és a wikiben is; szikra a transzformátoron; kitermelési por a bányák és a kotró fölött; porpamacs a száraz, gőz a nedves tisztítón; levél, virágpor és pára a közeli díszítőkön; porfelhő építéskor és rombolásnál; ritka eső vagy hó.
- Kód: `fx/SmokeSystem.js` általánosítva (gravitáció, szórás, végszín, terület, impulzus, additív és csík alak), `fx/extras.js` (adatok), `fx/WorldEffects.js` (a pálya extrái), `CardRenderer` (láng a kártyán), debug-panel: RAIN / SNOW / CLEAR.
- Eldöntött nyitott kérdés: a `Smoke_Flare` lángot is kap.
- Mérés: az extrák költsége a mérési zajon belül van (`MEDIUM` 45–47, `HIGH` + eső 45–46 kép/mp, 50 épület, Intel UHD).
- Ismert korlát: a szikra és a nedves tisztító gőze a modell befoglaló dobozához mért becsült helyen jelenik meg, mert ezeknek nincs jelölője a modellben; pontosabb helyhez `Smoke_*`-szerű jelölő kellene a modellbe (Blender-munka).
- Nyitott marad: a nagy hűtőtorony-pamacsoknál a GPU pontméret-korlátja (spec: environment.md).

## 14. Rátétek és felületi javítások (2026-12-05)

- **Rátétek** ([spec](../../spec/buildings-and-tech-tree.md#rátétek)): a kotró a szén- és az uránbányára kerül (1/bánya, a szénbányán a sárga keretes beállóba), a teherautó és a tartálykocsi a kis raktár nyitott kapujába tolatva vagy a rakodóraktár csukott kapuja elé, a nyerges vontató a rakodóraktár nyitott öblébe. A bónuszok változatlanok (kotró +50%, járművenként +1%, legfeljebb +10%). Kód: `config/attachments.js`, `Simulation.canAttach/freeSlot`, `World.slotPose`, a ghost a szabad helyre ugrik.
- **Eladás:** 0 készletnél zárolt sor; nagyobb térköz a csúszka, a `-`/`+` és a `SELL` között.
- **Tech tree:** szélesebb csomópontok; a túl hosszú név kisebb betűvel, szükség esetén két sorban (az „Uranium Enrichment Plant” rácsúszott az árra).
- **Build oldal:** görgetősáv (húzható csúszka, kattintásra lapozás).
- **Ellenőrizve:** `npm run simulate` 33 ellenőrzés (helykorlátok, uránbánya +50%, lebontás a rátétekkel, régi mentés visszatérítése); Chrome: ghost a bányán, mindhárom jármű és a két kotró a helyén, zárolt üres sorok, tech tree, görgetősáv.

## 15. CO₂-határ és gazdasági egyensúly (2026-12-05)

- **CO₂:** a halálos szint 20% (eddig 50%), 15%-tól a HUD kijelzője pirosan villog. A skála maradt (100% = 6 240 pont): erős fosszilis bázissal kb. 24 perc a 20%. Game over után nincs mentés; `FŐMENÜ` vagy `FOLYTATÁS` egy másik mentéssel ([spec](../../spec/game-dilemma.md#co₂-szám-a-hud-on)).
- **Gazdasági dilemma:** a zöld energia túl drága volt, az eladásból nem lehetett fejlődni. Javítás ([spec](../../spec/buildings-and-tech-tree.md#alapárak)): minden termék kb. +50% (szén 8, olaj 12, gáz 9, energia 3, üzemanyag 30, áru 45 $); szélerőmű 900, napelempark 1 000, napelemfarm 2 000 $. A szélerőmű így gyorsabban térül meg (kb. 28 perc), mint a széntüzelésű erőmű (kb. 54 perc), és a kezdőpénzből is megvehető.
- **Ellenőrizve:** `npm run simulate` 37 ellenőrzés (15% csak figyelmeztet, 20% game over, megtérülési sorrend); Chrome: villogás, game over ablak mentés nélkül, `Esc` nem nyit pause menüt, `FOLYTATÁS` betölt egy másik mentést.
- **Figyelem:** a régi mentés, amelyben a CO₂ már 20% fölött van, betöltéskor azonnal game overbe fut.
