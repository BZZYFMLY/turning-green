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
4. **A tiszta ág jelenleg túl erős a fosszilishoz képest.** F és L túlélnek, bőven nyernek, és közben a CO₂ egy része csak a kezdő pumpjackből jön (L-nél 0%). Ha a dilemmát erősebbnek szeretnéd, az `economy-review` J4 (olcsóbbodó zöld) és az új, alacsonyabb díj együtt túl nagy előnyt ad a tiszta ágnak.
5. **Az atomág gyengének bizonyul.** I a 88. percben véget ér, mert a bot túl későn jut el az atomerőműig (26 000 $ küszöb), és közben a fosszilis ág CO₂-ját halmozza. Ez botbeli korlát is, nem csak szabálybeli.
6. **Az okos eladás (B) kevesebbet ad el, mint A** a fosszilisnál (106 ezer vs 122 ezer $), mert a vége korábban jön. Az új, mély piacon (30000) a telítődés alig számít, ezért az eladás időzítésének sincs sok jelentősége.
7. **Időjárás-puffer (G) nem segít:** a raktárpuffer nem hoz többet (346 ezer vs 375 ezer $), a ritka eső/hó miatti kiesést a szél-nap keverés már kezeli.

## Javaslatok

- Ha a fosszilis ágnak versenyképesnek kell maradnia, érdemes a zöld árcsökkenést (`greenPerDay`, `greenPerBuild`) mérsékelni, vagy a `carbonFeePerDay` értékét 0,15 és 0,5 közé, kb. 0,25-re állítani.
- A díj és a CO₂-keret együtt fogalmaz meg nyomást: a „fosszilis, majd átállás" (J, K) természetes, érdekes játékmenet, ezt érdemes megtartani.
- A botok a nyitásnál ugyanazt az utat követik. Okosabb botokhoz (célzott megtakarítás, atomág időzítése) külön vizsgálat kellene.
