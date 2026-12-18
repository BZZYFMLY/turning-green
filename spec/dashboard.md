# Irányítópult (játék közbeni menü)

A játék közbeni felület nem csak a szokásos menüfunkciókra való, ezért a neve **irányítópult**. A felület szövegei angolul és magyarul jelennek meg (a nyelv a [beállításokban](./pause-menu.md#settings) választható). A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Menürendszer](./ui_menu-sys.md) · [Pause menü](./pause-menu.md) · [Főmenü](./main-menu.md) · [Többjátékos mód](./multiplayer.md) · [Épületek és tech tree](./buildings-and-tech-tree.md) · oldalankénti összefoglalók: [Market](./in-game-menu/market.md), [Tech Tree](./in-game-menu/tech-tree.md), [Build](./in-game-menu/build-menu.md)

Látványterv: [Base44 előnézet](https://app.base44.com/apps/6b117293e7aaa7a2fa0c9a09/editor/preview). A korábbi kézi vázlatoktól eltérő pontokban ez a leírás az irányadó. Az `in-game-menu/` összefoglalóival való eltérésnél is ez a dokumentum az irányadó.

## Elrendezés

Két rész: balra a navigáció, jobbra a kiválasztott oldal tartalma.

```
+----------------+-----------------------------------------[X]-+
| MARKET         |                                             |
| BUILDINGS      |                                             |
| TECH TREE      |          a kiválasztott oldal tartalma      |
| BUILD          |                                             |
| TUTORIAL       |                                             |
| WIKI           |                                             |
| SETTINGS       |                                             |
+----------------+---------------------------------------------+
```

- Jobb felül `X` gomb zárja be az irányítópultot.
- **Jóváhagyva (2026-12-06):** a navigáció negyedik lapja a `WIKI`: ugyanaz a nézet, mint a főmenü [Wikije](./Wiki_page.md) (lista, élő 3D modell, adatok); a kiválasztás a munkamenet alatt megmarad.
- **Jóváhagyva:** a mentés és a kilépés nem itt, hanem a külön [pause menüben](./pause-menu.md) van, amelyet az `Esc` nyit. **Jóváhagyva (2026-12-16):** az irányítópult bal alsó sarkában, a szünet gomb mellett egy `EXIT` (`KILÉPÉS`) gomb is megnyitja a pause menüt, mert teljes képernyős iframe-ben (CrazyGames) az `Esc` a teljes képernyőből lép ki, és nem jut el a játékhoz. **Jóváhagyva (2026-12-06):** a navigáció utolsó lapja a `SETTINGS`: ugyanazok a beállítások, mint a főmenü `SETTINGS` ablakában ([Settings](./pause-menu.md#settings)).
- **Jóváhagyva (2026-12-06):** a lapok sorrendje: `MARKET` (korábban `STATISTICS`), `BUILD`, `TECH TREE`, `BUILDINGS`, `TUTORIAL`, `WIKI`, `SETTINGS`. Magyarul: PIAC, ÉPÍTÉS, TECH TREE, ÉPÜLETEK, ÚTMUTATÓ, WIKI, BEÁLLÍTÁSOK. (Az `ÉPÍTÉS` és az `ÉPÜLETEK` lap helye utólag felcserélődött: az építés előrébb került.) A `TUTORIAL` lap ugyanaz a [szöveges útmutató](./tutorial.md), mint a főmenüben. Alacsony ablaknál a navigációs gombok sűrűbben állnak, hogy elférjenek.
- **Jóváhagyva (2026-12-08):** többjátékos módban a navigáció egy lappal bővül: a `RANKING` (`RANGLISTA`) a `TUTORIAL` felett, a `BUILDINGS` után áll ([Ranking](#ranking-csak-többjátékos-módban)). Egyjátékos módban ez a lap nincs.
- **Jóváhagyva (2026-12-08):** a `SETTINGS` lap alján látszik a játék seedje ([Settings lap alja](#settings-lap-alja)).
- **(javaslat)** Az irányítópultot a `Tab` billentyű és egy HUD-gomb nyitja és zárja; nyitott irányítópultnál az `Esc` bezárja.
- **Jóváhagyva:** a játék az irányítópult mögött is fut. Szünet / lejátszás gomb van az irányítópulton és a HUD-on is; **jóváhagyva:** felirat helyett ikon (❚❚ szünet, ▶ lejátszás).
- **Jóváhagyva:** 1 játéknap 2 valós perc; bezárt játéknál az idő nem telik.
- **Jóváhagyva (2026-12-06):** játéksebesség **1× / 2× / 5×** (HUD-gombok a szünet mellett, billentyű: `1` / `2` / `3`). A szimuláció, a napok és az időjárás gyorsul, és **(jóváhagyva, 2026-12-07)** a közúti forgalom (személyautók, buszok, teherjárművek) és a repülők is a játékidővel mozognak (nagy lépésnél legfeljebb 0,1 s-os részlépésekben, hogy a követés és az elsőbbségadás pontos maradjon); a sebesség nem mentődik, új vagy betöltött játék 1×-en indul.
- A termelést a játékos építéssel, rombolással és **(jóváhagyva, 2026-12-06)** az épületenkénti ki/be kapcsolással szabályozza: az épületre kattintva az infóablakban `TERMELÉS KIKAPCSOLÁSA` / `BEKAPCSOLÁSA` gomb van. A kikapcsolt épület nem fogyaszt, nem termel, nem szennyez; állapota „Kikapcsolva”.

### Settings lap alja

- **Jóváhagyva (2026-12-08):** a `SETTINGS` lap alján a játék seedje: `SEED: 1834201992`, mellette másolás gomb. **(javaslat)** Kis, halvány betűvel, a beállítások alatt ([új játék képernyő](./new-game.md#a-seed-később-is-látszik)).

## HUD (állandó kijelző)

**Jóváhagyva:** a pályán mindig látszik:

- a pénz;
- az energiamérleg;
- az egyetlen, összesített [CO₂-pontszám](./game-dilemma.md#co₂-szám-a-hud-on), százalékban (20% = game over; 15%-tól pirosan villog), mellette **(jóváhagyva, 2026-12-06)** hány nap van hátra a 20%-ig a mostani kibocsátással (`∞`, ha nincs kibocsátás);
- **(jóváhagyva, 2026-12-06)** az időjárás: mi esik most és mi áll miatta (szél esőben, napelem hó alatt), a címkében a következő változás („eső 2 nap múlva”);
- a játékban eltelt napok száma;
- a raktár foglaltsága, mellette **(jóváhagyva, 2026-12-06)** a kamera koordinátája: a kamera célpontja alatti mező `X, Z` cellakoordinátája (ugyanaz a rendszer, mint a [BUILDINGS](#buildings) kártyáin);
- a játéksebesség gombjai (1× / 2× / 5×, jóváhagyva 2026-12-06);
- a szünet / lejátszás ikon;
- **(javaslat)** egy gomb, amely az irányítópultot nyitja.
- **Minitérkép (2026-12-17, [terep-integráció](../plans/done/terrain-integration-plan.md) 12.):** a HUD-sáv alatt, a bal szélen, `MAP` (`TÉRKÉP`) fejléccel, összecsukható (`▾` / `▸`; a beállítás megmarad). A teljes játékteret mutatja egy rögzített léptékben (nincs nagyítás): a tájat, a vizet, a domborzatot, az utakat és a településeket, minden játékos kezdőhelyét a színével, a saját épületeket és a kamera látómezejét. Kattintásra vagy húzásra a kamera odaugrik. Mérete az ablakhoz igazodik (160–240 logikai px), a legkisebb ablakban (800 × 400) is elfér.
- **Jóváhagyva (2026-12-08), csak többjátékos módban:** egy kicsi, összecsukható játékoslista (szín, név, CO₂ %); egy sorra kattintva a kamera a játékos kezdőhelyére ugrik. A részletek a [Ranking](#ranking-csak-többjátékos-módban) lapon vannak. **(javaslat)** Helye a HUD-sáv alatt, a jobb szélen; alapból nyitva.

## Kamera és irányítás

**Jóváhagyva:** a kamera szabadon mozgatható, de nem vihető a föld alá, és nem vihető be épületekbe vagy járművekbe.

| Művelet | Vezérlés |
|---|---|
| Mozgatás | `WASD` vagy egérhúzás |
| Zoom | egérgörgő |
| Forgatás | `Q` / `E` |
| Dőlésszög | **(javaslat)** jobb egérgombos húzás |

## Market

**Jóváhagyva (2026-12-06):** a korábbi `STATISTICS` oldal neve `MARKET`; a megépített épületek listája a [BUILDINGS](#buildings) oldalra került.

### Kördiagram

A **raktárkészlet** megoszlását mutatja termékenként. **(javaslat)** A szeletek aránya az eladási értéken alapul, mert a különböző termékek egységei nem összemérhetők. Eladáskor a diagram azonnal frissül. **(javaslat)** A diagram mellett látszik a foglalt és a teljes [raktárkapacitás](./buildings-and-tech-tree.md#tárolás).

| Termék | Szín |
|---|---|
| Energy | zöld |
| Gas | szürke |
| Oil | bordó |
| Goods (áru) | narancssárga |
| Coal **(javaslat)** | sötétbarna |
| Fuel **(javaslat)** | sárga |

**(javaslat)** A szín mellett a termék ikonja is látszik (`assets/icons/`: `energy`, `gas`, `oil`, `goods`, `coal`, `fuel`).

### Eladás

A diagram mellett minden termékkategóriához tartozik egy sor:

```
(szín) ENERGY                 240
       [-] [██████████░░░░░░] [+]   [SELL]
```

- A csúszka színe megegyezik a termék jelölőszínével.
- A csúszka felett a készlet mennyisége látható.
- **Jóváhagyva (2026-12-05):** a kitöltés a `-` és `+` gombbal, a csúszka húzásával és a sávra kattintással is állítható.
- **Jóváhagyva:** amiből nincs készlet (0), annak a sora zárolt: a csúszka nem mozdul, a `-`/`+` és a `SELL` nem használható. A csúszka és a gombok között látható térköz van.
- A `SELL` a kitöltött résznek megfelelő mennyiséget adja el az [alapáron](./buildings-and-tech-tree.md#alapárak).
- Bevétel **csak kézi eladásból** származik; automatikus bevétel nincs. (A [`DESTROY`](#lehelyezett-épület) visszatérítése nem bevétel.)
- **Jóváhagyva:** termékenként működési tartalék állítható, alapból 5 percnyi fogyasztás; a `SELL` a tartalék alá nem enged. Így a játékos nem akaszthatja el véletlenül a saját termelését.
- **(javaslat)** Egy gombnyomás a készlet 10%-át adja hozzá vagy veszi el.
- **Jóváhagyva (2026-12-06):** az eladási sorok felett `SELL ALL` (`MINDENT ELAD`) gomb: minden termékből eladja, ami a beállított működési tartalék felett van; a kiégett fűtőelemet nem szállítja el. Ha nincs eladható mennyiség, a gomb tiltott. A gomb felső éle egy vonalban van a kördiagram tetejével, az eladási sorok alatta kezdődnek.
- **Jóváhagyva (2026-12-06):** minden sor mutatja a termék pillanatnyi árát; ha a piac telített, azt is, hány százalékkal olcsóbb (`ár $9,24 (−23%, telített piac)`). Az eladási előnézet a csökkenő árral számol. A kördiagram alatt a megmaradt szén-keret és a pillanatnyi szén-díj látszik.
- **Jóváhagyva (2026-12-06):** az uránérc és a reaktorfűtőanyag is eladható, saját sorral és tartalékkal (árak: [Alapárak](./buildings-and-tech-tree.md#alapárak)).
- **Jóváhagyva (2026-12-06):** minden sorban a termék ikonja látszik a színe mellett. Az uránérc (kőzetdarab sugárzásjellel), a reaktorfűtőanyag (fűtőelem-köteg) és a kiégett fűtőelem (hulladékhordó sugárzásjellel) ikonja a projekt saját rajza, a többi ikonnal azonos stílusban: 32×32 px, átlátszó háttér, egyszínű, a termék színével (`assets/icons/`, források: `assets/icons/src/*.svg`, licenc: `assets/icons/LICENSES.md`).

### Kiégett fűtőelem: elszállítás

**Jóváhagyva (2026-12-06):** a kiégett fűtőelem az utolsó sor. Ugyanúgy csúszkával állítható, de `SELL` helyett `REMOVE` (`ELSZÁLLÍTÁS`) gomb van: az elszállítás **30 $/darab** (2026-12-06 óta; előtte 10 $), a játékos fizeti, és csak annyit szállít el, amennyire a pénz elég. Automatikus elszállítás nincs, a `SELL ALL` sem viszi el. Amíg el nem szállítják, egységenként 10 raktárhelyet foglal. Tartalék nincs; a sor végén a díj és a helyfoglalás látszik.

## Buildings

**Jóváhagyva (2026-12-06):** minden megépített épületnek (a rátétek kivételével) egy hosszúkás kártyája van, építési sorrendben, görgethető listában:

- ikon, név és sorszám (`#id`); a rajta álló rátétek (kotró, járművek) a kártyán szerepelnek;
- **koordináta:** az épület közepének `X, Z` cellakoordinátája (a HUD kamerakoordinátájával azonos rendszer);
- állapot (működik, leállt: kevés energia, kikapcsolva, esőben áll …) és a működés aránya;
- mit és mennyit termel, mit használ fel, mennyi a kibocsátása;
- **nyíl ikon:** bezárja az irányítópultot, és a kamerát az épületre állítja;
- **szem ikon** a kártya jobb végén: alapból áthúzott (ki). **Jóváhagyva (2026-12-06):** az áthúzott szem és az áthúzás vonala ugyanolyan színű, mint a nyitott szem (a vonalnak sötét kontúrja van, hogy olvasható maradjon). Bekapcsolva a játéktéren jelölő jelenik meg az épület ikonjával. A jelölőre kattintva a kamera az épületre ugrik. A bekapcsolt jelölők a munkamenetig élnek, nem mentődnek; lebontott épület jelölője megszűnik.

### Jelölők helye (jóváhagyva, 2026-12-06)

A jelölő mindig arra mutat, amerre az épület van, vagyis amerre a kamerát mozgatni kell (`W`/`A`/`S`/`D` vagy a nyilak abba az irányba; egérrel húzva a térkép a kurzorral együtt mozog, ezért ott ellenkező irányba kell húzni).

| Az épület helyzete | A jelölő |
|---|---|
| a képernyőn, a látótávolságon belül | nem látszik |
| a képernyő irányában, de a látótávolságon túl (nem rajzolódik ki) | az épület helyén lebeg, nyíl nélkül, a képernyőn belül tartva |
| előttünk, de a képernyőn kívül | a képernyő szélén, az épület vetített iránya felé, kifelé mutató nyíllal |
| a kamera mögött | a képernyő szélén, a kamerához viszonyított irányban: ami mögöttünk van, az alsó szélen, ami mögöttünk jobbra, az alul-jobbra |

- Az irány a kamera saját koordinátarendszeréből számolódik (`World.viewOf`). Korábban a távoli vágósík mögötti, de előttünk lévő épületet a játék „kamera mögöttinek” vette, és a jelölő a képernyő ellenkező oldalán jelent meg; ez javítva.

## Ranking (csak többjátékos módban)

**Jóváhagyva (2026-12-08):** többjátékos módban a navigáció `RANKING` (`RANGLISTA`) lapja minden játékos pillanatnyi helyzetét mutatja. A lap a `BUILDINGS` után, a `TUTORIAL` felett áll; egyjátékos módban nincs.

```
 #  Játékos        Pénz      Szén Olaj Gáz Urán Megúj. Áru Egyéb   CO₂     Bevétel/perc  Szakosodás  Állapot
 1  ● Anna#2231    $48 210     4    2    1    0     3    1    3    12,4%   $1 830        fosszilis   online   [↗]
 2  ● Te (Bence)   $31 900     1    0    0    0     6    0    4     6,1%   $1 120        tiszta      online   [↗]
 3  ● Csaba#7781   $12 450     3    1    0    0     0    0    2    20,0%   –             –           kiesett (42. nap) [↗]
```

- **Keskeny lap (2026-12-17):** ha a hét termeléslánc oszlopa nem fér el oszloponként legalább 44 logikai px-en (kis ablak, például 800 × 400), a láncoszlopok elmaradnak; a többi oszlop marad ([reszponzív felület](../plans/done/responsive-ui-plan.md), 3.2).
- **Sorrend (jóváhagyva):** a pillanatnyi pénz szerint csökkenő sorrendben; egyenlőségnél a több túlélt nap dönt. Ugyanez a szabály rangsorol a játék végén ([többjátékos mód](./multiplayer.md#kiesés-és-a-játék-vége)). A saját sor kiemelt.
- **Oszlopok (jóváhagyva):**
  - helyezés, a játékos színe és neve;
  - **pénz** (pillanatnyi egyenleg);
  - **épületek száma terméklánconként** (lásd a táblázatot lent);
  - **CO₂ %**: 15%-tól pirosan, ahogy a HUD-on;
  - **bevétel / perc**: **(javaslat)** az utolsó teljes játéknap eladásaiból percre vetítve; az első nap végéig `–`;
  - **szakosodás**: melyik ágban kap kedvezményt ([ágak közötti szakosodás](./buildings-and-tech-tree.md#ágak-közötti-szakosodás-jóváhagyott-szabály)), vagy `–`;
  - **állapot**: `ONLINE` / `AWAY` (`TÁVOL`, nincs kapcsolat) / `OUT` (`KIESETT`, a kiesés napjával). A kiesett játékos sora szürke; a pénze a kiesésekor rögzült.
  - **goto ikon** (↗).
- **Goto ikon (jóváhagyva):** bezárja az irányítópultot, és a kamerát a játékos **kezdőhelyére** állítja, ugyanúgy, mint a [`BUILDINGS`](#buildings) lap nyila. A saját sorban is ott van, így haza lehet térni.
- **(javaslat)** A lap másodpercenként frissül, amíg nyitva van.
- **(javaslat)** A játékosok színe a szoba sorrendjében: kék, narancs, lila, sárga (zöld a fű, piros a figyelmeztetés miatt nincs). Amíg nincsenek profilok (C terv, 5. fázis), a név `PLAYER n` (`n. JÁTÉKOS`), a saját sorban `(YOU)` (`(TE)`).
- **(javaslat)** A termékláncok oszlopfejlécében a lánc ikonja áll (a `MARKET` lap termékikonjai), rámutatva a lánc nevével, hogy a sok oszlop elférjen.

### Termékláncok (jóváhagyva, 2026-12-08)

Az épületek a fő termékük szerint számítanak egy-egy láncba. **A rátétek (kotró, járművek) nem számítanak**, ahogy a `BUILDINGS` lapon sem külön kártyák.

| Lánc | Épületek |
|---|---|
| Szén | Szénbánya, Erőmű, Hőerőmű |
| Olaj | Pumpjack, Olajfúrótorony, Finomító |
| Gáz | Gázfúrótorony |
| Urán | Uránbánya, Urándúsító, Atomerőmű |
| Megújuló | Szélerőmű, Napelempark, Napelemfarm |
| Áru | Gyár |
| Egyéb | Kis raktár, Nagy rakodóraktár, Transzformátor, Nedves gáztisztító, Száraz gáztisztító |

- A gyár szénből gyárt árut, mégis **külön `Áru` láncot** kap (jóváhagyva), hogy a később jövő gyártó épületek ide kerülhessenek.
- **(javaslat)** Új épület felvételekor (`game/src/config/buildings.js`) a lánca is megadandó; a játék indításkor ellenőrzi, hogy minden épületnek van lánca.

## Tech Tree

- Itt látható az összes megépíthető épület és a köztük lévő függőségek. Lásd: [Épületek és tech tree](./buildings-and-tech-tree.md).
- A technológiák pénzért vásárolhatók meg (feloldás).
- A megvett technológia megjelenik a `BUILD` oldalon.
- A feloldások mentésenként külön tárolódnak.
- **(javaslat)** Egy technológia csak akkor vehető meg, ha az előfeltételei már fel vannak oldva.
- **Jóváhagyva (2026-12-05):** a fa teljes méretben, összetolás nélkül jelenik meg; jobbra görgethető, bal egérgombbal húzva mozgatható, görgővel nagyítható és kicsinyíthető. Kattintásra alul látszik a kiválasztott technológia hatása és ára.
- **Jóváhagyva (2026-12-16):** az oszlopok az előfeltételeket követik (`game/src/scenes/dashboard/techTreeLayout.js`). Egy technológia minden előfeltétele utáni oszlopba kerül, de a szintjénél nem balrább; ha egy azonos szintű technológiára épül (az olajfinomító az olajfúrótoronyra), új oszlop nyílik. Az oszlop fölött a benne lévő szint vagy szinttartomány áll (`2–4. SZINT`). A több oszlopot átugró vonalak a köztes oszlopokban a kártyák közötti résen haladnak, sosem egy kártya mögött. Az oszlopon belüli sorrend és az oszlopok közötti sávok a lehető legkevesebb kereszteződésre vannak rendezve (`node game/scripts/techTreeLayout.mjs` kiírja a számukat). A kapcsolat nélküli kártyák (gáztisztítók) az oszlop aljára kerülnek.
- **Jóváhagyva (2026-12-16):** megnyitáskor a nézet a fa bal oldalának közepén áll: a 0. szint a bal szélen, függőlegesen a fa közepe látszik. A játékon belül a lap újranyitásakor ott folytatódik, ahol a játékos hagyta.
- **Jóváhagyva (2026-12-06):** a kiválasztott technológia közvetlen előfeltételei és a hozzájuk vezető vonalak lila, a rá közvetlenül épülő technológiák és vonalaik narancs színnel kiemelődnek, a többi elhalványul; alul színmagyarázat. Ismételt kattintás megszünteti a kijelölést. A „bármely energiatermelő / szennyező” feltételek csak szövegben szerepelnek.

## Build

Itt érhetők el a feloldott technológiák.

### Épületkártya

```
+--------+----------------------------------+
|        |  OIL PUMPJACK                    |
|  élő   |  Needs: 3 energy                 |
|  3D    |  Average output: 8 oil           |
|        |  PRICE        $ ...              |
+--------+----------------------------------+
```

- Balra négyzet alakú, **élő 3D modell** az adott épületről; a kártyán is canvasra rajzolódik (nem előre elkészített kép).
- Mellette felül az épület neve, alatta a szükséges erőforrások, az átlagos termelés és az építési ár.

#### Élő 3D modell a kártyán

Az élő, canvasra rajzolt 3D modell jóváhagyott követelmény. Az alábbi megoldás **(javaslat)**, hogy GPU nélküli gépen is meglegyen a legalább 30 kép/mp:

- **(javaslat)** Egyetlen, közös kártya-renderer egy saját canvason (egy WebGL-kontextus az összes kártyára, nem kártyánként egy). A kártyák képnegyedeit `viewport` / `scissor` jelöli ki; a canvas nem fogja el az egeret, a kattintás a kártyáé.
- **(javaslat)** Csak a látható kártyák rajzolódnak; a görgetéssel kikerülők nem. Ha nem a `BUILD` oldal látszik, vagy az irányítópult zárva van, a kártyák nem rajzolódnak.
- **(javaslat)** A modell lassan forog. **Jóváhagyva:** ha a studyjában animál, a kártyán is animál, lásd [Animációk](./animations.md). A forgatás ugyanabból a játékhurokból frissül, legfeljebb 30 kép/mp-cel; ha ez sem tartható, ritkábban.
- **(javaslat)** A kártyákon pixel ratio 1, nincs árnyék és utófeldolgozás. A betöltött modell a pálya példányaival közös forrásból származzon, kártyánkénti újratöltés nélkül.
- **(javaslat)** Amíg az irányítópult eltakarja a pályát, a pálya rajzolása ritkítható; a játéklogikát ez nem érinti.

### Építés menete

1. Első kattintás a kártyára: a bal alsó `PRICE` felirat `PURCHASE`-re vált, mellette az ár.
2. Második kattintás: az irányítópult bezárul, és megjelenik az épület átlátszó előnézete (ghost), amely követi az egeret.
3. Kattintás a pályán: az épület véglegesen lekerül.
4. `SHIFT` nyomva tartásával további kattintásokkal több ugyanilyen épület helyezhető le.
   **Jóváhagyva (2026-12-06):** a lerakási sáv a szennyező épületnél és a gáztisztítónál CO₂-előrejelzést is mutat: „CO₂ +6 / perc → a 20% 104 nap helyett 61 nap múlva”.
5. **Forgatás (jóváhagyva, 2026-12-06):** elhelyezés közben az `R` 90°-kal az óramutató irányába, a `Shift+R` visszafelé forgatja az épületet; ugyanezt teszi a lerakási sáv melletti ⟳ gomb. Páratlan negyedfordulatnál az épület szélessége és mélysége felcserélődik; a ghost, a hely ellenőrzése (foglalt, túl közel) és a bírság azonnal követi. A választott irány a munkamenet következő lerakásainál is megmarad. Lerakott épület nem forgatható (le kell bontani és újra lerakni).
6. **Kotró és járművek:** nem a pályára, hanem egy gazdaépület szabad helyére kerülnek (bánya, illetve raktár); a ghost a kurzor alatti épület helyére ugrik, lásd [Rátétek](./buildings-and-tech-tree.md#rátétek).

- **Jóváhagyva:** a kártyák listája mellett görgetősáv van; a csúszkája húzható, a sávra kattintva oldalanként lapoz, a görgő is működik.

- **(javaslat)** A pénz lerakáskor vonódik le, darabonként.
- **(javaslat)** Jobb kattintás vagy `Esc` megszakítja az elhelyezést, költség nélkül.
- **(javaslat)** Ha nincs elég pénz, vagy a hely foglalt, a ghost piros, és az épület nem rakható le.

### Lehelyezett épület

Az épületre kattintva a kurzor mellett kis ablak jelenik meg az épület adataival, alatta gombokkal:

| Gomb | Működés |
|---|---|
| `SWITCH OFF` / `SWITCH ON` (`TERMELÉS KIKAPCSOLÁSA` / `BEKAPCSOLÁSA`) | Kikapcsolja vagy visszakapcsolja a termelést (lásd [Elrendezés](#elrendezés)) |
| `DESTROY` | Lerombolja az épületet, és visszaadja a rá kifizetett pénz felét; raktár esetén a kapacitást meghaladó készlet arányosan elvész ([Tárolás](./buildings-and-tech-tree.md#tárolás)) |

#### Tulajdonos (többjátékos mód, jóváhagyva 2026-12-08)

- Az adatablak fejlécében a **tulajdonos színével csík** fut, alatta egy sor: saját épületnél `YOURS` (`SAJÁT`), másénál `OWNER: Név#címke` (`TULAJDONOS: Név#címke`).
- **Más játékos épületén** ugyanazok az adatok látszanak (állapot, termelés, fogyasztás, kibocsátás), de **nincs** kikapcsolás és lebontás gomb; a helyükön: `ANOTHER PLAYER'S BUILDING` (`MÁSIK JÁTÉKOS ÉPÜLETE`). A szimuláció is elutasítja, ha valaki más épületét bontaná le, kapcsolná ki, vagy rátétet tenne rá ([többjátékos mód](./multiplayer.md#mi-saját-és-mi-közös)).
- **A pályán is látszik a tulajdonos (jóváhagyva, 2026-12-08: csak egérráhúzásra):** amikor az egér egy épület felett áll, az alapja körül vékony, halvány keret jelenik meg a tulajdonos színével; ha az egér elmegy róla, eltűnik. Rátét fölött a hordozó épület kerete látszik. Építés közben nincs keret.
- **Egyjátékos módban** nincs tulajdonos-jelzés: az ablak és a pálya a mostani marad.

Épületfejlesztés (`UPGRADE`) az első verzióban **nincs** (jóváhagyva).

## Elfogadási feltételek

1. A hét navigációs pont (`MARKET`, `BUILD`, `TECH TREE`, `BUILDINGS`, `TUTORIAL`, `WIKI`, `SETTINGS`; többjátékos módban nyolcadikként a `RANKING`) a jobb oldali tartalmat váltja.
2. `SELL` után a készlet csökken, a pénz az eladás közben csökkenő ár szerint nő (az előnézet ugyanezt mutatja), a diagram frissül; a működési tartalék alá nem lehet eladni. Darabolt eladás nem hoz többet, mint az egyszerre eladás; a telített ár néhány nap alatt visszaáll.
3. A Tech Tree-ben megvett technológia megjelenik a `BUILD` oldalon, de másik mentésben nem.
4. A kártyára kétszer kattintva ghost jelenik meg; kattintásra az épület lekerül, `SHIFT`-tel több is.
5. `DESTROY` a kifizetett összeg felét visszaadja.
6. Nyitott irányítópultnál a játék fut; `PAUSE` megállítja, `START` újraindítja, a HUD-ról is.
7. GPU nélküli gépen az alapbeállítás legalább 30 kép/mp-et ad (a mérési körülmények: [tech stack](./tech-stack.md#teljesítmény)).
8. A `BUILD` oldal minden látható kártyáján élő, canvasra rajzolt 3D modell látszik.
9. **(javaslat)** GPU nélküli gépen a `BUILD` oldal görgetés közben is tartja a legalább 30 kép/mp-et; a kártyák száma nem növeli a WebGL-kontextusok számát, és a nem látható kártyák nem rajzolódnak.
10. A HUD mindig mutatja a pénzt, az energiamérleget, az összesített CO₂-számot a 20%-ig hátralévő napokkal, a napok számát, az időjárást és a következő változását, a raktár foglaltságát és a kamera koordinátáját.
11. Megtelt raktáraknál a készlet nem nő tovább.
12. A látótávolság állítása a pályán azonnal látszik, és a játékmeneti értékeket nem változtatja.
13. A kamera nem kerül a föld alá, és nem hatol be épületbe vagy járműbe.
14. A játék a teljes böngészőablakot kitölti, átméretezés után is.
15. A `BUILD` kártyák füstjelölős modelljei füstölnek.
16. A HUD a CO₂-t százalékban mutatja; 15%-tól a kijelző pirosan villog; 20%-nál `GAME OVER` ablak jelenik meg, a játék megáll és nem menthető, csak a főmenü vagy egy másik mentés betöltése (`FOLYTATÁS`) érhető el.
17. Az eladási csúszka a `-`/`+` gombon kívül húzással és a sávra kattintással is állítható.
18. A tech tree húzással mozgatható, görgővel nagyítható, és jobbra görgetve minden szint elérhető; a kijelölt technológia előfeltételei lilával, a ráépülők naranccsal kiemelődnek.
19. Egy épületre kattintva az infóablakban a termelés kikapcsolható és visszakapcsolható; kikapcsolva az épület nem fogyaszt, nem termel, nem szennyez és nem fizet szén-díjat. A kevés energia miatt leállt épület akkor kapcsolható vissza, ha a termelési többlet vagy 5 percnyi tárolt energia fedezi; addig a gomb tiltott, és mutatja a hiányt és a szükséges tárolt energiát.
20. Szennyező épület vagy gáztisztító lerakásakor a sáv megmutatja, hogyan változik a 20%-ig hátralévő napok száma.
21. A `BUILDINGS` oldal nyila a kamerát az épületre viszi; a bekapcsolt szem jelölőt tesz a képernyő szélére, az épület irányában.
22. Esőben a szélerőmű, hótakaró alatt a napelem állapota „Áll”, és nem termel; derült időben újra termel.
23. A tiszta épületek ára a `BUILD` kártyán a napokkal és a megépített tiszta erőművekkel csökken (legfeljebb a listaár 40%-áig), a kedvezmény százaléka látszik.
24. A `SETTINGS` lap alján a játék seedje látszik, és másolható.
25. Többjátékos módban: más játékos épületére kattintva az adatablak mutatja a tulajdonost és az adatokat, de kikapcsolás és lebontás gomb nincs; a saját épületen `SAJÁT` jelzés és a gombok vannak; a pályán az egér alatti épület alapja körül a tulajdonos színével keret jelenik meg. Egyjátékos módban az ablak és a pálya változatlan.
26. Többjátékos módban a `RANKING` lap a `TUTORIAL` felett áll, pénz szerint rendezve mutatja a játékosokat (termékláncok szerinti épületszám, CO₂ %, bevétel/perc, szakosodás, állapot); a goto ikon bezárja az irányítópultot, és a kamerát a játékos kezdőhelyére viszi. Egyjátékos módban a lap nincs.
27. Többjátékos módban a HUD kis játékoslistájának egy sorára kattintva a kamera a játékos kezdőhelyére ugrik.

A beállításokra, a mentésre és a kilépésre vonatkozó feltételek a [pause menüben](./pause-menu.md#elfogadási-feltételek) vannak.

## Nyitott kérdések

- A három látótávolság-fokozat méterértékei (méréssel beállítandó).
- A kártyák részecskéi a `PARTICLE QUALITY` keretbe számítsanak-e? **(javaslat)** Igen.
- A ranglista „bevétel / perc” oszlopának időablaka: **(javaslat)** az utolsó játéknap. A szimulációnak játékosonként mentenie kell hozzá a bevételt, hogy a ranglista minden böngészőben ugyanazt mutassa.
