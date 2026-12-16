# Játékmeneti dilemma: gazdaság és kibocsátás

> **Állapot: tervezési vázlat.** Az alapirány jóváhagyott: a játékos a gazdasági növekedés és a HUD-on látható kibocsátási szám között egyensúlyoz. A CO₂-szám százalékban látszik, és **20%-nál vége a játéknak** (jóváhagyva, 2026-12-05); természeti károkat nem okoz. A balanszértékeket játék tesztelésekor vizsgáljuk felül.

## Alapötlet

A játékos egy ipari termelési rendszert épít és fejleszt. A nagyobb termelés több eladható árut és több fejlesztési lehetőséget adhat, de általában több energiát és nyersanyagot igényel, és növeli a HUD-on látható összesített CO₂-számot. A tisztább megoldások kisebb kibocsátást adnak, de beruházást, helyet, időt vagy más erőforrást kérnek.

Nincs egyetlen tökéletes épület vagy fejlesztési út. A játékosnak kell eldöntenie, mikor vállal nagyobb termelést, mikor fogja vissza azt, és mikor költ a tisztább technológiára.

## A játékos céljai

- Növelni a fenntarthatóan működtethető termelést és a pénzügyi tartalékot.
- Elég energiát és alapanyagot biztosítani a termelési láncoknak.
- Figyelni a HUD-on fokozatosan növekvő CO₂-számot.
- Előrehaladni a technológiai fában úgy, hogy a választott fejlesztéseknek valódi előnye és ára legyen.

A célok összeütközhetnek. Egy új erőmű például megoldhatja az energiahiányt, miközben növeli a kibocsátást és további szénigényt teremt.

## A dilemma működése

A dilemma folyamatos stratégiai helyzet, nem külön felugró esemény vagy párbeszéd. A játékos döntései az építésen, a rombolásán, a technológiák feloldásán, az erőforrások megtartásán és az eladáson keresztül jelennek meg. **Jóváhagyva (2026-12-05):** ha a CO₂ eléri a 20%-ot, vége a játéknak (game over), lásd [CO₂-szám a HUD-on](#co₂-szám-a-hud-on). (Ez felülírja a korábbi „nincs game over” döntést.)

Egy döntés akkor jelentős, ha legalább két szempont között választásra kényszerít. Például:

- azonnali bevétel vagy alacsonyabb kibocsátás;
- nagy teljesítményű, szennyező energia vagy kisebb, tisztább energiaforrás;
- új termelési kapacitás vagy a meglévő rendszer hatékonyabbá tétele;
- gyors technológiai előrelépés vagy az alapanyagok és pénz tartalékolása.

A következmények legyenek láthatók a termelési adatokban, a pénzügyi helyzetben, az energia- és nyersanyagkészletben, valamint a HUD egyetlen CO₂-számában. A játék jelezze előre, ha egy döntés ellátási hiányhoz vagy nagyobb kibocsátási értékhez vezethet.

## Gazdaság és készletek

- A pénz elsősorban termékek kézi eladásából származik, az [irányítópult](./dashboard.md#eladás) leírása szerint.
- Az új mentés kezdőpénzzel, 150 energiaegységgel, egy megépített pumpjackkel (`oil-pumpjack`) és kis raktárral indul (jóváhagyva), lásd [Kezdőállapot](./buildings-and-tech-tree.md#kezdőállapot).
- Az energia és a termelési láncokhoz szükséges alapanyagok nem automatikusan eladható „feleslegek”: a játékosnak számolnia kell a saját erőművek és épületek jövőbeli igényével.
- **Jóváhagyva:** a központi készlet mérete véges, a raktáraktól függ; megtelt raktáraknál a további termelés elvész, lásd [Tárolás](./buildings-and-tech-tree.md#tárolás). A kiégett fűtőelem is a közös raktárhelyet foglalja (egységenként 10 helyet, jóváhagyva 2026-12-06). A járművek szállítási kapacitása korlátlan.
- Egyetlen központi készlet van: minden épület ebből veszi fel a szükséges erőforrásokat, és ebbe adja le a termelését. Az épületeknek nincs saját vagy elkülönített raktárkészletük.
- **Jóváhagyva:** eladásnál termékenként állítható működési tartalék véd, alapból 5 percnyi fogyasztás, lásd [irányítópult: Eladás](./dashboard.md#eladás).
- **Energiaszabály (jóváhagyva, 2026-12-06; felülírja a korábbi arányos elosztást):** amíg van tárolt energia, minden bekapcsolt fogyasztó teljes erővel működik, a termelés és az igény különbségét a raktár fedezi. Ha a tárolt energia elfogy, és a termelés nem fedezi az összes fogyasztót, a játék **a lehető legtöbb fogyasztót tartja működésben**: a legkisebb igényűektől kezdve annyit hagy bekapcsolva, amennyit a termelés elbír (egyenlő igénynél a régebbit), a többit kikapcsolja (állapot: „Leállt: kevés energia”), és a HUD-on jelzi. Termelés nélkül minden fogyasztó leáll. Az így leállított épületek **csak kézzel** kapcsolhatók vissza (infóablak), és csak akkor, ha a termelés többlete fedezi az igényüket, **vagy** a tárolt energia legalább 5 percig fedezi a hiányt (`BALANCE.switchOnMinutes`; ha a tárolt energia újra elfogy, a szabály ismét leállítja őket); különben a gomb tiltott, és kiírja, mennyi tárolt energia kellene. A játékos által kikapcsolt épület szabadon visszakapcsolható. Részleges (arányos) működés energiahiány miatt nincs; az alapanyaghiány továbbra is arányos. Példa: 15 energia/perc termelés, üres raktár, egy 20-as gyár és két 2-es raktár: a két raktár működik, a gyár leáll. Visszakapcsolható, ha a termelés 26-ra nő, vagy ha legalább 45 tárolt energia van (9/perc hiány × 5 perc). A leállított épület nem termel, nem szennyez és nem fizet szén-díjat.
- Ha egy épület szükséges, nem energia jellegű alapanyaga elfogy a központi készletből, az adott épület termelése leáll, és az alapanyag pótlásakor újraindul. Automatikus vásárlás nincs.
- A központi uránérc-, reaktorfűtőanyag- és kiégettfűtőelem-készlet mennyisége az irányítópulton látható. A kiégett fűtőelem a központi készlet véges kapacitását fogyasztja. Ha a raktár betelik, az atomerőmű leáll; amikor a játékos elszállíttatja (MARKET oldal, 50 $/db), és ismét van hely, újraindulhat. Külön hulladékkezelő technológia vagy modell nincs.
- Az új kapacitás önmagában nem jelent nyereséget: figyelembe kell venni az energia-, alapanyag-, logisztikai/építési és környezeti költségeket is.

Ez a rész összehangolandó az [épületek és tech tree](./buildings-and-tech-tree.md) és az [irányítópult](./dashboard.md) szabályaival.

## CO₂-szám a HUD-on

- A HUD egyetlen, összesített CO₂-pontszámot jelenít meg; külön pillanatnyi rátát vagy második környezeti mutatót nem. Ez játékbeli pontszám, nem valós mértékegység.
- **Jóváhagyva:** a pontszám **százalékban** látszik. 100% = 6 240 pont, így a szám nagyon lassan nő: egy erős fosszilis bázis (kb. 52 pont/perc) kb. 24 valós perc (12 játéknap) alatt éri el a halálos 20%-ot, a kezdő pumpjack (3 pont/perc) egyedül kb. 7 óra alatt.
- A számláló a működő létesítmények tényleges kibocsátási értékéből és működési idejéből számítódik, ezért a kibocsátó épületek működése közben fokozatosan nő. Az energiahiány miatt arányosan csökkent termelés a számláló növekedését is arányosan csökkenti.
- **Jóváhagyva:** a gáztisztítók csökkentik a legfeljebb 3 mezőnyire álló épületek kibocsátását (2026-12-06 óta; korábban 1), így a számláló lassabban nő. Több tisztító halmozódása: [javaslat](./buildings-and-tech-tree.md#épületek).
- **Jóváhagyva:** a pályán a kibocsátás mértékétől függő köd jelenik meg: az **utolsó 5 játéknap** kibocsátását követi, ezért tisztítással és tisztább energiával ritkul; **2026-12-06 óta** a gáztisztítók által csökkentett szmogot követi (a tisztító a ködöt erősebben csökkenti, mint a CO₂-t). A HUD száma közben összesített marad. A köd csak látvány. A kibocsátás és a köd kapcsolatára vonatkozó javaslat: [Fény, árnyék és részecskék – Kibocsátás és köd](./lighting-shadows-particles.md#kibocsátás-és-köd-javaslat).
- **Jóváhagyva (2026-12-05): 20% a halálos szint, 15%-tól figyelmeztetés.** 15%-tól a HUD CO₂-kijelzője pirosan villog (10%-tól sárga, **javaslat**). 20%-nál a játék megáll, és `GAME OVER` ablak jelenik meg a túlélt napok számával. Ezután a játék **nem menthető**; két gomb van: `FŐMENÜ` (vissza a főmenübe) és `FOLYTATÁS`, amely a mentések közül (helyi kártyák, belépve a felhős lista is, lásd [új játék képernyő](./new-game.md#mentések)) egy **másik mentést** tölt be.
- Ezen kívül a kibocsátás nem okoz természeti károkat és nem rontja a termelést; egyetlen gazdasági következménye a [szén-díj](#gazdasági-szabályok-2026-12-06) (2026-12-06 óta).
- A játék nem modellez természetkárosodást, annak visszafordítását vagy tartós következményeit. Az erdő, a tó és a mezők csak díszítő elemek.

## Gazdasági szabályok (2026-12-06)

**Jóváhagyva (2026-12-06)**, a [gazdasági vizsgálat](../plans/done/economy-review.md) javaslatai alapján (J1, J2, J4–J8, J10; a győzelmi feltétel és a „biztonságos kezdés” nem lett elfogadva). Az értékek javaslatok, játékteszttel hangolandók; helyük `game/src/config/balance.js`.

- **Látható szén-keret (J1):** a 20% = 1248 CO₂-pont az egész játékra (a valós „szén-költségvetés” mintájára). A HUD a CO₂ mellett mutatja, hány nap van hátra a 20%-ig a mostani kibocsátással; a lerakási sáv előre jelzi, mennyivel kerül közelebb (vagy egy gáztisztítónál: távolabb); a MARKET oldal a megmaradt pontokat.
- **Piaci telítődés (J2):** minél többet ad el a játékos egy termékből, annál alacsonyabb az ára; néhány nap alatt visszaáll. A diverzifikáció számít, a korlátlan exponenciális növekedés megszűnik.
- **Zöld árcsökkenés (J4):** a tiszta energia drágán indul, és idővel, illetve minden megépített tiszta erőművel olcsóbb lesz.
- **Gáztisztító (J5):** CO₂-csökkentő marad, de gyengébben; a szmogot erősen csökkenti.
- **Emelkedő szén-díj (J6):** a szennyezés pénzbe kerül, és a díj naponta nő: fokozatos nyomás a 20%-os „szakadék” előtt.
- **Szénerőmű (J7) és atomenergia (J8):** a szénerőmű olcsó, piszkos kísértés; az atomlánc olcsóbb, de a kiégett fűtőelem elszállítása 50 $/db.
- **Időjárásfüggő zöld energia (J10):** esőben a szélerőmű, hótakaró alatt a napelem nem termel; a HUD előre jelzi a következő változást. A zöld energia valós hátránya így a megbízhatóság, nem csak az ár.
- **Termelés ki/be:** egy épületre kattintva a termelése kikapcsolható (nem fogyaszt, nem termel, nem szennyez, nem fizet szén-díjat), és visszakapcsolható. Ez felülírja a korábbi „az épületeknek nincs ki/be kapcsolója” szabályt.
- **Nincs győzelmi feltétel** (döntés, 2026-12-06): a játék a 20%-os game overig vagy a játékos döntéséig tart.

## Tech tree: nehéz, érdekes és tartós döntések

A technológiai fa ne pusztán egyre erősebb épületek listája legyen. A feloldások nyissanak meg eltérő stratégiákat, és ne legyen szükséges minden ágat azonnal vagy egyetlen menetben megszerezni.

- Az új technológia adjon világos előnyt, de legyen ára pénzben, alapanyagban, energiában vagy kibocsátásban.
- A fejlesztési ágak kínáljanak eltérő megoldást ugyanarra a problémára. Például az energiahiányt meg lehet oldani nagyobb fosszilis kapacitással, hatékonyabb elosztással vagy tisztább energiatermeléssel.
- Az előfeltételek tegyék érdekessé az útvonalválasztást, de ne zárják zsákutcába a játékost egy korai, nehezen visszafordítható döntés miatt.
- A fejlesztés következménye maradjon érezhető később is: termelési előny, kisebb kibocsátás, más készletigény vagy új építési lehetőség formájában.
- A játékos a feloldás előtt lássa a fő hatást és a fontos költségeket.

**Rögzített irány:** a fő energiaágak nem zárják ki egymást; egy mentésben mindegyik feloldható. A szakosodás nem kötelező, automatikusan és csendben történik: a legtöbb, adott energiaághoz tartozó épületet tartalmazó ág kapja a szakosodást; a közös infrastruktúra nem számít bele. **Jóváhagyott bónusz:** az aktuálisan szakosodott ág épületeinek építése 10%-kal kevesebbe kerül. Döntetlennél egyik ág sem kap bónuszt, amíg valamelyik egyedül nem vezet.

### Példák lehetséges fejlesztési dilemmákra

| Döntés | Gazdasági előny | Kibocsátási vagy ellátási ár |
|---|---|---|
| Nagyobb szénerőmű | Sok energia, gyorsan növelhető kapacitás | Magas kibocsátás és folyamatos szénigény |
| Szél- vagy napenergia | Alacsonyabb kibocsátás, nincs tüzelőanyag-igény; idővel olcsóbb (2026-12-06) | Kisebb termelés, nagyobb kezdeti beruházás; esőben a szél, hó alatt a nap áll (2026-12-06) |
| Tisztító technológia | Csökkenti a kijelzett kibocsátási szám növekedését | Energiát és pénzt használ, amit más fejlesztésre is lehetne költeni |
| Transzformátor | Megszünteti az energiaveszteséget | Késleltetheti új termelőépület megépítését |

Ezek a példák irányt mutatnak; a pontos értékeket az épülettáblázat tartalmazza, az ágak beosztását az [ágak közötti szakosodás](./buildings-and-tech-tree.md#ágak-közötti-szakosodás-jóváhagyott-szabály).

## Példák a játékos folyamatos döntéseire

### 1. Új erőmű vagy kisebb fogyasztás?

Egy új gyár miatt nő az energiaigény. A játékos építhet nagyobb, szennyező erőművet, vagy előbb transzformátort a veszteség megszüntetésére. Az első gyorsabban ad sok kapacitást; a második nem kér több tüzelőanyagot, de kevesebbet hoz.

### 2. Eladás vagy üzemi tartalék?

A készlet eladása pénzt ad egy technológia feloldásához, de ha a játékos túl sok szenet vagy energiát ad el, a saját termelése leállhat. A játék tegye láthatóvá a szükséges üzemi tartalékot, mielőtt az eladás megtörténik.

### 3. Tisztítás vagy újabb termelőkapacitás?

A tisztítóépület csökkenti a terhelést, de ugyanazt a pénzt és energiát el lehetne költeni egy újabb termelőépületre. A döntés attól függjön, hogy a játékosnak rövid távon bevételre vagy a terhelés fékezésére van-e nagyobb szüksége.

### 4. Maradjon-e a régi rendszer?

Egy működő, de szennyező épület lecserélése átmeneti termeléskiesést és költséget okoz. A megtartása biztosítja a jelenlegi kapacitást, de fenntartja a kibocsátást és az alapanyagigényt.

## Elkerülendő megoldások

- Ne legyen minden tiszta technológia minden szempontból jobb; különben nincs valódi választás.
- A CO₂-szám a game overen és a szén-díjon kívül nem okoz természeti kárt vagy játékmeneti büntetést.
- Ne váljon minden erőforrás automatikusan pénzzé. Az energia és a termelési láncok alapanyagai a saját gazdaság működéséhez kellenek.
- Ne épüljön a dilemma lakossági elégedettségre, munkahelyekre vagy társadalmi konfliktusra; a fókusz a gazdaság és a természet.

## Kapcsolódó specifikációk

- [Épületek és tech tree](./buildings-and-tech-tree.md)
- [Irányítópult](./dashboard.md)
