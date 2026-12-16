# Alternatív terv: CrazyGames-backend Cloudflare Workers + Durable Objects alapon

> **Állapot (2026-12-16): megvalósítva.** A próbák után a Cloudflare lett a CrazyGames-build backendje (Worker `turning-green`, a `main` deployja; [dual deploy](./dual-deploy-plan.md), [próbák eredménye](./cloudflare-vs-firebase-test-results.md)).
>
> Eredeti állapot: ALTERNATÍVA, 2026-12-12, nincs jóváhagyva. **A Cloudflare lehetőségeinek egy része dokumentáció alapján ismert, a 3., 5. és 7. pont próbát igényel** (lásd 6.); amíg ez nincs meg, a [CrazyGames-terv](../crazygames-multiplayer-plan.md) Firebase-es változata az alapterv.
>
> **Sorrend:** ez a terv is a [reszponzív felület terve](../responsive-ui-plan.md) **után** következhet, mint a CrazyGames-terv minden része.
>
> Ez a dokumentum csak azt írja le, ami a [CrazyGames-terv](../crazygames-multiplayer-plan.md) 3. fejezetéhez (belépés, szabályok, adatbázis) képest másképp működik. A többi rész változatlan: SDK, szobamegosztás, meghívás, instant multiplayer, chat, mentések a Data modulban.
>
> Munkaigény-jelölés: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több.

## 1. Az ötlet

A Firebase (Auth + Realtime Database) helyett a CG-build egy kis saját backendet kap a Cloudflare-en:
- egy **Worker** fogadja a kapcsolatokat és ellenőrzi a CG-tokent;
- **szobánként egy Durable Object** a saját beépített SQLite-tárával;
- egy **közös Durable Object** a szobalistának.

**Nincs külön valós idejű adatbázis, és nincs Firebase Auth.** A szimuláció ugyanúgy minden böngészőben fut, determinisztikusan, a mai parancsnaplóval.

## 2. Miért érdemes megvizsgálni

| | Firebase (alapterv) | Cloudflare (ez a terv) |
|---|---|---|
| CG-belépés | token-cserélő (külön szolgáltatás) → Firebase custom token → Firebase Auth | a Worker közvetlenül ellenőrzi a CG-tokent; nincs csere és nincs szolgáltatásfiók-kulcs |
| Firebase Auth megfelelősége (CG) | láthatatlan háttér, de magyarázni kell | nincs Firebase Auth, így nincs mit magyarázni |
| Jogosultság | `database.rules.json`: kb. 40 ismétlődő feltétel, hosszú `.validate`-láncok | közönséges JavaScript a szobaobjektumban, egységtesztelhető |
| Parancsok sorrendje | a kliens írja a tickjét; a késve írtat minden böngésző kihagyja | a szoba osztja ki a tickeket és a sorrendet |
| Korlátok | Spark: 100 egyidejű kapcsolat; ma legfeljebb 10 szoba | szobánként skálázódik (a keretek ellenőrizendők, 6.) |
| Szolgáltatók száma | Firebase + a token-cserélő helye | csak Cloudflare |

### 2.1 Miért jobb, és miben nem

**Amiben jobb lehet a Durable Object a Firebase RTDB-nél:**
- **Szabályok kódban.** A jogosultság nem a `database.rules.json` ismétlődő feltételeiben és hosszú `.validate`-láncaiban van, hanem közönséges JavaScriptben, egységtesztelhetően. A mai szabályokat csak a Firebase-emulátor tudja ellenőrizni.
- **Egy hely osztja a sorrendet.** Ma a kliens írja a saját tickjét, és a késve írtat minden böngésző kihagyja. A Durable Objectben a szoba osztja ki a tickeket és a sorrendet. A kiesés, a szavazások és az `ÚJ JÁTÉK EGYÜTT` döntése is a szobaobjektumba kerülhet, ami egyszerűbb a böngészőnként számolt döntésnél.
- **Egyszerűbb CG-belépés.** A Worker közvetlenül ellenőrzi a CG-tokent (JWKS, RS256). Firebase-nél token-cserélő kell, amely egy szolgáltatásfiók-kulccsal Firebase custom tokent állít elő; nincs Firebase Auth sem, amit a CG felé magyarázni kéne.
- **Skálázás.** A Spark csomag 100 egyidejű kapcsolata helyett (ma legfeljebb 10 szoba) szobánként skálázódik (a keretek ellenőrizendők, 6.).
- **Egy szolgáltató.** Csak Cloudflare, nincs Firebase plusz a token-cserélő helye.

**Amiben nem jobb (kockázatok):**
- **Két backend karbantartása.** A web-build (GitHub Pages) a Firebase-nél marad, hacsak az is át nem áll (lásd 4.).
- **Újraírás.** A `net/` réteg és a szerveroldal új (L, 1–2 hét becsléssel), míg a Firebase-es megoldás már működik és tesztelt.
- **Ismeretlenek.** A késleltetés (a Durable Object egy helyen fut), a CG-kompatibilitás (iOS) és a pontos költség még nincs lezárva (6.).
- **Írt SQL-sorok keret.** Az ingyenes csomagban ez a szűk pont, kötegelés nélkül (6.1).

**Következtetés:** nem az a kérdés, hogy a Durable Object általában jobb-e, hanem hogy megéri-e a CG-buildért egy második backendet építeni. Ezt a 6.3 próbája után lehet eldönteni (7.).

## 3. Felépítés

```text
böngésző ──WebSocket──► Worker  /ws?room=KÓD   (CG-token a kapcsolódáskor; vendég: token nélkül)
                           │  ellenőrzi a tokent (JWKS, RS256, gameId) → uid = cg:<userId> | guest:<véletlen>
                           ▼
                     Room Durable Object (szobakódonként egy)
                       SQLite: tagok, helyek, parancsnapló, szavazások, hash-ek, ellenőrzőpontok, chat
                       - üzenetek: join/leave/ready/kick, command, vote, hash, checkpoint, chat
                       - kiosztja a parancsok tickjét és sorrendjét, továbbküldi mindenkinek
                       - a lobby-szabályok (helyek, kirúgás, indítás) és a chat-korlátok kódban
                       - üres szoba: az utolsó kilépő után 5 perccel időzítővel (alarm) törli magát, addig vissza lehet jönni (döntés: 2026-12-16)
                     Lobby Durable Object (egy darab)
                       - nyilvános szobák listája, szobakód-foglalás, a szobák száma
```

- **Hitelesítés:** minden kapcsolódáskor friss CG-token (a CG előírása szerint minden induláskor). A név és az avatar a tokenből jön. A vendég `Vendég-XXXX` néven, ideiglenes azonosítóval kapcsolódik, tartós adat nélkül (CG-terv 3.3).
- **Az ellenőrzés helye:** amit ma a szabályok ellenőriznek, azt a szobaobjektum ellenőrzi:
  - csak tag írhat, csak a saját nevében;
  - kirúgott játékos nem léphet vissza;
  - legfeljebb 8 hely;
  - chat 200 karakter, 1 üzenet/mp, trágárságszűrő;
  - ellenőrzőpont legfeljebb 250 000 karakter, csak azzal a hash-sel, amelyre az író szavazott.
- **Kiesés, szavazások, `ÚJ JÁTÉK EGYÜTT`:** ugyanazok a szabályok, mint ma; a döntés helye a szobaobjektum lehet, ami egyszerűbb a mai, böngészőnként számolt döntésnél.

## 4. Ami a kliensben változik (L)

- A `net/` réteg a CG-buildben új megvalósítást kap ugyanazzal a felülettel: `rooms`, `chat`, `votes`, `checkpoints`, `connection`.
- A `session/LedgerDriver.js` és a szimuláció nem változik; a parancsnapló bejegyzései ugyanolyan alakúak maradnak.
- A web-build (GitHub Pages) a Firebase-es megvalósításnál marad. **Kockázat:** két backend két karbantartás. Hosszabb távon vagy a web-build is átáll a Cloudflare-re, ahol a Google ID-tokent a Worker ellenőrizné, vagy a CG-build marad a Firebase-nél.

## 5. Tesztek

- **Helyi futtatás:** `wrangler dev` (Miniflare), a mai emulátor helyett.
- A `nettest` és a `rulestest` megfelelője ugyanazokkal az esetekkel:
  - más nevében, a szobán kívülről és a múltba írt parancs;
  - helyek és kirúgás;
  - chat-korlát;
  - ellenőrzőpont-szabályok;
  - üres szoba törlése;
  - a szobák száma.
- A Worker CG-token-ellenőrzése az SDK helyi tesztértékeivel (`?token_response=user1|expired_token`), illetve a CG preview-ban.

## 6. Utánajárás: mit tudunk, mit nem, és hogyan próbáljuk ki

> **Állapot (2026-12-15):** az 1., 2., 4. és 6. pont a Cloudflare dokumentációja alapján lényegében igazolt, de az alábbi számokat egy kutatási összefoglalóból vettük át (részben blogokból), **nem a hivatalos oldalakról ellenőriztük egyenként**. A 3., 5. és 7. pontot nem lehet forrásból lezárni, ezekhez próba kell (6.3).

### 6.1 Ismert (dokumentáció alapján)

| # | Téma | Amit tudunk | Forrás (hivatalos) | Megjegyzés |
|---|---|---|---|---|
| 1 | Ingyenes csomag | A Durable Objects elérhető a Workers ingyenes csomagjában, de csak SQLite-tárral (ez megfelel a tervnek). | [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) | |
| 1 | Ingyenes keretek | Naponta 100 000 kérés, 13 000 GB-s futásidő, 5 millió olvasott és 100 000 írt SQL-sor, 5 GB SQL-tár. Nullázás 00:00 UTC-kor. Túllépésnél a műveletek hibával elbukhatnak. | DO pricing | **Szűk keret: az írt sorok** (lásd alább). |
| 1 | Fizetős csomag | Fix, legalább 5 USD/hó fiókonként (nem Workerenként). Felette: 0,15 USD/millió kérés; 12,50 USD/millió GB-s futásidő (havi 400 000 GB-s benne); 1 USD/millió írt sor; 0,20 USD/GB-hó tár. A „kb. 5 USD/hó” tehát stimmel. | DO pricing, [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) | Döntés előtt újra ellenőrizni. |
| 2 | Hibernáció | Hibernáló WebSocket (`ctx.acceptWebSocket`) esetén a tétlen objektum nem számláz futásidőt; hibernáció nélkül a socket teljes nyitvatartása alatt számláz. A csendes, órákig futó szoba így gyakorlatilag ingyen van. | DO pricing, WebSocket-doc | **Kötelező a hibernációs API.** |
| 2 | Üzenetek számlázása | A bejövő WebSocket-üzenetek 20:1 arányban számítanak kérésnek (100 üzenet = 5 kérés). A kimenő üzenet és a ping ingyenes; egy kapcsolat megnyitása egy kérés. | DO pricing | A parancsok szétküldése (kimenő) ingyenes. |
| 4 | Tárméret | Az SQLite-alapú DO objektumonként legfeljebb 10 GB; egy sor/string/BLOB legfeljebb 8 MB (kulcs + érték együtt is). A napi 10–20 KB-os ellenőrzőpont több nagyságrenddel alatta marad. | [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/) | A dokumentáció az ingyenes csomag objektumonkénti korlátját egy helyen 1 GB-nak, máshol 10 GB-nak írja; a tervnél nem számít. A régi 2 MB / 128 KiB határok a kulcs-érték tárra valók. |
| 6 | Sebességkorlát | A Workers Rate Limiting binding kulcs (pl. IP) szerint korlátoz, 10 vagy 60 mp-es ablakkal; helyszínenként számol és közelítő, a szigorú globális korláthoz DO kell. **Mérve:** löketben a korlát kb. kétszerese átjut, a szobák (DO-k) közötti korlátra nem alkalmas. | [Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) | |
| 6 | WAF | A WAF rate limiting szabályok a Worker előtt futnak, így a támadó forgalom nem költ Worker-kérést. Az ingyenes csomagban 1 szabály, 10 mp-es timeouttal. | Cloudflare WAF-doc | A szám változhat. |
| 6 | Üzenetszintű korlát | Parancs/mp kapcsolatonként a szobai DO-ban írandó meg; a CG-token és az `Origin` ellenőrzése a Workerben marad. | (tervezési döntés) | |

**Írt sorok: a valódi szűk keret.** A mérés szerint (lásd [a mérési eredményeket](./cloudflare-vs-firebase-test-results.md)) egy 8 fős szoba kb. 330 parancssort ír óránként, nem 4800-at. Hash-szavazással és ellenőrzőponttal együtt ez kb. 600 sor/óra. Így a napi 100 000 ingyenes írt sor kb. **165 szobaórára** elég naponta. Ez a keret fiókszintű, a fiók többi Workere is ebből fogyaszt. A 100 000 kérés/nap ezzel szemben bőven elég (óránként kb. 240 számlázott kérés). Teendő: a naplóbejegyzéseket kötegelni (egy sor = több parancs, vagy memóriában gyűjteni és tickenként írni), vagy a fizetős csomagot betervezni.

### 6.2 Ismeretlen / nem lezárt

| # | Kérdés | Mit gyanítunk (nem forrás!) | Mi hiányzik |
|---|---|---|---|
| 2 | Üzenetmennyiség | **Mérve** (8 szoba × 8 bot × 60 perc): kb. 5 parancs/perc szobánként, óránként kb. 320 parancs és 330 írt sor. A korábbi becslés 4800 volt. | Chat és valódi játékosok hatása. Részletek: [mérési eredmények](./cloudflare-vs-firebase-test-results.md). |
| 3 | Késleltetés | Egy EU–US út kb. 100–150 ms egyirányban, a szerveren át két szakasz; belefér az 1 mp-es (K) parancskésleltetésbe. A DO a first-use környékén jön létre, ezért a szoba létrehozójának régiója számít. | **Mérés** (6.3/A). Nincs forrásunk. |
| 5 | CG-kompatibilitás | **Böngészőben mérve** (Chrome, Edge, androidos Chrome): a kapcsolat átmegy, CSP-tiltás nincs, az `Origin` `https://<játéknév>.game-files.crazygames.com`, nem a beágyazó oldalé. A korábbi `capacitor://` feltevés az iframe-beágyazásra (`frame-ancestors`) vonatkozik, nem a WebSocket `Origin`-re. | Az Android- és iOS CG-alkalmazás: piszkozattal nem tesztelhető, a CG-vel megerősíttetni. Részletek: [mérési eredmények, 6. fejezet](./cloudflare-vs-firebase-test-results.md#6-crazygames-kompatibilitás-terv-63b). |
| 7 | Munkaigény | A `net/` réteg újraírása plusz szerveroldal: 1–2 hét. | **Időkeretes próba** (6.3/C) után pontosítható. |
| – | Hivatalos számok | **Ellenőrizve 2026-12-16-án** a hivatalos oldalakon: a 6.1 számai egyeznek (az 5 millió olvasott sor javítva). | A döntés napján újra. Pontosítások: [mérési eredmények, 4.3](./cloudflare-vs-firebase-test-results.md#43-fizetős-csomagok). |

### 6.3 Hogyan próbáljuk ki (egy kis próba, `study/cf-room-spike/`)

**Állapot:** a próba elkészült és telepítve van. Az A) pont 1–2. lépése és a C) pont 1., 2. és 4. lépése mérve, az eredmények és a Firebase-összevetés: [cloudflare-vs-firebase-test-results.md](./cloudflare-vs-firebase-test-results.md). A futtatás `wrangler dev` helyett a `cf` CLI-vel és a Vite-pluginnel megy.

A próba: egy Worker + egy Room Durable Object (hibernáló WebSocket), két kliens, a mai `LedgerDriver` parancsnaplójával. Futtatás helyben `wrangler dev` (Miniflare), éles méréshez egy ingyenes Cloudflare-fiók.

**A) Késleltetés (3. pont)**
1. Echo-szoba: a kliens `ping` üzenetet küld, a DO visszaküldi, a kliens méri az oda-vissza időt (p50, p95).
2. A Worker logolja a `request.cf.colo` értéket és a DO helyét; a `locationHint` (`weur`, `enam`, `wnam`, `apac`) beállításával a DO-t szándékosan rögzítjük.
3. Forgatókönyvek: a szoba létrehozója Európában, a másik kliens Amerikában (VPN vagy távoli gép); és fordítva.
4. Elfogadás: a kliens → DO → másik kliens út p95-e a K = 1 mp töredéke. A kapott értéket beírjuk ide.

**B) CG-kompatibilitás (5. pont)**

**Állapot:** a próba-build elkészült (`study/cf-room-spike/cg-probe/`, a leírás a README-ben), helyben ellenőrizve. A Worker már gyűjti az eredményeket (`/api/probe`, `/api/probes`). **Chrome-ban, Edge-ben (Windows) és androidos Chrome-ban mérve, átment:** a kapcsolat felépült, CSP-tiltás nem volt, az `Origin` `https://<játéknév>.game-files.crazygames.com` volt. Részletek: [mérési eredmények, 6. fejezet](./cloudflare-vs-firebase-test-results.md#6-crazygames-kompatibilitás-terv-63b). **A CG-alkalmazások piszkozattal nem tesztelhetők** (Androidon kipróbálva). A böngészős mérések alapján ott is a `game-files` origin várható; ezt élesítés előtt a CG-vel meg kell erősíttetni, addig az ismeretlen `Origin`-t csak logoljuk. Az EU–US késleltetést (A/3) egyelőre nem vizsgáljuk.
1. Próba-build feltöltése a CG fejlesztői portálra (preview/QA), amely a Workerhez csatlakozik; a Worker logolja az `Origin` értékét.
2. Teszt: Chrome, Edge, Android, majd iOS-alkalmazás (`capacitor://`, valódi eszköz vagy a CG segítsége).
3. A [`docs/crazy-games/sdk/12-html5-common-fixes.md`](../../docs/crazy-games/sdk/12-html5-common-fixes.md) és a sitelock-doc átnézése külső hívásokról és CSP-ről.
4. Elfogadás: a WebSocket mindhárom környezetből felépül, az engedett `Origin`-ek listája kész, a hiányzó `Origin` kezelése eldöntve.

**C) Működés és munkaigény (7. pont, és a 2. pont mérése)**
1. A szoba két klienssel a parancsnaplót osztja ki (tick és sorrend a DO-ban), a szimuláció változatlan.
2. Elfogadás: két böngésző azonos napi hash-t ad, egy késve érkező parancs után is; a napló SQLite-ba megy kötegelve.
3. A `nettest` és `rulestest` legfontosabb eseteinek átvitele `wrangler dev` alá (más nevében írás, hely- és kirúgás-szabályok, chat-korlát, ellenőrzőpont-szabályok, üres szoba törlése).
4. Mérés: bejövő üzenet/perc és írt sor/óra a valódi botos naplóból; ebből a kvóta számolása újra.
5. A próbára fordított valós idő alapján az 1–2 hetes becslés pontosítása.

**D) Visszaélés elleni védelem (6. pont)**

**Állapot (2026-12-16):** az 1. pont kész és mérve:
- `Origin`-lista, kapcsolatkorlát IP-címenként, parancs- és üzenetkorlát kapcsolatonként és szobánként, bontás áradatnál;
- a mért hatás: egy üzenetáradat 240 helyett 10 írt sort ér el, utána a szerver bont.

Nyitott rés: a szobák rotálásával egy IP-cím továbbra is a napi ingyenes sorkeret nagy részét elfogyaszthatja. A WAF-szabályhoz (2. pont) saját domain kell. Részletek és javaslat: [mérési eredmények, 7. fejezet](./cloudflare-vs-firebase-test-results.md#7-visszaélés-elleni-védelem-terv-63d).
1. `Origin`-ellenőrzés a Workerben; kapcsolat- és üzenetkorlát a szobai DO-ban.
2. Ellenőrzés: a korlát valóban lecsap túl sok üzenetre; egy WAF rate limiting szabály a Worker előtt.

## 7. Döntési pont

A 6. pont után a projekt gazdája dönt:
- **A) Firebase marad** (a CG-terv alapváltozata), a token-cserélővel; ennek helye külön döntés: Cloudflare Worker, Vercel vagy Netlify Functions, Deno Deploy, vagy Cloud Functions.
- **B) Cloudflare Durable Objects** a CG-buildnek, és később esetleg a web-buildnek is (ez a terv).

**Elvetett lehetőség:** Nakama. Önálló Go-szerver PostgreSQL-lel; Workersen nem fut, csak VPS-en vagy fizetős felhőben. A tudásának nagy része (fiók, barátok, párosítás) a CG-n felesleges, és üzemeltetni kellene. Akkor érdemes újra elővenni, ha szerveroldali játéklogika, saját ranglista vagy párosítás kell.
