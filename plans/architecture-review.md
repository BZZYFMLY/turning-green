# Architektúra-review – `game/` (2026-12-05)

Az `a0642e4` állapot (a 2026-12-05-i refaktor utáni `main`) áttekintése. Hatókör: a `game/` éles kód (≈4 900 sor JS),
a build és a deploy. A `study/` és az `assets/` modelljei nem részei.

**Ellenőrizve:** `npm run simulate` (minden ellenőrzés átment), `npm run typecheck` (hiba nélkül), `npm run build` (sikeres;
Phaser 1,37 MB, Three.js 0,67 MB, játékkód 125 kB minified). A WebGL-kontextus hibát (1. pont) headless Chromiumban
(SwiftShader) futtatott Playwright szkripttel reprodukáltam. A többi megállapítás kódolvasásból származik, futtatással nem ellenőriztem.

## Állapot (javítva, 2026-12-05)

| # | Megállapítás | Megoldás |
|---|---|---|
| 1 | WebGL-kontextus játékmenetenként | `createWorldRenderer()` (`src/world/World.js`): a világ renderer-e page-lifetime (`services.worldRenderer`), a `World` csak használja; a `main.js` méretezi, és `webglcontextlost` esetén „töltsd újra” üzenetet mutat. Ellenőrizve: 20 menet után sem vész el egyik kontextus sem. |
| 2 | Dashboard oldalállapot | `GameSession.dashboardMemory`; új játékmenet tiszta állapottal indul. |
| 3 | GPU-takarítás | `Atmosphere.dispose()` (fények, árnyéktérkép), `UnitViews.dropAnimated()` (`uncacheRoot`, kivétel a jelenetből). |
| 4 | CI | A deploy workflow a build előtt futtatja a `simulate`-et és a `typecheck`-et. |
| 5 | UI újraépítés | Az infó ablak egyszer épül fel, utána csak `setText`/`setColor`; új épület vagy más sorok esetén épül újra. Az eladás már nem építi újra a dashboard oldalát (az oldalak maguk frissítik az értékeket). |
| 6 | Két eseményrendszer | `src/sim/events.js`: név szerinti `Emitter`, ismeretlen névre hibát dob; `SIM_EVENTS` felsorolva. |
| 7 | Rétegek közti szivárgás | `world.hideGhost()`/`hasGhost`; `Unit.slug`, `sim.unitsOf()`, `sim.unlockedList()`; a session nem hív hangot (`menu`/`placed` események, a `GameScene` fordítja hanggá). |
| 8 | Típusellenőrzés | `@ts-check` a `world/`, `fx/`, `cards/`, `assets/`, `audio/` modulokban és a `strings.js`-ben; `@types/three` fejlesztői függőség. A scene-ek és a `ui/` még nincsenek bevonva; a `strict`/`strictNullChecks` nincs bekapcsolva (globális kapcsoló, külön feladat). |
| 9 | Apróságok | Gyorsítótárazott szövegcsoportok; a `step()` csoportjai és összegei a `relink()`-ben készülnek; a `migrateState` másolaton dolgozik, típusellenőriz, a sérült elemeket eldobja; a nevek és hatásszövegek csak a `texts.js`-ben vannak; a `simulate.js`-ben mentési és eseményteszt. |

## Összkép

Az alapszerkezet jó, és a spec szabályainak megfelelő:

- **Tiszta rétegek.** A `sim/` és a `config/` nem importál sem Phasert, sem Three.js-t, Node-ban fut, és van rá
  szabályellenőrző szkript (`scripts/simulate.js`). A `World` csak olvassa a szimulációt, eseményekre frissül.
- **Egy játékhurok.** A Phaser lépteti a scene-eket, a `GameScene.update` hívja a logikát és a két Three.js renderelést;
  nincs második `requestAnimationFrame`.
- **Egyértelmű tulajdonlás.** Az oldal teljes élettartamára szóló objektumok a `services`-ben vannak, a játékmenetenkénti
  állapot a `GameSession`-ben, amit a felső scene-ek a launch adatban kapnak meg. A `World` három részre bontása
  (`UnitViews`, `DecorLayer`, `Atmosphere`) olvasható.
- **Megosztott kártya-renderer.** A `BUILD` kártyák és a wiki egy WebGL-kontextust használnak scissor-viewportokkal, ahogy a spec kéri.
- **Robusztus perzisztencia.** Projekt-előtagos `localStorage`-kulcsok, verziózott mentés, migráció, validált beállítások.
- **i18n.** A logika okkódokat ad vissza, a fordítás a felületen történik.

A lenti problémák többsége a **játékmenetek közötti életciklusban** (új játék, kilépés, betöltés) és a **felület
újraépítési mintájában** van, nem az alapstruktúrában.

## Megállapítások

Súlyosság: **magas** = a játékos által észlelhető hiba; **közepes** = rejtett hiba vagy karbantartási kockázat; **alacsony** = tisztítás.

### 1. Magas – Minden játékmenet új WebGL-kontextust nyit, ami a felület elvesztéséhez vezet

`GameScene.create()` minden alkalommal `new World(...)`-ot hoz létre, ami `new THREE.WebGLRenderer(...)`-t, vagyis új
WebGL-kontextust nyit (`src/world/World.js:33`). A `World.dispose()` meghívja a `renderer.dispose()`-t, de ez a
Three.js-ben **nem adja vissza a kontextust**; az csak a szemétgyűjtéskor szabadul fel, ha egyáltalán.

Reprodukálva: 20× egymás után NEW GAME → QUIT TO MAIN MENU (a dev szerveren a `window.__tg` segítségével). A böngésző
közben 8× kiírta: `Too many active WebGL contexts. Oldest context will be lost.` A végén **a Phaser felület és a
kártya-renderer kontextusa is elveszett** (`isContextLost() === true`). Ez a kettő a legrégebbi, ezért a böngésző ezeket dobja
el elsőként: a menü és a HUD eltűnik, és csak oldal-újratöltés segít. Egy ültő helyben többször mentést betöltő vagy
újrakezdő játékos (game over → CONTINUE) belefuthat.

Javaslat, preferált sorrendben:

1. **A világ renderer-e legyen az oldal teljes élettartamára szóló objektum** (a `services`-ben, mint a `cards`), és a `World`
   csak a jelenetet, a kamerát és a tartalmat birtokolja. Ez illik a meglévő tulajdonlási modellhez is: a canvasok
   száma és sorrendje így rögzített, a `main.js` méretezi mindhármat.
2. Ha a renderer maradna játékmenetenkénti: a `dispose()`-ban `renderer.forceContextLoss()` a `renderer.dispose()` előtt.

Mindkét esetben érdemes a `webglcontextlost` eseményt is kezelni legalább egy „töltsd újra az oldalt” üzenettel.

### 2. Közepes – A dashboard oldalállapota átszivárog a játékmenetek között

`src/scenes/DashboardScene.js:18`: a `memory` (aktív oldal, eladási arányok, görgetés, tech tree kamera, kijelölt kártya)
modulszintű konstans. A komment szerint „a session-ön belül” él, valójában az oldal teljes élettartamára szól: új
játékban vagy egy másik mentés betöltése után is a korábbi eladási csúszkák, kijelölések és tech tree nézet jelennek meg.

Javaslat: a `memory` legyen a `GameSession` mezője (pl. `session.dashboardMemory`), így a session-nel együtt keletkezik és szűnik meg.

### 3. Közepes – Hiányos GPU-takarítás a `World`-ben

- Az `Atmosphere`-nek nincs `dispose()` metódusa; a nap árnyéktérképe (`sun.shadow.map`, 1024² render target) nem szabadul
  fel. Javaslat: `Atmosphere.dispose()` → `this.sun.shadow.dispose()`, a `World.dispose()` hívja.
- `UnitViews.remove()`/`dispose()`: az animált klónok mixerére nincs `uncacheRoot()`, és a `dispose()` nem veszi ki
  a klónokat a `root`-ból. A megosztott geometria miatt ez kis tétel, de az 1. pont javítása után (közös renderer) számítani fog,
  mert akkor a leállított session maradványait már nem viszi el a kontextus elvesztése.

### 4. Közepes – A CI tesztek nélkül deployol

A `.github/workflows/deploy-pages.yml` csak `npm ci` + `npm run build` lépésből áll. A meglévő, gyors és böngésző nélküli
ellenőrzések (`npm run simulate`, `npm run typecheck`) nem futnak, így egy balanszot vagy szabályt elrontó merge is kikerül
a GitHub Pagesre. Javaslat: a build előtt két lépés, `npm run simulate` és `npm run typecheck` (együtt néhány másodperc).

### 5. Közepes – A felület 400 ms-onként újra létrehozza az objektumokat

A `Ui` minta (minden képernyő `clear()` + teljes újraépítés) átméretezéskor és nyelvváltáskor rendben van, de néhány
helyen időzítve fut:

- `HudScene.update`: a nyitott infó ablak 400 ms-onként teljesen újraépül (`drawInfo`), ami minden alkalommal ~20 Phaser
  `Text` objektumot (mindegyik saját canvas textúrával) és `Graphics`-ot töröl és hoz létre.
- A dashboard minden `build`/`destroy`/`unlock`/`sell` eseményre a teljes oldalt újraépíti (`pageDirty`), az eladás gombjaira is.

A 30 fps-es cél integrált GPU-n szoros (README: 31–39 fps mérve), ezért ez a GC- és textúrafeltöltési terhelés
számíthat. Javaslat: az infó ablak egyszer épüljön fel, és a frissítés csak `setText`/`setColor` legyen (ahogy a HUD
felső sávja a `set()`-tel már így működik). Mérni érdemes előtte és utána (F3).

### 6. Közepes – Két eseményrendszer, eltérő mintával

A `Simulation` saját `on(fn)` listát használ, ahol egy listener minden eseményt megkap, és a `type` alapján szűr (`if (e.type === ...)`),
a `GameSession` viszont Phaser `EventEmitter` névvel ellátott eseményekkel. A feliratkozók (World, Dashboard, Session)
emiatt minden szimulációs eseményre lefutnak, és egy elgépelt eseménynév csendben semmit nem csinál.
Javaslat: a `Simulation` kapjon egy kis, függőség nélküli, név szerinti emittert (`on(type, fn)`), hogy Node-ban is
fusson. Az eseménynevek egy helyen, konstansként legyenek felsorolva (JSDoc-típussal).

### 7. Alacsony – Kiszivárgó belső részletek a rétegek között

- A `PlacementController.hidePreview()` közvetlenül a `world.ghost.visible`-t írja; a ghost a `World` belső része. Javaslat: `world.hideGhost()`.
- A `World`, a `UnitViews` és a dashboard oldalai a `Simulation` belső, módosítható `Unit` objektumait olvassák
  (`u.p.slug`, `u.ratio`, `u.scrub`, `sim.units`), a debug panel pedig a `sim.state.unlocked`-et. Működik, de így
  a `Unit` alakja de facto nyilvános API. Ha nő a kód, érdemes egy szűk, csak olvasható nézetet (pl. `sim.unitsOf(slug)`,
  `unit.slug`) kitenni, és a `Unit`-ot `@ts-check` típussal exportálni.
- A `GameSession` `@ts-check`-es, de Phasertől és a `services.audio`-tól függ; a hang (`setMusicDuck`) mehetne eseményen át,
  így a session tisztán a játékmenet-folyamatot írná le.

### 8. Alacsony – Gyenge típusellenőrzés

A `jsconfig.json`-ban `strict: false` és `checkJs: false` van, és csak 10 fájlban szerepel `// @ts-check` (a logika, a session és a state).
A `World`, a scene-ek és a `Ui` nincsenek ellenőrizve, pedig a hibák zöme a rétegek határán szokott keletkezni.
Javaslat: fokozatosan a `world/` és a `session/` felé bővíteni, a `strictNullChecks` előbb a `sim/`-ben.

### 9. Alacsony – Apróságok

- `strings.js`: az `S` proxy minden csoportos hozzáféréskor új `Proxy`-t hoz létre (`S.hud.x` minden frame-ben). Ez olcsó, de
  nyelvenként gyorsítótárazható.
- `Simulation.step()` (10×/s): minden lépésben több `filter`, `Object.fromEntries`, és termékenként `demandPerMinute` (O(termék × épület)).
  50 épületnél elhanyagolható, de a termelők/fogyasztók listái `relink()`-kor előre kiszámolhatók.
- `migrateState` a kapott objektumot helyben módosítja, és nem ellenőrzi a mezők típusát (pl. egy sérült `buildings[k].i`).
  Kézzel szerkesztett vagy sérült mentésnél egy alapszintű típusellenőrzés hasznos lenne (a hibát a főmenü már megjeleníti).
- A `buildings.js` angol `name`/`effect` mezői és az `i18n/texts.js` fordításai részben megismétlik egymást; a debug panel a `config`-beli
  angol nevet mutatja. Ha az `en` szövegek a `texts.js`-ben teljesek, a `config` mezői törölhetők, így egy helyen lesz minden szöveg.
- A mentésekhez nincs ellenőrzés a `simulate.js`-ben (pl. snapshot → JSON → `migrateState` → `Simulation` ugyanazt az állapotot adja,
  és egy régi, szabadon álló kotrót visszatérít). Kicsi, gyors teszt lenne.

## Javasolt sorrend

| # | Teendő | Méret |
|---|---|---|
| 1 | A világ renderer-e page-lifetime (vagy `forceContextLoss`), `webglcontextlost` kezelése | kicsi–közepes |
| 2 | A `memory` átkerül a `GameSession`-be | kicsi |
| 3 | `simulate` + `typecheck` a deploy workflow-ban | kicsi |
| 4 | `Atmosphere.dispose()`, mixer-takarítás | kicsi |
| 5 | Az infó ablak és a dashboard részleges frissítése újraépítés helyett (méréssel) | közepes |
| 6 | Név szerinti sim-események, a belső részletek elrejtése, `@ts-check` bővítése | közepes, fokozatos |

Az 1–4. pont együtt kis, jól körülhatárolt változtatás, és a játékos által észlelhető hibákat javítja; az 5–6. pont
a karbantarthatóságról szól, és ráér a következő nagyobb funkció mellé.
