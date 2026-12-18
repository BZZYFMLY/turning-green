# Új játék képernyő

> **Állapot:** a projekt gazdája 2026-12-08-án jóváhagyta a képernyő felépítését. A **(javaslat)** jelölésű pontok kiegészítések, amelyeket még nem hagyott jóvá. Az `EGYJÁTÉKOS` fül a seeddel és a helyi mentésekkel elkészült. A `TÖBBJÁTÉKOS` fül és a lobby alapváltozata is elkészült (2026-12-08): szoba létrehozása nyilvánosan vagy privátan, csatlakozás kóddal, a nyilvános szobák listája, lobby és közös indítás ([megvalósított rész](#megvalósítva-2026-12-08)). Helyben a Firebase-emulátoron, élesben a GitHub Pages változatban fut. A Google-belépés, a profil ([fiók](#fiók-jobb-felső-sarok)) és a [felhős mentések](#felhős-mentések-belépve) elkészültek (2026-12-11); **2026-12-11-től** a gyors játék, a meghívó barátnak, a szobanév és a létszám, a szobalink és a lobby többi része (`KÉSZ`, kirúgás) is elkészült.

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
- A belépés a Firebase Authenticationnel készül (C terv, 5. fázis). Firebase-beállítás nélkül a fiókrész nem látszik.
- **Megvalósítva (2026-12-11):**
  - Kilépve a jobb felső sarokban `BELÉPÉS GOOGLE-LEL`; a Google felugró ablakban kér fiókot. Ha az ablakot bezárják vagy a böngésző letiltja, piros üzenet jelzi.
  - Belépve: a Google-profilkép a választott szín gyűrűjében (kép nélkül színes pötty), `Név#1234` a választott színnel (rákattintva a névválasztó ablak nyílik) és `KILÉPÉS`.
  - **Vendégmód (döntés 2026-12-16, [többjátékos spec](./multiplayer.md#áttekintés)):**
    - Belépés nélkül a játékos automatikusan vendég.
    - A sarokban a neve mellett `KILÉPÉS` helyett `BELÉPÉS GOOGLE-LEL` áll; a Cloudflare- és CrazyGames-változatban `BELÉPÉS CRAZYGAMES-SZEL`.
    - Kilépés után: `BELÉPÉS …` és `JÁTÉK VENDÉGKÉNT`, a többjátékos fülön is.
  - **Névválasztó ablak:** `JÁTÉKOSNEVED`, névmező, rövid szabály, a 8 szín, `MENTÉS` (és `MÉGSE`, ha már van név). Az első belépéskor magától nyílik, és nem zárható be, amíg nincs név. Hibák: túl rövid, túl hosszú, nem engedett karakter, trágár név, nincs szabad címke, mentési hiba.
  - **CrazyGames-csomag (2026-12-17):** nincs névválasztás. A nevet a játék adja: CG-fiókkal a CG-felhasználónév (a pontot `_` helyettesíti, legfeljebb 20 karakter), vendégnek `Guest`, mindkettő a szokásos `#címkével`. Az ablakban a név nem szerkeszthető, csak a szín. A CG-név változását a játék minden indításkor átveszi ([CrazyGames-csomag](./crazygames.md#fiók-mentés)). A Firebase-változatban a névválasztás változatlan.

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
- A seedből jön a pálya minden eleme: a terep (hegyek, víz, tájegységek), a települések, az úthálózat, a növényzet, a kezdőhelyek és az időjárás-naptár ([terep](./buildings-and-tech-tree.md#terep)). Ugyanaz a seed mindig ugyanazt a pályát adja.
- **(javaslat)** Érvényes érték: **0 és 2 147 483 647 között**. A mező a szóközöket és az ezreselválasztókat elhagyja. Érvénytelen értéknél a mező piros keretet kap, alatta rövid magyarázat áll, és a `START` inaktív.
- **(javaslat)** A mező alatt kis szürke szöveg: `THE SAME SEED ALWAYS GIVES THE SAME MAP.` (`UGYANAZ A SEED UGYANAZT A PÁLYÁT ADJA.`).
- A `START` a megadott seeddel új játékot indít, ugyanúgy, mint eddig a `NEW GAME`.

### Pályaméret

- **(2026-12-17, [terep-integráció](../plans/done/terrain-integration-plan.md) 7.)** A seed mellett (a kocka után) egy gomb a pálya méretével: `MAP 5 KM` (`PÁLYA 5 KM`). Egy kattintás a következő méretre vált: 2 km, 3,5 km, 5 km, 7 km (a kezdőhelyek távolsága; [pálya](./buildings-and-tech-tree.md#terep)), majd újra a legkisebb. Az egérmutató alatt a súgósorban a méret neve és az, hogy a nagyobb pálya tovább készül.
- Alapból 5 km; a választás az oldal bezárásáig megmarad.
- Az egyjátékos és a többjátékos fülön is ott van; a többjátékos fülön az új szoba (és a gyors játék új szobája) ezzel a mérettel jön létre. A szobalistában a sorok a méretet is mutatják.

### A seed később is látszik

**Jóváhagyva:** a futó vagy mentett játék seedje három helyen látszik:

| Hely | Megjelenés |
|---|---|
| [Pause menü](./pause-menu.md#elrendezés) | `SEED: 1834201992`, mellette másolás gomb |
| [Mentési kártya](./main-menu.md#mentési-kártyák) a főmenüben | a napok száma alatt, kisebb, halványabb betűvel |
| [Irányítópult](./dashboard.md#settings-lap-alja) | **(javaslat)** a `BEÁLLÍTÁSOK` lap alján, másolás gombbal |

## Mentések

### Helyi mentések (ezen a gépen)

- **Jóváhagyva (2026-12-08):** a három mentési kártya (`SAVE 1–3`) a főmenüből ide került, változatlan szabályokkal: a böngészőben (`localStorage`) tárolódnak, a kártya a mentés napjait és **seedjét** mutatja (2026-12-17-től a pálya méretét is), üresen `EMPTY` (`ÜRES`).
- **Régi pálya (2026-12-17):** a sík pálya mentései (pályaváltozat nélkül) nem tölthetők be. A kártyán és a felhős lista sorában pirosan `OLD MAP: CANNOT BE LOADED` (`RÉGI PÁLYA: NEM TÖLTHETŐ BE`) áll, és kiválasztva a `CONTINUE` nem aktív; a mentés felülírható és törölhető.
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
- Tárolás: a Firebase Realtime Database-ben, a játékos saját ágában (`saves/{uid}/{mentésId}`): a név, a lista adatai és a teljes mentés (`GameState`). Csak a játékos maga olvashatja és írhatja ([C terv, 5.2](../plans/done/multiplayer-plan-firebase-only.md)).
- **Megvalósítva (2026-12-11):**
  - Két ág: `saves/{uid}/{id} = { name, day, money, co2, seed, savedAt }` a listához, és `saveStates/{uid}/{id}` = a játékállapot JSON-szövegként, amely csak betöltéskor töltődik le. A helyek azonosítója `s0`–`s9`, így a 10-es korlátot a jogosultsági szabályok is tartják; a listasor csak a hozzá tartozó mentéssel együtt írható.
  - A név legfeljebb 40 karakter, nem üres és nem trágár (a trágárságszűrő csak a kliensen fut). A pénz lefelé kerekítve, ahogy a HUD mutatja.
  - Az `EGYJÁTÉKOS` fülön belépve a seed alatt a `FELHŐS MENTÉSEK (n / 10)` lista, alatta a helyi kártyák (belépve alacsonyabbak). Ötnél több sornál ▲ ▼ görget. A sor végén a kuka megerősítés után töröl. Tölt: `BETÖLTÉS…`; olvasási hiba: `A FELHŐS MENTÉSEK NEM ÉRHETŐK EL` pirossal.
  - A `FOLYTATÁS` belépve és kilépve is a `VISSZA` gombbal egy sorban, jobbra van (2026-12-11 előtt a kártyák alatt volt); a hibaüzenet felette.
  - A `GAME OVER` ablak „másik mentés” választójában belépve a felhős lista is ott van (kuka nélkül).

### Folytatás

- **Jóváhagyva (2026-12-08):** a `CONTINUE` (`FOLYTATÁS`) gomb ide költözött: a kiválasztott mentést tölti be, legyen az helyi kártya vagy felhős sor.
- **(javaslat)** Egyszerre egy mentés lehet kiválasztva a két részből együtt; a `FOLYTATÁS` addig halvány és inaktív, amíg nincs kiválasztva nem üres mentés.
- **(javaslat)** A képernyő megnyitásakor a legutóbb mentett játék van kiválasztva, így egy kattintás a folytatás.

### Mentés játék közben

A [pause menü](./pause-menu.md#create-save) mentési ablaka ugyanezt a két részt mutatja: belépve a felhős listát (új mentés névvel, vagy egy meglévő felülírása) és a három helyi kártyát; kilépve csak a helyi kártyákat.

## Többjátékos fül

A fül csak akkor jelenik meg, ha a Firebase be van állítva (`game/.env.local`, minta: `game/.env.example`). Nélküle az új játék képernyőn nincs fül, csak az egyjátékos tartalom.

### Megvalósítva (2026-12-08)

Helyben a Firebase-emulátoron fut (`npm run dev` a `game/` mappában), élesben a GitHub Pages változatban ([éles változat](./multiplayer.md#éles-változat)). **2026-12-11-től** Google-fiókkal kell belépni: kilépve a fül közepén `A TÖBBJÁTÉKOS JÁTÉKHOZ GOOGLE-FIÓKKAL KELL BELÉPNI.`, alatta rövid magyarázat és nagy `BELÉPÉS GOOGLE-LEL` gomb; belépve, de név nélkül `Előbb válassz játékosnevet.` és egy `JÁTÉKOSNEVED` gomb.

```
   ÚJ JÁTÉK
   [ EGYJÁTÉKOS ] [ TÖBBJÁTÉKOS ]

   AZ ÚJ SZOBA PÁLYÁJÁNAK SEEDJE         NYILVÁNOS SZOBÁK (9)                 [▲][▼]
   [ 747197464 ] [🎲]                    +------------------------------------------+
   AZ ÚJ SZOBA LÁTHATÓSÁGA               | X7B7MK  1 / 8 JÁTÉKOS          [CSATLAKOZÁS] |
   [ NYILVÁNOS ] [ PRIVÁT ]              |         SEED: 1008 · épp most               |
   [        SZOBA LÉTREHOZÁSA >       ]  | TTU2KE  2 / 8 JÁTÉKOS          [CSATLAKOZÁS] |
   --------------------------------      |  ...                                        |
   CSATLAKOZÁS SZOBAKÓDDAL               +------------------------------------------+
   [ ______ ] [ CSATLAKOZÁS ]

   [ VISSZA ]
```

- **Két oszlop.** Bal oldalon a létrehozás és a csatlakozás kóddal, jobb oldalon a nyilvános szobák listája.
- **Seed:** ugyanaz a mező kockával, mint egyjátékos módban; az új szoba pályája ebből készül.
- **Láthatóság (jóváhagyva, 2026-12-08):** `PUBLIC` / `PRIVATE` (`NYILVÁNOS` / `PRIVÁT`).
  - A nyilvános szoba a listában látszik, bárki csatlakozhat hozzá.
  - A privát szoba nem látszik a listában; csak az csatlakozhat, aki megkapja a szobakódot.
  - **Jóváhagyva (2026-12-12):** alapból nyilvános.
- **Csatlakozás kóddal (jóváhagyva, 2026-12-08):** a 6 karakteres szobakóddal **nyilvános és privát** szobához is lehet csatlakozni. A kód betűkből és számjegyekből áll, a könnyen összetéveszthetők (0/O, 1/I/L) nélkül; kis- és nagybetű mindegy.
- **Nyilvános szobák listája (jóváhagyva, 2026-12-08):**
  - Görgethető lista (egérgörgő, vagy ▲ ▼ gomb, ha nem fér ki); a legújabb szoba felül.
  - Soronként: szobakód, létszám (`2 / 8 JÁTÉKOS`), seed, mióta vár (`épp most`, `3 perce`), `JOIN` (`CSATLAKOZÁS`) gomb.
  - Élőben frissül. Egy szoba eltűnik belőle, ha a játék elindult, a szoba betelt (8 játékos), privát lett, vagy a létrehozó bezárta.
  - A lista legfeljebb az 50 legújabb nyilvános szobát mutatja.
  - A szoba neve és a létrehozó neve a profilokkal (5. fázis) kerül a listába; addig a szobakód azonosítja a szobát.
- **Legfeljebb 10 szoba** lehet egyszerre; ha mind foglalt, a létrehozás hibaüzenetet ad, csatlakozni továbbra is lehet. Az üres szobák törlődnek ([többjátékos mód](./multiplayer.md#közösség)).
- **Visszatérés (2026-12-11):** ha a böngészőlapnak van futó játéka (újratöltés után), a nyilvános szobák felett sáv jelenik meg: `A(Z) KÓD JÁTÉKOD MÉG FUT` és `VISSZATÉRÉS A JÁTÉKBA` ([visszatérés](./multiplayer.md#visszatérés-egy-futó-játékba)). A szobakóddal is vissza lehet lépni; a `KILÉPÉS A FŐMENÜBE` után nem.
- **Hibák** a csatlakozás alatt, piros szöveggel: nincs ilyen szoba (vagy bezárták), a játék már elindult, a szoba megtelt (a létszámot a szabályok is őrzik: a belépő ugyanabban az írásban foglal egy szabad helyet, `rooms/{kód}/seats/{n}`, n < létszám; 2026-12-12), mind a 10 szoba foglalt, hibás kód, nincs kapcsolat a szerverrel (fut-e az emulátor).
- Az emulátoros változatban alul halvány megjegyzés: `HELYI TESZT: FIREBASE-EMULÁTOR … MINDEN BÖNGÉSZŐLAP KÜLÖN TESZT-FIÓKKAL LÉP BE …`

### A teljes változat (Google-belépéssel, C terv 5–6. fázis)

Az alábbi a végleges fül: Google-belépés, szobanév, meghívók, gyors játék. A fenti megvalósított rész ebből a szoba létrehozását (seeddel és láthatósággal), a csatlakozást kóddal és a nyilvános szobák listáját tartalmazza.

#### Kilépve

- **Jóváhagyva:** a fül közepén rövid szöveg: `MULTIPLAYER NEEDS A GOOGLE ACCOUNT.` (`A TÖBBJÁTÉKOS JÁTÉKHOZ GOOGLE-FIÓKKAL KELL BELÉPNI.`), alatta nagy `SIGN IN WITH GOOGLE` gomb (ugyanaz, mint a jobb felső sarokban).

#### Belépve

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
| `CREATE ROOM` (`SZOBA LÉTREHOZÁSA`) | ablakot nyit: szoba neve, láthatóság (nyilvános / csak meghívással), játékosok száma (2–8), seed; utána a [lobby](#lobby) jön |
| `QUICK MATCH` (`GYORS JÁTÉK`) | egy nyilvános, lobbyban álló, szabad hellyel rendelkező szobába tesz (lásd lent) |
| kódmező + `JOIN` (`CSATLAKOZÁS`) | a meghívókóddal vagy a meghívó linkből kapott kóddal belép a szoba lobbyjába |
| `INVITES` (`MEGHÍVÓK`) | barátoktól kapott meghívók: elfogad (a lobbyba visz) vagy elutasít. **Másképp megvalósítva (2026-12-11, a projekt gazdájának kérésére):** a fülön nincs meghívólista; a meghívó bármelyik képernyőn felugró üzenetként jön (`ELUTASÍT` / `ELFOGAD`), lásd [lobby](#lobby) |
| `PUBLIC ROOMS` (`NYILVÁNOS SZOBÁK`) | a lobbyban álló nyilvános szobák: név, létrehozó, létszám, seed; `JOIN` gomb, ha van szabad hely |

- **Jóváhagyva:** a **seedet a szoba létrehozója állítja** (ugyanaz a mező kockával, mint egyjátékos módban), a szoba létrehozásakor. **A lobbyban nem módosítható** (a projekt gazdájának döntése, 2026-12-11); ott csak látszik.
- **Gyors játék (megvalósítva, 2026-12-11):** a legrégebben várakozó nyilvános szobába kerül a játékos, amelyben van szabad hely (ahonnan kirúgták, azt kihagyja). Ha nincs ilyen, a játék létrehoz egy új nyilvános, 4 fős szobát véletlen seeddel, a játékos nevével (`Név szobája`), és a játékos lesz a létrehozója.
- **Megvalósítva (2026-12-11) a fülön:** a bal oszlopban a seed, `SZOBA NEVE` (alapból `Név szobája`, legfeljebb 24 karakter, trágár szó nem lehet benne; a szabályok is ellenőrzik, és a listában csillagozva jelenik meg, lásd [Közösség](./multiplayer.md#közösség)), `LÉTSZÁM` (− 2…8 +, alapból 8), a láthatóság, majd egy sorban `GYORS JÁTÉK` és mellette (jobbra) `SZOBA LÉTREHOZÁSA`. A jobb oszlopban felül a csatlakozás kóddal, alatta a nyilvános szobák: soronként a szoba neve, alatta `létrehozó · kód · seed · idő`, jobbra `n / max JÁTÉKOS` és `CSATLAKOZÁS`. A megtelt szoba (a saját létszáma szerint) nem látszik. A létrehozás külön ablak helyett a fülön történik.
- **Szobalink (megvalósítva, 2026-12-11):** `https://…/turning-green/?room=KÓD`. Megnyitva a játék betöltés után a `TÖBBJÁTÉKOS` fülre visz, a kódot a kódmezőbe írja, és belép a szobába. Ha a játékos még nincs belépve vagy nincs neve, a fül kiírja: `A(z) KÓD szoba linkjével jöttél: lépj be, és válassz nevet, utána csatlakozol.`, és a belépés után csatlakozik. A címsorból a `?room=` eltűnik.
- **Jóváhagyva (2026-12-12):** a szobák listája élőben frissül; egy szoba eltűnik belőle, amint elindult a játék, betelt, vagy a létrehozó bezárta.
- **(javaslat)** Egy játékos egyszerre csak egy szobában lehet. **Most:** nincs kikényszerítve.

### Lobby

**Jóváhagyva:** külön képernyő (külön Phaser scene), ahol a játékosok az indításra várnak.

**Megvalósítva (2026-12-08):**

- Felül a szoba neve, alatta a szobakód nagy betűkkel, `MÁSOLÁS`, `LINK MÁSOLÁSA` és `E-MAIL` gombbal (az `E-MAIL` a játékos levelezőprogramját nyitja meg, `mailto:` linkkel, kitöltött tárggyal és a linkkel; a játék maga nem küld levelet); alatta a seed és a láthatóság (`NYILVÁNOS SZOBA: LÁTSZIK A NYITOTT SZOBÁK LISTÁJÁBAN` / `PRIVÁT SZOBA: CSAK KÓDDAL LEHET CSATLAKOZNI`).
- A létrehozó a láthatóságot a lobbyban átállíthatja (`LEGYEN PRIVÁT` / `LEGYEN NYILVÁNOS`); a lista azonnal követi.
- Játékoslista a játék sorrendjében (a létrehozó az első, utána a csatlakozás sorrendje), a játékos színével, `N. JÁTÉKOS` névvel, `(LÉTREHOZÓ)` és `(TE)` jelöléssel; a cím `JÁTÉKOSOK n / 8`.
- A létrehozónál `JÁTÉK INDÍTÁSA` gomb, a többieknél `Várakozás, hogy a létrehozó elindítsa a játékot…`. **2026-12-11-től** a gomb csak akkor aktív, ha legalább 2 játékos van, és a létrehozón kívül mindenki `KÉSZ`; addig mellette `Legalább 2 játékos kell.` / `Mindenki legyen KÉSZ.` (a Rules is legalább 2 játékost kér az indításhoz).
- Indításkor a játék **3 mp múlva** mindenkinél egyszerre indul, a lobby sorrendjével és a szoba seedjével.
- `KILÉPÉS` (és `Esc`): vissza a `TÖBBJÁTÉKOS` fülre. Ha **a létrehozó** lép ki, a szoba törlődik, lekerül a listáról, a többiek `A létrehozó bezárta a szobát.` üzenettel visszakerülnek a fülre (a lenti javaslat szerint).
- Ha egy játékos bezárja a böngészőlapját vagy elveszti a kapcsolatot a lobbyban, kikerül a szobából; a létrehozó lapjának bezárása a szobát is bezárja. A játék indulása után ez már nem érvényes: a cég tovább fut.
- **Barát meghívása (a projekt gazdájának kérésére, 2026-12-11):**
  - **A gomb:** amíg a szoba lobby állapotú és van szabad hely, a játékoslista fejlécének jobb oldalán `BARÁT MEGHÍVÁSA` gomb látszik, a szoba bármelyik játékosánál.
  - **A meghívó ablak:** `BARÁTOK MEGHÍVÁSA` a barátokkal (profilkép, név, állapot). Soronként:
    - `MEGHÍV`, ami elküldi a meghívót;
    - utána `MEGHÍVVA`;
    - aki már a szobában van, annál `A SZOBÁBAN`;
    - ha kilép, újra meghívható.
  - **A meghívott:** bármelyik képernyőn (menük, lobby, futó játék) felugró üzenetet kap: `MEGHÍVÁS`, a meghívó profilképe, `Név#1234 meghívott egy játékba.`, `SZOBA: KÓD`, valamint `ELUTASÍT` és `ELFOGAD`.
    - Futó játék közben figyelmeztet: a mentetlen egyjátékos haladás elvész, egy többjátékos játékból pedig végleg kilép.
  - **`ELFOGAD`:** a játékos kilép a mostani képernyőről (játékból a menübe, lobbyból a szobából), az új játék képernyő `TÖBBJÁTÉKOS` fülére kerül, és csatlakozik a szobához, amely a lobbyját nyitja. Ha a szoba közben megtelt vagy elindult, a fül a szokásos hibát mutatja.
  - **A lobby létrehozója nem fogadhat el meghívót (a projekt gazdájának döntése, 2026-12-11):** ha a játékos a saját maga létrehozta lobbyban van, a kilépés a többieknek megszüntetné a szobát. Ezért az `ELFOGAD` gomb tiltott, és az üzenet ezt írja: `Te hoztad létre a szobát, amelyben vagy: ha kilépnél, a többieknek megszűnne. Az elfogadáshoz előbb lépj ki a lobbydból.` Az `ELUTASÍT` működik. A lobby többi játékosa elfogadhatja a meghívót.
  - **`ELUTASÍT`:** törli a meghívót, és bezárja az üzenetet.
  - **Adatok és szabályok:** `invites/{címzett}/{küldő} = { code, at }`. Csak barát küldheti, és csak egy olyan szobába, amelynek ő maga játékosa, és amely még lobby állapotú. A 10 percnél régebbi meghívó nem jelenik meg (a címzett törli).
- **Szobachat (2026-12-11):** a lobby jobb oldalán `SZOBACHAT` oszlop; ugyanaz a beszélgetés folytatódik a játékban ([többjátékos spec](./multiplayer.md#közösség)). A lobby tartalma legfeljebb 680 px széles, így a `BARÁT MEGHÍVÁSA` és a `JÁTÉK INDÍTÁSA` gomb közelebb van a többi elemhez. A jobb oldali gombok (`LEGYEN PRIVÁT` / `LEGYEN NYILVÁNOS`, `BARÁT MEGHÍVÁSA`, `JÁTÉK INDÍTÁSA` / `KÉSZ VAGYOK`) egy oszlopban, egyforma szélesek (240 px; a projekt gazdájának kérésére).
- **`KÉSZ` és kirúgás (megvalósítva, 2026-12-11):**
  - A létrehozón kívül mindenkinél `KÉSZ VAGYOK` / `MÉGSEM` gomb; a játékoslistában a nevek mellett `KÉSZ` (zöld) vagy `VÁR` (`players/{uid}/ready = "seed:pályaméret"`, a szoba seedje és pályamérete; 2026-12-17-ig csak a seed).
  - **A pálya a lobbyban készül (2026-12-17, [terep-integráció](../plans/done/terrain-integration-plan.md) 4.):** amint a szoba seedje és pályamérete ismert, minden böngésző elkészíti a pályát (a gyorsítótárból azonnal); addig az állapotsorban `A pálya készül… n%`, a `KÉSZ VAGYOK` és a `JÁTÉK INDÍTÁSA` nem aktív. Így az indításkor mindenkinél kész a pálya.
  - **Pályaváltozat (2026-12-17):** a szoba és a játékosok bejegyzése a pálya változatát (`mapVersion`) is tárolja; más változatú (régi vagy újabb) játék nem léphet be a szobába (`Ez a szoba a játék egy régebbi változatáé…`), és a szobalistában sem látszik.
  - A létrehozó a többiek sorában `KIRÚG` gombot lát. A kirúgott játékos `A létrehozó kirúgott a szobából.` üzenettel a fülre kerül, és nem csatlakozhat újra (`rooms/{kód}/kicked/{uid}`).
  - A létszám a szoba létrehozásakor dől el (`meta.maxPlayers`, 2–8); a `BARÁT MEGHÍVÁSA` addig látszik, amíg van szabad hely.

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
- A seed látszik, de a lobbyban **nem módosítható** (a projekt gazdájának döntése, 2026-12-11, megerősítve 2026-12-12; korábban a létrehozó itt is módosíthatta volna). A pályaméret (2026-12-17) a seed mellett látszik (`SEED: 4242 · KÖZEPES PÁLYA (5 KM)`), és a seedhez hasonlóan a szoba létrehozásakor dől el. A `KÉSZ` jelzés a szoba seedjére és pályaméretére szól.
- Szobachat a [többjátékos spec](./multiplayer.md#közösség) szabályaival (trágárságszűrő, 200 karakter, 1 üzenet/mp).
- Az `INDÍTÁS` csak a létrehozónál látszik, és csak akkor aktív, ha legalább 2 játékos van, és mindenki `KÉSZ`.
- **Jóváhagyva (2026-12-12):** a létrehozó kirúghat egy játékost a lobbyból (a játék indulása előtt); a kirúgott játékos nem léphet vissza ebbe a szobába.
- **Jóváhagyva (2026-12-12):** ha a létrehozó kilép a lobbyból (vagy bezárja a lapját), a szoba megszűnik, és a többiek visszakerülnek a `TÖBBJÁTÉKOS` fülre egy rövid üzenettel.
- Indításkor mindenki ugyanazzal a seeddel és a lobby sorrendjével (a létrehozó az első) kerül a játékba ([többjátékos mód](./multiplayer.md#kezdés-és-hely-a-pályán)).

## Elfogadási feltételek

Most (egyjátékos fül):

1. A főmenü `NEW GAME` gombja az új játék képernyőt nyitja; a `VISSZA` és az `Esc` visszavisz a főmenübe.
2. A seed mező véletlen számmal nyílik; a kocka új számot sorsol; beírt vagy bemásolt érvényes seeddel a `START` ezzel a seeddel indít játékot.
3. Ugyanazzal a seeddel két új játék ugyanazt a pályát adja (települések, utak, erdők, díszítések, időjárás).
4. Érvénytelen seednél a `START` inaktív, és a mező jelzi a hibát.
5. A futó játék seedje a pause menüben és az irányítópulton látszik és másolható; a mentési kártya a napok alatt mutatja.
6. A három helyi mentési kártya és a `FOLYTATÁS` az `EGYJÁTÉKOS` fülön van (a főmenüben nincsenek); kiválasztott kártya után a `FOLYTATÁS` a mentést tölti be.

Többjátékos fül, helyi tesztváltozat (kész, 2026-12-08):

7. A `TÖBBJÁTÉKOS` fül csak beállított Firebase mellett látszik; nélküle az egyjátékos mód változatlan.
8. Nyilvános szoba létrehozása után a szoba a többi böngészőlap `NYILVÁNOS SZOBÁK` listájában megjelenik, a `CSATLAKOZÁS` gombbal a lobbyjába lehet lépni; privát szoba nem jelenik meg a listában, de a kódjával csatlakozni lehet.
9. A lista élőben frissül: a szoba eltűnik, ha elindult, betelt, privátra állították, vagy a létrehozó kilépett vagy bezárta a lapját; sok szobánál görgethető.
10. A létrehozó indítására minden lobbyban lévő lap ugyanabba a játékba kerül; az `npm run nettest` (futó emulátor mellett) zöld.

Később (C terv 5–6. fázis):

11. Belépve a helyi kártyák felett a fiók mentéseinek listája látszik (legfeljebb 10, névvel, napokkal, pénzzel, CO₂-vel, seeddel és mentési idővel); egy felhős mentés kiválasztva a `FOLYTATÁS`-sal betölthető, másik gépen is; játék közben a pause menüből névvel menthető a fiókba.
12. Kilépve a `TÖBBJÁTÉKOS` fül csak a belépésre hívó szöveget és a Google-belépés gombot mutatja; belépés után a jobb felső sarokban a választott név és szín látszik.
13. Meghívóval belépni, gyors játékkal szobába kerülni is lehet; a lobbyban a létrehozó akkor indíthat, ha legalább 2 játékos van, és mindenki kész.

## Nyitott kérdések

- A javaslatok jóváhagyása: az új szoba alapból nyilvános; a létrehozó kilépése bezárja a szobát (már így működik); a `PLAY` felirat, seed tartománya és hibajelzése, a felhős mentések törlése és kapcsolat nélküli állapota, a legutóbbi mentés előválasztása, a `BACK` / `Esc`, a gyors játék szabálya, a kirúgás, a létrehozó kilépése, egyszerre egy szoba.
- Kapjon-e a többjátékos szoba is nevet a játék közben (pl. a HUD-on vagy a ranglista fejlécén)?
