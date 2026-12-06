# Főmenü (Main Menu)

A felület szövegei angolul és magyarul jelennek meg (a nyelv a [beállításokban](./pause-menu.md#settings) választható). A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Menürendszer](./ui_menu-sys.md) · [Pause menü](./pause-menu.md) · [Asset-wiki](./Wiki_page.md) · [Zene és hangeffektek](./sfx.md) · [Irányítópult](./dashboard.md) · [Épületek és tech tree](./buildings-and-tech-tree.md)

Látványterv: [Base44 előnézet](https://app.base44.com/apps/6b117293e7aaa7a2fa0c9a09/editor/preview) (bejelentkezést igényelhet; eltérés esetén ez a leírás az irányadó).

## Megjelenés

- **Háttér:** sötétkék alapon fehér négyzetháló.
- **Cím:** `TURNIN' GREEN`, két sorban, világoskék betűkkel. Bal oldalon, a képernyő közepénél kicsit feljebb.
- **Kiemelő szín:** a cím világoskékje.

## Elrendezés

```
+--------------------------------------------------------------+
|                                                              |
|   TURNIN'                                                    |
|   GREEN                                                      |
|                                                              |
|   [ NEW GAME > ]  [ CONTINUE ]  (ikon) SETTINGS  ? TUTORIAL  (ikon) WIKI |
|                                                              |
|   ----------------------------------------------------       |
|                                                              |
|   [    SAVE 1    ]  [    SAVE 2    ]  [    SAVE 3    ]       |
|   [   12 DAYS    ]  [    3 DAYS    ]  [    EMPTY     ]       |
|                                                              |
+--------------------------------------------------------------+
```

## Gombok

| Gomb | Stílus | Működés |
|---|---|---|
| `NEW GAME` | Kitöltött, a cím színével; mellette kis nyíl, amely egérráhúzásra animál | Azonnal új játékot indít; mentési helyet csak az első mentéskor kell választani |
| `CONTINUE` | Átlátszó, csak keret | Betölti a kiválasztott mentést |
| `SETTINGS` | Nincs kerete és kitöltése; a szöveg bal oldalán ikon | Megnyitja a beállításokat |
| `TUTORIAL` | Mint a `SETTINGS`: keret és kitöltés nélkül, `?` ikonnal, a `SETTINGS` és a `WIKI` között (jóváhagyva, 2026-12-06) | Megnyitja a [szöveges útmutatót](./tutorial.md) |
| `WIKI` | Mint a `SETTINGS`: keret és kitöltés nélkül, ikonnal; **(javaslat)** a `TUTORIAL` jobb oldalán | Megnyitja az [asset-wikit](./Wiki_page.md) (jóváhagyva) |

- **(javaslat)** A `CONTINUE` halvány és inaktív, amíg nincs kiválasztva nem üres mentés.
- **(javaslat)** A főmenü `SETTINGS` ablaka ugyanazokat a beállításokat tartalmazza (köztük az effektek hangerejét is), mint a [pause menüé](./pause-menu.md#settings), a mentés és kilépés gombok nélkül.
- **(javaslat)** Ez a [füst és részecskék csúszkát](./pause-menu.md#füst-és-részecskék) és az [árnyékbeállítást](./pause-menu.md#árnyékok) is tartalmazza; a két helyen ugyanazt a beállítást módosítja.
- Gyenge (grafikus gyorsítás nélküli) gépen a grafikai beállítások alacsonyabb értékről indulnak, lásd [Gyenge gépek](./pause-menu.md#gyenge-gépek).
- A háttérzene a főmenüben is szól, az első felhasználói művelet után, lásd [Zene és hangeffektek](./sfx.md).

## Elválasztó vonal

A gombok alatt vízszintes vonal fut a képernyőn keresztül, de egyik vége sem ér a képernyő széléig. Színe megegyezik a `CONTINUE` gomb keretéével.

## Mentési kártyák

- Három egyforma méretű téglalap: `SAVE 1`, `SAVE 2`, `SAVE 3`.
- Egymás mellett, kis hézagokkal; együttes szélességük megegyezik a felettük lévő vonaléval.
- A felirat alatt fehér kiemeléssel a mentésben eltelt napok száma.
- **(javaslat)** Üres hely felirata: `EMPTY`.
- A kártya kattintással kiválasztható. A kiválasztás önmagában nem csinál semmit; a mentést a `CONTINUE` tölti be.
- **(javaslat)** Egyszerre egy kártya lehet kiválasztva, és ez látható keretet kap.

## Mentés tárolása és fiók

- **Jelenleg:** a mentés bejelentkezés nélkül, a böngészőben (`localStorage`) tárolódik.
- **Később:** ha a felhasználó fiók nélkül akar mentést létrehozni, bejelentkező ablak jelenik meg, így az adatok fiókhoz köthetők. A részletes terv később készül. A játék statikus GitHub Pages oldalon fut, ezért ehhez külső szolgáltatás kell.

## Mobil eszközök

A játék **csak asztali számítógépen** működik, mobilra nincs optimalizálva. Mobil eszközön egyetlen képernyő jelenik meg, amely ezt közli; a játék nem töltődik be, a főmenü sem érhető el.

- **(javaslat)** A képernyő szövege: `THIS GAME ONLY WORKS ON A DESKTOP COMPUTER.`
- **(javaslat)** Megjelenése a főmenüt követi: sötétkék háttér fehér négyzethálóval, felül a `TURNIN' GREEN` cím, alatta középen a szöveg. Álló és fekvő tájolásban is olvasható, gombok nélkül.
- **(javaslat)** Felismerés: az oldal egy kis belépő szkripttel indul. Mobilnak számít az eszköz, ha a `navigator.userAgentData.mobile` igaz, vagy a user agent mobil eszközre utal, vagy az elsődleges mutatóeszköz érintés (`matchMedia('(hover: none) and (pointer: coarse)')`). A játék kódja (Phaser, Three.js) és eszközei csak asztali gépen töltődnek be, dinamikus `import()`-tal.
- **(javaslat)** Az ablak szélessége önmagában nem számít: a keskenyre húzott asztali böngészőablak és az érintőképernyős laptop (egér vagy touchpad az elsődleges) nem mobil.
- **Jóváhagyva:** a táblagép is mobilnak számít.

## Minimális ablakméret

- **Jóváhagyva:** a játékhoz legalább **1300 × 620 CSS-pixeles** böngészőablak kell. Ennél keskenyebb vagy alacsonyabb ablakban a mobil képernyőhöz hasonló tájékoztató takarja a játékot: `TURNIN' GREEN` cím, alatta `THIS GAME NEEDS A WINDOW AT LEAST 1300 PX WIDE AND 620 PX HIGH.` (magyarul `A JÁTÉKHOZ LEGALÁBB 1300 PX SZÉLES ÉS 620 PX MAGAS ABLAK KELL.`), és a jelenlegi méret.
- **Jóváhagyva:** a tájékoztató a teljes képernyős nézetet javasolja (F11), és `FULL SCREEN` (`TELJES KÉPERNYŐ`) gombbal teljes képernyőre vált. Ha a böngésző nem tud teljes képernyőre váltani, vagy már az, a gomb nem látszik, és a szöveg az ablak kinagyítását vagy a böngésző kicsinyítését (Ctrl −) javasolja.
- **Jóváhagyva:** a feltétel folyamatosan érvényes: ha játék közben lesz túl kicsi az ablak, a tájékoztató megjelenik, és a játék megáll; ha újra elég nagy, eltűnik, és a játék onnan folytatódik.
- A mobil képernyő elsőbbséget élvez: mobil eszközön csak az jelenik meg.
- A szöveg nyelve a beállításokban választott nyelv, ha még nincs ilyen, a böngészőé.

## Elfogadási feltételek

1. A főmenü a fenti elrendezést, színeket és három mentési kártyát mutatja.
2. A `NEW GAME` melletti nyíl egérráhúzásra animál.
3. Kitöltött kártya kiválasztása, majd `CONTINUE`: a hozzá tartozó mentés töltődik be.
4. A mentések az oldal újratöltése után is megmaradnak, és mindegyik a saját napszámát mutatja.
5. Mobil eszközön csak a tájékoztató képernyő jelenik meg angol szöveggel; a Phaser, a Three.js, a modellek és a hangok nem töltődnek le.
6. Asztali gépen legalább 1300 × 620 pixeles ablakban a főmenü jelenik meg; kisebb ablakban a [minimális ablakméret](#minimális-ablakméret) tájékoztatója, teljes képernyő gombbal, és a játék áll, amíg az ablak kicsi.
7. A `WIKI` gomb megnyitja az asset-wikit, onnan vissza lehet térni a főmenübe.
8. A `TUTORIAL` gomb megnyitja az [útmutatót](./tutorial.md), onnan vissza lehet térni a főmenübe.
