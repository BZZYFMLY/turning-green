# Turnin' Green

Böngészőben futó ipari tycoon játék környezetvédelmi dilemmával: a játékos termelési láncokat épít és fejleszt, és közben egyensúlyoz a gazdasági növekedés és a kibocsátás között. A HUD-on egyetlen CO₂-szám látszik százalékban: 15%-tól villog, **20%-nál vége a játéknak**.

A játék Phaserrel, Three.js-szel és Vite-tal készült, és GitHub Pagesen fut.

## A játék röviden

- **Gazdaság:** bányák, kutak, erőművek, finomítók és gyárak termelnek a közös raktárba; a termékek a dashboard MARKET lapján eladhatók (egyenként vagy a tartalékok felett mindent egyszerre).
- **Atomenergia:** uránbánya → dúsító → atomerőmű; a kiégett fűtőelem 10 raktárhelyet foglal, elszállítása kézi és pénzbe kerül.
- **Energia:** minden épület energiát kér; transzformátor nélkül a termelt energia 10%-a elvész.
- **Tech tree:** fosszilis, tiszta és nukleáris ág; amelyikből több épület áll, az olcsóbb.
- **Környezet:** a gáztisztító a legfeljebb 1 mezőnyire álló szennyező épületeket tisztítja (az épületek között kötelező 1 mező térköz); a kibocsátás ködként is megjelenik a pályán. A CO₂ 20%-nál vége a játéknak.
- **Világ:** naptár szerinti eső és havazás (hóval kifehéredő táj), sűrű természeti díszítés.
- **Segítség:** szöveges útmutató (TUTORIAL) a főmenüben és a dashboardon, asset-wiki, épületlista koordinátákkal és a képernyő szélén megjelenő jelölőkkel.
- **Mentés:** három mentési hely a böngészőben; magyar és angol nyelv.

A pontos szabályok és elfogadási feltételek a [`spec/`](./spec/) mappában vannak, ez a játék viselkedésének forrása.

## Irányítás

| Művelet | Billentyű / egér |
|---|---|
| Kamera mozgatása | `W` `A` `S` `D` vagy nyilak, bal gombos húzás |
| Forgatás | `Q` / `E`, jobb gombos húzás |
| Döntés | jobb gombos húzás fel-le |
| Nagyítás | egérgörgő |
| Dashboard (piac, épületek, tech tree, építés, útmutató, wiki, beállítások) | `Tab` vagy a HUD gombja |
| Építés | kártya kiválasztása, majd kattintás a pályán; `Shift`-tel több is lerakható |
| Forgatás lerakás közben | `R` / `Shift+R` vagy a ⟳ gomb |
| Játéksebesség 1× / 2× / 5× | `1` / `2` / `3` vagy a HUD gombjai |
| Lerakás megszakítása | jobb klikk vagy `Esc` |
| Épület adatai, bontás | kattintás az épületre |
| Pause menü, beállítások, mentés | `Esc` |
| Teljesítménykijelző | `F3` |

## Futtatás

Node.js 22 kell hozzá.

```bash
cd game
npm install
npm run dev          # fejlesztői szerver
npm run build        # éles build a game/dist mappába
npm run preview      # az éles build kipróbálása
npm run simulate     # a játéklogika szabály- és balanszellenőrzése böngésző nélkül
npm run typecheck    # JSDoc típusellenőrzés
```

A `main` ágra küldött commitok után a GitHub Actions felépíti a `game/` projektet, és kiteszi GitHub Pagesre. Részletek: [`game/README.md`](./game/README.md).

## A repó felépítése

| Mappa | Tartalom |
|---|---|
| [`game/`](./game/) | az éles játék (Vite, Phaser 4, Three.js, sima JavaScript) |
| [`spec/`](./spec/) | specifikáció: játékmenet, épületek és tech tree, gazdaság, menük, hangok, fények |
| [`plans/`](./plans/) | megvalósítási terv |
| [`assets/`](./assets/) | 3D modellek (`models/<modell>/`: `.blend`, `.glb`, Blender-szkript), zene, hangeffektek, ikonok |
| [`study/`](./study/) | kísérletek: modellenként egy kis Vite projekt, és az `all-assets` méretösszehasonlító oldal |
| [`SCREENS/`](./SCREENS/) | képernyőtervek |
| [`AGENTS.md`](./AGENTS.md) | közös utasítások az AI kódoló ügynököknek |

## Hogyan készült

A projekt AI-eszközökkel készült:

| Terület | Eszköz |
|---|---|
| Kód | Antigravity IDE, Claude Opus 4.6 |
| 3D modellek | Blender és Blender MCP, Claude Sonnet 4.6 és Claude Opus 4.6 |
| Zene | Suno AI v4 |
| Specifikáció és tervezés | VS Code, ingyenes GitHub Copilot Chat és Codex |
| Képernyőtervek | Base44 |

### Telepített skillek

A skillek a [`.github/skills/`](./.github/skills/) mappában vannak (másolatuk: `.claude/skills/`):

- **Matt Pocock Engineering Skills**: tervezés, kódarchitektúra, hibakeresés, TDD és dokumentáció (licenc: `mattpocock-skills-LICENSE.txt`);
- **Blender Modeling skills** (`blender-*`): modellezés, anyagok, export és kötelező minőségellenőrzés (`blender-asset-qa`);
- **Phaser Coding skill**: a Phaser játékfejlesztési útmutatók (scene-ek, input, kamerák, részecskék, hang, UI, QA).
