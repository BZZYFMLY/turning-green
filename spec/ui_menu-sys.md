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
