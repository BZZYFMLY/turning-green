# Új játék képernyő

> **Állapot:** a projekt gazdája 2026-12-08-án jóváhagyta a képernyő felépítését. A **(javaslat)** jelölésű pontok kiegészítések, amelyeket még nem hagyott jóvá. Az `EGYJÁTÉKOS` fül a seeddel és a helyi mentésekkel most megvalósítható. A Google-belépés és a felhős mentések a [C terv](../plans/multiplayer-plan-firebase-only.md) 5. fázisában, a `TÖBBJÁTÉKOS` fül és a lobby a 6. fázisban készül el; ezek egyelőre **csak specifikáció**.

A felület szövegei angolul és magyarul jelennek meg (a nyelv a [beállításokban](./pause-menu.md#settings) választható).

Kapcsolódó specek: [Főmenü](./main-menu.md) · [Menürendszer](./ui_menu-sys.md) · [Többjátékos mód](./multiplayer.md) · [Pause menü](./pause-menu.md) · [Irányítópult](./dashboard.md)

## Megnyitás

- **Jóváhagyva:** a főmenü `NEW GAME` (`ÚJ JÁTÉK`) gombja nem indít azonnal játékot: ezt a képernyőt nyitja meg. Ez külön Phaser scene ([tech stack](./tech-stack.md#jóváhagyott-döntések)).
- **Jóváhagyva (2026-12-08):** a mentések és a `CONTINUE` (`FOLYTATÁS`) gomb a főmenüből ide, az `EGYJÁTÉKOS` fülre költöznek ([mentések](#mentések)). Minden játék innen indul vagy töltődik be.
- **(javaslat)** Mivel a gomb most már a betöltést is ide vezeti, a főmenüben a felirata `PLAY` (`JÁTÉK`) lesz a `NEW GAME` helyett, és a képernyő címe is `PLAY` (`JÁTÉK`).
- **(javaslat)** A `BACK` (`VISSZA`) gomb és az `Esc` visszavisz a főmenübe. A képernyő a főmenü megjelenését követi: sötétkék háttér fehér négyzethálóval, világoskék kiemelés.

## Elrendezés

```
+--------------------------------------------------------------------------+
|  ÚJ JÁTÉK                                     (kép) Név#1234  KILÉPÉS   |
|                                               vagy: [ BELÉPÉS GOOGLE-LEL ]|
|   [ EGYJÁTÉKOS ]  [ TÖBBJÁTÉKOS ]                                        |
|   ----------------------------------------------------------------       |
|                                                                          |
|   a kiválasztott fül tartalma                                            |
|                                                                          |
|                                                                          |
|   [ VISSZA ]                                              [ START > ]    |
+--------------------------------------------------------------------------+
```

- **Jóváhagyva:** felül két fül vált a módok között: `SINGLE PLAYER` / `MULTIPLAYER` (`EGYJÁTÉKOS` / `TÖBBJÁTÉKOS`). Alattuk a kiválasztott mód beállításai, lent a `VISSZA` és a `START` gomb.
- **(javaslat)** A képernyő mindig az `EGYJÁTÉKOS` füllel nyílik.
- **(javaslat)** A `START` gomb a többjátékos fülön nem látszik: ott a szoba gombjai vezetnek tovább (lásd lent).

## Fiók (jobb felső sarok)

- **Jóváhagyva:** a Google-belépés a képernyő **jobb felső sarkában** van, mindkét fülön látszik.
  - Kilépve: `SIGN IN WITH GOOGLE` (`BELÉPÉS GOOGLE-LEL`) gomb.
  - Belépve: a játékos színe, a választott neve (`Név#címke`, [többjátékos mód](./multiplayer.md#közösség)) és egy `SIGN OUT` (`KILÉPÉS`) gomb.
- Egyjátékos módhoz **nem kell** belépni; a többjátékos módhoz kötelező.
- **(javaslat)** A Google-fiók profilképe és valódi neve nem jelenik meg, csak a választott név és szín (a [többjátékos spec](./multiplayer.md#közösség) javaslata szerint).
- **(javaslat)** Az első belépés után egy kis ablak kéri a játékosnevet és a színt, mielőtt bármi mást lehetne csinálni a többjátékos fülön.
- A belépés a Firebase Authenticationnel készül (C terv, 5. fázis). Addig a gomb nem látszik.

## Egyjátékos fül

**Jóváhagyva:** új játékhoz a seeden kívül nincs más beállítás. A mentési helyet továbbra is az első mentéskor kell kiválasztani. **Jóváhagyva (2026-12-08):** a fül alsó részén a mentések vannak, a `FOLYTATÁS` gombbal.

Kilépve:

```
   ÚJ JÁTÉK
   PÁLYA SEEDJE  [ 1834201992        ] [🎲]                      [ START > ]
   Ugyanaz a seed ugyanazt a pályát adja.
   ------------------------------------------------------------------------
   MENTÉSEK EZEN A GÉPEN
   [    MENTÉS 1    ]  [    MENTÉS 2    ]  [    MENTÉS 3    ]
   [    12 NAP      ]  [     3 NAP      ]  [     ÜRES       ]
   [ SEED 1834201992]  [ SEED 77        ]  [                ]
                                                          [ FOLYTATÁS ]
```

Belépve (két külön rész, jóváhagyva):

```
   ÚJ JÁTÉK  (mint fent)
   ------------------------------------------------------------------------
   MENTÉSEIM A FIÓKBAN (4/10)
   Név                     Nap   Pénz       CO₂     Seed         Mentve
   Szénkirály – 42. nap     42   $48 210    12,4%   1834201992   ma 14:05     [🗑]
   Zöld próba               17   $9 300      2,1%   77           tegnap 21:40 [🗑]
   ...
   MENTÉSEK EZEN A GÉPEN
   [    MENTÉS 1    ]  [    MENTÉS 2    ]  [    MENTÉS 3    ]
                                                          [ FOLYTATÁS ]
```

### Seed

- **Jóváhagyva:** a seed **egész szám** egy szövegmezőben. Alapból véletlen; mellette egy **kocka** gomb újat sorsol. Beírható és bemásolható, így egy jó pálya megosztható.
- A seedből jön a pálya minden eleme: települések, utak, erdők, dombok, hegyek, díszítések és az időjárás-naptár ([pálya](./buildings-and-tech-tree.md#pálya)). Ugyanaz a seed mindig ugyanazt a pályát adja.
- **(javaslat)** Érvényes érték: **0 és 2 147 483 647 között**. A mező a szóközöket és az ezreselválasztókat elhagyja. Érvénytelen értéknél a mező piros keretet kap, alatta rövid magyarázat áll, és a `START` inaktív.
- **(javaslat)** A mező alatt kis szürke szöveg: `THE SAME SEED ALWAYS GIVES THE SAME MAP.` (`UGYANAZ A SEED UGYANAZT A PÁLYÁT ADJA.`).
- A `START` a megadott seeddel új játékot indít, ugyanúgy, mint eddig a `NEW GAME`.

### A seed később is látszik

**Jóváhagyva:** a futó vagy mentett játék seedje három helyen látszik:

| Hely | Megjelenés |
|---|---|
| [Pause menü](./pause-menu.md#elrendezés) | `SEED: 1834201992`, mellette másolás gomb |
| [Mentési kártya](./main-menu.md#mentési-kártyák) a főmenüben | a napok száma alatt, kisebb, halványabb betűvel |
| [Irányítópult](./dashboard.md#settings-lap-alja) | **(javaslat)** a `BEÁLLÍTÁSOK` lap alján, másolás gombbal |

## Mentések

### Helyi mentések (ezen a gépen)

- **Jóváhagyva (2026-12-08):** a három mentési kártya (`SAVE 1–3`) a főmenüből ide került, változatlan szabályokkal: a böngészőben (`localStorage`) tárolódnak, a kártya a mentés napjait és **seedjét** mutatja, üresen `EMPTY` (`ÜRES`).
- Belépés nélkül csak ez a rész látszik. Belépve is megmarad, a felhős lista alatt.
- A kártya kattintással kiválasztható; a kiválasztás önmagában nem csinál semmit.

### Felhős mentések (belépve)

- **Jóváhagyva (2026-12-08):** belépve a játék a **fiókba** (Firebase) is ment. Ilyenkor a három doboz felett a **fiók mentéseinek listája** látszik; a két rész külön marad (a helyi mentések nem kerülnek át maguktól).
- **Legfeljebb 10** felhős mentés lehet fiókonként (jóváhagyva). Tele listánál új mentéshez egy meglévőt felül kell írni vagy törölni.
- **A mentés neve (jóváhagyva):** mentéskor névmező van, alapból `Game – day 42` (`Játék – 42. nap`). **(javaslat)** Legfeljebb 40 karakter; a trágárságszűrő itt is működik.
- **A lista sorai (jóváhagyva):** név, napok, pénz, CO₂ %, seed, a mentés ideje; legfelül a legfrissebb. A sor kattintással kiválasztható.
- **(javaslat)** A sor végén kuka ikon törli a mentést, megerősítés után.
- **(javaslat)** A lista a fiókból töltődik be; amíg tölt, `LOADING…` (`BETÖLTÉS…`) áll a helyén. Kapcsolat nélkül: `CLOUD SAVES ARE NOT AVAILABLE` (`A FELHŐS MENTÉSEK NEM ÉRHETŐK EL`); a helyi mentések ilyenkor is használhatók.
- **(javaslat)** A felhős mentést más gépen is be lehet tölteni ugyanazzal a fiókkal; a játék ugyanúgy folytatódik, mert a mentés a teljes játékállapotot tartalmazza.
- Tárolás: a Firebase Realtime Database-ben, a játékos saját ágában (`saves/{uid}/{mentésId}`): a név, a lista adatai és a teljes mentés (`GameState`). Csak a játékos maga olvashatja és írhatja ([C terv, 5.2](../plans/multiplayer-plan-firebase-only.md)).

### Folytatás

- **Jóváhagyva (2026-12-08):** a `CONTINUE` (`FOLYTATÁS`) gomb ide költözött: a kiválasztott mentést tölti be, legyen az helyi kártya vagy felhős sor.
- **(javaslat)** Egyszerre egy mentés lehet kiválasztva a két részből együtt; a `FOLYTATÁS` addig halvány és inaktív, amíg nincs kiválasztva nem üres mentés.
- **(javaslat)** A képernyő megnyitásakor a legutóbb mentett játék van kiválasztva, így egy kattintás a folytatás.

### Mentés játék közben

A [pause menü](./pause-menu.md#create-save) mentési ablaka ugyanezt a két részt mutatja: belépve a felhős listát (új mentés névvel, vagy egy meglévő felülírása) és a három helyi kártyát; kilépve csak a helyi kártyákat.

## Többjátékos fül (csak specifikáció)

### Kilépve

- **Jóváhagyva:** a fül közepén rövid szöveg: `MULTIPLAYER NEEDS A GOOGLE ACCOUNT.` (`A TÖBBJÁTÉKOS JÁTÉKHOZ GOOGLE-FIÓKKAL KELL BELÉPNI.`), alatta nagy `SIGN IN WITH GOOGLE` gomb (ugyanaz, mint a jobb felső sarokban).

### Belépve

**Jóváhagyva:** szoba létrehozása, csatlakozás kóddal, gyors játék, a nyilvános szobák listája és a kapott meghívók.

```
   [ SZOBA LÉTREHOZÁSA ]   [ GYORS JÁTÉK ]   Kód: [ ______ ] [ CSATLAKOZÁS ]

   MEGHÍVÓK
   Anna#2231 meghívott: „Délutáni meccs”  2/4        [ ELFOGAD ] [ ELUTASÍT ]

   NYILVÁNOS SZOBÁK
   Név                    Létrehozó      Játékosok   Seed          
   Zöld völgy             Bence#0412     3/4         991204         [ BELÉPÉS ]
   ...
```

| Elem | Működés |
|---|---|
| `CREATE ROOM` (`SZOBA LÉTREHOZÁSA`) | ablakot nyit: szoba neve, láthatóság (nyilvános / csak meghívással), játékosok száma (2–4), seed; utána a [lobby](#lobby) jön |
| `QUICK MATCH` (`GYORS JÁTÉK`) | egy nyilvános, lobbyban álló, szabad hellyel rendelkező szobába tesz (lásd lent) |
| kódmező + `JOIN` (`CSATLAKOZÁS`) | a meghívókóddal vagy a meghívó linkből kapott kóddal belép a szoba lobbyjába |
| `INVITES` (`MEGHÍVÓK`) | barátoktól kapott meghívók: elfogad (a lobbyba visz) vagy elutasít |
| `PUBLIC ROOMS` (`NYILVÁNOS SZOBÁK`) | a lobbyban álló nyilvános szobák: név, létrehozó, létszám, seed; `JOIN` gomb, ha van szabad hely |

- **Jóváhagyva:** a **seedet a szoba létrehozója állítja** (ugyanaz a mező kockával, mint egyjátékos módban), és a lobbyban még módosíthatja; a többiek látják.
- **(javaslat)** Gyors játék: a legrégebben várakozó nyilvános szobába kerül a játékos, amelyben van szabad hely. Ha nincs ilyen, a játék létrehoz egy új nyilvános, 4 fős szobát véletlen seeddel, és a játékos lesz a létrehozója.
- **(javaslat)** A szobák listája élőben frissül; egy szoba eltűnik belőle, amint elindult a játék, betelt, vagy a létrehozó bezárta.
- **(javaslat)** Egy játékos egyszerre csak egy szobában lehet.

### Lobby

**Jóváhagyva:** külön képernyő (külön Phaser scene), ahol a játékosok az indításra várnak.

```
   „Zöld völgy”      Kód: K7Q2MD [MÁSOL]  [LINK MÁSOLÁSA]        Seed: 991204 [🎲]
   ------------------------------------------------------------------------------
   ● Bence#0412   (létrehozó)   KÉSZ          |  szobachat
   ● Anna#2231                  KÉSZ          |  Anna: sziasztok
   ● Csaba#7781                 vár…          |  ...
   ○ üres hely   [ BARÁT MEGHÍVÁSA ]          |  [ üzenet ... ] [KÜLD]
   ------------------------------------------------------------------------------
   [ KILÉPÉS ]                         [ KÉSZ ]      [ INDÍTÁS ] (csak a létrehozónak)
```

- Játékoslista: szín, név, a létrehozó jelölése, `KÉSZ` / `VÁR` állapot; üres helyen `INVITE FRIEND` (`BARÁT MEGHÍVÁSA`).
- A meghívókód és a meghívó link másolható.
- A seed látszik. **Jóváhagyva:** a létrehozó itt is módosíthatja; **(javaslat)** ilyenkor mindenki `KÉSZ` jelzése törlődik.
- Szobachat a [többjátékos spec](./multiplayer.md#közösség) szabályaival (trágárságszűrő, 200 karakter, 1 üzenet/mp).
- Az `INDÍTÁS` csak a létrehozónál látszik, és csak akkor aktív, ha legalább 2 játékos van, és mindenki `KÉSZ`.
- **(javaslat)** A létrehozó kirúghat egy játékost a lobbyból (a játék indulása előtt).
- **(javaslat)** Ha a létrehozó kilép a lobbyból, a szoba megszűnik, és a többiek visszakerülnek a `TÖBBJÁTÉKOS` fülre egy rövid üzenettel.
- Indításkor mindenki ugyanazzal a seeddel és a lobby sorrendjével (a létrehozó az első) kerül a játékba ([többjátékos mód](./multiplayer.md#kezdés-és-hely-a-pályán)).

## Elfogadási feltételek

Most (egyjátékos fül):

1. A főmenü `NEW GAME` gombja az új játék képernyőt nyitja; a `VISSZA` és az `Esc` visszavisz a főmenübe.
2. A seed mező véletlen számmal nyílik; a kocka új számot sorsol; beírt vagy bemásolt érvényes seeddel a `START` ezzel a seeddel indít játékot.
3. Ugyanazzal a seeddel két új játék ugyanazt a pályát adja (települések, utak, erdők, díszítések, időjárás).
4. Érvénytelen seednél a `START` inaktív, és a mező jelzi a hibát.
5. A futó játék seedje a pause menüben és az irányítópulton látszik és másolható; a mentési kártya a napok alatt mutatja.
6. A három helyi mentési kártya és a `FOLYTATÁS` az `EGYJÁTÉKOS` fülön van (a főmenüben nincsenek); kiválasztott kártya után a `FOLYTATÁS` a mentést tölti be.

Később (C terv 5–6. fázis):

7. Belépve a helyi kártyák felett a fiók mentéseinek listája látszik (legfeljebb 10, névvel, napokkal, pénzzel, CO₂-vel, seeddel és mentési idővel); egy felhős mentés kiválasztva a `FOLYTATÁS`-sal betölthető, másik gépen is; játék közben a pause menüből névvel menthető a fiókba.
8. Kilépve a `TÖBBJÁTÉKOS` fül csak a belépésre hívó szöveget és a Google-belépés gombot mutatja; belépés után a jobb felső sarokban a választott név és szín látszik.
9. Szobát lehet létrehozni, kóddal és meghívóval belépni, gyors játékkal szobába kerülni; a lobbyban a létrehozó akkor indíthat, ha mindenki kész.

## Nyitott kérdések

- A javaslatok jóváhagyása: a `PLAY` felirat, seed tartománya és hibajelzése, a felhős mentések törlése és kapcsolat nélküli állapota, a legutóbbi mentés előválasztása, a `BACK` / `Esc`, a gyors játék szabálya, a kirúgás, a létrehozó kilépése, egyszerre egy szoba.
- Kapjon-e a többjátékos szoba is nevet a játék közben (pl. a HUD-on vagy a ranglista fejlécén)?
