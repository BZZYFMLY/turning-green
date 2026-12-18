# Főmenü (Main Menu)

A felület szövegei angolul és magyarul jelennek meg (a nyelv a [beállításokban](./pause-menu.md#settings) választható). A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Menürendszer](./ui_menu-sys.md) · [Új játék képernyő](./new-game.md) · [Pause menü](./pause-menu.md) · [Asset-wiki](./Wiki_page.md) · [Zene és hangeffektek](./sfx.md) · [Irányítópult](./dashboard.md) · [Épületek és tech tree](./buildings-and-tech-tree.md)

Látványterv: [Base44 előnézet](https://app.base44.com/apps/6b117293e7aaa7a2fa0c9a09/editor/preview) (bejelentkezést igényelhet; eltérés esetén ez a leírás az irányadó).

## Megjelenés

- **Háttér:** sötétkék alapon fehér négyzetháló.
- **Cím:** `TURNIN' GREEN`, két sorban, világoskék betűkkel. Bal oldalon, a képernyő közepénél kicsit feljebb.
- **Kiemelő szín:** a cím világoskékje.

## Elrendezés

**Jóváhagyva (2026-12-08):** a mentési kártyák és a `CONTINUE` gomb az [új játék képernyő](./new-game.md#mentések) `EGYJÁTÉKOS` fülére költöztek; a főmenüben nincsenek.

```
+--------------------------------------------------------------+
|                                                              |
|   TURNIN'                                                    |
|   GREEN                                                      |
|                                                              |
|   [ NEW GAME  > ]                                            |
|     (ikon) SETTINGS                                          |
|     ?      TUTORIAL                                          |
|     (ikon) WIKI                                              |
|                                                              |
+--------------------------------------------------------------+
```

- **Jóváhagyva (2026-12-08):** a gombok a cím alatt **egymás alatt** állnak, egyforma szélesek, a feliratuk balra igazított; a cím és a gombok együtt függőlegesen középen vannak.

## Gombok

| Gomb | Stílus | Működés |
|---|---|---|
| `QUICK PLAY` (`GYORS JÁTÉK`), **jóváhagyva (2026-12-16)** | Kitöltött, a cím színével; mellette kis nyíl, amely egérráhúzásra animál. A gombok közül a legfelső | Azonnal egyjátékos játékot indít véletlen seeddel (a seed nem választható), az új játék képernyő nélkül; a seed a 8 kezdőhely közül is választ, így minden játék más tájon kezdődik ([kezdőhelyek](./buildings-and-tech-tree.md#terep)). Mentési helyet az első mentéskor kell választani |
| `NEW GAME`, **(javaslat)** új felirata `PLAY` (`JÁTÉK`) | **2026-12-16-tól** keretes (outline), a `QUICK PLAY` alatt | **Jóváhagyva (2026-12-08):** az [új játék képernyőt](./new-game.md) nyitja: seed, egyjátékos / többjátékos mód, Google-belépés, mentések és `FOLYTATÁS`. Mentési helyet csak az első mentéskor kell választani |
| `SETTINGS` | Nincs kerete és kitöltése; a szöveg bal oldalán ikon | Megnyitja a beállításokat |
| `TUTORIAL` | Mint a `SETTINGS`: keret és kitöltés nélkül, `?` ikonnal, a `SETTINGS` és a `WIKI` között (jóváhagyva, 2026-12-06) | Megnyitja a [szöveges útmutatót](./tutorial.md) |
| `WIKI` | Mint a `SETTINGS`: keret és kitöltés nélkül, ikonnal; **(javaslat)** a `TUTORIAL` jobb oldalán | Megnyitja az [asset-wikit](./Wiki_page.md) (jóváhagyva) |

- **(javaslat)** A főmenü `SETTINGS` ablaka ugyanazokat a beállításokat tartalmazza (köztük az effektek hangerejét is), mint a [pause menüé](./pause-menu.md#settings), a mentés és kilépés gombok nélkül.
- **(javaslat)** Ez a [füst és részecskék csúszkát](./pause-menu.md#füst-és-részecskék) és az [árnyékbeállítást](./pause-menu.md#árnyékok) is tartalmazza; a két helyen ugyanazt a beállítást módosítja.
- Gyenge (grafikus gyorsítás nélküli) gépen a grafikai beállítások alacsonyabb értékről indulnak, lásd [Gyenge gépek](./pause-menu.md#gyenge-gépek).
- A háttérzene a főmenüben is szól, az első felhasználói művelet után, lásd [Zene és hangeffektek](./sfx.md).

## Mentési kártyák

**Jóváhagyva (2026-12-08):** a három mentési kártya és a `CONTINUE` gomb az [új játék képernyő](./new-game.md#helyi-mentések-ezen-a-gépen) `EGYJÁTÉKOS` fülére költözött, a szabályaik ott vannak. Az alattuk futó elválasztó vonal a főmenüből megszűnt.

## Mentés tárolása és fiók

- **Jelenleg:** a mentés bejelentkezés nélkül, a böngészőben (`localStorage`) tárolódik.
- **Jóváhagyva (2026-12-11):** a főmenü **jobb felső sarkában** is ott a Google-fiók, ugyanúgy, mint az [új játék képernyőn](./new-game.md#fiók-jobb-felső-sarok). Kilépve `BELÉPÉS GOOGLE-LEL` (sikertelen belépésnél alatta pirosan a hiba). Belépve a profilkép a választott szín gyűrűjében, `Név#1234` és `KILÉPÉS`; a névre kattintva az új játék képernyő nyílik a névválasztó ablakkal. Belépve, de név nélkül a név helyén `JÁTÉKOSNEVED` gomb áll, amely ugyanígy a névválasztóhoz visz. Firebase-beállítás nélkül a sarok üres.
- **Jóváhagyva (2026-12-08):** Google-belépés után a játék a fiókba (Firebase) is ment, legfeljebb 10 névvel ellátott mentést; a helyi mentések ettől külön megmaradnak. Részletek: [új játék képernyő, felhős mentések](./new-game.md#felhős-mentések-belépve).

## Mobil eszközök

**Jóváhagyva (2026-12-16): a játék mobilon is játszható lesz, érintéses vezérléssel** (telefon és táblagép; kamera, kijelölés, építés, görgetés érintéssel). A megvalósítás terve: [`plans/mobile-plan.md`](../plans/mobile-plan.md); a részletek (tájolás, HUD-mezők, egy vagy két koppintásos építés, 20 MB-os mobil kezdőlap) ott dőlnek el, és utána kerülnek ide. A CrazyGames-buildben a mobil módot a CG eszközfelismerése (`systemInfo`) kapcsolja, nem az érintés észlelése. **A CrazyGames-beküldés (döntés 2026-12-17) addig „desktop only”** ([CrazyGames-csomag](./crazygames.md#képernyő-és-eszközök)).

**Amíg a mobil mód nem készül el**, a lenti tájékoztató képernyő marad érvényben: a játék **csak asztali számítógépen** működik. Mobil eszközön egyetlen képernyő jelenik meg, amely ezt közli; a játék nem töltődik be, a főmenü sem érhető el.

- **(javaslat)** A képernyő szövege: `THIS GAME ONLY WORKS ON A DESKTOP COMPUTER.`
- **(javaslat)** Megjelenése a főmenüt követi: sötétkék háttér fehér négyzethálóval, felül a `TURNIN' GREEN` cím, alatta középen a szöveg. Álló és fekvő tájolásban is olvasható, gombok nélkül.
- **(javaslat)** Felismerés: az oldal egy kis belépő szkripttel indul. Mobilnak számít az eszköz, ha a `navigator.userAgentData.mobile` igaz, vagy a user agent mobil eszközre utal, vagy az elsődleges mutatóeszköz érintés (`matchMedia('(hover: none) and (pointer: coarse)')`), nincs pontos mutatóeszköz (`(any-pointer: fine)` nem teljesül), **és** a böngésző nem jelzi, hogy asztali rendszeren fut (`navigator.userAgentData.mobile === false`, vagy ennek hiányában Windows, Linux-asztal vagy ChromeOS a user agentben). **2026-12-11:** az érintőképernyős notebook számítógépnek számít, akkor is, ha a böngésző az érintést jelenti elsődlegesnek, a touchpadot pedig nem jelzi (Chrome és Brave Windowson). A játék kódja (Phaser, Three.js) és eszközei csak asztali gépen töltődnek be, dinamikus `import()`-tal.
- **(javaslat)** Az ablak szélessége önmagában nem számít: a keskenyre húzott asztali böngészőablak és az érintőképernyős laptop (egér vagy touchpad az elsődleges) nem mobil.
- **Jóváhagyva:** a táblagép is mobilnak számít.

## Adatvédelmi tájékoztató

- **Jóváhagyva (2026-12-17):** a főmenü jobb alsó sarkában egy halvány, nem blokkoló sor: `Online play stores your player name, friends and chat.` (magyarul `Az online játék tárolja a játékosnevedet, a barátaidat és a chatet.`), mellette a `Privacy Policy ↗` (`Adatvédelmi tájékoztató ↗`) link, amely új lapon nyitja meg a `privacy.html` oldalt (`game/public/privacy.html`, angolul és magyarul). A CrazyGames ezt kéri, ha a játék a SDK eseményein túl személyes adatot tárol ([02-technical](../docs/crazy-games/requirements/02-technical.md), User Consent).
- Az oldal az adatkezelőt (Viktor Bozzay), az elérhetőséget, a tárolt adatokat, a tárolás helyét (CrazyGames-változat: Cloudflare, webes változat: Firebase) és a fiók törlését írja le. Ha a tárolt adatok köre változik, az oldalt is frissíteni kell.

## Minimális ablakméret

- **Jóváhagyva (2026-12-16, korábban 1300 × 620):** a játékhoz legalább **800 × 400 CSS-pixeles** böngészőablak kell. Így a CrazyGames legkisebb keretében is játszható (a QA eszközben 821 × 418), nem csak teljes képernyőn ([reszponzív felület](./ui_menu-sys.md#felületskála)). Ennél keskenyebb vagy alacsonyabb ablakban a mobil képernyőhöz hasonló tájékoztató takarja a játékot: `TURNIN' GREEN` cím, alatta `THIS GAME NEEDS A WINDOW AT LEAST 800 PX WIDE AND 400 PX HIGH.` (magyarul `A JÁTÉKHOZ LEGALÁBB 800 PX SZÉLES ÉS 400 PX MAGAS ABLAK KELL.`), és a jelenlegi méret.
- **Jóváhagyva:** a tájékoztató a teljes képernyős nézetet javasolja (F11), és `FULL SCREEN` (`TELJES KÉPERNYŐ`) gombbal teljes képernyőre vált. Ha a böngésző nem tud teljes képernyőre váltani, vagy már az, a gomb nem látszik, és a szöveg az ablak kinagyítását vagy a böngésző kicsinyítését (Ctrl −) javasolja.
- **Jóváhagyva:** a feltétel folyamatosan érvényes: ha játék közben lesz túl kicsi az ablak, a tájékoztató megjelenik, és a játék megáll; ha újra elég nagy, eltűnik, és a játék onnan folytatódik.
- A mobil képernyő elsőbbséget élvez: mobil eszközön csak az jelenik meg.
- A szöveg nyelve a beállításokban választott nyelv, ha még nincs ilyen, a böngészőé (a CrazyGames-csomagban a CrazyGames nyelve, lásd a [beállításokat](./pause-menu.md#settings)).

## Elfogadási feltételek

1. A főmenü a fenti elrendezést és színeket mutatja; mentési kártyák és `CONTINUE` gomb nincs rajta.
2. A `NEW GAME` (`PLAY`) melletti nyíl egérráhúzásra animál; a gomb az [új játék képernyőt](./new-game.md) nyitja.
3. Mobil eszközön csak a tájékoztató képernyő jelenik meg angol szöveggel; a Phaser, a Three.js, a modellek és a hangok nem töltődnek le.
4. Asztali gépen legalább 800 × 400 pixeles ablakban a főmenü jelenik meg; kisebb ablakban a [minimális ablakméret](#minimális-ablakméret) tájékoztatója, teljes képernyő gombbal, és a játék áll, amíg az ablak kicsi.
5. A `WIKI` gomb megnyitja az asset-wikit, onnan vissza lehet térni a főmenübe.
6. A `TUTORIAL` gomb megnyitja az [útmutatót](./tutorial.md), onnan vissza lehet térni a főmenübe.
7. A főmenü alján az adatvédelmi sor látszik, a link új lapon nyitja meg a `privacy.html` oldalt.
