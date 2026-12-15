# Gazdasági motor: vizsgálat és javaslatok (2026-12-06)

**Kérdés:** tükrözi-e a játék gazdasága azt a dilemmát, hogy a zöld technológia drágább és kevésbé hatékony a fosszilisnál, mégis szükséges? Hogyan lesz a játék egyszerre élvezetes, oktató és elgondolkodtató?

**Módszer:** a mérések a játék saját szabálymotorján futnak (`game/src/sim/simulation.js`), a `game/scripts/economy.js` szkripttel (`npm run economy`, részenként: `-- units`, `-- budget`, `-- bots 240`). Három rész:

1. épületenkénti gazdaságosság teljes üzemben (az alapanyagot és az energiát eladási áron számolva, mert ennyit érne eladva);
2. szén-költségvetés: a 20%-os halálos szint fix, 1248 pontos keret, a pontszám soha nem csökken;
3. automata játékosok (botok) 2–6 óra játékidőn, rögzített seeddel.

A botok egyszerű szabályokat követnek, ezért **irányt mutatnak, nem optimális játékot**. A fő következtetések az 1–2. rész analitikus számain alapulnak; a botok ezeket szemléltetik.

## Összefoglaló

| # | Megállapítás | Súly |
|---|---|---|
| 1 | Az alapdilemma számokban megvan: a fosszilis kitermelés kb. 2,5× gyorsabban sokszorozza a pénzt, a zöld energiakapacitás 1,4–2,6× drágább | ✅ jó |
| 2 | A fosszilis **energia** (szénerőmű) csapda: rosszabb üzlet, mint a napenergia; az okos játékos napenergiával hajtja az olajkutakat | közepes |
| 3 | A játék valójában **szén-költségvetési** játék (1248 pont), de ez láthatatlan: nincs előrejelzés | nagy, könnyű javítani |
| 4 | A gáztisztítók túl erősek, és tudományosan félrevezetők: velük a fosszilis ipar gyakorlatilag korlátlan | nagy |
| 5 | Végtelen piac → korlátlan exponenciális növekedés; kb. 2 óra után a pénz értelmét veszti, az átállás után nincs cél | nagy |
| 6 | A késői átállás tehetetlensége (lock-in) megvan és tanulságos, de a játékos nem látja előre | közepes |
| 7 | Az atomenergia nem valódi opció: túl drága, túl lassan térül meg; a hulladék díja jelképes | közepes |
| 8 | A kezdés elakadhat (soft-lock), ha a játékos előbb vesz fogyasztót, mint energiát | kicsi |

## 1. Az alapdilemma számokban

**Megtérülés, ha az épület energiáját a vele együtt megvett napelempark adja** (minden bevételt visszaforgatva; `npm run economy -- units`):

| Épület | Befektetés $ | Nettó $/perc | Duplázódás (perc) | CO₂/perc |
|---|---:|---:|---:|---:|
| Pumpjack | 850 | 96 | **6** | 3 |
| Szénbánya | 833 | 80 | 7 | 3 |
| Olajfúrótorony | 5 000 | 480 | 7 | 5 |
| Finomító | 5 133 | 390 | 9 | 9 |
| Hőerőmű | 4 100 | 280 | 10 | 10 |
| Napelempark | 1 000 | 45 | **15** | – |
| Szélerőmű | 900 | 36 | 17 | – |
| Napelemfarm | 2 900 | 90 | 22 | – |
| Szénerőmű (erőmű) | 1 500 | 40 | 26 | 6 |
| Atomerőmű | 28 000 | 370 | 52 | 0,2 |

**Energiakapacitás ára** (1 energia/perc nettó kapacitás építési ára, tüzelőanyag-lánccal együtt):

| Lánc | $ / (energia/perc) | CO₂ / 100 energia |
|---|---:|---:|
| Hőerőmű + 4 szénbánya | **28,9** | 12,2 |
| Szénerőmű + 1 szénbánya | 48,6 | 25,7 |
| Napelempark / napelemfarm | 66,7 | 0 |
| Szélerőmű | 75,0 | 0 |
| Atomlánc (bánya + dúsító + erőmű) | 204,7 | 3,1 |

→ A felvetés („a zöld drágább és kevésbé hatékony”) **igaz a modellben**: a zöld energia 1,4–2,6× drágább kapacitásra vetítve, és a zöld épületek 2,5× lassabban térülnek meg, mint a fosszilis kitermelés.

## 2. A fosszilis energia csapda

A szénerőmű 10 szenet éget el, ami eladva 80 $ lenne, és 40 energiát ad (120 $). Nettó 40 $/perc 6 CO₂-ért: **6,7 $ egy CO₂-pontra, ez a legrosszabb a játékban**, és lassabban térül meg (26 perc), mint a napelempark (15 perc). A racionális játékos ezért nem fosszilis energiát épít, hanem **napenergiával hajtott olajkitermelést**. A valódi döntés tehát nem „szén vagy nap az áramhoz”, hanem „kitermelek-e szennyező nyersanyagot”. Ez önmagában rendben van, de a „nagyobb szénerőmű – gyorsan sok energia” dilemma (`spec/game-dilemma.md`) így nem érvényesül: a szénerőmű csak akkor kell, ha a játékosnak nincs pénze napelemre.

## 3. Szén-költségvetés: a játék rejtett lényege

A CO₂-pontszám soha nem csökken, 20% = **1248 pont**. Minden szennyező épületnek van egy „ára pontban”: ennyi pénzt hoz egy kibocsátott CO₂-pontért (`npm run economy -- budget`):

| Szennyező | CO₂/perc | Egyedül ennyi perc a 20%-ig | $ / CO₂-pont | Nedves tisztítóval |
|---|---:|---:|---:|---:|
| Olajfúrótorony | 5 | 250 | 87 | 399 |
| Gázfúrótorony | 2 | 624 | 45 | 135 |
| Finomító | 9 | 139 | 37 | 163 |
| Pumpjack | 3 | 416 | 29 | 85 |
| Hőerőmű | 10 | 125 | 28 | 122 |
| Szénbánya | 3 | 416 | 22 | 48 |
| Gyár | 7 | 178 | 19 | 67 |
| Szénerőmű | 6 | 208 | 6,7 | 3,3 |

Ez pontosan a valós **szén-költségvetés** fogalma: a felmelegedés a kumulált kibocsátással arányos, ezért a még kibocsátható CO₂ teljes mennyisége véges. Az IPCC AR6 szerint 2020-tól kb. 500 Gt CO₂ fér bele, ha 50% eséllyel 1,5 °C alatt akarunk maradni ([IPCC AR6 WG3 SPM](https://www.ipcc.ch/report/ar6/wg3/chapter/summary-for-policymakers/)). A játékos így azt tanulja meg, hogy a kérdés nem az, hogy szennyez-e, hanem hogy mire költi el a véges keretet. Ez erős oktatási lehetőség, de **ma láthatatlan**: a HUD csak egy százalékot mutat, és nincs előrejelzés, pedig a spec kéri („A játék jelezze előre, ha egy döntés … nagyobb kibocsátási értékhez vezethet”).

## 4. A gáztisztítók túl erősek és félrevezetők

- Egy nedves tisztító 4–5×-ösére emeli a „$ / CO₂-pont” értéket (olajfúrótorony: 87 → 399 $/pont). Két tisztítóval (−90%) egy olajfúrótorony 0,5 CO₂/perc mellett 41 óráig működhetne a keretből. A „fosszilis + szűrő” így gyakorlatilag fenntartható, és **felülírja a dilemmát**.
- A valóságban a füstgáz-kéntelenítő (scrubber) a kén-dioxidot távolítja el, nem a CO₂-t; a mészköves eljárás ráadásul kibocsát egy kevés CO₂-t is ([EPA: Flue Gas Desulfurization fact sheet](https://www.epa.gov/sites/default/files/2020-08/documents/ffdg.pdf), [Wikipedia: Flue-gas desulfurization](https://Www.wikipedia.org/wiki/Flue-gas_desulfurization), [Thunder Said Energy](https://thundersaidenergy.com/downloads/flue-gas-desulfurization-costs-of-so2-scrubbers/)). A CO₂ leválasztása (CCS) külön, drága technológia, nagy energiaigénnyel. A mostani modell azt sugallja, hogy „a szűrő megoldja a klímaproblémát”.

## 5. Végtelen piac, üres késő játék

- Az eladásnak nincs keresleti korlátja, és az energia is korlátlanul eladható 3 $-ért. A napelempark 15 perc alatt térül meg, ezért a tiszta gazdaság exponenciálisan nő. A csak tiszta energiát építő bot 6 óra alatt **2 365 épületet** és 2,1 millió $ eladást ért el, és nem ütközött korlátba.
- Kb. 1,5–2 óra után a pénz elveszti a jelentőségét; az átállás után nincs fenyegetés és nincs cél (győzelmi feltétel sincs). A játék „megoldottá” válik, mielőtt elgondolkodtatna.

## 6. Tehetetlenség: a késői átállás végzetes

| Bot (6 óra) | Eredmény |
|---|---|
| Fosszilis mohó | 114. percben vége (CO₂ 20%), utolsó kibocsátás 205/perc |
| Átállás 8%-nál (108. perc) | túléli, CO₂ 10,3%-on megáll, **4,46 millió $** eladás — a legjobb eredmény |
| Átállás 14%-nál (112. perc) | 116. percben vége: átállás közben a meglévő szennyezők tovább kibocsátottak |
| Csak tiszta (a kezdő pumpjacket lebontva) | 0% CO₂, 2,14 millió $ (feleannyi, mint az időben átálló) |

Ez a legérdekesebb lelet, mert valós tanulság: a fosszilis „indítórakéta” gyorsabb fejlődést ad, de csak akkor éri meg, ha **időben** váltunk. Ha túl későn, a már megépült kibocsátó flotta (lock-in, „committed emissions”) átbillent a határon. Ehhez azonban látni kellene, hogy a jelenlegi kibocsátással hány nap van hátra.

## 7. Az atomenergia nem valódi opció

A teljes lánc 34 800 $, 170 nettó energiát ad, a megtérülés 52–76 perc. A botok közül egy sem jutott el odáig a CO₂-keret kimerülése előtt. A kiégett fűtőelem elszállítása 10 $/perc, ami a 370 $/perces atomerőműhöz képest jelképes; a hulladékdilemma így nem érvényesül.

## 8. Kezdés és beragadás

- Egy szénbányás nyitásnál a szénerőmű az 5–7. percben megvehető, ez rendben van.
- Ha a játékos az energia előtt több fogyasztót vesz (például két szénbányát), a 150 tárolt energia percek alatt elfogy, minden leáll, és a bontás visszatérítése sem elég egy szélerőműre: **beragad**.
- A `SELL ALL` a tárolt kezdőenergiát is eladja az 5 perces tartalékig, ami gyorsítja a kifogyást.

## A valóság és a premissza

A „zöld drágább” állítás ma már csak részben igaz. Az IRENA szerint a nagyerőművi napelemes áram ára (LCOE) **2010 és 2023 között 90%-kal csökkent**, és 2023-ban 56%-kal olcsóbb volt a fosszilis alternatívák átlagánál; 2010-ben még 414%-kal drágább volt ([IRENA: Renewable Power Generation Costs in 2023](https://www.irena.org/Publications/2024/Sep/Renewable-Power-Generation-Costs-in-2023), [pv-tech összefoglaló](https://www.pv-tech.org/irena-solar-lcoe-falls-12-year-on-year-90-since-2010)). A zöld energia mai valós hátrányai: a nagy kezdeti beruházás, az időjárásfüggés és a tárolás költsége. A játék mostani premisszája a 2010 körüli helyzetet írja le. Ebből jó tanítási lehetőség lesz, ha a zöld technológia a játék során olcsóbbá válik (lásd J4).

## Javaslatok

Rangsor: hatás / ráfordítás. A számok **javaslatok**, játékteszttel hangolandók. Mindegyik ellenőrizhető az `npm run economy` futtatásával.

| # | Javaslat | Mit old meg | Ráfordítás |
|---|---|---|---|
| **J1** | **Látható szén-költségvetés.** A HUD-on a CO₂ mellett: „keret: 1248 pontból X maradt · a mostani ütemben N nap a 20%-ig”. A lerakási sáv előre mutatja: „+5 CO₂/perc → a 20% N napról M napra jön közelebb”. Útmutató-fejezet az IPCC-keretről. | 3, 6 (és a spec előrejelzési igénye) | kicsi |
| **J2** | **Telítődő piac.** A termékár az elmúlt 5 nap eladott mennyiségével csökken (pl. ár × 1 / (1 + eladott / K), K termékenként), és idővel visszaáll. Az energia ára is. | 5; a diverzifikáció számít, a fosszilis termékek magas ára véges | közepes |
| **J3** | **Cél és győzelem: „nettó nulla”.** Győzelem, ha a kibocsátás N napig 0/perc, miközben a bevétel legalább X $/perc. Pontszám: napok, CO₂%, bevétel. Opcionálisan forgatókönyv-határidővel (pl. 60. nap). | 5, 6; a játéknak íve lesz: fosszilis indulás → időben váltás → győzelem | közepes |
| **J4** | **Tanulási görbe a zöldnek (Wright-törvény).** Minden megépített szél- és naperőmű 6–8%-kal csökkenti a következő árát (legfeljebb −50%-ig). A zöld drágán indul és olcsóbbá válik, mint a valóságban. | 1 (a premissza dinamikussá válik), oktatás | kicsi |
| **J5** | **Gáztisztító átdolgozása.** A CO₂-t csak kevéssé csökkenti (száraz −15%, nedves −30%), a szmogot (ködöt) erősen. Opcionálisan külön, drága „CO₂-leválasztó”: nagy energiaigény, legfeljebb −60%. | 4, tudományos pontosság | kicsi (számok, szöveg) |
| **J6** | **Emelkedő szén-díj.** A szennyezők CO₂-pontonként fizetnek, a díj naponta nő (pl. 0 $-ról +0,5 $/pont naponta). Fokozatos nyomás a hirtelen „szakadék” előtt. | 5, 6 | kicsi-közepes |
| **J7** | **A fosszilis energia legyen értelmes korai opció.** Pl. a szénerőmű 10 helyett 6 szenet kér, vagy 40 helyett 60 energiát ad, hogy a „gyors, olcsó, piszkos áram” valódi kísértés legyen. | 2 | kicsi |
| **J8** | **Atomenergia hangolása.** Olcsóbb lánc (pl. dúsító 10 000 → 6 000, erőmű 20 000 → 12 000), és érezhető hulladékköltség (pl. 40–60 $/db). | 7 | kicsi |
| **J9** | **Biztonságos kezdés.** Figyelmeztetés, ha az energia N percen belül elfogy; a `SELL ALL` ne adja el a tárolt energiát a tartalék alá, vagy az energia tartaléka alapból 15 perc legyen. | 8 | kicsi |
| J10 | *Későbbre:* időjárásfüggő zöld energia (a nap csak nappal, a szél az időjárással változik) és akkumulátoros tárolás új technológiaként (modell kell hozzá). | 1 (a valós hátrány: megbízhatóság, nem ár) | nagy |

**Javasolt első csomag:** J1 + J4 + J5 + J9 (kicsi ráfordítás, a dilemma látható és tudományosan pontosabb lesz), utána J2 + J3 (a játék íve és a késő játék).

## Döntések (2026-12-06) és megvalósítás

A projekt gazdája **J3 és J9 kivételével minden javaslatot elfogadott**, a következő pontosításokkal:

| Kérdés | Döntés | Megvalósítás |
|---|---|---|
| Győzelmi feltétel (J3) | **nincs** | – |
| Biztonságos kezdés (J9) | nem kell | – |
| Gáztisztító (J5) | **CO₂-csökkentő marad** | gyengébben: nedves −40%, száraz −20% CO₂; a szmog (köd, füst) −80% / −50%; **hatósugár 3 mező** (korábban 1). A külön CO₂-leválasztó épület nem készült (modell kellene hozzá). |
| Zöld árcsökkenés (J4) | **„idővel”** olcsóbb | idővel (−1,5%/játéknap, a világ tanul) **és** tapasztalattal (−0,5%/megépített tiszta erőmű), legfeljebb a listaár 50%-áig (eredetileg −1% / −3% / 40%; hangolva, lásd lent) |
| Piaci telítődés (J2) | **kell** | ár = alapár / (1 + eladott / K), K = 30 000 $ / alapár (eredetileg 12 000), az **energiánál ennek 0,6-szerese**; az eladás bevétele az ár integrálja; 4 perces (2 napos) felezési idővel áll vissza |
| J1 | elfogadva | HUD: „N nap a 20%-ig”; lerakási sáv: CO₂-előrejelzés; MARKET: megmaradt szén-keret |
| J6 | elfogadva, később finomítva | szén-díj **0,25 $/pont/nap, legfeljebb 20 $/pont** (eredetileg 0,5 / 40, majd 0,15 / 12); csak a meglévő pénzből |
| J7 | elfogadva | a szénerőmű 6 szenet kér (10 helyett) |
| J8 | elfogadva | dúsító 4 000 $, atomerőmű 8 000 $, uránbánya 3 200 $ (feloldás: 1 200 / 2 500 / 5 000 $); a kiégett fűtőelem elszállítása **30 $/db**; az atomerőmű 240 energiát ad, az uránbánya 1,5 CO₂/perc |
| J10 | **módosítva** | esőben a szélerőmű, hótakaró alatt a napelem nem termel (akkumulátor nincs); HUD-on időjárás és előrejelzés |
| Új | elfogadva | épületre kattintva a termelés ki- és bekapcsolható |

Az állandók a `game/src/config/balance.js`-ben vannak (`carbonFee*`, `market*`, `green*`), a szabályok a `game/src/sim/simulation.js`-ben, a szabályellenőrzések a `game/scripts/simulate.js` 9c. szakaszában.

### Utómérés az elfogadott változások után (`npm run economy`, 2026-12-06, az első reform értékeivel)

| Mérőszám | Előtte | Utána | Jelentés |
|---|---:|---:|---|
| Szénerőmű megtérülése / hozama | 26 perc, 2,7%/perc | 21 perc, **4,8%/perc** | a napelemparkkal (4,5%/perc) egyenrangú kísértés (J7) |
| Szénerőmű $ / CO₂-pont | 6,7 | 12 | már nem a legrosszabb üzlet |
| Olajfúrótorony + nedves tisztító, $ / CO₂-pont | 399 | **133** | a „fosszilis + szűrő” már nem írja felül a dilemmát (J5) |
| Atomlánc ára, $ / (energia/perc) | 204,7 | 134,1 | elérhetőbb, de továbbra is a legdrágább (J8) |
| Csak tiszta bot, eladás 240 percig | 1,08 millió $ | **0,28 millió $** | a telítődő piac megfékezi a korlátlan növekedést (J2) |
| Csak tiszta bot, épületek 240 percnél | 1 198 | 758 | |

**Korlát:** a fosszilis botok az új szabályokkal a nyitásnál ragadnak (a pénzüket azonnal szélerőműre költik, a szénlánc ára sosem gyűlik össze), ezért a stratégiák összehasonlítását az utómérés nem adja vissza. Ehhez okosabb botok kellenének (pl. célzott megtakarítás, a telített piac kerülése). Az analitikus táblák (1–2. rész) érvényesek, de a piaci telítődést és a szén-díjat nem tartalmazzák, mert ezek a játék menetétől függenek.

### Hangolás és stratégiai szimulációk (2026-12-06, később)

A reform után a játékos azt jelezte, hogy a pénz túl gyorsan fogy. A részletes mérés és a botok eredményei: [economy-strategies.md](./economy-strategies.md). Összefoglaló:

**1. A fő ok a szén-díj volt.** 0,5 $/pont/nap mellett egy erős fosszilis bázis (kb. 52 pont/perc) a 40. napon ~1 040 $/perc díjat fizetett, ami a bevételét elvitte. A régi értékekkel még a túlélő botok pénze is nulla körül ragadt (pl. csak tiszta bot: 614 ezer $ eladás, 1 808 $ maradt).

**2. Elfogadott értékek (`balance.js`, `buildings.js`, `products.js`):**

| Szabály | Első reform | Most |
|---|---|---|
| Szén-díj | 0,5 $/pont/nap, max 40 | **0,25 $/pont/nap, max 20** |
| Piaci mélység / energia szorzó | 12 000 / 1,0 | **30 000 / 0,6** |
| Zöld ár naponta / épületenként / alsó korlát | 1% / 3% / 40% | **1,5% / 0,5% / 50%** |
| Gáztisztító hatósugara | 1 mező | **3 mező** |
| Szél / napelempark / napelemfarm termelés | 12 / 15 / 30 | **10 / 12 / 26** |
| Szén / olaj / gáz ára | 8 / 12 / 9 | **10 / 15 / 11** |
| Atomerőmű termelés, uránbánya CO₂ | 200, 4 | **240, 1,5** |
| Uránérc / reaktorfűtőanyag ára | 10 / 220 | **14 / 450** |
| Kiégett fűtőelem elszállítása | 50 $ | **30 $** |

**3. Mérőszámok az új értékekkel (analitikus, `npm run economy -- units`):**

| Mérőszám | Első reform után | Most | Jelentés |
|---|---:|---:|---|
| Atomlánc ára, $ / (energia/perc) | 134,1 | **72,4** | olcsóbb, mint a szélerőmű (90) és a napelempark (83), a napelemfarm (77) közelében |
| Atomlánc CO₂ 100 energiára | – | **1,3 pont** | a szénerőműé 25,7 |
| Szénerőmű + bánya, $ / (energia/perc) | – | 48,6 | olcsóbb, de 25,7 pont/100 energia |
| Olajkút / szénbánya megtérülés | – | 6 perc | a fosszilis nyitás továbbra is a leggyorsabb |
| Szél / napelempark megtérülés | – | 30 / 28 perc | |

**4. Botok eredményei (360 perc, seed 7):**

| Stratégia | Eladva $ | Érték $ | CO₂ % | Megjegyzés |
|---|---:|---:|---:|---|
| Fosszilis, átállás tiszta energiára 8%-nál (J) | 824 749 | 405 261 | 8,6 | fenntartható |
| Teljes zöld, pumpjack lerombolva (L) | 665 328 | 333 714 | 0 | J-nél 19% kevesebb bevétel |
| Csak tiszta + kezdő pumpjack (F) | 834 137 | 411 623 | 17,3 | a 416. percben véget ér |
| Fosszilis mohóság (A) | 669 708 | 327 145 | 17,3 | a CO₂ miatt véget ér |

**5. Megállapítások:**
- A korai átállás (J) 24%-kal több bevételt ad, mint a teljes zöld (L), és fenntartható marad.
- A pusztán energiát eladó stratégiák ugyanahhoz a piaci plafonhoz (~5 200 $/perc termékenként) érnek, ezért 150 perc után a bevételük alig különbözik; a különbség az, mikor érik el a plafont és hány külön terméket adnak el.
- A gáztisztító hatósugarának 3 mezőre emelése a botoknál alig számít (kb. 2 perccel hosszabb élet sűrű telepen), mert a nedves tisztító csak −40% CO₂.
- **Nem bizonyított:** az atomlánc bevételi előnye, mert a botjaim nem játsszák jól (CO₂-ba halnak, vagy a spórolás megállítja őket). A javulás számolással igazolt, a mérés okosabb botot igényel.

**6. Raktárszennyezés (2026-12-07):** a kis raktár 1, a nagy 2 CO₂-pontot ad percenként. A pumpjacket megtartó stratégiák ~312 perc alatt elérik a 20%-ot (korábban ~416), a valóban zöldek (pumpjack lerombolva) túlélnek (5,8% CO₂ 360 percnél). A korai átállás (J) 17%-kal több bevételt ad, mint a teljes zöld (L). Részletek: [economy-strategies.md](./economy-strategies.md).

**7. Egyéb szabályjavítások ugyanebből a körből:** raktár lerombolásakor a kapacitáson felüli készlet arányosan elvész (a kiégett fűtőelem kivétel); a talaj rácsa mindig páros számú cellából áll, így nem csúszik el fél cellával az épületekhez képest.

## Reprodukálás

```
cd game
npm run economy -- units     # 1. rész: épületenként, energiaköltség, megtérülés
npm run economy -- budget    # 2. rész: szén-költségvetés
npm run economy -- bots 240  # 3. rész: botok 240 percig (kb. 4 perc futás)
npm run economy -- strategies 360   # 4. rész: stratégiák (FEE=, DEPTH=, GREEN=, ONLY= környezeti változókkal hangolható)
```
