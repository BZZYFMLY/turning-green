# Irányítópult (játék közbeni menü)

A játék közbeni felület nem csak a szokásos menüfunkciókra való, ezért a neve **irányítópult**. A felület szövegei angolul jelennek meg. A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Főmenü](./main-menu.md) · [Épületek és tech tree](./buildings-and-tech-tree.md)

Látványterv: [Base44 előnézet](https://app.base44.com/apps/6b117293e7aaa7a2fa0c9a09/editor/preview). A korábbi kézi vázlatoktól eltérő pontokban ez a leírás az irányadó.

## Elrendezés

Két rész: balra a navigáció, jobbra a kiválasztott oldal tartalma.

```
+----------------+-----------------------------------------[X]-+
| STATISTICS     |                                             |
| TECH TREE      |          a kiválasztott oldal tartalma      |
| BUILD          |                                             |
| MENU           |                                             |
+----------------+---------------------------------------------+
```

- Jobb felül `X` gomb zárja be az irányítópultot.
- **(javaslat)** Az `Esc` billentyű nyitja és zárja.
- **Jóváhagyva:** a játék az irányítópult mögött is fut. `PAUSE` / `START` gomb van az irányítópulton és a HUD-on is.
- **Jóváhagyva:** 1 játéknap 2 valós perc; bezárt játéknál az idő nem telik.
- A termelést a játékos építéssel és rombolással szabályozza; az épületeknek nincs ki/be kapcsolója.

## HUD (állandó kijelző)

**Jóváhagyva:** a pályán mindig látszik:

- a pénz;
- az energiamérleg;
- az egyetlen, összesített [CO₂-pontszám](./game-dilemma.md#co₂-szám-a-hud-on);
- a játékban eltelt napok száma;
- a `PAUSE` / `START` gomb.

## Kamera és irányítás

**Jóváhagyva:** a kamera szabadon mozgatható, de nem vihető a föld alá, és nem vihető be épületekbe vagy járművekbe.

| Művelet | Vezérlés |
|---|---|
| Mozgatás | `WASD` vagy egérhúzás |
| Zoom | egérgörgő |
| Forgatás | `Q` / `E` |
| Dőlésszög | **(javaslat)** jobb egérgombos húzás |

## Statistics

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

### Eladás

A diagram mellett minden termékkategóriához tartozik egy sor:

```
(szín) ENERGY                 240
       [-] [██████████░░░░░░] [+]   [SELL]
```

- A csúszka színe megegyezik a termék jelölőszínével.
- A csúszka felett a készlet mennyisége látható.
- A csúszkának nincs húzható fogantyúja: a `-` és `+` gombbal állítható, hogy a sáv mekkora része legyen kitöltve.
- A `SELL` a kitöltött résznek megfelelő mennyiséget adja el az [alapáron](./buildings-and-tech-tree.md#alapárak).
- Bevétel **csak kézi eladásból** származik; automatikus bevétel nincs. (A [`DESTROY`](#lehelyezett-épület) visszatérítése nem bevétel.)
- **Jóváhagyva:** termékenként működési tartalék állítható, alapból 5 percnyi fogyasztás; a `SELL` a tartalék alá nem enged. Így a játékos nem akaszthatja el véletlenül a saját termelését.
- **(javaslat)** Egy gombnyomás a készlet 10%-át adja hozzá vagy veszi el.

### Központi, nem eladható készletek

Az irányítópult read-only módon mutatja a központi uránérc-, reaktorfűtőanyag- és kiégettfűtőelem-készlet mennyiségét. Ezek nem jelennek meg az eladási sorokban, és nem adhatók el. A kiégett fűtőelemnél a kijelzett mennyiség mellett a központi kapacitáslimit is látható (100 egység).

### Épületkártyák

A diagram és az eladási sorok alatt hosszúkás kártyák sorakoznak egymás alatt, a tartalmi terület teljes szélességében. Minden megépített **épülettípusnak** egy kártyája van, ezekkel az adatokkal:

- darabszám;
- termelőosztály (kategória);
- mit és mennyit termel;
- mit és mennyit használ fel a termeléshez (alapanyag);
- mi kell a működéséhez (energia, üzemanyag).

## Tech Tree

- Itt látható az összes megépíthető épület és a köztük lévő függőségek. Lásd: [Épületek és tech tree](./buildings-and-tech-tree.md).
- A technológiák pénzért vásárolhatók meg (feloldás).
- A megvett technológia megjelenik a `BUILD` oldalon.
- A feloldások mentésenként külön tárolódnak.
- **(javaslat)** Egy technológia csak akkor vehető meg, ha az előfeltételei már fel vannak oldva.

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
- **(javaslat)** A modell lassan forog, és ha van animációs klipje, az lejátszódik. A forgatás ugyanabból a játékhurokból frissül, legfeljebb 30 kép/mp-cel; ha ez sem tartható, ritkábban.
- **(javaslat)** A kártyákon pixel ratio 1, nincs árnyék és utófeldolgozás. A betöltött modell a pálya példányaival közös forrásból származzon, kártyánkénti újratöltés nélkül.
- **(javaslat)** Amíg az irányítópult eltakarja a pályát, a pálya rajzolása ritkítható; a játéklogikát ez nem érinti.

### Építés menete

1. Első kattintás a kártyára: a bal alsó `PRICE` felirat `PURCHASE`-re vált, mellette az ár.
2. Második kattintás: az irányítópult bezárul, és megjelenik az épület átlátszó előnézete (ghost), amely követi az egeret.
3. Kattintás a pályán: az épület véglegesen lekerül.
4. `SHIFT` nyomva tartásával további kattintásokkal több ugyanilyen épület helyezhető le.

- **(javaslat)** A pénz lerakáskor vonódik le, darabonként.
- **(javaslat)** Jobb kattintás vagy `Esc` megszakítja az elhelyezést, költség nélkül.
- **(javaslat)** Ha nincs elég pénz, vagy a hely foglalt, a ghost piros, és az épület nem rakható le.

### Lehelyezett épület

Az épületre kattintva a kurzor mellett kis ablak jelenik meg az épület adataival, alatta egy gombbal:

| Gomb | Működés |
|---|---|
| `DESTROY` | Lerombolja az épületet, és visszaadja a rá kifizetett pénz felét |

Épületfejlesztés (`UPGRADE`) az első verzióban **nincs** (jóváhagyva).

## Menu

### Settings

| Beállítás | Vezérlő |
|---|---|
| `MAIN VOLUME` | csúszka |
| `MUSIC VOLUME` | csúszka |
| `SFX VOLUME` | csúszka (effektek hangereje) |
| `MUSIC` | `ON / OFF` kapcsoló |
| `SENSITIVITY` | csúszka (kamera érzékenysége) |
| `FOV` | csúszka (kamera látószöge) |
| `RENDER DISTANCE` **(javaslat: felirat)** | háromállású csúszka (közeli / **közepes**, alapérték / távoli): a [végtelen pályából](./buildings-and-tech-tree.md#pálya) renderelt látótávolság |
| `PARTICLE QUALITY` **(javaslat: felirat)** | csúszka: a [füst és a részecskék](#füst-és-részecskék) grafikai igénye |
| `SHADOWS` | választó: az [árnyékok](#árnyékok) minősége |

A beállítások alatt két gomb: `CREATE SAVE` és `QUIT TO MAIN MENU`.

#### Füst és részecskék

A játékos csúszkán állíthatja, mekkora grafikai igényű legyen a füst és a többi részecske. A csúszka kizárólag a látványt módosítja: a termelést, az energiát és a szennyezés értékeit nem.

A füst és a részecskék a játék **kötelező alapfunkciója**: alapból be vannak kapcsolva (`MEDIUM`, [gyenge gépen](#gyenge-gépek) `LOW`), a játékos pedig `OFF`-ra állíthatja őket.

- **(javaslat)** Felirat: `PARTICLE QUALITY`; a csúszka mellett az aktuális állás neve látható.
- Öt fix állás, balról jobbra, az egyszerre élő részecskék felső korlátjával:

| Állás | Részecskék egyszerre, legfeljebb | Megjegyzés |
|---|---:|---|
| `OFF` | 0 | nincs füst és részecske |
| `LOW` | 500 | a leggyengébb gépekre |
| `MEDIUM` | 1 500 | **alapérték**; GPU nélküli gépen is jól kell futnia |
| `HIGH` | 3 000 | erősebb gépekre |
| `ULTRA` | 4 000 | erősebb gépekre |

- **(javaslat)** `OFF` felett minden látható, működő füsthely füstöl; kisebb fokozaton ritkábban, de nem némul el. A jelölt füsthelyek: [környezet](./environment.md).
- **(javaslat)** A legalsó állásban (`OFF`) semmilyen füst, gőz, por vagy időjárás-részecske nem jelenik meg és nem is számolódik. A modellek animációi és a felület számadatai változatlanul látszanak.
- **(javaslat)** A változás azonnal érvényesül, újraindítás nélkül.
- **(javaslat)** Tárolás: eszközszintű beállításként a böngésző `localStorage`-ában (projekt-előtagú kulccsal), nem mentésenként; hiányzó vagy érvénytelen érték esetén `MEDIUM`.
- Az állások, a részecskeszámok és a `MEDIUM` alapérték jóváhagyottak; a számok mérés nélküli becslések. Gyenge gépen eltérő az induló érték, lásd [Gyenge gépek](#gyenge-gépek). A renderelés részletei: [Fény, árnyék és részecskék](./lighting-shadows-particles.md).

#### Árnyékok

Az árnyékok minősége a menüben külön beállítás, a részecske-csúszkától független. Csak a látványt módosítja.

| Állás (jóváhagyva) | Árnyék |
|---|---|
| `OFF` | nincs árnyék |
| `LOW` | lágy folt az épületek alatt; **alapérték** |
| `MEDIUM` | valódi napárnyék (1024-es árnyéktérkép), erősebb gépekre |

- **Jóváhagyva:** felirat: `SHADOWS`.

**Jóváhagyva:** a játék mindig kitölti a teljes böngészőablakot, átméretezéskor is. Külön felbontásbeállítás nincs.
- **(javaslat)** A változás azonnal érvényesül; tárolása a részecske-csúszkáéval azonos módon, eszközszinten történik.

#### Gyenge gépek

Ha a gép gyenge, mert a böngésző grafikus gyorsítás nélkül, szoftveresen rajzol, a játék automatikusan `LOW` részecske-fokozaton, **árnyék nélkül** (`OFF`) és közeli látótávolsággal indul.

- **(javaslat)** Ez csak az induló érték: a játékos átállíthatja, és a mentett saját beállítása az elsődleges.
- **(javaslat)** A szoftveres rajzolás felismerésének módját fejlesztéskor kell kiválasztani és kipróbálni.

### Create Save

Külön ablakban ugyanaz a három mentési kártya jelenik meg, mint a [főmenüben](./main-menu.md#mentési-kártyák). A kártyát ki kell választani, majd a jobb alsó gombbal végrehajtani a műveletet.

| Kiválasztott hely | Jobb alsó gombok |
|---|---|
| Üres | `SAVE GAME` |
| Foglalt | `REMOVE SAVE` és `OVERWRITE`, mindkettő megerősítéssel |

A mentés tárolásáról lásd: [Mentés tárolása és fiók](./main-menu.md#mentés-tárolása-és-fiók).

### Quit to Main Menu

Megerősítő ablak kérdezi meg, hogy elmented-e a játékállást. **(javaslat)** Szövege: `SAVE BEFORE QUITTING?`

| Gomb (balról jobbra) | Működés |
|---|---|
| `THANKS, NAH` | Mentés nélkül visszatér a főmenübe |
| `YES, SURE` | Megnyitja a `CREATE SAVE` ablakot |

- **(javaslat)** A `YES, SURE` utáni sikeres mentést követően a játék a főmenübe lép; az ablak bezárása visszavisz a játékba.

## Elfogadási feltételek

1. A négy navigációs pont a jobb oldali tartalmat váltja.
2. `SELL` után a készlet csökken, a pénz az eladott mennyiség árával nő, a diagram frissül; a működési tartalék alá nem lehet eladni.
3. A Tech Tree-ben megvett technológia megjelenik a `BUILD` oldalon, de másik mentésben nem.
4. A kártyára kétszer kattintva ghost jelenik meg; kattintásra az épület lekerül, `SHIFT`-tel több is.
5. `DESTROY` a kifizetett összeg felét visszaadja.
6. Nyitott irányítópultnál a játék fut; `PAUSE` megállítja, `START` újraindítja, a HUD-ról is.
7. Foglalt mentési hely nem íródik felül és nem törlődik megerősítés nélkül.
8. A `Settings` alatt a füst és a részecskék grafikai igénye csúszkán állítható; a változás a pályán látszik, a beállítás az oldal újratöltése után is megmarad, a játékmeneti értékek nem változnak.
9. A `Settings` alatt az árnyék külön állítható; a változás a pályán látszik, és a beállítás az oldal újratöltése után is megmarad.
10. Grafikus gyorsítás nélküli böngészőben, mentett beállítás nélkül a játék `LOW` részecske-fokozaton, árnyék nélkül indul.
11. GPU nélküli gépen az alapbeállítás legalább 30 kép/mp-et ad (a mérési körülmények: [tech stack](./tech-stack.md#teljesítmény)).
12. A `BUILD` oldal minden látható kártyáján élő, canvasra rajzolt 3D modell látszik.
13. **(javaslat)** GPU nélküli gépen a `BUILD` oldal görgetés közben is tartja a legalább 30 kép/mp-et; a kártyák száma nem növeli a WebGL-kontextusok számát, és a nem látható kártyák nem rajzolódnak.
14. A HUD mindig mutatja a pénzt, az energiamérleget, az összesített CO₂-számot és a napok számát.
15. Az effektek hangereje a zenétől külön állítható.
16. Megtelt raktáraknál a készlet nem nő tovább.
17. A látótávolság állítása a pályán azonnal látszik, és a játékmeneti értékeket nem változtatja.
18. A kamera nem kerül a föld alá, és nem hatol be épületbe vagy járműbe.
19. A játék a teljes böngészőablakot kitölti, átméretezés után is.
20. A `BUILD` kártyák füstjelölős modelljei füstölnek.

## Nyitott kérdések

- A három látótávolság-fokozat méterértékei (méréssel beállítandó).
- A kártyák részecskéi a `PARTICLE QUALITY` keretbe számítsanak-e? **(javaslat)** Igen.
