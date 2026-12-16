# Ellenőrzőlista: CrazyGames-beküldés

> **Állapot:** nyitott lista, 2026-12-16. A CG-csomag a `main` deployjából készül (`npm run build:cg`, artifact: `turning-green-crazygames`), lásd [`dual-deploy-plan.md`](./dual-deploy-plan.md).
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
  - Android Chrome-on a kompatibilitási próba átment ([`cloudflare-vs-firebase-test-results.md`](./cloudflare-vs-firebase-test-results.md)), de végig mobilon még nem játszottunk.
  - A 821×462-es iframe-méretről a [`responsive-ui-plan.md`](./responsive-ui-plan.md) szól.
  - Döntés kell: mobil támogatás, vagy „desktop only”.
- [ ] **Az alapértelmezett nyelv angol.**
  - Ma a játék a böngésző nyelvét követi, és angolra esik vissza, ha a nyelv nem támogatott (`settingsStore.js`).
  - Magyar böngészőben tehát magyarul indul. Döntés kell: a CG-csomag mindig angolul induljon?
- [ ] **Az első perc után világos, mi a teendő; kevés olvasás vagy útmutató kell hozzá.**
- [ ] **Valaki más is végigjátszotta a játékot az elejétől a végéig.**
- [ ] **Nem asset-alapú sablon, és nem 1:1 klón; minden kód, grafika és hang a miénk, vagy van rá jogunk.**
  - Át kell nézni a zenék, hangok és modellek forrását és licencét.

## 2. Az integráció beállításai a CG-portálon és a GitHubon

- [ ] `CG_GAME_ID` (környezet: `cloudflare`). Enélkül a szerver nem fogadja el a CG-tokeneket.
- [ ] `CLOUDFLARE_API_TOKEN` (környezet: `cloudflare`). Enélkül a `main` nem tud deployolni.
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
