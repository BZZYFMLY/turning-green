# Pause menü

A felület szövegei angolul és magyarul jelennek meg (lásd a `LANGUAGE` beállítást). A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Menürendszer](./ui_menu-sys.md) · [Irányítópult](./dashboard.md) · [Főmenü](./main-menu.md)

## Megnyitás és működés

- **Jóváhagyva:** a pause menü külön képernyő (külön Phaser scene), az irányítópulttól független. Az `Esc` billentyű nyitja és zárja.
- **Jóváhagyva:** amíg a pause menü nyitva van, a játék **áll** (az idő nem telik, nincs termelés). Ebben különbözik az [irányítópulttól](./dashboard.md), amely mögött a játék fut.
- **(javaslat)** Az `Esc` sorrendje: ha épp elhelyezés (ghost) folyik, az `Esc` azt szakítja meg; ha az irányítópult vagy egy épület adatablaka nyitva van, azt zárja be; egyébként a pause menüt nyitja vagy zárja.
- **(javaslat)** Jobb felül `X` gomb, illetve egy `RESUME` gomb is visszaviszi a játékba.

## Elrendezés

Felül a beállítások ([Settings](#settings)), alattuk két gomb: `CREATE SAVE` és `QUIT TO MAIN MENU`.

- **Jóváhagyva (2026-12-08):** a menüben látszik a játék seedje: `SEED: 1834201992`, mellette másolás gomb ([új játék képernyő](./new-game.md#a-seed-később-is-látszik)). **Jóváhagyva (2026-12-16):** a beállítások utolsó sora után, a `RESUME` / `SAVE` / `QUIT` gombsor fölött, halvány betűvel. A felirat a beállítások címkéinek oszlopában áll, a másolás gomb bal éle egy vonalban van a beállítások gombjainak bal élével. A dashboard `SETTINGS` lapjának alján ugyanígy igazodik.
- **Többjátékos módban** a pause menü nem állítja meg a játékot ([többjátékos mód](./multiplayer.md#idő-sebesség-szünet)); a felső sor ezt írja: `Többjátékos módban a játék közben is megy. Esc: bezárás.`
- **Jóváhagyva (2026-12-11):** többjátékos módban **nincs mentés**: a `CREATE SAVE` (`MENTÉS`) gomb hiányzik, csak a `RESUME` (`FOLYTATÁS`) és a `QUIT TO MAIN MENU` (`KILÉPÉS A FŐMENÜBE`) gomb van. A többjátékos játékot a szoba tárolja (napló és ellenőrzőpontok), helyi mentésként nincs értelme. A kilépés csak megerősítést kér ([lent](#quit-to-main-menu)).

## Settings

| Beállítás | Vezérlő |
|---|---|
| `LANGUAGE` | választó: `ENGLISH` / `MAGYAR` (jóváhagyva); minden nyelvnév a saját nyelvén |
| `MAIN VOLUME` | csúszka |
| `MUSIC VOLUME` | csúszka |
| `SFX VOLUME` | csúszka (effektek hangereje) |
| `MUSIC` | `ON / OFF` kapcsoló |
| `MUSIC TRACK` | választó a zeneszámok közül; **jóváhagyva (2026-12-06):** csak akkor látszik, ha egynél több szám van (`game/src/config/music.js`) |
| `SENSITIVITY` | csúszka (kamera érzékenysége) |
| `FOV` | csúszka (kamera látószöge) |
| `RENDER DISTANCE` **(javaslat: felirat)** | háromállású csúszka (közeli / **közepes**, alapérték / távoli): a [pályából](./buildings-and-tech-tree.md#terep) renderelt látótávolság; a növényzet részletessége is ehhez igazodik (közeli: alacsony, közepes: közepes, távoli: magas) |
| `PARTICLE QUALITY` **(javaslat: felirat)** | csúszka: a [füst és a részecskék](#füst-és-részecskék) grafikai igénye |
| `SHADOWS` | választó: az [árnyékok](#árnyékok) minősége |

- A főmenü `SETTINGS` ablaka ugyanezeket a beállításokat mutatja, lásd [Főmenü](./main-menu.md#gombok).
- **Nyelv (jóváhagyva, 2026-12-05):** angol és magyar. Az alapérték a böngésző nyelve (magyar böngészőben magyar, minden más esetben angol); a játékos választása eszközszinten tárolódik, és felülírja a böngésző nyelvét. **A CrazyGames-csomagban (jóváhagyva, 2026-12-17)** a böngésző helyett a CrazyGames nyelve az alapérték (SDK `systemInfo.locale`; ha hiányzik vagy nem támogatott, angol), ahogy a CrazyGames előírja ([03-gameplay](../docs/crazy-games/requirements/03-gameplay.md)). A váltás azonnal érvényes minden képernyőn. A szövegek egyetlen JavaScript-objektumban vannak (`game/src/i18n/texts.js`).
- **Jóváhagyva:** a játék mindig kitölti a teljes böngészőablakot, átméretezéskor is. Külön felbontásbeállítás nincs.

### Füst és részecskék

A játékos csúszkán állíthatja, mekkora grafikai igényű legyen a füst és a többi részecske. A csúszka kizárólag a látványt módosítja: a termelést, az energiát és a szennyezés értékeit nem.

A füst és a részecskék a játék **kötelező alapfunkciója**: alapból be vannak kapcsolva (`MEDIUM`, [gyenge gépen](#gyenge-gépek) `LOW`), a játékos pedig `OFF`-ra állíthatja őket.

- **(javaslat)** Felirat: `PARTICLE QUALITY`; a csúszka mellett az aktuális állás neve látható.
- Öt fix állás, balról jobbra, az egyszerre élő részecskék felső korlátjával:

| Állás | Részecskék egyszerre, legfeljebb | Megjegyzés |
|---|---:|---|
| `OFF` | 0 | nincs füst és részecske |
| `LOW` | 500 | a leggyengébb gépekre |
| `MEDIUM` | 1 500 | **alapérték**; GPU nélküli gépen is jól kell futnia |
| `HIGH` | 3 000 | erősebb gépekre; ettől a fokozattól láng, szikra, por, levél, pára és ritka időjárás is ([extrák](./lighting-shadows-particles.md#részecske-extrák-megvalósítva)) |
| `ULTRA` | 4 000 | erősebb gépekre |

- **(javaslat)** `OFF` felett minden látható, működő füsthely füstöl; kisebb fokozaton ritkábban, de nem némul el. A jelölt füsthelyek: [környezet](./environment.md).
- **(javaslat)** A legalsó állásban (`OFF`) semmilyen füst, gőz, por vagy időjárás-részecske nem jelenik meg és nem is számolódik. A modellek animációi és a felület számadatai változatlanul látszanak.
- **(javaslat)** A változás azonnal érvényesül, újraindítás nélkül.
- **(javaslat)** Tárolás: eszközszintű beállításként a böngésző `localStorage`-ában (projekt-előtagú kulccsal), nem mentésenként; hiányzó vagy érvénytelen érték esetén `MEDIUM`.
- Az állások, a részecskeszámok és a `MEDIUM` alapérték jóváhagyottak; a számok mérés nélküli becslések. Gyenge gépen eltérő az induló érték, lásd [Gyenge gépek](#gyenge-gépek). A renderelés részletei: [Fény, árnyék és részecskék](./lighting-shadows-particles.md).

### Árnyékok

Az árnyékok minősége külön beállítás, a részecske-csúszkától független. Csak a látványt módosítja.

| Állás (jóváhagyva) | Árnyék |
|---|---|
| `OFF` | nincs árnyék |
| `LOW` | lágy folt az épületek alatt; **alapérték** |
| `MEDIUM` | valódi napárnyék (1024-es árnyéktérkép), erősebb gépekre |

- **Jóváhagyva:** felirat: `SHADOWS`.
- **(javaslat)** A változás azonnal érvényesül; tárolása a részecske-csúszkáéval azonos módon, eszközszinten történik.

### Gyenge gépek

Ha a gép gyenge, mert a böngésző grafikus gyorsítás nélkül, szoftveresen rajzol, a játék automatikusan `LOW` részecske-fokozaton, **árnyék nélkül** (`OFF`) és közeli látótávolsággal indul.

- **(javaslat)** Ez csak az induló érték: a játékos átállíthatja, és a mentett saját beállítása az elsődleges.
- **(javaslat)** A szoftveres rajzolás felismerésének módját fejlesztéskor kell kiválasztani és kipróbálni.

## Create Save

Külön ablakban ugyanaz a három mentési kártya jelenik meg, mint az [új játék képernyőn](./new-game.md#helyi-mentések-ezen-a-gépen). A kártyát ki kell választani, majd a jobb alsó gombbal végrehajtani a műveletet.

**Jóváhagyva (2026-12-08):** belépve az ablak két külön részből áll: felül a fiók mentéseinek listája, alatta a három helyi kártya ([felhős mentések](./new-game.md#felhős-mentések-belépve)). A felhős részben `NEW SAVE` (`ÚJ MENTÉS`) névmezővel ment (legfeljebb 10 mentés), vagy egy kiválasztott sort `OVERWRITE` felülír; mindkét rész törlése és felülírása megerősítéssel jár.

**Megvalósítva (2026-12-11):** belépve felül `A FELHŐS MENTÉS NEVE` mező (alapból `Játék – 42. nap`) és mellette `ÚJ MENTÉS`; alatta a felhős lista, majd `MENTÉSEK EZEN A GÉPEN` a három kártyával. Egy felhős sort kiválasztva a neve a mezőbe kerül; a jobb alsó `FELÜLÍRÁS` (megerősítés után) a mező nevével írja felül. A felhős sort a sor végi kuka törli. Tele listánál (10) az `ÚJ MENTÉS` inaktív. Az eredmény (zöld) vagy a hiba (piros) bal alul látszik. A `MENTSD EL KILÉPÉS ELŐTT?` → `IGEN` után egy felhős mentés is visszavisz a főmenübe.

| Kiválasztott hely | Jobb alsó gombok |
|---|---|
| Üres | `SAVE GAME` |
| Foglalt | `REMOVE SAVE` és `OVERWRITE`, mindkettő megerősítéssel |

A mentés tárolásáról lásd: [Mentés tárolása és fiók](./main-menu.md#mentés-tárolása-és-fiók).

## Quit to Main Menu

Megerősítő ablak kérdezi meg, hogy elmented-e a játékállást. **(javaslat)** Szövege: `SAVE BEFORE QUITTING?`

| Gomb (balról jobbra) | Működés |
|---|---|
| `THANKS, NAH` | Mentés nélkül visszatér a főmenübe |
| `YES, SURE` | Megnyitja a `CREATE SAVE` ablakot |

- **(javaslat)** A `YES, SURE` utáni sikeres mentést követően a játék a főmenübe lép; az ablak bezárása visszavisz a pause menübe.

### Többjátékos módban

**Jóváhagyva (2026-12-11):** a mentésre nem kérdez rá, csak arra, hogy a játékos biztosan kilép-e: `DO YOU REALLY WANT TO LEAVE?` (`BIZTOSAN KILÉPSZ?`), alatta halványan: `A többjátékos játékot nem lehet menteni. A céged nélküled is tovább működik, és ebbe a játékba nem térhetsz vissza.`

| Gomb (balról jobbra) | Működés |
|---|---|
| `CANCEL` (`MÉGSE`) | Bezárja a kérdést, a pause menü marad |
| `LEAVE` (`KILÉPÉS`) | Végleg elhagyja a játékot, és a főmenübe lép ([visszatérés](./multiplayer.md#visszatérés-egy-futó-játékba)) |

## Elfogadási feltételek

1. Játék közben az `Esc` megnyitja a pause menüt; ilyenkor a napszámláló, a termelés és a CO₂-szám nem változik. Újabb `Esc` (vagy `X` / `RESUME`) után a játék onnan folytatódik.
2. Foglalt mentési hely nem íródik felül és nem törlődik megerősítés nélkül.
3. A füst és a részecskék grafikai igénye csúszkán állítható; a változás a pályán látszik, a beállítás az oldal újratöltése után is megmarad, a játékmeneti értékek nem változnak.
4. Az árnyék külön állítható; a változás a pályán látszik, és a beállítás az oldal újratöltése után is megmarad.
5. Grafikus gyorsítás nélküli böngészőben, mentett beállítás nélkül a játék `LOW` részecske-fokozaton, árnyék nélkül indul.
6. Az effektek hangereje a zenétől külön állítható.
7. Egyjátékos módban a `QUIT TO MAIN MENU` mindig rákérdez a mentésre; `THANKS, NAH` után a főmenü jelenik meg. Többjátékos módban nincs `CREATE SAVE` gomb, és a `QUIT TO MAIN MENU` csak azt kérdezi, hogy a játékos biztosan kilép-e; `CANCEL` után a pause menü marad, `LEAVE` után a főmenü jelenik meg.
8. A nyelv a beállításokban angolra és magyarra váltható, azonnal minden képernyőn; mentett választás nélkül a böngésző nyelve az alapérték (a CrazyGames-csomagban a CrazyGames nyelve, angol tartalékkal).
9. A pause menüben a futó játék seedje látszik, és a másolás gomb a vágólapra teszi.
