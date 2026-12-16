# Study: Cloudflare room spike (Worker + Durable Object)

> **2026-12-16: a telepített `tg-cf-room-spike` Worker törölve** (a Durable Object adataival együtt). A végleges backend a `turning-green` Worker (`game/server/`). A próba és a bot-játékok újra futtathatók egy friss `npm run deploy` után.

A [Cloudflare-alternatíva terv](../../plans/done/crazygames-cloudflare-alternative.md) 6.3-as próbájának **első, primitív MVP-je**. Azt validálja, hogy a Firebase Realtime Database szobái helyett egy Worker és szobánként egy Durable Object (hibernáló WebSockettel, SQLite-tárral) elvégzi-e a feladatot.

A játék szimulációját még **nem** köti be (az a 6.3/C második lépése): a parancsok itt álparancsok (`build` egy véletlen mezőre), a „napló-hash” pedig a sorrendbe rakott napló FNV-hash-e.

## Mit tud

| A terv pontja | Mit csinál az MVP |
|---|---|
| 3. Felépítés | `/ws?room=KÓD` → Worker → `Room` Durable Object a szobakódhoz (`idFromName`). |
| 2. Hibernáció | `ctx.acceptWebSocket` (hibernációs API), a `ping`/`pong` keepalive-ot a futtatókörnyezet válaszolja meg, az objektum felébresztése nélkül. |
| 6.3/A Késleltetés | Kliens ↔ DO ping (p50/p95), kliens → DO → másik kliens („bounce”, a teljes út fele), a Worker és a DO colo-ja, `locationHint` választó új szobához. |
| 6.3/C Sorrend | A DO osztja ki a sorszámot (`seq`) és a tickeket (100 ms-os szobaóra, K = 10 tick = 1 mp), SQLite-ba ír, mindenkinek továbbküldi. Az új belépő megkapja a teljes naplót. A „Tartalék a tickig” mutatja, mennyivel a tick előtt érkezett a parancs. |
| 3. Szabályok | A szerző mindig a kapcsolat saját uid-ja (a kliens nem írhat más nevében); legfeljebb 8 tag; 1024 karakteres parancs; 20 üzenet/mp kapcsolatonként. |
| 3. Üres szoba | Az utolsó kilépő után 5 percig vár: ha addig valaki visszajön (közös Wi-Fi-kiesés, oldalfrissítés), a játék folytatódik. Utána egy alarm törli a szobát és a naplót (`deleteAll`). |
| 6.3/B, D Origin | A Worker minden kapcsolódáskor logolja az `Origin`-t; az `ALLOWED_ORIGINS` környezeti változóval (vesszővel elválasztott lista) a többit elutasítja. |

**Szándékosan kimaradt** (következő kör): CG-token-ellenőrzés, Lobby DO (szobalista), kirúgás, szavazások, ellenőrzőpontok, chat, a napló kötegelt írása (most parancsonként egy SQL-sor: ez a 6.1 „írt sorok” keretét fogyasztja), a `LedgerDriver` és a valódi szimuláció.

## Felépítés

```
cloudflare.config.ts  típusos Cloudflare-konfig (cf 1.x; nincs wrangler.jsonc)
vite.config.js        Vite + @cloudflare/vite-plugin: a dev szerver a Workert és a DO-t is futtatja
worker/index.js       Worker (fetch) + Room Durable Object
index.html, src/      kliens: csatlakozás, mérések, parancsnapló
```

A DO osztály a `cloudflare.config.ts` `exports` részében kap SQLite-tárat; a Worker a `ctx.exports.Room` névtéren éri el (nincs külön binding és migrációs lista).

## Futtatás

```
npm install
npm run dev          # http://localhost:5191, a Worker és a DO helyben (workerd)
```

Két böngészőlapon ugyanazzal a szobakóddal (a meghívó linkkel) csatlakozva a két lap **napló-hash-e azonos**, és mindkettő ugyanazokat a `seq`/`tick` párokat mutatja.

Élesben (ingyenes Cloudflare-fiók, a 6.3/A méréshez):

```
npx cf auth login    # böngészős belépés, írási joggal
npm run deploy       # cf deploy → https://tg-cf-room-spike.<fiók>.workers.dev
npm run tail         # élő log (Origin, colo)
```

A `cf` Node ≥ 24.22-t kér (régebbin figyelmeztet). Ha az npm letiltja a csomagok telepítőszkriptjeit (`allow-scripts` figyelmeztetés), a `workerd` nem indul (`spawn UNKNOWN`): `npm approve-scripts workerd` és `npm rebuild workerd`.

### Windows: Smart App Control

A Windows **Smart App Control** (Intelligens alkalmazásvezérlés) letiltja a Cloudflare helyi futtatókörnyezetét (`workerd.exe`, CodeIntegrity 3077-es esemény), és a `vite dev`, a `vite build` és a `cf deploy` is `spawn UNKNOWN` hibával áll le. Kikapcsolt Smart App Controllal Windowson is fut (ellenőrizve). Ha bekapcsolva kell maradnia, a study **WSL-ben** fut:

1. Linuxos Node.js a WSL-ben (pl. a nodejs.org `linux-x64` tarballja a `~/.local/node` mappába, a `PATH`-ra téve).
2. A study átmásolása a WSL saját fájlrendszerébe, `node_modules` nélkül (a Windowsos `node_modules` Windowsos binárisokat tartalmaz), pl. `tar --exclude=node_modules -cf - . | (cd ~/cf-room-spike && tar xf -)`.
3. Ott `npm install`, `npm approve-scripts workerd`, `npm rebuild workerd`.
4. `npm run dev` (a WSL a `localhost:5191`-et a Windows felé is kiadja), `npx cf auth login --no-browser`, `npm run deploy`.

## Botjáték (valódi szimulációval)

```
npm run bots -- --server wss://tg-cf-room-spike.<fiók>.workers.dev --players 5 --minutes 30 --speed 5
npm run bots -- --server ws://localhost:5191 --minutes 2 --speed 10     # helyben, npm run dev mellett
```

A `scripts/botGame.mjs` N botot léptet be egy szobába. Mindegyik a **játék saját szimulációját** futtatja (`game/src/sim`, másolás nélkül), amelyet csak a szobától kapott parancsnapló hajt, és a `game/scripts/detBot.js` döntéseivel játszik a saját nézetén: `sellAll`, `unlock`, `build` az otthona körül, `setOff`, `setReserve`. Ezek a játék valódi parancsai, a valódi szabályokkal (amit a szimuláció elutasít, az mindenhol ugyanúgy elutasítódik). A szoba sebessége (`--speed` 1/2/5/10) a játék gyorsítását követi; a K, mint a játékban, kb. 1 valós másodperc (`timeline.js` `delayTicks`).

Ellenőriz és mér:
- minden játéknap végén mind az N bot state-hash-e egyezik;
- a végén egy **később belépő megfigyelő** a teljes naplót megkapja, a seedből visszajátssza, és ugyanarra a hash-re jut; a napló offline visszajátszása is;
- késve érkezett parancs (a tickje után) és „stale” bejegyzés (amelyhez a játékban újraindítás kellene) nincs;
- bejövő üzenet/perc, írt SQL-sor valós óránként és játéknaponként, kliens ↔ DO RTT, tartalék a tickig.

Az eredmény a `results/bot-game-<szoba>.json` fájlba kerül.

## Eredmények

**2026-12-16, éles deploy** (`https://tg-cf-room-spike.<fiók>.workers.dev`, ingyenes csomag), két Node-kliens Magyarországról, friss szobában:

| Mérés | Érték |
|---|---|
| Worker colo / DO colo | VIE / VIE (egy másik szobánál VIE / FRA) |
| Első kapcsolódás (új szoba, a DO létrehozásával) | 451 ms |
| Kliens ↔ DO oda-vissza | p50 23 ms, p95 25 ms (n = 40) |
| Kliens → DO → másik kliens (egyirányú) | p50 21 ms, p95 22 ms (n = 40) |

Funkcionális ellenőrzés (helyben és élesben is): a két kliens és az utólag belépő naplója azonos, a `seq` szigorúan nő, a kliens nem írhat más nevében, a túl hosszú parancsot és a 20 üzenet/mp feletti forgalmat a DO elutasítja, a 9. belépő `4001 room full` kódot kap.

**Következtetés az első körre:** Európán belül a kliens → DO → kliens út kb. 20 ms, ami a K = 1 mp-es parancskésleltetés 2%-a. A 6.2/3-as kérdés (EU–US késleltetés, `locationHint`) és a CG-kompatibilitás (6.3/B) még mérésre vár.

**Megfigyelés:** a DO helyét megállapító `fetch('https://cloudflare.com/cdn-cgi/trace')` az első szobánál a 2 mp-es időkorlátig tartott (a log szerint a DO első kérése 2057 ms volt), a másodiknál nem. A szoba első kapcsolódását ez lassíthatja; a következő körben érdemes a helyet a kapcsolódás után, a háttérben megállapítani.

Az első deploy után néhány másodpercig a `/ws` 1042-es Cloudflare-hibát adott, utána magától rendbe jött.

### Hosszú botjáték: 8 szoba × 8 bot × 60 perc, Firebase-összevetéssel

```
node scripts/botGame.mjs --server wss://tg-cf-room-spike.<fiók>.workers.dev --players 8 --minutes 60 --speed 1 --seed 4243 --room R8Y1
node scripts/firebaseBotGame.mjs --players 8 --minutes 60 --speed 1 --seed 4243   # a game/ Firebase-emulátorai mellett
node scripts/summarize.mjs results/bot-game-R8Y*.json -- results/firebase-bot-game-*.json
```

A `scripts/firebaseBotGame.mjs` ugyanazokkal a bot-döntésekkel (`scripts/botBrain.mjs`) a játék valódi `LedgerDriver`-ét futtatja a helyi Firebase-emulátoron. Méri az írásokat, a le- és feltöltött bájtokat és a tárolt adatot.

Eredmény (2026-12-16):
- Mindkét backenden minden szoba végső hash-e egyezett.
- Cloudflare: 240/240 napi hash egyezett, késő parancs nem volt, oda-vissza idő p50 27 ms, p95 33 ms.
- Egy szobaóra a Cloudflare-en kb. 330 írt sort és 1 GB-s futásidőt jelent; a Firebase-en 4,4 MB letöltést.

Részletek és költség-összevetés: [`plans/done/cloudflare-vs-firebase-test-results.md`](../../plans/done/cloudflare-vs-firebase-test-results.md).

**Hosszú futásnál** a laptop legyen töltőn, és ne aludjon el. Egy korábbi futásnál a tápváltás újraindította a Wi-Fi-t. Azóta a botok újracsatlakoznak, és szükség esetén újraszinkronizálnak.

## CrazyGames-próba (terv 6.3/B)

A `cg-probe/` egy kb. 8 KB-os statikus oldal, amelyet a CrazyGames Developer Portalra kell feltölteni, és a Preview eszközben kell megnyitni. Lépésenként a következőket nézi meg:

1. Hol fut az oldal: a saját originje, a beágyazó oldalak (`ancestorOrigins`) és a referrer originje.
2. Betölt-e a CG SDK, mi a környezet (`crazygames`, `local` vagy `disabled`), és mi az `applicationType` (web, Android vagy iOS alkalmazás).
3. Van-e bejelentkezett felhasználó, és ad-e tokent az SDK. Ezekből csak az igen/nem válasz megy tovább: a név, az azonosító és a token nem.
4. HTTP-hívás a Workerhez (`/api/info`, CORS-szal).
5. WebSocket a Workerhez: a nyitás ideje, 10 ping oda-vissza ideje, és a hibernációs auto-response `ping` → `pong`.
6. Volt-e CSP-tiltás (`securitypolicyviolation`).

Az eredményt a próba elküldi a `/api/probe` végpontra. A Worker hozzáteszi azt, amit csak a szerver lát: a WebSocket és a HTTP-kérés `Origin`, `Referer` és `Sec-Fetch-Site` fejlécét. Ezeket a `ProbeLog` DO tárolja, a legutóbbi 500 bejegyzést.

```
PROBE_SERVER=https://tg-cf-room-spike.<fiók>.workers.dev npm run build:cg   # → dist-cg/
# a dist-cg/ két fájlját közvetlenül a CG feltöltőbe kell húzni (zip-et nem fogad el)
npm run dev:cg      # helyben: http://localhost:5192/?server=https://tg-cf-room-spike.<fiók>.workers.dev
curl https://tg-cf-room-spike.<fiók>.workers.dev/api/probes    # a beküldött eredmények
```

Helyi ellenőrzés (2026-12-16, Chrome, localhost):
- az SDK `local` módban futott;
- a HTTP-hívás 200-at adott;
- a WebSocket 506 ms alatt nyílt meg, az oda-vissza idő p50 29 ms volt (DO: FRA);
- az auto-pong megjött, CSP-tiltás nem volt;
- a szerver az `Origin`-t `http://localhost:5192`-ként látta.

## Visszaélés elleni védelem (terv 6.3/D)

```
node scripts/abuse.mjs --server wss://tg-cf-room-spike.<fiók>.workers.dev --label after      # minden eset
node scripts/abuse.mjs --server wss://... --label x --only flood,cycle                       # csak néhány
```

Esetek:
- idegen, CG-s és hiányzó `Origin`;
- túl hosszú parancs;
- 9. belépő;
- üzenetáradat;
- újracsatlakozó ciklus;
- kapcsolatáradat.

Az eredmény a `results/abuse-<label>.json` fájlba kerül. A védelem leírása és a mért hatás: [`plans/done/cloudflare-vs-firebase-test-results.md`, 7. fejezet](../../plans/done/cloudflare-vs-firebase-test-results.md#7-visszaélés-elleni-védelem-terv-63d).

**Botfuttatás:** a Worker IP-címenként percenként 30 új kapcsolatot enged (`CONNECT_LIMIT`). A 8 × 8 botos méréshez ennél jóval több kell, ezért ilyenkor magasabb értékkel kell deployolni:

```
CONNECT_LIMIT=1000 npx cf deploy
```
