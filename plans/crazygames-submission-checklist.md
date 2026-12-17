# Ellenőrzőlista: CrazyGames-beküldés

> **Állapot:** nyitott lista, 2026-12-16. A CG-csomag a `main` deployjából készül (`npm run build:cg`, artifact: `turning-green-crazygames`), lásd [`dual-deploy-plan.md`](./done/dual-deploy-plan.md).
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

- [ ] **Asztali Chrome-ban 20 másodpercen belül betölt és játszható, hiba nélkül.**
  - A csomag 13,0 MB tömörítve, 22 MB kicsomagolva; a betöltési időt még nem mértük a CG Preview-ban.
  - Helyben (localhost) betölt, és nincs konzolhiba.
- [ ] **Mobilon kipróbálva és működik, vagy „desktop only”-nak jelölve.**
  - Android Chrome-on a kompatibilitási próba átment ([`cloudflare-vs-firebase-test-results.md`](./done/cloudflare-vs-firebase-test-results.md)), de végig mobilon még nem játszottunk.
  - A 821×462-es iframe-méretről a [`responsive-ui-plan.md`](./done/responsive-ui-plan.md) szól.
  - Döntés (2026-12-17): **desktop only**; a portálon a „supports mobile” üresen marad.
- [ ] **Az alapértelmezett nyelv angol.** Döntés (2026-12-17): a CG-csomag a CG `systemInfo.locale` szerint indul, angol tartalékkal (kódban kész, új buildben ellenőrizni).
  - Ma a játék a böngésző nyelvét követi, és angolra esik vissza, ha a nyelv nem támogatott (`settingsStore.js`).
  - Magyar böngészőben tehát magyarul indul. Döntés kell: a CG-csomag mindig angolul induljon?
- [ ] **Az első perc után világos, mi a teendő; kevés olvasás vagy útmutató kell hozzá.**
- [ ] **Valaki más is végigjátszotta a játékot az elejétől a végéig.**
- [ ] **Nem asset-alapú sablon, és nem 1:1 klón; minden kód, grafika és hang a miénk, vagy van rá jogunk.**
  - Át kell nézni a zenék, hangok és modellek forrását és licencét.

## 2. Az integráció beállításai a CG-portálon és a GitHubon

- [x] `CG_GAME_ID` (környezet: `cloudflare`; beállítva, 2026-12-17-én ellenőrizve). Enélkül a szerver nem fogadja el a CG-tokeneket.
- [x] `CLOUDFLARE_API_TOKEN` (környezet: `cloudflare`; beállítva, a `main` deployjai sikeresek). Enélkül a `main` nem tud deployolni.
- [x] `CLOUDFLARE_ACCOUNT_ID`, `CF_AUTH_SECRET`, `CF_SERVER_URL` beállítva (2026-12-16).
- [ ] A CG-portálon a „Does your game save progress?” kérdésre a válasz: **„Yes, using the Data Module from the CrazyGames SDK”**. Ha nem ez van kiválasztva, a Data modul hibát dob.
- [ ] Game options a CG-portálon:
  - [ ] **The game is an online multiplayer game:** be kell jelölni.
  - [ ] **The game supports CrazyGames muting audio through SDK:** be kell jelölni (`followMuteSetting`).
  - [ ] **The game supports mobile devices:** csak akkor jelöljük be, ha a mobilos kipróbálás (1. fejezet) sikerült. Addig üresen marad, vagyis „desktop only”.
- [ ] A CG-csomag feltöltése: a zip tartalmát kell behúzni, maga a zip nem fogadható el.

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

A QA eszköz: a CG-portál előnézete `qaTool=true` paraméterrel. Jobb oldalt a követelmények és az SDK-hívások listája látható, zöld pont jelzi, ami teljesül. A vizsgált build (`gameBuildId=16fc868c…`) még a régi, 900 × 450-es mérethatárral készült.

**Méret és betöltés**
- [x] **A QA-keret 821 × 418 CSS px.** A régi build ezen csak a „túl kicsi az ablak” tájékoztatót mutatta, a játék el sem indult. Javítva: a mérethatár 800 × 400, a legkisebb UI-skála 0,72 ([reszponzív terv](./done/responsive-ui-plan.md)). Új buildet kell feltölteni.
- [ ] A `Loading Stop` esemény nem érkezett meg (csak a `Loading Start` és a `Mute audio support` volt zöld). Az új builddel újra kell nézni; ha továbbra is hiányzik, a betöltés végét jelezni kell.
- [ ] `Gameplay Start` / `Gameplay Stop`: a játék el sem indult, ezért nem látszott. Új builddel ellenőrizni.
- [ ] `Load size` / `Load time`: a QA a betöltés végét várta („waiting…”), ezért nem mért. A teljes csomag 21,6 MB, ez az 50 MB-os határ alatt van. Az új builddel meg kell nézni a betöltési méretet és időt.
- [ ] `Happytime`: nincs hívva. Nem kötelező; jó pillanat lehet egy technológia feloldása vagy egy mérföldkő.
- [ ] `Game completion reported`: nincs hívva. Kiderítendő, kell-e (a játéknak nincs győzelmi képernyője).

**Multiplayer-követelmények** ([06-multiplayer](../docs/crazy-games/requirements/06-multiplayer.md); a QA „Multiplayer requirements” pontja). Az első öt pont 2026-12-16-án a kódba került (`game/src/platform/crazyGames.js`), a QA eszközben még ellenőrizni kell; a többi nyitott. A [CG multiplayer-terv](./crazygames-multiplayer-plan.md) része:
- [x] **Update multiplayer room** (`updateRoom`, kódban kész: a lobby `roomId` = szobakód, `isJoinable`, amíg van szabad hely, `inviteParams: { room }`; a futó meccs nem csatlakozható; kilépéskor `leftRoom`): a játékos szobája és az, hogy csatlakozható-e (`isJoinable`), meghívási paraméterekkel. Enélkül a CG barátlistájából nem lehet csatlakozni vagy meghívni.
- [x] **Invite Link** (`inviteLink`, kódban kész): a játékon belüli LINK MÁSOLÁSA gomb a CG meghívólinkjét adja.
- [x] **Instant Multiplayer** (`isInstantMultiplayer`, kódban kész: a boot a TÖBBJÁTÉKOS fülre visz, és a belépés után privát szoba nyílik): ha a CG így indítja a játékot (pl. a multiplayer-nyitóoldalról), a játékos rögtön egy új privát szobába kerül, alapbeállításokkal. A QA-ban a „Reload with Instant Multiplayer” és az „Instant Multiplayer” kapcsoló tesztel.
- [x] **Room join listener** (kódban kész: a menükből azonnal belép; játékból vagy saját lobbyból előbb rákérdez a meghívóablakban): ha a játékos már bent van a játékban, és a CG-n egy barátja szobájához csatlakozik, a játék oldal-újratöltés nélkül lépjen be oda. A QA-ban: „Invite parameters simulation” és „Call join listener”.
- [x] Indításkor a meghívási paraméter (invite param) alapján azonnal a szobába lépjen, belépő képernyők nélkül (kódban kész; a vendég névválasztása még előtte jöhet, lásd a CG-felhasználónév pontot).
- [ ] Körökre osztott játék: a meccs végén ugyanaz a csapat folytathassa (új meccs ugyanabban a szobában vagy közös új szoba).
- [ ] Futó meccsbe csatlakozáskor nézőmód vagy „a szoba nem elérhető” ablak.
- [ ] A CG-felhasználónév jelenjen meg a játékban.
- [x] **Chat:** a CG `disableChat` beállítása kikapcsolja a szobachatet (kódban kész, 2026-12-16); profanitásszűrő már van.

**Egyéb a QA listájából**
- [ ] `Show Account Link Prompt`, `Get User`, `Submit leaderboard score`, `Track Order`, bannerek, `Request Rewarded Ad`: nem használjuk. Basic launchban a reklám nem is megengedett. Ellenőrizni, hogy a midgame-reklám hívása basic launchban ne fusson le, vagy a CG ott ne tekintse hibának.
- [ ] A QA „No external login options” pontja: a CG-buildben ne legyen Google- vagy e-mailes belépés (csak CG-fiók és vendég).
- [ ] A „Continue” gombbal kell beküldeni a buildet QA-ra („This build has not been sent to QA”).

## 5. QA-futás a `491f4d70` builddel (2026-12-17) és döntések

A build a `main` #28-ból készült. A QA eszközt Claude nézte át a projekt gazdájának böngészőjében.

**Zöld (automatikusan észlelve):** Loading Start/Stop (a korábban hiányzó `Loading Stop` megjön), Gameplay Start/Stop, Invite Link, Update multiplayer room, Room join listener, Mute audio support, Get User Token, Auth Listener, Get Item. Az Instant Multiplayer működik: újraindításkor magától privát szoba nyílt, a CG „Invite friends” gombja aktív lett. Figyelmeztetés nincs. Betöltési méret 12 MB (összesen 28,8 MB).

**Talált hibák (javítva a kódban, 2026-12-17; új build kell):**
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
- a meccs vége: **ÚJ JÁTÉK EGYÜTT** gomb, mindenki ugyanabba az új lobbyba kerül (Full Launch, még nincs a kódban);
- futó meccsbe csatlakozás: **nézőmód** (Full Launch, még nincs a kódban);
- a beküldést Claude végzi a QA-űrlap kitöltésével, a nyilatkozat előtt a válaszokat a projekt gazdája jóváhagyja.

