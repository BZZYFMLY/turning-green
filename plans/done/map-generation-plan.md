# Terv: új pályagenerálás – domborzat, folyók, nagy tavak, tengerek

> **Állapot:** jóváhagyva 2026-12-17, megvalósítva 2026-12-18: a tanulmány (`study/terrain-gen/`) elkészült, a 7–9. fejezet a [terep-integráció tervével](./terrain-integration-plan.md) került a játékba. **teljesen újraírható**: a terepnek valódi szintjei lehetnek, az utaknak emelkedői és völgyei.
>
> **Sorrend (a projekt gazdájának kérése, 2026-12-12):**
> 1. **Először egy tanulmány** készül a `study/terrain-gen/` mappában (3. fejezet). Ez a terepgenerálás játszható prototípusa: seed, városok, falvak, úthálózat, valódi terep, víz, erdők, és minden, ami ma a pályán van.
> 2. **A projekt gazdája megnézi és jóváhagyja.**
> 3. **Csak a jóváhagyás után** kerül az éles játékba (7–9. fejezet).
>
> **Döntések (a projekt gazdája, 2026-12-14):**
> - 1 szint = 1 m, az utak legnagyobb emelkedője 20% (egy szint cellánként), 10%-os változat nincs (4.1, 4.3);
> - folyók: a mostani rendszer, az A módszer (folyógráf) marad, a projekt gazdájának tetszik (eldöntve, 2026-12-14; 4.2);
> - hegyek: 600–800 m-es csúcsok, hosszú vonulatok és hegycsoportok is, a szárazföld 15–20%-a hegyvidék, hegy minden kezdőhelytől 2–6 km-re, sziklafal 4 m-es ugrás fölött réteges kőfalként, ritka fennsíkok és kanyonok, utak hágókon át (4.5);
> - alapozás: kiegyenlített szint, a földmunka pénzbe kerül és kis terhelést ad a természetnek, a tiltási határ az épület méretétől függ (4.3);
> - az alagút egy későbbi fázisban jön; most az utak hágókon át vezetnek, de a terep, az úthálózat és a mentés úgy készül, hogy az alagút később könnyen beépíthető legyen (4.6);
> - a régi, sík pályás mentések nem tölthetők be; a terepes pályaváltozatok (2, 3, …) mentései viszont mindig betölthetők maradnak (8.);
> - a földmunka ára: 4 $ és 0,05 CO₂-pont egységenként, a CO₂ után egyszeri szén-díjjal (4.3);
> - növényzet: 50+ elemes készlet, a seedből szórva, 3 lépcsős LOD; a mai foltmodellek forrásként és mintaként szolgálnak; az építés szabálya nem változik (4.4, 6.4);
> - a tenger aránya 15–25%; a hóhatár évszakfüggő (4.5);
> - a stég, a hajók és a világítótorony (régi M7–M11) külön tervbe kerültek: [`map-water-decor-plan.md`](./map-water-decor-plan.md);
> - **világméret és játéktér** (4.7): négy méret (tiny, small, medium, large) állítja a kezdőhelyek távolságát; a kamera egy négyzetes játéktéren belül marad; részletes világ (szintek, települések, utak, növényzet) csak a játéktéren belül készül, kívül csak durva háttér.
>
> **Beépítés a játékba:** a 7–9. fejezet részletes végrehajtási terve: [`terrain-integration-plan.md`](./terrain-integration-plan.md) (2026-12-16; a köd és a minitérkép is ott van).
>
> **Viszony a többi tervhez:** független a reszponzív felület és a CrazyGames tervétől. Az éles bevezetés viszont a szimulációt érinti, ezért a többjátékos determinizmus szabályai rá is vonatkoznak.
>
> Munkaigény-jelölés: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több.

## 1. Kiindulópont

A mai pálya ([`spec/buildings-and-tech-tree.md#pálya`](../../spec/buildings-and-tech-tree.md#pálya)):
- **Felület:** végtelen, 5 m-es cellákból álló, **teljesen sík** rét. Egyetlen vízszintes talajsík követi a kamerát (`World.js`). Az egérkijelölés is ezzel a síkkal metsz.
- **Kis díszítések** (`sim/decor.js`): 16 cellás chunkonként; erdő (`forest`), fás és bokros mező (`tree-field`, `bush-field`), kis tó (`lake`).
- **Települések** (`sim/settlements.js`): falvak (`village-50-a/b`, `village-100-a/b`), városkák (`town-50-a/b`, `town-100-a/b`), városok (`city-300-a/b`). 200 cellás régiónként legfeljebb egy, A* úthálózattal (`road-straight/curve/t/cross/end`). Nagy erdők: `forest-100`, `forest-200`.
- **Dombok és hegyek:** 400 cellás blokkonként egy a négy kész modellből (`hill-500-a/b`, `mountain-1000-a/b`).
- **Determinizmus:** minden a seedből jön, determinisztikusan.

Egyhangú, mert:
- egyforma a sűrűség mindenhol;
- nincs nagy léptékű táj, valódi magasság, völgy vagy emelkedő;
- víz csak apró tavakban van.

## 2. Cél

- **Valódi domborzat:** síkságok, dombvidékek, hegyvonulatok, völgyek, fennsíkok, partok.
- **Víz:** tengerek öblökkel, félszigetekkel és szigetekkel; nagy tavak; folyók, amelyek **lefelé folynak** a tengerbe vagy tóba.
- **Utak a terepen:** emelkedők, lejtők, szerpentinek, bevágások és töltések, hidak a folyók és völgyek fölött; alagút egy későbbi fázisban (4.6).
- **Építés lejtőn:** az épület alapja szintbe hozza a talajt, ennek ára van.
- **Tájegységek:** part, vizenyős, mező, erdővidék, száraz puszta, sziklás, havas.
- **Ami marad:**
  - minden a seedből; a generátor bárhol kiértékelhető, de részletes világ csak a játéktéren belül készül (4.7);
  - a kezdőhelyek mindig építhető szárazföldön vannak;
  - a régi, sík pályás mentések nem tölthetők be (döntés, 2026-12-14, 8.).

## 3. 1. lépés: tanulmány – `study/terrain-gen/` (L)

**Ez az első és önálló lépés. Az éles játékhoz addig nem nyúlunk, amíg a projekt gazdája a tanulmányt el nem fogadta (3.4).**

### 3.1 Felépítés

- **Technika:** önálló Vite + Three.js projekt, a többi study mintájára (`study/settlements/`, `study/landforms/`): `npm install`, `npm run dev`, `npm run build`, README.
- **A generátor** a study `src/gen/` mappájában van, **tiszta, determinisztikus függvényekként, a játék szabályai szerint** (`game/src/sim/detmath.js`, ellenőrzi a `game/scripts/determinism.js`):
  - szabad: `+ − × /`, `Math.floor`, `Math.sqrt` (ezek minden motorban pontosan kerekítenek), valamint a `detmath.js` függvényei (`dLn`, `dExp` stb.);
  - tilos: `Math.sin/cos/exp/log/pow/hypot` és a `**` operátor;
  - a zaj egész számú hash-ből és rácsponti értékek interpolációjából készül.
  Jóváhagyás után változtatás nélkül költözhet a `game/src/sim/` alá.
- **A modellek** a `assets/models/<slug>/<slug>.glb` fájlokból töltődnek be (Vite `import.meta.glob`), ahogy a többi studyban, így a study mindig a modellek aktuális változatát mutatja.
- **Ahol egy új modell (6.) még nincs kész**, ott egyszerű helyettesítő látszik (szürke doboz a helyes méretben, felirattal). Így a tanulmány a modellek előtt is értékelhető.

### 3.2 Amit a tanulmány mutat

**Pálya:**
- **seed** mező (és véletlen-gomb), ugyanaz a seed mindig ugyanazt a pályát adja;
- **valódi terep** szintezett sarokmagassággal (4.1), simított megjelenítéssel, tájegység szerinti színekkel, kővel a meredeken, hóval a csúcsokon;
- **víz:** tenger, part, nagy tavak, folyók völggyel, a lépcsőzetes folyószalag kis zuhatagokkal; a folyók az A módszerrel (folyógráf, 4.2; eldöntve 2026-12-14);
- **települések:** mind a 10 meglévő modell (falu, városka, város), sík vagy szintbe hozott helyen, a parthoz és folyóhoz vonzódva;
- **úthálózat** a terepen: emelkedők, bevágás, töltés, híd, szerpentin. Az utak a meglévő `road-*` elemekből épülnek, a lejtőn a terephez hajlítva (4.3);
- **növényzet:** a növényzet-osztályok térképe (2D-nézetben színezve), az elemkészlet szórása tájegységenként, a három LOD-lépcső (kapcsolóval mutatva, melyik elem melyik lépcsőn van), a 6.4 elemei, ahol még nincs kész, helyettesítővel (4.4);
- **kezdőhelyek:** a 8 lehetséges kezdőhely jelölve, a tényleges, eltolt helyükön (`homesFor`: 3 × 3-as rács `homeSpacing` = 1000 cellás lépéssel, a (2,2) pont üres, tengelyenként legfeljebb `homeJitter` = 100 cellás eltolással), a garanciazónával, a kezdő pumpjackkel és raktárral;
- **építés-próba:** egy kattintás a terepen megmutatja, hogy oda építhető-e egy választott épület. Ha igen, mi az alapszint, mennyi a földmunka, mennyibe kerülne, és mekkora terhelést adna a természetnek (4.3); ha nem, miért (víz, sziklafal, a tiltási határ fölötti szintkülönbség).

**Nézetek:**
- **Folyómódszer** (4.2): nincs kapcsoló, mert a projekt gazdája a mostani A módszert (folyógráf) fogadta el (2026-12-14), a B nem készül el.
- **3D-nézet:** a játék kamerájához hasonló, forgatható és nagyítható, a terep fölött maradó kamera, végtelen pályán bejárható (chunkonként generálva).
- **2D-térkép:** felülnézet több km-re, szintvonalakkal, vízzel, tájegységekkel, településekkel, utakkal, kezdőhelyekkel; kattintásra a 3D-nézet odaugrik.

**Hangolás:**
- csúszkák a fő paraméterekre: tenger aránya, folyók sűrűsége és szélessége, tavak, erdősűrűség;
- a hegyekre (4.5): legmagasabb csúcs, hegyvidék aránya, láncok esélye és hossza, hágók mélysége, hegycsoportok gyakorisága, nyári hóhatár és egy hó-csúszka a lehúzódás megtekintéséhez, sziklafal-küszöb (alapból 4 m), teraszos vidék aránya és lépcsőmagassága;
- `MENTÉS` gomb, amely a beállítást a `src/gen/config.js`-be írja (fejlesztői szerveren).

**Mérések** egy panelen, az aktuális területre:
- tenger, szárazföld és tájegységek aránya;
- a leghosszabb folyó;
- a hegyvidék aránya a szárazföldön, a legmagasabb csúcs, a leghosszabb lánc;
- a sziklafal- és a teraszos cellák aránya;
- kezdőhelyenként a legközelebbi hegy távolsága;
- az utak legnagyobb emelkedője;
- hidak száma (az alagutak a későbbi fázisban jönnek ide);
- egy chunk generálási ideje (terep és szórás külön);
- növényzet: elemek száma lépcsőnként, rajzolási hívások, háromszögek;
- képkockaidő.

**Önellenőrzés** (`npm run check` a studyban, 100 seedre). Ugyanazokat a szabályokat ellenőrzi, amelyeket később a játék `simulate` tesztje is:
- mind a 8 tényleges kezdőhely garanciazónája szárazföld, víz és szikla nélkül, enyhe lejtőkkel;
- **szántóföldek az utak mentén** (döntés, 2026-12-14): 200 × 100 – 500 × 200 m-es táblák (búza, kukorica, saláta, napraforgó, repce, krumpli, szántás) az utak mellett, hosszanti oldalukkal az úttal párhuzamosan (`fields.js`, gyakoriságuk a `fieldChance` csúszka). A táblán modellezett termés áll (`veg-crops`, 4 × 4 m-es sorfoltok), más növényzet nincs, és **nem lehet rá építeni** (az építési próba elutasítja);
- semmi nem áll vízen vagy sziklán;
- minden folyószakasz a torkolat felé nem emelkedik, és minden folyó tengerbe vagy tóba ér;
- minden tónak egy vízszintje van, a több chunkon átnyúlóknak is;
- az utak emelkedője cellánként legfeljebb egy szint (20%), és a hidak a víz vagy a völgy fölött vannak;
- egyetlen fa, bokor vagy kőtömb sem lebeg és nem ásódik be, és nem áll vízben, úton, sziklafalon (4.4);
- a `vegAt` és a szórás ugyanarra a seedre mindig ugyanaz;
- minden kezdőhelytől 2–6 km-re van hegy, és egyik hegy sem éri a garanciazónát (4.5);
- egyetlen szint sem magasabb a beállított legnagyobb csúcsnál (alapból 800 m);
- sziklafal-cellán nincs épület, út vagy díszítés;
- a `src/gen/` átmegy a `game/scripts/determinism.js` szabályellenőrzésén (nincs tiltott matematika);
- a szintek és a vízmaszk hash-e **Node-ban és böngészőben** (Chrome, Firefox) azonos, 100 seedre. Két Node-futás összevetése nem elég, mert ugyanaz a motor mindig ugyanazt adja.
  **Állapot (2026-12-17):** `npm run check:browsers` (`study/terrain-gen/scripts/browserHash.mjs`): a szintek, a víz, a kezdőhelyek, a tavak és a folyók hash-e az 1–100. seedre, JS és Rust motorral. Node 24, Chrome 158 és Edge 159: mind a 400 eredmény azonos. **Firefoxon még nem futott** (nincs telepítve ezen a gépen); a szkript magától lefut rajta, ha telepítve van.

### 3.3 Grafika és teljesítmény

- A tanulmány már a végleges megjelenítési módszert használja (7.), hogy a kinézet és a sebesség valós legyen.
- A cél: 1920×1080-on legalább 60 FPS egy átlagos gépen, és 30 FPS egy 4 GB RAM-os Chromebookon közepes látótávolsággal (a CrazyGames-terv miatt).

### 3.4 A tanulmány elfogadási feltételei (a projekt gazdája dönti el)

1. Tetszőleges seedre változatos, szép pálya: tenger, part, tó, folyó, völgy, hegyvonulat, dombvidék és síkság is előfordul néhány km-en belül; nincs feltűnő ismétlődés.
2. **Hegyek:** minden kezdőhelyről látszik egy vonulat vagy hegycsoport; 15 km-en belül van legalább egy összefüggő, hágókkal tagolt lánc, réteges sziklafalakkal és hósapkával; elszórtan fennsík és kanyon is előfordul (4.5).
3. A folyók folytonosak, lefelé folynak, és tengerbe vagy tóba érnek. A folyómódszer eldőlt: A, a mostani folyórendszer (4.2, 2026-12-14).
4. A települések hihető helyen vannak (sík, part, völgy), az utak hihetően vezetnek: emelkedővel, szerpentinnel, híddal, és nem mennek át vízen vagy sziklán.
5. Minden, ami ma a pályán van (települések, utak, erdők, kis díszítések), megjelenik a terepen, a helyes magasságon, lebegés vagy beásódás nélkül.
6. A kezdőhelyek környéke építhető, és az építés-próba ésszerű földmunkát mutat.
7. Az önellenőrzés zöld, és a teljesítménycél teljesül.
8. A projekt gazdája a paramétereket jóváhagyta, a `config.js` rögzítve van.
9. Elkészült a spec vázlata (a 4.1–4.5 fejezet jóváhagyott tartalma) a `spec/buildings-and-tech-tree.md#pálya` alá, mert a `spec/` a mérvadó. Az éles bevezetés ebből dolgozik. **Kész (2026-12-17):** [`spec/buildings-and-tech-tree.md#terep`](../../spec/buildings-and-tech-tree.md#terep).

**Ha a tanulmány nem fogadható el**, a 4. fejezet módszere módosul, és a tanulmány új változata készül. Éles bevezetés csak az elfogadott változatból lesz.

## 4. A terep modellje és a generálás

### 4.1 Szintezett sarokmagasság (döntés: 10/1)

- Minden cellasaroknak egész számú **szintje** van; **1 szint = 1 m** (jóváhagyva, 2026-12-14).
- Egy cella 5 m, így egy szint különbség egy cellán belül 20%-os lejtő. Enyhébb lejtő több cellán át adódik: sík cellák, köztük egy-egy lejtős cella.
- Sík az a cella, amelynek a négy sarka azonos szintű. Ha két szomszédos sarok különbsége **4 szintnél (4 m-nél) nagyobb**, a cella sziklafal (4.5).
- A szimuláció csak egész szintekkel számol, ezért determinisztikus.
- A megjelenítés simít, így nem kockavilág lesz. **A simított háló a cellasarkokban pontosan a szimuláció szintjén megy át**, és a cellán belüli magasságot a szimuláció és a megjelenítés ugyanazzal a függvénnyel számolja (`heightAt(x, z)`, a négy sarok bilineáris interpolációja). Így minden tárgy ott áll, ahol a felszín látszik.
- **Elvetett változat:** folytonos, lebegőpontos magasságmező, mert az a determinizmust és az építési szabályokat bonyolítaná.

### 4.2 Rétegek: cellánként kiértékelhető zajfüggvények

A végtelen pálya miatt nincs egész térképes szimuláció; minden a seedtől és a koordinátától függ.

```text
kontinentalitás  (~20–40 km)  → tenger · part · szárazföld
hegyláncok       (gerincvonalak, 4.5)  → hosszú vonulatok emelése, hágókkal
hegyvidékiség    (~5–10 km)   → síkság · dombvidék · hegyvidék (hegycsoportok)
domborzat        (oktávok; hegyvidéken gerinces zaj) → alapmagasság és részletek
teraszolás       (ritka maszk, 4.5)    → fennsík, letörés, kanyon
folyóvölgy       (A módszer, lent)         → völgybe vágja a terepet
tómedence        (medencék a síkságon)     → a tó szintje alá süllyeszt
nedvesség        (~5 km)      → tájegység
szint = egészre kerekítve; a tenger szintje 0
```

- **Folyók: az A módszer** (eldöntve, 2026-12-14). A tanulmány mostani folyórendszere (A, durva folyógráf: források, mellékfolyók, tóba vagy tengerbe érő torkolat, völgy, hidak) a projekt gazdájának tetszik, ez marad. A B módszer nem készül el; leírása lent csak a döntés hátteréül marad meg.
  - **A: durva folyógráf.** 1–2 km-es durva rácson, átfedő régiókban, a seedből egy fa alakú hálózat épül: forrás a magasban, mellékfolyók, torkolat tengerbe vagy tóba. Minden csomópont a szomszédjai közül a torkolat felé vezetőbe folyik, így a meder sosem emelkedik. A terep a gráf vonalai mentén vájja ki a völgyet, a meder szintje a csomópontok között lineárisan csökken.
  - **B: zajvonal és javítás.** Egy warpolt zaj nulla-szintvonala a folyó, a meder szintje a kontinentalitásból jön. Ahol a vonal mentén a meder emelkedne, ott tó (gát mögötti medence) vagy zuhatag keletkezik; a zárt hurkokat és zsákutcákat a generátor kiszűri. Egyszerűbb, de mellékfolyó és forrás nincs benne.
  - Mindkettőnél: a folyó a torkolat felé nem emelkedik, és tengerbe vagy tóba ér (3.2 önellenőrzés).
- **Tavak:** minden tómedencének egyetlen vízszintje van, amely a medence azonosítójából jön (nem a cellából), így a több chunkon átnyúló tó is sík. Egy tónak vagy egy kifolyása van (folyó a tenger felé), vagy lefolyástalan; ezt a medence a seedből kapja.
- **A kezdőterület szárazföld:** a kontinentalitás a kezdőhelyek rácsa (kb. 10–15 km) körül a szárazföld felé hajlik, így a kezdőhely nem egy tengerből kivágott, mesterséges szigeten van.
- **Garanciazóna:** mind a 8 **tényleges** kezdőhely (`homesFor`: a rácspont a seedből tengelyenként legfeljebb `homeJitter` = 100 cellával eltolva) körül legalább 120 cellás sugárban szárazföld, víz és szikla nélkül, enyhe lejtőkkel. A k-adik kezdőhely nem függ a játékosok számától, ezért a zóna előre, csak a seedből számolható. (A rácspont köré tett zóna nem elég: a kezdőhely átlósan kb. 141 cellára is lehet tőle.)
- **Tájegységek:**

  | Tájegység | Hol | Növényzet | Talaj |
  |---|---|---|---|
  | part | a víz mentén | parti kövek, nád | homok, kavics |
  | vizenyős | folyók és tavak mentén | nádas, bokros, kis tavak | sötét, mohás |
  | mező | síkság | vegyes, mezők | a mai fű |
  | erdővidék | nedves dombvidék | lombos és nagy erdők | sötétebb fű |
  | fenyves | magas dombok, hegyoldal | fenyőerdők | sötét, tűlevelű avar |
  | száraz puszta | száraz síkság | puszta bokrok | sárgás fű |
  | sziklás | sziklafalak (4.5) és meredek lejtők | sziklakibúvás, kőtömbök | kő |
  | havas | a hóhatár fölött (nyáron 650 m, havazáskor lejjebb, 4.5) | – | hó |

- **A régi domb- és hegymodellek** (`hill-500-a/b`, `mountain-1000-a/b`) kikerülnek a pályáról, mert a domborzatot a terep adja. Az `assets/models/` alatt megmaradnak, a kőtömbcsoport (M13) innen készül.

### 4.3 Utak, építés, települések a terepen

- **Utak:**
  - a meglévő `road-*` elemek a lejtőn **a terephez hajlítva** jelennek meg (a csúcsok függőleges eltolása a cella sarkainak szintje szerint); ehhez nem kell új modell;
  - egy cellán legfeljebb egy szint, azaz 20% az emelkedő (jóváhagyva, 2026-12-14); a tanulmányban hangolható (`cfg.roadMaxGrade`, 5–35%, alapérték 20%, 2026-12-15): 20% fölött egy cellán két szint is lehet, de 5 cellán belül átlagban legfeljebb a beállított emelkedő; a hidak rámpái legfeljebb 20%-osak;
  - a bevágás és a töltés rézsűje eljárással készül;
  - az A* költségei: emelkedő, bevágás és töltés, híd; a szerpentin ebből magától adódik.
- **Építés lejtőn** (döntés, 2026-12-14):
  - **Alapszint:** az épület talpa a talp sarkainak átlagszintjére kerül, egészre kerekítve (`Math.floor(átlag + 0,5)`). Így a kitermelt föld nagyjából kitölti a mélyedést, és a legkevesebb a földmunka.
  - **Földmunka mennyisége:** a talp minden sarkára |sarokszint − alapszint| összege (egész szám, determinisztikus).
  - **Ára (jóváhagyva, 2026-12-14; a `tech-tree-economy-auditor` javaslata):**
    - **Pénz:** `BALANCE.earthworkCostPerUnit` = **4 $ / egység**. Egy egység egy sarok 1 m-es eltérése, kb. 25 m³ föld (5 × 5 m × 1 m).
    - **Természeti terhelés:** a `spec/game-dilemma.md` szerint a játéknak egyetlen környezeti mutatója van, a CO₂-pontszám; második mutatót nem vezetünk be. Ezért a terhelés **egyszeri CO₂-pont** (a munkagépek kibocsátása): `BALANCE.earthworkCo2PerUnit` = **0,05 pont / egység**. Ugyanúgy számít, mint bármely más kibocsátott pont (a szén-keretbe és a HUD-ra), és **szén-díjat is fizet: egyszer, az aznapi díjjal** (jóváhagyva, 2026-12-14).
    - **Példák** a mai épületekre (a hosszabb oldal mentén egyenletes lejtő):

      | Épület | Talp | Ár | Határ | 4%-os lejtő | 10%-os lejtő | 20%-os lejtő |
      |---|---|---|---|---|---|---|
      | `coal-mine` | 7 × 7 | 500 $ | 7 szint | 24 e. = 96 $, 1,2 p | 64 e. = 256 $, 3,2 p | 128 e. = 512 $, 6,4 p |
      | `warehouse` | 3 × 5 | 200 $ | 3 szint | 12 e. = 48 $ | 20 e. = 80 $ | tilos |
      | `loading-warehouse` | 5 × 5 | 500 $ | 5 szint | 18 e. = 72 $ | 30 e. = 120 $ | 54 e. = 216 $ |
      | `uranium-mine` | 7 × 5 | 3200 $ | 5 szint | 18 e. = 72 $ | 48 e. = 192 $ | tilos |
      | `power-station` | 4 × 4 | 3200 $ | 4 szint | 10 e. = 40 $ | 15 e. = 60 $ | 30 e. = 120 $ |
      | `nuclear-plant` | 4 × 5 | 8000 $ | 4 szint | 15 e. = 60 $ | 25 e. = 100 $ | tilos |
      | `oil-pumpjack` | 1 × 3 | 650 $ | 2 szint | 2 e. = 8 $ | 4 e. = 16 $ | tilos |

    - **Indoklás:** a földmunka a talp területével nő, nem az épület árával, ahogy a valóságban is. A nagy alapterületű, olcsó épületek (bánya, raktár) lejtőn arányosan sokkal drágábbak: enyhe lejtőn +10–25%, 10%-on +40–50%, a legmeredekebb helyen akár az épület ára. A drága, kis talpú épületeknél (atomerőmű) alig számít. Ez valódi helyválasztási döntést ad (sík, de távoli hely vagy közeli lejtő), és nem nyomja el a többi költséget. A CO₂-hatás kicsi: a legrosszabb eset (6,4 pont) a 1248 pontos szén-keret kb. 0,5%-a, nagyjából egy kezdő pumpjack 2 percnyi kibocsátása.
    - **Szabályok:** a szintbe hozott alap a bontás után is megmarad (a mentés része), ugyanoda újraépítve nincs újabb földmunka. A generált települések és utak szintbe hozása ingyenes, és nem ad CO₂-t. A ghost az árat és a CO₂-pontot is előre mutatja (`spec/game-dilemma.md`: a következmény előre látható).
    - A számok jóváhagyottak, a játéktesztben hangolhatók; a spec átírásakor (8.) a `spec/buildings-and-tech-tree.md` gazdasági részébe kerülnek.
  - **Tiltási határ:** nem építhető, ha a talp legmagasabb és legalacsonyabb sarka között nagyobb a különbség, mint a talp rövidebb oldalának 20%-a (rövidebb oldal cellákban × 5 m × 0,2, lefelé kerekítve), legalább 2 és legfeljebb 12 szint. Egy 2 × 2 cellás épület így legfeljebb 2 szintet, egy 20 × 20 cellás 12 szintet hidal át.
  - Sziklafal, víz és a tiltási határ fölötti különbség nem építhető. A ghost előre mutatja a földmunka mennyiségét, árát és természeti terhelését, illetve a tiltás okát.
  - A támfal és a rézsű eljárással készül: az alapszint fölötti oldalon bevágás támfallal, alatta töltés rézsűvel.
- **Települések:** sík vagy enyhe helyet keresnek, alattuk a terep puha átmenettel szintbe kerül. A part és a folyó vonzza őket.
- **Hidak** (M1–M3): a pillérek legfeljebb 4 cellánként (20 m) állnak (javaslat); a híd legnagyobb hossza a tanulmányban hangolható, kezdetben 60 cella (300 m).
- **Alagút:** egy későbbi fázisban (4.6); addig az utak hágókon és szerpentinnel kelnek át a hegyeken.

### 4.4 Növényzet: elemkészlet és szórás (döntés, 2026-12-14)

**Cél:** nagyon változatos, részletgazdag táj a végtelen pályán, a teljesítmény rontása nélkül. Ezért a növényzet nem kész foltmodellekből áll (mint ma a `forest`, `tree-field`, `bush-field`, `forest-100/200`), hanem **egyedi elemekből** (fa, bokor, kő, nád, virág, cserje), amelyeket a seed szór a terepre.

**Két réteg:**
- **Szimuláció: növényzet-osztály cellánként** (`vegAt(i, j)`, a seedből, determinisztikusan): `none` (rét), `scrub` (bokros), `sparse` (ritkás, fás), `forest` (erdő), `denseForest` (sűrű, nagy erdő). A tájegység (4.2), a nedvesség, a lejtő és egy erdőfolt-zaj (tisztások, ligetek, erdőszélek) adja.
  - **Az építés szabálya nem változik** (döntés, 2026-12-14): a növényzetes cellára (`scrub`, `sparse`, `forest`) építés **20 $ / cella** bírsággal jár; a `denseForest` akadály, mint ma a nagy erdő; a rét (`none`) szabad. Az ipari út A* költsége a növényzetes cellán +6, mint ma.
  - A kezdőhely 12 cellás környéke rét, mint ma (`CLEAR_RADIUS`).
  - A szimuláció egyetlen fát sem ismer, csak az osztályt; így a mentés és a többjátékos mód nem nő.
- **Megjelenítés: elemszórás chunkonként.** A cella osztálya és tájegysége megmondja, milyen elemekből és milyen sűrűn kell szórni (szórási táblázat: tájegység × osztály → elemek súlyokkal és darabszám/cella). Az elhelyezés a chunk hash-éből jön (remegtetett rács, a cellán belüli pozícióval), így mindig ugyanaz, de a szimulációt nem érinti.
  - Változatosság elemenként: bármely szögű forgatás, ±20% méret, kis színárnyalat-eltolás, évszak és tájegység szerinti színezés; az erdőszélen kisebb fák és bokrok, a tisztáson virágos fű.
  - Minden elem függőlegesen, a `heightAt` magasságon áll (4.1); sziklafalon, vízben, úton, épületen és települési területen nincs elem.
  - Ahol épület áll, ott a cellán nem jelenik meg elem; a bontás után visszanő (a seed ugyanazt adja).

**Három LOD-lépcső** (döntés, 2026-12-14):

| Lépcső | Távolság (javaslat, a látótávolsággal skálázva) | Mi látszik |
|---|---|---|
| közeli | 0–300 m | teljes modellek (LOD0), instancinggel; aljnövényzet, virágos fű, kis kövek is |
| közép | 300–1200 m | egyszerűsített modellek (LOD1), instancinggel; aljnövényzet nincs |
| távoli | 1200 m-től a látótávolságig | chunkonként egy összevont, alacsony „lombkorona” háló (az erdős cellák fölött) és a terep tájegység-színe |

- Minden elem GLB-je a LOD0 és a LOD1 hálót is tartalmazza (6.4).
- Egy elemváltozatra lépcsőnként egy `InstancedMesh` jut (a mai `InstancedBatch.js` mintájára); a rajzolási hívások száma így az elemek számától függ, nem a fák számától.
- A sűrűség és a lépcsőhatárok a Settings látótávolságával és egy minőségi szinttel skálázódnak (Chromebook: kisebb sűrűség, rövidebb közeli lépcső).
- Az átmenet a lépcsők között átúsztatással (dither) történik, hogy ne legyen „pattogás”.

**A mai foltmodellek** (döntés, 2026-12-14: forrás és minta):
- A `forest`, `tree-field`, `bush-field`, `forest-100`, `forest-200` fái és bokrai **kinyerve** a készlet első elemei lesznek (a meglévő szkriptekből, 6.4), így a mai stílus megmarad.
- A foltok elrendezése (sűrűség, csoportosulás, tisztások) a szórási táblázat és az erdőfolt-zaj **mintája** lesz.
- A folt-GLB-k a 2. pályaváltozat pályájáról kikerülnek, de az `assets/models/` alatt maradnak.
- A `lake` helyett eljárással készült tó van (5.).

### 4.5 Hegyláncok, sziklafalak, fennsíkok (döntés, 2026-12-14)

**Magassági keret** (a tenger szintjéhez, 0 m-hez képest):

| Táj | Magasság | Jelleg |
|---|---|---|
| síkság | 0–30 m | enyhe lejtők, a legtöbb építés itt |
| dombvidék | 30–150 m | lankák, erdővidék |
| hegyvidék | 150–800 m | gerincek, völgyek, hágók, sziklafalak |

- A legmagasabb csúcsok **600–800 m**-esek (jóváhagyva). A felső határ 800 m; a tanulmányban hangolható.
- A szárazföld **15–20%-a hegyvidék** (150 m felett, jóváhagyva). A tanulmány méri, és a küszöbök ehhez hangolódnak.
- **Hóhatár: évszakfüggő** (döntés, 2026-12-14). Nyáron 650 m, fölötte havas a hegy, a meredek részeken kő látszik ki a hóból. Amikor az időjárás havat hoz (`sim/weather.js` → `snowUniform`, `world/snow.js`), a hóhatár a hó erősségével arányosan lefelé húzódik; teljes hótakarónál az egész táj havas. Ez csak megjelenítés: a szimuláció tájegysége (`biomeAt`) a rögzített 650 m-es határral számol.

**Kétféle hegyvidék** (jóváhagyva: mindkettő):
- **Hosszú vonulatok.** A pálya kb. 30 × 30 km-es lánc-régiókra oszlik; a seed régiónként legfeljebb egy láncot ad (esély hangolható). A lánc egy kanyargó gerincvonal:
  - 20–50 km hosszú, kb. 2 km-es szakaszokból álló vonal, a szakaszok iránya a seedből kissé elfordul;
  - a vonal mentén magasságprofil: csúcsok és közöttük **hágók** (nyergek), a hágók 150–300 m-rel a csúcsok alatt;
  - mellékgerincek ágaznak le (szakaszonként a seed dönt), köztük völgyek;
  - a terep a gerinctől távolodva csökken (3–6 km-es szélesség, négyzetes lecsengés: csak szorzás, nincs `pow`);
  - a gerinces zaj erre ül rá a részletekért.
  Egy cella magasságához a saját és a szomszédos lánc-régiók (3 × 3) láncai kellenek; a lánc a régióhatáron is folytonos, mert a régióján túl is a saját seedjéből számolható.
- **Hegycsoportok és magányos csúcsok.** A hegyvidékiség zaja foltokban emel, gerinces zajjal; ezek kisebbek és kerekdedebbek, nincs irányuk.

**Hegy a kezdőhelyek közelében** (jóváhagyva): minden tényleges kezdőhelytől **2–6 km-re** legyen legalább egy vonulat vagy hegycsoport, hogy az elejétől látsszon. Ha a seed szerint nincs ilyen, a generátor egy hegycsoportot tesz oda, a seedből választott irányba, szárazföldre. A garanciazónát (600 m, szabálytalan szélű, 4.5 vége) nem érintheti. Ez a kezdőhelyekből számolható, amelyek csak a seedtől függenek.

**Sziklafal** (jóváhagyva: 4 m fölött, réteges kőfal):
- Sziklafal az a cella, amelyben két szomszédos sarok különbsége több mint 4 szint (kb. 39° fölötti lejtő).
- **Megjelenés:** a sziklafal cellái nem simulnak. Éles peremű, kőszínű fal, vízszintes rétegsávokkal (1–3 m-es sávok, kő árnyalataival), a lábánál törmelékkel (`boulder-cluster`, M13). A hosszabb falak mentén `rock-outcrop` (M12) is kerül.
- **Szimuláció:** a sziklafal cellájára nem lehet építeni, utat vezetni vagy díszítést tenni. Ezért ott a megjelenített fal és a `heightAt` eltérhet; sehol máshol nem.
- A szikla egybefüggő: a magányos, egycellás fal-töredékeket a generátor kisimítja, hogy ne legyen „kőpötty” a lejtőn.

**Fennsíkok, letörések, kanyonok** (jóváhagyva: ritkán):
- Egy ritka, nagy léptékű maszk (a száraz pusztán és a sziklás vidéken) jelöli ki a teraszos területeket.
- Ott a magasság lépcsőkbe kerekedik (lépcsők 10–30 m-enként, éles peremmel), a lépcsők pereme sziklafal, a tetejük sík fennsík.
- A teraszos vidéken átfolyó folyó kanyont vág: meredek, sziklafalas völgy.
- Arány: a szárazföld legfeljebb 3–5%-a (javaslat, hangolható).

**Utak és építés a hegyekben** (jóváhagyva: hágók és völgyek):
- A települések közötti utak a láncon **hágókon át**, szerpentinnel kelnek át; az A* a nyergeket keresi, mert ott a legkisebb az emelkedés. Az alagút később ugyanebbe az A*-ba kerül (4.6).
- A völgyekben és fennsíkokon lehet építeni (a lejtőn földmunkával, 4.3).
- Sziklafalon és 4 szintnél nagyobb ugráson soha nem lehet sem építeni, sem utat vezetni.

**Megjelenítés:** a 800 m-es hegyek messziről látszanak, ezért a távoli chunkok durvább LOD-dal, de a gerinc és a hósapka megtartásával készülnek; a köd a távoli hegyeket elhalványítja. A kamera a terep fölött marad (`CameraRig.js`), a hegyoldalba nem lóg be.

### 4.6 Előkészítés az alagúthoz (későbbi fázis, döntés 2026-12-14)

Az alagút nem része az első bevezetésnek, de a mostani munka nem zárhatja ki. Ezért már most:
- **Útszakasz-fajta:** minden útcella egy `kind` mezőt kap: `surface` (a terepen), `bridge` (híd), és később `tunnel`. A megjelenítés, a forgalom (`TrafficLayer.js`) és a mentés ezt a mezőt használja, nem a magasságból következtet. Egy új fajta így egy ág, nem átírás.
- **Az útkeresés költségei bővíthetők:** az A* lépésköltsége egy táblázatból jön (emelkedő, bevágás, töltés, híd); az alagút később egy új sor (alagútköltség hosszra és a szájzat helyére), a kód változtatása nélkül.
- **Az út magassága független a tereptől:** az útszakasz saját szintet tárol (`roadLevel`), a terep szintje mellett. A hídnál ez a terep fölött, az alagútnál alatta lesz; a terepre és a földmunkára vonatkozó szabályok ehhez igazodnak.
- **Cellák több rétegben:** a foglaltsági térkép (mi áll egy cellán) külön kezeli a felszínt és az alatta futó utat, hogy egy alagút fölé később építeni lehessen (vagy egy sávban tiltva legyen).
- **Pályaváltozat:** ha a generált úthálózat (települések közötti utak) később alagutat is használ, más lesz a pálya, ezért a `mapVersion` nő (8.). A játékos által épített alagút nem változtatja a generált pályát.
- **A tanulmányban** egy kapcsoló („alagút: ki”) már most megvan, és a mérőpanel megmutatja, hol nyerne az A* alagúttal (a hágós út hossza és emelkedése a légvonalhoz képest), hogy a későbbi fázis adatokkal induljon.
- **Állapot (2026-12-15):** az előkészítés elkészült a tanulmányban, mindkét motorban: a `kind` útcellánként (`ROAD_KIND`), a költségtáblázat (`ROAD_COSTS`, az alagút sora üres), a két réteg (`roadsIn` a felszínt adja, `roadsIn(…, true)` az alagútcellákat is), a kapcsoló és a mérőpanel (`study/terrain-gen/src/tunnelStats.js`). A pálya nem változott (a szinthash-ek és az utak ugyanazok).
- **Alagutak a tanulmányban (2026-12-15):** a generált utak hegy alatt is átmehetnek (`cfg.tunnels`, alapból be; a játék `mapgen.js`-ében is). Az A* egy lépésben ugrik át a hegyen: egyenesen és vízszintesen, legalább 4 cella a föld alatt, a legmélyebb ponton legalább 12 szint föld fölötte, legfeljebb 300 cella (1,5 km), soha víz, település vagy a játéktér széle alatt. A szirt saját fal (3): út nem mehet rá, alagút alá igen. A költség `ROAD_COSTS.tunnel` (1,5) cellánként és `ROAD_COSTS.portal` (40) alagutanként; ahol a föld 5 szintnél kevesebb, ott bevágás marad az alagút előtt. A száj modellje `assets/models/road-tunnel-portal` (M4): homlokfal a határon, mögötte a téglalap alakú tömbje cellánként tovább nyúlik, ahol a föld nem takarja (lankás oldalban a tömb fut be a hegybe, nem egy lyukas fal áll); a járművek az alagútban az út szintjén mennek, és nem látszanak. Az 1-es seed teljes játékterén 6 alagút lett (4,4 km). A szinthash-ek nem változtak, de a generált utak igen: a játékba vitelkor a `mapVersion` nő (8.).

### 4.7 Világméret és játéktér (döntés, 2026-12-14)

- **Világméret:** a játék indításakor választható (a seed mellett, a mentés és a szobaadat része). A kezdőhelyek távolságát állítja; a mai érték a közepes. Javasolt értékek (`game/src/config/worldSizes.js`, játéktesztben hangolhatók):

  | Méret | Kezdőhelyek távolsága | Szórás | Játéktér |
  |---|---|---|---|
  | `tiny` | 400 cella (2 km) | 40 | kb. 6,4 × 6,4 km |
  | `small` | 700 cella (3,5 km) | 70 | kb. 11 × 11 km |
  | `medium` | 1000 cella (5 km) | 100 | kb. 16 × 16 km |
  | `large` | 1400 cella (7 km) | 140 | kb. 22 × 22 km |

- **Játéktér:** négyzet a kezdőhelyek 3 × 3-as rácsa körül (8 kezdőhely, a 9. rácshely üres, de a négyzethez tartozik). A széle a szélső rácshelyek közepétől a kezdőhely-távolság felére van (közepes méretnél 500 cella). **A kamera nem hagyhatja el**, a kezdőhelyek között szabadon mozoghat.
- **Csak a játéktéren belül készül részletes világ:** szintek, települések, utak és (később) növényzet. Település csak teljes egészében a játéktéren belül jöhet létre, út nem lép ki belőle. Kívül a láthatárig csak durva terep-háttér látszik (a generátor ugyanaz, csak ritkán mintázva). A játéktér szintjei egyszer számolódnak és megmaradnak.
- **A mérethez igazodó szabályok:** a hegytávolság (közepesen 2–6 km) a kezdőhely-távolsággal arányos, de a hegy soha nem ér a garanciazónába, és a belső kezdőhelyek közelében is van hegy (legfeljebb a tiltott sáv + 3 km). A garanciazóna (600 m) minden méretnél azonos. **Szabálytalan széle** (döntés, 2026-12-14): a zóna nem kör; a széle egy 500 m-es zaj szerint ±200 m-t ingadozik (`HOME_WARP`), így a sík mag 400–800 m, és biztosan 400 m-ig (80 cella) sík, víz és szikla nélküli.
- **A játékban** (7–8.): a méretválasztó az új játék képernyőjén és a többjátékos szobában; a `homesFor` a választott méret távolságát használja; a `CameraRig.js` a játéktérre korlátoz; a mentésben és a szobaadatban a `worldSize` mező. A `spec/` átírásakor ez is bekerül.

## 5. Ami modell helyett eljárással (kódból) készül

Ezekhez nem kell Blender-modell; a tanulmányban készülnek, és innen kerülnek a játékba:
- **Terep:** terepháló chunkonként, LOD, tájegység-színek, kő, hó, rácsvonalak.
- **Sziklafal:** simítás nélküli, réteges kőfal éles peremmel, a fennsíkok lépcsői is (4.5).
- **Víz:** tenger- és tófelület, lépcsőzetes folyószalag, zuhatag és vízesés (habos, áttetsző szalag), parti habcsík, hullámzó vízanyag.
- **Növényzet:** a növényzet-osztály (szimuláció), az elemszórás chunkonként, a három LOD-lépcső és a távoli összevont lombkorona-háló (4.4).
- **Rézsű, töltés, bevágás, támfal és épületalap.**
- **Lejtős utak:** a meglévő útelemek hajlítása.
- **Befagyó tavak** (javaslat): a vízanyag téli változata.

## 6. Elkészítendő modellek

**Minden modellre érvényes** (a projekt kötelező szabályai):
- a `blender-*` skillek, `blender-core`-ral kezdve;
- a `model-script-and-scale-sheet` skill: `assets/models/<slug>/<slug>.blend`, `.glb` és `scripts/<slug>.py`, majd a `study/all-assets` frissítése a `set_new_asset.py --new <slug>` paranccsal;
- `blender-asset-qa` a végén.

**Közös elfogadási feltételek (minden modellre):**
- **K1.** A mappa teljes: `.blend`, `.glb` (nem üres) és a reprodukálható szkript; a `set_new_asset.py` kimenete `OK`.
- **K2.** Méretarány: 1 BU = 1 m, Z felfelé, a középpont az origón, az alja z = 0-n. A talp pontosan a megadott cellaméretű (5 m-es cellák). Az `all-assets` lapon az 1,8 m-es emberhez és a szomszédos modellekhez képest hihető.
- **K3.** Stílus: szögletes low-poly, sík színek, mint a többi modell (`coal-mine`, `forest`, `road-straight`). A fű és a talaj a terep színét kapja (`#7fa35a`, a meglévő `_ground_tint.py` árnyalataival).
- **K4.** A `blender-asset-qa` hibátlan: nincs z-fighting, lebegő vagy levált rész, fordított normál, nem kívánt átfedés.
- **K5.** Háromszögkeret a megadott határon belül, egy-két anyag (a `blender-game-optimization` szerint).
- **K6.** A terepen: ahol a modell talajhoz ér, a perem 0,3 m-en van, mint a többi pályaelemnél; a terep simítása mellett sincs rés vagy beásódás.
- **K7.** Megjelenik a `study/terrain-gen/` tanulmányban a helyén, a helyettesítő dobozát lecserélve, és szerepel a study README-jében.

### 6.1 Hidak

**M1. `road-bridge-span`: hídelem (egy cella)**
- Prompt: *„Készíts egy 5 × 5 m-es (egy cellás) közúti hídelemet a meglévő road-kit stílusában (`road-straight` szkript). Az aszfalt 4,4 m széles, a felezővonal és a szaggatás ritmusa ugyanaz (1,25 m-es szakaszok, 2,5 m-es ütem). Két oldalon 0,3 m magas betonszegély és egyszerű acélkorlát. A pálya alatt 0,8 m vastag vasbeton gerenda. Az elem S–N irányú; egymás után ismételve folytonos hidat ad. Az aszfalt teteje z = 0,3, mint a road-kitnél; a gerenda lefelé lóg (z −0,5-ig). Ne legyen talaj vagy rézsű rajta.”*
- Elfogadás: K1–K7, továbbá:
  - **M1-a:** egymás után ismételve és `road-straight`-tal folytatva nincs varrat; a felezővonal folytonos;
  - **M1-b:** 2000 háromszög alatt.

**M2. `road-bridge-pier`: hídpillér**
- Prompt: *„Készíts egy vasbeton hídpillért a `road-bridge-span` alá. Egy 1 m magas, ismételhető törzselem (1,2 × 3,5 m-es keresztmetszet, letört élekkel) és egy fejelem, amely a hídelem gerendáját tartja. A játék a törzset függőlegesen ismételi a völgy mélységéig (1–40 m), és legfeljebb 4 hídelemenként (20 m) tesz egy pillért. Külön objektum: `PierShaft` (1 m magas, z 0..1) és `PierCap` (a tetején). Alul egy kissé szélesebb talp, amely a talajba vagy a mederbe ér.”*
- Elfogadás: K1–K6, továbbá:
  - **M2-a:** a törzselem 40-szer ismételve sem mutat varratot;
  - **M2-b:** a fej pontosan a hídelem gerendája alá illeszkedik;
  - **M2-c:** 800 háromszög alatt.

**M3. `road-bridge-abutment`: hídfő**
- Prompt: *„Készíts egy 5 × 5 m-es hídfőt, amely a terepen futó utat (road-straight) köti össze a hídelemmel (road-bridge-span). Az út S felől a talajon érkezik, N felé a híd kezdődik. Betonfal a völgy felé, két szárnyfal a rézsű megtámasztására, a korlát kezdete. Az aszfalt teteje z = 0,3, a fal lefelé 3 m-ig nyúlik (a terep alá).”*
- Elfogadás: K1–K7, továbbá **M3-a:** a road-straight és a road-bridge-span közé téve mindkét oldalon varrat nélkül csatlakozik.

**M4. `road-tunnel-portal`: alagútszáj (későbbi fázis, 4.6)**
- Nem része a tanulmány első változatának; az alagút bevezetésekor készül.
- Prompt: *„Készíts egy közúti alagútszájat, 10 m széles és 8 m magas, félköríves bejárattal, egy sávpárra (4,4 m-es aszfalt). Kő- vagy betonborítás, homlokfal 2 m-rel a nyílás fölött, oldalt támfalszárnyak. A nyílás belseje 6 m mélyen sötét, a terepbe süllyed. A talp 10 × 10 m (2 × 2 cella), az út a talp bal oszlopában fut (x −5..0), hogy a road-straight cellájához illeszkedjen. Az aszfalt teteje z = 0,3, a bejárat S felé néz, és a road-straight folytatja.”*
- Elfogadás: K1–K7, továbbá:
  - **M4-a:** a terep oldalába illesztve a homlokfal mögött nem látszik rés;
  - **M4-b:** 3000 háromszög alatt.

### 6.2 Víz és part

A stég, a hajók és a világítótorony (M7–M11) külön tervbe kerültek: [`map-water-decor-plan.md`](./map-water-decor-plan.md) (döntés, 2026-12-14). Az azonosítók nem változtak.

**M5. `reeds`: nádas (15 × 15 m)**
- Prompt: *„Készíts egy 15 × 15 m-es nádas foltot a bush-field mintájára: sekély, sáros víz a közepén (z 0,22, áttetsző, mint a `lake`), körülötte sűrű nád- és sáscsomók (1,5–2,5 m), néhány gyékény, a szélén a terep színe. Szögletes low-poly, a csomók instance-szerűen ismételve. A folt szabálytalan, a szélei elvékonyodnak, hogy a parton egymás mellé téve se látszódjon négyzetesnek.”*
- Elfogadás: K1–K7, továbbá:
  - **M5-a:** négy példány egymás mellett, véletlen forgatással nem mutat négyzetes mintát;
  - **M5-b:** 6000 háromszög alatt.

**M6. `shore-rocks`: parti kövek (10 × 10 m)**
- Prompt: *„Készíts egy 10 × 10 m-es parti kőcsoportot: 6–10 különböző méretű, lekerekített, szögletes kőtömb (0,5–2,5 m), néhány félig vízbe merülve. A víz z 0,22-n van (nem a modell része). Alattuk kavics, a szélén a terep színe. Szürke és barnás kő, mohával a felső oldalakon.”*
- Elfogadás: K1–K7, továbbá **M6-a:** a víz síkja (z 0,22) a köveket hihetően metszi, nincs lebegő kő.

### 6.3 Terep és növényzet

**M12. `rock-outcrop-a` és `rock-outcrop-b`: sziklakibúvás (20 × 20 m)**
- Prompt: *„Készíts két változatot egy 20 × 20 m-es sziklakibúvásra meredek hegyoldalra: réteges, szögletes sziklatömbök, 3–8 m magasak, törmelékkel a lábuknál, néhány csenevész fenyővel. Az a változat egy tömb, a b két-három kisebb. A talp széle a terep színe, és lejtőn is jól ül: az alsó 1,5 m a talaj alá nyúlik, hogy a lejtőn ne legyen rés.”*
- Elfogadás: K1–K7, továbbá **M12-a:** 20%-os lejtőre téve sincs rés a talp alatt.

**M13. `boulder-cluster`: kőtömbcsoport (10 × 10 m)**
- Prompt: *„Emeld ki önálló modellé a hegyek lábánál lévő kőtömbcsoportokat (`mountain-1000-a` szkriptje): 10 × 10 m, 4–7 tömb, mohával. Az alsó 1 m a talaj alá nyúlik.”*
- Elfogadás: K1–K7, továbbá **M13-a:** a megjelenés egyezik a hegymodellek köveivel.

**M14–M16 (`forest-conifer`, `forest-conifer-100`, `steppe-field`):** beolvadtak a növényzeti elemkészletbe (6.4, döntés 2026-12-14): a fenyők a `veg-conifer`, a puszta elemei a `veg-steppe` családba kerülnek; foltmodell nem készül.

### 6.4 Növényzeti elemkészlet (döntés, 2026-12-14: nagy, 50+ elem)

**Felépítés:** az elemek **családokba** rendeződnek; egy család egy modell (`assets/models/veg-<család>/`, a `model-script-and-scale-sheet` szerint: `.blend`, `.glb`, `scripts/veg-<család>.py`), benne a változatok külön objektumként: `<Változat>_LOD0` és `<Változat>_LOD1`. Így 11 modellmappa ad 51 elemet, és az `all-assets` lap minden változatot mutat.

**Közös szabályok (K1–K6 mellett):**
- **V1.** Az origó a törzs vagy a tő közepe a talajszinten (z = 0); a gyökér, a tő alja 0,3 m-rel a talaj alá nyúlik, hogy a lejtőn ne legyen rés.
- **V2.** LOD0 és LOD1 ugyanakkora és ugyanott áll; a LOD1 a sziluettet tartja (a `blender-game-optimization` szerint).
- **V3.** Háromszögkeret: fa LOD0 300–900, LOD1 60–150; bokor és cserje LOD0 120–300, LOD1 30–60; aljnövényzet és kis kő LOD0 30–120 (LOD1 nincs, a közép lépcsőn nem látszik); nagy kő LOD0 100–300, LOD1 30–60.
- **V4.** Egy anyag családonként (szín csúcsszínként vagy kis palettatextúrával), hogy egy család egy-két rajzolási hívás legyen lépcsőnként.
- **V5.** A lombozat felfelé néző felületein működik a hó (`world/snow.js`); a lombos fák kapnak egy lombtalan téli LOD0-változatot (`<Változat>_Bare_LOD0`).
- **V6.** A stílus a mai `forest` és `forest-100` fáié: szögletes low-poly, sík színek.

**Családok:**

| Modell | Változatok | Tájegység |
|---|---|---|
| `veg-broadleaf` | tölgy, bükk, nyír, juhar, fűz (vízpart), nyár — a mai `forest`/`forest-100` fáiból kinyerve és kiegészítve (6) | mező, erdővidék, vizenyős |
| `veg-conifer` | lucfenyő, erdeifenyő, jegenyefenyő, vörösfenyő, törpefenyő (a hóhatárnál) (5) | fenyves, hegyoldal |
| `veg-solitary` | vadkörte, akác, eperfa (3) | mező, puszta |
| `veg-dead` | száraz fa, kidőlt törzs, tuskó ×2 (4) | erdővidék, fenyves |
| `veg-bush` | mogyoró, csipkebogyó, galagonya, boróka, áfonyás cserje — a mai `bush-field` bokraiból kinyerve és kiegészítve (5) | mező, erdőszél |
| `veg-steppe` | tüskés bokor, árvalányhaj-csomó, ürmös folt, kökény (4) | száraz puszta |
| `veg-wetland` | nád, sás, gyékény, tündérrózsa-folt, fűzbokor (5) | vizenyős, part |
| `veg-ground` | virágos fűfolt ×3, magas fűcsomó, páfrány, mohafolt (6) | minden szárazföldi |
| `veg-rock` | kis kő ×3, közepes kőtömb ×2, lapos szikla, mohás kő (7) | sziklás, hegyoldal, part |
| `veg-alpine` | havasi fűcsomó, törpefenyő-bokor, sziklai cserje (3) | havas határ, sziklás |
| `veg-shore` | uszadékfa, kavicsfolt, parti fűcsomó (3) | part |

Összesen **51 elem**. A nagy sziklakibúvás (M12) és a kőtömbcsoport (M13) önálló modell marad, a sziklafalak mellé (4.5).

**Elfogadás családonként:**
- **V-a:** minden változat LOD0 és LOD1 hálója megvan, a megadott keretben;
- **V-b:** a tanulmányban 20%-os lejtőn, véletlen forgatással és méretezéssel nincs lebegés vagy beásódás;
- **V-c:** a közeli → közép váltásnál a sziluett nem ugrik feltűnően;
- **V-d:** a kinyert elemek (`veg-broadleaf`, `veg-bush`) a mai foltmodellek mellett ugyanúgy néznek ki.

### 6.5 Prioritás

A tanulmány a helyettesítő dobozokkal is értékelhető (3.1). A javasolt sorrend:
- elsőként **M1–M3** (hidak), mert az úthálózat nélkülük nem hihető;
- utána a **növényzet** első körben (6.4): `veg-broadleaf`, `veg-conifer`, `veg-bush`, `veg-ground`, `veg-rock` (ezekkel a tanulmány már teljes erdőt mutat), és **M12–M13** (sziklák);
- végül **M5–M6** (víz és part) és a többi növényzeti család (`veg-solitary`, `veg-dead`, `veg-steppe`, `veg-wetland`, `veg-alpine`, `veg-shore`);
- **M4** (alagútszáj) csak a későbbi alagút-fázisban.

## 7. 2. lépés: megjelenítés az éles játékban (a tanulmány jóváhagyása után)

A tanulmány megjelenítő kódja (terepháló, víz, rézsű, útelemek hajlítása) átkerül a `game/src/world/` alá:
- **Terepháló:** a mai vízszintes talajsík helyett, LOD-dal; a ködhöz és a hóhoz (`Atmosphere.js`, `snow.js`) igazítva.
- **Kamera és kijelölés:** a kamera a terepet követi (`CameraRig.js`), a kijelölés a terepet metszi.
- **Elemek magassága:** minden épület, díszítés, jármű és forgalmi elem a terep magasságán áll; a járművek követik az emelkedőt.
- **Árnyékfoltok épületenként (eldöntve, 2026-12-15):** LOW árnyéknál a falvak, városok és nagyvárosok alá nem egy folt kerül a teljes alapterületükre (ma `game/src/world/UnitViews.js`), hanem minden épületük alá egy, ahogy a tanulmányban (`study/terrain-gen/src/gfx.js` `buildingBlobs`: a `_Buildings` háló darabjai). Az új tereppel együtt kerül át.

## 8. 3. lépés: szimuláció, mentések, többjátékos mód (a tanulmány jóváhagyása után)

- **`Terrain` réteg** a `game/src/sim/` alatt, a tanulmány generátorából:
  - `levelAt`, `heightAt` (4.1), `cellSlope`, `waterAt`, `biomeAt`, `vegAt` (4.4);
  - a generált szintek chunkonként gyorsítótárba kerülnek, mert a `canPlace` és az útkeresés sokszor kérdezi őket; a gyorsítótár csak gyorsít, a szimuláció eredményét nem befolyásolja;
  - a szintbe hozott területek (épületek, utak) a mentés részei.
- **A földmunka parancsból jön:** a szintbe hozás az építési parancs következménye, így a napló visszajátszásakor minden böngészőben ugyanaz a terep jön létre. Külön, a naplón kívüli terepállapot nincs.
- A `canPlace` a vizet és a sziklát tiltja, a lejtőre az alapozás árát számolja.
- **Pályaváltozat:** a `mapVersion: 2` mező a mentésben és a szobaadatban.
  - **A régi, sík pályás mentések (mező nélkül) nem tölthetők be** (döntés, 2026-12-14). Betöltéskor a játék érthető üzenettel elutasítja őket (a `src/i18n/` szövegeivel), és nem omlik össze; a mentéslistában „régi pálya, nem tölthető be” jelöléssel látszanak, és törölhetők.
  - Többjátékos szoba `mapVersion` nélkül nem indul; régi kliens nem csatlakozhat új szobához.
  - A mai sík generátor (dombok és hegyek mint modellek) és a `game/src/config/terrain.js` lapos-cella adatai a bevezetés után törölhetők.
  - **A generátor minden változása új pályaváltozat.** Ha a kiadás után a `config.js` bármely értéke vagy a generátor kódja úgy változik, hogy más pályát ad, a `mapVersion` eggyel nő. **A terepes pályaváltozatok (2, 3, …) mentései mindig betölthetők maradnak** (döntés, 2026-12-14): minden generátorváltozat a kódban marad (`gen/v2/`, `gen/v3/` …), a mentés a saját változatával töltődik be, és a `npm run determinism` minden változat rögzített seedjeit ellenőrzi.
  - A `npm run determinism` rögzített seedekre ellenőrzi a pálya hash-ét, így a véletlen változás kiderül.
- **Tesztek:**
  - `npm run determinism`: a szintek és a vízmaszk Node-ban és böngészőben azonos; a `src/sim/` terepkódja nem használ tiltott matematikát; a rögzített seedek pálya-hash-e nem változott;
  - `npm run simulate`: a tanulmány önellenőrzésének szabályai (3.2);
  - `npm run nettest` a többjátékos módhoz.
- **A spec átírása:** `spec/buildings-and-tech-tree.md#pálya` és a kapcsolódó részek.

## 9. Ütemezés

| Lépés | Tartalom | Igény |
|---|---|---|
| **1. Tanulmány** | `study/terrain-gen/`: generátor, 3D- és 2D-nézet, hangolás, mérések, önellenőrzés, helyettesítő dobozok | L (2–3 hét) |
| 1b. Modellek | M1–M3, M5–M6, M12–M13 és a 11 növényzeti család (6.4), a 6.5 sorrendjében, a tanulmányba illesztve (M7–M11: [külön terv](./map-water-decor-plan.md)) | L (párhuzamosan) |
| **Döntési pont** | **a projekt gazdája elfogadja a tanulmányt (3.4)**; e nélkül nincs tovább | – |
| 2. Megjelenítés a játékban | terepháló, víz, kamera, kijelölés, elemek a terepen (7.) | L |
| 3. Szimuláció | `Terrain` réteg, építés lejtőn, utak, települések, `mapVersion`, tesztek (8.) | L |
| 4. Befejezés | spec, teljesítménymérés Chromebook-szinten, a régi mentések elutasításának próbája | M |

## 10. A projekt gazdájának döntései

Ezek a tanulmányban kipróbálhatók, és a jóváhagyáskor rögzülnek.
1. **Terepmodell:** szintezett sarokmagasság (javasolt) vagy folytonos magasságmező. **Egy szint = 1 m (eldöntve, 2026-12-14).**
2. **A víz aránya és léptéke:** **a tenger 15–25% (eldöntve, 2026-12-14)**; nyitott: milyen gyakori nagy tó és folyó (a tanulmányban hangolva); **a folyómódszer: A (folyógráf), a mostani folyórendszer; a projekt gazdájának tetszik (eldöntve, 2026-12-14, 4.2).**
3. **Utak:** **a legnagyobb emelkedő 20%, egy szint cellánként (eldöntve, 2026-12-14)**; **az alagút egy későbbi fázisban jön; most előkészítjük (eldöntve, 2026-12-14, 4.6).** **Híd csak folyó fölött épül, völgyhíd nem lesz (eldöntve, 2026-12-15).**
4. **Alapozás:** **eldöntve, 2026-12-14 (4.3):** kiegyenlített (átlag-) szint; a földmunka pénzbe kerül és kis, egyszeri terhelést ad a természetnek; a tiltási határ a talp rövidebb oldalának 20%-a, 2–12 szint. 4 $ és 0,05 CO₂-pont egységenként, a CO₂ után egyszeri szén-díjjal (jóváhagyva).
5. **Hegyek:** **eldöntve, 2026-12-14 (4.5):** 600–800 m-es csúcsok; hosszú vonulatok és hegycsoportok; a szárazföld 15–20%-a hegyvidék; hegy minden kezdőhelytől 2–6 km-re; sziklafal 4 m fölött, réteges kőfalként; fennsíkok és kanyonok ritkán; utak hágókon át, építés a völgyekben. A hóhatár évszakfüggő: nyáron 650 m, havazáskor lejjebb.
6. **Növényzet:** **eldöntve, 2026-12-14 (4.4, 6.4):** 51 elemes készlet 11 családban, a seedből szórva, 3 lépcsős LOD; a szimuláció csak a cellák növényzet-osztályát ismeri; az építés szabálya a mai (20 $/cella, a sűrű erdő akadály); a mai foltmodellek forrásként és mintaként szolgálnak.
7. **Régi mentések:** **a sík pályás mentések nem tölthetők be; a terepes pályaváltozatok mentései mindig betölthetők (eldöntve, 2026-12-14, 8.).**
8. **Játékmenet a terepen és a vízen (később, javaslat):** vízerőmű, tengeri szélerőmű, szélturbina jobb hozama a gerinceken, vízhűtés, vízszennyezés. Külön specifikáció kell hozzá, a tech tree-t a `tech-tree-economy-auditor` skill szerint kell egyeztetni.
