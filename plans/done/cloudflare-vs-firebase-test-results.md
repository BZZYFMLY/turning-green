# Mérés: Cloudflare Durable Objects és Firebase RTDB, 8 szoba × 8 bot × 60 perc

A [Cloudflare-alternatíva terv](./crazygames-cloudflare-alternative.md) 6.3/C pontjához tartozó mérés. A próba kódja: [`study/cf-room-spike/`](../study/cf-room-spike/).

Időpont: 2026-12-16, 12:01–13:03 UTC.

## 1. Röviden

- **Mindkét backend determinisztikus volt.** Mind a 16 szobában minden bot ugyanarra a végső állapot-hashre jutott, és egy később csatlakozó megfigyelő is ugyanezt kapta a naplóból.
- **A valódi forgalom töredéke a tervben becsültnek.** Egy 8 fős szoba óránként kb. **320 parancsot** ír, nem 4800-at.
- **Az ingyenes keretből a Cloudflare ad többet**, kb. 3–5-ször annyi szobaórát.
  - Cloudflare: naponta kb. **165–300 szobaóra** fér bele.
  - Firebase Spark: naponta kb. **55–75 szobaóra**, és egyszerre legfeljebb 12 nyolcfős szoba.
- **Miért tűnt úgy, hogy a Cloudflare-keret hamar elfogy:** a teszt saját, mérési célú pingjei miatt. Ezek egyetlen óra alatt 46 000 kérést adtak, ami a napi 100 000-es keret majdnem fele. Éles játékban nincs ilyen ping.
- **Nagyobb forgalomnál** (havi 10 000 szobaóra):
  - a Cloudflare marad a fix 5 USD/hónál;
  - a Firebase Blaze kb. 50 USD/hó letöltési díjat számol.
- **A szűk keret a Cloudflare-en az írt sorok száma.** Ez a keret fiókszintű: a fiók másik két Workere is ebből fogyaszt. A két cronos Worker ma összesen kb. 200 kérést használt, ez elhanyagolható.

## 2. A teszt

| | Cloudflare | Firebase |
|---|---|---|
| Szerver | Telepített Worker + Room DO (`tg-cf-room-spike.*.workers.dev`), DO-helyek: FRA, VIE | Helyi emulátor (Auth + RTDB), a játék valódi szabályaival |
| Kliens | `scripts/botGame.mjs` | `scripts/firebaseBotGame.mjs`, a játék valódi `LedgerDriver`-ével (napló, óra, napi hash-szavazás, ellenőrzőpontok) |
| Szobák × botok | 8 × 8 | 8 × 8 |
| Időtartam, sebesség | 60 perc, 1× (30 játéknap) | 60 perc, 1× (30 játéknap) |
| Bot-döntések | `scripts/botBrain.mjs` (a `detBot` logikája), magok: 4243–4250 | ugyanaz, ugyanazokkal a magokkal |
| Mérési ping | 5 mp-enként botonként (oda-vissza idő) | nincs |

A Cloudflare-számok a fiók számlázási analitikájából (GraphQL: `durableObjectsPeriodicGroups`, `durableObjectsInvocationsAdaptiveGroups`) és a botok méréséből származnak. A Firebase-számokat a botok mérték: becsomagolták az SDK hívásait, és megszámolták a le- és feltöltött JSON-bájtokat.

**Fontos különbség.**
- A Cloudflare-próba szobája csak a parancsnaplót kezeli: tick-et oszt, sorba rendez és szétküld.
- A Firebase-változat ezen felül napi hash-szavazást és ellenőrzőpontokat is ír. Ezt a Cloudflare-becslésnél hozzászámoltuk (lásd 4.1).

## 3. Eredmények

### 3.1 Helyesség

| | Cloudflare | Firebase |
|---|---|---|
| Végső hash minden botnál egyezik | igen, 8/8 szoba | igen, 8/8 szoba |
| Napi hash-ek egyeznek | 240/240 nap | 239/240 szavazott nap |
| Késve érkező parancs | 0 | 0 |
| Újracsatlakozás / újraszinkron | 0 / 0 | 5 elavult bejegyzés, 6 driver-újraindítás, 1 eltérő napi hash |

**A Firebase-eltérések** a futás első két percében történtek, amikor 64 kliens egyszerre indult a helyi emulátoron.
- A `LedgerDriver` védőhálója mindegyiket elkapta, és a kliens újraindulás után helyreállt.
- Az egy nem egyező szavazat egy újraindult kliens újbóli napi szavazata volt. Ezt a szabályok `permission_denied`-del elutasították.
- Az okot nem vizsgáltuk tovább. Valószínűleg az emulátor terhelése miatt történt, éles szerveren külön mérni kell.

**Korábbi kényszerített szakadásos próba (Cloudflare):** 15 mp-enként bontottunk egy kapcsolatot. 5 újracsatlakozás és 2 újraszinkron után is minden napi hash egyezett.

### 3.2 Késleltetés (csak Cloudflare)

| Mérés | Érték |
|---|---|
| Kliens → DO → kliens oda-vissza, p50 / p95 | 27 / 33 ms (Magyarország → FRA/VIE) |
| Tartalék a parancs végrehajtásáig, 5. percentilis | 917 ms (az 1000 ms-os K késleltetésből) |

A Firebase-emulátor helyben fut, ezért ott nincs összevethető hálózati késleltetés.

### 3.3 Forgalom és tár egy szobaórára (8 játékos, 1×)

| | Cloudflare | Firebase |
|---|---|---|
| Naplóbejegyzés | 318 | 339 |
| Bejövő üzenet / írás | kb. 300 parancs (mérési pingekkel együtt 5 830) | 642 írás (napló + hash-szavazás + ellenőrzőpont) |
| Írt SQL-sor | 330 (számlázási adat) | – |
| Olvasott SQL-sor | 1 360 (számlázási adat) | – |
| DO-futásidő | 1,0 GB-s (számlázási adat) | – |
| Letöltött adat | (a kimenő üzenet ingyenes) | **4,41 MB** hasznos adat + protokoll-többlet |
| Feltöltött adat | – | 0,56 MB |
| Tárolt adat szobánként | 47 KB | 558 KB (ebből ellenőrzőpont 494 KB, napló 45 KB, hash 18 KB) |

A Cloudflare-fiók teljes órás adata (12:00–13:00 UTC, 8 szoba):
- 46 654 DO-kérés, ebből kb. 46 000 mérési ping;
- 2 633 írt sor és 10 869 olvasott sor;
- 8,06 GB-s futásidő.

## 4. Költség: mi fér bele az ingyenes keretbe

### 4.1 Feltevések egy éles szobaórára

- **Cloudflare:** 330 írt sor a parancsoknak. Ehhez jön a hash-szavazás (8 sor/nap) és 1 ellenőrzőpont-sor/nap, 30 játéknap/órával kb. 270 sor. Összesen kb. **600 írt sor/szobaóra**.
  - A kapcsolatot életben tartó pingre a `setWebSocketAutoResponse` szolgál. Ez nem ébreszti fel a DO-t, ezért nem kerül futásidőbe.
  - Kérésnek kb. 8 kapcsolat + 300 bejövő üzenet / 20 = kb. **25 számlázott kérés/szobaóra** jön ki.
- **Firebase:** 4,41 MB hasznos letöltés, plusz a protokoll- és TLS-többlet. Ez a hivatalos leírás szerint eseményenként néhány tíz bájt, kapcsolatonként kb. 3,5 KB. Becslés: **kb. 5,5–6,5 MB/szobaóra**.

### 4.2 Ingyenes csomagok

| Korlát | Cloudflare Workers Free (DO) | Firebase Spark (RTDB) |
|---|---|---|
| Mire elég | **kb. 165 szobaóra/nap** (napló + szavazás + ellenőrzőpont); csak naplóval kb. 300 | **kb. 55–60 szobaóra/nap** (napi korlát, nem havi átlag) |
| Szűk keret | 100 000 írt sor/nap | 360 MB letöltés/nap (a Firebase ezt „kb. 10 GB/hó”-nak is írja) |
| Egyéb korlátok | 100 000 kérés/nap (kb. 4 000 szobaóra); 13 000 GB-s/nap (kb. 13 000 szobaóra); 5 millió olvasott sor/nap (kb. 3 700 szobaóra); 5 GB tár | **100 egyidejű kapcsolat = 12 nyolcfős szoba egyszerre**; 1 GB tár (kb. 1 800 lejátszott szoba, ha nem töröljük) |
| Nullázás és túllépés | naponta 00:00 UTC; túllépésnél a Worker 1027-es hibát ad, a DO-műveletek hibával elbuknak | naponta; a túllépés pontos hatását a dokumentáció nem részletezi (Sparkon nincs ráfizetés, a szolgáltatás korlátozódik) |
| Megosztás | **fiókszintű**: a fiók minden Workere ebből fogyaszt (ma a két cronos Worker kb. 200 kérést használt) | projektszintű |

**Mi okozta a „hamar elfogy” benyomást:** a mérési pingek. Egy óra alatt 46 000 kérést adtak, ez a napi keret majdnem fele. Az éles kliens ne küldjön alkalmazásszintű pinget, a keepalive menjen auto-response-szal. Ha mégis kell RTT-mérés, legyen ritka, például percenként egy.

**A Cloudflare szűk kerete tovább bővíthető**, ha a parancsokat nem soronként írjuk:
- például 10 másodpercenként egy kötegsorral;
- vagy a napi ellenőrzőpontba olvasztva.

Így egy szobaóra 600 sor helyett kb. 100–400 sor lenne.

### 4.3 Fizetős csomagok

| Havi forgalom | Cloudflare Workers Paid | Firebase Blaze |
|---|---|---|
| 1 000 szobaóra | 5 USD (fix díj), vagy 0 USD, ha a napi ingyenes keretbe fér | 0 USD (kb. 6 GB letöltés < 10 GB) |
| 10 000 szobaóra | **5 USD**: 6 M írt sor (50 M benne van), kb. 0,25 M kérés (1 M benne van), 10 000 GB-s (400 000 benne van) | **kb. 50 USD**: kb. 60 GB letöltés, 1 USD/GB a 10 GB felett; + tár, ha a szobákat nem töröljük (5,6 GB → kb. 23 USD) |
| 100 000 szobaóra | kb. 15 USD: 60 M írt sor → 10 M többlet × 1 USD/M | kb. 600 USD |

Árak: [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Firebase pricing](https://firebase.google.com/pricing), [RTDB limits](https://firebase.google.com/docs/database/usage/limits), [RTDB billing](https://firebase.google.com/docs/database/usage/billing).

**A hivatalos oldalakon ellenőrizve: 2026-12-16.** Minden fenti szám egyezett, az alábbi pontosításokkal:
- **Firebase Spark:** a letöltési keret napi 360 MB, nem havi 10 GB. Egy forgalmas nap tehát akkor is kimeríti, ha a havi összeg kevés.
- **Cloudflare, napi keret túllépése:** a Workers Free napi 100 000 kérése fiókszintű. Túllépéskor a Worker 1027-es hibát ad.
- **Cloudflare, WebSocket-számlázás:**
  - a bejövő *protokoll*-ping ingyenes;
  - az auto-response nem számít futásidőnek, de a dokumentáció nem mondja ki, hogy kérésnek sem számít.
- **Cloudflare, sortörlés:** a törölt sor is írt sornak számít. Az üres szoba törlése tehát annyi írt sort költ, ahány sora volt.
- **Firebase, letöltés:** a biztonsági szabályok által elutasított műveletek forgalma is beleszámít.
- **Workers Paid:** havi 10 millió kérés és 30 millió CPU-ms van benne. Ez a Workerre vonatkozik, a DO-kérések külön számítanak (havi 1 millió).

## 5. Következtetés és javaslat

1. **A DO-megoldás az ingyenes keretben is többet bír, mint a Firebase Spark.**
   - Kb. 3-szor több szobaóra fér bele naponta.
   - Nincs 12 szobás egyidejűségi plafon.
   - Fizetős csomagban a Firebase letöltési díja a forgalommal nő, a Cloudflare a fix 5 USD-ben marad.
2. **A Cloudflare-keret fiókszintű.** Éles használatra javasolt:
   - **külön Cloudflare-fiók** a játéknak, hogy a többi Worker ne fogyassza a keretét;
   - vagy indulástól a Workers Paid csomag (5 USD/hó), mert ennél a napi keret túllépése nem okoz leállást.
3. **Teendők a DO-implementációban:**
   - csak hibernációs API és auto-response ping;
   - a parancssorok kötegelése;
   - az üres szobák törlése (a próbában már megvan: az utolsó kilépő után 5 perccel).
4. **Még nem mértük:**
   - a Firebase valódi szerveres késleltetése;
   - a CrazyGames-kompatibilitás (6.3/B);
   - az EU–US késleltetés (6.3/A, 3. lépés).

## 6. CrazyGames-kompatibilitás (terv 6.3/B)

A próba a [`study/cf-room-spike/cg-probe/`](../study/cf-room-spike/cg-probe/) oldal, a CG Developer Portalra feltöltve, piszkozatként, a Preview eszközben megnyitva. A kliens oldalán mért adatokat a próba küldi be. Az `Origin` fejlécet a Worker rögzíti, mert a kliens nem látja.

| Környezet | SDK | HTTP (CORS) | WebSocket | CSP-tiltás | A szerver által látott `Origin` |
|---|---|---|---|---|---|
| Chrome 158, Windows, bejelentkezve (2026-12-16) | `crazygames`, `web`, token: van | 200, 1115 ms | megnyílt 700 ms alatt; oda-vissza p50 31 / max 33 ms; DO: FRA; auto-pong: igen | nincs | `https://tg-connection-probe.game-files.crazygames.com` |
| Edge 159, Windows, kijelentkezve (2026-12-16) | `crazygames`, `web` | 200, 87 ms | megnyílt 700 ms alatt; oda-vissza p50 27 / max 34 ms; DO: BUD; auto-pong: igen | nincs | `https://tg-connection-probe.game-files.crazygames.com` |
| Android 10, Chrome 158 mobil böngésző, kijelentkezve (2026-12-16) | `crazygames`, `web`, `mobile` (kijelentkezve: token nem kért) | 200, 517 ms | megnyílt 399 ms alatt; oda-vissza p50 34 / max 43 ms; DO: FRA; auto-pong: igen | nincs | `https://tg-connection-probe.game-files.crazygames.com` |
| Chrome 158, Windows, bejelentkezve, második futás (2026-12-16 17:45, `D2P88QCGLL`) | `crazygames`, `web`, `desktop`, SDK init 902 ms, token: van (1004 karakter) | 200, 108 ms (Worker: VIE) | megnyílt 368 ms alatt; oda-vissza p50 32 / max 32 ms; DO: FRA; auto-pong: igen | nincs | `https://tg-connection-probe.game-files.crazygames.com` |
| Android CG-alkalmazás | – | – | – | – | **nem mérhető** (lásd alább) |
| iOS CG-alkalmazás | – | – | – | – | **nem mérhető** (lásd alább) |

A Chrome-os mérés megállapításai:
- **A CG kerete nem tiltja a külső WebSocketet és a HTTP-hívást.** CSP-tiltás nem volt, a kapcsolat felépült.
- **A játék saját originről fut:** `https://<játéknév>.game-files.crazygames.com`. A beágyazó lánc `https://games.crazygames.com` → `https://www.crazygames.com`.
- **A WebSocket `Origin` fejléce a játék keretének originje**, nem a beágyazó oldalé. Az engedélylistára tehát a `https://<játéknév>.game-files.crazygames.com` cím kell, vagy a `*.game-files.crazygames.com` minta.
- **A HTTP-hívás** `Sec-Fetch-Site: cross-site` fejléccel jön, ezért a Workernek CORS-fejlécet kell adnia.
- **Az SDK bejelentkezett felhasználónál `IN_GAME_AUTH` tokent ad.** A token Workeres ellenőrzését (JWKS) még nem próbáltuk ki.

**A CrazyGames-alkalmazások nem tesztelhetők publikálatlan játékkal.**
- **Androidon kipróbáltuk:** a piszkozat Preview-ja nem nyitható meg a CrazyGames Android-alkalmazásában (2026-12-16).
- **A dokumentáció sem segít:** az [alkalmazásról szóló oldal](https://docs.crazygames.com/resources/crazygames-app/) nem ír előnézeti, QR-kódos vagy fejlesztői módról.
- **iOS-en nem próbáltuk,** de ugyanez várható.

Amit a dokumentáció alapján tudunk az alkalmazásokról:
- **A beágyazó oldal címe:** Androidon `https://app.crazygames.com`, iOS-en `capacitor://app.crazygames.com`.
- **A játék keretének saját címe az alkalmazásban is `*.crazygames.com` alatt van.** A [sitelock-leírás](../../docs/crazy-games/sdk/11-html5-sitelock.md) szerint a játék saját címét vizsgáló ellenőrzés az alkalmazásokban is működik.
- **Az alkalmazás felismerhető:** az SDK `applicationType` mezője Androidon `google_play_store`, iOS-en `apple_store`.

**Következtetés (nem mérés):** a három böngészős mérésben a WebSocket `Origin` fejléce mindig a játék keretének címe volt, sosem a beágyazóé. Ezért az alkalmazásokban is `https://<játéknév>.game-files.crazygames.com` várható, nem `capacitor://`.

**Teendő:**
- Élesítés előtt a CG QA-val vagy támogatással meg kell erősíttetni.
- Az éles Worker logolja és számolja az ismeretlen `Origin`-eket. Az alkalmazásbeli eltérés így az első valódi játékosoknál kiderül.
- Addig a hiányzó vagy ismeretlen `Origin` miatt ne zárjunk ki játékost: a CG-token a fő azonosítás.

## 7. Visszaélés elleni védelem (terv 6.3/D)

Mérés a telepített Workeren: [`scripts/abuse.mjs`](../study/cf-room-spike/scripts/abuse.mjs), eredmények: `study/cf-room-spike/results/abuse-*.json`. A költségek a fiók számlázási adataiból (GraphQL, percenként) származnak.

### 7.1 Ami a próbába bekerült

| Védelem | Hol | Beállítás |
|---|---|---|
| `Origin`-engedélylista | Worker | `https://*.game-files.crazygames.com`, a Worker saját oldala, és fejlesztéshez `localhost`. Idegen `Origin` → 403. Hiányzó `Origin` (nem böngészős kliens) → átengedi. |
| Kapcsolatszám-korlát IP-címenként | Worker, Rate Limiting binding | 30 új kapcsolat/perc (`CONNECT_LIMIT`). Közelítő, lásd lent. |
| Üzenetkorlát kapcsolatonként | szobai DO | 20 üzenet/mp, minden típusra |
| Parancskorlát kapcsolatonként | szobai DO | 10 parancs egyszerre, utána 1/mp |
| Parancskorlát szobánként | szobai DO | 120 parancs egyszerre, utána 2/mp |
| Bontás | szobai DO | 40 eldobott üzenet után a szerver bontja a kapcsolatot (4008) |
| Méretkorlát, szobalétszám | szobai DO | 1024 karakteres parancs; 9. belépő → `room-full` |

Egy valódi 8 fős szoba kb. 5 parancsot küld percenként (3.3), így a korlátok a játékost nem érintik.

### 7.2 Mérés: védelem nélkül és védelemmel

| Támadás | Védelem nélkül | Védelemmel |
|---|---|---|
| Idegen `Origin` (`https://evil.example`) | csatlakozott | **elutasítva** (403) |
| CG `Origin` / nincs `Origin` | csatlakozott / csatlakozott | csatlakozott / csatlakozott |
| Túl hosszú parancs | – | `cmd-too-long`, nem került a naplóba |
| 9. belépő | `room-full` | `room-full` |
| Üzenetáradat: 1 kapcsolat, 200 üzenet/mp, 10 mp | 2000 elküldve, **240 írt sor**, a kapcsolat nyitva maradt | 50 elküldve, **10 írt sor**, a szerver 1,8 mp után bontott (4008) |
| Kapcsolatáradat: 100 új kapcsolat (= 100 új szoba) 2,5 mp alatt | 100/100 átjutott | 1. löket: 67/100; 5 mp-cel később: 17/100 |
| Újracsatlakozó ciklus: 20 rövid kapcsolat, mindegyik új szobába, 15 parancs | 200 írt sor | 200 írt sor (nem véd ellene) |

A fiók számlázási adatai a két teljes futásra (percenként összesítve):
- **Védelem nélkül:** kb. 2 230 DO-kérés és 1 400 írt sor. Ebből az áradat 240 sor, a 100 új szoba a többi.
- **Védelemmel:** kb. 180 DO-kérés és 700 írt sor. Ennek nagy része a 61 átjutott új szoba.

**Egy új szoba önmagában is költ.** Kb. 3 sort ír (indulási idő, sebesség, hely). Az utolsó kilépő után 5 perccel törlődik, és a törlés is írt sornak számít. Ehhez jön kb. 0,3 GB-s futásidő.

### 7.3 Ami megmaradt, és mit jelent

1. **Az IP-címenkénti kapcsolatkorlát közelítő.**
   - A Rate Limiting binding helyszínenként és példányonként számol, és késve hangolja össze a számlálókat.
   - Egy hirtelen löketben a beállított korlát kb. kétszerese is átjut. Egy diagnosztikai mérésben ugyanarra a kulcsra két egymás utáni kérés is 61-et engedett át 100-ból.
2. **IP-címenkénti parancskorlát a szobák között nem oldható meg a bindinggel.**
   - Kipróbáltuk: minden szoba külön objektum, ezért a 20 szobába szórt 200 parancsból egyet sem fogott meg.
   - A dokumentáció szerint pontos, globális korláthoz DO kell.
3. **Ami ebből következik:**
   - egy IP-cím a szobák rotálásával percenként kb. 300–600 sort írhat (30–60 kapcsolat × 10 parancs);
   - ez a napi 100 000-es ingyenes keretet kb. 3–5 óra alatt elfogyaszthatja;
   - utána a fiók összes Workere hibát ad.

**Javaslat, fontossági sorrendben:**
1. **Fizetős csomag (5 USD/hó).** Itt a támadás pénzbe kerül, de nem okoz leállást: 1 millió írt sor 1 USD, egy egész napos, egy IP-címről jövő támadás kb. 0,5–1 USD. Az ingyenes csomagon ugyanez leállást jelent.
2. **CrazyGames-token kötelezővé tétele** a szoba létrehozásához és a parancsokhoz.
   - Ezzel a felhasználó a korlát kulcsa, nem az IP-cím.
   - A felhasználónkénti pontos korlátot egy felhasználónkénti „költségkeret” DO adja. Ezt a Worker csatlakozáskor egyszer kérdezi meg, nem parancsonként, így nem duplázza a kérésszámot.
3. **WAF rate limiting szabály a Worker előtt:**
   - ehhez saját domain kell, `workers.dev` címen nem működik;
   - az ingyenes csomagban 1 szabály jár;
   - ez a kapcsolatáradatot már a Worker előtt megfogja, így Worker-kérés sem fogy.
4. **Kötegelt naplóírás (4.2).** Kevesebb írt sor jut egy parancsra, így a támadás is kevesebbet ér el.
