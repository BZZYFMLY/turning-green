# Terv: reszponzív felület (HUD, dashboard, menük)

> **Állapot:** kész, 2026-12-17 (jóváhagyva 2026-12-16). Az elfogadási feltételek (7.) teljesülnek, a [CrazyGames-terv](../crazygames-multiplayer-plan.md) végrehajtása kezdődhet. **Döntések (2026-12-16):**
> - **Első lépés:** a felület refaktora. A cél, hogy a játék a Full HD képernyőn adódó CrazyGames-keretben (919×474), sőt **900×450 CSS px-en** is élvezhető legyen, ne csak teljes képernyőn. A mobilos játék a **második lépés**, külön tervvel.
> - **Megközelítés: globális UI-skála** (`game/src/ui/uiScale.js`) a 3.1 elemenkénti tokenjei helyett. A Phaser logikai mérete `ablak / s`, és a vászon a valódi méretre nyúlik (`hidpi.js`), így a jelenetek kódja változatlan marad.
>   - A skála: `s = clamp(min(w / 1400, h / 720), 0,8, 1,2)`. 900×450-en s = 0,8 (logikai 1125×563), 1366×768-on kb. 1, Full HD-n 1,2.
>   - Minden képernyőnek **1125×563 logikai px**-en kell elférnie. Ez a 3.3 kompakt elrendezéseinek a célmérete.
>   - A 14 px-es logikai szöveg 0,8-as skálán 11,2 CSS px. A 14 px alatti logikai betűméretek ezért fokozatosan 14-re nőnek.
> - **Mérethatár:** 900×450 (3.4; korábban 1300×620).
> - **Ellenőrzés:** `game/dev/frame.html?w=900&h=450` (csak fejlesztéshez). Pontos méretű iframe-ben tölti be a játékot, mint a CrazyGames.
> - **Haladás (2026-12-16):**
>   - Kész: globális skála, 11 CSS px-es olvasható minimum (`readableSize`), `…`-es levágás (`clipText`), kompakt beállítássorok, dashboard-navigáció, PIAC lap, lobby és játék vége; 900×450-en és 1366×768-on böngészőben ellenőrizve.
>   - **Mérethatár 800×400, legkisebb skála 0,72 (2026-12-16):** a CG QA eszköze 821×418-as keretet ad. Ezen, 821×462-n, 1366×768-on és 1920×1080-on böngészőben ellenőrizve; szűk HUD (nincs KAMERA mező), még keskenyebb PIAC lap.
>   - Kész (2026-12-16): a 7.4 (betűméret-tokenek: `T.f`, minden `size` token), az `uishots` (`npm run uishots`, Chrome DevTools-protokollal, függőség nélkül; 9 méret × 22 képernyő, szövegellenőrzés: `src/debug/uiAudit.js`); az első futás hibái javítva (WIKI részletei kis ablakban, 8 fős lobby közepes ablakban; a főcím két sorát tévesen jelezte átfedésnek, a szabály pontosítva). Mind a 9 méreten zöld.
>   - **Kész (2026-12-17): többjátékos képernyők élő szerverrel**, a helyi Firebase-emulátoron (`npm run dev -- --ai`, majd `npm run uishots -- --mp`). Az oldal Google-fiókkal lép be az auth-emulátorba, és négy további fiókot is létrehoz. Képernyők: BARÁTOK ablak (kérés, elküldött kérés, két barát), kétfős lobby chattel, meghívóválasztó, egy barát meghívója, kétfős futó játék (HUD, mind a 8 dashboard-lap) és mindkét végképernyő (`MatchEnd`: kiesés és eredmény). Minden méret után a próbafiókok kilépnek a szobáikból, hogy ne fogyjanak el a szobahelyek (`MAX_ROOMS`).
>     - A futás egy hibát talált: kis ablakban (s = 0,72) a chat időbélyege rácsúszott az üzenetre, mert a `readableSize` megnövelte, a sorköz viszont rögzített volt. Javítva: a sorköz a mért szövegmagasságból számol (`ui/chatView.js`).
>     - Eredmény: mind a 9 méreten, 34 képernyőn (306 kép) zöld. A `nettest`, a `simulate`, a `determinism`, a `typecheck` és a `build` is zöld. A `nettest` üres szobahelyeket feltételez, ezért ne fusson egyszerre az `uishots --mp`-vel.
>   - A mobil külön tervben: [`mobile-plan.md`](../mobile-plan.md).
>
> **Sorrend: ezt a tervet KELL ELŐSZÖR végrehajtani, a [CrazyGames-terv](../crazygames-multiplayer-plan.md) előtt.** A CrazyGames előírja, hogy a játék 821×462 px-es iframe-ben is olvasható legyen. Amíg a felület nem reszponzív, a CG-terv egyik fázisa sem adható be. A CG-terv csak akkor kezdődhet, ha ennek a tervnek az elfogadási feltételei (7.) teljesülnek.
>
> Munkaigény-jelölés: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több.

## 1. Cél

A játék teljes Phaser-felülete (HUD, dashboard lapjai, főmenü, új játék, lobby, pause menü, ablakok) **821×462 és 1920×1080 CSS-pixel között** működjön, 1-es `devicePixelRatio` mellett is olvashatóan. A CrazyGames méretei ([03-gameplay](../../docs/crazy-games/requirements/03-gameplay.md)):

| Asztali, ablakban | Asztali, teljes képernyő |
|---|---|
| 821×462, 907×510, 1077×606, 1216×684 | 1280×720, 1366×768, 1536×864, 1920×1080 |

- Nagy képernyőn a felület **nőjön** is, ne maradjon apró.
- A 3D-világ (Three.js) nem része a tervnek: az már most is a teljes ablakot tölti ki.
- A mobilszűrő marad; mobilra nem tervezünk.

## 2. Kiindulópont

- **Méretezés:** a Phaser `Scale.RESIZE` módban fut (`main.js`), a vászon mérete az ablak CSS-mérete. A `ui/hidpi.js` a nagy pixelsűrűséget kezeli, a szöveg éles.
- **Közös elemek:** a felület elemei már egy közös gyárból jönnek (`ui/Ui.js`): `text`, `rect`, `image`, `button`, `iconButton`, `slider`, `choice`, `toggle`, `modal`, `blocker`, `zone`. A beviteli mező valódi `<input>` (`ui/domInput.js`). Kb. 356 hívás van belőlük a jelenetekben.
- **A gond az elhelyezés.**
  - Minden jelenet kézzel számolt, rögzített pixelértékekkel dolgozik: `BAR_H = 52`, `CHAT_H = 230`, a RANKING oszlopai `player: 150, money: 100…`, a tech tree `NODE_W = 280`, a lobby `BTN_W = 240`.
  - Kb. 15 különböző betűméret van szétszórva, 11 és 44 px között.
- **Mérethatár:** az `index.html` 1300×620 alatt letakarja a játékot („kicsi az ablak”), és teljes képernyőt ajánl fel.

## 3. Megközelítés

A meglévő `Ui`-t fejlesztjük tovább; nem írjuk újra a felületet.

**Elvetett lehetőségek:**
- **Teljes, megmaradó elemfa saját elrendezőmotorral:** túl nagy munka. A mai felület változáskor amúgy is újraépül, és ehhez egy elrendező függvény jobban illik.
- **HTML/CSS felület a vászon fölött:** a reszponzivitás és az éles szöveg ingyen jönne, de az egész felület újraírás lenne, és két rendszer élne egymás mellett.

### 3.1 Központi skála és méretlépcsők (S)

- **Egy skálatényező** a vászon méretéből, mindkét irányban:
  ```text
  s = clamp(min(szélesség / 1366, magasság / 768), S_MIN, S_MAX)
  ```
  Az alapméret 1366×768, mert ez a CG leggyakoribb teljes képernyős mérete. Javasolt korlátok: `S_MIN = 0,75`, `S_MAX = 1,4`.
  - A magasság ugyanúgy számít, mint a szélesség, mert a 16:9-es iframe-ekben gyakran a 462 px-es magasság a szűk keresztmetszet.
- **Töréspont** a skálázott (logikai) méretből:
  - `normal`: legalább 1200×640 logikai px;
  - `compact`: legalább 1000×560;
  - `tiny`: ez alatt.
- **Méretlépcsők (tokenek)** a `T` mellett; az elemek **ezeket kapják, nem pixelt**:
  - betű: `xs` 11, `s` 12, `m` 14, `l` 16, `xl` 20, `xxl` 28, `hero` 40 (× s);
  - térköz: `gap`, `pad`; gombmagasság; ikonméret.
- **Alsó betűméret-határ:** semmilyen szöveg nem lehet 11 CSS-px-nél kisebb, akármekkora az `s`. Ami így nem fér el, annak a töréspont szerint más elrendezést kell kapnia (3.3), nem kisebb betűt.
- **Átméretezés:** ablakméret-változáskor a skála és a töréspont újraszámolódik, és az aktív felületek újraépülnek. Ez ma is így van a `resize` eseménynél.

### 3.2 Elrendező segédek (M)

Kis, állapot nélküli segédek az `ui/layout.js`-ben, amelyek téglalapokat adnak vissza; az elemek ezekbe kerülnek:

```text
row(rect, items, { gap, align })        // vízszintes sor: fix, arányos (flex) és tartalomhoz igazodó szélességek
col(rect, items, { gap })               // függőleges oszlop ugyanígy
grid(rect, { cols, minCellW, gap })     // rács: annyi oszlop, amennyi minCellW-vel elfér
inset(rect, pad), anchor(rect, w, h, 'top-right' | 'center' | …)
scrollArea(rect, contentH)              // görgethető terület (egérgörgő, ▲ ▼), a mai listák mintájára
fitText(text, maxW, { minSize })        // betűméret csökkentése a határig, utána „…” (mint a RANKING nevei)
```

- Az oszlopszélességek **prioritást** kapnak: kis méretnél a kevésbé fontos oszlop elmarad (például a RANKING láncoszlopai `tiny` méretben).

### 3.3 Kompakt elrendezések jelenetenként (L)

| Felület | `compact` | `tiny` |
|---|---|---|
| HUD felső sáv | rövidebb feliratok | csak ikonok és számok; a részletek tooltipben |
| HUD épületjelölők, játékoslista, chat | keskenyebb | a chat összecsukható; a játékoslista ikonokra szűkül |
| Épület adatablak | keskenyebb | görgethető, a kamera szélén |
| Dashboard (BUILD, MARKET, TECH TREE, RANKING, BUILDINGS) | kevesebb oszlop | a táblázatok görgethetők, a tech tree nagyítható és húzható |
| Főmenü, új játék, lobby | két oszlop marad | egy oszlop, fülekkel (például lobby: játékosok / chat) |
| Ablakok (pause, `KIESTÉL`, eredménytábla, szavazások) | változatlan | a képernyő 90%-a, görgethetők |

A pontos elrendezést jelenetenként a projekt gazdája hagyja jóvá, a próbaképek (3.5) alapján.

### 3.4 A mérethatár (S)

- Az `index.html` alsó határa 1300×620-ról **800×450-re** csökken. Ennél kisebb ablak asztali gépen ritka, a CG legkisebb mérete pedig 821×462.
- A „kicsi az ablak” üzenetből kikerül a teljes képernyő ajánlata, mert a CG tiltja a saját teljes képernyős gombot. A web-buildben a teljes képernyős tipp maradhat.

### 3.5 Ellenőrzés: képernyőképek a CG-méreteken (M)

- Új szkript (`npm run uishots`, Playwright vagy Chrome headless): elindítja a játékot, és a 8 asztali CG-méreten képernyőképet készít a fő képernyőkről:
  - főmenü, új játék, lobby;
  - HUD, mind az 5 dashboard-lap;
  - pause menü, egy ablak.
- Egy bot-mentésből indul, így minden kép ugyanazt mutatja.
- **Automatikus ellenőrzés** minden képernyőn:
  - egyetlen szöveg sem kisebb 11 px-nél;
  - semmi nem lóg ki a vászonból;
  - két szöveg nem fedi egymást.
  Az `Ui` minden szöveget nyilvántart, így ez a téglalapokból kiszámolható.
- A képek a `study/responsive-ui/` alá kerülnek, és szemmel is átnézhetők.

## 4. Végrehajtás

| Lépés | Tartalom | Igény |
|---|---|---|
| 1 | skála, töréspontok és tokenek az `Ui`-ban (3.1); a `uishots` váza (3.5) | M |
| 2 | elrendező segédek (3.2), egységtesztekkel | M |
| 3 | **próba: a HUD felső sávja** az új módszerrel, képekkel a 8 méreten. Döntési pont: ha a módszer nem működik jól, itt módosítjuk, mielőtt továbbmegyünk | M |
| 4 | a HUD többi része (épületjelölők, játékoslista, chat, adatablak, szavazóablakok) | M |
| 5 | dashboard: a 5 lap | L |
| 6 | főmenü, új játék fül, lobby, fiók, barátok, meghívások | L |
| 7 | pause menü, eredmény- és kiesés-ablakok, betanítás, wiki | M |
| 8 | mérethatár (3.4); a spec frissítése | S |

Minden lépés után: `typecheck`, `build`, `uishots`; a többjátékos képernyőknél `nettest` is.

## 5. Spec-változások

- [`spec/main-menu.md`](../../spec/main-menu.md#minimális-ablakméret): az új mérethatár és a teljes képernyő ajánlatának megszűnése a CG-buildben.
- [`spec/ui_menu-sys.md`](../../spec/ui_menu-sys.md): a skála, a töréspontok, a tokenek és az alsó betűméret-határ, mint a felület közös szabályai.
- [`spec/dashboard.md`](../../spec/dashboard.md) és a HUD-ot leíró részek: a kompakt elrendezések, a jóváhagyás után.

## 6. Kockázatok

- **A mennyiség:** kb. 356 elemhívás és sok kézzel számolt koordináta. Ezért megy jelenetenként, és ezért van a 3. lépés döntési pontja.
- **Sűrű képernyők `tiny` méretben** (tech tree, piac): ezeket görgetés és nagyítás menti, nem a betű csökkentése.
- **Teljesítmény:** az átméretezéskori újraépítés ma is megtörténik, és nem lesz gyakoribb.

## 7. Elfogadási feltételek

1. Mind a 8 asztali CG-méreten (821×462 … 1920×1080) minden fő képernyő használható: minden gomb elérhető, nincs kilógó vagy egymást fedő szöveg (`uishots` zöld).
2. 1-es `devicePixelRatio` mellett a legkisebb szöveg is legalább 11 CSS-px.
3. 1920×1080-on a felület nagyobb, mint 1366×768-on (a skála felfelé is működik).
4. A jelenetekben nincs rögzített betűméret: minden szöveg tokent használ.
5. Az egyjátékos és a többjátékos mód viselkedése nem változik (`simulate`, `determinism`, `nettest` zöld).
6. **Csak ezek teljesülése után kezdődhet a [CrazyGames-terv](../crazygames-multiplayer-plan.md) végrehajtása.**
