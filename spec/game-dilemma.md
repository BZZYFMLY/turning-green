# Játékmeneti dilemma: gazdaság és természet

> **Állapot: tervezési vázlat.** Az alapirány jóváhagyott: a játékos a gazdasági növekedés és a természet védelme között egyensúlyoz. A konkrét küszöbértékek, árak és termelési számok még nincsenek jóváhagyva.

## Alapötlet

A játékos egy ipari termelési rendszert épít és fejleszt. A nagyobb termelés több eladható árut és több fejlesztési lehetőséget adhat, de általában több energiát és nyersanyagot igényel, és növeli a CO₂-kibocsátást vagy a környezet más terhelését. A tisztább megoldások kisebb terhelést okoznak, de beruházást, helyet, időt vagy más erőforrást kérnek.

Nincs egyetlen tökéletes épület vagy fejlesztési út. A játékosnak kell eldöntenie, mikor vállal nagyobb termelést, mikor fogja vissza azt, és mikor költ a tisztább technológiára.

## A játékos céljai

- Növelni a fenntarthatóan működtethető termelést és a pénzügyi tartalékot.
- Elég energiát és alapanyagot biztosítani a termelési láncoknak.
- Alacsonyan tartani a CO₂-kibocsátást és a természet összesített terhelését.
- Előrehaladni a technológiai fában úgy, hogy a választott fejlesztéseknek valódi előnye és ára legyen.

A célok összeütközhetnek. Egy új erőmű például megoldhatja az energiahiányt, miközben növeli a kibocsátást és további szénigényt teremt.

## A dilemma működése

A dilemma folyamatos stratégiai helyzet, nem külön felugró esemény vagy párbeszéd. A játékos döntései az építésen, a fejlesztéseken, a termelés szabályozásán, az erőforrások megtartásán és az eladáson keresztül jelennek meg.

Egy döntés akkor jelentős, ha legalább két szempont között választásra kényszerít. Például:

- azonnali bevétel vagy alacsonyabb kibocsátás;
- nagy teljesítményű, szennyező energia vagy kisebb, tisztább energiaforrás;
- új termelési kapacitás vagy a meglévő rendszer hatékonyabbá tétele;
- gyors technológiai előrelépés vagy az alapanyagok és pénz tartalékolása.

A következmények legyenek láthatók a termelési adatokban, a pénzügyi helyzetben, az energia- és nyersanyagkészletben, valamint a kibocsátási mutatóban. A játék jelezze előre, ha egy döntés ellátási hiányhoz vagy nagyobb környezeti terheléshez vezethet.

## Gazdaság és készletek

- A pénz elsősorban termékek kézi eladásából származik, az [irányítópult](./dashboard.md#eladás) leírása szerint.
- Az energia és a termelési láncokhoz szükséges alapanyagok nem automatikusan eladható „feleslegek”: a játékosnak számolnia kell a saját erőművek és épületek jövőbeli igényével.
- Eladáskor a játékos ne tudja véletlenül eladni azt a készletet, amely a működéshez szükséges. **Javasolt szabály:** az eladható mennyiséget a pillanatnyi készlet és a beállított működési tartalék különbsége adja. A tartalék beállítása és az eladási felület pontos viselkedése még nyitott kérdés.
- **Energiahiány:** ha az összes elérhető energia kevesebb, mint az aktív épületek igénye, az energiát arányosan kell elosztani a fogyasztók között. Az épületek termelése az általuk megkapott energia arányában csökken: például egy 20 energiát igénylő gyár 10 energia mellett 50%-os teljesítménnyel termel. Teljes energiahiánynál a termelés leáll. A csökkentett termelést az épület adatain és az irányítópulton is jelezni kell. Az energiahiány miatt csökkent termelés kibocsátása is arányosan csökken.
- Ha egy épület más szükséges alapanyag nélkül marad, az alapanyaghiány kezelését külön szabályban kell meghatározni; az automatikus vásárlás még nincs eldöntve.
- Az új kapacitás önmagában nem jelent nyereséget: figyelembe kell venni az energia-, alapanyag-, tárolási és környezeti költségeket is.

Ez a rész összehangolandó az [épületek és tech tree](./buildings-and-tech-tree.md) és az [irányítópult](./dashboard.md) szabályaival.

## CO₂ és a természet terhelése

A kibocsátás legyen a gazdasági döntések egyik fő következménye, ne csupán épületkártyán szereplő díszítő adat.

- Minden termelő épület mutassa a kibocsátását és azt, hogy az érték idővel hogyan változik.
- Tisztító, erdősítő és más környezetvédő épületek csökkenthessék a terhelést, de működésüknek legyen költsége, energiaigénye, hatótávja vagy helyigénye.
- A kibocsátás és az elnyelés együtt határozza meg a rendszer nettó terhelését.
- **Javaslat:** legyen külön látható az időegység alatti nettó CO₂-kibocsátás és a felhalmozódó összesített terhelés. A pontos értelmezést és a hozzájuk tartozó játékmeneti következményeket még ki kell választani.
- A természet állapotára gyakorolt hatás legyen fokozatos és előre jelezhető. Ne egyetlen, váratlan küszöb büntesse meg a játékost.
- A természetvédő megoldásnak gazdasági értéke legyen: csökkentse a terhelést, mérsékeljen egy későbbi működési kockázatot, vagy nyisson meg tisztább fejlődési utat. A játékosnak látnia kell, miért éri meg rá költeni.

### Lehetséges környezeti következmények

Az alábbiak ötletek, nem végleges szabályok. Csak olyan következmény kerüljön a játékba, amely a meglévő építési, termelési és készletkezelési rendszerekben világosan megjeleníthető.

- Magas kibocsátásnál romolhat egy környezeti mutató, vagy csökkenhet a természetes elnyelés.
- A tartós túlterhelés csökkentheti egyes erőforrások vagy termelő területek hatékonyságát.
- A tisztítás és a kibocsátáscsökkentés visszafordíthatja a romlást, de ne legyen azonnali és ingyenes megoldás.
- A természeti területek elhelyezése és megőrzése korlátozza az ipari terjeszkedést, miközben elnyelő vagy más védelmi előnyt adhat.

## Tech tree: nehéz, érdekes és tartós döntések

A technológiai fa ne pusztán egyre erősebb épületek listája legyen. A feloldások nyissanak meg eltérő stratégiákat, és ne legyen szükséges minden ágat azonnal vagy egyetlen menetben megszerezni.

- Az új technológia adjon világos előnyt, de legyen ára pénzben, alapanyagban, energiában vagy kibocsátásban.
- A fejlesztési ágak kínáljanak eltérő megoldást ugyanarra a problémára. Például az energiahiányt meg lehet oldani nagyobb fosszilis kapacitással, hatékonyabb elosztással vagy tisztább energiatermeléssel.
- Az előfeltételek tegyék érdekessé az útvonalválasztást, de ne zárják zsákutcába a játékost egy korai, nehezen visszafordítható döntés miatt.
- A fejlesztés következménye maradjon érezhető később is: termelési előny, kisebb kibocsátás, más készletigény vagy új építési lehetőség formájában.
- A játékos a feloldás előtt lássa a fő hatást és a fontos költségeket.

**Rögzített irány:** a fő energiaágak nem zárják ki egymást; egy mentésben mindegyik feloldható. A játékos választhat szakosodási irányt, amely enyhe, tartós előnyt ad, de nem tiltja le a többi ágat. **Javasolt bónusz:** a kiválasztott energiaág épületeinek építése 10%-kal kevesebbe kerül. A kedvezmény jóváhagyása, kiválasztásának időpontja és módosíthatósága még nyitott.

### Példák lehetséges fejlesztési dilemmákra

| Döntés | Gazdasági előny | Környezeti vagy ellátási ár |
|---|---|---|
| Nagyobb szénerőmű | Sok energia, gyorsan növelhető kapacitás | Magas kibocsátás és folyamatos szénigény |
| Szél- vagy napenergia | Alacsonyabb kibocsátás, kevesebb tüzelőanyag-igény | Kisebb vagy változó termelés, nagyobb kezdeti beruházás |
| Tisztító technológia | Csökkenti a meglévő ipari rendszer terhelését | Energiát és pénzt használ, amit más fejlesztésre is lehetne költeni |
| Hatékonyságfejlesztés | Ugyanannyi erőforrásból több hasznos termelés | Késleltetheti az új termelőépületek feloldását vagy megépítését |

Ezek a példák irányt mutatnak; a pontos értékeket és azt, hogy melyik épület melyik ághoz tartozik, az épülettáblázattal együtt kell jóváhagyni.

## Példák a játékos folyamatos döntéseire

### 1. Új erőmű vagy kisebb fogyasztás?

Egy új gyár miatt nő az energiaigény. A játékos építhet nagyobb, szennyező erőművet, vagy előbb fejlesztheti az elosztást és a hatékonyságot. Az első gyorsabban ad kapacitást; a második kevesebb tüzelőanyagot igényelhet, de lassabban térül meg.

### 2. Eladás vagy üzemi tartalék?

A készlet eladása pénzt ad egy technológia feloldásához, de ha a játékos túl sok szenet vagy energiát ad el, a saját termelése leállhat. A játék tegye láthatóvá a szükséges üzemi tartalékot, mielőtt az eladás megtörténik.

### 3. Tisztítás vagy újabb termelőkapacitás?

A tisztítóépület csökkenti a terhelést, de ugyanazt a pénzt és energiát el lehetne költeni egy újabb termelőépületre. A döntés attól függjön, hogy a játékosnak rövid távon bevételre vagy a terhelés fékezésére van-e nagyobb szüksége.

### 4. Maradjon-e a régi rendszer?

Egy működő, de szennyező épület lecserélése átmeneti termeléskiesést és költséget okoz. A megtartása biztosítja a jelenlegi kapacitást, de fenntartja a kibocsátást és az alapanyagigényt.

## Elkerülendő megoldások

- Ne legyen minden tiszta technológia minden szempontból jobb; különben nincs valódi választás.
- Ne legyen a szennyezés pusztán pontlevonás vagy homályos figyelmeztetés, amely nem kapcsolódik a játékos döntéseihez.
- Ne büntessen a játék olyan környezeti következménnyel, amelyet nem jelzett előre.
- Ne váljon minden erőforrás automatikusan pénzzé. Az energia és a termelési láncok alapanyagai a saját gazdaság működéséhez kellenek.
- Ne épüljön a dilemma lakossági elégedettségre, munkahelyekre vagy társadalmi konfliktusra; a fókusz a gazdaság és a természet.

## Nyitott döntések

1. A CO₂ csak termelési statisztika legyen, vagy a magas és tartós kibocsátás fokozatosan a termelésre és a természet állapotára is hasson?
2. Legyen külön nettó kibocsátás és felhalmozódó összesített terhelés, vagy egyetlen egyszerű környezeti mutató?
3. Az eladási felület automatikusan tartson vissza épületenként szükséges alapanyagot, vagy a játékos állíthassa be a tartalékot?
4. A természet terhelése visszafordítható legyen, ha csökken a kibocsátás, vagy bizonyos károk maradjanak tartósak?

## Kapcsolódó specifikációk

- [Épületek és tech tree](./buildings-and-tech-tree.md)
- [Irányítópult](./dashboard.md)
