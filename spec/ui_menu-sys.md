# Menürendszer

A képernyők és a köztük lévő átmenetek. Minden képernyő külön Phaser scene ([tech stack](./tech-stack.md#jóváhagyott-döntések)).

```
(mobil eszköz) ──► Mobil tájékoztató képernyő (nincs tovább)

Main Menu
├── WIKI ──────────────► Asset Wiki ──────────── BACK ──► Main Menu
├── TUTORIAL ──────────► Útmutató ────────────── BACK ──► Main Menu
├── SETTINGS ──────────► Settings ─────────────── zár ──► Main Menu
├── PLAY (NEW GAME) ───► Új játék képernyő (seed, belépés, mentések)
│                        ├── EGYJÁTÉKOS: START ─► Game 3D (új mentés)
│                        ├── EGYJÁTÉKOS: mentés kiválasztása + FOLYTATÁS ─► Game 3D (betöltött mentés)
│                        ├── TÖBBJÁTÉKOS: szoba létrehozása (nyilvános / privát) / kód / nyilvános szobák listája / gyors játék / meghívó
│                        │     └──► Lobby ── INDÍTÁS (létrehozó) ─► Game 3D (többjátékos)
│                        └── VISSZA / Esc ─► Main Menu

Game 3D (HUD mindig látszik)
├── Esc ───────────────► Pause Menu (a játék áll)
│                        ├── Settings (a menüben)
│                        ├── CREATE SAVE ─► mentési ablak ─► Pause Menu
│                        ├── QUIT TO MAIN MENU ─► SAVE BEFORE QUITTING?
│                        │     ├── THANKS, NAH ─► Main Menu
│                        │     └── YES, SURE ──► mentési ablak ─► Main Menu
│                        └── Esc / X / RESUME ─► Game 3D
├── CO₂ ≥ 20% ─────────► GAME OVER (a játék áll, nem menthető)
│                        ├── FŐMENÜ ──► Main Menu
│                        └── FOLYTATÁS ─► mentések (helyi és belépve felhős) ─► BETÖLTÉS ─► Game 3D (másik mentés)
└── Tab / HUD-gomb ────► In-Game Menu (irányítópult; a játék fut)
                         ├── MARKET
                         ├── BUILDINGS ── nyíl / HUD-jelölő ─► Game 3D (kamera az épületen)
                         ├── RANKING (csak többjátékos) ── goto ─► Game 3D (kamera a játékos kezdőhelyén)
                         ├── TECH TREE
                         ├── BUILD ── kártya 2× ─► Game 3D (ghost elhelyezés)
                         ├── TUTORIAL
                         ├── WIKI
                         ├── SETTINGS
                         └── X / Tab / Esc ─► Game 3D
```

| Képernyő | Spec |
|---|---|
| Main Menu, mobil képernyő | [main-menu.md](./main-menu.md) |
| Új játék képernyő, Lobby | [new-game.md](./new-game.md) (a többjátékos fül és a lobby alapváltozata kész, a Google-belépés, a gyors játék és a meghívók még csak spec) |
| Asset Wiki | [Wiki_page.md](./Wiki_page.md) |
| Tutorial (útmutató) | [tutorial.md](./tutorial.md) |
| Settings | [pause-menu.md#settings](./pause-menu.md#settings) (a főmenüben ugyanezek) |
| Pause Menu | [pause-menu.md](./pause-menu.md) |
| Game Over | [game-dilemma.md](./game-dilemma.md#co₂-szám-a-hud-on) |
| In-Game Menu (irányítópult), HUD | [dashboard.md](./dashboard.md); oldalanként: [market](./in-game-menu/market.md), [tech-tree](./in-game-menu/tech-tree.md), [build-menu](./in-game-menu/build-menu.md) |

- **Jóváhagyva:** a pause menü és az irányítópult két külön képernyő; a pause menü megállítja a játékot, az irányítópult mögött a játék fut.
- **(javaslat)** A `Tab` billentyű és a HUD-gomb az irányítópult megnyitására.

## Felületskála

**Jóváhagyva (2026-12-16, [terv](../plans/done/responsive-ui-plan.md)):** a felület az ablakmérettel együtt nő és zsugorodik.

- A skála `s = min(szélesség / 1400, magasság / 720)`, 0,72 és 1,2 közé szorítva (`game/src/ui/uiScale.js`). A Phaser logikai mérete `ablak / s`: a CrazyGames QA-keretében (821 × 418) s = 0,72 (logikai 1140 × 580), 1366 × 768-on kb. 1, Full HD-n 1,2 (logikai 1600 × 900).
- Minden képernyőnek el kell férnie a legkisebb ablak (800 × 400) logikai méretén, 1111 × 556 pixelen ([minimális ablakméret](./main-menu.md#minimális-ablakméret)).
- **Olvasható minimum:** egy szöveg sem lehet kisebb 11 CSS-pixelnél. A kisebb logikai betűméretek felnőnek erre (0,72-es skálán 16 logikai px).
- Ha egy felirat ezen a méreten sem fér el a helyén, `…`-re végződve levágódik (HUD-mezők, termékek neve a PIAC lapon, játékosnevek a lobbyban).
- **Kompakt elrendezés alacsony vagy keskeny ablakban:**
  - **Beállítások** (főmenü, szünetmenü): 700 logikai px magasság alatt sűrűbb sorok. A szünetmenüben ilyenkor nincs `SETTINGS` alcím.
  - **Felső sáv (HUD):** 1200 logikai px szélesség alatt keskenyebb gyorsítógombok, `DASHBOARD` felirat `[Tab]` nélkül, és nincs `CAMERA` mező.
  - **Dashboard:** 1200 logikai px szélesség alatt keskenyebb navigáció. A PIAC lap 950 px alatti tartalomszélességnél keskenyebb kördiagram-oszlopot és tömörebb termék-sorokat kap; 900 px alatt a termékikonok elmaradnak (a színes pötty marad). A BEÁLLÍTÁSOK lap alacsony ablakban sűrűbb sorokat kap.
  - **Lobby:** 700 px magasság alatt kisebb cím és szobakód; a seed és a láthatóság egy sorban; 4 játékos felett két oszlop; a `LEAVE` és a `START`/`READY` egy alsó sorban.
  - **Játék vége:** a felhőmentések listája annyi sort mutat, amennyi elfér (legalább 1, legfeljebb 4).
- **Ellenőrzés fejlesztéshez:** `game/dev/frame.html?w=821&h=418` pontos méretű iframe-ben tölti be a játékot, ahogy a CrazyGames. A `&fit` a böngészőnél nagyobb keretet (pl. 1920 × 1080) kicsinyítve mutatja.
