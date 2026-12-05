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

## Statistics

### Kördiagram

A **raktárkészlet** megoszlását mutatja termékenként. **(javaslat)** A szeletek aránya az eladási értéken alapul, mert a különböző termékek egységei nem összemérhetők. Eladáskor a diagram azonnal frissül.

| Termék | Szín |
|---|---|
| Energy | zöld |
| Gas | szürke |
| Oil | bordó |
| Deliveries | narancssárga |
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
- Pénz **csak kézi eladásból** származik; automatikus bevétel nincs.
- **(javaslat)** Egy gombnyomás a készlet 10%-át adja hozzá vagy veszi el.

### Központi, nem eladható készletek

Az irányítópult read-only módon mutatja a központi uránérc-, reaktorfűtőanyag- és kiégettfűtőelem-készlet mennyiségét. Ezek nem jelennek meg az eladási sorokban, és nem adhatók el. A kiégett fűtőelemnél a kijelzett mennyiség mellett a központi kapacitáslimit is látható; a limit pontos értékét játék tesztelésekor kell meghatározni.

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
|  3D    |  Needs: 3 energy                 |
|  kép   |  Average output: 8 oil           |
|        |  PRICE        $ ...              |
+--------+----------------------------------+
```

- Balra négyzet alakú 3D-s kép az adott modellről, illetve a továbbfejlesztett változatáról.
- Mellette felül az épület neve, alatta a szükséges erőforrások, az átlagos termelés és az építési ár.

### Építés menete

1. Első kattintás a kártyára: a bal alsó `PRICE` felirat `PURCHASE`-re vált, mellette az ár.
2. Második kattintás: az irányítópult bezárul, és megjelenik az épület átlátszó előnézete (ghost), amely követi az egeret.
3. Kattintás a pályán: az épület véglegesen lekerül.
4. `SHIFT` nyomva tartásával további kattintásokkal több ugyanilyen épület helyezhető le.

- **(javaslat)** A pénz lerakáskor vonódik le, darabonként.
- **(javaslat)** Jobb kattintás vagy `Esc` megszakítja az elhelyezést, költség nélkül.
- **(javaslat)** Ha nincs elég pénz, vagy a hely foglalt, a ghost piros, és az épület nem rakható le.

### Lehelyezett épület

Az épületre kattintva a kurzor mellett kis ablak jelenik meg az épület adataival, alatta két gombbal:

| Gomb | Működés |
|---|---|
| `DESTROY` | Lerombolja az épületet, és visszaadja a rá kifizetett pénz felét |
| `UPGRADE` | A `BUILD` oldalra visz, ahol **ezt az egy példányt** lehet pénzért továbbfejleszteni |

- **(javaslat)** `UPGRADE` után a kiválasztott épület kártyája nyílik meg, a fejlesztett változat képével, adataival és árával.
- **(javaslat)** A `DESTROY` visszatérítése a fejlesztésekre költött pénz felét is tartalmazza.

## Menu

### Settings

| Beállítás | Vezérlő |
|---|---|
| `MAIN VOLUME` | csúszka |
| `MUSIC VOLUME` | csúszka |
| `MUSIC` | `ON / OFF` kapcsoló |
| `SENSITIVITY` | csúszka (kamera érzékenysége) |
| `FOV` | csúszka (kamera látószöge) |

A beállítások alatt két gomb: `CREATE SAVE` és `QUIT TO MAIN MENU`.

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
2. `SELL` után a készlet csökken, a pénz az eladott mennyiség árával nő, a diagram frissül.
3. A Tech Tree-ben megvett technológia megjelenik a `BUILD` oldalon, de másik mentésben nem.
4. A kártyára kétszer kattintva ghost jelenik meg; kattintásra az épület lekerül, `SHIFT`-tel több is.
5. `DESTROY` a kifizetett összeg felét visszaadja.
6. `UPGRADE` csak a kiválasztott példányt fejleszti.
7. Foglalt mentési hely nem íródik felül és nem törlődik megerősítés nélkül.

## Nyitott kérdések

- Megáll-e a játék, amíg az irányítópult nyitva van?
- Mit jelent pontosan a `Deliveries` kategória? Az [épülettáblázat](./buildings-and-tech-tree.md) termékei között nincs ilyen; lehet, hogy az **Áru** (goods) megfelelője.
- Hány fejlesztési szintje van egy épületnek, mit javít, és mennyibe kerül? Van-e minden szinthez külön 3D modell?
