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

A nedves gáztisztító 12 energia/percet használ, a száraz 6-ot. **Jóváhagyva (2026-12-06, a [gazdasági vizsgálat](../plans/done/economy-review.md) alapján, jóváhagyva 2026-12-06):** a tisztító CO₂-csökkentő hatású marad, de gyengébben (nedves −40%, száraz −20%), a szmogot (a ködöt és a füstöt) viszont erősen csökkenti (nedves −80%, száraz −50%). A valós füstgázmosók főleg a kén-dioxidot és a port szűrik ki, a CO₂-t csak kevéssé. **Hatókör (jóváhagyva, 2026-12-06):** azok az épületek, amelyeket legfeljebb **3 szabad mező** választ el a tisztítótól, átlósan is (`BALANCE.scrubRange`; 2026-12-06-ig 1 mező volt). A kötelező térköz miatt a legközelebbi épületek pontosan 1 mezőre állnak, így egy tisztító több szomszédot is tisztíthat. A régi mentések egymáshoz érő épületei is a hatókörben vannak.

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

> **Terep (jóváhagyva 2026-12-17, megvalósítva 2026-12-18):** a pálya valódi domborzatú terep a terepgenerálás tanulmánya ([`study/terrain-gen/`](../study/terrain-gen/README.md), [`plans/done/map-generation-plan.md`](../plans/done/map-generation-plan.md)) és a [terep-integráció](../plans/done/terrain-integration-plan.md) szerint. Érvényes a [Terep](#terep), a [Mezők és épületek](#mezők-és-épületek) és az [Ipari utak](#ipari-utak) szakasz. A [sík pálya](#előzmény-a-sík-pálya-2026-12-17-ig) leírása csak előzmény: a dombok és hegyek modelljei, a kis díszítő foltok, a nagy erdők, a települések és utak régi elhelyezése és a régi forgalmi rétegek már nincsenek a játékban.

### Terep

A terepgenerálás tanulmányában elfogadott szabályok; a pontos értékek a `game/src/config/mapgen.js` és a `game/src/config/worldSizes.js` fájlban vannak (a tanulmány `MENTÉS` gombja írja őket).

- **Szintek:** a terep cellasarkonként egész szintekből áll, **1 szint = 1 m**; a tenger szintje 0. Két sarok között a felszín lineárisan, simítva látszik.
- **Világméret és játéktér:** a játék indításakor választható méret (`tiny` 2 km, `small` 3,5 km, `medium` 5 km, `large` 7 km a kezdőhelyek között). A játéktér egy négyzet a kezdőhelyek 3 × 3-as rácsa körül, a szélső rácshelyeken túl a kezdőhely-távolság felével. **A kamera nem hagyhatja el.** Részletes világ (szintek, települések, utak, növényzet) csak a játéktéren belül van; kívül a láthatárig durva terep-háttér látszik.
- **Kezdőhelyek:** 8 lehetséges kezdőhely egy 3 × 3-as rácson (a középső hely üres), seedből eltolva. A **garanciazóna** 600 m, a széle szabálytalan (±200 m); legalább 400 m-ig biztosan szárazföld, sík, víz és szikla nélkül. **Egyjátékos módban (jóváhagyva, 2026-12-18)** a játékos a 8 kezdőhely egyikén indul, amelyet a seed választ ki: minden új játék (a főmenü `GYORS JÁTÉK`-a is) más tájon kezdődik, ugyanaz a seed viszont mindig ugyanazt a kezdőhelyet adja. Többjátékos módban a játékosok sorban kapják a kezdőhelyeket.
- **Víz:**
  - **tenger** a szárazföld 15–25%-án, öblökkel, félszigetekkel, szigetekkel;
  - **folyók** a hegyekből a tengerig, mindig lefelé folynak, a felszínük sosem emelkedik; forrásuknál kis forrásbarlang áll; a **torkolatnál** (jóváhagyva, 2026-12-18) a folyó vize a part után legyezőszerűen szétterül, és foltokban, fokozatosan elkeveredik a tenger (vagy a tó) vizével, nem éles szélű csíkként nyúlik be (csak megjelenítés);
  - **tavak:** egy vízszintjük van, mindig mélyedésben ülnek, körülöttük legalább 1 m-es perem.
- **Hegyek:** 600–800 m-es csúcsok, hosszú vonulatok hágókkal és hegycsoportok; a szárazföld kb. 15–20%-a hegyvidék. Minden kezdőhelytől 2–6 km-re (a világmérettel arányosan) van hegy, de a garanciazónát nem érinti. Ritkán fennsík, teraszos vidék és kanyon. **Sziklafal** 4 m-nél nagyobb szintugrásnál, réteges kőfalként. A **hóhatár** nyáron 650 m, havazáskor lejjebb húzódik.
- **Tájegységek:** part, vizenyős, mező, erdővidék, száraz puszta, sziklás, havas; a terep színe, a növényzet és a települések helye ezektől függ.
- **Települések:** a mai 10 modell; a régiójukban a legjobb, száraz, nem túl meredek helyet keresik (a part előny), alattuk a terep puha átmenettel szintbe kerül. Minden település az úthálózat része, ha szárazföldön elérhető.
- **Úthálózat:**
  - az utak a terepen futnak, **legfeljebb 20%-os emelkedővel** (egy szint cellánként); bevágással és töltéssel (legfeljebb 4 m), ahol kell, szerpentinnel;
  - **híd csak folyó fölött** (völgyhíd nincs), legalább 7 m-rel a víz fölött; hossza szerint gerendahíd, rácsos acélhíd vagy függőhíd;
  - a generált utak **alagúton** is átmehetnek a hegyek alatt (egyenesen, vízszintesen, legfeljebb 1,5 km);
  - út nem mehet vízen, sziklafalon, településen át; a tavak partjától 40 m-re marad.
- **Szántóföldek:** az utak mentén 200 × 100 – 500 × 200 m-es táblák termésekkel; **nem építhetők be**.
- **Növényzet:** a szimuláció cellánként a növényzet osztályát ismeri (nincs, cserjés, ritkás, erdő, sűrű erdő); a fák, bokrok, kövek elhelyezése csak megjelenítés. **Fákra építeni lehet (jóváhagyva, 2026-12-18):** a növényzet sosem akadály, a sűrű erdő sem; az épület minden lefedett, még nem irtott növényzetes cellája után 20 $ (az ár az épület által elfoglalt területtel arányos), és a növényzet ott eltűnik (egyszer fizetendő, a bontás után sem újra). Az **ipari utak ingyen irtanak**: az út cellái és mindkét oldalán egy-egy cella fátlan, és oda bírság nélkül lehet építeni; ha az út megszűnik (bontás), a növényzet visszanő.
- **Vízparti díszek és hajók:** stég és világítótorony a parton (a világítótorony forgó fénye éjjel látszik; a játékban a napszakokkal jön); hajók a tengeren, a folyókon és a tavakon. Csak megjelenítés, a szimulációban nincsenek.
- **Forgalom (megjelenítés):** autók és buszok a települések között, teherautók az ipari épületek útkapuinál (az ipari és a települési utakon), repülők a terep és a települések fölött (a légcsavaros gépek légcsavarja forog, `Prop_Spin`, [animációk](./animations.md)), hajók a tengeren, a folyókon és a tavakon; a kipufogók és a kémények füstje. A kamera körül, a látótávolságon belül jelennek meg (`game/src/world/terrain/MapTraffic.js`). A szimulációban nincsenek.
- **Építés a terepen:**
  - **alapszint:** a talp sarkainak átlagszintje, egészre kerekítve;
  - **földmunka:** a talp sarkainak |sarokszint − alapszint| összege; ára **4 $ és 0,05 CO₂-pont egységenként**, a CO₂ után a napi szén-díjjal együtt, egyszer;
  - **tiltási határ:** nem építhető, ha a talp legmagasabb és legalacsonyabb sarka közötti különbség nagyobb a talp rövidebb oldalának 20%-ánál (legalább 2, legfeljebb 12 szint);
  - nem építhető **vízre, sziklafalra, szántóföldre, településre, útra és a játéktéren kívülre**; a ghost előre mutatja a földmunka mennyiségét, árát és CO₂-ját, illetve a tiltás okát;
  - a szintbe hozott alap a bontás után is megmarad (a mentés része); ugyanoda újraépítve nincs újabb földmunka.
- **Determinizmus és pályaváltozat:** a terep, a víz, a települések és az úthálózat a seedből, a világméretből és a pályaváltozatból jön, minden gépen bitre ugyanúgy. A mentés és a szoba `mapVersion` és `worldSize` mezőt kap; a sík pályás (mező nélküli) mentések nem tölthetők be (a mentéslistában `RÉGI PÁLYA: NEM TÖLTHETŐ BE` jelöléssel látszanak, felülírhatók és törölhetők), a terepes változatok mentései mindig betölthetők maradnak.
- **Előkészítés:** a pálya (a szintek, a települések és az úthálózat) minden játék előtt elkészül, folyamatjelzővel (`A PÁLYA ELKÉSZÍTÉSE`); a kész úthálózat ezen a gépen megmarad (IndexedDB), így egy újratöltés vagy visszatérés azonnali. Többjátékos módban a pálya már a lobbyban elkészül ([lobby](./new-game.md#lobby)).
- **Motor:** a pályát a Rust/WASM motor számolja; ha a böngésző nem tudja betölteni, a JavaScript-változat számol helyette. A kettő bitre ugyanazt adja (a tanulmány `npm run check` és `npm run check:browsers` tesztje).

### Mezők és épületek

- A pálya 5 × 5 m-es mezőkből áll; egy épület több mezőt is foglalhat, és minden oldallal vagy sarokkal érintkező épület szomszédos.
- **Térköz (jóváhagyva, 2026-12-06):** két épület között legalább **1 szabad mező** kell, átlósan is; ennél közelebb a ghost piros, és a sáv kiírja: „Túl közel”. A rátétek (kotró, járművek) nem foglalnak mezőt, rájuk nem vonatkozik.
- **Forgatás (jóváhagyva, 2026-12-06):** az épületek 90°-onként forgathatók, lásd [Építés menete](./dashboard.md#építés-menete). A mentésben az épület `r` mezője a negyedfordulatok száma (1–3; forgatás nélkül nincs mező). Páratlan `r` felcseréli a lefoglalt terület szélességét és mélységét; a térköz, a gáztisztító hatóköre és a növényzeti bírság a forgatott területtel számol. A modell, a füst, a részecske-extrák és a rátétek helyei a gazdaépülettel együtt fordulnak; a rátétek maguk nem forgathatók.
- A játéktéren minden épület termel, fogyaszt és növeli a CO₂-számot, akkor is, ha nem látszik; a [látótávolság](./pause-menu.md#settings) csak a rajzot szabja meg.
- Az építés terepszabályai (földmunka, tiltások, növényzet) a [Terep](#terep) szakaszban vannak.

### Ipari utak

- **Épületek (jóváhagyva, 2026-12-07):** a termelő és raktár épületek (szénbánya, olajpumpa, gázfúrótorony, olajfúrótorony, uránbánya, olajfinomító, gyár, urándúsító, kis raktár, nagy rakodóraktár, szénerőmű, nagy szénerőmű, atomerőmű) útcsatlakozási pontot kapnak, és utak kötik be őket egymáshoz és az úthálózathoz. A szélerőmű, a napelemek, a transzformátor és a gáztisztítók nem kapnak utat.
- **Csatlakozási pont és telek a modellben:** `RoadPort_1` üres objektum az épület elején (extras: `road_port`, `dir`, `width`), a bejáratnál, a lefoglalt terület szélén; az épülettel együtt fordul. A modellben betonozott vagy murvás telek (`SM_Lot`) és kocsibeálló (`SM_Driveway`) van, ahol kell, egy cellás előudvarral; a részletek lent, az [előzményben](#települések-és-utak-a-sík-pályán).
- **Nyomvonal (a terepen, 2026-12-17):**
  - az utak a lerakott épületekből számolódnak, az épületek lerakási sorrendjében (a mentés nem tárolja őket; betöltéskor, építéskor és bontáskor újraszámolódnak), így egy új épület a korábbi utakat nem mozdítja el;
  - minden épület a portjától a legközelebbi korábbi ipari úthoz vagy ipari épület portjához csatlakozik, legfeljebb 300 m-re (60 cella); minden összefüggő ipari hálózat egyszer a legközelebbi települési úthoz vagy egy település saját útkapujához is, legfeljebb 600 m-re (120 cella);
  - a játékosok kezdőépületei mindig bekötést kapnak, ha kell, legfeljebb 2 km-ről (400 cella);
  - útkeresés 5 m-es cellákon, csak vízszintesen és függőlegesen: lépés 1, kanyar +2, erdős cella +6. Az út csak szárazföldi, a játéktéren belüli, nem települési és nem szántóföldi cellán mehet, ahol a cella sarkai között legfeljebb 2 szint a különbség; cellánként legfeljebb egy szintet lép. Az épületek akadályok; a települési utakat keresztezheti;
  - az út és mindkét oldalán egy-egy cella **ingyen irtja a növényzetet** ([Terep](#terep), növényzet).
- **Építés:** az ipari utakra nem lehet építeni, ugyanúgy, mint a települések közötti utakra.
- **Teherforgalom (megjelenítés):** teherautók az ipari épületek útkapuinál, az ipari és a települési utakon; a [Terep](#terep) forgalmi pontja szerint.

### Előzmény: a sík pálya (2026-12-17-ig)

> **Nem érvényes, csak előzmény.** A terep előtti, végtelen, sík pálya szabályai és modelljei. Ami ebből ma is érvényes, az a [Mezők és épületek](#mezők-és-épületek) és az [Ipari utak](#ipari-utak) szakaszba került.


- **Jóváhagyva:** a pálya négyzetrácsos és **végtelen**. Csak a látótávolságon belüli rész renderelődik; a [látótávolság a Settingsben állítható](./pause-menu.md#settings).
- **Jóváhagyva:** egy épület több mezőt is foglalhat, és minden oldallal vagy sarokkal érintkező épület szomszédos.
- **Jóváhagyva (2026-12-06):** két épület között legalább **1 szabad mező** kell, átlósan is; ennél közelebb a ghost piros, és a sáv kiírja: „Túl közel”. A rátétek (kotró, járművek) nem foglalnak mezőt, rájuk nem vonatkozik. A régi mentésekben egymáshoz érő épületek a helyükön maradnak.
- **Jóváhagyva (2026-12-06):** az épületek 90°-onként forgathatók, lásd [Építés menete](./dashboard.md#építés-menete). A mentésben az épület `r` mezője a negyedfordulatok száma (1–3; forgatás nélkül nincs mező, így a régi mentések változatlanok). Páratlan `r` felcseréli a lefoglalt terület szélességét és mélységét; a térköz, a gáztisztító hatóköre és a díszítési bírság a forgatott területtel számol. A modell, a füst, a részecske-extrák és a rátétek helyei (kotró, járművek) a gazdaépülettel együtt fordulnak. A rátétek maguk nem forgathatók.
- **Jóváhagyva (2026-12-06):** sűrűbb díszítés: chunkonként 4–8 elhelyezési próbálkozás (korábban 2–5). Mivel ettől a mentések díszítése új elrendezést kap, betöltéskor az épületek alá eső díszítés bírság nélkül eltűnik.
- **Jóváhagyva:** a díszítő természeti elemek véletlenszerűen jelennek meg a pályán. Ha a játékos a helyükre épít, az **pénzbüntetéssel** jár. **Jóváhagyva:** 20 $ minden elfoglalt díszített mező után. **(javaslat)** Az építéskor vonódik le, a ghost előre mutatja.
- **(javaslat)** A látótávolságon kívüli épületek is termelnek, fogyasztanak és növelik a CO₂-számot.

#### Települések és utak a sík pályán

- **Jóváhagyva (2026-12-07):** a pályán falvak (`village-50-a/b`, `village-100-a/b`), városkák (`town-50-a/b`, `town-100-a/b`) és ritkábban felhőkarcolós városok (`city-300-a/b`, 300 × 300 m) jelennek meg a mentés seedjéből. Két település **500 m-nél (100 cella) közelebb nem kerülhet egymáshoz** (a lefoglalt területük széle között mérve).
- **Jóváhagyva (2026-12-07):** a településeket utak kötik össze. Az út 5 × 5 m-es (egy cellás) lapos elemekből áll: egyenes (vízszintes/függőleges), kanyar (jobbra/balra), T-elágazás, kereszteződés és zsákutca-vég (`road-straight`, `road-curve`, `road-t`, `road-cross`, `road-end`; a játék 90°-onként forgatja őket). Az út csak vízszintesen és függőlegesen halad, átlósan nem; két kanyar között **legalább 10 egymást követő egyenes elem** kell, kivéve a csatlakozási pontok közelében (a port 8 cellás környezetében), ahol az út sűrűbben is kanyarodhat.
- **Jóváhagyva (2026-12-07):** az utak a települések modelljében jelölt pontokból indulnak: minden, a modell szélén kifutó utca végén egy `RoadPort_<n>` üres objektum (extras: `road_port`, `dir`, `width`); a `scripts/footprints.js` ezekből generálja a `footprints.ports` táblát, a szimuláció ezt olvassa. A falusi házak kéményein `Smoke_Chimney_<n>` füstjelölők vannak; a falvak kéményei füstölnek a kamera közelében (320 m).
- **(javaslat)** Elhelyezés: a pálya 1000 × 1000 m-es (200 cellás) régiókra oszlik; egy régióban legfeljebb egy település van (80% eséllyel), minden oldalon 250 m-t szabadon hagyva, így a 100 cellás távolság mindig teljesül. Súlyok: falu 50 m 3–3, falu 100 m 2–2, városka 50 m 1,6–1,6, városka 100 m 1,2–1,2, város 0,35–0,35. Forgatás 90°-onként véletlenszerű. A kezdőpont 200 m-es (40 cellás) környezetében nincs település, 60 m-es (12 cellás) környezetében nincs út.
- **(javaslat)** Úthálózat: minden település a +x és a +z irányú szomszéd régiók (1 vagy 2 régióval odébb) első településével kapcsolódik, 90% eséllyel. A két település egymás felé néző portjait A* útkereső köti össze (költség: lépés 1, kanyar +2); más települések és a kezdőterület akadály, más utakat keresztezhet (ott T-elágazás vagy kereszteződés lesz). Az utak lustán, a terület első megtekintésekor számolódnak, és a seedből újra előállnak, a mentés nem tárolja őket.
- **(javaslat)** A játékos nem építhet településre és útra (a sáv: „Település, erdő vagy út van útban”). Díszítés (erdő, tó, mező) nem kerül településre és útra. Régebbi mentésben, ahol már épület áll a helyén, a település nem jelenik meg, az út azon a cellán nem rajzolódik ki.
- **Útburkolati jelek:** a települések utcái is aszfaltosak, és az összekötő utakhoz hasonlóan szaggatott felezővonalat kapnak (1,25 m-es szakaszok, 2,5 m-es ütem, a cellahatárhoz igazítva). A városkák és városok kereszteződéseinél zebra van. A modell `Streets` üres objektuma (extras: `streets="x0,y0,x1,y1;..."`) tárolja az utcák középvonalát; a `scripts/footprints.js` ebből készíti a `footprints.streets` táblát a forgalomnak.
- **Települések részletei:** a falusi házakon spaletták és lépcsők vannak. A városkák házain ablakpárkány, virágláda, üzletponyva és lépcső. A városok lapostetőin klímadobozok és víztartályok állnak. Az utcákon lámpaoszlopok állnak (falu 26 m-enként, városka 9 m-enként, város 12 m-enként), a zebrás kereszteződéseknél jelzőlámpák, a parkokban és tereken padok. A háromszögszám nagyjából 30%-kal nőtt (városka 100 m: kb. 31 ezer, város 300 m: kb. 95 ezer háromszög).
- **(javaslat) Nagy erdők:** a régiókban véletlenszerűen 100 × 100 m-es (`forest-100`) és 200 × 200 m-es (`forest-200`) erdők is megjelennek a seedből. Régiónként 3 próbálkozás van, mindegyik 55% eséllyel, 2:1 súllyal a kisebb javára. Feltételek:
  - 14 cella távolságra kell lennie a településektől, és 4 cellára egymástól;
  - nem kerülhet a kezdőterületre;
  - nem kerülhet a régiók közötti utak 25 cella széles, L alakú folyosójába.
  
  Az utat akadályként kerülik. A játékos nem építhet rájuk; a sáv szövege: „Település, erdő vagy út van útban”. A színeik a 15 × 15 m-es `forest` modellével egyeznek. Az erdőben ösvény, páfrányok, tuskók, kidőlt fatörzsek, mohás kövek és a tisztásokon gombák vannak.
- **Dombok és hegyek (jóváhagyva, 2026-12-07):** a természet elemei között 500 × 500 m-es, kb. 40 m magas dombok (`hill-500-a`: kerek domb vállal, `hill-500-b`: kétpúpú dombhát) és 1000 × 1000 m-es, kb. 200 m magas hegyek (`mountain-1000-a`: egy fő csúcs hósapkával, `mountain-1000-b`: két csúcscsoport nyereggel) jelennek meg a seedből.
  - **Gyakoriság:** 2000 × 2000 m-es blokkonként (400 cella) pontosan egy, a négy modell egyenlő eséllyel.
  - **Lerakás:** a települések előtt kerülnek le. A blokkon belüli 40 seedelt hely közül azt kapják, amelyik a legkevesebb (leendő) települést takarja, 14 cellás távolsággal számolva. A takart település nem jön létre, és nem kerülhetnek a kezdőterületre (40 + 14 cella).
  - **Utak:** két település akkor kap összekötő utat, ha a portjaik közötti két L alakú nyomvonal közül legalább az egyik szabad a domborzattól. Az út akadályként kerüli őket.
  - **Akadály:** a játékos nem építhet rájuk (a sáv szövege: „Település, erdő vagy út van útban”), ipari út, nagy erdő és apró díszítés sem kerül rájuk.
  - **Kamera:** egyelőre a modell teljes magassága fölött marad az egész területén; a valódi domborzat követése későbbi feladat.
  - **Sík részek (jóváhagyva, 2026-12-07):** a térkép kis díszítései (erdő, tó, fás és bokros mező) a domb és a hegy lapos, szabad celláira is kerülhetnek, a felszín magasságára emelve. Lapos az a cella, ahol a felszín legfeljebb 0,25 m-rel van a 0,3 m-es perem fölött, és nem áll rajta fa, bokor, kőtömb vagy víz. A modell szkriptje cellánként kiírja ezt a `<slug>.terrain.json` fájlba, a `npm run footprints` pedig a `game/src/config/terrain.js` fájlba gyűjti. Építeni továbbra sem lehet rájuk.
  - **Részletek (jóváhagyva, 2026-12-07):** a réten halvány világosabb és sötétebb fűfoltok vannak. A `hill-500-a` lábánál 4, a hegyek lábánál 10 kőtömbcsoport van. Mindkét hegyen 2-2 patak fut le a lejtőről a síkra, és mindegyik egy kis tóban ér véget.
  - **Megjelenés:** a perem a térképpel egy szintben van (0,3 m), a rét és a fű színe a terepé.
  - **Növényzet (jóváhagyva, 2026-12-07):** a `hill-500-a` domb sűrű, összefüggő erdő, néhány tisztással (kb. 3500 fa). A `hill-500-a` és a két hegy lábánál itt-ott sűrű bozótosok vannak (domb: 9, hegy: 14 folt, fákkal és aljnövényzettel). A kétpúpú `hill-500-b` ritkás fáival változatlan maradt.
- **Terepszín (jóváhagyva, 2026-12-07):** a domb, a hegy, az erdők (`forest`, `forest-100`, `forest-200`), a fás és bokros mező, a tó és a települések füve a terep színét kapja (`World.makeGround`, sRGB `#7fa35a`; a modellekben lineárisan, a rácsvonalak miatt kissé sötétebben), világosabb és sötétebb árnyalatokkal (moha 0,72, sötét fű 0,84, világos fű 1,08). A távoli díszítések egyszerűsített talpa is ezt a színt kapja. A modellek mappájában a `<slug>_ground_tint.py` szkript állítja be.
- **Forgatás (jóváhagyva, 2026-12-07):** minden spawnolt elem véletlenszerűen 0, 90, 180 vagy 270 fokkal elforgatva jelenik meg. Ez a seedből jön, és a települések, nagy erdők, dombok és hegyek mellett a kis díszítésekre (erdő, tó, mezők) is igaz. A kis díszítések forgatása a saját helyük hash-éből jön, így a régi mentések díszítései a helyükön maradnak; a nem négyzetes alapúak csak 0 vagy 180 fokkal fordulnak.
- **Közúti forgalom (dekoráció):** a TrafficLayer kezeli a személyautókat (`car-sedan`, `car-hatchback`, `car-suv`, `car-pickup`, `car-van`) és a buszokat (`bus-city`, `bus-coach`). Ezek csak dekorációk: nincs hatásuk, nem építhetők, a mentés nem tárolja őket.
  - **Megjelenés:** csak a kamera körül, a látótávolságon belül jelennek meg, a látótávolság 11 méterenként egy, legfeljebb 64 jármű. Ditherrel úsznak be és ki, a látótávolságon túl eltűnnek.
  - **Útvonal:** jobb oldali forgalom, a középvonaltól 1,15 m-re, lekerekített kanyarokkal. A járművek az utakon közlekednek településről településre. Minden útba eső településbe behajtanak, az utcákon a központhoz legközelebbi csomópontig mennek, majd a következő úton hajtanak ki.
  - **Új cél:** egy közeli, úttal összekötött település; a közelebbi nagyobb eséllyel, az eddig használt út csak akkor, ha nincs más.
  - **Sebesség:** úton 16 m/s, busszal 13 m/s, településen 8 m/s.
  - **Ütközés:** az előttük haladót 3 m-es követési távolsággal követik. Kereszteződésben a jobbról érkezőnek elsőbbséget adnak. Körbeérő várakozás (holtpont) esetén az egyik jármű egy pillanatra áthaladhat.
- **Ipari utak (jóváhagyva, 2026-12-07):** a termelő és raktár épületeknek kijelölt útcsatlakozási pontjuk van, és utak kötik be őket egymáshoz és egy közeli útszakaszhoz.
  - **Épületek:** szénbánya, olajpumpa, gázfúrótorony, olajfúrótorony, uránbánya, olajfinomító, gyár, urándúsító, kis raktár, nagy rakodóraktár, szénerőmű, nagy szénerőmű és atomerőmű. A szélerőmű, a napelemek, a transzformátor és a gáztisztítók nem kapnak utat.
  - **Csatlakozási pont:** a modellben `RoadPort_1` üres objektum az épület elején (Blender −Y, a játékban +z), a bejáratnál, a lefoglalt terület szélén, egy cella közepére igazítva (extras: `road_port`, `dir`, `width`, mint a településeknél). A `assets/models/<slug>/scripts/<slug>_road_ports.py` teszi a `.blend`-be és a GLB-be, a `scripts/footprints.js` olvassa ki a `footprints.ports` táblába. Az épülettel együtt fordul.
  - **Telek és kocsibeálló a modellben (jóváhagyva, 2026-12-07):** az út hézag és fal nélkül éri el a modellt. Ugyanez a `<slug>_road_ports.py` a modellbe tesz:
    - `SM_Lot`: 5 cm-es betonozott (bányáknál és fúróknál murvás) telek a lefoglalt terület minden olyan részén, amelyet a modell nem takar, így a modell doboza pontosan a lefoglalt terület;
    - `SM_Driveway`: kocsibeálló az út keresztmetszetével (4,4 m aszfalt 0,3 m magasan, 0,3 m murvás rézsű, a `road-straight` színeivel) a terület szélétől a modellig, a végén lejtővel a modell padlójáig;
    - ahol a modell eleje fal, kerítés vagy lábazat, és nincs bejárat, a modell elé egy cella (5 m) előudvar kerül. Ilyen a hőerőmű (`power-station`, kapu a turbinacsarnok falában), a finomító és az atomerőmű (kapu a kerítésben), az urándúsító (az őrháznál), az olaj- és a gázfúró, az olajkút (`oil-pumpjack`) és a szénbánya (murvás előudvar, a szénbányánál a telepkapu elé). Ezek lefoglalt területe egy sorral nagyobb: hőerőmű 4×4, finomító 4×5, atomerőmű 4×5, urándúsító 2×4, olajfúró 2×4, gázfúró 1×2, olajkút 1×3, szénbánya 7×7 cella. A szénbánya kotrógéphelye ezért a modell új közepéhez mérve 2,5 m-rel hátrébb van (`HOST_SLOTS`, z −1,6);
    - a raktár, a rakodó raktár, az erőmű, a gyár és az uránbánya mérete nem változik, csak a telkük ér ki a szélig.
  - **Építés:** az ipari utakra nem lehet építeni (a sáv: „Település, erdő vagy út van útban”), ugyanúgy, mint a települések közötti utakra.
- **(javaslat) Ipari utak nyomvonala:**
  - Az utak a lerakott épületekből számolódnak, a mentés nem tárolja őket. Betöltéskor, építéskor és bontáskor újraszámolódnak, az épületek lerakási sorrendjében, így egy új épület a korábbi utakat nem mozdítja el.
  - Minden épület a portjától a legközelebbi korábbi ipari úthoz vagy ipari épület portjához csatlakozik, legfeljebb 300 m-re (60 cella).
  - Minden összefüggő ipari hálózat egyszer a legközelebbi települési úthoz is csatlakozik, legfeljebb 600 m-re (120 cella). Ha nincs ilyen út, a hálózat nincs bekötve, és később egy újabb épület köti be.
  - **Kezdőépületek (2026-12-08):** a játékosok kezdőépületei (olajkút és raktár) mindig bekötést kapnak: ha 600 m-en belül nincs települési út, a legközelebbihez csatlakoznak, legfeljebb 2 km-re (400 cella). Így minden kezdőhely, többjátékos módban a többi játékosé is, rajta van az úthálózaton, akárhová tette a seed a településeket.
  - Útkeresés: 5 m-es cellák, csak vízszintesen és függőlegesen; költség lépésenként 1, kanyar +2, díszítés (erdő, tó, mező) cellája +6. Akadály: épület, település és nagy erdő. Az út keresztezheti a települési utakat (ott T-elágazás vagy kereszteződés lesz). A kanyarok között nincs 10 elemes egyenes szabály.
  - A díszítés, amelyen ipari út halad át, nem rajzolódik ki, amíg az út ott van. Nem számít kivágottnak, és nincs bírság.
- **Teherforgalom (jóváhagyva, 2026-12-07; dekoráció):** a teherautó (`truck`), a tartálykocsi (`tanker-truck`) és a nyerges vontató (`semi-truck`) mindig közlekedik az ipari épületek között, feloldástól és a lerakott rátétektől függetlenül. Az ipari épületek portjánál jelennek meg, és ipari épületről ipari épületre járnak. A teherautó és a nyerges vontató egy közeli településre is elmegy (a központjáig), majd visszatér egy ipari épülethez. A személyautók és a buszok nem hajtanak rá az ipari utakra. Az álló rátétek és a bónuszuk változatlanok.
  - **(javaslat)** Mennyiség: a látótávolságon belüli, úttal bekötött ipari épületenként 0,75, legfeljebb 24 teherjármű. Súlyok: teherautó 3, tartálykocsi 2, nyerges vontató 1,5. Céljuk egy úton elérhető ipari épület (a közelebbi nagyobb eséllyel); a teherautó és a nyerges vontató 35% eséllyel inkább egy úton elérhető településre megy. Az épületnél 3–7 másodpercet állnak, majd megfordulnak.
  - **(javaslat)** Sebesség: úton 12 m/s, településen 8 m/s. A sávot, a kanyarokat, a követést és a be- és kiúszást a közúti forgalomtól öröklik.
- **Légi forgalom (dekoráció):** az AirTrafficLayer kezeli a kisrepülőgépet (`plane-small`), a légcsavaros utasszállítót (`plane-medium`) és a sugárhajtású utasszállítót (`plane-large`). Ezek csak dekorációk.
  - Egyszerre legfeljebb 3 repülő van a levegőben, 6–20 másodpercenként jön egy újabb.
  - **Útvonal:** egyenes vonalban húznak át a látótéren, a modell legalsó pontja 45 m-rel a talaj felett van (2026-12-07 óta; előtte 100 m, de az alapnézetű kamera, kb. 74 m, onnan nem látta őket). A felhőkarcolós városok (106–118 m) fölé időben, 12 másodperc repülésnyi előrenézéssel emelkednek fel a tetejüknél 20 m-rel magasabbra (10 m/s), mögöttük visszaereszkednek (6 m/s), közben az orruk fel- vagy lebillen. A látótávolság szélén beúsznak, azon túl kiúsznak.
  - **Sebesség:** 32, 55 és 70 m/s (±10%).
  - **Részletek:** pilótafülke-szélvédő, ajtók, navigációs fények világító (emissive) anyagból (bal szárnyvég piros, jobb zöld, farok fehér). A kisgépen kerékburkolat van, a sugárhajtásún winglet, féksínburkolat és kiömlőkúp.
  - **Animáció:** a kisgép és a légcsavaros utasszállító légcsavarja forog (`Prop_Spin`, [animációk](./animations.md)). Ezek repülőnként saját másolatot kapnak keverővel, a sugárhajtású gép instanced marad.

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

**Zöld árcsökkenés (jóváhagyva, 2026-12-06):** a tiszta ág (szélerőmű, napelempark, napelemfarm) építési ára minden játéknappal 1,5%-kal és minden megépített tiszta épülettel 0,5%-kal csökken, legfeljebb a listaár 50%-áig (2026-12-06 után hangolva: korábban 1%, 3%, 40%; az idő számít többet, hogy a későn, olcsón átálló is nyerjen) (`BALANCE.green*`). A szakosodási kedvezmény erre szorzódik. Valós háttér: a nagyerőművi napelemes áram ára 2010 és 2023 között kb. 90%-kal csökkent (IRENA); lásd [gazdasági vizsgálat](../plans/done/economy-review.md).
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
