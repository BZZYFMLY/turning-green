# Multiplayer terv – valós idejű játék, chat, barátok, játékszobák

> **Állapot:** terv, 2026-12-08 (1. változat). Semmi nincs belőle jóváhagyva. A **(döntés kell)** jelölésű pontokat a projekt gazdájának kell eldöntenie, mielőtt a specbe kerülnek; a többi pont a terv saját, visszafordítható javaslata. Ha a terv és a `spec/` eltér, **a spec az irányadó**.
>
> Munkaigény: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több (egy fejlesztő, becslés mérés nélkül).
> A külső szolgáltatások neve, ára és API-ja a megvalósítás előtt ellenőrizendő; a terv nem tartalmaz lekérdezett verziószámokat.

Kapcsolódó: [Technológiai stack](../../spec/tech-stack.md) · [Játékmeneti dilemma](../../spec/game-dilemma.md) · [Főmenü – mentés és fiók](../../spec/main-menu.md#mentés-tárolása-és-fiók) · [Pause menü](../../spec/pause-menu.md) · [Implementációs terv](../done/implementation-plan.md)

## 1. Cél és hatókör

A játék kapjon egy **többjátékos módot** a meglévő egyjátékos mód mellé:

- **valós idejű közös játék** 2–4 játékossal egy pályán;
- **chat**: a szobában (lobbyban és játék közben), valamint barátok között közvetlen üzenet;
- **kis közösségi réteg**: profil, barátnak jelölés (kérés, elfogadás, elutasítás, törlés), tiltás, online állapot;
- **játékszobák**: létrehozás, meghívás barátnak vagy kóddal/linkkel, lobby „kész” jelzéssel, indítás, kilépés, visszacsatlakozás.

**Nincs benne (első körben):** globális nyilvános chat, ranglista, játékosok közti kereskedés, mobil támogatás, hangchat, rangsorolt párosítás (matchmaking). Ezek a 9. fejezetben, későbbi lehetőségként szerepelnek.

Az egyjátékos mód **változatlanul offline működik** a GitHub Pagesről, szerver nélkül. A multiplayer opcionális: ha a szerver nem érhető el, a főmenüben a gomb halvány, és kiírja, hogy a szolgáltatás nem elérhető.

## 2. Kiindulópont: mi segíti és mi nehezíti

**Segíti:**

- A szimuláció (`game/src/sim/simulation.js`) **renderelőtől független**, Node-ban is fut (`npm run simulate`), és **fix lépésközzel** halad (`advance` → `step(BALANCE.simStep)`). Ugyanez a kód futhat a szerveren is: nem kell a játékszabályokat kétszer megírni.
- A játékállapot (`GameState`) **kicsi, JSON-ban szerializálható**, van verziózott `migrateState` ellenőrzés és `snapshot()`.
- A játékos parancsai **kevés, jól körülhatárolt hívásban** érik el a szimulációt (13 hívási hely): `build`, `destroy`, `unlock`, `sell`, `sellAll`, `dispose`, `setReserve`, `setOff`, `setSpeed`, `togglePause`. Ezek könnyen hálózati üzenetté alakíthatók.
- A jelenetek a `GameSession`-ön át beszélnek a játékkal, és a szimuláció eseményeket küld (`build`, `destroy`, `sell` …), amelyekre a 3D világ már most reagál.

**Nehezíti:**

- A [tech-stack spec](../../spec/tech-stack.md) szerint a játék **statikus GitHub Pages oldal, szerveroldali funkciók nélkül**. A multiplayerhez, chathez és barátlistához **mindenképp kell egy külső, folyamatosan futó szolgáltatás** (a főmenü spec ezt a fiókos mentésnél már előre jelezte). **(döntés kell)** – ez a terv legfontosabb döntése.
- A jelenlegi szabályok egy játékosra szólnak: egy pénz, egy központi készlet, egy tech tree, a játékos szüneteltethet és gyorsíthat. Ezeket többjátékos szabályokra kell bontani (4. fejezet).
- Lebegőpontos számítás böngészők között: az alapműveletek egyformák, de a `Math.sin/exp/pow` eredménye motoronként eltérhet, ezért **tisztán determinisztikus lockstepre nem építünk** (lásd 5.3).

## 3. Rendszerarchitektúra

```
 Böngésző (GitHub Pages)                 Játékszerver (Node)              Backend szolgáltatás
 ┌──────────────────────────┐   WSS   ┌─────────────────────────┐      ┌───────────────────────┐
 │ Phaser UI + Three.js     │◄───────►│ Szobák (Room)           │      │ Auth (Google-fiók)    │
 │ GameSession              │         │  - Simulation példány   │─────►│ Postgres: profil,     │
 │  ├ LocalDriver (offline) │         │  - parancssor, tick     │      │  barátok, meghívók,   │
 │  └ NetDriver  (online)   │         │  - szobachat            │      │  DM-ek, MP mentések   │
 │ Social UI (barátok, chat)│◄──────────────── HTTPS/Realtime ───────►│ Presence, értesítés   │
 └──────────────────────────┘         └─────────────────────────┘      └───────────────────────┘
```

### 3.1 Javasolt technológia

| Réteg | Javaslat | Miért |
|---|---|---|
| Játékszerver | **Node + Colyseus** (szobák, csatlakozás, visszacsatlakozás, WebSocket) | Node-ban a meglévő `sim/` modulok változtatás nélkül importálhatók; a szobakezelést, a foglalást és az újracsatlakozást kész kódként adja. |
| Fiók, adatbázis, közösségi adatok | **Supabase** (Postgres + Auth + Realtime + sorszintű jogosultság) | Google-belépés (OAuth), a barátlista és DM táblák sorszintű jogosultsággal, a jelenlét és az értesítések Realtime csatornán. Kis forgalomnál ingyenes kerettel indulhat. |
| Kliens | a meglévő `game/` (Phaser 4, Three.js, Vite), sima JavaScript | Új függőség csak a két kliens-SDK (Colyseus, Supabase). |
| Hosting | kliens: GitHub Pages (változatlan); szerver: konténer egy PaaS-on (pl. Fly.io, Render, Railway) | A Pages workflow marad; a szerver külön deployt kap. |

**Alternatívák, amelyeket mérlegeltünk:**

- **Nakama** (minden egyben: fiók, barátok, csoportok, chat, értesítések, szerver-hitelesített meccsek). Közösségi funkciókban a legerősebb, de a szerveroldali JavaScript futtatója nem Node, ezért a `simulation.js` csak átfordítva (bundle, régebbi JS) futna rajta – ezt egy kis studyban kellene kipróbálni. Ha a közösségi réteg fontosabb, mint a kódújrahasznosítás, ez a jobb választás.
- **Csak saját Node + `ws` + Postgres**: legkevesebb külső függés, de a fiókkezelést, a visszacsatlakozást és a jogosultságokat mind meg kell írni. Több munka (+ L).
- **Csak Supabase Realtime, saját játékszerver nélkül**: a szimulációt valamelyik kliens („host”) futtatná. Olcsó, de csalható, és a host kilépésekor a játék megáll. **Nem javasolt.**

- **Colyseus + Firebase** (Auth, Firestore, Realtime Database): kidolgozott alternatív terv: [`multiplayer-plan-firebase.md`](./multiplayer-plan-firebase.md) (B változat).

- **Csak Firebase, saját szerver nélkül** (Auth + Realtime Database, mindenki a saját cégét szimulálja): [`multiplayer-plan-firebase-only.md`](../done/multiplayer-plan-firebase-only.md) (C változat).

**(döntés kell):** Colyseus + Supabase (javasolt), Colyseus + Firebase (B változat), csak Firebase (C változat) vagy Nakama. Mindkét esetben egy rövid `study/multiplayer-sync/` kísérlettel kezdünk (7. fejezet, 1. fázis).

### 3.2 Szerver-hitelesített szimuláció

- A szimuláció **egyetlen igaz példánya a szerveren fut**, szobánként egy `Simulation`. A kliens soha nem írja közvetlenül az állapotot.
- A kliens **parancsot** küld, a szerver ellenőrzi (`canPlace`, `canUnlock`, van-e rá pénz, a játékosé-e az épület), és a következő tick elején alkalmazza.
- A szerver tickenként (javaslat: `BALANCE.simStep`, legfeljebb 10/mp) lépteti a szimulációt, és szétküldi az eredményt (5.3).

## 4. Játékszabályok többjátékos módban (döntés kell)

Ez a fejezet a spechez tartozó tartalmi kérdéseket gyűjti. Minden pont **javaslat**; jóváhagyás után a `spec/multiplayer.md` (új fájl) és a [game-dilemma](../../spec/game-dilemma.md) kapja meg.

### 4.1 Játékmód: verseny egy pályán, mindenkinek saját CO₂-val

**Jóváhagyva (2026-12-08):** a CO₂ **nem közös**. Minden játékos ugyanazokkal a szabályokkal játszik, mint egyjátékos módban, a saját cégével és a saját CO₂-számával.

- **Egy közös pálya**, minden játékos a saját **cégét** építi rajta.
- **Saját:** pénz, központi készlet és raktárkapacitás, tech tree, épületek, eladási tartalékok, szén-díj, **CO₂-szám** (100% = 6 240 pont, 15%-tól figyelmeztetés, 20%-nál kiesés – a [game-dilemma](../../spec/game-dilemma.md#co₂-szám-a-hud-on) szabályai játékosonként), és a hozzá tartozó **köd** (mindenki a saját kibocsátásából számolt ködöt látja – javaslat).
- **Közös:** a pálya, az idő és a díszítő elemek. **Jóváhagyva (2026-12-08):** a **piaci telítődés** is közös: aki sokat ad el egy termékből, mindenkinek lenyomja az árát – ez a verseny egyetlen közvetlen kapcsolata.
- **Közös időjárás (jóváhagyva, 2026-12-08):** mindenkinél ugyanakkor esik az eső és a hó, és ugyanúgy hat a játékra (esőben a szélturbinák, hó alatt a napelemek állnak – `Simulation.weatherNow`). Ehhez nem kell külön szinkron: a `sim/weather.js` a pálya `seed`-jéből és a játékidőből számol, ezért a szoba közös `seed`-je és közös ideje elég. A debug panel időjárás-kényszerítése (`forceWeather`) többjátékos módban nem érhető el.
- A HUD a saját CO₂-szám mellett egy kis játékoslistát mutat: név, szín, CO₂ % és pénz (javaslat).

### 4.2 Kiesés és a játék vége (jóváhagyva, 2026-12-08)

1. **Kiesés:** amelyik játékos CO₂-ja eléri a 20%-ot, **kiesik**. Neki a meglévő `GAME OVER` ablak jelenik meg (a túlélt napok számával, a mentés és a `FOLYTATÁS` gomb nélkül); a cége leáll (az épületei nem termelnek, nem szennyeznek), a pénze rögzül. A pályán maradhat nézőként és chatelhet, vagy kiléphet.
2. **Kérdés a folytatásról:** **minden kiesésnél** a játék megáll, és megkérdezi a bent maradt játékosokat: **„X kiesett. Folytatjátok a játékot?”** (`FOLYTATÁS` / `BEFEJEZÉS`).
   - **Jóváhagyva:** a bent maradtak többsége dönt; egyenlő szavazatnál a játék véget ér; aki 30 mp-ig nem szavaz, az folytatásnak számít.
3. **Folytatás:** a játék megy tovább a bent maradtakkal; a következő kiesésnél újra jön a kérdés.
4. **Az utolsó játékos:** ha már **csak egy játékos maradt**, a játék automatikusan véget ér – ő az utolsó túlélő.
5. **Befejezés:** ha a játékosok a befejezést választják (vagy egy maradt), az eredménytábla (`MatchResult`) **a pillanatnyi pénz (egyenleg) szerint** rangsorolja az **összes** játékost, a kiesetteket is (az ő egyenlegük a kiesésükkor rögzült). **Jóváhagyva (2026-12-08):** a pillanatnyi egyenleg számít, nem az összes bevétel. Egyenlőségnél a több túlélt nap dönt (jóváhagyva).
   - A tábla oszlopai: helyezés, név, pénz, túlélt napok, CO₂ %, kiesett-e.
6. Ha egy játékos véglegesen kilép a szobából, kiesettnek számít a kilépéskori értékeivel.

**Elvetett alternatívák:** közös CO₂ és közös vereség (2026-12-08-án elvetve); teljes kooperáció egy közös céggel.

### 4.3 Hely a pályán

- **Jóváhagyva (2026-12-08):** minden játékos **kellő távolságra** kezd a többiektől (**legalább 3000 mezőre** egymástól, jóváhagyva; a helyek a pálya `seed`-jéből számolódnak), a kezdő pumpjackkel és raktárral.
- **Kamera és jelölők (jóváhagyva, 2026-12-08):** minden játékos kezdetben a saját területét látja; a HUD játékoslistájáról a kamera odaugorhat a másik játékos telepére; a HUD épületjelölői (a `BUILDINGS` oldal szem ikonja) csak a saját épületeket mutatják.
- **Nincs saját terület:** bárki építhet a másik játékos környékére is; csak a mezőfoglalás és a meglévő távolsági szabály (`tooCloseTo`) korlátoz, ugyanúgy, mint a saját épületeknél.
- Más játékos épületét **nem lehet lebontani, kikapcsolni** vagy rá csatolmányt tenni.
- A gáztisztító (3 mező) **csak a saját épületek** kibocsátását csökkenti, mert a CO₂ játékosonkénti.

### 4.4 Idő, szünet, sebesség

- Többjátékos módban **egyéni szünet nincs**: a pause menü megnyitása nem állítja meg a játékot (ez eltér a [pause menü spec](../../spec/pause-menu.md)-től; a menü alatt a játék fut, mint az irányítópult mögött).
- **Sebesség és szünet szavazással (jóváhagyva, 2026-12-08):** bármelyik bent lévő játékos javasolhat sebességváltást (1×/2×/5×), közös szünetet vagy a szünet feloldását. A javaslatról a bent lévő játékosok szavaznak; **többség** kell hozzá (javaslat: 20 mp a szavazásra; **aki nem szavaz, igennel szavaz** – jóváhagyva; egyenlőségnél marad a régi állapot). Egyszerre egy szavazás futhat; a kiesés utáni szavazás (4.2) elsőbbséget kap.
- Ha egy játékos kapcsolata megszakad, a játék legfeljebb 60 mp-re automatikusan megáll (javaslat).

### 4.5 Mentés

- A többjátékos játékot **a szerver menti** (a szoba utolsó állapota az adatbázisba, pl. játéknaponként és kilépéskor). A `localStorage` mentési helyei az egyjátékos módé maradnak.
- Mentett szoba **ugyanazokkal a játékosokkal** folytatható; a gazda indítja újra, a többiek meghívót kapnak.
- Ideiglenesen lecsatlakozott játékos cége **tovább működik** (termel és a saját CO₂-ját növeli), így távollétében is kieshet; a 4.4 szerinti automatikus szünet ezt rövid kimaradásnál megakadályozza.
- Kiesett játékos a mentett játék folytatásakor is kiesett marad.

## 5. Valós idejű szinkronizáció

### 5.1 Parancsréteg a kliensen (a fő refaktor)

A jelenetek ma közvetlenül hívják a `sim` metódusait. Ezt egy **parancsrétegre** kell cserélni, amely offline módban ugyanazt csinálja, mint most:

```js
// session.command({ type: 'build', slug, i, j, r })
// LocalDriver: azonnal sim.build(...)          – egyjátékos, a mai viselkedés
// NetDriver:   elküldi a szervernek, a választ (ok / hiba oka) visszaadja a UI-nak
```

Érintett helyek: `PlacementController.js` (build), `HudScene.js` (setOff, destroy, setSpeed), `marketPage.js` (sell, sellAll, dispose, setReserve), `techTreePage.js` (unlock), `GameScene.js` (setSpeed), `GameSession.js` (togglePause). Ez a lépés **önmagában is hasznos**, és a multiplayer nélkül is kiadható, viselkedésváltozás nélkül.

### 5.2 Többjátékos állapot a szimulációban

- `GameState` kiegészítése: `players: { [playerId]: { money, stock, unlocked, reserves, co2, fogBuckets, fogIndex, fogAcc, carbonFees, cleanBuilt, status: 'active'|'out', outDay, color, name } }`, az épületeken `owner` mező. A közös mezők (`market`, `elapsed`, `seed`, `cleared`, `nextId`) maradnak a gyökérben.
- Az egyjátékos mentés egy egyjátékos `players` bejegyzéssé migrálódik (`SAVE_VERSION` 2, `migrateState` bővítése) – így **egy szimulációs kód** szolgálja ki mindkét módot (jóváhagyva, 2026-12-08: két szimulációt nem tartunk karban, és a szimuláció JavaScript marad).
- Az energiaszabály, a készletek és az alapanyag-elosztás **játékosonként** fut (minden cég a saját raktárából dolgozik), a CO₂ és a köd is játékosonként nő; csak a piaci telítődés összegződik. A `gameover` esemény helyett játékosonkénti `eliminated { playerId, day }` esemény jön; a játék végét (`matchEnd`) a szoba dönti el a 4.2 szerint.
- A `scripts/simulate.js` kap egy többjátékos forgatókönyvet (2–4 bot), amely a szabályokat a szerver nélkül ellenőrzi.

### 5.3 Szinkronizációs modell (javaslat)

**Parancstovábbítás + kliensoldali utánfutó szimuláció + rendszeres ellenőrzés:**

1. A szerver minden tickben szétküldi: `{ tick, commands: [...] }` (az abban a tickben alkalmazott, már ellenőrzött parancsok).
2. A kliensek a **saját helyi `Simulation` példányukon** ugyanezt lejátsszák; így a 3D világ a meglévő eseményekből (`build`, `destroy` …) frissül, és sima a megjelenítés.
3. A szerver kb. 2 mp-enként küld egy **állapot-ellenőrző összeget** (hash a kerekített fő számokból); ha a kliensé eltér, a szerver **teljes pillanatképet** (`snapshot()`) küld, és a kliens arra áll vissza. A pillanatkép kicsi (néhány tíz KB), ezért ez ritkán, de olcsón megengedhető.
4. Belépéskor és visszacsatlakozáskor mindig teljes pillanatkép megy.

**Késleltetés:** a játék tempója lassú (1 nap = 2 perc), ezért 100–200 ms késés nem érezhető. Építéskor a ghost azonnal „függő” állapotba kerül (halvány), a szerver válaszára válik épületté vagy tűnik el hibaüzenettel. Kliensoldali előrejelzés (prediction) **nem kell**.

**Sávszélesség:** parancsok alkalmanként, hash 0,5/mp, pillanatkép ritkán – szobánként néhány KB/mp alatt marad.

### 5.4 Csalás elleni alapok

- Minden parancsot a szerver ellenőriz (tulajdonos, pénz, hely, feloldás); a kliens állapota semmit nem dönt el.
- Parancsok sebességkorlátja (pl. 20/mp játékosonként), a nem ismert vagy hibás üzenetek eldobása.
- A debug panel (`DebugPanel.js`) többjátékos módban nem érhető el.

## 6. Közösségi funkciók

### 6.1 Fiók és profil

- **Belépés csak Google-fiókkal** (jóváhagyva, 2026-12-08); vendég és e-mail/jelszó belépés nincs. Az első belépéskor a játékos maga választ játékosnevet; a Google-fiók valódi neve és képe nem jelenik meg mások előtt (javaslat).
- Profil: megjelenítendő név (egyedi címke, pl. `Név#1234`), szín (a játékos épületjelölőjéhez), opcionálisan kis ikon a meglévő `assets/icons/` közül. Valós név, kép feltöltése nincs.

### 6.2 Barátok

| Funkció | Leírás |
|---|---|
| Barátnak jelölés | név#címke alapján, vagy egy közös szobából a játékos nevére kattintva |
| Kérés kezelése | elfogadás, elutasítás; a függő kérések listája értesítő számmal |
| Barát törlése | csendben, értesítés nélkül |
| Tiltás | a tiltott játékos nem küldhet kérést, üzenetet, meghívót, és nem látja az online állapotot |
| Online állapot | `offline` / `online` / `lobbyban` / `játékban (szobanév)`; a barátlistában színes ponttal |

Adatmodell (Postgres, sorszintű jogosultsággal):

```
profiles(id, display_name, tag, color, created_at)
friendships(user_a, user_b, status: pending|accepted, requested_by, created_at)   -- user_a < user_b
blocks(blocker, blocked, created_at)
room_invites(id, room_id, from_user, to_user, status, expires_at)
direct_messages(id, from_user, to_user, body, created_at, read_at)
mp_saves(room_id, owner, players[], state jsonb, day, updated_at)
reports(id, reporter, target, message_id?, reason, created_at)
```

### 6.3 Játékszobák

- **Létrehozás:** név, láthatóság (`privát`: csak meghívóval/kóddal; `barátok`: a gazda barátai látják a listában), max. játékos (2–4), kezdősebesség, pályaseed (véletlen vagy megadott).
- **Meghívás:** barátnak közvetlenül (értesítés a barátlistában és játék közben toastként), vagy **6 karakteres kóddal / linkkel** (`…/turning-green/?room=K7QX2M`; a Pages alútvonallal kompatibilis query paraméter, nem útvonal).
- **Lobby:** a résztvevők listája színnel, „kész” jelzés, szobachat, a gazda indítja, ha mindenki kész; a gazda kirúghat játékost. Ha a gazda kilép, a jog a legrégebbi résztvevőre száll.
- **Játék közben:** csatlakozás csak a lobbyban, vagy mentett játék folytatásakor a régi résztvevőknek. Megszakadt kapcsolat után **2 percig** visszacsatlakozhat ugyanarra a helyre (Colyseus reconnection).
- **Szobák listája:** a főmenüben a „barátok” szobái és a függő meghívók.

### 6.4 Chat

- **Szobachat** (lobby és játék): a játékon belül egy összecsukható panel a HUD sarkában, `Enter` nyitja (gépelés közben a játék billentyűparancsai szünetelnek). Rendszerüzenetek is ide kerülnek: „X csatlakozott”, „Y feloldotta a napelemet”, „Z CO₂-ja elérte a 15%-ot”, „X kiesett”, a folytatásról szóló szavazás eredménye.
- **Közvetlen üzenet (DM)** barátok között, a barátlista ablakában; az üzenetek az adatbázisban maradnak, olvasottság jelzéssel.
- **Korlátok és moderálás:** max. 200 karakter, 1 üzenet/mp, ismételt üzenetek tiltása; tiltott játékos üzenete nem jelenik meg; „jelentés” gomb üzenetre; **kötelező trágárságszűrő** (jóváhagyva, 2026-12-08): a trágár szavak csillagozva jelennek meg a chatben és a DM-ekben (magyar és angol szólista), trágár játékosnév nem választható. A szobachat előzménye a szoba végéig él, a DM-ek **30 napig** maradnak meg (jóváhagyva, 2026-12-08).
- A szövegek **mindig sima szövegként** jelennek meg (Phaser `Text` / DOM `textContent`), HTML-ként soha.

### 6.5 Felület (új képernyők)

A [menürendszer](../../spec/ui_menu-sys.md) szabálya szerint minden képernyő külön Phaser scene:

| Scene | Tartalom |
|---|---|
| `MultiplayerMenu` | Google-belépés, szoba létrehozása, csatlakozás kóddal, barátok szobái, meghívók |
| `Lobby` | résztvevők, kész jelzés, beállítások (gazdának), szobachat |
| `Social` (overlay) | barátlista online állapottal, kérések, keresés, tiltások, DM ablak – a főmenüből és játék közben is nyitható |
| `Chat` (overlay a HUD-on) | szobachat a játék alatt |
| `ContinueVote` (overlay) | kiesés után: „X kiesett. Folytatjátok?”, szavazatok és visszaszámlálás (4.2) |
| `MatchResult` | a játék végi eredménytábla, a pillanatnyi pénz szerint rangsorolva (4.2) |

A főmenü új gombot kap: `MULTIPLAYER`. Szövegbevitelhez (chat, név) egy DOM `input` mező kell a Phaser canvas fölött, egyértelmű gazdával (a többcanvasos szabály szellemében).

## 7. Megvalósítási fázisok

| # | Fázis | Tartalom | Kész, ha | Munka |
|---|---|---|---|---|
| 0 | Döntések és spec | a (döntés kell) pontok eldöntése, `spec/multiplayer.md` és `spec/social.md` megírása, a tech-stack spec kiegészítése a külső szolgáltatással | a gazda jóváhagyta | S |
| 1 | Study: szinkron | `study/multiplayer-sync/`: Node szerver + 2 böngészőablak, a meglévő `simulation.js` a szerveren, parancsok + hash + pillanatkép | két ablak 10 percig azonos állapotot mutat 5× sebességen, a hash-eltérés helyreáll | M |
| 2 | Parancsréteg | `session.command()`, `LocalDriver`; az összes közvetlen `sim.*` hívás kiváltása | az egyjátékos mód változatlan, `npm run simulate` és `typecheck` zöld | S–M |
| 3 | Többjátékos szimuláció | `players`, `owner`, játékosonkénti készlet és energia, játékosonkénti CO₂, kiesés, közös piac, `SAVE_VERSION` 2 migráció, 2–4 botos `simulate` forgatókönyv | a régi mentések betöltenek; a botos szimuláció a szabályok szerint fut | L |
| 4 | Szerver és szobák | `server/` mappa (Node, Colyseus), szoba életciklus, parancsellenőrzés, tick, visszacsatlakozás, `NetDriver`; konténer és deploy | 2 játékos két gépről végigjátszik egy menetet | L |
| 5 | Fiók és profil | Google-belépés, névválasztás, profil, név#címke, a szerver ellenőrzi a belépési tokent | belépés után a név és szín a játékban látszik | M |
| 6 | Lobby, meghívók, kód/link | `MultiplayerMenu`, `Lobby` scene, meghívás kóddal és baráttal | meghívó linkről a második játékos a lobbyba jut | M |
| 7 | Chat | szobachat (lobby + HUD overlay), rendszerüzenetek, korlátok | üzenetek < 0,5 mp alatt megjelennek, a sebességkorlát működik | M |
| 8 | Barátok és jelenlét | kérések, elfogadás, tiltás, online állapot, DM, értesítések | barát online állapota élőben frissül; tiltás után nem jön üzenet | M–L |
| 9 | Mentés és folytatás | szerveroldali mentés, folytatás ugyanazokkal, `MatchResult` | szerver-újraindítás után a szoba folytatható | M |
| 10 | Megerősítés | terheléses teszt (pl. 50 szoba bottal), naplózás, hibák visszajelzése, adatvédelem (fiók törlése, adatexport), jelentések kezelése | a mért szerverterhelés alapján a hosting mérete eldöntve | M |

A 2. fázis után minden lépés **külön kiadható** úgy, hogy az egyjátékos mód közben is működik. A multiplayer funkció a szerver URL-jének megléte alapján kapcsol be (`import.meta.env.VITE_MP_URL`); ha nincs megadva, a `MULTIPLAYER` gomb nem jelenik meg, így a GitHub Pages build szerver nélkül is ép marad.

Teljes becslés egy fejlesztővel: kb. **8–12 hét**.

## 8. Üzemeltetés, költség, adatvédelem

- **Repó:** új `server/` gyökérmappa saját `package.json`-nal; a `game/src/sim/` és `game/src/config/` modulokat **közvetlenül importálja** (egy forrás, nem másolat). A szerver deployja külön workflow (pl. konténer build + push), a Pages workflow változatlan.
- **Környezetek:** fejlesztéshez helyi szerver (`npm run dev` a `server/`-ben) és helyi vagy ingyenes Supabase projekt; éleshez külön projekt. Titkos kulcs **nem kerülhet** a kliens buildbe, csak a nyilvános (anon) kulcs.
- **CORS / WSS:** a szerver csak a GitHub Pages domainről és a `localhost`-ról fogad kapcsolatot; csak `wss://`.
- **Költség (becslés, ellenőrizendő):** kis forgalomnál a Supabase ingyenes kerete és egy kis szerverpéldány elég (havi néhány–10-20 USD); a játékszerver egy szobánként egy szimulációt futtat, ami kevés CPU (egy `step` ms alatti).
- **Adatvédelem (GDPR):** csak a szükséges adatok (név, e-mail a fiókhoz); adatvédelmi tájékoztató; fiók és adatok törlése a profilból; a chat jelentések kezelése; korhatár-nyilatkozat **nincs** (jóváhagyva, 2026-12-08), a Google-fiók saját korhatár-szabályai érvényesek.
- **Kompatibilitás:** a szerver és a kliens protokollverziót egyeztet csatlakozáskor; eltérésnél a kliens „frissítsd az oldalt” üzenetet ad (a Pages deploy és a szerver deploy nem mindig egyszerre történik).

## 9. Későbbi lehetőségek

- Kereskedés játékosok között (termék ↔ pénz), közösen finanszírozott tisztító.
- Nyilvános szobalista, gyors csatlakozás, összesített ranglista.
- Megfigyelő mód, visszajátszás (a parancsnaplóból adódik).
- A fiókhoz kötött egyjátékos mentés felhőben (a főmenü spec „később” pontja ugyanerre a backendre épülhet).

## 10. Nyitott kérdések összefoglalva

1. Elfogadható-e a statikus oldal mellé egy folyamatosan futó külső szerver és szolgáltatás (költség, üzemeltetés)?
2. Melyik backend: Colyseus + Supabase (A), Colyseus + Firebase (B), csak Firebase (C) vagy Nakama?
3. A sebesség- és szünetszavazás ideje: 20 mp megfelel?

**Eldöntve (2026-12-08):** saját CO₂ játékosonként; kiesés és szavazás minden kiesésnél (többség, egyenlőségnél vége, 30 mp után folytatás); rangsor a pillanatnyi pénz szerint, egyenlőségnél a túlélt napok; közös piac; közös időjárás; kezdőhelyek legalább 3000 mezőre, saját terület nélkül; a kamera a saját területen indul, a játékoslistáról odaugorhat, a jelölők csak a saját épületeket mutatják; sebesség és szünet szavazással, aki nem szavaz, igennel szavaz; csak Google-belépés; kötelező trágárságszűrő; nincs korhatár; DM-ek 30 napig.
