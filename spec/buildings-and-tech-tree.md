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
| Bánya (`mine`) | 5 energia | 10 szén | ~40 | +3 |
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

A szenes erőmű nyeresége szándékosan kicsi, mert a szenet ki kell termelni vagy meg kell venni. A zöld energia ugyanannyi egységért szennyezésmentes, de kevesebb hozamú.

A két gáztisztító funkciója azonos. A játékban eldönthető, hogy különböznek-e (például a nedves hatékonyabb, a száraz olcsóbb).

## Tech tree

```
Tier 0  Bánya ───────────── Pumpjack ───────── Raktár
           │                    │
Tier 1  Kotró              Gázfúrótorony ───── Teherautó
           │                    │
        Erőmű (szén) ──────────┴─> Transzformátor
           │
Tier 2  Hőerőmű ──> Olajfúrótorony ──> Finomító ──> Gyár
           │              │               │
Tier 3  Gáztisztító <─────┴───────────────┘  (szennyezés -60%)
           │
Tier 4  Szélerőmű ──> Napelempark ──> Napelemfarm   (zöld energia)
```

### Mermaid diagram

```mermaid
flowchart TD
    subgraph T0["Tier 0: nyersanyag"]
        mine["Bánya<br/>5 energia → 10 szén<br/>+3 szennyezés"]
        pump["Pumpjack<br/>3 energia → 8 olaj<br/>+3"]
        store["Raktár<br/>2 energia, tárhely<br/>0"]
    end
    subgraph T1["Tier 1: alap infrastruktúra"]
        exc["Kotró<br/>1 üzemanyag, bánya +50%<br/>+2"]
        gas["Gázfúrótorony<br/>6 energia → 12 gáz<br/>+2"]
        truck["Teherautó<br/>1 üzemanyag, szállítás<br/>+1"]
        pp["Erőmű<br/>10 szén → 40 energia<br/>+6"]
        tr["Transzformátor<br/>elosztás, -10% veszteség<br/>0"]
    end
    subgraph T2["Tier 2: nehézipar"]
        ps["Hőerőmű<br/>40 szén → 200 energia<br/>+10"]
        oil["Olajfúrótorony<br/>15 energia → 40 olaj<br/>+5"]
        ref["Finomító<br/>20 energia + 30 olaj → 25 üzemanyag<br/>+9"]
        fac["Gyár<br/>20 energia + 10 szén → 6 áru<br/>+7"]
    end
    subgraph T3["Tier 3: tisztítás"]
        scr["Nedves gáztisztító<br/>8 energia, -60% szennyezés"]
        dry["Száraz gáztisztító<br/>8 energia, -60% szennyezés"]
    end
    subgraph T4["Tier 4: zöld energia"]
        wind["Szélerőmű<br/>12 energia<br/>0"]
        solar["Napelempark<br/>15 energia<br/>+0,5"]
        farm["Napelemfarm<br/>30 energia<br/>+0,5"]
    end

    mine --> exc
    mine --> pp
    pump --> gas
    store --> truck
    pp --> tr
    pp --> ps
    tr --> oil
    ps --> oil
    oil --> ref
    ref --> fac
    mine --> fac
    ps --> scr
    ref --> scr
    scr --> dry
    dry --> wind
    wind --> solar
    solar --> farm
    ref -. üzemanyag .-> truck
    ref -. üzemanyag .-> exc
```

Az irány a "turning green" témát követi: a korai szenes és olajos szint sokat termel és szennyez, a zöld ágra váltás fokozatosan csökkenti a szennyezést.

## Nyitott kérdések

- A számok jóváhagyása vagy átírása.
- A kotró szükséglete és bónusza, valamint a teherautók szállítási kapacitása.
- A tisztító épületek hatótávja (szomszédos mező, sugár vagy a teljes térkép).
- A technológiák feloldási ára, az épületek építési és fejlesztési ára, valamint a kezdőpénz.
- **Indulási zsákutca:** a bányának energia kell, a szenes erőműnek szén (és előbb a bánya), a zöld energia pedig csak Tier 4. Vásárlás funkció nincs a felületen. Javaslat: az új játék kezdő energiakészlettel vagy egy ingyenes alap energiaforrással induljon.
- Mi történik, ha elfogy egy épület alapanyaga (leáll, vagy automatikusan vásárol)?
- Mekkora a raktárkapacitás kezdetben, és mi történik, ha megtelik?
- Az `assets/models/` mappában van `nuclear-plant`, `uranium-enrichment-plant` és `semi-truck` modell is, de ezek nincsenek a táblázatban.
