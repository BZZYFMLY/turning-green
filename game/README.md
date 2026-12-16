# Turnin' Green – az éles játék

Böngészős játék Phaser 4-gyel (felület, játékhurok), Three.js-szel (3D világ, építési kártyák, wiki) és Vite-tal. Sima JavaScript.
A [`../spec/`](../spec/) mappában lévő specifikáció a mérvadó; a megvalósítási terv: [`../plans/implementation-plan.md`](../plans/done/implementation-plan.md).

## Parancsok

```bash
npm install
npm run dev          # fejlesztői szerver a helyi hálózatnak is (--host), előtte a Firebase-emulátor, ha a .env.local kéri
npm run dev:game     # csak a fejlesztői szerver (a közös ../assets mappát olvassa)
npm run build        # éles build a dist/ mappába (base './')
npm run preview      # a dist/ kiszolgálása
npm run simulate     # a játéklogika szabály- és balanszellenőrzése Node-ban (böngésző nélkül)
npm run typecheck    # JSDoc típusellenőrzés a // @ts-check jelölésű fájlokra (logika, session, config, state, world, fx, kártyák, hang)
npm run footprints   # a src/config/footprints.js újragenerálása, ha egy modell mérete változik
```

A GitHub Pages a `npm run build -- --base=/<repo>/` paranccsal buildel (lásd `.github/workflows/deploy-pages.yml`); előtte a workflow
lefuttatja a `simulate` és a `typecheck` parancsot, és hiba esetén nem deployol.
Az alútvonalas build helyi ellenőrzése: `npx vite build --base=/turning-green/`, majd `npx vite preview --base=/turning-green/`
(Git Bash-ben mindkettő elé `MSYS_NO_PATHCONV=1` kell, különben az alútvonalból Windows-útvonal lesz).

## Hibakereső eszközök (csak helyben)

Csak a fejlesztői szerveren (`npm run dev`): az `npm run build`-ben az `import.meta.env.DEV` hamis, így ezek egyike sem kerül az éles buildbe.

- Egy kis piros **DEBUG** ablak bal lent (a fejlécére kattintva nyílik): beállítható a pénz, a tárolt energia és a CO₂ %, és bejelölhető, mely technológiák legyenek feloldva (UNLOCK ALL / LOCK ALL).
- `window.__tg` (game, services, settings, session) a böngészőkonzolhoz és az automatikus ellenőrzésekhez; a `session` a futó
  `GameSession`, játékon kívül `null`.

Játék közben az `F3` megmutatja az fps-t, a draw callokat és a háromszögek számát (minden buildben).

## Felépítés

| Mappa | Feladata |
|---|---|
| `src/config/` | a spec táblázatainak adatai: épületek, termékek, balansz, generált alapterületek |
| `src/sim/` | renderelőtől független logika (`Simulation`, dekorációk, függőség nélküli `Emitter`); Node-ban is fut. A `state`-et csak a `Simulation` metódusai írják (a debug panelnek és a szabályellenőrzésnek a `debugSet`). Eseményei név szerint: `sim.on('build', fn)`, a nevek a `SIM_EVENTS`-ben; ismeretlen névre hibát dob. A `Unit` objektumok a logikán kívül csak olvashatók |
| `src/session/` | `GameSession`: egy játékmenet (sim, world, a HUD/dashboard/pause/game over közti váltások, kijelölés, a dashboard oldalállapota, események); `PlacementController`: ghost és építés. Hangot nem ad ki: a `menu` és `placed` eseményeiből a `GameScene` csinál hangot |
| `src/state/` | mentési helyek és eszközszintű beállítások (`localStorage`, `turning-green:` előtag); betöltéskor a `migrateState` másolaton dolgozik, a sérült elemeket eldobja, a használhatatlan mentést elutasítja |
| `src/assets/` | `ModelLibrary`: minden GLB-t egyszer tölt be, a statikus modelleket anyagosztályonként összevonja, beolvassa a `Smoke_*` jelölőket |
| `src/world/` | Three.js világ. A `World` a közös világ-rendererrel rajzol (`createWorldRenderer`, a `services.worldRenderer`), és övé a kamera, a talaj, a ghost és a kijelölés, és ő fogja össze a `UnitViews`-t (épületek: instanced vagy animált, füstkivezetések, folt-árnyékok), a `DecorLayer`-t (dekorációk, közeli/távoli LOD) és az `Atmosphere`-t (fények, ég, kibocsátási köd, a nap árnyéktérképe) |
| `src/fx/` | készletből (pool) dolgozó füstrészecskék és részecske-extrák; `weather.js`: az időjárás-naptár (a mentés seedjéből és a játékidőből, renderelőtől független) |
| `src/cards/` | egyetlen közös renderer az építési (BUILD) kártyák és a wiki élő modelljeihez |
| `src/audio/` | zene, lerakási hangok, távolságfüggő gépzaj |
| `src/scenes/` | Phaser scene-ek: Boot, MainMenu, Wiki, Tutorial, Game, Hud, Dashboard (+ `dashboard/` oldalak: market, build, techTree, buildings, tutorial, wiki, settings), Pause, GameOver. A session a Game-é; a Hud, a Dashboard, a Pause és a GameOver `{ session }` formában kapja meg az indítási adatokban |
| `src/ui/` | kis UI-eszközkészlet, beállításpanel, mentési ablakok; a főmenü és a dashboard közös nézetei: `wikiView.js`, `tutorialView.js` |
| `src/i18n/texts.js` | **minden, a játékos által látott szöveg**, angolul és magyarul, egyetlen JavaScript objektumban (az épület- és terméknevek is; a `config/` nem tartalmaz szöveget) |
| `src/strings.js` | szövegkeresés az aktuális nyelven (`S.key`, `nameOf`, `productName`, ...) |
| `src/debug/` | helyi debug panel (csak a fejlesztői szerveren) |
| `src/services.js` | csak az oldal teljes élettartamára szóló objektumok (modellkönyvtár, világ-renderer, kártya-renderer, hang, DOM-gyökér); játékmenetenkénti állapot nincs benne |
| `scripts/` | szabályellenőrzés (`simulate.js`), alapterület-generátor, build-idejű GLB-tömörítés (`compressGlb.js`) |

Canvas-rétegek (mind a `#root`-ban, mindegyik egy WebGL-kontextussal az oldal teljes élettartamára): világ (Three.js, `services.worldRenderer`,
a futó `GameScene` `World`-je rajzol vele; játékon kívül rejtett), felület (Phaser, átlátszó), kártyák (Three.js, gazdája a `CardRenderer`,
átengedi az egeret). A világ renderer-e azért közös, mert játékmenetenként új kontextus nyitásakor kb. 16 menet után a böngésző a
legrégebbieket, köztük a Phaser felületét, eldobta. Egy hurok van: a Phaser lépteti a scene-eket, a scene-ek futtatják a logikát és hívják
a Three.js rendereléseket. Minden canvas a Phaser átméretezési eseményét követi: a Phaser a sajátját, a két Three.js canvast a `main.js` méretezi.
Ha egy kontextus mégis elveszik (driver-újraindítás), a `main.js` egy „töltsd újra az oldalt” üzenetet mutat.

## A spec által nem rögzített megvalósítási döntések

- A rácscella 5 m; az alapterületek a GLB befoglaló dobozaiból jönnek (`npm run footprints`). Az épületek 90°-onként forgathatók; a mentésben az `r` mező a negyedfordulatok száma, a méretet a `footprintOf(slug, r)` adja.
- A hótakaró egy közös shader-uniform (`world/snow.js`), amelyet a talaj és minden instanced épület/díszítés anyaga kap; a blob-árnyékok nem.
- A fejlesztői szerver a közös `../assets` mappát is figyeli (`vite.config.js`), így új ikon vagy modell újraindítás nélkül bekerül a glob-importokba.
- A feloldási ár és előfeltétel nélküli technológiák (szénbánya, olajkút, raktár, szélturbina, napelempark) a kezdéstől fel vannak oldva.
- A `DESTROY` (bontás) az épületért fizetett összeg felét adja vissza, a dekorációs bírsággal együtt; a kezdő épületek $0-t adnak vissza.
- A dekorációk mentésenkénti seedből jönnek; a kamera közelében (3×3 chunk) a teljes modell, távolabb egy low-poly helyettesítő látszik.
- Látótávolság: NEAR / MEDIUM / FAR = 260 / 420 / 700 m (méréssel hangolandó).
- A világ anyagai Lambert anyagok, és a világ canvasán nincs MSAA: Intel UHD (integrált) grafikán, 1080p-n, 50 épülettel mérve
  ettől 17–29 fps-ről 31–39 fps-re javult. A `?aa=1` összehasonlításhoz bekapcsolja az MSAA-t. A kártyák és a wiki megtartják az eredeti PBR anyagokat.
- A dashboard a `Tab`-bal vagy a HUD gombjával nyílik; az `Esc` először a lerakást szakítja meg, aztán bezárja a dashboardot vagy az infó ablakot, végül megnyitja a pause menüt.
- A kártyák és a wiki füstjének saját kis készlete van (modellenként 300 részecske), a világ PARTICLE QUALITY keretén kívül.
- Nyelv: angol vagy magyar, a beállításokban választható; alapból a böngésző nyelve. A választás csak akkor tárolódik, ha a játékos kiválaszt egyet.
  A logika okkódokat ad vissza (pl. `noMoney`), ezeket a felület fordítja le. Új nyelv = egy új blokk a `texts.js`-ben.
- A CO₂ százalékban látszik: 100% = 6 240 pont (`BALANCE.co2Full`); 15%-tól (`co2Warn`) a HUD-érték pirosan villog, 20%-nál
  (`co2Lethal`) vége a játéknak: mentés nincs, csak MAIN MENU vagy CONTINUE egy másik mentéssel.
- A tech tree teljes méretben, saját Phaser kamerában rajzolódik, amely az oldalra vágja; húzással mozgatható, görgővel nagyítható.
- Rátét-egységek: a kotrók szén- vagy uránbányán állnak, a járművek raktáraknál (a helyeket a `config/attachments.js` tartalmazza, a modellszkriptekből
  mérve). Nem foglalnak cellát; a gazdaépület lebontása őket is eltávolítja. A régi, szabadon álló példányok árát betöltéskor visszakapja a játékos.
- A részecske-extrák (láng, szikra, por, gáztisztító-gőz, levelek, pollen, pára, építési por, eső, hó) az `fx/WorldEffects.js`-ben futnak
  az `fx/extras.js` beállításaival, csak PARTICLE QUALITY = HIGH-tól. A láng minden `Smoke_Flare*` jelölőt követ. A debug panelen
  RAIN / SNOW / CLEAR gombok vannak.
- Éles build: a `dist/` GLB-i meshopt-tal tömörített másolatok (kvantált attribútumok + `EXT_meshopt_compression`,
  `scripts/compressGlb.js`, 16,3 MB → 5,1 MB); az `assets/models/` forrásai és a fejlesztői szerver tömörítetlenek maradnak.
  A `ModelLibrary` dekódolja őket, az összevonás előtt a kvantált attribútumokat visszaalakítja lebegőpontosra, a skinnelt mesh-eket
  pedig a csontjaikon keresztül süti be. A Phaser és a Three.js külön chunk. A zene (3,0 MB) a betöltőképernyő után töltődik le, és a dekódolás után indul.
- Az építési kártyák minden megjelenített modellből egy klónt és egy 300 részecskés füstkészletet tartanak meg az oldal teljes élettartamára
  (a wiki minden modellt megjeleníthet); ezt bele kell számolni a memóriakeretbe.
- Típusellenőrzés: JSDoc + `// @ts-check` a logikában, a session-ben, a `world/`, `fx/`, `cards/`, `assets/` és `audio/` modulokban, `npm run typecheck`
  (a TypeScript és a `@types/three` csak fejlesztői függőség, ellenőrzőként; a játék sima JavaScript marad). A scene-ek és a `ui/` még nincsenek bevonva.
- A felület a `Ui` mintával épül (törlés + újraépítés), de csak átméretezéskor, nyelvváltáskor és szerkezeti változáskor; a gyakran frissülő
  értékek (HUD, infó ablak, dashboard oldalak) a meglévő szövegobjektumokat írják át (`setText`/`setColor`).
- Hangfájlok (2026-12-05): MP3, joint stereo (a mono mono marad), eredeti mintavételi frekvencia, borítókép nélkül; zene 128 kbps,
  effektek 96 kbps CBR (7,8 MB → 4,2 MB, a hosszuk mintára pontos, így a loopok időzítése nem változik). Készült:
  `ffmpeg -i <be> -map 0:a -c:a libmp3lame -b:a <128k|96k> -joint_stereo 1 -compression_level 0 <ki>`; a korábbi,
  nagyobb bitrátájú fájlok a git előzményekben vannak.
