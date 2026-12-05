# Épületek és tech tree

> **Állapot: javaslat, nem jóváhagyott balansz.** A számok kiinduló értékek, a játékmenet-döntés a projekt gazdájáé. Jóváhagyás után a `spec/` többi részébe és a `game/` konfigurációba kerülnek.

## Egységek

- Érték: becsült nettó $/perc, ha a termelést eladják (a nyersanyag- és energiaköltség levonása után). Ez csak balanszmutató: pénz kizárólag kézi eladásból származik, lásd [Irányítópult](./dashboard.md#eladás).
- Termelés és szükséglet: egység/perc.
- Szennyezés: pont/perc. A pozitív érték szennyez, a negatív tisztít vagy elnyel.

## Alapárak

| Nyersanyag | Ár |
|---|---|
| Szén | 5 $ |
| Olaj | 8 $ |
| Gáz | 6 $ |
| Energia | 2 $ |
| Üzemanyag | 20 $ |
| Áru | 30 $ |

## Épületek

| Épület (slug) | Szükséglet | Termelés | Érték (nettó $/perc) | Szennyezés |
|---|---|---|---|---|
| Szénbánya (`coal-mine`) | 5 energia | 10 szén | ~40 | +3 |
| Kotró (`excavator`) | 1 üzemanyag | a bánya kitermelése +50% | +20 | +2 |
| Erőmű (`powerplant`) | 10 szén | 40 energia | ~30 | +6 |
| Hőerőmű (`power-station`) | 40 szén | 200 energia | ~200 | +10 |
| Transzformátor (`transformer-station`) | – | elosztás, veszteség -10% | 0 | 0 |
| Napelempark (`solar-park`) | – | 15 energia | 30 | +0,5 |
| Napelemfarm (`solar-farm`) | – | 30 energia | 60 | +0,5 |
| Szélerőmű (`wind-turbine`) | – | 12 energia (szélfüggő) | 24 | 0 |
| Pumpjack (`oil-pumpjack`) | 3 energia | 8 olaj | ~58 | +3 |
| Gázfúrótorony (`gas-drilling-rig`) | 6 energia | 12 gáz | ~60 | +2 |
| Olajfúrótorony (`oil-drilling-rig`) | 15 energia | 40 olaj | ~290 | +5 |
| Finomító (`oil-refinery`) | 20 energia, 30 olaj | 25 üzemanyag | ~220 | +9 |
| Nedves gáztisztító (`scrubbers`) | 8 energia | a szomszédos épületek szennyezése -60% | 0 | 0 |
| Száraz gáztisztító (`scrubber-dry`) | 8 energia | a szomszédos épületek szennyezése -60% | 0 | 0 |
| Gyár (`factory`) | 20 energia, 10 szén | 6 áru | ~90 | +7 |
| Raktár (`warehouse`, `loading-warehouse`) | 2 energia | 500 / 1000 tárhely | 0 | 0 |
| Teherautó (`truck`, `tanker-truck`) | 1 üzemanyag | szállítás | 0 | +1 |
| Erdő (`forest`) | – | szennyezés elnyelése | 0 | -4 |
| Tó (`lake`) | – | hűtés és elnyelés | 0 | -2 |
| Famező (`tree-field`) | – | elnyelés | 0 | -1 |
| Bokormező (`bush-field`) | – | elnyelés | 0 | -0,5 |
| Uránbánya (`uranium-mine`) **(tervezett modell)** | 10 energia | 8 uránérc | TBD | +4 |
| Urándúsító (`uranium-enrichment-plant`) **(javaslat)** | 20 energia, 8 uránérc | 1 reaktorfűtőanyag | TBD | +1 |
| Atomerőmű (`nuclear-plant`) **(javaslat)** | 1 reaktorfűtőanyag | 200 energia, 1 kiégett fűtőelem | TBD | +0,2 |
| Nyerges vontató (`semi-truck`) **(javaslat)** | 1 üzemanyag | szállítás, 300 kapacitás/út | 0 | +1 |

A szenes erőmű nyeresége szándékosan kicsi, mert a szenet ki kell termelni vagy meg kell venni. A tiszta energiaág célja, hogy alternatívát adjon a fosszilis termelésre; a napelemek jelenlegi +0,5 szennyezési értelmezése még tisztázandó lent.

A két gáztisztító funkciója azonos. A játékban eldönthető, hogy különböznek-e (például a nedves hatékonyabb, a száraz olcsóbb).

## Technológiafeloldási és építési költségek (javaslat)

Az alábbi összegek **játékegyensúlyi javaslatok**, nem valós építési költségek és még nem jóváhagyott értékek. A feloldási ár egyszeri technológiai költség; az építési ár minden elhelyezett példányra vonatkozik. A játék jelenlegi szabálya szerint pénz kézi eladásból származik. A `0` azt jelenti, hogy nincs feloldási díj, nem azt, hogy az épület ingyen megépíthető.

A költségek a tervezett játékmeneti sorrendet és a kapacitás nagyságrendjét fejezik ki: a belépő technológiák olcsók, a nagyobb ipari kapacitás és a nukleáris ág jelentős beruházást kér. Ezek nem valós beruházási költségekből átszámolt árak. Fejlesztési/upgrade ár nincs megadva, mert a fejlesztési szintek és hatásaik még nincsenek specifikálva.

### Kezdőállapot (javaslat)

Az új mentés **3 000 $ kezdőpénzt és 20 energiaegységet** kapjon. Ebből megépíthető a 500 $-os bánya, a megmaradó pénz fedezi az Erőmű 300 $-os feloldását és 1 200 $-os építését; a kezdő energia elég a bánya első széntermeléséig. Így nincs szükség ingyenes, később eltüntetendő épületre. Ezek az összegek még jóváhagyandó balanszértékek.

| Tier | Technológia / modell (slug) | Előfeltétel | Feloldás ($) | Építés ($) |
|---|---|---|---:|---:|
| 0 | Szénbánya (`coal-mine`) | nincs | 0 | 500 |
| 0 | Pumpjack (`oil-pumpjack`) | nincs | 0 | 650 |
| 0 | Raktár (`warehouse`) | nincs | 0 | 200 |
| 0 | Erdő (`forest`) | Természeti pályaelem, nem feloldható technológia | – | – |
| 0 | Tó (`lake`) | Természeti pályaelem, nem feloldható technológia | – | – |
| 0 | Famező (`tree-field`) | Természeti pályaelem, nem feloldható technológia | – | – |
| 0 | Bokormező (`bush-field`) | Természeti pályaelem, nem feloldható technológia | – | – |
| 1 | Szélerőmű (`wind-turbine`) | nincs; a tiszta energiaág közvetlenül elérhető | 0 | 1 600 |
| 1 | Napelempark (`solar-park`) | nincs; a tiszta energiaág közvetlenül elérhető | 0 | 1 800 |
| 1 | Erőmű (`powerplant`) | Bánya | 300 | 1 200 |
| 1 | Transzformátor (`transformer-station`) | legalább egy energiatermelő technológia | 250 | 800 |
| 1 | Gázfúrótorony (`gas-drilling-rig`) | Pumpjack és legalább egy energiatermelő technológia | 400 | 1 400 |
| 1 | Rakodóraktár (`loading-warehouse`) | Raktár | 200 | 500 |
| 2 | Napelemfarm (`solar-farm`) | Napelempark és Transzformátor | 900 | 3 600 |
| 2 | Hőerőmű (`power-station`) | Bánya és Erőmű | 900 | 3 200 |
| 2 | Olajfúrótorony (`oil-drilling-rig`) | Pumpjack és Transzformátor | 1 000 | 3 000 |
| 2 | Finomító (`oil-refinery`) | Olajfúrótorony és Transzformátor | 1 000 | 2 800 |
| 2 | Teherautó (`truck`) | Finomító és Raktár | 250 | 750 |
| 2 | Tartálykocsi (`tanker-truck`) | Finomító és Rakodóraktár | 400 | 1 000 |
| 2 | Nyerges vontató (`semi-truck`) | Finomító és Rakodóraktár | 600 | 1 600 |
| 2 | Kotró (`excavator`) | Bánya és Finomító (üzemanyag-ellátás) | 300 | 700 |
| 2 | Nedves gáztisztító (`scrubbers`) | legalább egy szennyező technológia | 700 | 1 500 |
| 2 | Száraz gáztisztító (`scrubber-dry`) | legalább egy szennyező technológia | 700 | 1 500 |
| 2 | Uránbánya (`uranium-mine`) **(tervezett modell)** | Bánya és Transzformátor | 1 800 | 4 800 |
| 3 | Gyár (`factory`) | Erőmű, Bánya és Finomító | 1 500 | 4 200 |
| 3 | Urándúsító (`uranium-enrichment-plant`) | Uránbánya és Transzformátor | 4 000 | 10 000 |
| 4 | Atomerőmű (`nuclear-plant`) | Urándúsító és Transzformátor | 8 000 | 20 000 |

### Uránág: működési javaslatok és korlátozások

- **Modellállapot:** a `uranium-mine` egyelőre tervezett slug; ilyen mappa még nincs az `assets/models/` alatt. A tech tree és az alábbi számok a kért játékmeneti tervet írják le, nem állítják, hogy a modell már elkészült.
- **Lánc:** Uránbánya (8 uránérc/perc) → Urándúsító (8 uránérc + 20 energia → 1 reaktorfűtőanyag/perc) → Atomerőmű (1 reaktorfűtőanyag → 200 energia + 1 kiégett fűtőelem/perc). Ezek absztrakt játékegységek, nem valós tömeg- vagy dúsítási arányok.
- **Folyamatos készlet:** az uránbánya lelőhelye végtelen, de a kitermelést 8 egység/percre és 10 energia/percre korlátozzuk javaslatként. Így a nyersanyag nem fogy el, de a termelési lánc energia-, beruházási és környezetterhelési ára megmarad.
- **Kiégett fűtőelem:** az atomerőmű javasolt építési ára tartalmaz 100 egységnyi ideiglenes, helyszíni tárolókapacitást. Javasolt elszállítási díj: 25 $/egység, automatikusan levonva. Ha nincs elég pénz az elszállításra, a hulladék a tárolóban gyűlik; a 100 egységes kapacitás elérésekor a reaktor álljon le. A készlet ne legyen eladható. Az egységdíj balanszjavaslat, a hosszú távú végleges elhelyezés még nincs modellezve.
- Az uránérc, reaktorfűtőanyag és kiégett fűtőelem belső készletként kezelendő, nem kézi eladásra szánt termék. Ehhez az irányítópult és az erőforrás-kezelés későbbi bővítése szükséges.
- A kitermelés +4, a dúsítás +1, az atomenergia +0,2 pont/perc értéke játékmeneti terhelésjavaslat, nem valós CO₂-egyenérték vagy nukleáris biztonsági mutató.
- **Nyerges vontató:** a 300 kapacitás/út javasolt; a `truck` és `tanker-truck` kapacitása nincs megadva. A három jármű kapacitásait, szállítható termékeit és útidejét együtt kell balanszolni. A vontató modellszkriptje dobozos és konténeres változatot is leír, de a készletben lévő slug csak `semi-truck`; a konténeres variáns nem külön modellmappa.

### Ágak közötti szakosodás (javaslat)

Egyik energiaág se zárja ki a többit: a játékos később mindet feloldhatja. A javasolt szakosodási bónusz a kiválasztott ágba tartozó épületek **10%-os építésiár-kedvezménye**. Ez enyhe, tartós előny, nem tiltja le a többi ágat. A kedvezmény mértéke, a választás időpontja és módosíthatósága még jóváhagyandó.

## Tech tree

```
Tier 0  Bánya ─ Pumpjack ─ Raktár
Tier 1  Erőmű / Szélerőmű / Napelempark ─ Transzformátor
        Raktár ─ Rakodóraktár
Tier 2  Hőerőmű / Olajfúrótorony ─ Finomító ─ Teherautók / Kotró
        Napelempark ─ Napelemfarm
        Finomító / Erőmű ─ Gáztisztítók
        Bánya + Transzformátor ─ Uránbánya (tervezett modell)
Tier 3  Finomító + Bánya + Erőmű ─ Gyár
        Uránbánya ─ Urándúsító
Tier 4  Urándúsító ─ Atomerőmű
```

### Mermaid diagram

```mermaid
flowchart TD
    coal_mine["Szénbánya"] --> pp["Erőmű"]
    coal_mine --> ps["Hőerőmű"]
    coal_mine --> fac["Gyár"]
    pp --> ps
    pp --> fac
    pump["Pumpjack"] --> gas["Gázfúrótorony"]
    pump --> rig["Olajfúrótorony"]
    pp --> anygen{"Legalább egy energiatermelő technológia"}
    wind["Szélerőmű"] --> anygen
    solar["Napelempark"] --> anygen
    anygen --> tr["Transzformátor"]
    anygen --> gas
    tr --> rig
    coal_mine --> umine["Uránbánya (tervezett modell)"]
    tr --> umine
    umine --> enrich["Urándúsító"]
    tr --> enrich
    enrich --> nuclear["Atomerőmű"]
    tr --> nuclear
    tr --> ref["Finomító"]
    rig --> ref
    ref --> fac
    coal_mine --> exc["Kotró"]
    ref --> exc
    ref --> truck["Teherautó"]
    store["Raktár"] --> truck
    ref --> tanker["Tartálykocsi"]
    ref --> semi["Nyerges vontató"]
    store --> loading["Rakodóraktár"]
    loading --> tanker
    loading --> semi
    pp --> scrub["Nedves / száraz gáztisztító"]
    ref --> scrub
    solar --> farm["Napelemfarm"]
    tr --> farm
```

A diagram nyilai előfeltételt jelölnek; az „legalább egy energiatermelő technológia” csomópont alternatív (OR) feltétel, nem követeli meg egyszerre a szenes, szél- és napenergiaágat. Az ágak szándékosan nem kényszerítik a játékost előbb gáztisztítót építeni ahhoz, hogy tiszta energiához jusson: a szél- és napenergia már Tier 1-ben elérhető. Ez a dilemma-specifikáció azon célját szolgálja, hogy a tisztább út valódi alternatíva legyen, ne csak a fosszilis ág végső jutalma. A természetes pályaelemek (erdő, tó, famező, bokormező) nem technológiai feloldások.

## Nyitott kérdések

- A számok jóváhagyása vagy átírása.
- A kotró szükséglete és bónusza, valamint a teherautók szállítási kapacitása.
- A tisztító épületek hatótávja (szomszédos mező, sugár vagy a teljes térkép).
- A javasolt feloldási és építési árak, valamint a 3 000 $ kezdőpénz és 20 energiaegység jóváhagyása.
- A javasolt 25 $/egység automatikus hulladékelszállítási díj jóváhagyása; mi történjen, ha a játékosnak nincs elég pénze, azon túl, hogy a megtelt reaktor leáll?
- Energiahiánynál az épületek arányosan kevesebb energiát kapnak, ezért a termelésük arányosan csökken; teljes energiahiánynál leállnak. Részletek: [Játékmeneti dilemma](./game-dilemma.md#gazdaság-és-készletek).
- Mi történik, ha elfogy egy épület más alapanyaga (leáll, vagy automatikusan vásárol)?
- Mekkora a raktárkapacitás kezdetben, és mi történik, ha megtelik?
- Az uránbánya 3D modelljének elkészítése a `uranium-mine` sluggal.
- A reaktor beépített 100 egységes ideiglenes tárolójának ürítése vagy bővítése: kell-e később külön végleges tárolótechnológia/modell?
- A belső uránkészletek megjelenítése az irányítópulton; ezek nem adhatók el, de a készlet és a reaktortároló telítettsége legyen látható.
- A szakosodási bónusz 10%-os építésiár-kedvezményének jóváhagyása, valamint a választás időpontja és módosíthatósága.
- A nedves és száraz gáztisztító jelenleg azonos működésű; kell-e eltérő hatékonyság, energia-/vízigény vagy ár?
- A napenergia jelenlegi +0,5 szennyezési értéke közvetlen működési kibocsátás vagy életciklus-terhelés? A metrikát tisztázni kell, hogy a tiszta technológia összevethető legyen a fosszilis ággal.
- A játékspecifikáció `game-dilemma.md` további nyitott döntései: nettó vagy felhalmozott környezeti mutató; automatikus üzemi készlettartalék; a természet terhelésének visszafordíthatósága. Az ágak egy mentésen belül feloldhatók; csak a szakosodási bónusz részletei nyitottak.
