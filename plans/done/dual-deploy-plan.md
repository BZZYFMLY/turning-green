# Terv: kettős deploy – Firebase és Cloudflare egyszerre, minden pushra

> **Javaslat (2026-12-16, a gazda ötlete alapján):**
> - Két védett ág lesz: `develop` és `main`.
> - **`develop` → GitHub Pages + Firebase** (frontend és RTDB-szabályok).
> - **`main` → Cloudflare** (Worker + Room DO + a Cloudflare-build statikus fájljai).
> - Minden pushra mindkét backend tesztje lefut, ágtól függetlenül. Így a `develop` sem kerülhet olyan állapotba, amely a Cloudflare-en elbukna.
>
> | Ág | Frontend | Backend |
> |---|---|---|
> | `develop` | GitHub Pages (Firebase-build) | Firebase RTDB-szabályok |
> | `main` | Cloudflare Worker statikus fájljai (Cloudflare-build) | Worker + Room Durable Object |
>
> **Viszony a többi tervhez:**
> - A [Cloudflare-alternatíva](./crazygames-cloudflare-alternative.md) próbájára épül, a mérések: [mérési eredmények](./cloudflare-vs-firebase-test-results.md).
> - A [pályagenerálás](../map-generation-plan.md) 8. fejezete (szimuláció, mentések, többjátékos mód) **erre a tervre vár**: a terepfrissítés már mindkét backendre egyszerre kerül be.

> **Megvalósítás (2026-12-16):**
> - A gazda döntése: **teljes** Cloudflare-változat (3.). Mindkét ág védett, a workflow-k elkészültek (4.).
> - A szerver a 2. fejezet `RoomTransport`-javaslatánál egyszerűbb lett.
>   - A Cloudflare-változat ugyanazt az adatfát tárolja, mint a Firebase: egyetlen **World Durable Object**-ban (`game/server/world.js`).
>   - Minden olvasást és írást **ugyanazzal a `database.rules.json`-nal** ellenőriz. Ehhez a szerveren saját szabályértelmező fut (`game/server/rules.js`).
>   - A kliens a `firebase/database` általa használt részét kapja meg (`game/src/net/cf/database.js`), WebSocketen.
>   - Így a játék hálózati kódja (`rooms.js`, `LedgerDriver.js`, `chat.js` …) és a teljes többjátékos tesztsor (`netTest.mjs`) **változatlanul fut mindkét backenden**. A szabályok sem csúszhatnak el, mert egyetlen fájlban vannak.
> - Egy World DO elég, mert egyszerre legfeljebb 10 szoba lehet (`MAX_ROOMS`).
>   - A jelenlét (`status/`, `rooms/*/online`) csak memóriában él, sor írása nélkül.
>   - Ezért a WebSocketek nem hibernálnak. Ennek ára legfeljebb napi ~10 800 GB-s, ami az ingyenes 13 000-en belül van.
> - Azonosítás (`game/server/auth.js`): CrazyGames-en a CG-fiók (RS256-token, JWKS, `gameId`-ellenőrzés), máshol a szerver által aláírt vendégtoken.
>   - **Vendégmód mindkét változatban (döntés 2026-12-16):** Firebase-en névtelen belépés, a szabályok „csak Google” feltétele kikerült ([többjátékos spec](../../spec/multiplayer.md#áttekintés)).
> - **Élesben a Cloudflare csak backend (döntés 2026-12-16):** a Worker csak az `/api/*` és `/db` útvonalakat szolgálja ki, minden más 404. A játék a CrazyGames-csomagban él. Helyben (`npm run dev:cf`) a játék is fut, a teszteléshez.
> - Build: `vite --mode cloudflare` (`npm run dev:cf`, `npm run build:cf`, `npx cf deploy --mode cloudflare`). Mindkét build csak a saját backendjének kódját tartalmazza (ellenőrizve).
> - **Harmadik build, CrazyGames-csomag** (`npm run build:cg`, `--mode crazygames`).
>   - Ugyanaz a Cloudflare-kliens statikus fájlokként (`dist-crazygames/` és egy zip), a telepített Workert használja (`VITE_CF_SERVER`).
>   - A `main` deployja utána építi, és a futás artefaktjaként tölthető le.
>   - A CG portál nem fogad zipet: a fájlokat kell behúzni.
>   - A Worker a CG-játékkeret originjét (`https://*.game-files.crazygames.com`) engedi; ezt a 6.3/B mérés igazolta.
> - Tesztek, mind zöld:
>   - `npm run nettest:cf` a helyi Cloudflare-szerveren;
>   - `npm run nettest` és `npm run rulestest` a Firebase-emulátoron;
>   - `typecheck`.
> - **CrazyGames SDK a CG-csomagban** (`game/src/platform/crazyGames.js`, csak `--mode crazygames`):
>   - a mentések és a beállítások a **CG Data modulban** vannak (1 MB összesen; tele vagy kikapcsolva a mentés „nem sikerült”-ként jelenik meg);
>   - `gameplayStart`/`gameplayStop` a játékképernyőn (a szünetmenü alatt áll), `loadingStart`/`loadingStop` a betöltés körül;
>   - a CG `muteAudio` beállítása felülírja a játék hangerejét;
>   - **midgame-reklám csak a játék végén** (game over, meccs vége); a képernyő addig nem fogad bevitelt, a hang a reklám alatt néma. Rewarded reklám nincs.
>   - Helyben kipróbálva (Chrome, SDK `local` környezet): vendég automatikus belépés, Data modul írás-olvasás.
>   - Beküldéskor a CG portálon a **Progress Save** kapcsolót a Data modulra kell állítani, különben a Data modul hibát dob.
> - Hátravan:
>   - a CG-csomag kipróbálása a CG Preview-ban (reklám, CG-fiók belépés valódi tokennel);
>   - a felhőmentés, a barátok és a meghívók viselkedése CG-n (ma a vendégeknek is működnek, ugyanazokkal a szabályokkal);
>   - a `cloudflare` és `firebase` GitHub Environment titkai;
>   - kötelező ellenőrzések az ágvédelemben.

## 1. Cél

- Ugyanabból a kódból kétféle build, ugyanazzal a játékkal; csak a hálózati réteg különbözik.
- Egy deploy a játékot, a szerveroldalt és a szabályokat együtt viszi ki, így ezek nem csúsznak el egymástól.
- Ha bármelyik backend tesztje elbukik, **az adott ág deployja nem megy ki**, akkor sem, ha az ág a másik backendre telepít.
- A `develop` a fejlesztési ág, a `main` a kiadás. A Cloudflare-változat tehát a `develop` → `main` összevonásig a Firebase-változat mögött jár.

## 2. A közös határ: a backend csak szállít

A szimuláció és a játékszabályok semmit nem tudnak a backendről. A backend játéktartalmat nem értelmez, csak ezt szállítja:

| Adat | Tartalma | Megjegyzés |
|---|---|---|
| Szobabeállítások | név, létszám, láthatóság, seed, sebesség, **`mapVersion`** | Kis, szabad szerkezetű objektum; a backend csak a méretét ellenőrzi. |
| Tagok | belépés, kész állapot, kirúgás, sorrend, jelenlét | |
| Parancsnapló | `{ seq, tick, uid, cmd }`, a `cmd` átlátszatlan JSON | A tick-et és a sorrendet a backend adja. |
| Óra | a szoba indulása és sebessége | |
| Napi hash-szavazás | `{ nap, uid, hash }` | |
| Ellenőrzőpontok | `{ nap, tick, hash, állapot }`, az állapot átlátszatlan, verziózott, tömörített szöveg | A terep miatt nőni fog (2.1). |
| Szavazások | sebesség, kirúgás | |
| Chat | rövid szöveg, profanitásszűréssel | |

Ezt egy `RoomTransport` interfész írja le. Két megvalósítása lesz: `net/firebase/` (a mai kód átrendezve) és `net/cloudflare/`. Ezekre a részekre a `session/LedgerDriver.js`, a `session/GameSession.js` és a lobbi-jelenetek az interfészen keresztül támaszkodnak.

### 2.1 Ami a terepfrissítés miatt mindkét backendet érinti

A [pályagenerálási terv](../map-generation-plan.md) 8. fejezete alapján:
- **`mapVersion`:** a szobabeállítások része; mindkét backend tárolja és továbbadja.
- **Ellenőrzőpont mérete:** a szintbe hozott területek a mentés részei, ezért az ellenőrzőpont nő.
  - Már ma is ez a Firebase-tár 88%-a.
  - A Firebase-szabály 250 000 karakterben korlátozza.
  - A DO-ban egy sor legfeljebb 8 MB lehet.
- **Parancsméret:** az út-, híd- és alagútparancsok hosszabbak lehetnek. A két korlát ma eltér: a Firebase-szabály nem korlátoz, a DO-próba 1024 karakternél vág.

**Teendők:**
- A méretkorlátok közös állandók legyenek (`net/limits.js`): parancs, ellenőrzőpont, chat, szobanév. Ezekhez igazodik a Firebase-szabály és a DO is.
- Egy teszt ellenőrizze, hogy a `database.rules.json` számai egyeznek az állandókkal.
- Az ellenőrzőpont-formátum verziószámot kap, és tömörítve megy. Ha egyszer nagyobb lenne a korlátnál, darabolva írjuk.

## 3. Mit visz át a Cloudflare-változat

**Döntés (2026-12-16): teljes.** A Cloudflare-változatban nincs Firebase.

- **Vegyes:** a 2. fejezet minden adata a DO-n megy. A bejelentkezés, a profil, a barátok, a meghívók és a felhőmentés a Firebase-en marad.
  - A DO a Firebase ID-tokent ellenőrzi csatlakozáskor (Google JWKS).
  - Így a két változat ugyanazt a fiókot használja, és közvetlenül összevethető.
- **Teljes:** a Cloudflare-változatban nincs Firebase.
  - A fiók a CrazyGames-é, a mentés a CG Data modulé.
  - Ez a [CG-terv](../crazygames-multiplayer-plan.md) végcélja, de a CG-n kívül nincs bejelentkezés.

A nyilvános szobák listájához (`watchPublicRooms`) mindkét esetben kell egy külön „szobajegyzék” DO is. A szobák ebbe jelentik be magukat.

## 4. CI/CD: két védett ág, két kimenet

A mai `.github/workflows/deploy-pages.yml` helyett egy `deploy.yml` lesz.
- Mindkét ág pushára fut, a pull requestekre pedig csak a tesztek.
- A két ág **védett**: csak pull requesten át lehet bele írni, és csak zöld tesztekkel.
- A védelmet és a titkokat a GitHub beállításaiban a projekt gazdája állítja be.

**Folyamat:**
1. A funkcióágak pull requesttel a `develop`-ba mennek.
2. A `develop` a GitHub Pages-re telepít.
3. Kiadáskor egy `develop` → `main` pull request következik, és a `main` a Cloudflare-re telepít.

**Jobok minden pushra és pull requestre:**
1. **check:**
   - `simulate`, `determinism`, `typecheck`;
   - a méretkorlát-teszt (2.1).
2. **nettest-firebase:** a közös többjátékos tesztcsomag a Firebase-emulátoron.
   - Ugyanitt fut a `rulestest`, ezért a CI-ban Java és emulátor kell.
3. **nettest-cloudflare:** ugyanaz a tesztcsomag a helyi Cloudflare-en (Vite + workerd).

**Deploy, csak ha az 1–3. job zöld:**

| Ág | Build | Telepítés, ebben a sorrendben |
|---|---|---|
| `develop` | `VITE_NET_BACKEND=firebase`, `--base` = a Pages alútvonala | 1. `firebase deploy --only database` (szabályok); 2. GitHub Pages |
| `main` | `VITE_NET_BACKEND=cloudflare`, `--base=/` | `cf deploy` (Worker + DO + statikus fájlok egyben) |

A szabályok a frontend előtt mennek ki, így a szerver előbb ismeri az új formátumot, mint ahogy az új kliens küldené. A Cloudflare-en a szerver és a kliens egyetlen deploy.

Ha egy új verzió a régi klienssel nem kompatibilis, a kliens a szobába lépéskor elküldi a protokollverzióját. A szerver a régi verziót udvariasan elutasítja („frissítsd az oldalt”).

**Ami ezzel változik a repóban:**
- A `CLAUDE.md`/`AGENTS.md` ma azt írja, hogy a GitHub Pages a `main`-ből épül. Ezt át kell írni `develop`-ra.
- A `develop` ágat létre kell hozni a mostani `main`-ből.

**Titkok és változók a GitHub-repóban:**
- `FIREBASE_SERVICE_ACCOUNT`: csak RTDB-szabályok telepítésére jogosult szolgáltatásfiók; a `develop` környezethez kötve.
- `CLOUDFLARE_API_TOKEN`: csak Workers-szerkesztési joggal, csak a játék fiókjára; a `main` környezethez kötve.
- `CLOUDFLARE_ACCOUNT_ID`.

A meglévő `VITE_FIREBASE_*` változók maradnak. A titkokat GitHub Environmentekhez (`develop`, `main`) kötjük, így egy funkcióágból egyik sem érhető el.

**Megjegyzés:** a Firebase-szabályok telepítése eddig kézzel ment, és a projektszabály szerint csak a gazda kérésére. Ezzel a tervvel ezt a gazda a CI-ra bízza.

## 5. Cloudflare-fiók és költség

- **Külön Cloudflare-fiók a játéknak** (javaslat). A Workers Free keret fiókszintű, a mostani fiókot a dev-pain Workerek is használják.
- **Workers Paid (5 USD/hó) az élesítéstől.** Az ingyenes csomagon egy támadó a napi sorkeretet elfogyaszthatja, és utána a fiók minden Workere hibát ad. Részletek: [mérési eredmények, 7. fejezet](./cloudflare-vs-firebase-test-results.md#7-visszaélés-elleni-védelem-terv-63d).
- **Saját domain (nem kötelező),** ha WAF-szabály kell a Worker elé.

## 6. Lépések

| # | Lépés | Elfogadás | Méret |
|---|---|---|---|
| 1 | `RoomTransport` interfész; a mai Firebase-kód átrendezése `net/firebase/` alá, viselkedésváltozás nélkül | A `nettest`, `rulestest`, `simulate` és `determinism` változatlanul zöld; kézi kétfős játék a Pages-en. | M |
| 2 | Közös méretkorlátok (`net/limits.js`), szabályteszt, verziózott és tömörített ellenőrzőpont | A szabályok számai egyeznek; a régi ellenőrzőpontok betöltődnek. | S |
| 3 | A közös többjátékos tesztcsomag kiemelése, hogy egy szállítóra paraméterezhető legyen | Firebase-en zöld. | M |
| 4 | Cloudflare-szerver a játékban (`server/cloudflare/`, a studyból): napló, óra, szavazás, ellenőrzőpont, chat, tagok, szobajegyzék, a 6.3/D védelmei, token-ellenőrzés | A közös tesztcsomag a helyi Cloudflare-en is zöld. | L |
| 5 | `net/cloudflare/` kliensszállító, build-kapcsoló (`VITE_NET_BACKEND`) | Kétfős játék mindkét buildben; a Firebase-build nem tartalmaz Cloudflare-kódot, és fordítva. | M |
| 6 | `develop` ág, ágvédelem, Environmentek és titkok, az egyesített `deploy.yml` | A `develop` pusha a Pages-re, a `main` pusha a Cloudflare-re telepít; egy szándékosan elrontott Cloudflare-teszt a `develop` deployját is megállítja. | M |
| 7 | Ezután jön a pályagenerálás 8. fejezete, mindkét backendre egyszerre | | |

Becslés: az 1–6. lépés kb. 2–3 hét. A [Cloudflare-terv](./crazygames-cloudflare-alternative.md) 1–2 hetes becslése csak a szobakezelésre szólt, a szobajegyzék, a CI és a közös tesztcsomag ezen felül van.

## 7. A projekt gazdájának döntései

1. Vegyes vagy teljes Cloudflare-változat (3.)? **Döntés: teljes.**
2. Ágak (4.): `develop` → GitHub Pages + Firebase, `main` → Cloudflare, mindkettő védett. **Döntés: igen.**
   - Az ágak és a védelem elkészült.
   - Workflow-k: `ci.yml` (mindkét backend tesztje), `deploy-pages.yml` (`develop`), `deploy-cloudflare.yml` (`main`).
3. Külön Cloudflare-fiók és Workers Paid az élesítéstől (5.)? **Döntés: egyelőre a mostani fiók**, új `turning-green` Workerrel.
4. Saját domain a Cloudflare-változatnak? A `workers.dev` cím is működik, a domain csak a WAF-hoz és a szebb címhez kell.
