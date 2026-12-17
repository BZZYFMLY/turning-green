# Terv: mobilos játék (a reszponzív felület második lépése)

> **Állapot:** 2026-12-16. **Jóváhagyva az irány: lesz mobilos, érintéses vezérlés** ([`spec/main-menu.md`](../spec/main-menu.md#mobil-eszközök)). A részletek javaslatok. Az első lépés, a [reszponzív felület](./done/responsive-ui-plan.md) asztali gépen kész: a felület 800×400 CSS px-től Full HD-ig skálázódik. A **(döntés kell)** jelölésű pontokról a projekt gazdája dönt, mielőtt a specbe kerülnek.
>
> Munkaigény-jelölés: **S** ≤ 1 nap · **M** 2–4 nap · **L** 1 hét vagy több.

## 1. Cél

A játék telefonon és táblagépen is játszható legyen, a CrazyGames mobilos oldalán és appjában is.

- Ma a spec szerint mobilon csak egy tájékoztató képernyő jelenik meg, és a játék be sem töltődik ([`spec/main-menu.md`](../spec/main-menu.md#mobil-eszközök)).
- A CG mobilos követelményei ([02-technical](../docs/crazy-games/requirements/02-technical.md#mobile-game-requirements), [03-gameplay](../docs/crazy-games/requirements/03-gameplay.md)):
  - egér, billentyűzet **és érintés** is működjön;
  - a mobil kezdőlapra csak **≤ 20 MB kezdeti letöltés** kerülhet (most a teljes csomag 21,6 MB);
  - a mobilos vezérlés a **CG eszközfelismerése** (`SDK.user.systemInfo`) alapján jelenjen meg, ne az érintés felismeréséből, mert sok laptopnak érintőképernyője van;
  - a tájolást a CG-portálon kell megadni: a CG kéri a felhasználót, hogy forgassa el a készüléket, saját tájolászár nem kell;
  - a CG appban a játék teljes képernyőn fut, a biztonsági sávokra (safe area) figyelni kell;
  - az appban a hang a háttérből visszatérve csak érintésre indul újra (`AudioContext.resume()` egy `touchend`-ben).
- A CG legkisebb mobilos mérete **800×450 px** (fekvő). Ez a mai 800×400-as mérethatáron belül van.

## 2. Kiindulópont

| Terület | Ma | Mobilon kell |
|---|---|---|
| Kamera | bal húzás: mozgatás, jobb húzás: forgatás és döntés, görgő: nagyítás, WASD / nyilak | egy ujj: mozgatás; két ujj: csípés (nagyítás), elforgatás és együtt húzás (döntés) |
| Kijelölés, építés | kattintás; jobb gomb: építés vége; R / Shift+R: forgatás; Shift: többször építés | koppintás; képernyőgombok az építés végére és a forgatásra |
| Gyorsbillentyűk | Tab: dashboard, Esc: menü, 1 / 2 / 3: sebesség | mindhez van már képernyőgomb (HUD); az Esc helyett a szünet gomb |
| Görgethető listák | egérgörgő | ujjal húzás (dashboard-listák, WIKI, tech tree, chat) |
| Szövegmező | DOM `<input>` a vászon fölött (`ui/domInput.js`) | a képernyő-billentyűzet ne takarja el: a mező a látható rész fölé kerüljön |
| Felület | 11 CSS px-es betűminimum, 0,72–1,2-es skála | **érintési célterület legalább 44 CSS px** (gombok, csúszkák, lista sorai) |
| Teljesítmény | alapértelmezés: távoli látótávolság, ultra részecskék, közepes árnyék | gyengébb alapbeállítások mobilon, a `settings.weak` mintájára |

## 3. Javasolt megoldás

### 3.1 Eszközfelismerés és a mobil kapu (S)

- A CG-buildben a `SDK.user.systemInfo.device.type` (`desktop` / `mobile` / `tablet`) dönt; a web-buildben marad a mai felismerés ([`spec/main-menu.md`](../spec/main-menu.md#mobil-eszközök)).
- A mobil tájékoztató képernyő megszűnik; helyette mobil mód: érintéses vezérlés és mobil alapbeállítások.
- **(döntés kell)** A web-buildben (GitHub Pages) is engedjük a mobilt, vagy csak a CG-buildben?

### 3.2 Érintéses kamera és kijelölés (M)

- Egy ujj húzása: a kamera mozgatása (ma is így működik a bal egérgombbal).
- Két ujj: csípés a nagyításhoz, csavarás a forgatáshoz, két ujj együtt fel–le: döntés.
- Koppintás: kijelölés vagy építés; a mai `DRAG_THRESHOLD` dönti el, koppintás volt-e vagy húzás.
- Építés közben képernyőgombok: **FORGATÁS** és **KÉSZ** (a jobb gomb és az R helyett). A Shift-es többszörös építés helyett az építés aktív marad, amíg a KÉSZ-re nem koppint.
- A rámutatás (hover) érintésen nincs: az építés előnézete az utolsó koppintás helyén marad, és a kijelölt mező a második koppintásra épül fel. **(döntés kell)** Egy koppintás azonnal építsen, vagy kell a második?

### 3.3 Érintéses görgetés és célterületek (M)

- Közös húzásos görgetés a görgethető felületekre (dashboard-listák, WIKI-lista, tech tree, chat, felhőmentések), lendülettel.
- A `Ui` gombjai, csúszkái és listasorai mobil módban legalább 44 CSS px magasak. 0,72-es skálán ez 61 logikai px: a mai kompakt elrendezések nem férnek el, ezért **mobilon a felületi skála felső korlátja nő** (például telefonon s ≥ 0,9), és a kompakt elrendezések a ma már meglévő töréspontokkal váltanak.
- A HUD felső sávja telefonon: csak a legfontosabb értékek (pénz, energia, CO₂, raktár); a többi a dashboardon. **(döntés kell)** Mely mezők maradjanak?

### 3.4 Szövegmezők és képernyő-billentyűzet (S)

- Fókuszáláskor a mező a látható nézet (`visualViewport`) felső részébe kerül, hogy a billentyűzet ne takarja.
- A seed mező `inputmode="numeric"` (már az), a többi `text`.

### 3.5 Teljesítmény és letöltési méret (M)

- Mobil alapbeállítások: közepes látótávolság, alacsony részecskék és árnyékok, alacsonyabb `devicePixelRatio`-plafon a világ vásznán.
- **Kezdeti letöltés ≤ 20 MB** a mobil kezdőlaphoz:
  - a modellek (GLB) és a zene a betöltés után, igény szerint töltődjenek, ne a játék indulása előtt;
  - a zene hosszabb darabjai alacsonyabb bitrátával.
  **(döntés kell)** Cél-e a mobil kezdőlap (≤ 20 MB), vagy elég, ha mobilon is játszható?

### 3.6 CG app: biztonsági sávok és hang (S)

- A felület a `safe-area-inset-*` értékekkel beljebb húzódik (HUD, dashboard szélei).
- `AudioContext.resume()` minden `touchend`-re, amíg a hang fel nem éled.

### 3.7 Tájolás (S)

- **(döntés kell)** Csak fekvő, vagy álló is? Javaslat: **csak fekvő** (a felület és a 3D-nézet fekvő elrendezésre készült). A CG-portálon ezt kell beállítani; saját kód nem kell hozzá.

## 4. Végrehajtás

| Lépés | Tartalom | Igény |
|---|---|---|
| 1 | eszközfelismerés, mobil mód kapcsoló, a tájékoztató képernyő cseréje (3.1) | S |
| 2 | érintéses kamera, kijelölés, építés gombjai (3.2) | M |
| 3 | húzásos görgetés, 44 px-es célterületek, mobil skála, szűkített HUD (3.3) | M |
| 4 | szövegmezők és billentyűzet (3.4); safe area és hang (3.6) | S |
| 5 | mobil alapbeállítások; a kezdeti letöltés csökkentése, ha cél (3.5) | M |
| 6 | spec: [`main-menu.md`](../spec/main-menu.md#mobil-eszközök), [`ui_menu-sys.md`](../spec/ui_menu-sys.md#felületskála), [`tech-stack.md`](../spec/tech-stack.md); a CG-ellenőrzőlista mobil pontja | S |

**Ellenőrzés minden lépés után:**
- `typecheck`, `simulate`, `determinism`;
- `npm run uishots` a mobil méreteken (800×450, 844×390, 1024×768), érintést emuláló Chrome-mal;
- kipróbálás valódi telefonon a helyi hálózaton (`npm run dev` `--host`-tal már elérhető).

## 5. Elfogadási feltételek

1. Telefonon (fekvő) és táblagépen a játék végigjátszható egér és billentyűzet nélkül: kamera, építés, eladás, tech tree, mentés, többjátékos szoba.
2. Asztali gépen érintőképernyős laptopon sem jelenik meg a mobil vezérlés (a CG eszközfelismerése dönt).
3. Mobil módban minden gomb és listasor legalább 44 CSS px magas; a szöveg legalább 11 CSS px.
4. A képernyő-billentyűzet nem takarja el az éppen szerkesztett mezőt.
5. A CG app biztonsági sávjai nem takarnak felületet; a hang visszatér a háttérből.
6. Ha cél a mobil kezdőlap: a kezdeti letöltés ≤ 20 MB a CG QA eszközében.
7. Az asztali viselkedés nem változik (`uishots` az asztali méreteken változatlanul zöld).
