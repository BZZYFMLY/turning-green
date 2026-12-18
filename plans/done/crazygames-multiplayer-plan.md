# Terv: a többjátékos játék a CrazyGames előírásai szerint

> **Állapot (2026-12-17):** megvalósítva. A backend a terv alternatívája lett (Cloudflare Worker + Durable Object, [`done/crazygames-cloudflare-alternative.md`](./crazygames-cloudflare-alternative.md)), ezért a 3.2–3.5 Firebase-es része nem így készült. Kész: CG-build, CG-fiók és vendég, SDK-alapok (betöltés, játékidő, nyelv, eszköztípus, némítás, offline mód, játékkörnyezet, közös javítások, `P` a szünethez, teljes képernyő gomb nélkül), Data modul, szobaállapot, meghívólink, join listener, azonnali többjátékos mód, ÚJ JÁTÉK EGYÜTT, `disableChat`, a CG tiltólistájával bővített trágárszűrő, CG-név és -avatar, CG-barátlista, nézőmód, midgame és (Full Launchra kapcsolható) rewarded reklám, ranglista, szobakorlát: CG 20, Firebase 10. Szándékosan nem: azonnal játékba indulás (a főmenü marad, döntés 2026-12-17). Hátravan: a beküldés ([`crazygames-submission-checklist.md`](../crazygames-submission-checklist.md)). A műveletek skillként: `cg-*` skills in [`.claude/skills/`](../../.claude/skills/cg-overview/SKILL.md). Eredetileg: javaslat, 2026-12-12. Forrás: a [`docs/crazy-games/`](../../docs/crazy-games/) dokumentáció (követelmények és HTML5 SDK).
>
> **Kiindulópont:** a mai többjátékos mód ([`spec/multiplayer.md`](../../spec/multiplayer.md), [`spec/new-game.md`](../../spec/new-game.md)).
> - Szerver nincs (C változat, [`done/multiplayer-plan-firebase-only.md`](./multiplayer-plan-firebase-only.md)).
> - Firebase Auth csak Google-fiókkal; Realtime Database a szobák, a parancsnapló, a chat, a profilok és a barátok számára.
> - Ingyenes (Spark) csomag, App Check reCAPTCHA v3-mal.
>
> **Sorrend: ELŐBB a [reszponzív felület terve](./responsive-ui-plan.md) hajtandó végre, csak utána ez.** A CrazyGames előírja, hogy a játék 821×462 px-es iframe-ben is olvasható legyen, a mai felület viszont 1300×620 alatt megáll. Ennek a tervnek egyik fázisa sem kezdődhet el, amíg a reszponzív felület tervének elfogadási feltételei nem teljesülnek.
>
> **Alternatíva:** a 3. fejezet (belépés, szabályok, adatbázis) helyett megvizsgálandó egy Firebase nélküli backend a Cloudflare-en: Workers + Durable Objects, lásd [`crazygames-cloudflare-alternative.md`](./crazygames-cloudflare-alternative.md). **Ennek még utána kell járni**; addig ez a Firebase-es változat az alapterv.
>
> Munkaigény-jelölés: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több.
>
> A többjátékos folyamatok az SDK `game` modulját használják ([`sdk/04-game.md`](../../docs/crazy-games/sdk/04-game.md)): `settings`, `updateRoom` / `leftRoom`, `inviteParams`, `addJoinRoomListener`, `inviteLink`, `isInstantMultiplayer`.

## 1. Összefoglalás

A CrazyGames (CG) két lépcsőben enged a portálra:
- **Basic Launch:** testreszabás nélkül, az SDK nem kötelező, és nincs pénzkereset.
- **Full Launch:** teljes SDK-integráció kell.

Egy egyjátékos résszel is rendelkező többjátékos játéknak előbb Basic Launchon kell átmennie; hogy melyik út érvényes, azt a CG QA-csapata dönti el ([06-multiplayer](../../docs/crazy-games/requirements/06-multiplayer.md#multiplayer-games-in-basic-launch)).

**A legnagyobb ütközések a mai játékkal:**

| # | CG-előírás | Mai állapot | Súly |
|---|---|---|---|
| 1 | Külső belépés (Google, e-mail stb.) **tilos**, a vendégeknek is játszaniuk kell ([05-account](../../docs/crazy-games/requirements/05-account-integration.md)) | csak Google-belépés, vendég nincs | blokkoló |
| 2 | Full: automatikus belépés CG-fiókkal, a játékban a CG-felhasználónév és avatar | saját `név#címke` profil, Google-kép | blokkoló (Full) |
| 3 | A szöveg legyen olvasható 821×462 és 907×510 px-es iframe-ben is ([03-gameplay](../../docs/crazy-games/requirements/03-gameplay.md)) | 1300×620 alatt a játék megáll („kicsi az ablak”) | blokkoló: **előbb a [reszponzív felület terve](./responsive-ui-plan.md)** |
| 4 | Saját teljes képernyős gomb tilos | a „kicsi az ablak” üzenet teljes képernyőt ajánl fel | blokkoló |
| 5 | Full: szobaadat az SDK-nak, instant multiplayer, meghívás, a csapat együtt maradása a kör után, a `disableChat` beállítás | nincs | blokkoló (Full) |
| 6 | Full: az előrehaladás a CG-fiókhoz kötve (Data modul) | helyi és Google-hoz kötött felhős mentések | blokkoló (Full) |
| 7 | Full: új játékos azonnal játékba kerül (legfeljebb 1 kattintás) | főmenü → új játék fül → indítás | blokkoló (Full) |
| 8 | Nyelv a `systemInfo.locale` szerint, eszköz a `systemInfo.device` szerint, nem érintésfelismeréssel | a böngésző nyelve; user agent és érintés alapú mobilszűrő | közepes |
| 9 | Személyes adat gyűjtésekor adatvédelmi tájékoztató | nincs | közepes |
| 10 | Nagy forgalom | legfeljebb 10 szoba, Spark: 100 egyidejű kapcsolat | kockázat |

**Javasolt irány:** egy külön **CrazyGames-build** (`VITE_TARGET=crazygames`) ugyanabból a kódból. A GitHub Pages változat a mai marad (Google-belépés, saját barátrendszer). A CG-buildben:
- a belépés a CG-fiókból jön, egy kis token-cserélő szolgáltatáson át;
- a vendégek névtelen Firebase-fiókkal játszanak;
- a barátok, a meghívás és a szobamegosztás a CG SDK-ra épül.

## 2. Építési cél: CrazyGames-build (S)

- `VITE_TARGET=crazygames` → `src/platform/crazygames.js`; egyébként `src/platform/web.js`. Egy közös `platform` felület:

  ```text
  platform.init()            // SDK.init() a betöltőképernyőn; környezet: local / crazygames / disabled
  platform.user()            // { id, name, photo } | null (vendég)
  platform.signIn()          // Firebase-belépés a platform módján
  platform.locale, platform.deviceType
  platform.gameplayStart() / gameplayStop() / loadingStart() / loadingStop()
  platform.room(update)      // CG: updateRoom / leftRoom; web: semmi
  platform.inviteLink(code)  // CG: SDK-link; web: ?room=KÓD
  platform.settings          // { disableChat, muteAudio } + változásfigyelő
  ```

- Az SDK-szkript (`https://sdk.crazygames.com/crazygames-sdk-v3.js`) csak a CG-buildben kerül az `index.html` `<head>`-jébe.
- A relatív útvonalak megvannak (`vite.config` `base: './'`).
- A méretkorlátok (kezdeti letöltés ≤ 50 MB, összesen ≤ 250 MB, ≤ 1500 fájl) teljesülnek: a `dist` ma 23 MB, 126 fájl. A ≤ 20 MB-os mobilkorlát nem számít, mert a játék csak asztali gépen fut.
- Külön GitHub Actions job a CG-zip előállítására, a CG-változókkal (`VITE_CG_TOKEN_URL`, Firebase-beállítások). Feltöltés a Developer Portalra kézzel.

## 3. Belépés és fiókok

### 3.1 A probléma

A mai biztonsági modell a `database.rules.json`-ban arra épül, hogy minden olvasó és író Google-fiókkal lépett be (`auth.token.firebase.sign_in_provider === 'google.com'`), és hogy a képe `auth.token.picture`. A CG-ben a Google-belépés tilos.

A CG felhasználóazonosítója (`__dangerousUserId`) a kliensen hamisítható, ezért hitelesítésre nem használható ([05-user](../../docs/crazy-games/sdk/05-user.md#get-current-user)). A hiteles út a `getUserToken({ signingKeyType: 'IN_GAME_AUTH' })` JWT-je, amelyet **szerveren** kell ellenőrizni: aláírás a JWKS-ből, plusz a `gameId` egyezése.

### 3.2 Javaslat: token-cserélő (M)

Egy állapot nélküli, apró HTTP-végpont:

```text
POST /cg-token  { token }
  jwtVerify(token, JWKS https://userportal.crazygames.com/.well-known/jwks.json, RS256)
  gameId === CG_GAME_ID, különben 401
  uid = 'cg:' + userId
  return Firebase custom token(uid, claims { cg: true, name: username, picture: profilePictureUrl })
kliens: signInWithCustomToken(auth, customToken)
```

Hol fusson (a projekt gazdájának döntése, lásd 10.):
- **A) Cloudflare Worker (ingyenes csomag), javasolt:**
  - a `jose` csomaggal ellenőriz és ír alá (a custom token egy RS256 JWT a Firebase-szolgáltatásfiók kulcsával);
  - a kulcs Worker-titokként van tárolva;
  - a Firebase maradhat Spark csomagon.
- **B) Cloud Functions:** Blaze csomag kell, ehhez számlázási fiók. Kényelmesebb (`firebase-admin`), de ma nincs számlázás.

Ez az egyetlen szerveroldali elem; a játék továbbra is szerver nélkül fut.

### 3.3 Vendégek (S)

- CG-fiók nélkül (`getUser()` → `null`, vagy `userNotAuthenticated`) a játékos **vendég**. Egyjátékos módban semmilyen Firebase-belépés nincs. Névtelen Firebase-munkamenet csak akkor jön létre, amikor a vendég többjátékos szobába lép.
- **A vendég munkamenete ideiglenes, nem játékbeli fiók.** A CG azt javasolja, hogy vendégnek ne hozzunk létre játékbeli fiókot, vagy ha mégis, akkor belépéskor kössük a CG-fiókhoz ([05-account](../../docs/crazy-games/requirements/05-account-integration.md#option-1-user-is-not-logged-in-usernotauthenticated-error)). Ezért:
  - a névtelen azonosító csak arra szolgál, hogy a szabályok tudják, ki ír a szobába;
  - nincs hozzá profil, `handles`, mentés, barát, meghívó vagy más tartós adat; ezt a szabályok is tiltják (3.5);
  - a vendég nem azonosítható munkameneteken át, és helyi adatra sem építünk, mert egy gépen többen is játszhatnak;
  - a szobából kilépve az azonosító adatai a szobával együtt megszűnnek. Egy következő munkamenet új névtelen azonosítót kaphat, és ez nem gond;
  - ha a vendég belép a CG-fiókjába, a játékos a `cg:<userId>` azonosítóra vált. A névtelen azonosítóhoz nincs mit átvinni vagy összekötni, ezért fiókösszekötés (`showAccountLinkPrompt`) sem kell.
- Többjátékos módban a vendég is játszhat, mert a CG szerint „Guests can also play the games”.
  - A neve `Vendég-XXXX` (a uid-ből), nem választható. Így nincs saját névadás, és nincs mit moderálni.
  - Barátai nincsenek, chatelhet a beállítások szerint (lásd 6.).
- **Nyitott döntés (10.):** a vendég csak csatlakozhat-e meghívóval/kóddal, vagy szobát is nyithat.
- Belépés gomb a vendégnek csak mellékesen, a jobb felső sarokban: `showAuthPrompt()`. Magától nem nyílik fel.
- `addAuthListener`: ha a vendég játék közben belép, a játék újratölt (főmenüben), vagy a lobbyból a meghívóval újra belép.
- Kilépés a CG-n nincs: a kijelentkezéskor a CG maga tölti újra az oldalt.

### 3.4 Megfelelés: a Firebase Auth csak láthatatlan háttér

A CG a játékosnak felkínált **külső belépési lehetőségeket** tiltja („Disable any external login options (e.g. Facebook, Google, email)”, „No additional login flows in-game are needed”). A háttérben használt technikát nem írja elő. Kifejezetten leírja viszont a saját háttérrendszerű játékbeli fiókot: szerveren ellenőrzött CG-token, automatikus regisztráció és belépés ([05-account](../../docs/crazy-games/requirements/05-account-integration.md#in-game-account-integration)). A CG-buildben a Firebase Auth pontosan ezt a szerepet tölti be:
- **Nincs belépési felület:** nincs belépési képernyő, Google-gomb, e-mail-mező vagy kijelentkezés. Az egyetlen látható belépés a CG saját ablaka (`showAuthPrompt`).
- **Az egyetlen személyazonosság a CG-fiók:** bejelentkezett játékosnak Firebase-munkamenet csak a token-cserélőn át jön létre, ellenőrzött CG-tokenből (`cg:<userId>`). Vendégnek csak ideiglenes, névtelen munkamenet (3.3).
- **A CG-buildből hiányzik a Google-szolgáltató kódja és a belépési felülete**, nem csak rejtve van.
- **Feladata csak annyi**, hogy a Realtime Database szabályai tudják, ki olvas és ír.
- Ha a CG QA-csapata ennek ellenére kifogásolná a Firebase Auth használatát, a tartalék az, hogy minden írás egy saját szerveren megy át. Ez a szerver nélküli felépítés lényegi átalakítása lenne, ezért csak kifejezett CG-kérésre.

### 3.5 A szabályok változása (M)

- **Belépési feltétel.** A `google.com` feltétel helyére:
  ```text
  google.com  ||  (custom && auth.token.cg === true)  ||  anonymous
  ```
  Ezt az összes (kb. 40) helyen ki kell cserélni. A Realtime Database szabályaiban nincs függvény, ezért javasolt a szabályfájlt egy forrásból generálni: `database.rules.src.json` + `scripts/buildRules.mjs`, egy `$SIGNED_IN` / `$MEMBER` makróval. A `rulestest` a generált fájlt teszteli.
- **Névtelen fiók tiltásai:**
  - nincs profil (`profiles`), nincs `handles`, `friends`, `friendRequests`, `cloudSaves`;
  - szobát nyitni a döntés szerint (lásd 3.3);
  - a szobabeli neve a szabály szerint `Vendég-` + a uid első 4 karaktere, képe nincs.
- **Kép:** `photo === auth.token.picture` már ma is így van; a custom token `picture` claimje ugyanígy működik.
- **CG-felhasználó neve:** a profilnév a token `name` claimje, a szabály is ezt ellenőrzi.
  - A CG-név 6–20 karakter, betű, szám, `.` és `_`. Ezért a profilnév-regexnek a pontot is el kell fogadnia.
  - Címke (`#1234`) a CG-n nincs, mert a CG-név maga egyedi.
  - A `handles` kulcsa `cg_` előtaggal készül, hogy ne ütközzön a Pages-játékosokkal.
- **Minden induláskor** friss tokent kér a kliens, és frissíti a profil nevét és képét. Ez CG-előírás, mert a felhasználó átnevezheti magát.
- **Közös vagy külön adatbázis (döntés, 10.):**
  - Közös projekt esetén a Pages- és a CG-játékosok egy szobában is játszhatnak.
  - Javasolt viszont **külön RTDB-példány** (vagy külön projekt) a CG-nek:
    - a CG szerint a szobakód „a játékon belül egyedi”;
    - más a névformátum és a barátrendszer;
    - a terhelés külön mérhető, és a Spark kerete sem közös.

## 4. Az SDK alapjai (S–M)

- `SDK.init()` a betöltőképernyőn, `loadingStart/Stop` a Phaser-betöltés körül.
- **`gameplayStart` / `gameplayStop`:**
  - start, amikor a szimuláció fut és a játékos irányít;
  - stop a pause menüben, a dashboardon, a főmenüben, a játék végén és a `KIESTÉL` ablakban.
  - Többjátékos módban a szimuláció a menük alatt is fut, de a játékos nem játszik, ezért ott is stop.
  - Az első `gameplayStart` a kezdeti letöltés mérésének végpontja.
- **Nyelv:** a `systemInfo.locale` dönt (`hu*` → magyar, egyébként angol), a böngésző nyelve csak web-buildben. Kézzel továbbra is átállítható.
- **Eszköz:**
  - a CG-buildben a mobilszűrő a `systemInfo.device.type` alapján dönt (`mobile`/`tablet` → „csak asztali gépen”);
  - a beküldéskor csak asztali gépet jelölünk meg;
  - az érintés- és user agent-alapú szűrő csak a web-buildben marad.
- **Hang:** a `game.settings.muteAudio` és a változásfigyelője (`addSettingsChangeListener`) némítja az `AudioController`-t. Ez **elsőbbséget** élvez a játék saját hangbeállításával szemben: a játékbeli kapcsoló sem kapcsolhatja vissza a hangot, amíg a CG némít.
- **Offline mód:** ha a `game.isOfflineMode` igaz (letöltött példány a CG-alkalmazásban), a többjátékos fül és minden hálózati funkció rejtve van.
- **Játékkörnyezet a visszajelzésekhez:** `setGameContext({ mode, room, day, players })` játék közben és `clearGameContext()` kilépéskor, így a játékosok hibajelentései reprodukálhatók.
- **Ünneplés (nem kötelező):** `happytime()` takarékosan, például ha a játékos megnyeri a többjátékos játékot. A `reportGameCompletedPercentage` egy homokozó-játékban csak saját mérföldkövekkel értelmes, ezért ez a projekt gazdájának döntése.
- **Közös javítások** ([12-common-fixes](../../docs/crazy-games/sdk/12-html5-common-fixes.md)):
  - görgetés, szóköz és nyilak alapértelmezett viselkedésének letiltása;
  - a canvason kívüli `contextmenu` letiltása;
  - `body { user-select: none }`.
- **Esc:** a CG-n az Esc kilép a teljes képernyőből. A pause menü maradjon Esc-en, de legyen mellette `P` is, és ezt a súgó is mutassa (iránymutatás).

## 5. Képernyő és első indítás (L)

1. **Kis ablak** (blokkoló): **nem ennek a tervnek a része.** A [reszponzív felület terve](./responsive-ui-plan.md) oldja meg, és **előbb kell végrehajtani**: központi skála, méretlépcsők, töréspontok, kompakt elrendezések, a mérethatár 800×450-re csökkentése, és a teljes képernyős ajánlat elhagyása. Ebben a tervben csak a CG-build sajátossága marad: a „kicsi az ablak” üzenetben semmilyen teljes képernyős gomb vagy tipp nincs.
2. **Azonnal játékba (Full):**
   - Első indításkor egy új egyjátékos játék indul a betanítással; a főmenü a pause menüből érhető el.
   - Visszatérő játékos: `FOLYTATÁS` egy kattintással.
   - Többjátékos belépés meghívóból: a 7. pont szerint, betanítás nélkül.
3. **Egyjátékos és többjátékos egyformán hangsúlyos** a főmenüben (iránymutatás).

## 6. Többjátékos folyamatok (Full) (L)

### 6.1 Szoba megosztása a CG-vel (M)

A lobbyba lépéskor és minden állapotváltáskor `SDK.game.updateRoom`, kilépéskor `SDK.game.leftRoom()`.

```text
updateRoom({ roomId: KÓD, isJoinable, inviteParams: { room: KÓD } })
  roomId       = a szobakód (6 karakter, a játékon belül egyedi; egy régió van, nem kell régió-előtag)
  isJoinable   = lobby && van szabad hely
updateRoom({ isJoinable: false })   // betelt, elindult
leftRoom()                          // kilépés, kirúgás, a szoba megszűnt
```

- **Futó játék:** `isJoinable = false`, mert a mai szabályok szerint futó játékba új játékos nem léphet. A meghívottat a játék egy ablakkal fogadja: „A szoba már játszik, nem lehet belépni.”
- **Megfigyelő:** a CG iránymutatása szerint jobb, ha a futó játékba **megfigyelőként** be lehet lépni (lásd 9. későbbi bővítés).

### 6.2 Meghívás és csatlakozás (M)

- **Meghívólink:** a lobby `LINK MÁSOLÁSA` gombja a CG-buildben az SDK `inviteLink({ room: KÓD })` linkjét másolja, nem a `?room=` linket.
- **Induláskor:** ha az `SDK.game.inviteParams` nem `null` (`getInviteParam('room')`), a játék a betöltés után **egyenesen a lobbyba** lép, nyitóképernyő és betanítás nélkül (CG-előírás). Ugyanez történik, ha a játékos a CG értesítéséből vagy barátlistájából csatlakozik.
- **Már futó lapon:** az `addJoinRoomListener(inviteParams => …)` ugyanezt teszi újratöltés nélkül. Ha a játékos egy saját játékban van, előbb rákérdezünk: „Kilépsz a mostani játékból?”
- **Barátok:**
  - a CG-buildben a saját barátrendszer (kérés, elfogadás, `név#címke` keresés) **rejtve** van;
  - a barátlista a `user.listFriends()`-ből jön, a meghívást pedig a CG saját felülete küldi az aktuális szobába;
  - a `friends`, `friendRequests` és `invites` csomópont a CG-adatbázisban nem kell.

### 6.3 Instant multiplayer (M)

Ha az SDK `isInstantMultiplayer` jelzője igaz (például a CG Multiplayer oldaláról indul a játék):
- a játék a betöltés után **azonnal létrehoz egy privát szobát** alapbeállításokkal: véletlen seed, 8 hely, a név a CG-névből;
- a játékos a lobbyba kerül, és **azonnal csatlakozható**: `updateRoom({ roomId, isJoinable: true, inviteParams })`;
- a lobby maga a megengedett „köztes beállítóképernyő”.

### 6.4 Együtt maradás a kör után (M)

A CG-előírás szerint a meccs végén a csapat ugyanabban a társaságban játszhasson tovább anélkül, hogy a CG felületére kellene visszamennie.

- Az eredménytáblán (`VÉGE A JÁTÉKNAK`) új gomb: `ÚJ JÁTÉK EGYÜTT`.
- Aki először megnyomja:
  - létrehoz egy új szobát ugyanazzal a létszámmal és láthatósággal, új seeddel;
  - beírja a régibe: `rooms/{régi}/next = ÚJKÓD`.
- Mindenki más, aki még az eredménytáblán van, automatikusan átkerül az új lobbyba.
- A régi szoba a mai szabály szerint megszűnik, amikor mindenki elhagyta.
- A szabályokban a `next` csak egyszer írható, csak a szoba játékosa írhatja, és csak `ended` állapotban.

### 6.5 Chat (S)

- A CG `game.settings.disableChat` beállítása, és annak változása (`addSettingsChangeListener`):
  - a szobachat (lobby és játék) **teljesen eltűnik**, a beérkező üzenetek sem jelennek meg;
  - a többi játékos rendszerüzenetei (szavazás, kiesés) maradnak.
- A trágárságszűrő megvan (`net/profanity.js`). Össze kell vetni a CG tiltólistájával (a [06-multiplayer](../../docs/crazy-games/requirements/06-multiplayer.md#chat-and-user-generated-content-ugc) táblázata), és ki kell egészíteni.
- AI-moderálás (Lasso) Basic Launchnál nem javasolt; csak panasz esetén.

### 6.6 Nevek és képek (S)

- **Bejelentkezett játékos:** mindenhol (lobby, HUD-játékoslista, RANKING, eredménytábla, chat) a **CG-felhasználónév** és a CG-avatar látszik; saját névválasztó nincs.
- **Vendég:** `Vendég-XXXX`, a választott színnel.
- **Szín:** megmarad a lobbyban választhatónak; ez nem fiókadat.

## 7. Mentések (Full) (M)

- **Egyjátékos mentések:** a CG-buildben a `SDK.data` modulba kerülnek. Ennek felülete ugyanaz, mint a `localStorage`-é; vendégnél helyben, bejelentkezettnél a fiókhoz kötve tárol.
  - Egy mentés kb. 10–20 KB, a keret 1 MB, ezért legfeljebb kb. 20 mentéshely fér el. A régieket a játék figyelmeztetéssel törli.
- A Google-hoz kötött felhős mentések (`cloudSaves`) a CG-buildben nincsenek.
- A beküldéskor a „Progress Save: Data Module” kapcsolót be kell jelölni, különben a modul `dataModuleDisabled` hibát ad.
- A többjátékos játékot ma sem lehet menteni, ez nem változik.

## 8. Biztonság, adatvédelem, terhelés

- **App Check / reCAPTCHA v3:** a kulcs tartományai közé fel kell venni a `crazygames.com` tartományt (aldomainekkel). A Google API-kulcs HTTP-referrer korlátozásába ugyanígy: `*.crazygames.com/*`. Ha a token-cserélő a CG iframe-ből hívódik, a CORS-ban is engedélyezni kell a CG-originokat.
- **Sitelock:** nem kötelező. Ha lesz, a `hostname.endsWith('.crazygames.com')` feltétellel ([11-sitelock](../../docs/crazy-games/sdk/11-html5-sitelock.md)).
- **Adatvédelmi tájékoztató:** a játék személyes adatot tárol (CG-név, avatar, chat). Az első indításkor egy nem blokkoló sor kell, amely egy új lapon nyíló adatvédelmi oldalra visz (`game/public/privacy.html`). Fióktörlés: a mai `account.js`-folyamat CG-uid-del.
- **Terhelés (kockázat):**
  - Spark csomag: 100 egyidejű kapcsolat, és ma legfeljebb 10 szoba.
  - A CG forgalma ennél jóval nagyobb lehet. Basic Launchnál a 10 szoba elég a méréshez, de Full Launch előtt döntés kell:
    - Blaze csomag és több szoba (a `slots` számának emelése a szabályokban és a kliensben);
    - vagy szigorúbb korlát és „Minden szoba foglalt” üzenet.
  - Nagyobb forgalomnál a napi checkpointok tárhelyét is mérni kell.
- **Lobbyméret:** beküldéskor 2–8 játékost jelölünk meg.

## 9. Ütemezés

| Fázis | Tartalom | Igény |
|---|---|---|
| **Előfeltétel** | **a [reszponzív felület terve](./responsive-ui-plan.md) teljesen kész** (elfogadási feltételei teljesülnek) | (külön terv) |
| **0. Előkészítés** | CG Developer Portal fiók; `gameId`; a CG többjátékos demójátékának átnézése (a `game` modul oldaláról letölthető); döntések (10.) | S |
| **1. Basic Launch** | CG-build (2.), SDK alapok (4.), a teljes képernyős tipp elhagyása a CG-buildben (5.1), Google-belépés kikapcsolva; többjátékos mód **vendégként** névtelen fiókkal (3.3, szabályok 3.5), chat a `disableChat` szerint (6.5), adatvédelmi sor (8.); reklám nincs | L |
| **2. Full Launch: fiók** | token-cserélő (3.2), CG-név és avatar (6.6), `cg:` uid a szabályokban, Data modul a mentésekhez (7.), azonnal játékba (5.2) | L |
| **3. Full Launch: közösség** | `updateRoom` (6.1), meghívólink, csatlakozás induláskor és futó lapon (6.2), instant multiplayer (6.3), `ÚJ JÁTÉK EGYÜTT` (6.4), CG-barátlista (6.2) | L |
| **4. Később** | megfigyelőként belépés futó játékba; videóreklám a meccsek között az SDK-val (csak Full, a [04-ads](../../docs/crazy-games/requirements/04-ads.md) szabályai szerint); több szoba / Blaze | M–L |

**Tesztek fázisonként:**
- `rulestest`: névtelen, CG-custom és Google-token; a vendég tiltásai; a `next` csomópont.
- `nettest`: vendég és CG-játékos egy szobában; `ÚJ JÁTÉK EGYÜTT`.
- Az SDK helyi módja a `localhost`-on, a lekérdezési paraméterekkel:
  - `?user_response=user1|logged_out`, `?token_response=…` ([05-user](../../docs/crazy-games/sdk/05-user.md#local-testing));
  - `?disableChat=true`, `?muteAudio=true` ([04-game](../../docs/crazy-games/sdk/04-game.md)).
- Végül a CG Preview eszköz, a 3. fejezet iframe-méretein: 821×462, 907×510, 1077×606, 1216×684.

## 10. A projekt gazdájának döntései

0. **Backend:** Firebase (ez a terv) vagy Cloudflare Durable Objects ([alternatív terv](./crazygames-cloudflare-alternative.md), előbb utánajárás).
1. **Token-cserélő helye:** Cloudflare Worker (ingyenes, Spark marad; javasolt) vagy Cloud Functions (Blaze, számlázás kell).
2. **Adatbázis:** külön RTDB-példány vagy projekt a CG-nek (javasolt), vagy közös a Pages-változattal (vegyes szobák).
3. **Vendégek többjátékos módban:** csak csatlakozhatnak (javasolt), vagy szobát is nyithatnak.
4. **Basic Launch többjátékos móddal vagy anélkül:** a többjátékos mód vendégként is mehet (1. fázis), de egyszerűbb, ha a Basic Launch csak egyjátékos, és a többjátékos mód a 2–3. fázissal jön.
5. **Szobák száma Full Launchnál:** Blaze és több szoba, vagy a 10 szobás korlát marad.
6. **A saját barátrendszer a CG-buildben:** rejtve (javasolt), vagy a CG-barátlista mellett megmarad.
