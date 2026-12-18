# Turnin' Green

Böngészőben futó ipari tycoon játék környezetvédelmi dilemmával: a játékos termelési láncokat épít és fejleszt, és közben egyensúlyoz a gazdasági növekedés és a kibocsátás között. A HUD-on egyetlen CO₂-szám látszik százalékban: 15%-tól villog, **20%-nál vége a játéknak**.

A játék Phaserrel, Three.js-szel és Vite-tal készült. Két változata van: a Firebase-es webes változat GitHub Pagesen fut, a Cloudflare-szerveres változat a CrazyGames-en (lásd [Telepítés](#telepítés-deploy)).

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
| Dashboard (piac, építés, tech tree, épületek, útmutató, wiki, beállítások) | `Tab` vagy a HUD gombja |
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

További parancsok (többjátékos tesztek, Cloudflare-szerver helyben, CrazyGames-csomag): lent és a [`game/README.md`](./game/README.md)-ben.

## Telepítés (deploy)

Egy játék, két build, két védett ág. Mindkettőre csak pull requesttel kerül változás, és a push (a merge is) azonnal telepít. A részletes háttér: [`plans/done/dual-deploy-plan.md`](./plans/done/dual-deploy-plan.md).

| Ág | Workflow | Mit telepít | Hova |
|---|---|---|---|
| `develop` | [`deploy-pages.yml`](./.github/workflows/deploy-pages.yml) | a Firebase-es build és az adatbázis-szabályok | GitHub Pages + Firebase (`turning-green-game`) |
| `main` | [`deploy-cloudflare.yml`](./.github/workflows/deploy-cloudflare.yml) | a Cloudflare-szerver (Worker + Durable Object), majd a CrazyGames-csomag | Cloudflare Workers; a csomag letölthető artifact |

Mindkét workflow először a [`ci.yml`](./.github/workflows/ci.yml) teszteit futtatja (mindkét backenddel), és csak ha azok zöldek, akkor telepít. A `ci.yml` minden pull requestnél és branch-pushnál is lefut.

### A `develop` ág: GitHub Pages + Firebase

1. **Szabályok:** a `database.rules.json` kimegy a Firebase-projektbe (a `firebase` environment `FIREBASE_SERVICE_ACCOUNT` titka kell hozzá; nélküle a lépés figyelmeztetéssel kimarad).
2. **Játék:** `npm run build -- --base=/<repo>/`, a Firebase webes beállításai a repository változóiból (`VITE_FIREBASE_*`, Settings → Secrets and variables → Actions → Variables). Nélkülük a játék csak egyjátékos.
3. A build a GitHub Pagesre kerül.

A szabályok a játék előtt mennek ki, mert az új kliensnek az új szabályok kellenek.

### A `main` ág: Cloudflare-szerver

A `cloudflare` environment tartalmazza (Settings → Environments → cloudflare):

| Fajta | Név | Mire kell |
|---|---|---|
| titok | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | a telepítéshez (Workers Scripts: Edit) |
| titok | `CF_AUTH_SECRET` | a vendégtokenek aláírása; ha megváltozik, minden vendég kijelentkezik |
| változó | `CG_GAME_ID` | a CrazyGames-játék azonosítója: csak ennek a játéknak a CG-tokenje léphet be |
| változó | `CF_SERVER_URL` | a Worker címe (`https://turning-green.<aldomain>.workers.dev`): ezzel beszél a CrazyGames-csomag |
| változó (nem kötelező) | `ALLOWED_ORIGINS` | az engedett böngésző-originek; alapból a CrazyGames játékkerete és a `localhost` |
| változó (nem kötelező) | `VITE_CG_REWARDED`, `VITE_CG_LEADERBOARD_KEY` | jutalmazott reklám és ranglista, csak Full Launch után |

Telepítve a Worker csak backend (`/api/*`, `/db`): a játékot a CrazyGames-csomagból játsszák. Kézi telepítés (bejelentkezett `cf` CLI-vel): `cd game && npx cf deploy --mode cloudflare`; a titkokat a `cf workers secrets` paranccsal kell beállítani.

### CrazyGames-csomag

A `main` telepítése után a workflow `crazygames` jobja elkészíti a csomagot (`npm run build:cg`), amely a telepített Workert használja. Ez a futás `turning-green-crazygames` artifactja (30 napig marad meg).

1. **Letöltés:** `cd game && npm run download:cg` (a legutóbbi sikeres `main`-telepítésé; adott futásé: `npm run download:cg -- <run-id>`). A csomag a repó gyökerében lévő, gitignore-olt `build-crazy-games/` mappába kerül. Kell hozzá a bejelentkezett `gh` CLI. A `gh run download`-ot ne futtasd `-D` nélkül, mert az aktuális mappába csomagol ki.
2. **Feltöltés:** CrazyGames Developer Portal → a játék → új verzió. A mappa **tartalmát** (`index.html`, `privacy.html`, `assets/`) kell a feltöltési mezőbe húzni; zipet a portál nem fogad el.
3. **Próba:** a portál előnézetében (Preview / QA tool): betöltés, vendég és CG-fiókos belépés, többjátékos szoba két böngészőből.
4. Beküldés és QA: [`plans/crazygames-submission-checklist.md`](./plans/crazygames-submission-checklist.md). A CrazyGames-integráció lépései skillként: `cg-*` skills in [`.claude/skills/`](./.claude/skills/cg-overview/SKILL.md) (start with `cg-overview`).

**Helyi build:** `cd game && npm run build:cg` ugyanezt a csomagot építi a `game/dist-crazygames/` mappába és a `game/turning-green-crazygames.zip`-be, a telepített Worker ellen (a cím a `game/.env.crazygames`-ben van; a `VITE_CF_SERVER` környezeti változó felülírja). A `.env.local` Firebase-beállításai nem kerülnek bele. A helyi build verziója `-dev` végű, ezért feltöltéshez a CI csomagja a jobb.

**Helyi teszt:**
- a telepített szerver ellen: `npm run build:cg`, majd `npx vite preview --mode crazygames` (a szerver a `localhost`-ot is engedi);
- a helyi szerver ellen: az egyik terminálban `npm run dev:cf` (a Worker és a játék helyben), a másikban `VITE_CF_SERVER=http://localhost:5173 npm run build:cg`.

**Kompatibilitás:** a szerver és a kliens együtt változik. Ha egy változás a protokollt vagy a `database.rules.json`-t érinti, a régi CrazyGames-csomag az új szerverrel nem biztos, hogy működik. Ilyenkor a `main` telepítése után rögtön töltsd fel az új csomagot. Ugyanígy a Firebase-szabályok a `develop` webes buildjével együtt mennek ki.

### Verziószám

A főmenü jobb alsó sarkában látszik. A `game/package.json` adja a `major.minor.patch` alapot; a `main` CI-buildje a patch-hez hozzáadja az alapverzió óta a `main`-be került merge-ek számát (`game/scripts/appVersion.mjs`). Új minor vagy major verziót kézzel kell beírni a `package.json`-ba (`npm version <x.y.z> --no-git-tag-version` a `game/` mappában). Minden más build (helyi, `develop`) `-dev` végű.

### Tesztek telepítés előtt

```bash
cd game
npm run typecheck
npm run simulate && npm run determinism
npm run servertest                 # a Cloudflare-szerver szabálymotorja, offline
npm run emulators                  # külön terminálban: Firebase-emulátor
npm run rulestest && npm run nettest
npm run dev:cf                     # külön terminálban: a Cloudflare-szerver helyben
CF_SERVER=http://localhost:5173 npm run nettest:cf
```

A CI ugyanezeket futtatja mindkét backendre.

## A repó felépítése

| Mappa | Tartalom |
|---|---|
| [`game/`](./game/) | az éles játék (Vite, Phaser 4, Three.js, sima JavaScript) |
| [`spec/`](./spec/) | specifikáció: játékmenet, épületek és tech tree, gazdaság, menük, hangok, fények |
| [`plans/`](./plans/) | nyitott tervek; a megvalósítottak a `plans/done/` mappában |
| [`assets/`](./assets/) | 3D modellek (`models/<modell>/`: `.blend`, `.glb`, Blender-szkript), zene, hangeffektek, ikonok |
| [`study/`](./study/) | kísérletek: modellenként egy kis Vite projekt, és az `all-assets` méretösszehasonlító oldal |
| [`screens/`](./screens/) | képernyőtervek |
| [`AGENTS.md`](./AGENTS.md) | közös utasítások az AI kódoló ügynököknek |

## Hogyan készült

A fejlesztés 9 napig tartott (2026. november 29. – december 7.). Ebből 1 nap előzetes tervezés, 2 nap modellgenerálás, 1 egész napos workshop és 2 nap tesztelés, hibajavítás és egyensúlyozás volt.

A projekt AI-eszközökkel készült:

| Terület | Eszköz |
|---|---|
| Kód | Antigravity IDE, Claude Opus 4.6 |
| 3D modellek | Blender és Blender MCP, Claude Sonnet 4.6 és Claude Opus 4.6 |
| Zene | Suno AI v4 |
| Hangeffektek | Suno AI |
| Specifikáció és tervezés | VS Code, ingyenes GitHub Copilot Chat és Codex |
| Képernyőtervek | Paintben rajzolt drótvázak (AI nélkül) |
| Első prototípus | Base44; kísérlet volt, belőle semmi nem került a játékba |

### Telepített skillek

A projektre három AI-skillcsomag lett telepítve. A skillek a [`.github/skills/`](./.github/skills/) mappában vannak (másolatuk: `.claude/skills/`):

- **Blender skillek** (`blender-*`), szerző: **EL4CTEO**: modellezés, anyagok, export és kötelező minőségellenőrzés (`blender-asset-qa`);
- **Phaser 4 skillek**, szerző: **Yakoub-AI**: a Phaser játékfejlesztési útmutatók (scene-ek, input, kamerák, részecskék, hang, UI, QA);
- **Engineering skillek**, szerző: **Matt Pocock**: tervezés, kódarchitektúra, hibakeresés, TDD és dokumentáció (licenc: `mattpocock-skills-LICENSE.txt`).

## Tervek a szekszárdi versenyre

- **Állatvilág:** állatok a pályán, az épületeket kerülve.
- **Multiplayer:** valós idejű adatbázissal; Google-bejelentkezés, szobák, meghívók, barátok, chat.
- **Seed a világgeneráláshoz.**
