# Alternatív terv: CrazyGames-backend Cloudflare Workers + Durable Objects alapon

> **Állapot:** ALTERNATÍVA, 2026-12-12, nincs jóváhagyva. **A Cloudflare lehetőségeinek még utána kell járni** (lásd 6.); amíg ez nincs meg, a [CrazyGames-terv](./crazygames-multiplayer-plan.md) Firebase-es változata az alapterv.
>
> **Sorrend:** ez a terv is a [reszponzív felület terve](./responsive-ui-plan.md) **után** következhet, mint a CrazyGames-terv minden része.
>
> Ez a dokumentum csak azt írja le, ami a [CrazyGames-terv](./crazygames-multiplayer-plan.md) 3. fejezetéhez (belépés, szabályok, adatbázis) képest másképp működik. A többi rész változatlan: SDK, szobamegosztás, meghívás, instant multiplayer, chat, mentések a Data modulban.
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
                       - üres szoba: időzítővel (alarm) törli magát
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

## 6. Amit ki kell deríteni, mielőtt döntünk (utánajárás)

1. **Ingyenes keret és árak:** a Durable Objects (SQLite-alapú) elérhetősége a Workers ingyenes csomagjában; napi kérés-, futásidő- és tárkeretek; a fizetős csomag ára (kb. havi 5 USD?). **Ellenőrizetlen, emlékezetből.**
2. **WebSocket-hibernáció:** mennyit számít egy órákig futó, de csendes szoba; percenként hány üzenet megy egy 8 fős játékban (parancsok, napi hash-ek, chat), és ez hogyan számít a keretbe.
3. **Késleltetés:** a Durable Object egy helyen fut (az első kapcsolódó közelében). Európa–Amerika vegyes szobában a parancsok 1 mp-es késleltetése elég-e.
4. **Tárkorlátok:** egy szoba ellenőrzőpontjai (naponta 10–20 KB, órákon át) beférnek-e egy Durable Object SQLite-tárába; az egy értékre vonatkozó méretkorlát.
5. **CG-kompatibilitás:** WebSocket a CG iframe-jéből a saját tartományunkra (CORS, origin-ellenőrzés a `*.crazygames.com` originokra); a CG-alkalmazás (iOS `capacitor://`) originja.
6. **Visszaélés elleni védelem:** az App Check helyett mi véd a nem a játékból jövő kapcsolatok ellen (origin-ellenőrzés, kapcsolat- és üzenetkorlát IP-nként, a Cloudflare saját eszközei).
7. **Munkaigény:** a `net/` réteg újraírása plusz a szerveroldal, a mostani becslés szerint 1–2 hét; ezt pontosítani kell egy próbával: egy szoba, két kliens, parancsnapló.

## 7. Döntési pont

A 6. pont után a projekt gazdája dönt:
- **A) Firebase marad** (a CG-terv alapváltozata), a token-cserélővel; ennek helye külön döntés: Cloudflare Worker, Vercel vagy Netlify Functions, Deno Deploy, vagy Cloud Functions.
- **B) Cloudflare Durable Objects** a CG-buildnek, és később esetleg a web-buildnek is (ez a terv).

**Elvetett lehetőség:** Nakama. Önálló Go-szerver PostgreSQL-lel; Workersen nem fut, csak VPS-en vagy fizetős felhőben. A tudásának nagy része (fiók, barátok, párosítás) a CG-n felesleges, és üzemeltetni kellene. Akkor érdemes újra elővenni, ha szerveroldali játéklogika, saját ranglista vagy párosítás kell.
