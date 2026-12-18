# Többjátékos mód

> **Állapot:** a játékszabályok 2026-12-08-án jóváhagyva. A **(javaslat)** jelölésű pontok kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá. A megvalósítás terve: [C változat – csak Firebase, közös parancsnapló](../plans/done/multiplayer-plan-firebase-only.md) (a projekt gazdája 2026-12-08-án ezt választotta); a háttérben a [teljes terv](../plans/alt-plans/multiplayer-plan.md).
>
> **Megvalósítva (2026-12-08):** a közös parancsnapló első része játszható, helyben a Firebase-emulátoron, és a projekt gazdájának döntése szerint (2026-12-08) élesben, a GitHub Pages változatban is (2026-12-11-ig névtelen belépéssel, azóta Google-fiókkal): szoba nyilvánosan vagy privátan, csatlakozás kóddal vagy a nyilvános listából, lobby, közös indítás, egy pályán legfeljebb 8 cég, legfeljebb 10 szoba egyszerre, az üres szobák törlése, napi hash-összevetés; **2026-12-11-től** napi ellenőrzőpontok, visszaállás a többség állapotára és visszatérés egy futó játékba; **2026-12-11-től** Google-belépés, profil (név#címke és szín) és a választott nevek a lobbyban és a játékban. A megvalósított részt ez a spec **„Most:”** jelöléssel írja le, ahol eltér a végleges szabálytól. **2026-12-11-től** barátok és online állapot, meghívó barátnak, sebesség- és szünetszavazás, szobachat (a lobbyban indul, a játékban folytatódik), építés visszajelzése; szobanév és létszám, gyors játék, szobalink, `KÉSZ` jelzés, kirúgás, elküldött barátkérések; kiesés utáni szavazás, megfigyelő mód, eredménytábla „vitatott” jelzéssel; szabálytesztek csomópontonként, a fiók és adatai törlése, költség- és kapcsolatszám-becslés. Lásd [Helyi tesztelés](#helyi-tesztelés).

Kapcsolódó specek: [Új játék képernyő és lobby](./new-game.md) · [Játékmeneti dilemma](./game-dilemma.md) · [Technológiai stack](./tech-stack.md) · [Főmenü](./main-menu.md) · [Pause menü](./pause-menu.md) · [Irányítópult](./dashboard.md)

## Áttekintés

- A többjátékos mód **kiegészíti** az egyjátékos módot, nem váltja ki. Az egyjátékos mód továbbra is szerver nélkül, a GitHub Pagesről működik.
- 2–8 játékos játszik **egy közös pályán**, valós időben (jóváhagyva 2026-12-08; korábban 2–4). Mindenki a saját **cégét** építi.
- ~~Belépés **csak Google-fiókkal**. Vendég és e-mail/jelszó belépés nincs.~~ Korhatár-nyilatkozat nincs; a fiókszolgáltató saját szabályai érvényesek.
- **Döntés (2026-12-16): vendégmód mindkét változatban.**
  - Aki még nem lépett be, automatikusan **vendég** lesz: választ nevet (név#címke), és beléphet szobákba, játszhat.
  - **A vendég nem használhatja a barátlistát, a meghívókat és a felhőmentést** (döntés 2026-12-16). Ezek gombjai a vendégnek nem jelennek meg, és a jogosultsági szabályok is elutasítják (`saves`, `saveStates`, `friends`, `friendRequests`, `sentRequests`, `requestAt`, `invites`: `sign_in_provider !== 'anonymous'`). A mentés a vendégnek csak helyi (a CrazyGames-csomagban a CG Data modulban).
  - Aki belép (Google, illetve CrazyGames-fiók), azonnal megkapja ezeket; a Firebase-változatban a vendég neve megmarad.
  - **CrazyGames-csomag** (docs/crazy-games/requirements/05-account-integration.md): a játékban nincs kilépés (a CG nem engedi), és nincs „kilépett” állapot: a CG-fiókkal belépett játékos mindig az, a többiek vendégek. Ha a vendég játék közben belép a CG-be, a játék azonnal átvált a CG-fiókjára (auth listener); a vendégnév nem öröklődik. Fióktörlés után azonnal újra belép (CG-fiók friss adatokkal, vagy új vendég).
    - A Firebase-változatban ez a Firebase névtelen (Anonymous) belépése.
    - A Cloudflare- és CrazyGames-változatban a játék szerverének vendégazonosítója.
    - A vendég azonosítója és neve csak abban a böngészőben marad meg.
  - **Belépés:**
    - A Firebase-változatban Google-lel. Ilyenkor a vendégfiók a Google-fiókhoz kapcsolódik, így a neve és az adatai megmaradnak. Ha az a Google-fiók már játékos, abba lép be.
    - A Cloudflare- és CrazyGames-változatban CrazyGames-fiókkal, külön azonosítóval.
  - A jogosultsági szabályok ezért nem kérnek Google-fiókot, csak belépést (`auth != null`); belépés nélküli kliens továbbra sem olvas és nem ír.
  - Kilépés után ebben a böngészőben nem lesz automatikusan vendég: `BELÉPÉS` vagy `JÁTÉK VENDÉGKÉNT`.
  - **Ár:** a Google-feltétel eddig visszaélés elleni védelem volt. Névtelen fiók korlátlanul nyitható, így a Firebase-változatban innentől az App Check a fő védelem.
  - **Élesítéshez:** a Firebase-konzolban (Authentication → Sign-in method) be kell kapcsolni az **Anonymous** szolgáltatót.
  - **Megvalósítva (2026-12-11), 2026-12-16-tól felülírva a vendégmóddal:** a névtelen belépés megszűnt; a jogosultsági szabályok csak Google-fiókkal belépett játékost engednek olvasni és írni (`auth.token.firebase.sign_in_provider === 'google.com'`). Élesben a böngésző a belépést megjegyzi; az emulátoron csak a böngészőlap idejére, így két lap két teszt-fiók lehet (a belépési ablakban `Add new account`).
- A háttérszolgáltatás a **Firebase** (Authentication + Realtime Database); saját játékszerver nincs.

## Mi saját és mi közös

| Saját (játékosonként) | Közös |
|---|---|
| pénz, központi készlet és raktárkapacitás, tech tree, épületek, eladási tartalékok, szén-díj | a pálya és a díszítő elemek (a szoba `seed`-jéből) |
| **CO₂-szám** – ugyanazok a szabályok, mint egyjátékos módban: 100% = 6 240 pont, 15%-tól figyelmeztetés, 20%-nál kiesés ([game-dilemma](./game-dilemma.md#co₂-szám-a-hud-on)) | a játékidő |
| a köd a saját kibocsátásból (**jóváhagyva, 2026-12-12**) | az **időjárás**: mindenkinél ugyanakkor esik az eső és a hó, és ugyanúgy hat a szélturbinákra és a napelemekre |
| | a **piaci telítődés**: aki sokat ad el egy termékből, mindenkinek lenyomja az árát |

- A gáztisztító csak a **saját** épületek kibocsátását csökkenti.
- Más játékos épületét nem lehet lebontani, kikapcsolni, és nem lehet rá csatolmányt tenni; megnézni lehet. Az adatablak és a pálya jelzi a tulajdonost ([lehelyezett épület](./dashboard.md#tulajdonos-többjátékos-mód-jóváhagyva-2026-12-08)).

## Kezdés és hely a pályán

- Minden játékos a kezdő pumpjackkel és raktárral indul, **legalább 1000 mezőre** (5 km) a többiektől (jóváhagyva 2026-12-08; korábban 3000).
  - A távolság a pálya méretéé (`game/src/config/worldSizes.js` `homeSpacing`; 2026-12-17-ig egyetlen érték a `balance.js`-ben): a fenti 1000 mező a `medium` (5 km) pálya, a `tiny` 400, a `small` 700, a `large` 1400 mező. A szoba mérete a létrehozáskor dől el ([pályaméret](./new-game.md#pályaméret)), és a lobbyban a seed mellett látszik. A kezdőhelyek egy ekkora rácson vannak: az 1. játékos a (0, 0)-n, a 2–3. a szomszédos (1, 0) és (0, 1) helyen, a 4. a szemközti (2, 2) sarokban, az 5–8. a gyűrű többi helyén (3 × 3-as rács, a középső (1, 1) hely üres; döntés, 2026-12-15). A seed tengelyenként legfeljebb `homeJitter` (100) mezővel tolja őket, úgy, hogy két kezdőhely sosem kerül közelebb a beállított távolságnál. Három játékosig a kezdőhelyek ugyanazok, mint a 8 fős rács előtt.
  - A kezdőhelyek a szoba `seed`-jéből, a pálya méretéből és a játékosok számából számolódnak.
  - **Pályaváltozat (2026-12-17):** a szoba (`meta`, a szobalista bejegyzése) és minden játékos bejegyzése tárolja a pálya változatát (`mapVersion`); a szerver szabályai más változatú klienst nem engednek be a szobába, és a kliens sem lép be más változatú szobába (lefordított üzenettel). A pálya a lobbyban készül el, a `KÉSZ` és az indítás addig nem aktív ([lobby](./new-game.md#lobby)).
- Minden kezdőhely rajta van az úthálózaton: a kezdőépületek akkor is bekötést kapnak a legközelebbi települési úthoz, ha az 600 m-nél messzebb van, legfeljebb 2 km-re ([ipari utak](./buildings-and-tech-tree.md#települések-és-utak)).
- A játékosok sorrendje a lobby sorrendje (a létrehozó az első). A név és a szín a játékos profiljából jön (név#címke, a választott szín; ha ketten ugyanazt a színt választották, lásd [Közösség](#közösség)); profil nélküli régi szobában `N. JÁTÉKOS` és a sorrend szerinti szín (kék, narancs, lila, sárga, türkiz, rózsaszín, fehér, barna).
- **Nincs saját terület:** bárki építhet a másik játékos környékére is. Csak a foglalt mező és a meglévő távolsági szabály korlátoz. Ha ketten ugyanoda építenének, aki előbb adta ki a parancsot, az nyer; a másik hibaüzenetet kap.
- A kamera kezdetben a **saját területen** áll. A HUD kis játékoslistájáról és az irányítópult [`RANKING`](./dashboard.md#ranking-csak-többjátékos-módban) lapjáról a kamera **odaugorhat** bármelyik játékos kezdőhelyére.
- A HUD épületjelölői (a `BUILDINGS` oldal szem ikonja) **csak a saját épületeket** mutatják.

## Idő, sebesség, szünet

- Egyéni szünet nincs: a pause menü megnyitása többjátékos módban **nem állítja meg** a játékot (eltér az egyjátékos [pause menütől](./pause-menu.md)).
- **Nincs mentés (jóváhagyva, 2026-12-11):** a többjátékos játékot nem lehet menteni, a pause menüben nincs `MENTÉS` gomb. A `KILÉPÉS A FŐMENÜBE` csak azt kérdezi, hogy a játékos biztosan kilép-e (`MÉGSE` / `KILÉPÉS`), a mentésre nem ([pause menü](./pause-menu.md#többjátékos-módban)).
- **Sebességváltás (1×/2×/5×), közös szünet és folytatás szavazással:** bármelyik bent lévő játékos javasolhatja; 20 mp a szavazásra; **aki nem szavaz, igennel szavaz**; a bent lévők többsége kell; egyenlőségnél marad a régi állapot. Egyszerre egy szavazás fut; a kiesés utáni szavazás elsőbbséget kap.
- **Kiesés és visszatérés (jóváhagyva, 2026-12-11, a projekt gazdájának döntése):**
  - Aki **kilépett, vagy megszakadt a kapcsolata**, bármikor visszatérhet a játékba; a cége addig tovább fut. A játék nem vár rá (a korábbi 60 mp-es várakozás javaslata elmaradt).
  - Aki a **20% CO₂ miatt esett ki**, nem térhet vissza játékosként. **Megfigyelőként** bent maradhat: chatelhet, nézheti a többi játékost (a kamera bárhová mehet), de nem építhet, nem adhat el a piacon, nem javasolhat és nem szavazhat. Az épületei leállnak, nem termelnek.
- **Megvalósítva (2026-12-11, a projekt gazdájának kérésére):**
  - **Javaslat:** a HUD sebességgombja (1×/2×/5×), a szünet/folytatás gombja, valamint az 1/2/3 billentyű többjátékos módban **szavazást indít**, nem vált azonnal. A javasló üzenetet kap: `Szavazás indítva…`. A már futó sebességre nem lehet javasolni, és kiesett játékos nem javasolhat.
  - **A szavazóablak:** a HUD-sáv alatt, középen, mindenkinél: `Név#1234 javasolja: 5× sebesség` (vagy `szünet` / `folytatás`), az eddigi szavazatok (`1 igen, 0 nem (2 játékosból)`), a hátralévő idő, és aki még nem szavazott, annak `NEM` / `IGEN` gomb. A javasló szavazata igen.
  - **Döntés:** a szavazók száma a javaslatkor a játékban lévő, ki nem esett játékosok száma. Elfogadva, ha az igenek több mint a fele; elutasítva, ha a nemek legalább a fele (egyenlőségnél marad a régi). 20 mp után a hiányzó szavazatok igennek számítanak. Az eredményről mindenki üzenetet kap (`Elfogadva: 5× sebesség` / `Elutasítva: szünet (X javaslata)`).
  - **Hatás:** a döntés pillanata után 1,5 mp-cel, mindenkinél ugyanattól a tickből. Az idő minden böngészőben a szoba indításából és az elfogadott szavazásokból számolódik (`session/timeline.js`). Szünetben a HUD `SZÜNET` feliratot mutat, és az épületek animációja is áll.
  - **Egyszerre egy:** a következő szavazás csak az előző után 21,5 mp-cel indulhat. Ha valaki közben javasolna, üzenetet kap: `Már fut egy szavazás`.
  - **Adatok és szabályok:** `rooms/{kód}/voteSeq`, `votes/{k} = { by, kind, value, n, at }`, `ballots/{k}/{uid} = { yes, at }`. Csak a szoba játékosai írhatják. Egy játékos egyszer szavazhat, és csak a 20 mp-en belül.
  - **A parancsok ideje:** egy parancs akkor számít, ha a tickje a szoba órája szerint a beírás pillanatában (`at`, szerveridő) még előttünk volt. Ezt korábban a szabályok ellenőrizték 1× sebességre, most minden böngésző maga dönti el, ugyanúgy, és a késve írt parancsot mindenki kihagyja.
  - **A kiesés utáni szavazás** elsőbbséget kap: amíg fut, sebesség- és szünetjavaslatot nem lehet indítani (`Már fut egy szavazás`); egy már futó javaslat lezárul, és a hatása a megállás alatt is érvényes lesz (lásd [Kiesés és a játék vége](#kiesés-és-a-játék-vége)).
- A pause menü megnyitása nem állítja meg a játékot.

### Építés visszajelzése

**Megvalósítva (2026-12-11, a projekt gazdájának kérésére):** a lerakott épület parancsa a hálózattól függően kb. 1 mp múlva fut le. Addig a játékos nem marad visszajelzés nélkül:
- **Ellenőrzés helyben:** kattintáskor a játék helyben ellenőrzi a helyet és a pénzt, mint egyjátékos módban. Ha nem jó, azonnal üzenet jön, és a parancs el sem megy.
- **Megjelenés:** az épület valódi modellje azonnal megjelenik a helyén, 500 ms alatt 20%-ról teljes átlátszatlanságra nő, utána úgy áll, mintha már felépült volna. Ugyanez érvényes a rátétekre (kotró, járművek) is.
- **Engedély:** amikor a parancs lefut, a helyére a valódi épület kerül.
- **Elutasítás:** ha a parancs elbukik (közben más foglalta el a helyet, elfogyott a pénz, a szerver elutasította, vagy túl későn ért oda), az épület pirosra vált, 200 ms alatt elhalványul, és üzenet jelenik meg az okkal.
- **Válasz nélkül:** ha 15 mp alatt sem jön válasz, az épület ugyanígy eltűnik.

## Távollét

- A távol lévő játékos cége **tovább működik**: termel, fogy a készlete, nő a CO₂-ja, és ha eléri a 20%-ot, kiesik.
- A távollét és a kilépés nem kiesés: **csak a 20% CO₂** ejti ki a játékost (a projekt gazdájának döntése, 2026-12-11). A `KILÉPÉS A FŐMENÜBE` után a cég tovább termel, és a játékos akár nyerhet is; amíg a szoba létezik, vissza is térhet. Ezért két játékosnál a kilépés után a játék nem ér véget magától.
- **Elég, ha egy játékos bent van (a projekt gazdájának döntése, 2026-12-11):** a játék addig megy, amíg legalább egy játékos bent van; bárki bármikor visszaléphet. Ha a szoba létrehozója (host) lép ki a futó játékból, és más még bent van, a játék folytatódik. **Ha mindenki kilépett, a szoba megszűnik** (korábban: „ha senki nincs jelen, a játék áll”).
  - A játékidő a szoba órája (a szerveridő az indítás óta, a szavazásokkal); a visszatérő játékos gyorsítva utoléri a közben eltelt időt.
  - Megszűnés: aki utolsóként lép ki a `KILÉPÉS A FŐMENÜBE` gombbal, az törli a szobát. Ha az utolsó csak bezárta a lapját, a szoba 30 mp után üresnek számít, és a következő takarítás törli ([közösség](#közösség)).

## Kiesés és a játék vége

1. Akinek a CO₂-ja eléri a 20%-ot, **kiesik**: a `KIESTÉL` ablak jelenik meg neki (a túlélt napokkal), a cége leáll, **minden épülete eladásra kerül** (lásd lent), a pénze utána rögzül. Megfigyelőként maradhat és chatelhet, vagy kiléphet (a projekt gazdájának döntése, 2026-12-11; részletek lent). Ha a játék a kiesésével ér véget (egy játékos maradt), az eredménytáblát kapja.
2. **Minden kiesésnél** a játék megáll, és megkérdezi a bent maradtakat: „X kiesett. Folytatjátok a játékot?” (`FOLYTATÁS` / `BEFEJEZÉS`). A többség dönt; egyenlőségnél vége; aki 30 mp-ig nem szavaz, az folytatásnak számít.
3. Ha **csak egy játékos maradt**, a játék automatikusan véget ér. Ő nem esett ki, de az ő épületei is eladásra kerülnek; ugyanígy a játékosok szavazásával befejezett játékban minden még bent lévő játékosé.
   - **Eladás (a projekt gazdájának döntése, 2026-12-12):** minden épület és rátét (kotró, jármű) a **vételára felét** hozza (mint a bontás, egységenként lefelé kerekítve), és ez a játékos pénzéhez adódik; a kezdőépületek ingyenesek voltak, ezért nem hoznak semmit. Az eladott épületek **nem tűnnek el** a térképről: a helyüket foglalják, de soha többé nem termelnek, nem bocsátanak ki, nem kapcsolhatók és nem bonthatók. Az adatablak állapota `Eladva: végleg leállt`. A `KIESTÉL` ablak kiírja az eladás összegét, az eredménytábla pedig azt, hogy a pénz már tartalmazza az eladást. Egyjátékos módban nincs eladás.
4. A végén az eredménytábla az **összes** játékost (a kiesetteket is) a **pillanatnyi pénz** (az eladással együtt) szerint rangsorolja; egyenlőségnél a több túlélt nap dönt. Oszlopok: helyezés, név, pénz, túlélt napok, CO₂ %, kiesett-e.
5. Aki a `KILÉPÉS` gombbal kilép, **nem esik ki** (a projekt gazdájának döntése, 2026-12-11; korábban kiesettnek számított volna): a cége tovább termel, a rangsorban a többiekkel együtt szerepel, és amíg a szoba létezik, visszatérhet.

**Megvalósítva (2026-12-11):**
- **Megállás:** ha egy cég eléri a 20%-ot, és legalább két játékos marad versenyben, a játék minden böngészőben **ugyanannál a ticknél** megáll (a szimuláció maga áll meg, nem az óra). Az első böngésző, amely odaér, megnyitja a szavazást: `rooms/{kód}/outs/{tick} = { by, players: { uid: true }, n, at }`, a szavazatok `outBallots/{tick}/{uid} = { yes, at }` (igen = `FOLYTATÁS`). `n` a versenyben lévő, a játékban jelen lévő játékosok száma. Az óra a kiesés tickjénél áll, amíg a szavazás el nem dől (`session/timeline.js`).
- **Szavazóablak** a HUD-sáv alatt, minden más szavazás előtt: `X kiesett. Folytatjátok a játékot?`, az eddigi szavazatok, a hátralévő idő, és a versenyben lévőknek `BEFEJEZÉS` / `FOLYTATÁS`. **30 mp**; a hiányzó szavazat folytatás; egyenlőségnél vége. `FOLYTATÁS`: a döntés után 1,5 mp-cel a játék megy tovább (üzenet: `A játék folytatódik…`). `BEFEJEZÉS`: a játék a kiesés tickjénél véget ér.
- **Kiesett játékos (megfigyelő):** `KIESTÉL` ablak (a CO₂-határ, a túlélt napok, a megfigyelő mód magyarázata), `KILÉPÉS A FŐMENÜBE` vagy `MEGFIGYELŐKÉNT MARADOK`. Utána a HUD-on `MEGFIGYELŐ · kiestél: chatelhetsz és nézheted a többieket`. Nem építhet, nem adhat el, nem javasolhat és nem szavazhat (`Kiestél a játékból`); az épületei leálltak. A többiek üzenetet kapnak: `X kiesett: a CO₂-ja elérte a határt.`
- **Eredménytábla** (`VÉGE A JÁTÉKNAK`) mindenkinél, ha egy játékos maradt, vagy a játékosok a befejezésre szavaztak: helyezés, név, pénz, túlélt napok, CO₂ %, `BENT` / `KIESETT`; sorrend a pénz, egyenlőségnél a túlélt napok. Felette az ok (`Csak egy játékos maradt versenyben.` / `A játékosok a játék befejezésére szavaztak.`), és `VITATOTT…`, ha bármelyik nap érvényes állapotáról a két játékos vagy a döntetlen szabálya döntött (a napi szavazatokból számolva, mindenkinél ugyanúgy). `BEZÁRÁS` (a térkép és a chat marad), `FŐMENÜ` és (a játékosoknak) `ÚJ JÁTÉK EGYÜTT` ([lent](#a-játék-vége-új-játék-együtt)).
- Aki a kiesés előtti állapotot egy ellenőrzőpontból vagy a naplóból játssza újra (újratöltés, visszaállás), ugyanott áll meg, és a meglévő szavazás szerint megy tovább; a régi kiesésről nem kap újra ablakot.

### Nézőmód

**Jóváhagyva és megvalósítva (2026-12-17), a Firebase- és a Cloudflare/CrazyGames-változatban is** (a CrazyGames ajánlása: [06-multiplayer](../docs/crazy-games/requirements/06-multiplayer.md#guidelines-for-online-with-friends)):
- Futó játékba bárki beléphet kóddal, szobalinkkel, meghívóval vagy a CrazyGames felületéről. Aki nem játékosa a játéknak, **nézőként** lép be; a játék játékosai továbbra is játékosként térnek vissza (a megjegyzett játék nélkül is, kóddal).
- A néző a legutóbbi érvényes ellenőrzőpontból (vagy a seedből) indul, és a naplóból utoléri a szobát, mint a visszatérő játékos. Az első játékos cégét látja. A HUD-on: `NÉZŐ · a játék már futott: X cégét látod`.
- Nem ír semmit a szobába: nem épít, nem ad el, nem javasol és nem szavaz (`Nézőként nem építhetsz, nem adhatsz el és nem szavazhatsz`), nem jelöli magát online-nak (így a szoba törlésébe sem számít bele), nem ír napi hash-t és ellenőrzőpontot, és nem foglal helyet a szobában. Ha a saját állapota eltér az érvényestől, visszaáll rá, mint a játékosok.
- A szobachatet olvashatja, de nem írhat bele (`Nézőként olvashatod a chatet, de nem írhatsz`).
- A szabályok ugyanezt őrzik: a napló, a szavazások, az online jelölés és a chat írása csak a szoba játékosainak megengedett. A nézők száma nincs korlátozva.
- A futó játékot a CrazyGames-nek csatlakozhatónak jelenti (`isJoinable`), így a barátok a CG felületéről is beléphetnek nézőként.
- **Betelt lobby (2026-12-17):** egy betelt, még el nem indult lobbyba kóddal, linkkel vagy a listából nézőként lehet belépni. A néző látja a játékosokat és olvassa a chatet, de nem ír semmit, nem foglal helyet, és nem kap READY-, kirúgás-, láthatóság- vagy meghívógombot (`A lobby betelt: nézőként vagy itt…`). Ha közben felszabadul egy hely, a `BE JÁTÉKOSKÉNT` gombbal elfoglalhatja. A START után nézőként a játékba kerül.
- **Nyilvános lista (2026-12-17):** a listán a szabad helyes lobbyk (`BELÉPÉS`), a betelt lobbyk és a futó nyilvános játékok is szerepelnek (`NÉZÉS`; futó játéknál `JÁTÉKBAN · N`). A nyilvános szoba bejegyzése indításkor `running: true` jelzést kap, és csak a szoba törlésekor vagy priváttá tételekor kerül le. A gyors játék a futó játékokat és a betelt lobbykat kihagyja.
- **Szobakód a játékban:** a HUD `JÁTÉKOSOK` listájában, a cím alatt (`SZOBA: KÓD`, kattintásra a vágólapra másolja), hogy a többieknek el lehessen küldeni.

### A játék vége: új játék együtt

**Jóváhagyva és megvalósítva (2026-12-17), mindkét változatban** (CrazyGames-előírás körökre osztott játékokhoz):
- Az eredménytáblán a játékosoknak (a nézőknek nem) `ÚJ JÁTÉK EGYÜTT` gomb. Aki elsőként megnyomja, új lobbyt nyit a régi szoba nevével, létszámával és láthatóságával, új véletlen seeddel, és a kódját beírja a régi szobába: `rooms/{régi}/next = ÚJKÓD`.
- A többiek eredménytábláján ekkor megjelenik: `Új lobby várja a játék játékosait.`, a gomb felirata `BE AZ ÚJ LOBBYBA`; megnyomva ugyanabba a lobbyba kerülnek. Ha ketten egyszerre nyomják meg, a szabályok az elsőt tartják meg, a másik a saját lobbyját törli, és az elsőbe lép.
- A gomb után a játékos elhagyja a véget ért játékot (a profil elfelejti), és a lobbyba kerül, ahol a szokásos módon indul az új játék.
- Szabály: a `next` csak egyszer írható, csak a régi szoba játékosa írhatja, és csak egy olyan lobby kódjával, amelyet ő hozott létre. A régi szoba a `next`-tel együtt törlődik, amikor mindenki kilépett.
- Ha minden szobahely foglalt, a gomb a `Minden szoba foglalt…` hibát adja (a véget ért szoba is foglal egy helyet, amíg valaki bent van).

## Közös parancsnapló és hitelesség

- A játékállapotot senki nem írja közvetlenül: minden lépés (építés, bontás, eladás, feloldás, be/ki kapcsolás, tartalék, szavazás) **parancs** a szoba közös naplójában. A saját parancs **1 mp** késéssel hajtódik végre, hogy minden böngészőbe időben odaérjen.
  - Minden bejegyzés megmondja, melyik tickben (0,1 mp-es lépés) hajtódik végre: az író a saját tickje + 1 mp értéket írja be. A szerver csak a szoba játékosától, a saját nevében és futó játékban fogad el bejegyzést, így más nevében senki sem írhat. Hogy a bejegyzés időben jött-e, azt minden böngésző maga dönti el, ugyanúgy: ha a tickje a beírás pillanatában (`at`, szerveridő) a szoba órája szerint már elmúlt, mindenki kihagyja (2026-12-11 óta; korábban a szabályok ellenőrizték, 1× sebességre).
  - Egy tickben több parancs a bejegyzések kulcsának sorrendjében hajtódik végre, mindenkinél ugyanúgy.
  - **Naplókorlátok (2026-12-18, mindkét szerveren):** egy játékos tickenként legfeljebb egy parancsot írhat. A bejegyzés a játékos `rooms/{kód}/logAt/{uid} = { tick, id }` sorával együtt íródik, és a tickje nagyobb kell legyen az előzőnél; a második parancs ugyanabban a pillanatban a következő tickre kerül. A tick legfeljebb egy nappal (1200 tick) járhat a szoba 1× sebességű órája előtt. A parancsnak csak a típusa szerinti mezői lehetnek, korlátozott hosszal és értéktartománnyal. Így egy játékos nem töltheti meg az adatbázist kitalált bejegyzésekkel.
  - A saját épület lerakása után az épület 1 mp múlva jelenik meg. Ha a szimuláció elutasítja a parancsot (pl. nincs elég pénz, foglalt hely, másik játékos épülete), az ok rövid üzenetben jelenik meg.
  - Ha egy bejegyzés túl későn érkezik egy böngészőbe (a tickje már lefutott), az a böngésző a bejegyzés előtti legutóbbi érvényes ellenőrzőpontból (ha nincs, a seedből) újraépíti a játékot, és onnan lejátssza a naplót.
  - Aki később nyitja meg a játékot, vagy akinek a lapja lemaradt, gyorsítva utoléri a szoba idejét.
- **Minden böngésző minden játékost futtat** ugyanabból a naplóból, ugyanazzal a szimulációval. Ehhez a szimulációnak minden böngészőben **bitre azonos** eredményt kell adnia (determinizmus).
- Naponta mindenki közzéteszi az állapota ellenőrző összegét (hash). **Ahol a többség egyezik, az érvényes**; az eltérő böngésző visszaáll rá.
  - **Megvalósítva (2026-12-11):** a nap végén minden böngésző beírja a szavazatát: az állapot hash-ét és a játékosok pénzének mediánját (`rooms/{kód}/hashes/{nap}/{uid} = { h, m }`). A nap akkor dől el, ha **minden bent lévő** játékos (aki a játékban van, `online`) szavazott; aki kilépett, nem számít. Egy háttérbe tett böngészőlapon a játék nem fut, ezért az később szavaz: rá legfeljebb **2 percig** (egy játéknap) vár a többi, utána a meglévő szavazatok döntenek. Az 5 percen belül később érkező szavazatok még megváltoztathatják a döntést.
  - **Ellenőrzőpont:** az érvényes hash-ű böngészők közül a szoba sorrendjében első feltölti a nap állapotát (`rooms/{kód}/checkpoints/{nap} = { hash, tick, state }`, a `state` kanonikus JSON-szöveg). Csak létrehozni lehet, és csak azzal a hash-sel, amelyre az író aznap szavazott. **Korlátok (2026-12-12):** a kulcs a tick napja (`tick = nap × 1200`), a tick nem lehet több annál, ameddig a szoba 5× sebességgel az indulása óta eljuthatott (plusz egy nap), és a `state` legfeljebb 250 000 karakter (egy 3 órás, 4 fős játék állapota kb. 7 000). A napi hash kulcsa csak napszám lehet. Így egy játékos nem töltheti meg az adatbázist kitalált napokkal. Olvasáskor a böngésző ellenőrzi, hogy a szöveg hash-e a tárolt hash, és hogy ez a nap szavazatai szerint érvényes; más ellenőrzőpontot nem használ.
  - **Visszaállás:** az eltérő böngésző üzenetet kap (`A játékod a(z) n. nap végén eltér a többiekétől: a többség állapotának betöltése…`), megvárja a nap ellenőrzőpontját (legfeljebb 30 mp), abból újraindítja a játékot, és a naplóból utoléri a szobát (`A játékod visszaállt a többség n. napi állapotára.`). Naponta egyszer áll vissza; ha ugyanarra a napra újra eltér, vagy az ellenőrzőpont nem érkezik meg, csak a deszinkron üzenetet kapja.
  - Egy állapot kb. 10–20 KB (8 céggel, 6 óra után 13 KB), ezért **minden nap** ellenőrzőpontja megmarad, amíg a szoba él (nincs ritkítás).
  - **Két játékosnál** eltérés esetén a szoba létrehozójának állapota érvényes.
  - **Döntetlennél** (4 játékosnál 2–2, 6-nál 3–3, 8-nál 4–4) a két állapot közül az érvényes, amelyikben a játékosok pénzének **mediánja kisebb**; ha a két medián pontosan egyenlő, a szoba létrehozójáé.
  - Mindkét vitás esetben az eredménytábla „vitatott” jelzést kap.
  - Ha a legnagyobb csoportok holtversenye nem két egyforma fél (pl. 1–1–1), ugyanígy dönt: a kisebb medián, aztán a létrehozó állapota, végül (csak hogy mindenhol ugyanaz legyen) a kisebb hash-szöveg.
- A szimuláció **JavaScript**, és **egyetlen** szimulációs kód szolgálja ki az egyjátékos és a többjátékos módot. Tartalékok (részleges vagy teljes Rust/WebAssembly, a teljes szimuláció Web Workerben) a [terv 4.10 pontja](../plans/done/multiplayer-plan-firebase-only.md) szerint, csak mérhető ok esetén.

## Közösség

- **Profil:** az első belépéskor választott játékosnév (név#címke) és szín; a Google-fiók valódi neve nem jelenik meg mások előtt.
  - **Jóváhagyva (2026-12-11):** a játékos **Google-profilképe** a színes pötty helyett látszik (a fiók sarkában, a lobbyban, a HUD játékoslistáján és a `RANKING` lapon), a választott szín vékony gyűrűjében; kép nélkül, vagy amíg nem töltődött be, a színes pötty marad. A kép címe csatlakozáskor a szoba játékoslistájába kerül (`rooms/{kód}/players/{uid}/photo`); a szabályok csak `https://…googleusercontent.com/` címet engednek, és csak a játékos saját képét: azt, amelyet a belépési token `picture` mezője hordoz (`auth.token.picture`, 2026-12-12), így más, oda feltöltött kép nem állítható be. Az épületek tulajdonos-jelzése továbbra is a szín.
  - **Megvalósítva (2026-12-11):** `profiles/{uid} = { name, tag, color, photo? }`, `handles/{név_címke} = uid` (kisbetűs kulcs; a név#címke egyedi). A név 3–16 karakter: latin betű (ékezetes is: Latin-1 és Latin Extended-A), számjegy, egyes szóköz (az elején és a végén nem), `_` és `-`; trágár név nem választható (`net/profanity.js`). Más írásrendszer betűje, láthatatlan és írásirány-váltó karakter nem lehet benne, hogy egy név ne utánozhasson egy másikat; ezt a szabályok is őrzik (2026-12-12). A címke négy véletlen számjegy; névváltáskor a régi címke marad, ha szabad.
  - **Név#címke foglalása (2026-12-12):** `handles/{kulcs}` csak a játékos saját (új) profiljának név#címkéje lehet, abban az írásban, amely a profilt is írja; átnevezéskor és a profil törlésekor a régi név#címke ugyanabban az írásban felszabadul. Így senki nem foglalhat le neveket és címkéket előre. A szín a 8 játékosszín egyike.
  - Az első belépés után a névválasztó ablak nyílik, és amíg nincs név, a `TÖBBJÁTÉKOS` fül csak ezt kínálja. Később a jobb felső sarokban a névre kattintva a név és a szín módosítható.
  - A szobához csatlakozáskor a játékos neve és színe a szoba játékoslistájába kerül (`rooms/{kód}/players/{uid} = { joinedAt, name, color }`); a lobby, a HUD játékoslistája, a `RANKING` lap és a tulajdonos-jelzés ezt mutatja. Ha ketten ugyanazt a színt választották, a szoba sorrendjében az első megtartja, a következő az első szabad színt kapja (mindenkinél ugyanígy).
- **Barátok:** jelölés név#címke alapján, elfogadás, elutasítás, törlés, tiltás; online állapot (offline / online / lobbyban / játékban), csak barátoknak látható.
  - **CrazyGames-csomag (2026-12-17):** a barátok a játékos CG-barátai (`listFriends`, felírva: `cgFriends/{én}/{ő} = CG-név`, minden induláskor újra); név#címkés kérés ott nincs. A CG-barát úgy láthatja az állapotot és küldhet meghívót, mint egy barát, a tiltás mindkettőt megszünteti. A fiók törlése a listát is törli. Részletek: [CrazyGames-csomag](./crazygames.md#többjátékos-mód).
  - **Megvalósítva (2026-12-11):**
    - **Hol:** belépve, névvel a fiók sarkában (főmenü, új játék képernyő) `BARÁTOK` gomb. Függő kérésnél `BARÁTOK (n)`, kitöltve. A gomb a `BARÁTOK` ablakot nyitja; `Esc` vagy `X` zárja.
    - **Az ablak:** felül `BARÁT HOZZÁADÁSA NÉV#CÍMKE ALAPJÁN` mező (`Név#1234`) és `KÜLDÉS`; alatta egy görgethető lista.
      - `KÉRÉSEK (n)`: `ELFOGAD` / `ELUTASÍT` / `TILTÁS`.
      - `BARÁTOK (n)`: profilkép, név, állapot (`JÁTÉKBAN`, `LOBBYBAN`, `ONLINE`, `OFFLINE`, ebben a sorrendben), `TÖRLÉS` / `TILTÁS`.
      - `TILTOTTAK (n)`: `FELOLDÁS`.
      - A törlés és a tiltás megerősítéssel jár. Az eredmény (zöld) vagy a hiba (piros) a mező alatt látszik: rossz formátum, nincs ilyen játékos, saját maga, már barátok, általa tiltott játékos, nem küldhető.
    - **Kölcsönös kérés:** ha a másik már kért tőlünk, a mi kérésünk elfogadja az övét.
    - **Adatok:** `friendRequests/{címzett}/{küldő} = { at }`, a küldő példánya `sentRequests/{küldő}/{címzett} = { at }` (ugyanabban az írásban; aki a kérést törli, ezt is törli), `friends/{a}/{b} = { since }` (mindkét oldal egy írásban; a szabályok szerint csak együtt jöhet létre és szűnhet meg, így egyoldalú barátság nem marad, 2026-12-12), `blocks/{én}/{ő} = true`, `requestAt/{uid}` = az utolsó barátkérés ideje (játékosonként legfeljebb egy kérés 5 mp-enként, a szabályok őrzik; ha túl korán jön, a hiba: `Várj néhány másodpercet a következő kérés előtt.`, 2026-12-12), `status/{uid}/{lap} = { state, at }` (minden megnyitott lapnak, eszköznek saját bejegyzése van). A nevet, a színt és a képet a barát profiljából olvassa (a profil a Google-képet is tartja), így az átnevezés látszik.
    - **Tiltás (2026-12-11):** a letiltott játékos nem küldhet kérést, a barátság, a kérések és a köztük lévő meghívók megszűnnek, és a szobachatben az üzenetei egyáltalán nem látszanak annak, aki letiltotta (a projekt gazdájának döntése). A feloldás után újra látszanak.
    - **Szabályok:** kérést csak az küldhet, akit a címzett nem tiltott, és aki még nem barátja. Barátság csak függő kérés elfogadásával jön létre, és az elfogadó írás a kérést is törli (2026-12-12), így egy megtartott kéréssel a törölt barátság nem írható vissza; bármelyik fél megszüntetheti, és a törlés a köztük maradt kéréseket is viszi. Az állapotot csak a játékos maga és a barátai olvashatják.
    - **Állapot:** belépve `ONLINE`, a lobbyban `LOBBYBAN`, többjátékos játékban `JÁTÉKBAN`. Ha a kapcsolat megszakad vagy a lap bezárul, a szerver törli a lap bejegyzését. Kilépéskor az adott lapé azonnal törlődik. Egyjátékos játék közben `ONLINE`.
    - **Lejárat (2026-12-13):** egy nyitott lap 8 másodpercenként frissíti a bejegyzése idejét (`at`). Ha egy bejegyzés **20 másodpercnél** régebbi, a barátok úgy látják, mintha a lap be lenne zárva: a szerver törlése elmaradhat, és akkor a bejegyzés különben örökre ott maradna (2026-12-12-én így látszottak bent ragadt `JÁTÉKBAN` állapotok). A játékos bejelentkezéskor törli a saját lejárt bejegyzéseit; ha egy élő lapé is közéjük került (pl. háttérbe tett lap), a következő frissítése visszaírja. **Háttérben lévő lap:** ha egy lap 2 percnél tovább rejtve van (másik fül, kis méretre tett ablak), abbahagyja a frissítést, így legfeljebb 20 másodperc múlva `OFFLINE`-nak látszik; amikor újra előtérbe kerül, azonnal visszaírja a valós állapotát. (A böngésző egy sokáig rejtett lapot csak percenként futtat, ami az állapotot villogtatná, és a többjátékos játék háttérlapon úgysem fut.)
    - A lobby bezáráskori kilépése (`onDisconnect`) a saját útvonalain áll, nem az adatbázis gyökerén: a játék indulásakor törölt kilépés így nem viszi magával a lap állapotának törlését.
    - **Több lap, több eszköz (2026-12-11):** minden lap külön bejegyzést ír; a barátok a legmagasabbat látják (`JÁTÉKBAN` > `LOBBYBAN` > `ONLINE`), és `OFFLINE`-t csak akkor, ha a játékosnak egy lapja sincs nyitva. Egy lap bezárása így nem mutatja offline-nak azt, aki egy másik lapon vagy gépen még játszik.
    - A barát meghívása szobába: [lobby](./new-game.md#lobby) (2026-12-11).
    - **Elküldött kérések (2026-12-11):** a `BARÁTOK` ablakban `ELKÜLDÖTT KÉRÉSEK (n)` szakasz, soronként a címzett, `válaszra vár` és `VISSZAVON`. Elfogadáskor, elutasításkor és tiltáskor a sor eltűnik; a visszavont kérés a címzettnél is eltűnik.
- **Szobák:** létrehozás (név, láthatóság, 2–8 játékos, seed), meghívás barátnak vagy kóddal/linkkel, gyors játék, nyilvános szobalista, lobby „kész” jelzéssel ([új játék képernyő és lobby](./new-game.md#többjátékos-fül)).
  - **Megvalósítva (2026-12-11):** létrehozás névvel, létszámmal (2–8), seeddel és láthatósággal; csatlakozás kóddal, szobalinkkel (`?room=KÓD`) vagy a nyilvános listából; gyors játék; meghívó barátnak (felugró üzenet); lobby `KÉSZ` jelzéssel, kirúgással, indítás legalább 2 játékossal. A seed a lobbyban **nem** módosítható (a projekt gazdájának döntése). A létrehozó kilépése vagy lapjának bezárása megszünteti a szobát. Részletek: [új játék képernyő és lobby](./new-game.md#többjátékos-fül).
- **Legfeljebb 10 szoba egyszerre (jóváhagyva, 2026-12-08):** lobbyk és futó játékok együtt. Ha mind foglalt, a `SZOBA LÉTREHOZÁSA` hibaüzenetet ad (`Minden szoba foglalt. Csatlakozz egyhez a listából, vagy próbáld újra később.`); meglévő szobához csatlakozni ilyenkor is lehet. A korlátot a jogosultsági szabályok őrzik (10 szobahely, `slots/0..9`), nem csak a felület. **A CrazyGames-csomag szerverén 20 szoba (2026-12-17):** `slots/0..19`, a 10–19-es helyeket a szabályok csak a Cloudflare-szerver tokenjének (`auth.token.server`) engedik ([CrazyGames-csomag](./crazygames.md#többjátékos-mód)).
  - **A privát szoba kódja titok (2026-12-12):** a szobahelyek csak egyenként olvashatók, és egy hely csak akkor, ha a szobája nyilvános, vagy már üres (törölhető). Egy élő privát szoba kódja így nem olvasható ki a helyéből; a takarító böngésző az ilyen helyet foglaltnak veszi. A szobakód kriptográfiai véletlenszám (`crypto.getRandomValues`).
- **Az üres szoba törlődik (jóváhagyva, 2026-12-08):** ha mindenki kilépett, a szoba a naplójával, hash-eivel és listabejegyzésével együtt törlődik, a helye felszabadul. Üres a szoba, ha:
  - a lobbyban nincs játékos, vagy a létrehozó kilépett belőle (vagy bezárta a lapját): ez azonnal törli;
  - a futó játékban 30 mp-e senki nincs bent (aki a `KILÉPÉS A FŐMENÜBE` gombbal kilépett vagy bezárta a lapját, nincs bent; az indulás utáni első 30 mp-ben nem számít üresnek, amíg a lapok megnyitják a játékot);
  - a lobby 1 óra alatt sem indult el (a létrehozó lapja kilépés nélkül szűnt meg).
  - Saját szerver nincs, ezért a törlést egy böngésző végzi: aki utolsóként lép ki a gombbal, vagy ha az utolsó csak bezárta a lapját, a következő, aki megnyitja a `TÖBBJÁTÉKOS` fület vagy szobát hoz létre. Üres szobát a szabályok szerint bárki törölhet, nem üreset senki (a lobbyt a létrehozója igen).
  - Egy törölt játékba nem lehet visszatérni (a törlés a félbehagyott játékot is viszi). Amíg a szoba megvan, a játékosa visszatérhet ([visszatérés](#visszatérés-egy-futó-játékba)); a takarítás azt a szobát nem törli, amelyre a böngészőlap visszatérhet.

### CrazyGames: szoba, meghívás, azonnali játék (jóváhagyva, 2026-12-16)

Csak a CrazyGames-csomagban (docs/crazy-games/requirements/06-multiplayer.md); a Firebase- és a Cloudflare-változat webes buildjében ezek nem futnak, ott a `?room=KÓD` link marad.
- **Szobaállapot:** a lobbyban a játék jelenti a CG-nek a szobát (`roomId` = szobakód) és azt, hogy csatlakozható-e (amíg van szabad hely); a meghívási paraméter a szobakód (`room`). **A futó játék 2026-12-17-től csatlakozható**, [nézőként](#nézőmód). Kilépéskor a játék jelzi, hogy a játékos elhagyta a szobát.
- **Meghívólink:** a lobby `LINK MÁSOLÁSA` gombja és az e-mailes meghívó a CG meghívólinkjét adja.
- **Indítás meghívóból:** ha a CG meghívóval indítja a játékot, a játék a többjátékos fülre ugrik, és a belépés után a szobába lép.
- **Azonnali többjátékos mód:** ha a CG így indítja (`isInstantMultiplayer`), a játék a belépés után egy új, privát szobát nyit alapbeállításokkal; a játékos azonnal meghívható.
- **Csatlakozás a CG felületéről játék közben:** a menükből a játék azonnal átlép a barát szobájába. Futó játékból vagy a saját lobbyjából előbb rákérdez (a meghívóablak, ugyanazokkal a figyelmeztetésekkel, mint egy barát meghívójánál).
- **Chat:** ha a CG beállításai kikapcsolják (`disableChat`), a szobachat nem tölt be üzenetet, nem küld, csak kiírja, hogy ki van kapcsolva.
- **Csatlakozás futó játékba és a játék vége:** [nézőmód](#nézőmód) és [új játék együtt](#a-játék-vége-új-játék-együtt), mindkét változatban.
- **Játékosnév:** a CG-csomagban a nevet a játék adja (a CG-felhasználónév, vendégnek `Guest`), lásd [CrazyGames-csomag](./crazygames.md#fiók-mentés).
- A CG-csomag többi viselkedése (SDK-események, nyelv, reklám, fiók): [CrazyGames-csomag](./crazygames.md).

### Visszatérés egy futó játékba

- **Megvalósítva (2026-12-11):** a játékos fiókja megjegyzi a futó játéka szobakódját (`private/{uid}/game`; 2026-12-11-től nem a nyilvános profilban, mert abból bárki megtudhatta volna, melyik játékban van valaki: csak a játékos maga olvashatja), így bármelyik böngészőből és gépről vissza lehet térni ugyanazzal a Google-fiókkal. Az oldal újratöltése, a kapcsolat megszakadása vagy egy másik gépen való belépés után az `ÚJ JÁTÉK` → `TÖBBJÁTÉKOS` fülön a nyilvános szobák felett sáv jelenik meg: `A(Z) KÓD JÁTÉKOD MÉG FUT` és `VISSZATÉRÉS A JÁTÉKBA`. Ugyanez a szobakóddal is működik.
- A visszatérő böngésző a legutóbbi érvényes ellenőrzőpontból indul (ha még nincs, a seedből), csak az utána következő naplót olvassa, és gyorsítva utoléri a szobát.
- **A `KILÉPÉS A FŐMENÜBE` után is vissza lehet térni (a projekt gazdájának döntése, 2026-12-11), amíg a szoba létezik:** a profil továbbra is megjegyzi a játékot, így a fülön ott a `VISSZATÉRÉS A JÁTÉKBA` sáv, és kóddal is vissza lehet lépni. Ha utolsóként lép ki (senki sem marad bent), a szoba törlődik, és nincs hová visszatérni. A játék vége (eredménytábla) után a profil elfelejti a játékot. A kilépés előtti kérdés ezt írja: `… Visszatérhetsz, amíg a szoba létezik …`.
- **Chat:** szobachat (lobby és játék), max. 200 karakter, 1 üzenet/mp. **Közvetlen (privát) üzenet nincs (a projekt gazdájának döntése, 2026-12-11).**
  - **Megvalósítva (2026-12-11):**
    - **Egy beszélgetés:** nincs külön lobby chat (a projekt gazdájának döntése, 2026-12-11). A szoba chatje a lobbyban indul, és a játékban ugyanaz folytatódik.
    - **A lobbyban:** `SZOBACHAT` oszlop a képernyő jobb oldalán (240–300 px széles). A `BARÁTOK MEGHÍVÁSA` ablak alatt a mező el van rejtve.
    - **A játékban:** a HUD összecsukható játékoslistájában, a játékosnevek alatt. A lista többjátékos módban szélesebb (300 px).
    - **Üzenetek:** a küldő profilképe (nincs név), alatta az időpont (`14:05`) és a szöveg. A legújabb van alul; görgővel lehet a régebbiekhez görgetni, a `▾` gomb visszaugrik a legújabbhoz. A szoba utolsó 50 üzenete látszik.
    - **Írás:** a lista alján lévő mezőbe, Enterrel lehet küldeni. A mező csak a sikeres küldés után ürül ki; az elutasított üzenet benne marad (2026-12-11). Aki már nincs a szobában (kilépett, kirúgták), annak az üzenetei szürke pöttyel látszanak, hogy ne lehessen egy másik játékossal összetéveszteni őket. A mező menük és az irányítópult alatt el van rejtve. Összecsukott listánál a fejléc mutatja az olvasatlan üzeneteket: `JÁTÉKOSOK · 3 új`.
    - **Adatok és szabályok:** `rooms/{kód}/chat/{id} = { uid, body, at }`, `chatAt/{uid} = { at, id }` (az utolsó üzenet ideje és kulcsa; a szabályok így írásonként egy üzenetet engednek, 2026-12-12). Csak a szoba játékosai írhatják; olvasni a szoba többi adatához hasonlóan bárki tudja, aki belépett és ismeri a szobakódot (a projekt gazdájának döntése, 2026-12-11). 1–200 karakter, legfeljebb 1 üzenet/mp. A trágár szavak megjelenítéskor csillagozva látszanak. A kiesett játékos is írhat.
  - **Kötelező trágárságszűrő, két nyelven (angol és magyar):** a trágár szavak csillagozva jelennek meg, trágár játékosnév és mentésnév nem választható. **Megerősítve 2026-12-11 (a projekt gazdájának kérésére):**
    - **Ragozott és összetett alakok:** a szótöveket a szó belsejében is keresi, így a ragozott és összetett alakokat is megfogja („kibaszott”, „faszfej”, „szarság”, „motherfucker”).
    - **Kivétellista:** az ártatlan szavak, amelyekben egy szótő benne van, nem csillagozódnak („császár”, „szarvas”, „faszén”, „cocktail”, „knight”).
    - **Rövid tövek:** csak önálló szóként számítanak, a felsorolt végződéseikkel („seggfej”, „seggbe”, de nem „egység”, „segéd”).
    - **Álcázás:** a betűcseréket (`0→o`, `4→a`, `$→s` …), a kis- és nagybetűt, az ékezeteket és az ismételt betűket figyelmen kívül hagyja („kúúrva”, „SZAAAR”). A szétírt betűket („k u r v a”, „f.u.c.k”) együtt olvassa és csillagozza.
    - **Mi nincs a listán:** a népcsoportok neve és az enyhe szavak, hogy ne akadjanak fenn rendes mondatok. A listák a `game/src/net/profanity.js` fájlban bővíthetők.
    - **Tövek, amelyek csak önálló szóként számítanak (2026-12-11):** a „nazi” és a „szop” gyakran áll rendes szavakban („gimnázium”, „szoprán”, „szoba”), ezért csak önálló szóként, a felsorolt végződéseikkel szűrődnek; a „leszop” tő bárhol. A fa-összetételek („faszerkezet”, „faszállítás”, „faszék”), a „basszus”, a „pinakotéka”, a „Tiszarét”, a „Wankel”, a „Babcock”, a „cockney”, a „retardant” és a „pedológia” a kivétellistán van.
    - **Nevek három szinten (a projekt gazdájának döntése, 2026-12-11):**
      - **Választáskor:** a kliens a teljes szűrővel ellenőrzi a játékosnevet, a szobanevet és a mentésnevet.
      - **A szabályokban:** a profilnév (`profiles/{uid}/name`) és a szobanév (`rooms/{kód}/meta/name`, `publicRooms/{kód}/name`) nem tartalmazhatja a leggyakoribb trágár töveket (rövid lista, kis- és nagybetűtől függetlenül; normalizálás nélkül, így csak a durva eseteket fogja meg). A szoba játékoslistájában a név (`players/{uid}/name`) és a nyilvános lista `creatorName` mezője csak a játékos saját profiljának név#címkéje lehet, így más nevét sem lehet felvenni.
      - **Megjelenítéskor:** minden név és szobanév csillagozva jelenik meg, ha trágár (a név része; a címke marad): lobby, HUD, `RANKING`, eredménytábla, barátlista, meghívók, nyilvános szobalista. Így a régebben választott vagy a kliens megkerülésével írt nevek sem látszanak; kötelező átnevezés és jelentés gomb nincs.
    - **Teszt:** `npm run profanitytest` (emulátor nélkül): 73 trágár alak fennakad, 233 rendes magyar és angol szó (ipar, energia, természet, zene, iskola, helynevek) nem.
    - **Ismert korlát:** az összevont betűk miatt az „ass” nem szűrhető (az „as”-sal esne egybe), és Niger ország neve is csillagos lesz (a „nigger” normalizált alakja). A `0` → `o` csere miatt az „F0ck” nem akad fenn.

## Adatvédelem: fiók törlése

**Megvalósítva (2026-12-11, 10. fázis):** a fiók és minden adata a játékból törölhető. Saját szerver nincs, így a böngésző végzi (`game/src/net/account.js`, `net/connection.js` `deleteAccount`).
- **Hol:** a jobb felső sarokban a névre kattintva nyíló `JÁTÉKOSNEVED` ablakban `FIÓK TÖRLÉSE` (piros). Utána megerősítő ablak: `TÖRLÖD A FIÓKODAT?`, mi törlődik, `MÉGSE` / `VÉGLEGES TÖRLÉS`. Az első névválasztáskor a gomb nincs ott.
- **Menete:**
  1. A Google felugró ablakban megerősítteti a fiókot (a Firebase a fiók törléséhez friss belépést kér). Ha a játékos bezárja, semmi sem törlődik (`A megerősítő ablak bezárult: semmi sem törlődött.`).
  2. Ha a játékos egy futó játékban van, kilép belőle (a cége a többi játékos gépén tovább fut, amíg a szoba él).
  3. Egyetlen írással törlődik: a profil és a név#címke (a név újra szabad lesz), a megjegyzett futó játék, a felhős mentések, az online állapot, a legutóbbi barátkérés ideje, a barátságok **mindkét oldala**, a küldött és kapott barátkérések mindkét oldala, a tiltásai, a kapott meghívók és a barátainak küldött meghívók.
  4. Végül a belépési (Firebase Auth) fiók. A képernyő kijelentkezett állapotba vált: `A fiókod és minden adata törlődött.`
- **Ami marad:** más játékos tiltása erről a fiókról (a másik játékos adata, csak az azonosító van benne), és a még élő szobák naplója, chatje, hash-ei, játékoslistája; ezek a szobával együtt törlődnek, amikor mindenki kilépett.
- Közvetlen üzenet nincs, így azt nem kell törölni.
- **CrazyGames-csomag (2026-12-17):** a fiók a CrazyGames-é, ezért a gomb `JÁTÉKADATOK TÖRLÉSE`, a megerősítő ablak `TÖRLÖD A JÁTÉKADATAIDAT?`. Ugyanazok az adatok törlődnek, Google-megerősítés nincs. Utána a játék kijelentkezett állapot nélkül, azonnal újra belépteti a játékost a CG-fiókjával (a vendéget új vendégként), és a CG-névvel új profilt kap: `A játékadataid törlődtek. A CrazyGames-fiókoddal újra be vagy lépve.` A Firebase-változatban a `FIÓK TÖRLÉSE` és a névválasztás változatlan.

## Üzemeltetés: költség és kapcsolatok

**Becslés (2026-12-11, 10. fázis):** a Realtime Database ingyenes (Spark) csomagjának korlátai: **100 egyidejű kapcsolat**, 1 GB tárolt adat, havi 10 GB letöltés.
- **Kapcsolatok:** minden bejelentkezett böngészőlap, amely a Firebase-t megnyitotta (`ÚJ JÁTÉK` képernyő, lobby, többjátékos játék), egy kapcsolat. A 10 szoba × 8 játékos 80 kapcsolat, a menükben lévőkkel együtt a 100 elérhető. Ha betelt, az új böngésző nem kapcsolódik (a játék kapcsolódási hibát mutat), a bent lévők tovább játszanak. A fizetős (Blaze) csomagban adatbázisonként 200 000 a korlát.
- **Letöltés:** a böngészők csak a saját szobájuk naplóját, szavazásait, napi hash-eit és chatjét követik; az ellenőrzőpontot (kb. 13 KB) csak a visszaálló vagy visszatérő böngésző tölti le. Egy parancs kb. 150 bájt. Ha egy 8 fős szobában mindenki percenként kb. 2 parancsot ad, a napló óránként kb. 150 KB, amit mind a 8 böngésző letölt: kb. **1,5 MB szobánként és óránként**. A havi 10 GB így kb. 6 000 teli szoba-óra.
- **Tárolás:** egy szoba óránként kb. 0,5 MB-ot ír (napló és 30 ellenőrzőpont); ez a szobával együtt törlődik. A felhős mentések fiókonként legfeljebb 10 × kb. 50 KB; a szabályok mentésenként legfeljebb 250 000 karaktert engednek (2026-12-12, korábban 2 MB).
- **Visszaélés ellen (2026-12-12):**
  - **App Check (reCAPTCHA v3, 2026-12-12):** a játék bekapcsolja, ha a `VITE_FIREBASE_APPCHECK_KEY` meg van adva (`game/.env.local`, a Pages buildben a repository változója); az emulátoron nem. Vele a Firebase csak a játék böngészőjéből fogad kérést, nem egy scriptből, amely a nyilvános webes beállításokat használja. A reCAPTCHA v3 kulcs (`Turnin' Green App Check`, domain `bzzyfmly.github.io`, havi 10 000 ellenőrzésig ingyenes, számlázás nélkül) elkészült, a site key a repository `VITE_FIREBASE_APPCHECK_KEY` változójában van (2026-12-12). **A projekt gazdájának teendője:** Firebase konzol → App Check → Apps → `turning-green-web` → reCAPTCHA → a secret key bemásolása, mentés; telepítés után a forgalom figyelése, majd Realtime Database és Authentication → **Enforce**.
  - **API kulcs:** Google Cloud konzol → APIs & Services → Credentials → a böngészőkulcs korlátozása a játék címére (HTTP referrer), és Firebase Auth → Authorized domains csak a valódi címekkel. (A projekt gazdájának teendője.)
  - **Ismert korlátok:** az oldalankénti online-állapot bejegyzéseknek nincs darabszám-korlátja (a kapcsolat bontásakor törlődnek); a 100 egyidejű kapcsolat (Spark) egy támadóval betelhet, ezért élesben a Blaze csomag és költségriasztás javasolt. A napló korlátos (tickenként egy parancs, 2026-12-18).
- **A Cloudflare-szerver védelmei (2026-12-18, [javítási terv](../plans/done/backend-security-fix-plan.md)):**
  - Az útvonalak és kulcsok ellenőrzöttek (nincs `__proto__`, `constructor`, `prototype`, tiltott karakter, legfeljebb 768 bájt és 32 szint); egy hibás üzenet hibaválaszt kap, a kapcsolat él.
  - A token nem kerül címbe: a WebSocket első üzenete `{ t: 'auth', token }` (5 mp-en belül), a `whoami` POST-törzsben kapja. A régebbi kliens címbeli tokenjét a szerver átmenetileg még elfogadja.
  - A vendégtoken 90 napig érvényes, a játék minden indításkor megújítja (`POST /api/guest/renew`), így aki 90 napon belül visszatér, megtartja az azonosítóját.
  - Korlátok címenként: legfeljebb 16 nyitott kapcsolat, percenként 20 új kapcsolat, óránként 10 új vendég; minden kapcsolat együtt másodpercenként legfeljebb 5000 üzenetet küldhet. Egy kapcsolat legfeljebb 32 onDisconnect-műveletet tarthat, egyenként legfeljebb 16 kB-ot. A tárolt adat 40 MB fölött csak törlést fogad (`quota`).
  - Egy írás csak az útvonalain lévő csomópontokat másolja; ha egy követés olvasási joga megszűnik (pl. letiltás), a szerver megszünteti.
  - A CrazyGames-kulcsokat ismeretlen kulcsazonosítónál újra letölti, legfeljebb percenként. Élesben a CrazyGames játékkeret címe és a `localhost` engedett (a csomag helyi tesztjéhez, döntés 2026-12-18).
- **Figyelés (a projekt gazdájának teendője, élesítés előtt):**
  - Firebase konzol → Realtime Database → **Használat** (Usage) lap: egyidejű kapcsolatok, tárolt adat, letöltés; érdemes hetente ránézni, és bármelyik korlát 80%-ánál dönteni a fizetős csomagról.
  - A tényleges forgalom mérése egy játék közben: `npx --yes firebase-tools@latest database:profile` (a valódi projekten, csak olvas).
  - Fizetős csomagnál: költségkeret-riasztás (Google Cloud Billing → Budgets & alerts) és a Cloud Monitoringban riasztás az aktív kapcsolatok számára.
- A becslést az első éles játékok után a `database:profile` mérésével ellenőrizni kell.

## Nyitott kérdések (2026-12-11)

1. ~~Kilépés és visszatérés~~ – eldöntve 2026-12-11: a gombbal kilépett is visszatérhet, amíg a szoba létezik ([visszatérés](#visszatérés-egy-futó-játékba)).
2. ~~A kilépő kiesik-e?~~ – eldöntve 2026-12-11: nem esik ki, a cége tovább termel, nyerhet is ([távollét](#távollét)).
3. ~~Ha senki nincs jelen~~ – eldöntve 2026-12-11: elég, ha egy játékos bent van; ha mindenki kilépett, a szoba megszűnik ([távollét](#távollét)).
4. **Egy játékos egyszerre egy szobában (javaslat, [új játék](./new-game.md#belépve)).** Nincs kikényszerítve: egy játékos több lobbyban is lehet egyszerre.

## Helyi tesztelés

- A `game/` mappában az **`npm run dev`** (régi neve `npm run mp`, az is működik) egy terminálban elindítja a Firebase-emulátort (Auth 9099, Realtime Database 9000, felület 4000; Java 11+ kell) és a játékot (`npm run dev:game`). Ha az emulátor már fut, csak a játékot indítja; ha a `.env.local`-ban nincs `VITE_FIREBASE_EMULATOR=1`, vagy az emulátor nem indul el (pl. nincs Java), a játék emulátor nélkül indul. Ctrl+C mindkettőt leállítja.
- **Másik gépről is (2026-12-11):** a játék és az emulátorok a helyi hálózat felé is figyelnek (Vite `--host`, `firebase.json`: `0.0.0.0`). A másik gép a terminálban kiírt `Network:` címet nyitja meg (pl. `http://192.168.1.226:5173/`); a játék az emulátort ugyanazon a gépen keresi, ahonnan az oldal jött. A Windows tűzfalnak az első indításkor engedélyezni kell a Node és a Java bejövő kapcsolatait (privát hálózaton), különben a másik gép nem éri el az 5173-as, 9000-es és 9099-es portot. A fejlesztői szerver így a hálózat minden gépéről elérhető, nyilvános Wi-Fi-n ne fusson.
- Külön is indítható: `npm run emulators`, majd `npm run dev:game`.
- Két böngészőlapban vagy két gépen: `ÚJ JÁTÉK` → `TÖBBJÁTÉKOS` → az egyikben `SZOBA LÉTREHOZÁSA`, a másikban csatlakozás a listából vagy a kóddal, aztán `JÁTÉK INDÍTÁSA`.
- **`npm run nettest`** (futó emulátor mellett): két-három kliens a szobákat, a nyilvános listát, a láthatóságot, a parancsnaplót és a jogosultsági szabályokat ellenőrzi, és hogy a két kliens állapota ugyanannál a ticknél ugyanazt a hash-t adja.
- **`npm run rulestest`** (futó emulátor mellett, 2026-12-11): a jogosultsági szabályok csomópontonként (minden felső szintű csomópont és a szoba minden ága): ki olvashatja és írhatja, és hogy idegen, más szoba játékosa vagy névtelen fiók nem; továbbá a fiók törlése. A `database.rules.json` minden módosítása után ezt és a `nettest`-et is futtatni kell.
- A Firebase-beállítások helye `game/.env.local` (minta: `game/.env.example`); a `VITE_FIREBASE_EMULATOR=1` az emulátorra kapcsol. A jogosultsági szabályok a gyökér `database.rules.json`-jában vannak; az emulátor ezeket használja.

## Éles változat

- **Google-belépés élesben (2026-12-11):** a Firebase-konzolban (Authentication → Sign-in method) a **Google** szolgáltató be van kapcsolva, az Authorized domains között a GitHub Pages domainje (és a `localhost`) szerepel.
- **A jogosultsági szabályok élesben (2026-12-12):** a `database.rules.json` jelenlegi változata (a 2026-12-12-es biztonsági javításokkal és korlátokkal) ki van téve a `turning-green-game` projektre, és az App Check reCAPTCHA v3 titkos kulcsa be van állítva. A szabályok minden módosítása után a játék és a szabályok **együtt** menjenek ki: a régi kliens írásait az új szabályok elutasíthatják.
- A GitHub Pages build a repó **változóiból** (Settings → Secrets and variables → Actions → Variables: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, és az App Check site key: `VITE_FIREBASE_APPCHECK_KEY`) kapja a Firebase-beállításokat. Ezek nem titkok: a projektet azonosítják, a hozzáférést a szabályok védik. Ahol nincsenek beállítva (pl. egy másik fork), a játék egyjátékos marad.
- Projekt: `turning-green-game`, Realtime Database `europe-west1`. A szabályokat (`database.rules.json`) a `firebase deploy --only database` teszi ki; csak a projekt gazdájának kérésére.
- **Ismert korlátok (2026-12-11):** a háttérbe tett lapon a játék nem fut (visszatéréskor utoléri a szobát); legfeljebb 10 szoba × 8 játékos; az ingyenes (Spark) csomag legfeljebb 100 egyidejű kapcsolatot enged.

## Elfogadási feltételek

1. Az egyjátékos mód a többjátékos mód nélkül, Firebase-beállítás nélkül is változatlanul működik és buildel.
2. A felület minden játékmódosító lépése parancsként megy a szimulációhoz (`src/sim/commands.js`); a felület nem hívja közvetlenül a szimuláció módosító függvényeit.
3. A `npm run determinism` (a `game/` mappában) zöld: a `src/sim/` és a `src/config/` nem használ böngészőfüggő matematikát; egy botos játék naplójának lejátszása és egy ellenőrzőpontból folytatott futás napról napra ugyanazt a hash-t adja.
4. A [`study/multiplayer-ledger/`](../study/multiplayer-ledger/) oldal Chrome-ban, Edge-ben és Firefoxban, a fő szálon és Web Workerben is a Node-ban kapott hash-t mutatja.
5. Két-három böngészőből egy szobában játszva mindenki ugyanazokat az épületeket, pénzeket és CO₂-értékeket látja; egy szándékosan elrontott kliens a többség állapotára áll vissza.
6. Kiesésnél, sebesség- és szünetjavaslatnál a szavazás a fenti szabályok szerint dől el, mindenkinél ugyanúgy.
7. Az `npm run nettest` futó emulátor mellett zöld: más nevében és a szobán kívülről írt parancsot a szerver elutasítja, a múltba írt parancsot minden böngésző kihagyja; a két kliens ugyanannál a ticknél ugyanazt a hash-t adja; egy elrontott kliens a létrehozó ellenőrzőpontjára áll vissza; ellenőrzőpontot felülírni, más hash-sel vagy a szobán kívülről írni nem lehet; a visszatérő kliens az ellenőrzőpontból indulva ugyanazt a hash-t adja.
8. Négy és nyolc játékosnál bármely két kezdőhely legalább a pályaméret `homeSpacing` értékére van egymástól, és minden kezdőhelynek van útja egy településhez (`npm run simulate`).
11. Régi (pályaváltozat nélküli) vagy más változatú kliens nem léphet be egy szobába; a pályaméret változása visszavonja a `KÉSZ` jelzést (`npm run nettest` és `npm run nettest:cf`).
9. A 11. szoba létrehozását a szerver elutasítja; a lobbyt elhagyó létrehozó és a játékot utolsóként elhagyó játékos után a szoba törlődik, a helye felszabadul (`npm run nettest`).
10. Futó játékba kívülről belépő néző hely és online jelölés nélkül olvassa a játékot; parancsot, szavazást, napi hash-t nem ír (`npm run nettest` és `npm run nettest:cf`).
11. Az `ÚJ JÁTÉK EGYÜTT` után a szoba két játékosa ugyanabba az új lobbyba kerül; a `next` csak egyszer és csak a szoba játékosától írható (`npm run nettest` és `npm run nettest:cf`).
