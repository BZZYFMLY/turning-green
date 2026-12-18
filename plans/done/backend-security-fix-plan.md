# Terv: a Cloudflare-backend biztonsági hibáinak javítása

> **Állapot:** jóváhagyva és megvalósítva, 2026-12-18 (a `develop` ágon; a `main` telepítése és a Firebase-szabályok telepítése a projekt gazdájának teendője). A Cloudflare-szerver (`game/server/`) biztonsági áttekintése alapján. Az 1. hiba az élő szervert (`main`) is érinti, ezért elsőként javítandó és telepítendő.
>
> **Megvalósítás (2026-12-18):**
> - 1. és 8.: `1b42e03`.
> - 2.: `4df974b`. Eltérés a tervtől: a darabszám-korlát `logAt/{uid} = { tick, id }`: egy bejegyzés egy írás, tickenként egy parancs. A tick legfeljebb 1200-zal járhat a szoba 1× órája előtt. A Cloudflare-adat 40 MB-os felső korlátot kapott (`quota`).
> - 3.: `f80ff7e`.
> - 4.: `e94c5e0`.
> - 5.: `7f6af4e`. A `friends`, `cgFriends` és `blocks` írásakor minden követést újraellenőriz, más írásnál az érintetteket, és 30 mp-enként mindet.
> - 6.: `990e09c`.
> - 7.: `9c3dcdf`; a címenkénti kapcsolatkorlát 8 helyett 16 (2026-12-18). A helyi dev szerveren a korlátok lazák (a tesztek sok kapcsolatot nyitnak), és környezeti változóval állíthatók (`CONNS_PER_IP`, `GUESTS_PER_HOUR`, `CONNECT_LIMIT`).
> - 9.: `87e2412`.
> - 10.: `7c50fea`, majd visszavonva (2026-12-18, a projekt gazdájának döntése): a `localhost` élesben is engedett, hogy a CrazyGames-csomag helyről tesztelhető legyen.
>
> **Tesztek:** `npm run servertest` (offline, a szabálymotor és a JWKS), `nettest:cf` (nyers WebSocket-támadások, token, onDisconnect, követés), `rulestest` és `nettest` (Firebase-emulátor, a napló szabályai).
>
> **Közzététel:** a tároló nyilvános. Ez a terv szándékosan nem tartalmaz kész támadó üzenetet; a támadó tesztek a javítással együtt kerülnek a tárolóba. A tervet a javítás telepítése előtt ne pusholjuk (a `develop` push is nyilvános).
>
> Munkaigény: **S** ≤ 1 nap · **M** 2–4 nap.

## Összefoglaló

| # | Hiba | Súlyosság | Firebase-t érinti? | Munka |
|---|---|---|---|---|
| 1 | Prototype pollution az útvonalakon és a kulcsokon: teljes olvasási és írási jog | kritikus | **nem** | S |
| 2 | Korlátlan méretű és számú naplóbejegyzés (`rooms/$room/log`) | magas | **igen** (költség, letöltés) | S |
| 3 | Minden írás lemásolja az egész adatfát | magas | nem | M |
| 4 | Korlátlan számú onDisconnect-művelet kapcsolatonként | magas | nem | S |
| 5 | Az olvasási jogot feliratkozás után nem ellenőrzi újra | közepes | nem | S |
| 6 | A tokenek az URL-ben (naplókba kerülnek) | közepes | nem | S |
| 7 | Laza terheléskorlát egy címre és az egyetlen objektumra | közepes | részben (költség) | S |
| 8 | Elkapatlan kivétel a fura útvonalakon (`constructor`, `toString`) | alacsony | nem | S (az 1-gyel) |
| 9 | Ismeretlen `kid` esetén a JWKS nem frissül | alacsony | nem | S |
| 10 | `http://localhost:*` origin élesben | alacsony | nem | S |

## A Firebase-változat érintettsége

- A Firebase a `database.rules.json`-t a saját szerverén értékeli ki, a `game/server/` kód ott nem fut. Ezért az **1., 3., 4., 5., 6., 8., 9. és 10. hiba csak a Cloudflare-szervert** érinti. A Firebase kezeli a kulcsneveket (a `.`, `#`, `$`, `[`, `]`, `/` tiltott), visszavonja a figyelést, ha az olvasási jog megszűnik, és saját korlátai vannak az onDisconnect-műveletekre.
- A **2. hiba a szabályfájlban van**, így a Firebase-t is érinti: egy elindított szoba két játékosa korlátlan mennyiségű adatot írhat a naplóba. A Firebase ettől nem omlik össze, de nő a tárhely és a letöltött adat (költség, a Spark-csomag korlátai), és a szobába belépő vagy néző kliensek az egész naplót letöltik. A javítás (2.) egy szabálymódosítás, egyszerre védi mindkét backendet.
- A **7. hiba** Firebase-oldali megfelelője a költség: a Firebase is enged sok vendégfiókot (anonim belépés), de a terhelést ő viseli, a szolgáltatás nem áll le.

## 1. Prototype pollution (kritikus)

**Hiba.** A kliens útvonalait (`splitPath`) és az írt értékek kulcsait a szerver nem szűri. A `checkWrite` a szabályok ellenőrzése *előtt* lefuttatja a `setAt`-ot az új fán; egy `__proto__` útvonaldarabnál a `setAt` a JavaScript közös `Object.prototype`-jába ír. A szabályfa csomópontjai közönséges objektumok, a `rulePath` és az `evaluate` örökölt mezőket is lát (`node.children[seg]`, `n.read`, `in`), így a beírt érték minden saját szabály nélküli csomópontra érvényessé válik: bármely bejelentkezett játékos (vendég is) olvashatja, írhatja és törölheti a teljes adatbázist (mentések, profilok, szobák). Helyben, a `rules.js`-szel bizonyítva. Az objektum egyetlen példány (`World`), így a hatás mindenkire kiterjed az újraindulásig. Rokon hiba: egy érték `__proto__` kulcsát a `normalize` nem tárolja, hanem az objektum prototípusát állítja át; a szabályok (`getAt`, `hasChildren`) ezt is látják, a `.validate` nem.

**Javítás.**
- `tree.js`: `validKey(seg)`: nem üres, legfeljebb 768 bájt, nincs benne `. # $ [ ] /` és vezérlőkarakter (0–31, 127), és nem `__proto__`, `constructor`, `prototype`. A `splitPath` szigorú változata (`parsePath`) hibát ad érvénytelen darabra; a `normalize` hibát ad érvénytelen kulcsra (a `.sv` helyőrzőt a `resolveServerValues` előtte feloldja).
- `world.js`: minden `get`, `on`, `w`, `od` üzenet útvonalát és értékét ellenőrzi, rossznál `invalid_path` / `invalid_key` hibával válaszol, a fához nem nyúl.
- `tree.js`, `rules.js`: csak saját mezők: `Object.hasOwn` a `getAt`-ban, a `rulePath`-ban (`children`), az `evaluate` `prop` ágában és a `hasChild`/`hasChildren`-ben; a szabályfa és az adatfa csomópontjai `Object.create(null)` (a `setAt`, a `normalize` és a `compileRules` így hozza létre őket).
- Védővonal: a `checkWrite` előtt és után `Object.prototype` ellenőrzése a tesztekben.

**Teszt.** `scripts/rtdbRulesTest.mjs`: `__proto__`, `constructor`, `prototype` útvonalban és értékkulcsban: elutasítva, és utána egy idegen mentés olvasása és törlése továbbra is tiltott; `Object.prototype` érintetlen. `nettest:cf`: ugyanez WebSocketen.

## 2. Korlátlan napló (magas, Firebase is)

**Hiba.** A `rooms/$room/log/$entry/cmd` alatt csak a `type` ellenőrzött; a többi mező mérete nincs korlátozva, a bejegyzések száma sem. Két vendég elindított szobájában másodpercenként sok száz kB írható. A Cloudflare-szerver a teljes fát memóriában tartja (a Durable Object kb. 128 MB) és SQLite-ba menti: a memória elfogy, és újraindításkor a konstruktor újra betölti a fát, így a szerver tartósan összeomlik.

**Javítás** (`database.rules.json`, mindkét backend):
- a `cmd` mezői: a parancsok sémája (`src/sim/commands.js`) szerint felsorolva, `$other: false`, a szövegek hossza korlátozva, a szám mezők számok;
- a bejegyzés kulcsa a `push()` formája, legfeljebb 20 karakter;
- darabszám: egy játékos legfeljebb N bejegyzést írhat egy tickre (például `logAt/$uid` a `chatAt` mintájára: `{ tick, n }`), vagy a bejegyzés `tick`-je nem lehet a szerveridő szerinti ticknél több mint 1200-zal előrébb (mint a `checkpoints` szabálya);
- Cloudflare: a fa teljes méretére felső korlát (például 64 MB szerializálva, közelítő számlálóval), fölötte az írás `quota` hibát kap.

**Teszt.** `rulestest`: túl nagy `cmd`, ismeretlen mező, túl sok bejegyzés: elutasítva; a valódi parancsok (`netTest`) átmennek.

## 3. Írásonként a teljes fa másolása (magas)

**Hiba.** A `checkWrite` minden íráskor `cloneTree(tree)`-t hív (`JSON.stringify` + `JSON.parse` az egész adatbázisra): egy írás ideje az adatbázis méretével nő, kevés üzenet is lefoglalja az egyetlen objektum processzorát.

**Javítás.** Copy-on-write: a `checkWrite` csak a változó útvonalak menti csomópontokat másolja le (sekélyen), a többi közös marad. A `normalize(next)` csak az érintett részfákon fut. A szabályok `data` és `newData` pillanatképe ugyanígy működik.

**Teszt.** A meglévő szabálytesztek változatlanul átmennek; mérés: 50 MB-os fán egy írás ideje 1 ms alatt marad.

## 4. Korlátlan onDisconnect (magas)

**Hiba.** Kapcsolatonként bármennyi `disconnect_ops` sor rögzíthető (egyenként legfeljebb 300 kB), és a kapcsolat végén vagy újraindításkor mind lefut írásként.

**Javítás.** Kapcsolatonként legfeljebb 32 művelet, értékenként legfeljebb 16 kB (a játék a jelenlétre és a slotra használja, ennyi bőven elég); fölötte `too-many-ops` hiba. A rögzítéskor az útvonal érvényessége (1.) is ellenőrzött.

**Teszt.** `nettest:cf`: a 33. művelet elutasítva.

## 5. Az olvasási jog újraellenőrzése (közepes)

**Hiba.** Az `on` csak feliratkozáskor ellenőrzi a jogot; a változó feltételű olvasásoknál (például `profiles/$uid`: a barátok olvashatják) a törölt vagy letiltott barát továbbra is megkapja a változásokat. A Firebase ilyenkor visszavonja a figyelést.

**Javítás.** A `notify` minden értesítés előtt újra lefuttatja a `canRead`-et az adott feliratkozásra; ha már nem olvasható, `{ t: 'x', id, error: 'permission_denied' }` és a feliratkozás törlődik (a kliens `database.js` ezt már kezeli a cancel-callbackkel).

**Teszt.** `nettest:cf`: barát törlése után a profil figyelése megszűnik.

## 6. Tokenek az URL-ben (közepes)

**Hiba.** A `/db?token=` és az `/api/whoami?token=` a tokent az URL-ben viszi; a Workers naplózása (`observability`) az URL-t rögzíti. A vendégtoken egy évig érvényes és nem vonható vissza.

**Javítás.** A WebSocket a tokent az első üzenetben küldi (`{ t: 'auth', token }`, a szerver addig mást nem fogad, 5 s után bont); a `whoami` POST kérés JSON-törzzsel. Egy átmeneti időre a régi forma is megmarad, amíg a CrazyGames-csomag frissül. A vendégtoken érvényessége 90 nap, a kliens a lejárat előtt megújítja (`/api/guest/renew`).

## 7. Terheléskorlát (közepes)

**Javítás.** Egy címről legfeljebb 8 egyidejű kapcsolat (a `World` számolja a `CF-Connecting-IP` szerint, a worker továbbadja); a `CONNECT_LIMITER` percenként 20 új kapcsolat; az objektum egészére közös üzenetkorlát, fölötte a legtöbbet küldő kapcsolatok kapnak elutasítást. Vendégfiók: címenként óránként legfeljebb 10.

## 8–10. Kisebb javítások (alacsony)

- **8.** A `message` és a `runDisconnect` törzse `try`/`catch`-ben; hibánál `internal` válasz, a kapcsolat él tovább, a konstruktor nem száll el.
- **9.** Ismeretlen `kid` esetén a JWKS egyszer újratöltődik (legfeljebb percenként egyszer).
- **10.** Az `ALLOWED_ORIGINS` alapértéke élesben csak a CrazyGames-keret; a `localhost` csak a helyi fejlesztői szerveren (`CF_SERVE_GAME`).

## Sorrend és telepítés

1. **1. és 8.** (egy commit, a támadó tesztekkel) → `rulestest`, `nettest:cf`, `nettest` → telepítés a `main`-re a projekt gazdája indításával, amilyen gyorsan lehet.
2. **2.** (szabály, mindkét backend) → `rulestest`, `nettest`, `nettest:cf`, a Firebase-szabályok telepítése.
3. **3. és 4.**, majd **5.**
4. **6., 7., 9., 10.**, a CrazyGames-csomag frissítésével együtt.
5. A terv a `plans/done/` mappába kerül, a `spec/multiplayer.md` és a `plans/dual-deploy-plan.md` megkapja a változásokat (útvonal- és kulcsszabályok, korlátok).
