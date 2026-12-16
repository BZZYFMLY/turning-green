# Játékosi visszajelzések – 1. kör (2026-12-06)

Forrás: egy tesztelő Discord-üzenetei. A pontokat a felhasználóval egyenként egyeztettük; ez a terv a döntéseket és a megvalósítás lépéseit rögzíti.
Ág: `feedback-round-1`.

## Döntések

| # | Visszajelzés | Döntés |
|---|---|---|
| 1 | „Nem tudok légtisztítót építeni” | Az oka a pénz volt (felold. 700 + építés 1500 > 1000 $ kezdőtőke). A **száraz szűrő** olcsóbb lesz (felold. 300, építés 800), és a HUD egyszer tippet ad, ha a CO₂ nő, de nincs szűrő. |
| 2 | Épületek között 1 cella szünet; a szűrő a mellette állót tisztítsa | **Kötelező 1 cella térköz** az épületek között (a rátétek kivételek). A szűrő azokat tisztítja, amelyek legfeljebb 1 cellányira vannak tőle (átlósan is). A régi mentések egymáshoz érő épületei maradnak, és továbbra is tisztítva vannak. |
| 3 | Időgyorsítás 2× és 5× | **1× / 2× / 5×** kapcsoló a HUD-on a szünet mellett, billentyű: 1 / 2 / 3. A szimuláció (és vele a napok és az időjárás) gyorsul; nem mentjük. |
| 4 | Eső 5 naponta, hó 9 havonta; az eső hóba váltott | **Naptárhoz kötött időjárás:** eső kb. 5 játéknaponta, hó kb. 30 naponta, a mentés seedjéből és a játékidőből számolva (gyorsítással együtt gyorsul, betöltés után folytatódik). Eső és hó sosem fedi egymást, így nem vált át. |
| 5 | Havazáskor fehéredjen ki a táj | **Shaderes hótakaró, új modellek nélkül:** havazás alatt a talaj és minden felfelé néző felület (fák, bokrok, tetők) fokozatosan fehér lesz, utána elolvad. Minden részecskeszinten működik. |
| 6 | Mindent elad gomb | **ELAD MINDENT** gomb a STATISTICS oldal ELADÁS részén; a beállított üzemi tartalékot megtartja. |
| 7 | Kiégett fűtőanyag foglaljon helyet, drága elszállítás | A kiégett fűtőanyag a **közös raktárban** van, 1 egység = 10 hely; az automatikus elszállítás **150 $/egység**. Pénz nélkül felhalmozódik, és kiszorítja az árut; teli raktárnál az atomerőmű leáll. |
| 8 | „Lerombolom az olajkutat → győztél” | Nem kell. |
| 9 | Beállítások gomb a dashboard menüben | Nem kell (a felhasználó nem kérte). |
| 10 | Wiki a dashboard oldalsó menüjében | **WIKI lap** a dashboardon (ugyanaz a nézet, mint a főmenüs Wiki). |
| 11 | Tech tree: kattintásra jelölje az előfeltételeket és a ráépülőket | **Két színnel:** a kijelölt technológia közvetlen előfeltételei és a hozzájuk vezető vonalak egy színnel, a rá közvetlenül épülők egy másikkal; a többi halványabb. |
| 12 | Több dekoráció | **Sűrűbb dekoráció** (chunkonként 4–8 próbálkozás 2–5 helyett). A mentések dekorációi új elrendezést kapnak; ami betöltéskor épület alá kerülne, az eltűnik (bírság nélkül). |
| 13 | Dekoráció forgatás, nem ismétlődő szomszédok | Nem kell (a felhasználó nem választotta). |
| 14 | Állatvilág, új dekorációváltozatok | **Későbbre:** új 3D modellek kellenek (Blender MCP most nem érhető el). |
| 15 | Több zene, választható | **Választó most, számok később:** zenelista a kódban; 2+ szám esetén a beállításokban megjelenik a választó. |
| 16 | Gazdasági motor vizsgálata (prompt) | **Külön feladat**, ezek után. |
| – | Prezentáció szövege, „plan fül”, git pull | Nem játékfunkció; nincs teendő. |

## Megvalósítás

1. **Szimuláció** (`game/src/sim/simulation.js`, `config/*.js`)
   - `canPlace`: új `tooClose` ok, ha egy nem-rátét épület 0 cellányira (érintkezve) van.
   - `relink`: a szűrő hatótávja a legfeljebb 1 cellás rés (Chebyshev-távolság).
   - `speed` (1 | 2 | 5) a `advance`-ben.
   - `sellAll()`.
   - Kiégett fűtőanyag: `space: 10` a terméken, `used()` súlyozva, a külön 100-as tár megszűnik, díj 150 $.
   - Betöltéskor az épületek alá eső dekorációk törlődnek.
   - `scripts/simulate.js` frissítése (térköz, hatótáv, kiégett fűtőanyag, sebesség, mindent elad).
2. **Dekoráció** (`sim/decor.js`): több próbálkozás chunkonként.
3. **Időjárás** (`fx/weather.js` új, `fx/WorldEffects.js`, `world/snow.js` új, `world/World.js`, `world/InstancedBatch.js`): determinisztikus menetrend, hótakaró uniform a Lambert anyagokba injektálva; a debugpanel gombjai felülírják.
4. **HUD** (`scenes/HudScene.js`, `scenes/GameScene.js`): sebességgombok, 1/2/3 billentyűk, szűrő-tipp; a toast időtartama paraméter.
5. **Dashboard**: WIKI lap (`ui/wikiView.js` közös nézet, `scenes/WikiScene.js` is ezt használja), tech tree kiemelés, ELAD MINDENT gomb.
6. **Zene** (`audio/AudioController.js`, `state/settingsStore.js`, `ui/SettingsPanel.js`): `MUSIC_TRACKS` lista, `musicTrack` beállítás.
7. **Szövegek** (`i18n/texts.js`, EN + HU) és **spec** frissítése (`spec/buildings-and-tech-tree.md`, `spec/dashboard.md`, `spec/lighting-shadows-particles.md`, `spec/pause-menu.md`).
8. Ellenőrzés: `npm run simulate`, `npm run typecheck`, `npm run build`, böngészős próba.

## Kiegészítés: épületek forgatása (2026-12-06)

A felhasználó kérésére: `R` / `Shift+R` és ⟳ gomb a lerakási sávban, 90°-onként. Mentés: `PlacedBuilding.r` (1–3, 0-nál nincs mező). Közös méretfüggvény: `footprintOf(slug, r)` és `yawOf(r)` a `config/buildings.js`-ben; ezt használja a szimuláció (mezők, térköz, szűrő, bírság), a ghost, a modellek, a rátéthelyek (`slotPose`) és az effektek. Lerakott épület nem forgatható.

## Kiegészítés: MARKET, BUILDINGS, SETTINGS, jelölők (2026-12-06)

- `STATISTICS` → `MARKET` (`scenes/dashboard/marketPage.js`); az eladás lejjebb került, a `SELL ALL` felső éle a kördiagram tetejével egy vonalban.
- Uránérc (10 $) és reaktorfűtőanyag (220 $) eladható (árak: javaslat). A kiégett fűtőelem utolsó sor `REMOVE` gombbal: kézi elszállítás 10 $/db, nincs automatikus elszállítás, a `SELL ALL` nem viszi el, 10 raktárhelyet foglal.
- Új `BUILDINGS` lap (`buildingsPage.js`): épületenként kártya koordinátával, nyíl (kameraugrás) és szem (HUD-jelölő) ikonnal. A jelölő a képernyő szélén, az épület irányában jelenik meg, ha az épület nincs a képernyőn (`HudScene.updateMarkers`).
- `SETTINGS` lap a `WIKI` alatt (ugyanaz a panel, mint a főmenüben). Kamerakoordináta a HUD-on a raktár mellett.

## Kiegészítés: ikonok, jelölőirány, útmutató (2026-12-06)

- Saját ikonok: `uranium-ore`, `reactor-fuel`, `spent-fuel` (`assets/icons/`, SVG-forrás: `assets/icons/src/`).
- A HUD-jelölők iránya a kamera koordinátarendszeréből (`World.viewOf`): a távoli vágósík mögötti épületek miatt eddig fordítva mutattak.
- A BUILDINGS oldal áthúzott szeme ugyanolyan színű, mint a nyitott.
- Szöveges útmutató 10 fejezettel (`spec/tutorial.md`, `ui/tutorialView.js`): főmenü `TUTORIAL` gomb és irányítópult-lap a `WIKI` felett.

## Kiegészítés: kotró, díszítésikonok, fejlesztői szerver (2026-12-06)

- Kotró (`assets/models/excavator/`): a kanál megfordítva (backhoe), a karhenger a gém tetején a kar sarkát tolja, a kanálhenger a kar külső oldalán; hengerhosszak a löketből; a földet érő kulcskockákon a gém szöge számolt. QA átment; a játék lábnyom-táblájában a magasság 4,0 → 4,4 m.
- A Blender MCP ebben a munkamenetben nem csatlakozott: a `.mcp.json` a szervert a `.\turning-green\.venv\...` relatív úton keresi, ami csak a `c:\development` mappából indítva helyes. A modell a telepített Blender 5.2 parancssorával készült (ugyanaz a `bpy` kód). **Nyitott döntés:** a `.mcp.json` útvonalának javítása.
- Saját ikonok a díszítésnek (`forest`, `tree-field`, `bush-field`, `lake`); a Wiki listájában látszanak.
- A Vite fejlesztői szerver az `../assets` mappát is figyeli: új ikon vagy modell újraindítás nélkül bekerül (eddig az urán-ikonok emiatt nem látszottak a futó szerveren).

## Későbbre

- Állatok (nyúl, őz, medve) kóborlása az épületeket kerülve – Blender-modellek a `model-script-and-scale-sheet` szabály szerint.
- Dekorációváltozatok, havas modellváltozatok.
- További zeneszámok (fájl az `assets/music/` alá + egy sor a `MUSIC_TRACKS`-ben).
- ~~A gazdasági motor vizsgálata~~ → [`plans/done/economy-review.md`](./economy-review.md).
