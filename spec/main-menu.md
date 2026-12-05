# Főmenü (Main Menu)

A felület szövegei angolul jelennek meg. A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Irányítópult](./dashboard.md) · [Épületek és tech tree](./buildings-and-tech-tree.md)

Látványterv: [Base44 előnézet](https://app.base44.com/apps/6b117293e7aaa7a2fa0c9a09/editor/preview) (bejelentkezést igényelhet; eltérés esetén ez a leírás az irányadó).

## Megjelenés

- **Háttér:** sötétkék alapon fehér négyzetháló.
- **Cím:** `TURNIN' GREEN`, két sorban, világoskék betűkkel. Bal oldalon, a képernyő közepénél kicsit feljebb.
- **Kiemelő szín:** a cím világoskékje.

## Elrendezés

```
+--------------------------------------------------------------+
|                                                              |
|   TURNIN'                                                    |
|   GREEN                                                      |
|                                                              |
|   [ NEW GAME > ]   [ CONTINUE ]   (ikon) SETTINGS            |
|                                                              |
|   ----------------------------------------------------       |
|                                                              |
|   [    SAVE 1    ]  [    SAVE 2    ]  [    SAVE 3    ]       |
|   [   12 DAYS    ]  [    3 DAYS    ]  [    EMPTY     ]       |
|                                                              |
+--------------------------------------------------------------+
```

## Gombok

| Gomb | Stílus | Működés |
|---|---|---|
| `NEW GAME` | Kitöltött, a cím színével; mellette kis nyíl, amely egérráhúzásra animál | Új játékot indít |
| `CONTINUE` | Átlátszó, csak keret | Betölti a kiválasztott mentést |
| `SETTINGS` | Nincs kerete és kitöltése; a szöveg bal oldalán ikon | Megnyitja a beállításokat |

- **(javaslat)** A `CONTINUE` halvány és inaktív, amíg nincs kiválasztva nem üres mentés.
- **(javaslat)** A főmenü `SETTINGS` ablaka ugyanazokat a beállításokat tartalmazza, mint az [irányítópulté](./dashboard.md#settings), a mentés és kilépés gombok nélkül.

## Elválasztó vonal

A gombok alatt vízszintes vonal fut a képernyőn keresztül, de egyik vége sem ér a képernyő széléig. Színe megegyezik a `CONTINUE` gomb keretéével.

## Mentési kártyák

- Három egyforma méretű téglalap: `SAVE 1`, `SAVE 2`, `SAVE 3`.
- Egymás mellett, kis hézagokkal; együttes szélességük megegyezik a felettük lévő vonaléval.
- A felirat alatt fehér kiemeléssel a mentésben eltelt napok száma.
- **(javaslat)** Üres hely felirata: `EMPTY`.
- A kártya kattintással kiválasztható. A kiválasztás önmagában nem csinál semmit; a mentést a `CONTINUE` tölti be.
- **(javaslat)** Egyszerre egy kártya lehet kiválasztva, és ez látható keretet kap.

## Mentés tárolása és fiók

- **Jelenleg:** a mentés bejelentkezés nélkül, a böngészőben (`localStorage`) tárolódik.
- **Később:** ha a felhasználó fiók nélkül akar mentést létrehozni, bejelentkező ablak jelenik meg, így az adatok fiókhoz köthetők. A részletes terv később készül. A játék statikus GitHub Pages oldalon fut, ezért ehhez külső szolgáltatás kell.

## Elfogadási feltételek

1. A főmenü a fenti elrendezést, színeket és három mentési kártyát mutatja.
2. A `NEW GAME` melletti nyíl egérráhúzásra animál.
3. Kitöltött kártya kiválasztása, majd `CONTINUE`: a hozzá tartozó mentés töltődik be.
4. A mentések az oldal újratöltése után is megmaradnak, és mindegyik a saját napszámát mutatja.

## Nyitott kérdések

- Mennyi valós idő egy játékbeli nap?
- Mi történik `NEW GAME` után: azonnal indul a játék, és a mentési helyet csak az első mentéskor kell kiválasztani?
