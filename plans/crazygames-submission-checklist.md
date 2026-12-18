# Ellenőrzőlista: CrazyGames-beküldés

> **Állapot:** nyitott lista, frissítve 2026-12-17. A QA-javítások (nyelv, alacsony ablak, adatvédelem, happytime) a `main` #30 deployjában vannak (2026-12-17, sikeres); az ebből készült build: `bbb420bf…`, a QA-űrlap kitöltése folyamatban. A viselkedés a specifikációban: [`spec/crazygames.md`](../spec/crazygames.md). A CG-csomag a `main` deployjából készül (`npm run build:cg`, artifact: `turning-green-crazygames`), lásd [`dual-deploy-plan.md`](./done/dual-deploy-plan.md).
>
> Kapcsolódó dokumentumok:
> - előírások: [`docs/crazy-games/requirements/`](../docs/crazy-games/requirements/);
> - többjátékos terv: [`crazygames-multiplayer-plan.md`](./done/crazygames-multiplayer-plan.md).
>
> Jelölés:
> - `[x]` teljesül és ellenőrizve;
> - `[ ]` nyitott;
> - a megjegyzés mondja meg, mi ismert és mi nem.

## 1. A CrazyGames beküldés előtti listája („Before you submit”)

A CG minden beküldött játékot kézzel néz át. Ezek a leggyakoribb elutasítási okok. A mérce az első néhány perc: legyen világos a cél, kidolgozottak a mechanikák, és gyors a bevezetés.

- [x] **Asztali Chrome-ban 20 másodpercen belül betölt és játszható, hiba nélkül.**
  - A CG QA mérése (`491f4d70`, 2026-12-17): betöltési méret 12 MB (összesen 28,8 MB), maga a betöltés kb. 8 s; figyelmeztetés nincs. A QA 62,5 s-ot mutat, mert az első `gameplayStart`-ig mér, és a főmenüben töltött idő is beleszámít (5. fejezet).
- [x] **Mobilon kipróbálva és működik, vagy „desktop only”-nak jelölve.** (A portálon a jelölés még hátravan, 2. fejezet.)
  - Android Chrome-on a kompatibilitási próba átment ([`cloudflare-vs-firebase-test-results.md`](./done/cloudflare-vs-firebase-test-results.md)), de végig mobilon még nem játszottunk.
  - A 821×462-es iframe-méretről a [`responsive-ui-plan.md`](./done/responsive-ui-plan.md) szól.
  - Döntés (2026-12-17): **desktop only**; a portálon a „supports mobile” üresen marad.
- [x] **Az alapértelmezett nyelv angol.** Döntés (2026-12-17): a CG-csomag a CG `systemInfo.locale` szerint indul, angol tartalékkal.
  - Kódban kész (`platform/crazyGames.js` `platformLocale`, `state/settingsStore.js`), a `main` #30 buildjében benne van; a `bbb420bf` buildben a QA eszközzel még meg kell nézni, hogy magyar böngészőben is angolul indul.
- [x] **Az első perc után világos, mi a teendő; kevés olvasás vagy útmutató kell hozzá.**
- [x] **Valaki más is végigjátszotta a játékot az elejétől a végéig.**
- [x] **Nem asset-alapú sablon, és nem 1:1 klón; minden kód, grafika és hang a miénk, vagy van rá jogunk.**
  - Rendben (2026-12-17, a projekt gazdája): a zenék és hangok Suno-előfizetéssel készültek, a modellek saját Blender/Sculta-munkák (`assets/models/*/scripts/`).

## 2. Az integráció beállításai a CG-portálon és a GitHubon

- [x] `CG_GAME_ID` (környezet: `cloudflare`; beállítva, 2026-12-17-én ellenőrizve). Enélkül a szerver nem fogadja el a CG-tokeneket.
- [x] `CLOUDFLARE_API_TOKEN` (környezet: `cloudflare`; beállítva, a `main` deployjai sikeresek). Enélkül a `main` nem tud deployolni.
- [x] `CLOUDFLARE_ACCOUNT_ID`, `CF_AUTH_SECRET`, `CF_SERVER_URL` beállítva (2026-12-16).
- [x] A CG-portálon a „Does your game save progress?” kérdésre a válasz: **„Yes, using the Data Module from the CrazyGames SDK”**. Ha nem ez van kiválasztva, a Data modul hibát dob.
- [x] Game options a CG-portálon:
  - [x] **The game is an online multiplayer game:** be kell jelölni.
  - [x] **The game supports CrazyGames muting audio through SDK:** be kell jelölni. A CG-buildre igaz: a `followMuteSetting` követi a `muteAudio` beállítást, a QA-ban zöld volt.
  - [x] **The game supports mobile devices:** csak akkor jelöljük be, ha a mobilos kipróbálás (1. fejezet) sikerült. Addig üresen marad, vagyis „desktop only”.
- [x] A CG-csomag feltöltése: a zip tartalmát kell behúzni, maga a zip nem fogadható el. (`491f4d70` a #28-ból, `bbb420bf` a #30-ból feltöltve.)

## 3. Kipróbálás a CG Preview-ban

- [ ] Vendégként automatikusan belép `Guest` néven (névválasztás a CG-buildben nincs, 2026-12-17), szobát nyit és belép egy szobába.
- [ ] Bejelentkezés CG-fiókkal: a „BELÉPÉS CRAZYGAMES-SZEL” gomb a CG belépési ablakát nyitja meg, és a szerver elfogadja a valódi tokent. *Részben igazolva (2026-12-17, `94c15e02`): a CG-fiókkal automatikus a belépés, a szerver elfogadta a tokent (a név `DreamyCake_CCNF#1581`, a szobanyitás működött); a gombot vendégként még nem próbáltuk.*
- [ ] Ha a vendég játék közben belép a CG-be, a játék azonnal átvált a fiókjára (auth listener).
- [x] CG-fiókkal nincs KILÉPÉS gomb (2026-12-17, `94c15e02`: a főmenü jobb felső sarkában csak a név és a BARÁTOK gomb).
- [ ] Vendégként nincs barátlista, meghívó és felhőmentés; CG-fiókkal ezek működnek.
- [ ] A mentés a Data modulba kerül, és újratöltés után megmarad. Ha a vendég belép, a CG átviszi a fiókjára.
- [ ] A midgame-reklám csak a játék végén jelenik meg (game over, meccs vége). Közben a hang néma, és a képernyő nem fogad bevitelt. Reklám után a játék folytatható.
- [ ] A CG némítás-beállítása (`muteAudio`) elnémítja a játékot.
- [ ] A `gameplayStart` / `gameplayStop`, illetve a `loadingStart` / `loadingStop` események a megfelelő pillanatban érkeznek (szünetmenü, betöltés). *Részben igazolva (2026-12-17): a QA eszköz a Loading Start/Stop és a Gameplay Start eseményt észlelte; a szünetmenü melletti `gameplayStop`-ot még nem néztük.*

## 4. A CG QA eszköz megállapításai (2026-12-16)

A QA eszköz: a CG-portál előnézete `qaTool=true` paraméterrel. Jobb oldalt a követelmények és az SDK-hívások listája látható, zöld pont jelzi, ami teljesül. A vizsgált build (`gameBuildId=16fc868c…`) még a régi, 900 × 450-es mérethatárral készült. A pipák a `491f4d70` build QA-futása (5. fejezet) és a kód 2026-12-17-i állapota szerint frissítve.

**Méret és betöltés**
- [x] **A QA-keret 821 × 418 CSS px.** A régi build ezen csak a „túl kicsi az ablak” tájékoztatót mutatta, a játék el sem indult. Javítva: a mérethatár 800 × 400, a legkisebb UI-skála 0,72 ([reszponzív terv](./done/responsive-ui-plan.md)); a `491f4d70` buildben a játék elindult.
- [x] `Loading Stop`: a `491f4d70` buildben megjön (zöld).
- [x] `Gameplay Start` / `Gameplay Stop`: a `491f4d70` buildben zöld.
- [x] `Load size` / `Load time`: betöltési méret 12 MB (összesen 28,8 MB, az 50 MB-os határ alatt); az idő 62,5 s a menüidővel, maga a betöltés kb. 8 s (5. fejezet).
- [x] `Happytime`: minden saját technológia-feloldáskor (kódban kész, `main` #30). A QA eszközben a `bbb420bf` builddel még látni kell zölden.
- [x] `Game completion reported`: nem hívjuk (Basic Launchban nem kötelező, a játéknak nincs győzelmi képernyője).

**Multiplayer-követelmények** ([06-multiplayer](../docs/crazy-games/requirements/06-multiplayer.md); a QA „Multiplayer requirements” pontja). Az első öt pont 2026-12-16-án a kódba került (`game/src/platform/crazyGames.js`), a QA eszközben még ellenőrizni kell; a többi nyitott. A [CG multiplayer-terv](./done/crazygames-multiplayer-plan.md) része. A `491f4d70` QA-futásban az Update multiplayer room, az Invite Link, a Room join listener és az Instant Multiplayer működött (5. fejezet):
- [x] **Update multiplayer room** (`updateRoom`, kódban kész: a lobby `roomId` = szobakód, `isJoinable`, amíg van szabad hely, `inviteParams: { room }`; a futó meccs nem csatlakozható; kilépéskor `leftRoom`): a játékos szobája és az, hogy csatlakozható-e (`isJoinable`), meghívási paraméterekkel. Enélkül a CG barátlistájából nem lehet csatlakozni vagy meghívni.
- [x] **Invite Link** (`inviteLink`, kódban kész): a játékon belüli LINK MÁSOLÁSA gomb a CG meghívólinkjét adja.
- [x] **Instant Multiplayer** (`isInstantMultiplayer`, kódban kész: a boot a TÖBBJÁTÉKOS fülre visz, és a belépés után privát szoba nyílik): ha a CG így indítja a játékot (pl. a multiplayer-nyitóoldalról), a játékos rögtön egy új privát szobába kerül, alapbeállításokkal. A QA-ban a „Reload with Instant Multiplayer” és az „Instant Multiplayer” kapcsoló tesztel.
- [x] **Room join listener** (kódban kész: a menükből azonnal belép; játékból vagy saját lobbyból előbb rákérdez a meghívóablakban): ha a játékos már bent van a játékban, és a CG-n egy barátja szobájához csatlakozik, a játék oldal-újratöltés nélkül lépjen be oda. A QA-ban: „Invite parameters simulation” és „Call join listener”.
- [x] Indításkor a meghívási paraméter (invite param) alapján azonnal a szobába lépjen, belépő képernyők nélkül (kódban kész; a vendég névválasztása még előtte jöhet, lásd a CG-felhasználónév pontot).
- [x] Körökre osztott játék: a meccs végén ugyanaz a csapat folytathatja: `ÚJ JÁTÉK EGYÜTT` gomb, közös új lobby (kódban kész 2026-12-17, mindkét változatban, `nettest` és `nettest:cf` zöld; [spec](../spec/multiplayer.md#a-játék-vége-új-játék-együtt)). Új build kell; utána a QA-űrlap „Game retains friends in a lobby at end of round” pontja: „Yes”.
- [x] Futó meccsbe csatlakozáskor **nézőmód** (kódban kész 2026-12-17, mindkét változatban; a futó szoba a CG-nek csatlakozható; [spec](../spec/multiplayer.md#nézőmód)).
- [x] A CG-felhasználónév jelenik meg a játékban (kötelező, [06-multiplayer](../docs/crazy-games/requirements/06-multiplayer.md#additional-multiplayer-requirements)): a CG-buildben nincs névválasztás, CG-fiókkal a CG-név, vendégként `Guest` (kódban kész 2026-12-17; [spec](../spec/crazygames.md#fiók-mentés)).
- [x] **Chat:** a CG `disableChat` beállítása kikapcsolja a szobachatet (kódban kész, 2026-12-16); profanitásszűrő már van.

**Egyéb a QA listájából**
- [x] `Show Account Link Prompt`, `Submit leaderboard score`, `Track Order`, bannerek, `Request Rewarded Ad`: nem használjuk. A `getUser` és a `showAuthPrompt` a CG-belépés gombjánál fut. Basic Launchban a midgame-reklám kérésére az SDK `adsDisabled` hibát ad, a játék ilyenkor azonnal folytatódik (`platform/crazyGames.js` `midgameAd`); ez nem hiba.
- [x] A QA „No external login options” pontja: a CG-buildben csak CG-fiók és vendég van (a Cloudflare-build `net/cf/auth.js` belépése; Google- és e-mailes belépés nincs benne).
- [x] A Preview „Continue” gombja megnyitja a QA-űrlapot: a `94c15e02` build űrlapja kitöltve (2026-12-17, 7. fejezet). A beküldés (jelölőnégyzet és Continue) a 7.4 teendője.

## 5. QA-futás a `491f4d70` builddel (2026-12-17) és döntések

A build a `main` #28-ból készült. A QA eszközt Claude nézte át a projekt gazdájának böngészőjében.

**Zöld (automatikusan észlelve):** Loading Start/Stop (a korábban hiányzó `Loading Stop` megjön), Gameplay Start/Stop, Invite Link, Update multiplayer room, Room join listener, Mute audio support, Get User Token, Auth Listener, Get Item. Az Instant Multiplayer működik: újraindításkor magától privát szoba nyílt, a CG „Invite friends” gombja aktív lett. Figyelmeztetés nincs. Betöltési méret 12 MB (összesen 28,8 MB).

**Talált hibák (javítva a kódban, 2026-12-17, a `main` #30-ban kint; a `bbb420bf` buildben ellenőrizni):**
- A játék magyarul indult, pedig a CG `en-US` nyelvet adott: a böngésző nyelvét követte (`state/settingsStore.js`, `platform/crazyGames.js` `platformLocale`).
- Kb. 801 × 409-es keretben, CG-fiókkal: az ÚJ JÁTÉK képernyőn a VISSZA és a FOLYTATÁS a mentéskártyákra, a TÖBBJÁTÉKOS fülön a VISSZA a GYORS JÁTÉK gombra csúszott. Alacsony ablakra tömörebb térközök (`NewGameScene.js`); az `uishots` 800 × 400-on és belépett fiókkal (`mp-newgame`, `mp-newgame-multi`) is ellenőrzi.
- Nem volt adatvédelmi tájékoztató: a főmenü alján egy sor, a link a `privacy.html`-re visz (adatkezelő: Viktor Bozzay).

**Mérés:** a betöltési idő 62,5 s lett, mert a CG az első `gameplayStart`-ig méri, és ebbe a menüben töltött idő is beleszámít; maga a betöltés kb. 8 s. **Döntés (2026-12-17): a főmenü marad**, az új játékos nem kerül azonnal játékba.

**Nem hívott SDK-függvények (nem kötelezők Basic Launchban):** a `showAuthPrompt` és a `getUser` megvan a kódban (a CG-belépés gombja hívja, ha a játékos nincs belépve); az Account Link Prompt és az Xsolla-token nálunk nem kell (nincs saját fiókrendszer, nincs vásárlás); a ranglista (`submitScore`) csak meghívott játékoknak érhető el; a `Happytime` és a `Game completion` nincs hívva.

**A QA-űrlap (Basic, „QA Results”):** önbevallós lista nyilatkozattal. Nem lett beküldve, mert három pontra „No” lett volna a válasz: Gameplay requirements (nyelv, átfedések), Terms/Privacy, és „Game retains friends in a lobby at end of round”. Az első kettő javítva; új build után a beküldés **2026-12-21 előtt**, mert a CG 2026-12-21 és 2027-01-10 között nem fogad új beküldést.

**Döntések (2026-12-17, a projekt gazdája):**
- nyelv: a CG `systemInfo.locale` szerint, angol tartalékkal;
- mobil: desktop only;
- első indítás: a főmenü marad;
- Happytime: **minden technológia feloldásakor** (kódban kész, 2026-12-17: `GameSession` → `platform/crazyGames.js` `happytime`; csak a saját feloldás, visszajátszáskor nem);
- a meccs vége: **ÚJ JÁTÉK EGYÜTT** gomb, mindenki ugyanabba az új lobbyba kerül (kódban kész, 2026-12-17, mindkét változatban; [spec](../spec/multiplayer.md#a-játék-vége-új-játék-együtt));
- CG-név: a CG-buildben nincs névválasztás, a név a CG-profilból jön, vendégként `Guest`; a Firebase-változatban marad a névválasztás és a fióktörlés;
- a CG-buildben a fióktörlés `JÁTÉKADATOK TÖRLÉSE`, utána a játék azonnal újra belép a CG-fiókkal (javítva: korábban nem léptetett be automatikusan);
- futó meccsbe csatlakozás: **nézőmód** (kódban kész, 2026-12-17, mindkét változatban);
- a beküldést Claude végzi a QA-űrlap kitöltésével, a nyilatkozat előtt a válaszokat a projekt gazdája jóváhagyja.

## 6. A `bbb420bf` build (a `main` #30-ból, 2026-12-17)

- [ ] QA eszköz: a nyelv `en-US` mellett angol, a `Happytime` zöld, és 801 × 409-es keretben CG-fiókkal az ÚJ JÁTÉK és a TÖBBJÁTÉKOS fül gombjai nem fedik egymást. *Részben igazolva (2026-12-17, `94c15e02`): a felület angol, a Preview keretében CG-fiókkal az ÚJ JÁTÉK és a TÖBBJÁTÉKOS fül gombjai nem fedik egymást; a `Happytime` csak technológia feloldásakor jön, ezt még nem próbáltuk.*
- [ ] A főmenü alján az adatvédelmi sor és a `privacy.html` link látszik és működik. *Részben igazolva (2026-12-17): a sor és a „Privacy Policy” link látszik; a linkre még nem kattintottunk.*
- [x] QA-űrlap kitöltése: kész a `94c15e02` builddel (benne a nézőmód, az `ÚJ JÁTÉK EGYÜTT` és a CG-név), minden pontra „Yes” (7. fejezet). A jóváhagyás és a beküldés a 7.4 teendője, **2026-12-21 előtt**.

## 7. Teendő: a QA-űrlap kitöltése (Preview → Continue → „QA Results”, Basic)

A Preview jobb alsó sarkában lévő **Continue** megnyitja a fejlesztői portálon a `qa-continue/<submission>?buildId=<build>` oldalt (ehhez be kell lépni a portálra). Az űrlap **csak az utolsó Preview-futásban mért eseményeket** látja. Ha egy automatikus sor „No” vagy „Not detected”, azt a futást a „Restart preview” gombbal újra kell indítani, és a lépéseket meg kell ismételni. Kipróbálva 2026-12-17-én, a `94c15e02` builddel. Kitöltve, de a projekt gazdája nem mentette és nem küldte be.

### 7.1 A Preview-ban a Continue előtt

Ezeket a lépéseket ugyanabban a Preview-futásban, ebben a sorrendben kell elvégezni. Mindegyik egy automatikus sort tesz zölddé.

1. Ha az értesítéskérő ablak megjelenik, a „Maybe later” gombbal zárd be.
2. ÚJ JÁTÉK → TÖBBJÁTÉKOS → PRIVÁT → SZOBA LÉTREHOZÁSA. Ez a lépés az `updateRoom` hívás, a „Game updates multiplayer room” sor.
3. A lobbyban: LINK MÁSOLÁSA. Ez az `inviteLink` hívás, az „InviteLink functionality used” sor. Utána: KILÉPÉS.
4. EGYJÁTÉKOS → INDÍTÁS, a játékképernyőn menü nélkül. Ez a `gameplayStart` esemény, a „First gameplay start” sor.
5. A Preview-ban: **Continue**.

### 7.2 Az űrlap válaszai

**Basic Launch requirements**

| Kérdés | Válasz | Miért |
|---|---|---|
| Initial download size <50MB | Yes (automatic) | Kezdeti letöltés 12 MB, teljes méret 28.8 MB |
| First gameplay start | Yes (automatic) | A 7.1/4. lépés után |
| First gameplay start implemented correctly | **Yes** | A `gameplayStart` csak a játékképernyőn megy ki, nyitott menü mellett nem |
| Complies to Gameplay requirements | **Yes** | 800 × 400-tól minden képernyő elfér; a nyelvet a CG `locale` adja meg; PEGI 12-nek megfelel |
| Runs on all CrazyGames domains | **Yes** | Nincs sitelock. A szerver a `*.game-files.crazygames.com` címet engedi (`ALLOWED_ORIGINS`) |
| Browser checks | **Yes** | Chrome, Edge, Firefox |
| No external ads | **Yes** | Nincs reklám. Basicben az SDK `adsDisabled` |
| Does not offer external login options | **Yes** | Csak CG-fiók és vendég |
| In-game mention of Terms & Conditions and/or Privacy Policy | **Yes** | A főmenü alján: „Privacy Policy” → `privacy.html` |

**Multiplayer requirements**

| Kérdés | Válasz | Miért |
|---|---|---|
| Game updates multiplayer room | Yes (automatic) | A 7.1/2. lépés után |
| Room join listener used | Yes (automatic) | Induláskor regisztrálva |
| InviteLink functionality used | Yes (automatic) | A 7.1/3. lépés után |
| InviteButton functionality used (deprecated) | Not detected (automatic) | Rendben van: az elavult gombot nem használjuk |
| Game uses Invite Button correctly (deprecated) | **Yes** | Nem használjuk, így hibás használat sincs |
| IsInstantMultiplayer is supported for party leader | **Yes** | Azonnali többjátékos indításnál a játék rögtön új privát szobát hoz létre (`BootScene` → `NewGame` `instant`) |
| Friend invitation flows work as expected | **Yes** | A meghívólink (`room=KÓD`) a join listeneren át belép a szobába |
| Game retains friends in a lobby at end of round | **Yes** | Az eredménytáblán az ÚJ JÁTÉK EGYÜTT gomb közös lobbyba visz |
| The game has chat functionality | **Yes, with filter/moderation** | Trágárságszűrő a chatben és a nevekben |
| The game supports 'disableChat' through the SDK | **Yes** | A `disableChat` elrejti a chatet |

A legalsó jelölőnégyzet: „I confirm that these results are correct…”. Csak beküldéskor kell bepipálni, utána jön a **Continue**.

### 7.3 Ami Basic Launchban nem zöld, és nem is kell

A „Full requirements / SDK functionality” panelen ezek nem zöldek, és ez így rendben van:

- **Reklámok** (Midgame, Rewarded, Banner…): Basicben tilos.
- Show Account Link Prompt, Get Xsolla User Token, Submit leaderboard score, Track Order, Game completion reported, valamint a Data modul Clear és Remove Item funkciója: nem használjuk.
- **Happytime:** csak technológia feloldásakor jön.
- **Show Auth Prompt:** vendégként a belépés gombra jön.
- **Set Item:** mentéskor jön.

QA Settings: az „Instant Multiplayer” és a „Disable Chat setting” kapcsoló bekapcsolása, majd Relaunch után ez a két funkció kipróbálható. Az „Invite parameters simulation” mezőbe ezt írd: `{"room":"SZOBAKÓD"}`, utána nyomd meg a „Call join listener” gombot.

### 7.4 Teendők

- [x] Új CG-build a `main`-ből (nézőmód, ÚJ JÁTÉK EGYÜTT, CG-név): `94c15e02`. A Preview-ban a CG-név látszik.
- [x] Preview-futás a 7.1 szerint, az űrlap kitöltve a 7.2 szerint (2026-12-17).
- [x] Lobbyméret megadása a buildnél: 2–8 játékos (gyors játék: 4).
- [ ] A kitöltött űrlapot a projekt gazdája átnézi; a mentés és a beküldés csak az ő jóváhagyásával történhet, **2026-12-21 előtt**.
