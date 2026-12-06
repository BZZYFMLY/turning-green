# Épületek és tech tree

> **Állapot: javaslat, nem jóváhagyott balansz.** A számok kiinduló értékek, a játékmenet-döntés a projekt gazdájáé. Jóváhagyás után a `spec/` többi részébe és a `game/` konfigurációba kerülnek.

## Egységek

- Érték: becsült nettó $/perc, ha a termelést eladják (a nyersanyag- és energiaköltség levonása után). Ez csak balanszmutató: pénz kizárólag kézi eladásból származik, lásd [Irányítópult](./dashboard.md#eladás).
- Termelés és szükséglet: egység/perc. **Jóváhagyva:** a perc a futó játékidő **valós perce**; 1 játéknap = 2 valós perc, és szünetben, nyitott pause menüben vagy bezárt játéknál az idő nem telik. **(javaslat)** A termelés folyamatos (törtegységekben halmozódik), nem egységenkénti ciklusokban.
- Szennyezés: pont/perc. A pozitív érték szennyez, a negatív tisztít vagy elnyel.
- A gazdaság egyetlen központi készletet használ: minden épület ebből veszi fel a működéséhez szükséges erőforrásokat, és ide adja le a termelését. Az épületeknek nincs elkülönített készletük. A központi készlet mérete **véges**, a megépített raktáraktól függ, lásd [Tárolás](#tárolás).
- Ha a központi készletből elfogy egy épület szükséges, nem energia jellegű alapanyaga, az adott épület termelése leáll, és csak az alapanyag pótlásakor indul újra. Automatikus vásárlás nincs.
- **Energiaszabály (jóváhagyva, 2026-12-06; felülírja a korábbi arányos elosztást):** amíg van tárolt energia, minden bekapcsolt fogyasztó teljes erővel működik, a termelés és az igény különbségét a raktár fedezi. Ha a tárolt energia elfogy, és a termelés nem fedezi az összes fogyasztót, a játék **a lehető legtöbb fogyasztót tartja működésben**: a legkisebb igényűektől kezdve annyit hagy bekapcsolva, amennyit a termelés elbír (egyenlő igénynél a régebbit), a többit kikapcsolja (állapot: „Leállt: kevés energia”), és a HUD-on jelzi. Termelés nélkül minden fogyasztó leáll. Az így leállított épületek **csak kézzel** kapcsolhatók vissza (infóablak), és csak akkor, ha a termelés többlete fedezi az igényüket, **vagy** a tárolt energia legalább 5 percig fedezi a hiányt (`BALANCE.switchOnMinutes`; ha a tárolt energia újra elfogy, a szabály ismét leállítja őket); különben a gomb tiltott, és kiírja, mennyi tárolt energia kellene. A játékos által kikapcsolt épület szabadon visszakapcsolható. Részleges (arányos) működés energiahiány miatt nincs; az alapanyaghiány továbbra is arányos. Részletek: [Játékmeneti dilemma](./game-dilemma.md#gazdaság-és-készletek).

## Tárolás

- **Jóváhagyva:** a készlet nem végtelen. Egy kis raktár (`warehouse`) összesen **500**, egy nagy raktár (`loading-warehouse`) összesen **1 000** egységet tárol. A raktárak kapacitása összeadódik, és a termékek közösen használják.
- **Jóváhagyva:** ha a raktárak megteltek, a további termelés **elvész**.
- **Jóváhagyva (2026-12-06):** raktár lerombolásakor, ha a megmaradt kapacitás kisebb a készletnél, a többlet **elvész**: minden termék ugyanakkora arányban veszít (pl. 1 000 kapacitásból 800 tele, az egyik kis raktár lerombolása után 500 marad, és mindegyik termék 37,5%-ot veszít). **Kivétel a kiégett fűtőelem:** annak mennyisége változatlan marad (csak kézzel szállítható el), a többi termék adja át neki a helyet; ha önmagában is több helyet foglal a kapacitásnál, a többi termék elfogy.
- Az energia is tárolható és eladható készlet.
- **(javaslat)** Egy időlépésben a fogyasztás előbb a friss termelésből fedeződik; csak a fel nem használt többlet kerül raktárba, illetve vész el.
- **Jóváhagyva:** az uránérc és a reaktorfűtőanyag is a közös raktárhelyet foglalja; ha eltömik a raktárakat, az a játékos döntéseinek következménye. **Jóváhagyva (2026-12-06):** a kiégett fűtőelem is a közös raktárhelyet foglalja, egységenként **10 helyet** (korábban külön, 100 egységes tárolója volt).

## Alapárak

**Jóváhagyva (2026-12-05):** minden termék kb. 50%-kal többet ér, mint az első változatban (szén 5, olaj 8, gáz 6, energia 2, üzemanyag 20, áru 30 $ volt), mert az eladásból túl lassan lehetett fejlődni.

| Nyersanyag | Ár |
|---|---|
| Szén | 10 $ |
| Olaj | 15 $ |
| Gáz | 11 $ |
| Energia | 3 $ |
| Üzemanyag | 30 $ |
| Áru | 45 $ |
| Uránérc **(javaslat, 2026-12-06)** | 14 $ |
| Reaktorfűtőanyag **(javaslat, 2026-12-06)** | 450 $ |

Az urántermékek 2026-12-06 óta eladhatók. A reaktorfűtőanyag elégetve többet ér (1 egység → 240 energia = 720 $), mint eladva.

## Épületek

| Épület (slug) | Szükséglet | Termelés | Érték (nettó $/perc) | Szennyezés |
|---|---|---|---|---|
| Szénbánya (`coal-mine`) | 5 energia | 10 szén | ~65 | +3 |
| Kotró (`excavator`) | – | a bánya kitermelése +50%; bányára kerül ([rátét](#rátétek)) | +40 | +2 |
| Erőmű (`powerplant`) | 6 szén (2026-12-06 előtt 10) | 40 energia | ~72 | +6 |
| Hőerőmű (`power-station`) | 40 szén | 200 energia | ~280 | +10 |
| Transzformátor (`transformer-station`) | – | megszünteti a 10%-os energiaveszteséget | 0 | 0 |
| Napelempark (`solar-park`) | – | 12 energia | 36 | 0 |
| Napelemfarm (`solar-farm`) | – | 26 energia | 78 | 0 |
| Szélerőmű (`wind-turbine`) | – | 10 energia | 30 | 0 |
| Pumpjack (`oil-pumpjack`) | 3 energia | 8 olaj | ~87 | +3 |
| Gázfúrótorony (`gas-drilling-rig`) | 6 energia | 12 gáz | ~90 | +2 |
| Olajfúrótorony (`oil-drilling-rig`) | 15 energia | 40 olaj | ~435 | +5 |
| Finomító (`oil-refinery`) | 20 energia, 30 olaj | 25 üzemanyag | ~330 | +9 |
| Nedves gáztisztító (`scrubbers`) | 12 energia | a legfeljebb 3 mezőnyire álló épületek CO₂-kibocsátása -40%, szmogja -80% | 0 | 0 |
| Száraz gáztisztító (`scrubber-dry`) | 6 energia | a legfeljebb 3 mezőnyire álló épületek CO₂-kibocsátása -20%, szmogja -50% | 0 | 0 |
| Gyár (`factory`) | 20 energia, 10 szén | 6 áru | ~130 | +7 |
| Kis raktár (`warehouse`) | 2 energia | 500 egység tárhely | 0 | +1 (jóváhagyva, 2026-12-07) |
| Nagy rakodóraktár (`loading-warehouse`) | 2 energia | 1 000 egység tárhely | 0 | +2 (jóváhagyva, 2026-12-07) |
| Teherautó (`truck`) | – | dísz és kis bónusz; raktárhoz kerül ([rátét](#rátétek)) | 0 | +2 |
| Tartálykocsi (`tanker-truck`) | – | dísz és kis bónusz; rakodóraktárhoz kerül ([rátét](#rátétek)) | 0 | +2 |
| Erdő (`forest`) | – | díszítő elem | 0 | 0 |
| Tó (`lake`) | – | díszítő elem | 0 | 0 |
| Famező (`tree-field`) | – | díszítő elem | 0 | 0 |
| Bokormező (`bush-field`) | – | díszítő elem | 0 | 0 |
| Uránbánya (`uranium-mine`) | 10 energia | 8 uránérc | TBD | +1,5 (2026-12-06 előtt 4) |
| Urándúsító (`uranium-enrichment-plant`) **(javaslat)** | 20 energia, 8 uránérc | 1 reaktorfűtőanyag | TBD | +1 |
| Atomerőmű (`nuclear-plant`) **(javaslat)** | 1 reaktorfűtőanyag | 240 energia, 1 kiégett fűtőelem | TBD | +0,2 |
| Nyerges vontató (`semi-truck`) | – | dísz és kis bónusz | 0 | +2 |

A szenet ki kell termelni; szenet vásárolni nem lehet. A szénerőmű 2026-12-06 óta olcsó, gyors, piszkos áramforrás (6 szén → 40 energia), vagyis valódi korai kísértés. A tiszta energiaág célja, hogy alternatívát adjon a fosszilis termelésre; a napelempark és a napelemfarm szennyezése 0 pont/perc. **Jóváhagyva (2026-12-06):** a szélerőmű esőben, a napelempark és a napelemfarm hótakaró alatt nem termel (az [időjárás-naptár](./lighting-shadows-particles.md#részecske-extrák-megvalósítva) szerint; a HUD előre jelzi). Napszak nincs. A szénerőmű 2026-12-06 óta 6 szenet kér, így a „gyors, olcsó, piszkos áram” valódi korai kísértés (megtérülése a szélerőműével azonos).

**Természet (jóváhagyva):** az erdő, a tó, a famező és a bokormező csak díszítő elem: nem termel (faanyag sincs a játékban), nem nyel el szennyezést, és nincs játékmeneti hatása.

**Transzformátor (jóváhagyva):** alapból az energia 10%-a elvész; egy transzformátor ezt teljesen megszünteti, több nem halmozódik. **(javaslat)** A veszteség a megtermelt energiából vonódik le.

**Kotró (jóváhagyva):** csak a bánya az előfeltétele, üzemanyagot nem fogyaszt, és +50% kitermelést ad annak a bányának, amelyen áll; lásd [Rátétek](#rátétek).

### Rátétek

**Jóváhagyva (2026-12-05):** a kotró és a járművek nem önálló mezőkre kerülnek, hanem egy gazdaépület kijelölt helyére („rátét”). Rácsmezőt nem foglalnak.

| Gazdaépület | Hely | Mi kerülhet rá | Hol áll a modellen |
|---|---|---|---|
| Szénbánya (`coal-mine`) | 1 | kotró | a sárga keretes kotróbeállóban |
| Uránbánya (`uranium-mine`) | 1 | kotró | a szállítóút mellett, a kapu és a rakodóudvar között, az úttal párhuzamosan |
| Kis raktár (`warehouse`) | 1 | teherautó vagy tartálykocsi | a nyitott kapuba betolatva, a fülke kint |
| Nagy rakodóraktár (`loading-warehouse`) | 1 kicsi + 1 nagy | kicsi: teherautó vagy tartálykocsi; nagy: nyerges vontató | a kicsi a jobb oldali, csukott kapu előtt; a nyerges a bal oldali nyitott öbölbe tolatva |

- **Hatás (jóváhagyva, változatlan):** a kotró +50% kitermelést ad a bányájának – a szénbányán szenet, az uránbányán uránércet; járművenként +1% eladási ár, összesen legfeljebb +10%.
- **Elhelyezés:** a ghost a kurzor alatti épület szabad helyére ugrik (zöld); ha az épület nem fogadja vagy nincs szabad helye, a ghost piros, és a sáv kiírja az okát.
- **Lebontás:** a gazdaépülettel együtt a rajta álló rátétek is lebomlanak; mindegyik a kifizetett ára felét adja vissza. A rátét külön is lebontható.
- **Régi mentés:** a korábban önállóan lerakott kotró és jármű betöltéskor eltűnik, és a teljes ára visszajár.
- A helyek pontos koordinátái a modellszkriptekből számolva: `game/src/config/attachments.js`.

A nedves gáztisztító 12 energia/percet használ, a száraz 6-ot. **Jóváhagyva (2026-12-06, a [gazdasági vizsgálat](../plans/economy-review.md) alapján, jóváhagyva 2026-12-06):** a tisztító CO₂-csökkentő hatású marad, de gyengébben (nedves −40%, száraz −20%), a szmogot (a ködöt és a füstöt) viszont erősen csökkenti (nedves −80%, száraz −50%). A valós füstgázmosók főleg a kén-dioxidot és a port szűrik ki, a CO₂-t csak kevéssé. **Hatókör (jóváhagyva, 2026-12-06):** azok az épületek, amelyeket legfeljebb **3 szabad mező** választ el a tisztítótól, átlósan is (`BALANCE.scrubRange`; 2026-12-06-ig 1 mező volt). A kötelező térköz miatt a legközelebbi épületek pontosan 1 mezőre állnak, így egy tisztító több szomszédot is tisztíthat. A régi mentések egymáshoz érő épületei is a hatókörben vannak.

**Tipp (jóváhagyva, 2026-12-06):** ha a CO₂ eléri a 3%-ot, majd a 10%-ot, és még nem áll gáztisztító, a HUD egyszer-egyszer tippet ad: ha nincs feloldva, a TECH TREE-re, ha fel van oldva, az építésre irányít. A csökkentés a [CO₂-szám](./game-dilemma.md#co₂-szám-a-hud-on) lassabb növekedésében jelenik meg.

**Gáztisztítók halmozódása (javaslat):** ha egy épület több gáztisztító hatókörébe esik, a csökkentések **szorzódnak** (a megmaradó kibocsátás a megmaradó hányadok szorzata), és az együttes csökkentés legfeljebb **90%**. Így a második tisztító még hasznos, de egyre kevesebbet ad, és egy épület kibocsátása soha nem nullázható ki. A táblázat a CO₂-csökkentést mutatja (2026-12-06 óta); a szmogé a régi értékeké (száraz 50%, nedves 80%, korlát 90%).

| Hatókör | Számítás | Együttes csökkentés |
|---|---|---:|
| 1 száraz | 1 − 0,8 | 20% |
| 1 nedves | 1 − 0,6 | 40% |
| 2 száraz | 1 − 0,8 × 0,8 | 36% |
| 1 nedves + 1 száraz | 1 − 0,6 × 0,8 | 52% |
| 2 nedves | 1 − 0,6 × 0,6 | 64% |

- A tisztító saját energiaigénye ugyanúgy terheli az energiamérleget; ha az [energiaszabály](#egységek) leállítja, nem tisztít, amíg vissza nem kapcsolják.
- A gáztisztítók egymásra nem hatnak (nekik nincs kibocsátásuk).

## Pálya

- **Jóváhagyva:** a pálya négyzetrácsos és **végtelen**. Csak a látótávolságon belüli rész renderelődik; a [látótávolság a Settingsben állítható](./pause-menu.md#settings).
- **Jóváhagyva:** egy épület több mezőt is foglalhat, és minden oldallal vagy sarokkal érintkező épület szomszédos.
- **Jóváhagyva (2026-12-06):** két épület között legalább **1 szabad mező** kell, átlósan is; ennél közelebb a ghost piros, és a sáv kiírja: „Túl közel”. A rátétek (kotró, járművek) nem foglalnak mezőt, rájuk nem vonatkozik. A régi mentésekben egymáshoz érő épületek a helyükön maradnak.
- **Jóváhagyva (2026-12-06):** az épületek 90°-onként forgathatók, lásd [Építés menete](./dashboard.md#építés-menete). A mentésben az épület `r` mezője a negyedfordulatok száma (1–3; forgatás nélkül nincs mező, így a régi mentések változatlanok). Páratlan `r` felcseréli a lefoglalt terület szélességét és mélységét; a térköz, a gáztisztító hatóköre és a díszítési bírság a forgatott területtel számol. A modell, a füst, a részecske-extrák és a rátétek helyei (kotró, járművek) a gazdaépülettel együtt fordulnak. A rátétek maguk nem forgathatók.
- **Jóváhagyva (2026-12-06):** sűrűbb díszítés: chunkonként 4–8 elhelyezési próbálkozás (korábban 2–5). Mivel ettől a mentések díszítése új elrendezést kap, betöltéskor az épületek alá eső díszítés bírság nélkül eltűnik.
- **Jóváhagyva:** a díszítő természeti elemek véletlenszerűen jelennek meg a pályán. Ha a játékos a helyükre épít, az **pénzbüntetéssel** jár. **Jóváhagyva:** 20 $ minden elfoglalt díszített mező után. **(javaslat)** Az építéskor vonódik le, a ghost előre mutatja.
- **(javaslat)** A látótávolságon kívüli épületek is termelnek, fogyasztanak és növelik a CO₂-számot.

## Technológiafeloldási és építési költségek (javaslat)

**Jóváhagyva (2026-12-05):** a tiszta energia olcsóbb lett (szélerőmű 1 600 → 900, napelempark 1 800 → 1 000, napelemfarm 3 600 → 2 000 $), mert túl drága volt. Megtérülés az új árakkal (építés + feloldás, energiaveszteséggel): szélerőmű kb. 28, napelempark kb. 25, napelemfarm kb. 36, széntüzelésű erőmű kb. 54 perc; a szénbánya kb. 8, a pumpjack kb. 7 perc, de szennyeznek.

Az alábbi összegek **játékegyensúlyi javaslatok**, nem valós építési költségek és még nem jóváhagyott értékek. A feloldási ár egyszeri technológiai költség; az építési ár minden elhelyezett példányra vonatkozik. A játék jelenlegi szabálya szerint pénz kézi eladásból származik. A `0` azt jelenti, hogy nincs feloldási díj, nem azt, hogy az épület ingyen megépíthető.

A költségek a tervezett játékmeneti sorrendet és a termelési ráták nagyságrendjét fejezik ki: a belépő technológiák olcsók, a nagyobb ipari termelés és a nukleáris ág jelentős beruházást kér. Ezek nem valós beruházási költségekből átszámolt árak. Fejlesztési/upgrade ár nincs megadva, mert a fejlesztési szintek és hatásaik még nincsenek specifikálva.

### Kezdőállapot

Az új mentés **1 000 $ kezdőpénzt** kap **(a pontos összeg javaslat)**, és egy már megépített pumpjackkel (`oil-pumpjack`, jóváhagyva, 2026-12-05) és kis raktárral (`warehouse`) indul; ezek ára nem vonódik le a kezdőpénzből. A központi készlet **150 energiaegységgel indul** (jóváhagyva); a **0 kezdő szén** alapértelmezett balanszjavaslat.

A pumpjack (3) és a raktár (2) együtt 5 energia/percet fogyaszt, így a kezdő energia 30 percre elég, közben 240 olaj termelődik (2 880 $). Már a kezdőpénz (1 000 $) is fedez egy szélerőművet (900 $); a 30 perc alatt összejön például egy szénbánya (500 $) és egy erőmű (300 + 1 200 $) ára is. A szénbánya technológiája a kezdéstől fel van oldva (ingyenes, előfeltétel nélküli).

| Tier | Technológia / modell (slug) | Előfeltétel | Feloldás ($) | Építés ($) |
|---|---|---|---:|---:|
| 0 | Szénbánya (`coal-mine`) | nincs | 0 | 500 |
| 0 | Pumpjack (`oil-pumpjack`) | nincs | 0 | 650 |
| 0 | Kis raktár (`warehouse`) | nincs | 0 | 200 |
| 0 | Erdő (`forest`) | Díszítő pályaelem, nem feloldható technológia | – | – |
| 0 | Tó (`lake`) | Díszítő pályaelem, nem feloldható technológia | – | – |
| 0 | Famező (`tree-field`) | Díszítő pályaelem, nem feloldható technológia | – | – |
| 0 | Bokormező (`bush-field`) | Díszítő pályaelem, nem feloldható technológia | – | – |
| 1 | Szélerőmű (`wind-turbine`) | nincs; a tiszta energiaág közvetlenül elérhető | 0 | 900 |
| 1 | Napelempark (`solar-park`) | nincs; a tiszta energiaág közvetlenül elérhető | 0 | 1 000 |
| 1 | Erőmű (`powerplant`) | Bánya | 300 | 1 200 |

**Zöld árcsökkenés (jóváhagyva, 2026-12-06):** a tiszta ág (szélerőmű, napelempark, napelemfarm) építési ára minden játéknappal 1,5%-kal és minden megépített tiszta épülettel 0,5%-kal csökken, legfeljebb a listaár 50%-áig (2026-12-06 után hangolva: korábban 1%, 3%, 40%; az idő számít többet, hogy a későn, olcsón átálló is nyerjen) (`BALANCE.green*`). A szakosodási kedvezmény erre szorzódik. Valós háttér: a nagyerőművi napelemes áram ára 2010 és 2023 között kb. 90%-kal csökkent (IRENA); lásd [gazdasági vizsgálat](../plans/economy-review.md).
| 1 | Transzformátor (`transformer-station`) | legalább egy energiatermelő technológia | 250 | 800 |
| 1 | Gázfúrótorony (`gas-drilling-rig`) | Pumpjack és legalább egy energiatermelő technológia | 400 | 1 400 |
| 1 | Rakodóraktár (`loading-warehouse`) | Raktár | 200 | 500 |
| 2 | Napelemfarm (`solar-farm`) | Napelempark és Transzformátor | 900 | 2 000 |
| 2 | Hőerőmű (`power-station`) | Bánya és Erőmű | 900 | 3 200 |
| 2 | Olajfúrótorony (`oil-drilling-rig`) | Pumpjack és Transzformátor | 1 000 | 3 000 |
| 2 | Finomító (`oil-refinery`) | Olajfúrótorony és Transzformátor | 1 000 | 2 800 |
| 2 | Teherautó (`truck`) | Finomító és Raktár | 250 | 750 |
| 2 | Tartálykocsi (`tanker-truck`) | Finomító és Rakodóraktár | 400 | 1 000 |
| 2 | Nyerges vontató (`semi-truck`) | Finomító és Rakodóraktár | 600 | 1 600 |
| 2 | Kotró (`excavator`) | Bánya | 300 | 700 |
| 2 | Nedves gáztisztító (`scrubbers`) | legalább egy szennyező technológia | 700 | 1 500 |
| 2 | Száraz gáztisztító (`scrubber-dry`) | legalább egy szennyező technológia | 300 | 800 |
| 2 | Uránbánya (`uranium-mine`) | Bánya és Transzformátor | 1 200 | 3 200 (2026-12-06 előtt 4 800) |
| 3 | Gyár (`factory`) | Erőmű, Bánya és Finomító | 1 500 | 4 200 |
| 3 | Urándúsító (`uranium-enrichment-plant`) | Uránbánya és Transzformátor | 2 500 | 4 000 (2026-12-06 előtt 10 000) |
| 4 | Atomerőmű (`nuclear-plant`) | Urándúsító és Transzformátor | 5 000 | 8 000 (2026-12-06 előtt 20 000) |

### Uránág: működési javaslatok és korlátozások

- **Modellállapot:** a 3D modell elkészült. Ez a specifikációs módosítás a modellfájlokat nem érinti.
- **Lánc:** Uránbánya (8 uránérc/perc) → Urándúsító (8 uránérc + 20 energia → 1 reaktorfűtőanyag/perc) → Atomerőmű (1 reaktorfűtőanyag → 240 energia + 1 kiégett fűtőelem/perc). Ezek absztrakt játékegységek, nem valós tömeg- vagy dúsítási arányok.
- **Folyamatos készlet:** az uránbánya lelőhelye végtelen, de a kitermelést 8 egység/percre és 10 energia/percre korlátozzuk javaslatként. Így a nyersanyag nem fogy el, de a termelési lánc energia-, beruházási és környezetterhelési ára megmarad.
- **Kiégett fűtőelem:** a reaktor a kiégett fűtőelemet a központi készletbe adja le; nincs helyszíni vagy épületenkénti tároló. **Jóváhagyva (2026-12-06):** a kiégett fűtőelem a közös raktárban van, egységenként **10 raktárhelyet** foglal. Az atomerőmű csak annyit termel, amennyi kiégett fűtőelemnek van hely; teli raktárnál lelassul vagy leáll („Lassít: megtelt a raktár”), és amikor ismét van hely, újraindul. A kiégett fűtőelem a raktárba elsőként kerül be, a többi termék csak a maradó helyre. Külön kezelési technológia vagy modell nincs: a hulladékot fizetős elszállítási szolgáltatás távolítja el. **Jóváhagyva (2026-12-06):** az elszállítás **kézi**: a [MARKET](./dashboard.md#kiégett-fűtőelem-elszállítás) oldalon a játékos indítja, **50 $/darab** (2026-12-06 óta; előtte 10 $), és csak annyit, amennyire a pénze elég. Automatikus elszállítás nincs, a `SELL ALL` sem viszi el. Amíg nem szállítják el, a hulladék gyűlik és kiszorítja az árut, végül a reaktor leáll; adósság nem keletkezik. A készlet nem eladható; az elszállítás eltávolítja a játékból, külön végleges elhelyezési épület nincs modellezve.
- **Jóváhagyva (2026-12-06):** az uránérc és a reaktorfűtőanyag eladható a MARKET oldalon (tartalékkal, mint a többi termék); a kiégett fűtőelem nem adható el, csak elszállítható.
- A kitermelés +4, a dúsítás +1, az atomenergia +0,2 pont/perc értéke játékmeneti terhelésjavaslat, nem valós CO₂-egyenérték vagy nukleáris biztonsági mutató.
- **Járművek (jóváhagyva):** díszítő elemek egy kis bónusszal; nem szállítanak, nem fogyasztanak üzemanyagot, és nem mozognak (a kerekük sem forog, lásd [Animációk](./animations.md)). **Kibocsátás (jóváhagyva):** a teherautó, a tartálykocsi és a nyerges vontató példányonként +2 pont/perc kibocsátást ad. **Bónusz (jóváhagyva):** minden lehelyezett jármű +1% eladási árat ad, összesen legfeljebb +10%-ot. A modellszkript dobozos és konténeres nyerges vontatót ír le, de a készletben csak `semi-truck` modellmappa van; a konténeres változat nem külön játékbeli technológia.

### Ágak közötti szakosodás (jóváhagyott szabály)

Egyik energiaág se zárja ki a többit: a játékos később mindet feloldhatja. A szakosodás nem kötelező, automatikusan és csendben történik: az az energiaág lesz szakosodott, amelyikből a legtöbb, kifejezetten az ághoz tartozó épületet építették. A bónusz csak az aktuálisan szakosodott ág épületeire jár: **10%-os építésiár-kedvezmény**; az aktív szakosodás a darabszámok változásakor automatikusan frissül. **Alapértelmezés döntetlennél:** egyik ág sem kap bónuszt, amíg valamelyik egyedül nem vezet.

| Ág (jóváhagyva) | Épületek |
|---|---|
| Fosszilis | `coal-mine`, `powerplant`, `power-station`, `oil-pumpjack`, `gas-drilling-rig`, `oil-drilling-rig`, `oil-refinery` |
| Tiszta | `wind-turbine`, `solar-park`, `solar-farm` |
| Nukleáris | `uranium-mine`, `uranium-enrichment-plant`, `nuclear-plant` |

A többi épület közös infrastruktúra, nem számít bele; a kezdéskor kapott pumpjack és raktár sem.

## Tech tree

```
Tier 0  Szénbánya · Pumpjack · Kis raktár
Tier 1  Szénbánya ─ Erőmű
        Szélerőmű · Napelempark (előfeltétel nélkül)
        legalább egy energiatermelő ─ Transzformátor
        Pumpjack + legalább egy energiatermelő ─ Gázfúrótorony
        Kis raktár ─ Nagy rakodóraktár
Tier 2  Szénbánya + Erőmű ─ Hőerőmű
        Pumpjack + Transzformátor ─ Olajfúrótorony ─ Finomító (+ Transzformátor)
        Finomító + raktár ─ Járművek
        Szénbánya ─ Kotró
        Napelempark + Transzformátor ─ Napelemfarm
        legalább egy szennyező technológia ─ Gáztisztítók
        Szénbánya + Transzformátor ─ Uránbánya
Tier 3  Finomító + Szénbánya + Erőmű ─ Gyár
        Uránbánya + Transzformátor ─ Urándúsító
Tier 4  Urándúsító + Transzformátor ─ Atomerőmű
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
    ref --> truck["Teherautó"]
    store["Raktár"] --> truck
    ref --> tanker["Tartálykocsi"]
    ref --> semi["Nyerges vontató"]
    store --> loading["Rakodóraktár"]
    loading --> tanker
    loading --> semi
    coal_mine --> anypol{"Legalább egy szennyező technológia"}
    pump --> anypol
    anypol --> scrub["Nedves / száraz gáztisztító"]
    solar --> farm["Napelemfarm"]
    tr --> farm
```

A diagram nyilai előfeltételt jelölnek; az „legalább egy energiatermelő technológia” csomópont alternatív (OR) feltétel, nem követeli meg egyszerre a szenes, szél- és napenergiaágat. Az ágak szándékosan nem kényszerítik a játékost előbb gáztisztítót építeni ahhoz, hogy tiszta energiához jusson: a szél- és napenergia már Tier 1-ben elérhető. Ez a dilemma-specifikáció azon célját szolgálja, hogy a tisztább út valódi alternatíva legyen, ne csak a fosszilis ág végső jutalma. A gáztisztítók feltételét már a kezdéskor feloldott szénbánya és pumpjack teljesíti, így az elejétől feloldhatók. A természetes pályaelemek (erdő, tó, famező, bokormező) díszítő elemek, nem technológiai feloldások.

## Nyitott kérdések

- A még jóvá nem hagyott balanszszámok felülvizsgálata a játék tesztelésekor.
