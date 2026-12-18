# CrazyGames-csomag

> **Állapot:** jóváhagyott és megvalósított viselkedés, 2026-12-17. Forrás: a [CG-előírások](../docs/crazy-games/requirements/), a [kettős deploy](../plans/done/dual-deploy-plan.md), a [Cloudflare-alternatíva](../plans/done/crazygames-cloudflare-alternative.md), a [reszponzív felület](../plans/done/responsive-ui-plan.md) és a [CG multiplayer-terv](../plans/done/crazygames-multiplayer-plan.md). A beküldés állapota: [ellenőrzőlista](../plans/crazygames-submission-checklist.md).

A CrazyGames (CG) a játék egyik kiadási helye. A CG-csomag a Cloudflare-kliens statikus fájlokként, a CG SDK-val. Minden más build (Firebase/GitHub Pages, helyi Cloudflare) a CG-ágakat nem futtatja, és az SDK-t sem tölti be.

## Build és telepítés

- Build: `npm run build:cg` (`vite build --mode crazygames`), kimenet: `dist-crazygames/` és `turning-green-crazygames.zip`. A `main` ág deployja (`deploy-cloudflare.yml`) a szerver telepítése után elkészíti, és a futás artefaktjaként (`turning-green-crazygames`) tölthető le.
- A csomag a telepített Cloudflare-szervert használja (`VITE_CF_SERVER`); a szerver a CG játékkeretének originjét (`https://*.game-files.crazygames.com`) és a `localhost`-ot engedi (a csomag helyi tesztjéhez, 2026-12-18).
- A CG-portálra a zip **tartalmát** kell feltölteni, maga a zip nem fogadható el.
- A szerver a CG-tokeneket csak a `CG_GAME_ID` beállításával fogadja el (GitHub, `cloudflare` környezet).

## Verziószám

- A főmenü jobb alsó sarkában, az adatvédelmi sor fölött látszik a verzió (`v2.6.0`), minden buildben.
- A major.minor a `game/package.json` `version` mezője; új minor vagy major kézzel állítandó (a patch onnan újraindul).
- A patch minden `main`-be mergeléssel eggyel nő: a `main` deploy (`deploy-cloudflare.yml`) a `game/scripts/appVersion.mjs`-sel számolja, és ugyanezt kapja a CG-csomag is. A `package.json` verzióját behozó merge a `.0`.
- A `main`-en kívüli buildek (develop/Firebase, helyi) verziója `<package>-dev`.

## SDK-események

- **Betöltés:** `loadingStart` a boot elején, `loadingStop` a végén (`main.js`).
- **Játékidő:** `gameplayStart`, amíg a játékos egy játékképernyőn van menü nélkül; a szünetmenü és a játék elhagyása `gameplayStop` (`GameScene.js`). Ismételt hívás nem megy ki.
- **Happytime (döntés 2026-12-17):** minden technológia feloldásakor, de csak a játékos saját feloldásánál, visszajátszáskor (utolérés) nem (`GameSession.js`).
- **Game completion:** nincs hívva (a játéknak nincs győzelmi képernyője; Basic Launchban nem kötelező).

## Nyelv

- A CG-csomagban az alapnyelv a CG nyelve (`systemInfo.locale`); ha hiányzik vagy nem támogatott, angol. A böngésző nyelvét itt nem nézi. A játékos saját választása ezt felülírja ([beállítások](./pause-menu.md#settings)).

## Hang és reklám

- **Némítás:** a CG `muteAudio` beállítása elnémítja a játékot, a játék saját hangerejétől függetlenül; változáskor azonnal (`followMuteSetting`, `main.js`). A portálon a „supports CrazyGames muting audio through SDK” bejelölhető.
- **Reklám:** csak midgame reklám, és csak a játék végén (egyjátékos game over, többjátékos meccs vége), sosem játék közben vagy navigációs gombra. Amíg a reklám fut, a játék néma, és a képernyő nem fogad bevitelt; a reklám után (vagy ha nincs, hibát ad, 60 mp alatt nem ér véget) a képernyő használható.
- **Basic Launchban** a CG nem enged reklámot: az SDK `adsDisabled` hibát ad, a játék ilyenkor azonnal folytatódik.
- **Jutalmazott (rewarded) reklám (döntés 2026-12-17, csak a CG-csomagban, csak egyjátékos módban):** csak akkor jelenik meg, ha a csomag `VITE_CG_REWARDED=1` beállítással készül (Full Launch). Basic Launchban nincs reklám, és a hatás nélküli reklámgomb miatt a CG elutasítaná a játékot. Ha a CG egy munkamenetben `adsDisabled` vagy `adblock` választ ad, a gombok eltűnnek. Jutalom csak a végig lejátszott reklám (`adFinished`) után jár, `adError` esetén nem.
  - **Pénzbónusz:** a HUD sáv alatt, jobbra egy gomb: `▶ REKLÁM: BÓNUSZ +$X`. Az összeg az utolsó teljes nap eladásai, de legalább $500. Az első 5 valós perc után, majd 10 percenként vehető fel; addig a gomb visszaszámlál (`BÓNUSZ m:ss MÚLVA`).
  - **Második esély:** a GAME OVER ablakban játékonként egyszer `▶ REKLÁM: MÁSODIK ESÉLY` gomb. Reklám után a CO₂ 15%-ra esik vissza, és a játék folytatódik. A felhasználást a mentés is őrzi (`revived`). A FŐMENÜ és a FOLYTATÁS gomb változatlan.
- **Ranglista (döntés 2026-12-17, csak a CG-csomagban):** a többjátékos meccsgyőzelmek száma. Minden megnyert meccs (az eredménytábla első helye, nem nézőként) +1 pontot ad (`submitScore`, a pontszám AES-GCM-mel titkosítva). Csak CG-fiókkal, és csak ha a csomag a portál Encryption Key kulcsával készül (`VITE_CG_LEADERBOARD_KEY`); kulcs nélkül nem küld semmit. A CG ranglistája csak meghívott (invited) játékoknak érhető el. Beállítás a portálon: Metric `POINTS`, Incremental `true`, Sorting `DESC`, Min 0, Max 1, Cooldown 60 s, Guide: „Win multiplayer matches”.
- **Avatar:** a játékos képe a nevek mellett (fiók sáv, lobby, HUD játékoslista és RANKING, chat, barátlista, eredménytábla). A CG-csomagban a CG-avatar (`images.crazygames.com`), a Firebase-változatban a Google-fiók képe. A szerver a CG-tokenből veszi át (`picture`), a szabály csak a saját token képét fogadja el.
- Bannert, vásárlást (Xsolla) és az Account Link Promptot a játék nem használja.

## Fiók, mentés

- **Belépés:** csak CG-fiók vagy vendég (a szerver vendégtokenje), automatikusan. Google- vagy e-mailes belépés a CG-csomagban nincs. A vendégnél a `BELÉPÉS CRAZYGAMES-SZEL` gomb a CG belépési ablakát nyitja (`showAuthPrompt`).
- CG-fiókkal nincs `KILÉPÉS` gomb (a CG nem engedi). Ha a vendég játék közben belép a CG-be, a játék azonnal átvált a fiókjára (auth listener). Részletek: [többjátékos mód](./multiplayer.md#áttekintés).
- **Játékosnév (döntés 2026-12-17):** a CG-csomagban a játékos **nem ad magának nevet**. CG-fiókkal a neve a CG-felhasználóneve (a CG többjátékos játékokban megköveteli, hogy a barátok felismerjék egymást), minden indításkor a CG-től lekérve (`getUser`), mert a CG-n változhat. A pont nem lehet adatbázis-kulcsban, ezért `_` lesz belőle (`SingingCheese.TLNU` → `SingingCheese_TLNU`); a név legfeljebb 20 karakter, mögötte a szokásos `#címke`. A vendég neve `Guest#címke`; ha egy CG-név nem lehet név (trágárszűrő), `Player`. A profilablakban csak a szín választható. A Firebase-változatban a névválasztás változatlan.
- **Adatok törlése:** a gomb `JÁTÉKADATOK TÖRLÉSE`; a CG-fiók megmarad, a játék azonnal újra belépteti vele ([többjátékos mód, fiók törlése](./multiplayer.md#adatvédelem-fiók-törlése)).
- **Mentés és beállítások:** a CG Data modulban (a CG-fiókhoz szinkronizálva, vendégnél helyben). A CG-portálon a „Does your game save progress?” válasza: „Yes, using the Data Module from the CrazyGames SDK”.
- A barátlista, a meghívók és a felhőmentés csak CG-fiókkal érhető el.

## Többjátékos mód

- Szobaállapot (`updateRoom` / `leftRoom`), meghívólink, indítás meghívóból, azonnali többjátékos mód, csatlakozás a CG felületéről és a `disableChat`: [többjátékos mód, CrazyGames](./multiplayer.md#crazygames-szoba-meghívás-azonnali-játék-jóváhagyva-2026-12-16).
- Futó játékba csatlakozás: [nézőmód](./multiplayer.md#nézőmód); a futó szoba a CG-nek csatlakozható. A játék vége: [új játék együtt](./multiplayer.md#a-játék-vége-új-játék-együtt).
- **Barátok (döntés 2026-12-17):** a CG-csomagban a barátlista a játékos **CG-barátai** (`listFriends`), a saját név#címkés barátrendszer (kérés, elfogadás) itt nincs; a Firebase-változatban a saját rendszer marad. A játék minden induláskor felírja a CG-barátokat (`cgFriends/{én}`), így ők barátkérés nélkül látják az online állapotát, és meghívhatják a lobbyjukba; a tiltás ezt is megszünteti. A BARÁTOK ablakban a CG-barát `CRAZYGAMES-BARÁT` jelölést kap, nem törölhető (a barátság a CG-n van), csak tiltható; aki még nem játszott, a CG-nevével látszik.
- **Szobák száma (döntés 2026-12-17):** a CG-csomag szerverén legfeljebb **20** szoba lehet egyszerre, a Firebase-változatban a technikai korlát miatt 10 marad. A 10–19-es szobahelyet a szabályok csak a Cloudflare-szerver tokenjének engedik.
- **Offline mód:** a CG-alkalmazás letöltött példányában (`isOfflineMode`) a többjátékos fül és minden hálózati funkció rejtve van.

## Képernyő és eszközök

- **Ablakméret:** legalább 800 × 400 CSS px, így a CG legkisebb kerete (a QA eszközben 821 × 418) is játszható ([minimális ablakméret](./main-menu.md#minimális-ablakméret), [felületskála](./ui_menu-sys.md#felületskála)).
- **Mobil (döntés 2026-12-17):** a CG-csomag a CG eszköztípusa (`systemInfo.device.type`) szerint dönt: telefonon és tableten a „csak asztali gépen” képernyő jelenik meg, a játék nem indul (a böngésző-azonosító csak akkor számít, ha az SDK nem ad választ). A beküldés **desktop only**; a portálon a „supports mobile” üresen marad, amíg a [mobil terv](../plans/mobile-plan.md) el nem készül.
- **Első indítás (döntés 2026-12-17):** a főmenü marad, a játékos nem kerül azonnal játékba. A CG ezért a betöltési időbe a menüben töltött időt is beleszámolja.
- **Teljes képernyő:** a CG-csomagban nincs saját teljes képernyő gomb és F11-tipp (a CG tiltja; a „kicsi az ablak” képernyő csak az ablak nagyítását kéri).
- **Oldal (CG közös javítások):** a jobb gombos menü és a szövegkijelölés tiltva (a szövegmezők kivételével), a szóköz és a nyilak nem görgetik a CG oldalát. A szünetmenü `P`-vel is nyílik és zárul, mert a CG-n az Esc kilép a teljes képernyőből (minden változatban).
- **Játékkörnyezet:** játék közben a CG visszajelzéseihez csatolva: mód (egyjátékos / többjátékos / néző), szobakód, létszám, nap, seed (`setGameContext`); kilépéskor törölve.
- **Adatvédelmi tájékoztató:** a főmenü alján, a `privacy.html` oldalra ([főmenü](./main-menu.md#adatvédelmi-tájékoztató)).

## Elfogadási feltételek

1. A CG QA eszközben (`qaTool=true`) zöld: Loading Start/Stop, Gameplay Start/Stop, Mute audio support, Get User Token, Auth Listener, Get Item, Update multiplayer room, Invite Link, Room join listener; figyelmeztetés nincs.
2. A betöltési méret 50 MB alatt van, a játék asztali Chrome-ban 20 mp-en belül betölt.
3. `en-US` CG-nyelvvel a játék angolul indul, magyar böngészőben is.
4. 821 × 418-as keretben minden képernyő elfér, a gombok nem fedik egymást, vendégként és CG-fiókkal is.
5. Technológia feloldásakor `happytime` megy ki, visszajátszáskor nem.
6. A game over és a meccs vége képernyő a reklám alatt néma, és nem fogad bevitelt; reklám nélkül azonnal használható.
7. A CG-csomagban nincs Google- és e-mailes belépés, és nincs névválasztás: CG-fiókkal a CG-név, vendégként `Guest` jelenik meg.
8. A játékadatok törlése után a játékos kijelentkezett állapot nélkül, a CG-fiókjával és a CG-nevével azonnal újra be van lépve.
9. `VITE_CG_REWARDED` nélkül nincs reklámgomb. Vele a pénzbónusz és a második esély csak végig lejátszott reklám után jár, és a második esély játékonként egyszer (mentés és betöltés után is).
10. Megnyert többjátékos meccs után, CG-fiókkal és `VITE_CG_LEADERBOARD_KEY` mellett egy titkosított `submitScore` megy ki; vendégként, nézőként vagy vereség után nem.
11. A CG-csomagban a játékosok mellett a CG-avatarjuk látszik; más kép a szabályok miatt nem írható a profilba.
12. CG-fiókkal a BARÁTOK ablak a CG-barátokat mutatja; egy CG-barát barátkérés nélkül meghívható, tiltás után nem.
13. A CG-csomag szerverén 20 szoba nyitható egyszerre, a Firebase-változatban 10.
14. 800 × 400 alatt a CG-csomag nem kínál teljes képernyőt; mobil eszköztípussal a játék nem indul.
