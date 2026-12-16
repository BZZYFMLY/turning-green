# Terv: új pályagenerálás – domborzat, folyók, nagy tavak, tengerek

> **Állapot:** javaslat, 2026-12-12, nincs jóváhagyva. A projekt gazdája szerint (2026-12-12) a mai pályagenerálás **teljesen újraírható**: a terepnek valódi szintjei lehetnek, az utaknak emelkedői és völgyei.
>
> **Sorrend (a projekt gazdájának kérése, 2026-12-12):**
> 1. **Először egy tanulmány** készül a `study/terrain-gen/` mappában (3. fejezet). Ez a terepgenerálás játszható prototípusa: seed, városok, falvak, úthálózat, valódi terep, víz, erdők, és minden, ami ma a pályán van.
> 2. **A projekt gazdája megnézi és jóváhagyja.**
> 3. **Csak a jóváhagyás után** kerül az éles játékba (7–9. fejezet).
>
> **Viszony a többi tervhez:** független a reszponzív felület és a CrazyGames tervétől. Az éles bevezetés viszont a szimulációt érinti, ezért a többjátékos determinizmus szabályai rá is vonatkoznak.
>
> Munkaigény-jelölés: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több.

## 1. Kiindulópont

A mai pálya ([`spec/buildings-and-tech-tree.md#pálya`](../spec/buildings-and-tech-tree.md#pálya)):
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
- **Utak a terepen:** emelkedők, lejtők, szerpentinek, bevágások és töltések, hidak a folyók és völgyek fölött, alagút (javaslat).
- **Építés lejtőn:** az épület alapja szintbe hozza a talajt, ennek ára van.
- **Tájegységek:** part, vizenyős, mező, erdővidék, száraz puszta, sziklás, havas.
- **Ami marad:**
  - minden a seedből, a végtelen pályán is;
  - a kezdőhelyek mindig építhető szárazföldön vannak;
  - a régi mentések pályája nem változik.

## 3. 1. lépés: tanulmány – `study/terrain-gen/` (L)

**Ez az első és önálló lépés. Az éles játékhoz addig nem nyúlunk, amíg a projekt gazdája a tanulmányt el nem fogadta (3.4).**

### 3.1 Felépítés

- **Technika:** önálló Vite + Three.js projekt, a többi study mintájára (`study/settlements/`, `study/landforms/`): `npm install`, `npm run dev`, `npm run build`, README.
- **A generátor** a study `src/gen/` mappájában van, **tiszta, determinisztikus függvényekként, a játék szabályai szerint**: csak `+ − × /` és `Math.floor`, nincs `sin`, `exp` vagy `pow`. Jóváhagyás után változtatás nélkül költözhet a `game/src/sim/` alá.
- **A modellek** a `assets/models/<slug>/<slug>.glb` fájlokból töltődnek be (Vite `import.meta.glob`), ahogy a többi studyban, így a study mindig a modellek aktuális változatát mutatja.
- **Ahol egy új modell (6.) még nincs kész**, ott egyszerű helyettesítő látszik (szürke doboz a helyes méretben, felirattal). Így a tanulmány a modellek előtt is értékelhető.

### 3.2 Amit a tanulmány mutat

**Pálya:**
- **seed** mező (és véletlen-gomb), ugyanaz a seed mindig ugyanazt a pályát adja;
- **valódi terep** szintezett sarokmagassággal (4.1), simított megjelenítéssel, tájegység szerinti színekkel, kővel a meredeken, hóval a csúcsokon;
- **víz:** tenger, part, nagy tavak, folyók völggyel, a lépcsőzetes folyószalag kis zuhatagokkal;
- **települések:** mind a 10 meglévő modell (falu, városka, város), sík vagy szintbe hozott helyen, a parthoz és folyóhoz vonzódva;
- **úthálózat** a terepen: emelkedők, bevágás, töltés, híd, szerpentin, alagút (ha a döntés igen). Az utak a meglévő `road-*` elemekből épülnek, a lejtőn a terephez hajlítva (4.3);
- **erdők és díszítések:** kis díszítések (`forest`, `tree-field`, `bush-field`, `lake`), nagy erdők (`forest-100/200`), a tájegység szerinti új díszítések (6.);
- **kezdőhelyek:** a 8 lehetséges kezdőhely (3 × 3-as rács, `homeSpacing`) jelölve, a garanciazónával, a kezdő pumpjackkel és raktárral;
- **építés-próba:** egy kattintás a terepen megmutatja, hogy oda építhető-e egy választott épület. Ha igen, hány szint földmunka kell, és mennyibe kerülne; ha nem, miért (víz, szikla, túl nagy szintkülönbség).

**Nézetek:**
- **3D-nézet:** a játék kamerájához hasonló, forgatható és nagyítható, a terep fölött maradó kamera, végtelen pályán bejárható (chunkonként generálva).
- **2D-térkép:** felülnézet több km-re, szintvonalakkal, vízzel, tájegységekkel, településekkel, utakkal, kezdőhelyekkel; kattintásra a 3D-nézet odaugrik.

**Hangolás:**
- csúszkák a fő paraméterekre: tenger aránya, hegyek magassága és gyakorisága, folyók sűrűsége és szélessége, tavak, erdősűrűség, az utak legnagyobb emelkedője;
- `MENTÉS` gomb, amely a beállítást a `src/gen/config.js`-be írja (fejlesztői szerveren).

**Mérések** egy panelen, az aktuális területre:
- tenger, szárazföld és tájegységek aránya;
- a leghosszabb folyó;
- az utak legnagyobb emelkedője;
- hidak és alagutak száma;
- egy chunk generálási ideje;
- képkockaidő.

**Önellenőrzés** (`npm run check` a studyban, 100 seedre). Ugyanazokat a szabályokat ellenőrzi, amelyeket később a játék `simulate` tesztje is:
- minden kezdőhely a garanciazónában van, 2, 4 és 8 játékosnál;
- semmi nem áll vízen vagy sziklán;
- minden folyószakasz a torkolat felé nem emelkedik;
- az utak emelkedője a határon belül van, és a hidak a víz vagy a völgy fölött vannak;
- két Node-futás bitre azonos szinteket és vízmaszkot ad.

### 3.3 Grafika és teljesítmény

- A tanulmány már a végleges megjelenítési módszert használja (7.), hogy a kinézet és a sebesség valós legyen.
- A cél: 1920×1080-on legalább 60 FPS egy átlagos gépen, és 30 FPS egy 4 GB RAM-os Chromebookon közepes látótávolsággal (a CrazyGames-terv miatt).

### 3.4 A tanulmány elfogadási feltételei (a projekt gazdája dönti el)

1. Tetszőleges seedre változatos, szép pálya: tenger, part, tó, folyó, völgy, hegyvonulat, dombvidék és síkság is előfordul néhány km-en belül; nincs feltűnő ismétlődés.
2. A folyók folytonosak, lefelé folynak, és tengerbe vagy tóba érnek.
3. A települések hihető helyen vannak (sík, part, völgy), az utak hihetően vezetnek: emelkedővel, szerpentinnel, híddal, és nem mennek át vízen vagy sziklán.
4. Minden, ami ma a pályán van (települések, utak, erdők, kis díszítések), megjelenik a terepen, a helyes magasságon, lebegés vagy beásódás nélkül.
5. A kezdőhelyek környéke építhető, és az építés-próba ésszerű földmunkát mutat.
6. Az önellenőrzés zöld, és a teljesítménycél teljesül.
7. A projekt gazdája a paramétereket jóváhagyta, a `config.js` rögzítve van.

**Ha a tanulmány nem fogadható el**, a 4. fejezet módszere módosul, és a tanulmány új változata készül. Éles bevezetés csak az elfogadott változatból lesz.

## 4. A terep modellje és a generálás

### 4.1 Szintezett sarokmagasság (döntés: 10/1)

- Minden cellasaroknak egész számú **szintje** van (javaslat: 1 szint = 1 m).
- Sík az a cella, amelynek a négy sarka azonos szintű. Két szomszédos sarok különbsége egy határ fölött szikla.
- A szimuláció csak egész szintekkel számol, ezért determinisztikus.
- A megjelenítés simít, így nem kockavilág lesz.
- **Elvetett változat:** folytonos, lebegőpontos magasságmező, mert az a determinizmust és az építési szabályokat bonyolítaná.

### 4.2 Rétegek: cellánként kiértékelhető zajfüggvények

A végtelen pálya miatt nincs egész térképes szimuláció; minden a seedtől és a koordinátától függ.

```text
kontinentalitás  (~20–40 km)  → tenger · part · szárazföld
hegyvidékiség    (~5–10 km)   → síkság · dombvidék · hegyvidék
domborzat        (oktávok; hegyvidéken gerinces zaj) → alapmagasság
folyóvölgy       (warpolt zaj nulla-szintvonala) → völgybe vágja a terepet; a meder szintje a kontinentalitásból,
                                                    így a torkolat felé lejt
tómedence        (medencezaj a síkságon) → a tó szintje alá süllyeszt
nedvesség        (~5 km)      → tájegység
szint = egészre kerekítve; a tenger szintje 0
```

- **Garanciazóna:** a lehetséges kezdőhelyek 3 × 3-as rácsa körül legalább 120 cellás sugárban szárazföld, víz és szikla nélkül, enyhe lejtőkkel. Mind a 9 pontra érvényes, nem függ a játékosok számától.
- **Tájegységek:**

  | Tájegység | Hol | Növényzet | Talaj |
  |---|---|---|---|
  | part | a víz mentén | parti kövek, nád | homok, kavics |
  | vizenyős | folyók és tavak mentén | nádas, bokros, kis tavak | sötét, mohás |
  | mező | síkság | vegyes, mezők | a mai fű |
  | erdővidék | nedves dombvidék | lombos és nagy erdők | sötétebb fű |
  | fenyves | magas dombok, hegyoldal | fenyőerdők | sötét, tűlevelű avar |
  | száraz puszta | száraz síkság | puszta bokrok | sárgás fű |
  | sziklás | meredek lejtők | sziklakibúvás, kőtömbök | kő |
  | havas | a legmagasabb szintek | – | hó |

- **A régi domb- és hegymodellek** a 2. pályaváltozatban kikerülnek, mert a domborzatot a terep adja. A régi mentésekben maradnak.

### 4.3 Utak, építés, települések a terepen

- **Utak:**
  - a meglévő `road-*` elemek a lejtőn **a terephez hajlítva** jelennek meg (a csúcsok függőleges eltolása a cella sarkainak szintje szerint); ehhez nem kell új modell;
  - egy cellán legfeljebb a maximális emelkedő (döntés: 10/3);
  - a bevágás és a töltés rézsűje eljárással készül;
  - az A* költségei: emelkedő, bevágás és töltés, híd, alagút; a szerpentin ebből magától adódik.
- **Építés lejtőn:** az épület alatti terület egy szintre kerül (döntés: 10/4). A földmunkának ára van, és a ghost előre mutatja. Szikla, víz és túl nagy szintkülönbség nem építhető. A támfal és a rézsű eljárással készül.
- **Települések:** sík vagy enyhe helyet keresnek, alattuk a terep puha átmenettel szintbe kerül. A part és a folyó vonzza őket.

## 5. Ami modell helyett eljárással (kódból) készül

Ezekhez nem kell Blender-modell; a tanulmányban készülnek, és innen kerülnek a játékba:
- **Terep:** terepháló chunkonként, LOD, tájegység-színek, kő, hó, rácsvonalak.
- **Víz:** tenger- és tófelület, lépcsőzetes folyószalag, zuhatag és vízesés (habos, áttetsző szalag), parti habcsík, hullámzó vízanyag.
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

### 6.1 Hidak és alagút

**M1. `road-bridge-span`: hídelem (egy cella)**
- Prompt: *„Készíts egy 5 × 5 m-es (egy cellás) közúti hídelemet a meglévő road-kit stílusában (`road-straight` szkript). Az aszfalt 4,4 m széles, a felezővonal és a szaggatás ritmusa ugyanaz (1,25 m-es szakaszok, 2,5 m-es ütem). Két oldalon 0,3 m magas betonszegély és egyszerű acélkorlát. A pálya alatt 0,8 m vastag vasbeton gerenda. Az elem S–N irányú; egymás után ismételve folytonos hidat ad. Az aszfalt teteje z = 0,3, mint a road-kitnél; a gerenda lefelé lóg (z −0,5-ig). Ne legyen talaj vagy rézsű rajta.”*
- Elfogadás: K1–K7, továbbá:
  - **M1-a:** egymás után ismételve és `road-straight`-tal folytatva nincs varrat; a felezővonal folytonos;
  - **M1-b:** 2000 háromszög alatt.

**M2. `road-bridge-pier`: hídpillér**
- Prompt: *„Készíts egy vasbeton hídpillért a `road-bridge-span` alá. Egy 1 m magas, ismételhető törzselem (1,2 × 3,5 m-es keresztmetszet, letört élekkel) és egy fejelem, amely a hídelem gerendáját tartja. A játék a törzset függőlegesen ismételi a völgy mélységéig (1–40 m). Külön objektum: `PierShaft` (1 m magas, z 0..1) és `PierCap` (a tetején). Alul egy kissé szélesebb talp, amely a talajba vagy a mederbe ér.”*
- Elfogadás: K1–K6, továbbá:
  - **M2-a:** a törzselem 40-szer ismételve sem mutat varratot;
  - **M2-b:** a fej pontosan a hídelem gerendája alá illeszkedik;
  - **M2-c:** 800 háromszög alatt.

**M3. `road-bridge-abutment`: hídfő**
- Prompt: *„Készíts egy 5 × 5 m-es hídfőt, amely a terepen futó utat (road-straight) köti össze a hídelemmel (road-bridge-span). Az út S felől a talajon érkezik, N felé a híd kezdődik. Betonfal a völgy felé, két szárnyfal a rézsű megtámasztására, a korlát kezdete. Az aszfalt teteje z = 0,3, a fal lefelé 3 m-ig nyúlik (a terep alá).”*
- Elfogadás: K1–K7, továbbá **M3-a:** a road-straight és a road-bridge-span közé téve mindkét oldalon varrat nélkül csatlakozik.

**M4. `road-tunnel-portal`: alagútszáj (ha a döntés igen, 10/3)**
- Prompt: *„Készíts egy közúti alagútszájat, 10 m széles és 8 m magas, félköríves bejárattal, egy sávpárra (4,4 m-es aszfalt). Kő- vagy betonborítás, homlokfal 2 m-rel a nyílás fölött, oldalt támfalszárnyak. A nyílás belseje 6 m mélyen sötét, a terepbe süllyed. Az aszfalt teteje z = 0,3, a bejárat S felé néz, és a road-straight folytatja.”*
- Elfogadás: K1–K7, továbbá:
  - **M4-a:** a terep oldalába illesztve a homlokfal mögött nem látszik rés;
  - **M4-b:** 3000 háromszög alatt.

### 6.2 Víz és part

**M5. `reeds`: nádas (15 × 15 m)**
- Prompt: *„Készíts egy 15 × 15 m-es nádas foltot a bush-field mintájára: sekély, sáros víz a közepén (z 0,22, áttetsző, mint a `lake`), körülötte sűrű nád- és sáscsomók (1,5–2,5 m), néhány gyékény, a szélén a terep színe. Szögletes low-poly, a csomók instance-szerűen ismételve. A folt szabálytalan, a szélei elvékonyodnak, hogy a parton egymás mellé téve se látszódjon négyzetesnek.”*
- Elfogadás: K1–K7, továbbá:
  - **M5-a:** négy példány egymás mellett, véletlen forgatással nem mutat négyzetes mintát;
  - **M5-b:** 6000 háromszög alatt.

**M6. `shore-rocks`: parti kövek (10 × 10 m)**
- Prompt: *„Készíts egy 10 × 10 m-es parti kőcsoportot: 6–10 különböző méretű, lekerekített, szögletes kőtömb (0,5–2,5 m), néhány félig vízbe merülve. A víz z 0,22-n van (nem a modell része). Alattuk kavics, a szélén a terep színe. Szürke és barnás kő, mohával a felső oldalakon.”*
- Elfogadás: K1–K7, továbbá **M6-a:** a víz síkja (z 0,22) a köveket hihetően metszi, nincs lebegő kő.

**M7. `jetty`: stég csónakkal (15 × 5 m)**
- Prompt: *„Készíts egy 15 m hosszú, 2 m széles fa stéget a partról a vízbe (a part felőli 3 m a talajon, a többi cölöpökön a víz fölött, z 0,22 fölött 0,6 m). Deszkák, cölöpök, a végén egy kikötött, 4 m-es evezős csónak. A talp 15 × 5 m (3 × 1 cella), a part a −Y felől van.”*
- Elfogadás: K1–K7, továbbá **M7-a:** a cölöpök a víz alá érnek, a csónak a vízen ül, nem lebeg.

**M8. `boat-small`: kis halászcsónak (mozgó dísz)**
- Prompt: *„Készíts egy 6 m-es motoros halászcsónakot (kabin, árboc, háló), low-poly, a vízvonal z = 0-n. A tavakon és folyókon lassan mozog; a hajtómű helyére füstjelölő nem kell. Az orra +Y felé.”*
- Elfogadás: K1–K5, továbbá:
  - **M8-a:** vízvonal pontosan z = 0;
  - **M8-b:** 1500 háromszög alatt.

**M9. `sailboat`: vitorlás (mozgó dísz)**
- Prompt: *„Készíts egy 10 m-es vitorlást, fehér hajótesttel, egy árboccal, felhúzott vitorlával. Low-poly; vízvonal z = 0, orra +Y.”*
- Elfogadás: K1–K5, továbbá **M9-a** (vízvonal z = 0) és **M9-b** (2000 háromszög alatt).

**M10. `cargo-ship`: teherhajó (mozgó dísz a tengeren)**
- Prompt: *„Készíts egy 90 m-es konténerhajót: hajótest, hátul felépítmény hídházzal és kéménnyel, a fedélzeten színes konténersorok. Low-poly, vízvonal z = 0, orra +Y. A kéményre füstjelölőt tegyél (`Smoke_Funnel_1`, a `spec/environment.md` szerinti extras-szal).”*
- Elfogadás: K1–K5, továbbá:
  - **M10-a:** vízvonal z = 0;
  - **M10-b:** a füstjelölő látható füstöt ad az `all-assets` lapon;
  - **M10-c:** 6000 háromszög alatt.

**M11. `lighthouse`: világítótorony (10 × 10 m)**
- Prompt: *„Készíts egy 25 m magas, fehér-piros csíkos világítótornyot sziklás alapon, 10 × 10 m-es talppal (a talp széle a terep színe, a közepe szikla). Lámpaház üvegezéssel és erkéllyel, mellette egy kis őrház. A lámpaház fényforrása külön objektum (`Beacon_Light`), hogy a játék éjjel forgó fényt adhasson neki.”*
- Elfogadás: K1–K7, továbbá:
  - **M11-a:** a `Beacon_Light` megvan;
  - **M11-b:** 4000 háromszög alatt.

### 6.3 Terep és növényzet

**M12. `rock-outcrop-a` és `rock-outcrop-b`: sziklakibúvás (20 × 20 m)**
- Prompt: *„Készíts két változatot egy 20 × 20 m-es sziklakibúvásra meredek hegyoldalra: réteges, szögletes sziklatömbök, 3–8 m magasak, törmelékkel a lábuknál, néhány csenevész fenyővel. Az a változat egy tömb, a b két-három kisebb. A talp széle a terep színe, és lejtőn is jól ül: az alsó 1,5 m a talaj alá nyúlik, hogy a lejtőn ne legyen rés.”*
- Elfogadás: K1–K7, továbbá **M12-a:** 20%-os lejtőre téve sincs rés a talp alatt.

**M13. `boulder-cluster`: kőtömbcsoport (10 × 10 m)**
- Prompt: *„Emeld ki önálló modellé a hegyek lábánál lévő kőtömbcsoportokat (`mountain-1000-a` szkriptje): 10 × 10 m, 4–7 tömb, mohával. Az alsó 1 m a talaj alá nyúlik.”*
- Elfogadás: K1–K7, továbbá **M13-a:** a megjelenés egyezik a hegymodellek köveivel.

**M14. `forest-conifer`: fenyves (15 × 15 m)**
- Prompt: *„Készítsd el a `forest` modell fenyves változatát: ugyanaz a 15 × 15 m-es talp, de sűrű lucfenyő és erdeifenyő, tűlevelű avar, kevés aljnövényzet, néhány szikla. A színek a hegyvidék sötétebb árnyalatai.”*
- Elfogadás: K1–K7, továbbá **M14-a:** a `forest` mellett, véletlen forgatással nincs feltűnő határ.

**M15. `forest-conifer-100`: nagy fenyőerdő (100 × 100 m)**
- Prompt: *„Készítsd el a `forest-100` fenyves változatát a fenti fenyő- és avarstílusban, ösvénnyel és egy-két tisztással.”*
- Elfogadás: K1–K7, továbbá **M15-a:** a háromszögszám a `forest-100`-é körül van, legfeljebb +20%.

**M16. `steppe-field`: puszta (15 × 15 m)**
- Prompt: *„Készíts egy 15 × 15 m-es száraz pusztai foltot a `bush-field` mintájára: sárgás, ritkás fű, alacsony tüskés bokrok, egy-két magányos fa (vadkörte), néhány kő. A színek a sárgás pusztai fű árnyalatai.”*
- Elfogadás: K1–K7.

### 6.4 Prioritás

A tanulmány a helyettesítő dobozokkal is értékelhető (3.1). A javasolt sorrend:
- elsőként **M1–M3** (hidak), mert az úthálózat nélkülük nem hihető;
- utána **M12–M14** (táj);
- végül **M5–M11** (víz és part), **M15–M16** és **M4** (alagút).

## 7. 2. lépés: megjelenítés az éles játékban (a tanulmány jóváhagyása után)

A tanulmány megjelenítő kódja (terepháló, víz, rézsű, útelemek hajlítása) átkerül a `game/src/world/` alá:
- **Terepháló:** a mai vízszintes talajsík helyett, LOD-dal; a ködhöz és a hóhoz (`Atmosphere.js`, `snow.js`) igazítva.
- **Kamera és kijelölés:** a kamera a terepet követi (`CameraRig.js`), a kijelölés a terepet metszi.
- **Elemek magassága:** minden épület, díszítés, jármű és forgalmi elem a terep magasságán áll; a járművek követik az emelkedőt.

## 8. 3. lépés: szimuláció, mentések, többjátékos mód (a tanulmány jóváhagyása után)

- **`Terrain` réteg** a `game/src/sim/` alatt, a tanulmány generátorából:
  - `levelAt`, `cellSlope`, `waterAt`, `biomeAt`;
  - a szintbe hozott területek (épületek, utak) a mentés részei.
- A `canPlace` a vizet és a sziklát tiltja, a lejtőre az alapozás árát számolja.
- **Pályaváltozat:** a `mapVersion: 2` mező a mentésben és a szobaadatban. A régi mentések (mező nélkül) a mai, sík generátorral töltődnek be, változatlanul.
- **Tesztek:**
  - `npm run determinism`: a szintek és a vízmaszk Node-ban és böngészőben azonos;
  - `npm run simulate`: a tanulmány önellenőrzésének szabályai (3.2);
  - `npm run nettest` a többjátékos módhoz.
- **A spec átírása:** `spec/buildings-and-tech-tree.md#pálya` és a kapcsolódó részek.

## 9. Ütemezés

| Lépés | Tartalom | Igény |
|---|---|---|
| **1. Tanulmány** | `study/terrain-gen/`: generátor, 3D- és 2D-nézet, hangolás, mérések, önellenőrzés, helyettesítő dobozok | L (2–3 hét) |
| 1b. Modellek | M1–M16, a 6.4 sorrendjében, a tanulmányba illesztve | L (párhuzamosan) |
| **Döntési pont** | **a projekt gazdája elfogadja a tanulmányt (3.4)**; e nélkül nincs tovább | – |
| 2. Megjelenítés a játékban | terepháló, víz, kamera, kijelölés, elemek a terepen (7.) | L |
| 3. Szimuláció | `Terrain` réteg, építés lejtőn, utak, települések, `mapVersion`, tesztek (8.) | L |
| 4. Befejezés | spec, teljesítménymérés Chromebook-szinten, régi mentések próbája | M |

## 10. A projekt gazdájának döntései

Ezek a tanulmányban kipróbálhatók, és a jóváhagyáskor rögzülnek.
1. **Terepmodell:** szintezett sarokmagasság (javasolt) vagy folytonos magasságmező; egy szint magassága (javaslat: 1 m).
2. **A víz aránya és léptéke:** mennyi tenger (javaslat: 15–25%), milyen gyakori nagy tó és folyó.
3. **Utak:** a legnagyobb emelkedő (10% vagy 20%); legyen-e alagút (M4).
4. **Alapozás:** melyik szintre hozza a talajt, mennyibe kerül a földmunka, és mekkora szintkülönbségnél tilos építeni.
5. **Régi mentések:** megtartják a sík pályát (javasolt), vagy nem tölthetők be többé.
6. **Játékmenet a terepen és a vízen (később, javaslat):** vízerőmű, tengeri szélerőmű, szélturbina jobb hozama a gerinceken, vízhűtés, vízszennyezés. Külön specifikáció kell hozzá, a tech tree-t a `tech-tree-economy-auditor` skill szerint kell egyeztetni.
