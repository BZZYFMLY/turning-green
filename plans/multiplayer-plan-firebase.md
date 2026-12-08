# Multiplayer terv – B változat: Colyseus + Firebase

> **Állapot:** alternatív terv, 2026-12-08 (1. változat), nincs jóváhagyva. Az alapterv ([`multiplayer-plan.md`](./multiplayer-plan.md), A változat: Colyseus + Supabase) **backend-választását** cseréli le Firebase-re. Ami ott le van írva és itt nem, az **változatlanul érvényes**, és nincs itt megismételve:
>
> - célok és hatókör (1.), kiindulópont (2.);
> - **játékszabályok** (4.): saját CO₂ játékosonként, kiesés, szavazás a folytatásról, rangsor a pillanatnyi pénz szerint;
> - szinkronizáció (5.): parancsréteg, többjátékos `GameState`, parancs + hash + pillanatkép, csalás elleni alapok;
> - szobák (6.3), chat szabályai (6.4), új képernyők (6.5).
>
> Ez a dokumentum csak azt írja le, **ami a Firebase miatt másképp működik**. Munkaigény-jelölés: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több. A Firebase árai, keretei és API-ja a megvalósítás előtt ellenőrizendők; a terv nem tartalmaz lekérdezett adatot.

## 1. Mi változik az A változathoz képest

| Téma | A: Colyseus + Supabase | B: Colyseus + Firebase |
|---|---|---|
| Belépés | Supabase Auth (Google) | **Firebase Auth, csak Google** (jóváhagyva, 2026-12-08) |
| Közösségi adatok | Postgres táblák, sorszintű jogosultság | **Firestore** gyűjtemények, **Security Rules** |
| Online állapot | Supabase Realtime presence | **Realtime Database** `onDisconnect` mintával |
| Megbízható műveletek (barátság elfogadása, meghívó, mentés) | adatbázis-függvények / RLS | a **Colyseus szerver** végzi a `firebase-admin` csomaggal (Cloud Functions nélkül) |
| Játék, szobák, szobachat | Colyseus | **Colyseus** (változatlan) |
| Adatmodell | relációs, összekapcsolható táblák | dokumentum-alapú, **ismételt (denormalizált) adatokkal** |

Ami nem változik: a szimuláció egyetlen példánya a Colyseus szerveren fut, a Firebase **nem** szinkronizál játékállapotot, és az egyjátékos mód továbbra is szerver nélkül, a GitHub Pagesről működik.

## 2. Architektúra

```
 Böngésző (GitHub Pages)                    Colyseus szerver (Node)          Firebase
 ┌───────────────────────────┐    WSS     ┌──────────────────────────┐    ┌──────────────────────────┐
 │ Phaser UI + Three.js      │◄──────────►│ Szobák: Simulation, tick │    │ Auth (csak Google)       │
 │ GameSession + NetDriver   │  (ID token │ parancsellenőrzés        │    │                          │
 │                           │  belépéskor)│ szobachat               │    │ Firestore: profil,       │
 │ Firebase JS SDK:          │            │ firebase-admin:          │───►│  barátok, meghívók, DM,  │
 │  Auth, Firestore, RTDB    │◄──────────────── olvasás, figyelés ────►│  mentések, jelentések    │
 └───────────────────────────┘            │  token-ellenőrzés,       │    │ Realtime DB: presence    │
                                          │  megbízható írások       │    └──────────────────────────┘
                                          └──────────────────────────┘
```

### 2.1 Belépés és azonosítás

1. A kliens induláskor nem lép be; a `MULTIPLAYER` gombra **Google-belépést** indít (`signInWithPopup`, Google szolgáltató). **Csak Google-belépés van** (jóváhagyva, 2026-12-08), vendég és e-mail/jelszó nincs.
2. Az első belépéskor a játékos játékosnevet választ (név#címke); a Google-fiók valódi neve és képe nem jelenik meg mások előtt (javaslat).
3. Szobához csatlakozáskor a kliens a friss **ID tokent** küldi a Colyseusnak. A szoba `onAuth` lépése a `firebase-admin` `verifyIdToken` hívásával ellenőrzi; ebből tudja a szerver a `uid`-t. A kliens által küldött névnek vagy azonosítónak a szerver nem hisz, a profilt maga olvassa ki a Firestore-ból.
4. A szerver a Firebase szolgáltatásfiók kulcsát **titkos környezeti változóban** kapja; a kliensbe csak a nyilvános Firebase-konfiguráció kerül (`VITE_FIREBASE_*`), ami nem titok – a védelmet a Security Rules adja.

### 2.2 Ki ír mit

Alapelv: **amit egy játékos egyedül, csak a saját adatán tehet, azt a kliens írja** (a Security Rules ellenőrzi). **Ami két játékost érint, vagy a játék eredményét, azt a Colyseus szerver írja** admin jogosultsággal.

| Művelet | Ki írja | Miért |
|---|---|---|
| saját profil (név, szín) | kliens | csak a saját dokumentum; a Rules ellenőrzi a mezőket és a hosszakat |
| barátkérés küldése | kliens | egy `friendRequests` dokumentum; a Rules nem engedi, ha a címzett letiltotta (tiltás-dokumentum megléte) |
| barátkérés elfogadása | **szerver** (HTTP végpont a Colyseus mellett) | mindkét játékos `friends` listáját írja egyszerre, tranzakcióban |
| barát törlése, tiltás | **szerver** | mindkét oldalt érinti |
| szobameghívó | **szerver** (a szobából) | ellenőrzi, hogy barátok-e, és van-e tiltás |
| DM küldése | kliens | a Rules: csak barátnak, csak sima szöveg, max. 200 karakter; sebességkorlát a dokumentum időbélyegéből |
| online állapot | kliens (RTDB) | `onDisconnect` állítja offline-ra |
| „játékban” állapot | szerver (RTDB) | a szoba tudja, ki van benne |
| mentés, eredménytábla | **szerver** | a kliens nem írhatja a saját eredményét |

Így **nem kellenek Cloud Functions**, amelyekhez – a megvalósítás előtt ellenőrizendő módon – fizetős csomag kell; a megbízható logika a már futó Colyseus szerverben él. A szerver a játékon kívüli kérésekre kis HTTP végpontokat ad (`POST /social/accept`, `/social/block` …), ezek is ID tokennel hitelesítenek.

## 3. Adatmodell

### 3.1 Firestore

```
profiles/{uid}
  displayName, tag (4 számjegy), color, icon, createdAt, linked: bool
  -- név#címke kereséshez: handles/{displayName#tag} → { uid }  (egyediséget is ez biztosít)

users/{uid}/friends/{friendUid}        -- szerver írja, mindkét játékosnál
  displayName, tag, color, since        -- ismételt adat a lista gyors megjelenítéséhez
users/{uid}/blocks/{blockedUid}        -- szerver írja
  createdAt
friendRequests/{fromUid_toUid}
  from, to, fromName, createdAt         -- a címzett a `to == uid` lekérdezéssel látja

invites/{inviteId}                      -- szerver írja
  roomId, roomCode, from, fromName, to, createdAt, expiresAt, status

conversations/{uidA_uidB}               -- uidA < uidB
  members: [uidA, uidB], lastMessage, lastAt, unread: { uidA: n, uidB: n }
conversations/{uidA_uidB}/messages/{msgId}
  from, body, createdAt

mpSaves/{saveId}                        -- szerver írja
  host, players: [uid], names, state (a GameState JSON-ja), day, updatedAt, ended: bool
matchResults/{matchId}                  -- szerver írja
  players: [{ uid, name, money, daysSurvived, co2, out }], endedAt

reports/{reportId}
  reporter, target, conversationId?, messageId?, reason, createdAt
```

**Ismételt adatok:** a barátlista elemeiben a név és a szín másolat. Ha egy játékos nevet vált, a szerver egy kötegelt írással frissíti a barátainál (egy játékosnak kevés barátja van, ez olcsó).

**Mentés mérete:** egy Firestore-dokumentum mérete korlátos (ellenőrizendő, tudomásom szerint 1 MiB). A `GameState` néhány tíz KB, ez bőven belefér; ha mégis nőne, a `buildings` tömb külön aldokumentumokba bontható.

### 3.2 Realtime Database – online állapot

```
status/{uid} = { state: 'online' | 'lobby' | 'ingame' | 'offline', roomName?, lastChanged }
```

- A kliens csatlakozáskor `online`-ra állítja, és beállítja az `onDisconnect().set({ state: 'offline', … })` műveletet: böngészőbezáráskor vagy hálózatvesztéskor a Firebase szervere magától offline-ra írja.
- `lobby` / `ingame` állapotot a Colyseus szerver ír, amikor a játékos belép egy szobába vagy elindul a játék.
- A barátlista a barátok `status/{uid}` útvonalait figyeli. **Tiltott játékos** nem látja: a Rules csak annak engedi olvasni, aki a `users/{uid}/friends` listán szerepel (a szerver ehhez a RTDB-ben is vezet egy `friendsOf/{uid}/{friendUid}: true` tükröt, mert a RTDB szabályai a Firestore-t nem látják).

### 3.3 Security Rules – a lényeg

- Mindenhez belépés kell (`request.auth != null`).
- `profiles/{uid}`: mindenki olvashatja; írni csak a saját `uid` alatt, csak az engedélyezett mezőket, hosszkorláttal.
- `users/{uid}/**`: csak a gazdája olvashatja; **kliens nem írhatja** (szerver írja).
- `friendRequests`: létrehozni csak `from == auth.uid` mellett, és ha **nincs** `users/{to}/blocks/{from}`; olvasni a küldő és a címzett; törölni (elutasítás) a címzett.
- `conversations/**`: csak a két tag; üzenetet csak `from == auth.uid`, ha a másik fél **barát** (`exists(users/{uid}/friends/{other})`), és a törzs sima szöveg ≤ 200 karakter. Szerkeszteni, törölni nem lehet.
- `invites`, `mpSaves`, `matchResults`: kliens csak olvashatja a sajátját; írni csak a szerver.
- A Rules-t a **Firebase Emulator Suite**-tal, automatikus tesztekkel kell ellenőrizni (a deploy előtt is lefut).

## 4. Chat

- **Szobachat** (lobby és játék): **a Colyseus szobán megy**, nem a Firebase-en – így nem kerül adatbázis-olvasásba, és a szoba végével eltűnik (az A változat 6.4 szabályai szerint).
- **DM**: Firestore `conversations/…/messages`. A kliens csak a **legutóbbi 50 üzenetet** figyeli élőben, régebbieket görgetéskor lapozva tölt be. Olvasottság az `unread` számlálóval, amit a küldő növel és az olvasó nulláz (Rules-szal korlátozva).
- **Megőrzés:** a régi DM-eket a Firestore **TTL szabálya** törli egy `expiresAt` mező alapján (**30 nap**, jóváhagyva 2026-12-08).
- **Értesítés:** a barátlista ikonja az `invites` (`to == uid`, `status == 'pending'`), a `friendRequests` és a `conversations` (`unread.<uid> > 0`) figyeléséből számol – push értesítés nincs.

## 5. Kliens

- Új függőség: a **Firebase JS SDK moduláris változata** (`firebase/app`, `firebase/auth`, `firebase/firestore`, `firebase/database`) és a **Colyseus kliens**. A moduláris SDK csak a használt részeket csomagolja be.
- A Firebase és a Colyseus kód **külön chunkba**, **lusta betöltéssel** kerül (dinamikus `import()` a `MULTIPLAYER` gombra), így az egyjátékos mód letöltése nem nő – ugyanúgy, ahogy a Phaser és a Three.js már most külön chunk.
- A Google-belépés felugró ablaka a GitHub Pages domainjéről működik; a domaint fel kell venni a Firebase Auth **engedélyezett domainjei** közé (és a `localhost`-ot fejlesztéshez).
- Ha nincs `VITE_FIREBASE_*` és `VITE_MP_URL` beállítva, a `MULTIPLAYER` gomb nem jelenik meg; a Pages build szerver nélkül is ép marad.

## 6. Szerver (`server/`)

- Node, Colyseus, `firebase-admin`; a `game/src/sim/` és `game/src/config/` modulokat közvetlenül importálja (mint az A változatban).
- Feladatai: szobák és szimuláció; ID token ellenőrzése; a 2.2 táblázat szerinti megbízható írások HTTP végpontokon; `lobby` / `ingame` állapot írása a RTDB-be; mentés a `mpSaves`-be játéknaponként és kilépéskor; `matchResults` írása a játék végén.
- A szolgáltatásfiók kulcsa csak a hosting titkos változói között van; a repóba **soha** nem kerül (`.gitignore`, és a `firebase.json` / `.firebaserc` sem tartalmaz titkot).

## 7. Megvalósítási fázisok

A fázisok sorrendje az A változatéval egyezik; a 0–4. és a 9–10. fázis tartalma nem változik, csak a backend-specifikus fázisok:

| # | Fázis | Tartalom (B változat) | Kész, ha | Munka |
|---|---|---|---|---|
| 0 | Döntések és spec | mint az A változatban, + Firebase projekt EU-s régióval, fejlesztői és éles projekt | a gazda jóváhagyta | S |
| 1–4 | Study, parancsréteg, többjátékos szimuláció, Colyseus szerver | **mint az A változatban** | | L+ |
| 5 | Fiók és profil | Firebase Auth (Google), névválasztás, `profiles` és `handles`, ID token ellenőrzése a szobában, Emulator Suite beállítása | Google-belépés után a választott név a játékban látszik | M |
| 6 | Lobby, meghívók | `invites` a szerverről, kód/link, `MultiplayerMenu` és `Lobby` scene | meghívó linkről és barátmeghívóból is a lobbyba jut a játékos | M |
| 7 | Szobachat | a Colyseus szobán, mint az A változatban | | M |
| 8 | Barátok, jelenlét, DM | `friendRequests`, szerveroldali elfogadás/tiltás, RTDB presence `onDisconnect`-tel, `conversations`, Security Rules tesztekkel | a barát online állapota böngészőbezárás után is offline-ra vált; tiltott játékos nem tud kérést, DM-et, meghívót küldeni (Rules-teszt) | M–L |
| 9 | Mentés és folytatás | `mpSaves`, `matchResults`, folytatás ugyanazokkal | szerver-újraindítás után a szoba folytatható | M |
| 10 | Megerősítés | mint az A változatban, + Firebase költségfigyelés és költségkeret-riasztás | | M |

Becslés: nagyjából ugyanannyi, mint az A változat (**8–12 hét**). A belépés és az online állapot kicsit gyorsabb (kész minták), az adatmodell és a Rules tervezése kicsit lassabb (nincs SQL, nincs összekapcsolás).

## 8. Üzemeltetés, költség, adatvédelem

- **Régió:** a Firestore és a RTDB helye a projekt létrehozásakor EU-s régióra állítandó; **ez később nem módosítható**.
- **Költség (becslés, ellenőrizendő):** kis forgalomnál az ingyenes keret valószínűleg elég. A Firestore **dokumentum-olvasásonként** számláz, ezért: szobachat nem a Firestore-on, DM lapozva, a barátlista a saját `friends` algyűjteményből (egy olvasás barátonként, csak megnyitáskor). A RTDB a letöltött adatmennyiség szerint számláz; a `status` dokumentum kicsi. **Költségkeret-riasztást** be kell állítani a Google Cloud konzolban.
- **Colyseus szerver hosting:** mint az A változatban (Fly.io, Render, Railway vagy Google Cloud Run – ez utóbbi egy számlán van a Firebase-zel, de WebSocket-kapcsolatnál a példányok leállítását és az időkorlátot ellenőrizni kell).
- **Adatvédelem (GDPR):** a Firebase adatkezelési feltételeit el kell fogadni; adatvédelmi tájékoztató; a profilban **fiók törlése** – a szerver törli a `profiles`, `users/{uid}`, `handles`, `status` adatokat, a beszélgetéseket és magát az Auth fiókot; adatexport kérésre.
- **Kötöttség:** a Firestore-adatmodell és a Rules Firebase-specifikus; ha később váltani kell, a közösségi réteget újra kell írni. A játékszerver és a szimuláció ettől független marad.

## 9. Előnyök és hátrányok az A változathoz képest

**Mellette szól:**
- kiforrott, egyszerű Google-belépés;
- az **online állapotra** kész, megbízható minta (`onDisconnect`);
- jó kliens SDK élő figyeléssel, offline gyorsítótárral;
- helyi **emulátor** a teljes backendhez, a Rules tesztelhető.

**Ellene szól:**
- dokumentum-adatbázis: a barát-, tiltás- és meghívó-kapcsolatokat ismételt adatokkal és szerveroldali írásokkal kell kezelni, ami SQL-ben egyszerűbb lenne;
- **olvasásalapú számlázás**: rossz lekérdezés gyorsan drága lehet;
- két adatbázis (Firestore + RTDB) két szabályrendszerrel;
- erősebb kötődés egy szolgáltatóhoz.

**Ajánlás:** ha a csapat ismeri a Firebase-t, vagy a Google-belépés egyszerűsége a legfontosabb, a B változat jó választás, és a játékszerver-oldali munka ugyanaz. Ha a közösségi réteg (barátok, tiltások, meghívók, későbbi ranglista) várhatóan bonyolódik, az A változat relációs adatbázisa a kényelmesebb.

## 10. Nyitott kérdések (csak a B változathoz)

1. Hol fusson a Colyseus szerver: Google Cloud Run (egy számla a Firebase-zel) vagy egy WebSocket-barátabb PaaS?
2. Legyen-e külön fejlesztői és éles Firebase projekt (javasolt)?

Az A változat nyitott kérdései (10. fejezet) itt is érvényesek.
