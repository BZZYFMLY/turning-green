# Környezet: füst a modelleken

Kapcsolódó specek: [Fény, árnyék és részecskék](./lighting-shadows-particles.md) (renderelés, teljesítmény) · [Pause menü – Settings](./pause-menu.md#settings) (grafikai csúszka) · [Technológiai stack](./tech-stack.md) · [Épületek és tech tree](./buildings-and-tech-tree.md) · [Játékmeneti dilemma](./game-dilemma.md)

Ez a dokumentum azt rögzíti, **hol** és **hogyan** füstölnek a modellek. A jelölés konvenciója és a jelenlegi viselkedés itt van; a játékbeli technika és a részecskekeret a [részecske-specben](./lighting-shadows-particles.md). A „Static” projektek a `study/` mappa projektjeit jelentik.

## Követelmény

**A füst és a részecskék kötelező, alapból bekapcsolt alapfunkció, nem opcionális látványelem.** A játék nélkülük nem számít késznek.

1. **Minden modell füstöl minden olyan ponton, ahol füsthely van jelölve.** A játékban és a modellnézegetőkben is.
2. A füsthelyek a modellből olvasandók ki. Modellenkénti kézi lista vagy kódba írt koordináta nem lehet a forrás.
3. Új jelölt modell kódmódosítás nélkül füstöljön.
4. Egy modell minden példánya saját kibocsátási pontokat kap; a lerombolt példányé megszűnik.
5. A jelölő a modellel együtt mozog (áthelyezés, forgatás, csontanimáció; lásd [Animációk](./animations.md)). A járművek állnak.
6. A füst és a többi részecske grafikai igényét a játékos a menü csúszkájával állíthatja.
7. A játék **dedikált GPU nélküli gépeken is jól fusson**, a füsttel együtt.

## Jelölés

A füsthely egy üres objektum (Blender Empty, glTF-ben mesh nélküli node) a kibocsátó nyílás fölött. A szabály forrása a `model-script-and-scale-sheet` skill.

- **Név:** `Smoke_<Rész>` (pl. `Smoke_Stack`, `Smoke_CoolingTower_A`, `Smoke_Exhaust`).
- **Felismerés futásidőben:** a név `Smoke_` kezdetű **és** `node.userData.emitter === 'smoke'`.
- **Export:** `export_extras=True`, a jelölő is benne van az exportált kijelölésben.
- **Szülő:** lehet gyökér szintű, a modell gyökere alatt (járművek) vagy csonthoz kötött (`excavator`: `Swing`).

| Extras mező | Jelentés |
|---|---|
| `emitter` | mindig `"smoke"` |
| `rate` | részecske / másodperc |
| `radius` | a kibocsátó kör sugara (m); a kezdőméret ennek kétszerese |
| `speed` | emelkedési sebesség (m/s) |
| `life` | élettartam (s) |
| `grow` | méretszorzó az élettartam végére |
| `color` | hex szín |

## Jelenlegi viselkedés

Referencia: `study/all-assets/src/main.js`; ugyanez a rendszer, kisebb kerettel, a saját study nézegetőkben is fut. A kibocsátó helyét képkockánként a jelölő aktuális világpozíciója adja (az `uranium-mine` nézegetőben még csak betöltéskor). A study nézegetőkben nincs grafikai csúszka.

- Egy közös, poolozott `THREE.Points` saját shaderrel: kerek, lágy szélű pöttyök, `depthWrite` nélkül.
- Indulás: véletlen pont a `radius` sugarú vízszintes körön, a jelölő magasságában.
- Sebesség: függőlegesen `speed` × 0,8–1,2, kis oldalirányú szórással; az emelkedés az élettartam végére 35%-kal lassul.
- Szél: állandó `(0.45, 0, 0.12)`, a részecske korával arányosan erősödik.
- Méret: `2·radius` → `2·radius·grow`, lineárisan. Élettartam: `life` × 0,85–1,15.
- Átlátszóság: az élettartam első 8%-ában felfut, majd elhalványul; csúcs legfeljebb kb. 0,5.
- Betöltéskor előmelegítés, hogy a füst azonnal látszódjon (8 s, ill. 6 s).

| | `all-assets` | `uranium-mine` nézegető |
|---|---|---|
| Pool | 4000 | 600 |
| Alapérték hiányzó mezőnél (`rate` / `radius` / `speed` / `life` / `grow` / `color`) | 6 / 0.4 / 1.2 / 6 / 3 / `#555555` | 6 / 0.3 / 1.2 / 5 / 3 / `#cfd8cc` |
| Pontméret `devicePixelRatio`-val | igen | nem |
| Szünet gomb megállítja a füstöt | igen | nincs ilyen (csak a forgatás állítható meg) |

A játékba átvett változatban egy közös alapérték-készlet legyen (javaslat: az `all-assets` értékei).

## Jelölt modellek

13 modell, összesen 22 jelölő (a 27 modellből). A `.blend` és a `.glb` jelölői egyeznek; a `truck` kivétel (lásd lent).

| Modell | Db | Jelölők (`rate` / `radius` / `speed` / `life` / `grow`, szín) | `all-assets` | Saját study nézegető |
|---|---|---|---|---|
| `excavator` | 1 | `Smoke_Exhaust` 4 / 0.14 / 1.4 / 3 / 2.5, `#3b3b3f` | füstöl, követi a `Swing` mozgást | füstöl |
| `factory` | 2 | `Smoke_ChimneyA` 7 / 0.45 / 1.3 / 6 / 3.2, `#3b3b3f` · `Smoke_ChimneyB` 5 / 0.38 / 1.1 / 5.5 / 2.8, `#4a4a4e` | füstöl | füstöl |
| `gas-drilling-rig` | 2 | `Smoke_Exhaust1`, `Smoke_Exhaust2` 4 / 0.18 / 1.2 / 3.5 / 2.4, `#55555a` | füstöl | füstöl |
| `nuclear-plant` | 2 | `Smoke_CoolingTower_A`, `_B` 12 / 1.41 / 1.2 / 7.5 / 3, `#e8eaec` | füstöl | füstöl |
| `oil-drilling-rig` | 2 | `Smoke_Exhaust_A`, `_B` 5 / 0.12 / 1.6 / 3.5 / 3, `#3b3b3f` | füstöl | füstöl |
| `oil-refinery` | 2 | `Smoke_Stack` 9 / 0.385 / 1.7 / 6.5 / 3.2, `#3b3b3f` · `Smoke_Flare` 14 / 0.2 / 2.2 / 5.5 / 4, `#1d1d20` | füstöl | füstöl |
| `power-station` | 3 | `Smoke_Stack` 9 / 0.375 / 0.8 / 7 / 3.5, `#3b3b3f` · `Smoke_CoolingTower_A`, `_B` 12 / 1.44 / 0.6 / 7.5 / 3, `#e8eaec` | füstöl | füstöl |
| `powerplant` | 2 | `Smoke_Stack` 9 / 0.2 / 1.6 / 7 / 3.5, `#3b3b3f` · `Smoke_CoolingTower` 12 / 1.105 / 1.2 / 7.5 / 3, `#e8eaec` | füstöl | füstöl |
| `semi-truck` | 1 | `Smoke_Exhaust` 9 / 0.1 / 1.5 / 2.8 / 8, `#8a8a90` | füstöl | nincs nézegető |
| `tanker-truck` | 1 | `Smoke_Exhaust` 9 / 0.1 / 1.5 / 2.8 / 8, `#8a8a90` | füstöl | füstöl |
| `truck` | 1 | `Smoke_Exhaust` 9 / 0.1 / 1.5 / 2.8 / 8, `#8a8a90` | füstöl | nincs nézegető |
| `uranium-enrichment-plant` | 1 | `Smoke_Stack` 6 / 0.3 / 1.4 / 5.5 / 3, `#d8d8dc` | füstöl | füstöl |
| `uranium-mine` | 2 | `Smoke_Vent` 6 / 0.3 / 1.3 / 5 / 3, `#cfd8cc` · `Smoke_Generator` 4 / 0.12 / 1 / 3.2 / 2.6, `#55585a` | füstöl | füstöl |

Ellenőrzés: az érintett projektek `vite build`-je sikeres. Az `all-assets`, az `excavator` és az `uranium-enrichment-plant` nézegetőt headless Chrome-ban (szoftveres WebGL) is ellenőriztük; a kotrógép új részecskéi a forgó kipufogónál születnek. A `factory`, `powerplant`, `power-station`, `nuclear-plant`, `gas-drilling-rig`, `oil-drilling-rig`, `oil-refinery` és `tanker-truck` nézegetőt headless Edge-ben (szoftveres WebGL) ellenőriztük; a gázfúró füstje nagyon halvány. Nem ellenőriztük: valódi GPU, FPS, nagy DPI, kezelőgombok és átméretezés, a pontméret-korlát közeli nézetben, Pages telepítés.

A 22 jelölő egyszerre kb. 1000 élő részecske (`rate` × `life`), ez belefér az `all-assets` 4000-es poolméretébe; a játék részecskekeretét viszont több épületpéldánynál már ritkítással kell tartani (lásd [Grafikai csúszka és teljesítmény](#grafikai-csúszka-és-teljesítmény)).

## Ismert hiányosságok

**Nézegetők**

- `semi-truck`, `truck`: nincs saját nézegetőjük; az `all-assets`-ben füstölnek.
- `truck`: nincs `.blend` fájlja a modellmappában; a jelölőt a `truck_smoke.py` közvetlenül a GLB-be írja. Egy újraexportálás eltüntetheti.
- `uranium-mine` nézegető: a pontméret nem számol a `devicePixelRatio`-val, nagy felbontású kijelzőn kisebb a füst.

**Jelölő nélküli modellrészek (eldöntve: nem kapnak jelölőt)**

| Modell | Rész |
|---|---|
| `scrubbers` | a két mosótorony tetején lévő kürtő |
| `scrubber-dry` | 17 m-es kémény |
| `coal-mine` | a gépház téglakéménye, a generátorház kipufogója, a parkoló dömper kipufogója |
| `nuclear-plant` | 15 m-es szellőzőkémény (csak a két hűtőtorony jelölt) |

Ezek nem füstölnek, és ez nem sérti a követelményt. Szintén nincs jelölő: `bush-field`, `forest`, `tree-field`, `lake`, `loading-warehouse`, `warehouse`, `oil-pumpjack`, `solar-farm`, `solar-park`, `transformer-station`, `wind-turbine`.

## Grafikai csúszka és teljesítmény

A csúszka definíciója (név, állások, alapérték) a [pause menü Settings](./pause-menu.md#füst-és-részecskék) részében van; a renderelési keret a [részecske-specben](./lighting-shadows-particles.md). Jóváhagyott fokozatok (részecske): `OFF` 0 / `LOW` 500 / `MEDIUM` 1500 (alap) / `HIGH` 3000 / `ULTRA` 4000. Az árnyék [külön menübeállítás](./pause-menu.md#árnyékok), a csúszka nem érinti. A füstre vonatkozóan:

- A csúszka a füst és a részecskék mennyiségét, ezzel a grafikai terhelést szabályozza. A jelölőket és a modelleket nem módosítja.
- A változás játék közben, újratöltés nélkül érvényesül.
- **Jóváhagyva:** gyenge gépen is teljesen kikapcsolható a füst (`OFF`).
- Alacsonyabb értéknél a `rate` arányosan csökken és a részecskekeret kisebb, de amíg a füst be van kapcsolva, egyetlen látható, működő jelölő sem némul el teljesen.
- Az `OFF` fokozat megmarad: ha a játékos kikapcsolja a füstöt, az az ő tudatos döntése, és nem sérti a követelményt. A funkciót ettől még meg kell valósítani, és a játék soha nem indulhat magától `OFF` fokozaton.
- Az alapértéknek dedikált GPU nélküli gépen is jól kell futnia. [Gyenge gépen](./pause-menu.md#gyenge-gépek) (grafikus gyorsítás nélkül, szoftveres rajzolás) a játék automatikusan `LOW` részecskével, árnyék nélkül indul.
- Az elvárt minimum **30 FPS**.
- A kamerán kívüli emitterek leállíthatók, a távoliak ritkíthatók; nézetbe kerülve a füstnek azonnal látszania kell.
- **Jóváhagyva:** az álló díszjárművek és a nem működő gépek, épületek is füstölnek. A `BUILD` kártyák modelljei is. Gáztisztító hatókörében a füst kevesebb és világosabb lehet.

## Elfogadási feltételek

- [ ] A fenti 13 modell mind a 22 jelölőjénél látható füst az `all-assets` oldalon és a játékban (alapbeállításon).
- [ ] A menü csúszkája játék közben érzékelhetően változtatja a füst és a részecskék mennyiségét és terhelését; bekapcsolt füstnél minden látható, működő jelölő füstöl.
- [ ] Dedikált GPU nélküli gépen, alapbeállításon a játék legalább 30 FPS-sel fut, közeli, sok füstös nézetben is. (Mérési körülmény, javaslat: 1080p, 50 épület.)
- [ ] Grafikus gyorsítás nélküli gépen a játék automatikusan `LOW` részecskével, árnyék nélkül indul.
- [ ] Minden jelölt modell, amelynek van saját study nézegetője, ott is füstöl.
- [ ] A füst a nyílásból indul, a megadott színnel és paraméterekkel (a gőz fehér, a füst sötét).
- [ ] Animáció, forgatás és mozgás közben a füst a jelölő aktuális helyéről indul.
- [ ] Új, a konvenció szerint jelölt GLB kódmódosítás nélkül füstöl.
- [ ] Lerombolt példány emittere megszűnik; jelenetváltás után nem marad GPU-erőforrás.
- [ ] A `.blend` és a `.glb` jelölői egyeznek, a modell szkriptje újrafuttatva is előállítja őket.
- [ ] A GitHub Pages alútvonalas buildben is működik.

## Nyitott kérdések

- A pontos referencia-laptop kiválasztása a 30 FPS méréséhez.
- ~~A `Smoke_Flare` kapjon-e a füst mellé külön lángeffektet?~~ **Eldöntve (2026-12-05):** igen; minden `Smoke_Flare*` jelölő `HIGH` fokozattól lángot is kap, lásd [Részecske-extrák](./lighting-shadows-particles.md#részecske-extrák-megvalósítva).
- Nagy hűtőtorony-pamacsoknál a GPU pontméret-korlátja levághatja a részecskéket; kell-e instanced sprite?
