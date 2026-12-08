# Turnin' Green – prezentáció (10 dia)

## 1. Turnin' Green – a játék

**Build · Balance · Thrive**

Ipari tycoon a böngészőben: gazdasági növekedés kontra a természet terhelése.

- Bányákat, kutakat, erőműveket és gyárakat építesz, a termékeiket eladod.
- Minden épület energiát kér, és a legtöbb CO₂-t bocsát ki.
- A HUD-on egyetlen szám: a CO₂. 15%-tól villog, 20%-nál vége a játéknak.

23 technológia · 3 energiaág · 58 saját 3D modell · HU/EN

*Képek: OG-kép (háttér, a 0xd15ea5ed · 8. osztály logóval), egy kép a játékból.*

## 2. Papírvázlattól a játszható játékig

1. **Papírvázlat – ötlet a füzetben:** az irányítópult első terve kockás papíron: termelés, tech tree, építés, beállítások.
2. **Képernyőterv – drótváz:** Paintben rajzolt terv a menükhöz és a piachoz, még színek nélkül.
3. **Specifikáció – minden szabály leírva:** a `spec/` mappa 14 dokumentuma (game-dilemma, economy, buildings-and-tech-tree, dashboard, tech-stack …). A spec a játék „forráskódja” emberi nyelven: az AI ebből dolgozik.
4. **Kész játék – böngészőben fut:** ugyanaz az irányítópult, ami a papíron kezdődött.

**9 nap fejlesztés** (2026. nov. 29. – dec. 7.):

- **1 nap** előzetes tervezés
- **2 nap** modellgenerálás
- **1 nap** egész napos workshop
- **2 nap** tesztelés, hibajavítás, egyensúlyozás

## 3. Technológia és AI-csapattársak

**Három réteg egy képernyőn**

- **Felső · Three.js – Kártyák:** élő 3D modellek az építőlapon és a wikiben.
- **Középső · Phaser 4 – Felület:** HUD, irányítópult, menük, hangok.
- **Alsó · Three.js – 3D világ:** pálya, épületek, füst, köd, hó.
- **Játéklogika · sima JavaScript:** független a kirajzolástól, ezért böngésző nélkül is fut: ezen mérjük a gazdaságot.

Vite build → GitHub Actions → GitHub Pages. Feltöltés előtt automatikus szabály- és típusellenőrzés: hibás verzió nem kerül ki.

**Mit melyik AI-eszközzel**

| Terület | Eszköz |
|---|---|
| Kód | Antigravity IDE · Claude Opus 4.6 |
| 3D modellek | Blender + Blender MCP · Claude |
| Zene | Suno AI v4 |
| Hangeffektek | Suno AI |
| Spec, tervezés | VS Code · GitHub Copilot Chat · Codex |
| Prototípus | Base44 (első kísérlet, nem került a játékba) |

**Telepített AI-skillcsomagok**

| Skillcsomag | Szerző |
|---|---|
| Blender skillek | EL4CTEO |
| Phaser 4 skillek | Yakoub-AI |
| Engineering skillek | Matt Pocock |

**AGENTS.md – közös szabálykönyv:** több AI-ügynök dolgozott egy kódon. Minden döntés fájlban van, így bármelyik ügynök ugyanonnan folytatja.

## 4. 3D modellek kódból, Blenderben

- **58** saját 3D modell
- **−51%** letöltési méret (16,8 → 8,2 MB)
- **30+** fps integrált videokártyán

- **Blender MCP:** az AI közvetlenül vezérli a Blendert, az EL4CTEO Blender skillek útmutatói szerint.
- Minden modellt egy **Python-szkript** épít fel, így bármikor újragyártható és javítható.
- Kötelező **minőségellenőrzés:** egymásba csúszó lapok, lebegő részek, rossz normálok.
- **Méretösszehasonlító oldal:** minden modell egymás mellett, hogy az arányok stimmeljenek.
- Optimalizálás: egyszerűbb anyagok, élsimítás nélkül: Intel UHD-n 17–29 → 31–39 fps.

*Képek: 12 modell a játék wikijéből (finomító, szénbánya, atomerőmű, szélerőmű, gyár, olajfúrótorony, urándúsító, napelemfarm, uránbánya, hőerőmű, tartálykocsi, gáztisztító).*

## 5. Termelési láncok és közös raktár

**Fosszilis ág**
- Szénbánya → szén ($10) → Erőmű · Hőerőmű → energia ($3)
- szén + energia → Gyár → áru ($45)
- Pumpjack · Olajkút → olaj ($15) → Finomító → üzemanyag ($30)
- Gázfúrótorony → gáz ($11)

**Nukleáris ág**
- Uránbánya → uránérc ($14) → Urándúsító → fűtőanyag ($450) → Atomerőmű → energia
- Az atomerőmű mellékterméke a kiégett fűtőelem: 10 raktárhelyet foglal, elszállítása 30 $/db.

**Tiszta ág**
- Szél · Napelemek → energia (időjárásfüggő)

**A kör:** közös raktár → piac: kézi eladás → $ → építés · tech feloldás → több termelés → CO₂ ↑

| Idő | Energia | Hálózat | Raktár |
|---|---|---|---|
| 1 játéknap = 2 valós perc | Ha elfogy, az épületek leállnak | Transzformátor nélkül 10% elvész | Véges: ami nem fér el, elvész |

## 6. A CO₂: egy véges keret az egész játékra

**Szén-keret (20%): 1 248 CO₂-pont, és soha nem csökken.**

CO₂-sáv: 0% nyugodt · 10% sárga · 15% villog · 20% GAME OVER

A HUD előre szól: hány nap van hátra (pl. „16,53% · 1,9 nap”).

- Minden szennyező épület percenként pontot ad a kerethez.
- Lerakás előtt látszik, mennyivel kerül közelebb a 20%. A gáztisztítónál: mennyivel távolabb.
- **Emelkedő szén-díj:** minden pontért fizetni kell, naponta +0,25 $/pont, legfeljebb 20 $.
- **Gáztisztító:** a CO₂-t csak −40% / −20%-kal csökkenti, a szmogot −80% / −50%-kal. A szűrő nem oldja meg a klímát.
- A köd a pályán az utolsó 5 nap kibocsátását mutatja.
- A kérdés így nem az, hogy szennyezel-e, hanem hogy mire költöd a keretet.

**Valós párhuzam (IPCC AR6):** a felmelegedés az összesített kibocsátástól függ: 2020-tól kb. 500 milliárd tonna CO₂ fér bele az 1,5 °C-ba (50% eséllyel).

## 7. Piac, olcsóbbodó zöld, időjárás

**1. Telítődő piac – aki mindig ugyanazt adja el, egyre kevesebbet kap**
- Grafikon: az olaj ára az eladott mennyiség szerint: $15 → $7,50 (a fele, 2 000 egységnél) → $3,75 (6 000 egységnél).
- ár = alapár / (1 + eladott / K)
- Kb. 2 nap alatt felére áll vissza. Az energia piaca 40%-kal szűkebb.

**2. Tanulási görbe – a zöld drágán indul, de egyre olcsóbb**
- Grafikon: a szél- és napenergia ára a listaár %-ában, napról napra, alsó korlát 50%.
- Naponta −1,5%, minden tiszta erőművel −0,5%, legfeljebb a listaár feléig.
- Valóságban: a napelemes áram ára 2010 és 2023 között 90%-kal csökkent (IRENA).

**3. Időjárás – a zöld energia valódi hátránya: a megbízhatóság**
- Esőben a szélerőmű áll.
- Hó alatt a napelem áll.
- A HUD előre jelzi a változást („Hó: a napelem áll”).

*Kép: havas táj a játékban.*

## 8. Mérés a játék saját motorjával

`npm run economy -- strategies 360`
- 15 automata játékos (bot)
- rögzített seed, 360 játékperc
- böngésző nélkül, percek alatt

**A hangolás köre:** 01 játékteszt, visszajelzés → 02 mérés: megtérülés, CO₂/$ → 03 javaslatok (J1–J10) → 04 döntés: elfogad / elvet → … majd újramérés, amíg a dilemma valódi nem lesz.

**A kiinduló kérdés:** tényleg drágább és lassabb a zöld? Igen: a fosszilis kitermelés ~2,5× gyorsabban hozza vissza a pénzt.

**Mit találtunk, és mit javítottunk**

| Probléma | Mérőszám | Előtte | Utána |
|---|---|---:|---:|
| Gáztisztító túl erős | olajfúró + nedves tisztító, $/CO₂-pont | 399 | 133 |
| Végtelen piac | csak zöld bot eladása 240 percig | 1,08 M$ | 0,28 M$ |
| Szénerőmű: rossz üzlet | $/CO₂-pont | 6,7 | 12 |
| Atomenergia nem opció | építési ár $ / (energia/perc) | 204,7 | 72,4 |
| Túl gyorsan fogyott a pénz | szén-díj, $/pont/nap | 0,5 | 0,25 |
| A zöld túl könnyű lett | csak zöld bot pénze 360 percnél | 375e $ | 156e $ |

## 9. Melyik stratégia nyer? Az időben váltó.

**Vagyon a játék végén** (ezer $; pénz + épületek fél értéke)

| Stratégia | Vagyon | Eredmény | CO₂ |
|---|---:|---|---:|
| J – Fosszilis indulás, váltás 8% CO₂-nál | 335e | ✓ túlél | 11,8% |
| K – Fosszilis indulás, váltás 14% CO₂-nál | 331e | ✓ túlél | 16,3% |
| Q – Atomlánc, kezdő olajkút lebontva | 290e | ✓ túlél | 5,8% |
| F – Csak tiszta, de a kezdő olajkút marad | 288e | ✕ 312. percben vége | 20% |
| L – Teljes zöld, kezdő olajkút lebontva | 287e | ✓ túlél | 5,8% |
| A – Fosszilis mohóság | 272e | ✕ 312. percben vége | 20% |

*Automata botok, seed 7, 2026-12-07-i értékek. Irányt mutatnak, nem optimális játékot.*

- **+17%:** a fosszilis indulás és időben (8%-nál) váltás többet hoz, mint a kezdettől teljes zöld.
- **Lock-in:** aki későn vált, belebukik: a már megépült szennyezők tovább termelik a CO₂-t.
- **Meglepetés:** egyetlen meghagyott kezdő olajkút is elég a bukáshoz: a „csak tiszta” stratégia így is a 312. percben véget ér.

## 10. Növekedés vagy természet? Időzítés.

> „Nem az a kérdés, hogy szennyezel-e, hanem hogy mire költöd a keretet, és mikor váltasz.”

- **A dilemma:** a fosszilis gyors pénzt hoz, a zöld drágább és szeszélyes, de a CO₂-keret véges.
- **A gondolat:** a zöld annál olcsóbb, minél többen építik. Aki időben vált, többet nyer; aki halogat, azt a saját múltja buktatja el.
- Nincs győztes épület, csak jó és rossz időzítés.

**Tervek a szekszárdi versenyre**
- **Állatvilág** a pályán
- **Multiplayer** valós idejű adatbázissal: Google-bejelentkezés, szobák, meghívók, barátok, chat
- **Seed** a világgeneráláshoz

Később: „nettó nulla” győzelmi cél, CO₂-leválasztó, akkumulátoros tárolás, napszakok.

**Köszönjük a figyelmet!** – mathias-rex.github.io/turning-green
