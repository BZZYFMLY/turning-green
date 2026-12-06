# Stratégiai szimulációk a módosított gazdaságra

Mérés: `cd game && npm run economy -- strategies 360` (a script a `game/scripts/economy.js` 4. része). Fix seed (7), 360 perc = 180 játéknap. A botok egyszerűek és determinisztikusak, tendenciákat mutatnak, nem optimális játékot. Minden bot 10 játékmásodpercenként dönt.

**Új értékek:** szén-díj 0,15 $/pont/nap (max 12), `marketDepth` 30000, gáztisztító hatósugara 3 mező (`scrubRange`, korábban 1). **Összehasonlítás:** a reform első értékeivel (0,5 / 40, 12000), futtatás: `FEE=0.5,40 DEPTH=12000 npm run economy -- strategies 360`.

Az „okos eladás" (`smartSell`) csak akkor ad el egy terméket, ha az ára még legalább 75%-on van, vagy a raktár 85%-nál tele van.

## Eredmények (360 perc, vagy a játék vége)

| Stratégia | Új értékek: vége | pénz $ | eladva $ | CO₂ % | Régi értékek: vége | pénz $ | eladva $ |
|---|---:|---:|---:|---:|---:|---:|---:|
| A. fosszilis mohóság, mindent azonnal elad | 85. perc, vége | 1 105 | 121 638 | 20,2 | túlél | 250 | 524 753 |
| B. fosszilis, csak egészséges piacon ad el | 82. perc, vége | 1 303 | 106 165 | 20,2 | 87. perc, vége | 551 | 68 628 |
| C. fosszilis, veszteséges szennyezők kikapcsolva | 82. perc, vége | 1 303 | 106 165 | 20,2 | 93. perc, vége | 157 | 77 836 |
| D. fosszilis + száraz tisztítók | 83. perc, vége | 1 077 | 110 832 | 20,2 | 87. perc, vége | 0 | 71 626 |
| M. fosszilis, 12 mezős épülettávolság, 1 nedves tisztító/szennyező | 83. perc, vége | 903 | 115 618 | 20,2 | – | – | – |
| N. fosszilis, 5 mezős sűrű telep, a tisztítók több épületet fednek | 84. perc, vége | 1 914 | 115 273 | 20,0 | – | – | – |
| O. fosszilis, 5 mezős sűrű telep, tisztító nélkül | 82. perc, vége | 4 553 | 112 042 | 20,1 | – | – | – |
| E. fosszilis, kilépés, ha a díj a bevétel 25%-a | 82. perc, vége | 1 303 | 106 165 | 20,2 | túlél | 2 127 | 611 581 |
| F. csak tiszta, szél + nap vegyesen | túlél | 375 418 | 1 368 472 | 17,3 | túlél | 1 808 | 614 145 |
| G. tiszta + raktárpuffer | túlél | 346 013 | 1 324 511 | 17,3 | túlél | 1 594 | 604 476 |
| J. fosszilis, átállás tisztára 8% CO₂-nál | túlél | 162 450 | 1 390 633 | 9,1 | túlél | 2 436 | 608 979 |
| K. fosszilis, átállás tisztára 14% CO₂-nál | túlél | 158 031 | 1 379 046 | 17,7 | túlél | 2 409 | 611 518 |
| L. csak tiszta, a kezdő pumpjack lerombolva | túlél | 266 079 | 1 126 501 | 0,0 | túlél | 9 270 | 520 843 |
| H. hibrid (tiszta energia + olaj/gáz) | 74. perc, vége | 1 119 | 103 051 | 20,1 | 90. perc, vége | 814 | 81 933 |
| I. atom | 88. perc, vége | 6 113 | 131 680 | 20,1 | 91. perc, vége | 7 737 | 80 355 |

## A 3 mezős tisztító hatósugár hatása

A hatósugár 1-ről 3 mezőre nőtt, a tisztító így egy sűrű telepen több szennyezőt is lefed. A szimulációban ennek a hatása **kicsi**: a fosszilis botok sűrű telepen tisztítóval (N) 84. percig, tisztító nélkül (O) 82. percig jutnak, vagyis a tisztító kb. 2 percet nyer, a CO₂-keretet pedig nem oldja meg. Okok:

- a nedves tisztító CO₂-t csak 40%-kal csökkent, így a bot gyors növekedése (kb. 150 épület 80 perc alatt) így is elviszi a keretet;
- a botok a tisztítóra csak a pénz bizonyos küszöbe fölött költenek, és körönként legfeljebb egyet építenek, így a telepnek csak egy része lesz tisztítva;
- a 12 mezős (M) elrendezésben a hatósugár nem számít, mert nincs épület 3 mezőn belül (ezért M ≈ D).

Emberi játékosnak a sűrű telep + tisztító sokat segíthet (egy tisztító 3 mezőn belül akár 4–6 épületet is lefed), de ezt a botok nem használják ki jól. Ezt külön, okosabb bottal érdemes mérni.

## Tanulságok

1. **A panasz oka igazolódott.** A régi értékekkel még a túlélő botok pénze is nulla körül ragadt (pl. F: 614 ezer $ eladás, 1 808 $ a végén), mert a szén-díj (33 ezer $ az F-nél) és a telítődő piac elvitte a hasznot. Az új értékekkel ugyanez a bot 375 ezer $-t tart meg.
2. **A díj már nem a fosszilis ág fő korlátja, a CO₂-keret az.** Az új értékekkel minden tisztán fosszilis bot 74–88 perc alatt eléri a 20%-ot, a díj ekkor csak 6–7 ezer $ a 100+ ezer $ bevételből. Ezért a díjra figyelő stratégiák (C, E) nem térnek el az egyszerű mohóságtól: a kilépési küszöb (25%) sosem teljesül.
3. **A fosszilis nyitás + korai átállás ma a legjobb hozam/kockázat arány.** J (8%-nál vált) 1,39 millió $-t ad el és 9,1% CO₂-val ér célba, vagyis alig marad el a csak tiszta F-től (1,37 millió $, 17,3%), de feleannyi a CO₂-ja. Ez azt jelzi, hogy a fosszilis nyitásnak nincs valódi előnye a tiszta nyitással szemben.
4. **A tiszta ág (a 0,15 $/pont/nap díjjal és 1%/3%/40% zöld árral) túl erős volt a fosszilishoz képest; ezt élesítettem, lásd lejjebb.** F és L túlélnek, bőven nyernek, és közben a CO₂ egy része csak a kezdő pumpjackből jön (L-nél 0%). Ha a dilemmát erősebbnek szeretnéd, az `economy-review` J4 (olcsóbbodó zöld) és az új, alacsonyabb díj együtt túl nagy előnyt ad a tiszta ágnak.
5. **Az atomág gyengének bizonyul.** I a 88. percben véget ér, mert a bot túl későn jut el az atomerőműig (26 000 $ küszöb), és közben a fosszilis ág CO₂-ját halmozza. Ez botbeli korlát is, nem csak szabálybeli.
6. **Az okos eladás (B) kevesebbet ad el, mint A** a fosszilisnál (106 ezer vs 122 ezer $), mert a vége korábban jön. Az új, mély piacon (30000) a telítődés alig számít, ezért az eladás időzítésének sincs sok jelentősége.
7. **Időjárás-puffer (G) nem segít:** a raktárpuffer nem hoz többet (346 ezer vs 375 ezer $), a ritka eső/hó miatti kiesést a szél-nap keverés már kezeli.

## Élesebb dilemma: az elfogadott értékek (2026-12-06)

A tiszta ág túl erős volt (lásd a tanulságokat), ezért a dilemmát élesítettem: **szén-díj 0,25 $/pont/nap (max 20)**, a zöld árcsökkenés **0,5%/nap és 1,5%/tiszta épület, alsó korlát 50%** (`greenPerDay` 0,995, `greenPerBuild` 0,985, `greenFloor` 0,5). Három változatot mértem (360 perc, ugyanaz a seed):

| Változat | Csak tiszta (F): pénz $ | Fosszilis→tiszta 8% (J): pénz $ | J: CO₂ % |
|---|---:|---:|---:|
| előző: díj 0,15/12, zöld 1% / 3% / 40% | 375 418 | 162 450 | 9,1 |
| csak a díj emelve (0,25/20) | 335 588 | 189 782 | 8,9 |
| csak a zöld ár mérsékelve | 169 971 | 17 202 | 9,0 |
| **mindkettő (elfogadva)** | **156 159** | **25 131** | **8,7** |

A zöld árcsökkenés mérséklése hatott: a csak tiszta stratégia pénze 375 ezerről 156 ezer $-ra esett, a fosszilis nyitás utáni átállásé pedig 162 ezerről 25 ezer $-ra, mert az átállás drágább lett. A díj emelése önmagában keveset változtat, csak a kezdő pumpjacket megtartó tiszta botot terheli (16 800 $ díj 360 perc alatt); aki lerombolja, a díjat megússza (L: 0 $).

Eredmények az elfogadott értékekkel:

| Stratégia | vége | pénz $ | eladva $ | díj $ | CO₂ % | eredmény |
|---|---:|---:|---:|---:|---:|---|
| A. fossil greed  sells everything at once | 105. perc | 538 | 147 501 | 13 650 | 20 2 | vége |
| B. fossil greed  sells only on healthy markets | 96. perc | 778 | 113 764 | 12 438 | 20 3 | vége |
| C. fossil  unprofitable polluters switched off | 96. perc | 778 | 113 764 | 12 438 | 20 3 | vége |
| D. fossil + dry scrubbers | 97. perc | 843 | 118 277 | 12 480 | 20 0 | vége |
| E. fossil  exit to clean when the fee eats 25% of income | 96. perc | 778 | 113 764 | 12 438 | 20 3 | vége |
| F. clean only  wind + solar mixed | 360. perc | 156 159 | 1 283 231 | 16 800 | 17 3 | túlél |
| G. clean + warehouse buffer | 360. perc | 153 806 | 1 263 322 | 16 798 | 17 3 | túlél |
| M. fossil  buildings 12 cells apart  wet scrubbers (1 per polluter) | 97. perc | 205 | 114 225 | 12 482 | 20 0 | vége |
| N. fossil  buildings 5 cells apart  wet scrubbers cover several | 97. perc | 1 552 | 118 197 | 12 299 | 20 1 | vége |
| O. fossil  buildings 5 cells apart  no scrubbers | 95. perc | 2 333 | 115 150 | 12 110 | 20 0 | vége |
| J. fossil  transition to clean at 8% CO2 | 360. perc | 25 131 | 1 354 939 | 4 394 | 8 7 | túlél |
| K. fossil  transition to clean at 14% CO2 | 360. perc | 23 621 | 1 354 360 | 9 551 | 16 2 | túlél |
| L. clean only  starter pumpjack destroyed | 360. perc | 157 119 | 1 120 056 | 0 | 0 0 | túlél |
| H. hybrid (clean energy  oil/gas extraction)  fee-aware | 88. perc | 313 | 110 386 | 11 566 | 20 3 | vége |
| I. nuclear | 102. perc | 16 049 | 142 779 | 12 762 | 20 1 | vége |

Értékelés: a fosszilis nyitás megtérül (a fosszilis botok 96–105 percig bírják, korábban 82–85-ig), de a CO₂-keret továbbra is megöli őket. A tiszta ág viszont már lassabban gazdagodik, és az átállás drága, vagyis az „előbb fosszilis, aztán tiszta" választás valódi kompromisszum lett. A tiszta ág még így is túlél minden futásban, mert a botoknak nincs döntési nyomásuk. Emberi játékosnál az időjárás és a kisebb pénz ennél nagyobb kockázat.

## Hangolás: korai átállás, atomlánc, teljes zöld (2026-12-06)

**Kérés:** a korai (8%-os) átállás térüljön meg jobban, az atomlánc legyen versenyképesebb és jövedelmezőbb, a teljes zöld stratégia legyen kevésbé profitábilis.

### Fontos mérési felismerés

- **Minden pusztán energiát eladó bot ugyanahhoz a piaci plafonhoz ér.** Az árképzés termékenként ugyanannyi értéket enged percenként (`marketDepth · ln2 / marketHalfLife` ≈ 5 200 $/perc 30 000-es mélységnél), így 150 perc után a stratégiák bevétele szinte azonos. A különbség csak abban van, **mikor érik el a plafont** és **hány külön terméket adnak el**.
- **A „csak tiszta" (F) bot nem tisztán zöld:** megtartja a kezdő pumpjacket, annak CO₂-ja (3 pont/perc) a 360. percre 17,3%-ra nő, és a **416. percben véget ér a játék**. A valóban zöld stratégia az **L** (a pumpjack lerombolva).

### Mit módosítottam

| Szabály | Eddig | Most | Cél |
|---|---|---|---|
| Energia piaci mélysége (`marketDepthMul.energy`) | 1,0 | **0,6** | a csak energiát eladó (teljes zöld) stratégia plafonja −40% |
| Zöld ár: naponta / épületenként / alsó korlát | 0,5% / 1,5% / 50% | **1,5% / 0,5% / 50%** | a késői (átállós) építés olcsóbb, a korai zöld teljes áron indul |
| Szélerőmű / napelempark / napelemfarm termelés | 12 / 15 / 30 | **10 / 12 / 26** | a zöld lassabban nő |
| Szén / olaj / gáz ára | 8 / 12 / 9 | **10 / 15 / 11** | a fosszilis nyitás gyorsabban hoz tőkét |
| Atomerőmű termelés | 200 | **240** | atomenergia $/energia: 89 → 72 (szél 90, nap 83, farm 77) |
| Atomlánc építés / feloldás | 22 800 / 13 800 | **15 200 / 8 700** | olcsóbb belépés |
| Uránbánya kibocsátás | 4 | **1,5** | az atomlánc CO₂-ja 5,2 → 2,7 pont/perc |
| Uránérc / reaktorfűtőanyag ára | 10 / 220 | **14 / 450** | a lánc melléktermékei is jövedelmeznek |
| Kiégett fűtőelem elszállítása | 50 $ | **30 $** | olcsóbb hulladékkezelés |

### Eredmény (360 perc, szén-díj 0,25/20)

| Stratégia | eladva $ | érték* $ | CO₂ % | megjegyzés |
|---|---:|---:|---:|---|
| F. csak tiszta + kezdő pumpjack | 834 137 | 411 623 | 17,3 | **a 416. percben véget ér** |
| J. fosszilis, átállás 8%-nál | **824 749** | **405 261** | **8,6** | fenntartható |
| K. fosszilis, átállás 14%-nál | 839 719 | 405 513 | 16,8 | |
| **L. teljes zöld (pumpjack lerombolva)** | **665 328** | **333 714** | **0** | **J-nél 19% kevesebb bevétel, 18% kisebb érték** |
| A. fosszilis mohóság | 669 708 | 327 145 | 17,3 | a CO₂ miatt a játék véget ér |

*érték = pénz + a megépített épületek kifizetett árának fele (a botok mindent újra befektetnek, a puszta pénz félrevezető).

- **A korai átállás (J) most 24%-kal több bevételt és 21%-kal nagyobb értéket ad, mint a teljes zöld (L)**, és fenntartható marad (8,6% CO₂). Az L az 50 000 $-t a 130., a J a 84. percben éri el.
- **A teljes zöld (L) a hangolás előtti ~1,12 millió $ eladásról 665 ezerre esett** (−41%).
- **J és F azonos bevételű,** de az F ténylegesen nem tisztán zöld és a 416. percig él.

### Ami NEM bizonyított

- **Az atomlánc előnye botokkal nem mérhető jól.** Az „I" bot a CO₂ miatt 100 perc körül véget ér, a „P"/„Q" botok pedig vagy nem építik meg a láncot (ha nem spórolnak), vagy a spórolás megállítja a növekedésüket (Q: 386 ezer $ 360 percre). Az eredményüket **nem** használom érvként.
- Az atomlánc javítása számolással igazolt: az energia-építési költség 89 → 72 $/(energia/perc) (a legjobb szél- és napmegoldás 77–90 között van), a CO₂ 100 energiára 3,1 → 1,3 pont. A valódi bevételi előny egy okosabb botot igényel, amely a reaktorfűtőanyagot külön termékként is adja el (külön piaci plafon), a lánc CO₂-ját a bányánál tisztítóval csökkenti, és csak a pénz elérésekor építi meg a láncot.
- Ugyanez igaz a J-re: a botok a fosszilis nyitásban a CO₂-keret miatt csak kb. 2 pumpjackig jutnak, ezért a J előnye kicsi az F-hez képest.

## A raktárak szennyezése után (2026-12-07)

**Változás:** a kis raktár 1, a nagy rakodóraktár 2 CO₂-pontot bocsát ki percenként. A kezdőállapot így 3 helyett 4 pont/perc (pumpjack + raktár).

**Botjavítások (a mérés nélkülük félrevezető lett volna):**
- A botok korábban a raktárakat is lerombolták az átálláskor, és az energiát is visszatartották („okos eladás"), így tucatnyi raktárt építettek, és a CO₂ ~120. percre elérte a határt. Most a raktárakat nem rombolják le, és az energiát mindig eladják, így a raktárak száma ésszerű marad.
- A „P" és „I" atomos botok továbbra is megbízhatatlanok (a láncot nem építik meg, ezért a P ugyanúgy viselkedik, mint az F), az eredményükből nem vonok le következtetést.

**Eredmények (szén-díj 0,25/20, seed 7, 480 percig vagy a játék végéig):**

| Stratégia | vége | érték $ | eladva $ | díj $ | CO₂ % | eredmény |
|---|---:|---:|---:|---:|---:|---|
| A. fossil greed, sells everything at once | 312. perc | 271 882 | 561 247 | 18 552 | 20,0 | **vége** |
| F. clean only, wind + solar mixed | 312. perc | 288 215 | 593 980 | 18 539 | 20,0 | **vége** |
| Q. nuclear chain, starter pumpjack destroyed | 360. perc | 289 541 | 583 687 | 5 599 | 5,8 | túlél |
| J. fossil, transition to clean at 8% CO2 | 360. perc | 335 059 | 677 489 | 8 502 | 11,8 | túlél |
| K. fossil, transition to clean at 14% CO2 | 360. perc | 331 222 | 675 131 | 13 890 | 16,3 | túlél |
| L. clean only, starter pumpjack destroyed | 360. perc | 287 312 | 579 257 | 5 600 | 5,8 | túlél |
| I. nuclear | 312. perc | 277 944 | 573 402 | 18 523 | 20,0 | **vége** |
| P. clean opening, nuclear chain as soon as it is affordable | 312. perc | 287 679 | 592 775 | 18 546 | 20,0 | **vége** |

**Mérföldkő-idők (perc):**

| Stratégia | 50 ezer $ | 150 ezer $ | 300 ezer $ | 600 ezer $ |
|---|---:|---:|---:|---:|
| A. fossil greed, sells everything at once | 83 | 131 | 197 | – |
| F. clean only, wind + solar mixed | 78 | 122 | 186 | – |
| Q. nuclear chain, starter pumpjack destroyed | 127 | 172 | 237 | 367 |
| J. fossil, transition to clean at 8% CO2 | 83 | 131 | 196 | 327 |
| K. fossil, transition to clean at 14% CO2 | 83 | 131 | 197 | 328 |
| L. clean only, starter pumpjack destroyed | 129 | 174 | 239 | 369 |
| I. nuclear | 83 | 131 | 195 | – |
| P. clean opening, nuclear chain as soon as it is affordable | 78 | 122 | 186 | – |

**Megállapítások:**
- **A kezdő pumpjack + raktár (4 pont/perc) 312 perc alatt kimeríti a CO₂-keretet.** A „csak tiszta + pumpjack" (F), a fosszilis mohóság (A) és a többi, a pumpjacket megtartó bot a 312. percben véget ér, ami a korábbi 416 percnél jóval korábbi. A raktár ~25%-kal rövidíti az időt.
- **A valóban zöld stratégiák (L, Q: a pumpjack lerombolva) túlélnek.** A CO₂-juk 5,8% a 360. percen, és innen csak a raktárak szennyeznek (1 pont/perc/raktár), tehát ~1 200 percig is bírnák.
- **A korai átállás (J) a legjobb fenntartható stratégia:** 677 ezer $ eladás és 335 ezer $ érték 360 percre, 11,8% CO₂ mellett, szemben az L 579 ezer $ / 287 ezer $ értékével (+17%, +17%). Az 50 ezer $-t a 83. percben éri el, az L a 129.-ben.
- **A K (átállás 14%-nál) alig különbözik a J-től** (675 ezer $, 16,3% CO₂), a korábbi átállás kevesebb CO₂-t használ el.
- **A nukleáris lánc (Q) nem előzi meg a zöld alapot (L):** 584 ezer vs 579 ezer $, mert a botom a láncot szinte nem használja ki; az atomlánc előnye továbbra sem bizonyított méréssel.
- **Összehasonlítás a raktárszennyezés előtti állapottal (360 perc):** a J 825 ezer $-ról 677 ezerre (−18%), az L 665 ezer $-ról 579 ezerre (−13%) esett, mert a raktárak szennyezése a CO₂-t és a szén-díjat emeli, a botok viszont ugyanannyi épületet építenek. A J előnye az L-lel szemben 24%-ról 17%-ra csökkent.

## Javaslatok

- Ha a fosszilis ágnak versenyképesnek kell maradnia, érdemes a zöld árcsökkenést (`greenPerDay`, `greenPerBuild`) mérsékelni, vagy a `carbonFeePerDay` értékét 0,15 és 0,5 közé, kb. 0,25-re állítani.
- A díj és a CO₂-keret együtt fogalmaz meg nyomást: a „fosszilis, majd átállás" (J, K) természetes, érdekes játékmenet, ezt érdemes megtartani.
- A botok a nyitásnál ugyanazt az utat követik. Okosabb botokhoz (célzott megtakarítás, atomág időzítése) külön vizsgálat kellene.
