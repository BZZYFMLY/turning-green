# Ellenőrzőlista: CrazyGames-beküldés

> **Állapot:** nyitott lista, frissítve 2026-12-17. A QA-javítások (nyelv, alacsony ablak, adatvédelem, happytime) a `main` #30 deployjában vannak (2026-12-17, sikeres); az ebből készült build: `bbb420bf…`, a QA-űrlap kitöltése folyamatban. A viselkedés a specifikációban: [`spec/crazygames.md`](../spec/crazygames.md). A CG-csomag a `main` deployjából készül (`npm run build:cg`, artifact: `turning-green-crazygames`), lásd [`dual-deploy-plan.md`](./done/dual-deploy-plan.md).
>
> Kapcsolódó dokumentumok:
> - előírások: [`docs/crazy-games/requirements/`](../docs/crazy-games/requirements/);
> - többjátékos terv: [`crazygames-multiplayer-plan.md`](./crazygames-multiplayer-plan.md).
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

- [ ] Vendégként automatikusan belép, nevet választ, szobát nyit és belép egy szobába.
- [ ] Bejelentkezés CG-fiókkal: a „BELÉPÉS CRAZYGAMES-SZEL” gomb a CG belépési ablakát nyitja meg, és a szerver elfogadja a valódi tokent.
- [ ] Ha a vendég játék közben belép a CG-be, a játék azonnal átvált a fiókjára (auth listener).
- [ ] CG-fiókkal nincs KILÉPÉS gomb.
- [ ] Vendégként nincs barátlista, meghívó és felhőmentés; CG-fiókkal ezek működnek.
- [ ] A mentés a Data modulba kerül, és újratöltés után megmarad. Ha a vendég belép, a CG átviszi a fiókjára.
- [ ] A midgame-reklám csak a játék végén jelenik meg (game over, meccs vége). Közben a hang néma, és a képernyő nem fogad bevitelt. Reklám után a játék folytatható.
- [ ] A CG némítás-beállítása (`muteAudio`) elnémítja a játékot.
- [ ] A `gameplayStart` / `gameplayStop`, illetve a `loadingStart` / `loadingStop` események a megfelelő pillanatban érkeznek (szünetmenü, betöltés).

## 4. A CG QA eszköz megállapításai (2026-12-16)

A QA eszköz: a CG-portál előnézete `qaTool=true` paraméterrel. Jobb oldalt a követelmények és az SDK-hívások listája látható, zöld pont jelzi, ami teljesül. A vizsgált build (`gameBuildId=16fc868c…`) még a régi, 900 × 450-es mérethatárral készült. A pipák a `491f4d70` build QA-futása (5. fejezet) és a kód 2026-12-17-i állapota szerint frissítve.

**Méret és betöltés**
- [x] **A QA-keret 821 × 418 CSS px.** A régi build ezen csak a „túl kicsi az ablak” tájékoztatót mutatta, a játék el sem indult. Javítva: a mérethatár 800 × 400, a legkisebb UI-skála 0,72 ([reszponzív terv](./done/responsive-ui-plan.md)); a `491f4d70` buildben a játék elindult.
- [x] `Loading Stop`: a `491f4d70` buildben megjön (zöld).
- [x] `Gameplay Start` / `Gameplay Stop`: a `491f4d70` buildben zöld.
- [x] `Load size` / `Load time`: betöltési méret 12 MB (összesen 28,8 MB, az 50 MB-os határ alatt); az idő 62,5 s a menüidővel, maga a betöltés kb. 8 s (5. fejezet).
- [x] `Happytime`: minden saját technológia-feloldáskor (kódban kész, `main` #30). A QA eszközben a `bbb420bf` builddel még látni kell zölden.
- [x] `Game completion reported`: nem hívjuk (Basic Launchban nem kötelező, a játéknak nincs győzelmi képernyője).

**Multiplayer-követelmények** ([06-multiplayer](../docs/crazy-games/requirements/06-multiplayer.md); a QA „Multiplayer requirements” pontja). Az első öt pont 2026-12-16-án a kódba került (`game/src/platform/crazyGames.js`), a QA eszközben még ellenőrizni kell; a többi nyitott. A [CG multiplayer-terv](./crazygames-multiplayer-plan.md) része. A `491f4d70` QA-futásban az Update multiplayer room, az Invite Link, a Room join listener és az Instant Multiplayer működött (5. fejezet):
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
- [ ] A „Continue” gombbal kell beküldeni a buildet QA-ra: a `bbb420bf` build QA-űrlapja most van kitöltés alatt (6. fejezet).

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

- [ ] QA eszköz: a nyelv `en-US` mellett angol, a `Happytime` zöld, és 801 × 409-es keretben CG-fiókkal az ÚJ JÁTÉK és a TÖBBJÁTÉKOS fül gombjai nem fedik egymást.
- [ ] A főmenü alján az adatvédelmi sor és a `privacy.html` link látszik és működik.
- [ ] QA-űrlap kitöltése, a válaszokat a projekt gazdája hagyja jóvá; beküldés **2026-12-21 előtt**. A `bbb420bf` buildben még nincs benne a nézőmód, az `ÚJ JÁTÉK EGYÜTT` és a CG-név: ezekhez új build kell (`main` deploy), utána minden pontra „Yes” adható.

## 7. Teendő: a QA-űrlap kitöltése (Continue → „QA Results”)

A portálon a **Continue** után nyíló önbevallós QA-listát kell kitölteni. **Csak kitölteni, nem menteni és nem beküldeni**, amíg a projekt gazdája jóvá nem hagyja (2026-12-17). A kitöltés a projekt gazdájának böngészőjében történik, mert a CG-portálra be kell lépni. Az alábbi válaszok az új build (a `develop` e504cf4 → `main` deploy) állapotát írják le; a `bbb420bf` buildre a „Keep rooms across rounds” és a CG-név még nem igaz.

- [ ] Új CG-build a `main`-ből (nézőmód, ÚJ JÁTÉK EGYÜTT, CG-név), feltöltve; a QA-űrlap ennél a buildnél.
- [ ] **Technical:** Yes. Kezdeti letöltés 12 MB (≤ 50 MB), a csomag kb. 30 MB és 166 fájl (≤ 250 MB, ≤ 1500 fájl); SDK és `gameplayStart`; a mute beállítás követve.
- [ ] **Gameplay:** Yes. Vizuális QA: 800 × 400-tól minden képernyő elfér, a nyelv a CG `locale` szerint, angol tartalékkal; PEGI 12-nek megfelel (nincs erőszak, trágárszűrő a chatben és a nevekben). Nem kerül azonnal játékba (főmenü marad, döntés 2026-12-17): ez Full Launch-ajánlás, Basicben nem kötelező.
- [ ] **Advertisement:** Yes. Basic Launchban nincs reklám (az SDK `adsDisabled`), külső reklám nincs.
- [ ] **Account integration:** Yes. Nincs külső belépés (csak CG-fiók és vendég); automatikus belépés CG-fiókkal; a haladás (mentés) a CG Data modulban; a név a CG-felhasználónév. A CG-avatart nem használjuk (Full Launch-ajánlás).
- [ ] **Terms / Privacy:** Yes. A főmenü alján adatvédelmi sor, `privacy.html`.
- [ ] **Multiplayer:** Yes. Szobaadatok (`updateRoom`), meghívólink, azonnali többjátékos mód, room join listener, `disableChat`; **„Game retains friends in a lobby at end of round”: Yes** (ÚJ JÁTÉK EGYÜTT); futó szobába nézőmód; CG-felhasználónevek a játékban.
- [ ] **In-game purchases:** nem alkalmazható (nincs vásárlás).
- [ ] Lobbyméret megadása a buildnél: 2–8 játékos (gyors játék: 4).
- [ ] A kitöltött űrlapot a projekt gazdája átnézi; mentés és beküldés csak az ő jóváhagyásával, **2026-12-21 előtt**.
