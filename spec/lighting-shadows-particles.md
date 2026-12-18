# Fény, árnyék és részecskék

> **Állapot:** a **füst és a részecskék a játék kötelező alapfunkciója** (jóváhagyva). A **CO₂-számtól függő köd jóváhagyott**. A **fény- és árnyékterv, a napszakok és az extrák opcionálisak**, nem jóváhagyottak. A technikai megoldások, számok és ütemezés **javaslatok**, kivéve a **(jóváhagyva)** jelölésű tételeket; a munkaigény és a teljesítménykeret mérés nélküli becslés.
>
> **Jóváhagyva:** füst és részecskék kötelezően, alapból bekapcsolva (`MEDIUM`, gyenge gépen `LOW`), a játékos által `OFF`-ra állíthatóan; a részecske-csúszka fokozatai és számai; legalább 30 FPS; gyenge gépen indulás árnyék nélkül; árnyékbeállítás a menüben.

Kapcsolódó specek: [Technológiai stack](./tech-stack.md) · [Játékmeneti dilemma](./game-dilemma.md) · [Épületek és tech tree](./buildings-and-tech-tree.md) · [Irányítópult](./dashboard.md) · [Főmenü](./main-menu.md) · [Környezet: füst a modelleken](./environment.md)

A verziók, könyvtárak és licencek a [tech-stack.md](./tech-stack.md)-ben vannak; ez a dokumentum csak a látványrétegeket írja le. Alap: **Three.js** a 3D világ (fény, árnyék, 3D részecskék), **Phaser 4** a 2D felület és játékhurok, **Vite** a build, a nyelv **JavaScript** (TypeScript nélkül).

## Első verzió (jóváhagyva)

Az első verzió látványa: füst, kibocsátásfüggő köd, alapfény és folt-árnyék. Napszakok nincsenek benne (mindig nappal). Az időjárás (eső, hó, hótakaró) 2026-12-06 óta része a játéknak, lásd [Részecske-extrák](#részecske-extrák-megvalósítva).

**Későbbre halasztva (jóváhagyva):** a füstön és gőzön kívüli részecskehatások (láng, szikra, levél, pára, por, időjárás) nem részei a kötelező alapnak; későbbi extraként vesszük elő őket. **Megvalósítva (2026-12-05):** `HIGH` részecske-fokozattól, lásd [Részecske-extrák](#részecske-extrák-megvalósítva).

## Célgép (eldöntve)

- **A játék GPU nélküli asztali gépeken is jól fusson.** Az alapértelmezések és a keretek erre készülnek (jellemzően integrált grafika); erősebb gépen a játékos feljebb állíthatja a grafikai igényt.
- Ha a böngésző szoftveres WebGL-renderelésre kényszerül (egyáltalán nincs grafikus gyorsítás), a játék a részecskéket `LOW` fokozaton, árnyék nélkül indítja **(jóváhagyva)**. Ez az eset külön mérendő; a keret teljesülése nem garantált.
- **Mobilra nincs optimalizálás.** Mobilon egyetlen képernyő jelenik meg azzal a közléssel, hogy a játék csak asztali számítógépen működik; ott 3D jelenet, fény, árnyék és részecske nem indul.
- A meglévő studyk Phaser 3.90-en futnak; a Phaser 4-gyel való együttműködés (renderhurok, rétegezés) még nincs kipróbálva.

## Alapelvek

1. A látvány a játékállapotot **mutatja**, nem számolja. A termelést, szennyezést és energiát nem módosíthatja.
2. A részecske és a köd nem lehet az egyetlen jelzés: a számszerű adatok a felületen is látszanak.
3. Minden effekt kikapcsolható, és kikapcsolva a játék ugyanúgy játszható. A füst és a részecskék ettől még kötelezően elkészülnek, és alapból be vannak kapcsolva.
4. Egyetlen renderhurok (Phaser lépteti; a `BUILD` kártyák [élő modelljei](./dashboard.md#élő-3d-modell-a-kártyán) is ebből frissülnek), a részecskék poolozva, jelenetváltáskor minden GPU-erőforrás felszabadítva.

## Meglévő kiindulópont

| Mi | Hol | Állapot |
|---|---|---|
| Félgömbfény + egy irányfény, árnyék nélkül | `study/all-assets`, modell-studyk | működő minta |
| Poolozott füst (`THREE.Points` + saját shader, max. 4000 részecske, állandó szél) | `study/all-assets/src/main.js`, `study/uranium-mine` | átvehető alap |
| `Smoke_*` üres node-ok a GLB-kben (`emitter`, `rate`, `radius`, `speed`, `life`, `grow`, `color`) | `assets/models/` | adatvezérelt kibocsátási pontok |
| GLB animáció | `excavator`, `oil-pumpjack`, `wind-turbine` | használható „üzemel” jelzésnek |
| Produkciós `game/` mappa | – | még nincs |

Terhelés a GLB-k alapján: a legtöbb modell 1–16 ezer háromszög, de a `coal-mine` (~58e, 80 draw call), az `uranium-mine` (~45e, 78) és a `semi-truck` (~16e, 104) kiugró. Az árnyékmenet ezeket még egyszer kirajzolja.

## Fények

| Elem | Javaslat |
|---|---|
| Nap | egy `DirectionalLight`; csak ez vet árnyékot |
| Környezeti fény | `HemisphereLight` (égszín / talajszín); `RoomEnvironment` környezettérkép fémes anyagokhoz csak `MEDIUM`-on, és csak ha a mérés engedi |
| Tónusleképezés | AgX vagy Neutral; a kiválasztás után a modellek színeit újra ellenőrizni |
| Napszakok | 4 kulcsállapot (hajnal, dél, alkony, éjszaka) interpolációja: napirány, fényszín, erősség, égszín, köd |
| Éjszaka | emisszív anyagok és olcsó fényfoltok; épületenként **nincs** külön dinamikus fényforrás |

- A napszak **csak látvány**. **2026-12-06 óta** a szélerőmű esőben, a napelem hótakaró alatt nem termel (lásd [Részecske-extrák](#részecske-extrák-megvalósítva)); napszakfüggő termelés nincs.
- A ciklus hossza a játéknaphoz kötődjön (jóváhagyva: 1 játéknap = 2 valós perc, lásd [irányítópult](./dashboard.md#elrendezés)). Legyen „mindig nappal” beállítás.
- Az éjszaka se rontsa az építést: a ghost és a terep maradjon jól olvasható.

## Árnyékok

| Minőség | Technika | Megjegyzés |
|---|---|---|
| `OFF` | nincs | ha a blob is sok |
| `LOW` | épület alatti lágy folt (blob) | **alapértelmezés (jóváhagyva)**, szinte ingyenes |
| `MEDIUM` | egy napfény shadow map, 1024, PCF, a kamera környezetére szűkítve | kézzel kapcsolható, erősebb gépekre |

Ennél nagyobb shadow map és kaszkádolt árnyék (CSM) ezen a célgépen nem tervezett.

- Statikus pályán a shadow map csak építéskor, rombolásnál és érezhető napállás-változáskor frissüljön. A mozgó elemek (járművek, rotor, himba) ehhez gyakoribb frissítést vagy blob árnyékot kapnak.
- A részecskék nem vetnek árnyékot; az apró részletek (korlát, cső) `castShadow` nélkül maradhatnak.
- A `bias` / `normalBias` a valós modellméreteken hangolandó. A rendelkezésre álló shadow map típusokat a rögzített Three.js verzión ellenőrizni kell.

## Részecskék (kötelező)

Kötelező alap: a részecskerendszer, a füst és gőz a jelölt füsthelyeken, valamint a menü csúszkája. Az alábbi táblázat többi hatása (por, láng, szikra, levél, pára, építési por, időjárás) javaslat.

Első körben a meglévő saját pontfelhő-rendszer bővítése; instanced sprite vagy könyvtár csak akkor, ha ez kevés (pontméret-korlát, forgatás, textúra). GPU nélkül a fő költség az átlátszó rétegek túlrajzolása, ezért a részecskeszám korlátos (lásd [részecske-csúszka](#füst--és-részecske-csúszka); alapból **1500**), a képernyőn mért pontméretnek is van felső korlátja. A kamerán kívüli emitterek leállíthatók, a távoliak ritkíthatók; a látható, működő füsthely a keret miatt nem némulhat el teljesen (a játékos általi kikapcsolás kivétel). A füsthelyek jelölése, a jelölt modellek és a füstkövetelmény: [environment.md](./environment.md).

| Épület (slug) | Effekt | `Smoke_*` node |
|---|---|---|
| `powerplant`, `power-station` | kéményfüst (sötétszürke) + hűtőtorony-gőz (fehér) | van |
| `nuclear-plant` | csak fehér gőz | van a hűtőtornyokon; a szellőzőkémény jelöletlen |
| `oil-refinery` | füst + fáklyaláng | van (a lánghoz külön effekt kell) |
| `factory` | kéményfüst | van |
| `uranium-enrichment-plant`, `uranium-mine` | halvány kibocsátás, a bányánál por | van |
| `oil-drilling-rig`, `gas-drilling-rig` | motorkipufogó | van |
| `excavator`, `truck`, `tanker-truck`, `semi-truck` | kipufogó; a járművek állnak ([animációk](./animations.md)), menet közbeni por nincs | van |
| `coal-mine` | por a kitermelésnél (`HIGH` fokozattól) | új |
| `scrubbers` (nedves) | halvány fehér gőz | új |
| `scrubber-dry` | alig látható, rövid porpamacs | új |
| `oil-pumpjack`, `wind-turbine` | nincs; az animáció jelzi a működést | – |
| `transformer-station` | opcionális, ritka szikra | új |
| `solar-park`, `solar-farm`, `warehouse`, `loading-warehouse` | nincs | – |
| `forest`, `tree-field`, `bush-field` | ritka levél / pollen | új |
| `lake` | reggeli pára | új |
| Építés / rombolás | rövid porfelhő | kódból |
| Időjárás (eső, hó, köd) | a kamerát követő egyetlen rendszer | kódból |

**Jóváhagyva:** minden porhatás (kitermelés, menet közbeni, építési és gáztisztító-por) csak `HIGH` részecske-fokozattól jelenik meg.

Új kibocsátási pont ugyanazzal a `Smoke_*` konvencióval kerüljön a modellbe, vagy konfigurációból, a modell módosítása nélkül. Az időjárás látványa a szimuláció időjárását követi, amely 2026-12-06 óta a szél- és napenergia termelését is befolyásolja.

### Részecske-extrák (megvalósítva)

**Jóváhagyva (2026-12-05):** az extrák elkészültek. A por szabálya szerint (csak `HIGH` fokozattól) **minden extra csak `HIGH` és `ULTRA` fokozaton** jelenik meg, így `MEDIUM` alatt nincs költségük. A paraméterek adatként a `game/src/fx/extras.js` fájlban vannak.

| Hatás | Hol | Mikor |
|---|---|---|
| Láng (additív, sárgából vörösbe) | minden `Smoke_Flare*` jelölőn a füst mellett (most: `oil-refinery`), a `BUILD` kártyán és a wikiben is | amíg az épület működik |
| Szikra (rövid, gravitációval hulló villanások) | `transformer-station`, a modell felső részén | ritka impulzusokban, mindig |
| Kitermelési por | `coal-mine`, `uranium-mine` (porfelhő a bánya fölött), `excavator` | amíg dolgoznak, a termelési aránnyal |
| Porpamacs | `scrubber-dry` | ritka impulzusokban, működés közben |
| Halvány fehér gőz | `scrubbers` (a két torony teteje) | működés közben |
| Hulló levelek / virágpor / pára | erdő és famező / bokormező / tó | csak a kamera közelében lévő díszítőkön |
| Építési porfelhő | a lábnyom pereme | épület lerakásakor és lerombolásakor |
| Eső (függőleges csíkok) vagy hó | egyetlen, a kamerát követő rendszer | naptár szerint (lásd lent); eső alatt a fény kicsit gyengébb |

- **Keret (javaslat):** `HIGH` és `ULTRA` fokozaton a csúszka kerete megoszlik: füst 55% (legalább 1500), por és természet 20%, láng és szikra 10%, időjárás 15%. `HIGH` = 1650 / 600 / 300 / 450, `ULTRA` = 2200 / 800 / 400 / 600 részecske.
- A `prefers-reduced-motion` beállításnál az időjárás nem jelenik meg.
- **Az időjárás játékszabály is (jóváhagyva, 2026-12-06):** esőben a szélerőmű, hótakaró alatt a napelem nem termel. A naptár ezért a szimulációban van (`game/src/sim/weather.js`, `Simulation.weatherNow`), a látvány ebből olvas; a hótakaró és a termelés minden részecskeszinten érvényes, csak a hulló eső és hó látszik `HIGH`-tól.
- **Időjárás-naptár (jóváhagyva, 2026-12-06):** eső nagyjából **5 játéknaponta** (fél–1,2 nap hosszan), hó nagyjából **30 játéknaponta** (0,6–1,2 nap). A mentés seedjéből és a játékidőből számolódik (`game/src/sim/weather.js`): a gyorsítással együtt gyorsul, betöltés után ugyanúgy folytatódik, mentést nem igényel. Eső és hó sosem fedi egymást: a havazás vagy olvadás idejére eső eső kimarad, így az egyik nem vált át a másikba. 15 s alatt erősödik és gyengül.
- **Vihar (2026-12-08):** a záporok kb. 40%-a zivatar (a naptár ugyanabból a seedből sorsolja, a záporok ideje nem változik). Erős esőben 12–35 mp-enként villámlik: a villám egy rövid (0,4 s), enyhe fényvillanás (az ég világosabb, a szórt fény erősebb; sosem fehér képernyő), utána 0,3–1,8 s késéssel szól a mennydörgés ([Zene és hangeffektek](./sfx.md)). A villanás csak ott látszik, ahol az eső is (`HIGH`-tól), és `prefers-reduced-motion` mellett elmarad; a mennydörgés minden szinten szól. A debug panel `STORM` gombja 2 játékpercre vihart kér.
- **Hótakaró (jóváhagyva, 2026-12-06):** havazás alatt a talaj és minden felfelé néző felület (fák, bokrok, tetők, a tó jege) fokozatosan kifehéredik (a havazás 40%-ánál teljes), utána 1,5 játéknap alatt elolvad. Új modell nélkül, shaderrel (`game/src/world/snow.js`); a részecskeszinttől független. A debugpanel `RAIN` / `SNOW` / `CLEAR` gombja 2 játékpercre felülírja a naptárt (a termelést is).
- **Mérés** (Intel UHD integrált GPU, 1080p, 50 épület): `MEDIUM` 45–47, `HIGH` 44–47, `HIGH` + eső 46, `ULTRA` + eső 45 kép/mp, vagyis az extrák költsége a mérés zaján belül van.

## Kapcsolat a szennyezéssel

A [dilemma spec](./game-dilemma.md) szerint a hatás legyen fokozatos és előre jelezhető.

| Játékállapot | Látvány |
|---|---|
| Épület teljesítménye (alapanyaghiány, leállás) | az [animáció](./animations.md) lassul, leállt épületé megáll; a füst megmarad (jóváhagyva), **(javaslat)** halványabban; a kikapcsolt (kézzel vagy kevés energia miatt) épület nem füstöl |
| Gáztisztító hatókörében (a szmogcsökkentés szerint: nedves -80%, száraz -50%; 2026-12-06 óta a CO₂-csökkentés ennél kisebb) | kevesebb és világosabb füst a szomszédos épületen |
| Az utolsó 5 játéknap [kibocsátása](./game-dilemma.md#co₂-szám-a-hud-on) (0–1-re normálva) **(jóváhagyva)** | fokozatosan barnás-szürke köd, fakóbb ég, gyengébb nap; kisebb kibocsátásnál tisztul |

A köd erősségének felső korlátja van, hogy a pálya mindig látható maradjon.

### A látóhatár köde (megvalósítva, 2026-12-17)

- A terep a látótávolság szélén nem vág el élesen: a látótávolság 55%-ától a széléig lineáris köd takarja, az ég színébe hajolva ([terep-integráció](../plans/done/terrain-integration-plan.md) 11.). Mindig ott van, a kibocsátás ködétől függetlenül; a kettő együtt hat (`game/src/world/Atmosphere.js` `HorizonFog`).

### Kibocsátás és köd (javaslat)

**Mérés.** `E5` = az utolsó 5 játéknap alatt a CO₂-számhoz hozzáadott kibocsátás összege. Mivel 1 játéknap 2 valós perc, ez a futó játékidő utolsó **10 percének** kibocsátása. A logika 120 rekeszben gyűjti (rekeszenként 1 játékóra = 5 s); így egy nap kiesése nem okoz ugrást. Szünetben nem változik. A gáztisztítók és az energiahiány miatt csökkent kibocsátás már csökkentve kerül bele.

**Normálás.** Ködszint `f = min(1, E5 / E_ref)`, ahol **`E_ref` = 500 pont** (átlagosan 50 pont/perc 10 percen át). Viszonyítás:

| Helyzet | Kibocsátás (pont/perc) | `E5` | `f` |
|---|---:|---:|---:|
| Kezdőállapot (1 pumpjack) | 3 | 30 | 0,06 |
| Korai fosszilis bázis (2 bánya, 2 erőmű, pumpjack) | 21 | 210 | 0,42 |
| Erős fosszilis bázis (hőerőmű, 2 erőmű, gyár, finomító, 3 bánya, olajfúró) | 52 | 520 | 1,0 |
| Ugyanez, a hőerőmű, az erőművek, a gyár és a finomító mellett nedves gáztisztítóval | ~22 | ~220 | ~0,44 |

**Látvány.** A megjelenített szint 3 másodperces időállandóval közelít `f`-hez, így a változás fokozatos, felfelé és lefelé is.

| `f` | Köd | Ég és nap |
|---|---|---|
| 0 | nincs (tiszta, alap ködszín) | alap égszín, teljes napfény |
| 0,5 | enyhe, barnás-szürke párásság a távolban | ég 25%-kal fakóbb, nap −15% |
| 1,0 (korlát) | sűrű barnás-szürke köd (pl. `#8a8170`); a kamera célpontjában lévő épületek legalább 70%-ban látszanak, a látótávolság szélén a köd legfeljebb 85%-ban takar | ég 50%-kal fakóbb, nap −30% |

- Megvalósítás: a Three.js beépített `FogExp2` köde, a sűrűség `f`-fel arányos és a látótávolsághoz igazítva, hogy a korlátok minden fokozaton teljesüljenek.
- A köd csak látvány: a játékmenetet nem befolyásolja, és a HUD CO₂-száma mellett nem az egyetlen jelzés.
- Az `E_ref` értékét játékteszt után kell finomítani; a `game/` konfigurációjában egy konstans.

## Fázisok

Munkaigény: egy fejlesztő, nagyságrendi becslés. A **3. fázis (füst és részecskék) kötelező**, a hozzá tartozó csúszkával együtt; a többi fény-, árnyék- és látványfázis önállóan elhagyható. Előfeltétel: létezik a `game/` alap 3D jelenettel.

Javasolt teljesítménykeret GPU nélküli asztali gépen, 1080p-n, 50 épülettel, `LOW` árnyékkal és alap (`MEDIUM`) részecske-fokozaton: **legalább stabil 30 FPS** (a minimum 30 FPS jóváhagyva, a mérési körülmények javaslatok), azaz képkockánként legfeljebb 33 ms; az alábbi ms értékek a fázis többletköltségei.

| Fázis | Tartalom | Munkaigény | Keret | Fő kockázat | Elfogadási feltétel |
|---|---|---|---|---|---|
| 0. Mérés (a 3. fázis keretéhez) | tesztpálya 50 épülettel, FPS / draw call kijelző, mérés a célgépen | 1–2 nap | ≤ 300 draw call, ≤ 500e háromszög | a mostani modellek összevonás vagy instancing nélkül biztosan túllépik | rögzített alapmérés GPU nélküli gépen |
| 1. Alapfény | nap, félgömbfény, tónusleképezés | 1–2 nap | ≤ 2 ms | a modellek színei elcsúsznak | minden modell jól olvasható, nincs kiégett vagy fekete felület |
| 2. Árnyék | `OFF` / `LOW` (blob), utána `MEDIUM` | 2–4 nap | `LOW`: ≤ 0,5 ms; `MEDIUM`: ≤ 6 ms | a shadow map GPU nélkül túl drága; shadow acne, draw call duplázódás | nincs feltűnő hiba; `LOW`-n a 30 FPS tartható |
| **3. Füst és részecskék (kötelező)** | meglévő rendszer a `game/`-be, termeléshez kötve, csúszkával | 3–5 nap | ≤ 3 ms, ≤ 1500 részecske | átlátszó rétegek túlrajzolása közeli nézetben | leállt épület is füstöl; lerombolt épület emittere megszűnik; nincs szivárgás; közeli nézetben is tartható a 30 FPS; alapból `MEDIUM` (gyenge gépen `LOW`), `OFF`-ra állítható |
| **4. Szennyezés-köd (kötelező)** | beépített köd és égszín az utolsó 5 játéknap kibocsátása alapján | 2–3 nap | ≤ 0,5 ms | zavaró vagy félreérthető jelzés | a változás fokozatos, visszafelé is, a számszerű mutatóval együtt mozog |
| 5. Napszakok | 4 állapot, éjszakai emisszió | 3–5 nap | ≤ 1 ms | rossz éjszakai olvashatóság, gyakori árnyékfrissítés | átmenet ugrás nélkül; „mindig nappal” működik |
| 6. Extrák | ritka időjárás, por, láng | 4+ nap | ≤ 3 ms, csak `HIGH` részecske-fokozattól | a túlrajzolás felemészti a tartalékot | `MEDIUM` részecske-fokozaton és alatta nincs mérhető költség |

Javasolt sorrend: 0 → **3 (kötelező)**; utána, ha van idő, az opcionális 1 → 2 (csak blob árnyék) → a többi.

## Füst- és részecske-csúszka

A játékos a menüben **csúszkán** állíthatja, mekkora grafikai igényű legyen a füst és a többi részecske (eldöntve). A vezérlő (**(javaslat)** felirata `PARTICLE QUALITY`) definíciója a pause menü [Füst és részecskék](./pause-menu.md#füst-és-részecskék) részében van; az alábbi fokozatok, részecskeszámok és a `MEDIUM` alapérték **jóváhagyottak** (a számok mérés nélküli becslések); a „Hatás” oszlop javaslat.

| Fokozat | Részecskék legfeljebb | Hatás |
|---|---|---|
| `OFF` | 0 | nincs füst és részecske; a játékos tudatos döntése |
| `LOW` | 500 | ritkább, rövidebb életű füst; extrák nélkül |
| `MEDIUM` **(alap)** | 1500 | teljes füst és gőz, por nélkül |
| `HIGH` | 3000 | por, láng, ritka időjárás is |
| `ULTRA` | 4000 | erősebb gépekre |

- A csúszka a kibocsátási rátát, a részecske-élettartamot és a pool felső korlátját skálázza; a változás azonnal, újratöltés nélkül érvényesül.
- `OFF` felett minden látható, működő füsthely adjon füstöt, alacsony fokozaton is ([environment.md](./environment.md)).
- Eszközszintű beállítás (`localStorage`), nem mentésenkénti; hiányzó vagy érvénytelen érték esetén `MEDIUM` (kivétel: gyenge gépen, szoftveres renderelésnél az induló érték `LOW`). A `prefers-reduced-motion` beállításnál az időjárás alapból ki.

## Minőségi beállítások

Árnyék és egyéb grafika, javasolt alapértelmezés: **`LOW`** (gyenge gépen árnyék: `OFF`, jóváhagyva). A részecskéket nem ez, hanem a fenti csúszka szabályozza. Az árnyék a menüben állítható **(jóváhagyva)**, lásd [pause menü: Árnyékok](./pause-menu.md#árnyékok); a táblázat többi sora javaslat.

| Beállítás | `LOW` (alap) | `MEDIUM` |
|---|---|---|
| Árnyék | blob | 1024 shadow map, ritka frissítéssel |
| Időjárás, extrák | ki | opcionális |
| Napszak | ki (mindig nappal) | bekapcsolható |
| Pixel ratio felső korlát | 1 | 1 |
| Élsimítás (antialias) | mérés dönti el | be, ha a keret engedi |
| Utófeldolgozás (bloom, AO stb.) | nincs | nincs |

- Külön kapcsoló: árnyék, időjárás, napszak.
- Ha `LOW`-n sem tartható a keret: csökkentett renderfelbontás (pl. 75%), a felület teljes felbontásban marad.
- Az árnyékbeállítás felirata `SHADOWS`, állásai `OFF / LOW / MEDIUM` (jóváhagyva). Eszközszintű, `localStorage`-ban tárolt, nem mentésenkénti.
- Automatikus visszaminősítés csak tartósan alacsony FPS esetén, jelzéssel, és kézzel felülírható.

## GitHub Pages alútvonal

- Textúrát, környezettérképet, modellt `import ... from '...?url'` formában vagy `import.meta.env.BASE_URL` előtaggal kell betölteni; gyökérrel kezdődő (`/assets/...`) útvonal tilos.
- A részecsketextúrák lehetőleg kódból generáltak; külső CDN-függés ne legyen.
- Ellenőrzés: build alútvonalas `--base` értékkel, majd `vite preview`.
- A `.github/workflows/deploy-pages.yml` a `game/` buildjét telepíti; a `game/` mappa elkészültéig a telepítés nem tud lefutni.

## Nyitott kérdések

- A [köd normálására](#kibocsátás-és-köd-javaslat) javasolt `E_ref` = 500 pont jóváhagyása vagy módosítása.
