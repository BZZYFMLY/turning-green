# Tutorial (útmutató)

**Jóváhagyva (2026-12-06):** a játék szöveges útmutatót kap arról, hogyan kell játszani. Nem interaktív bevezető: rövid, átlátható fejezetek, amelyeket a játékos bármikor elolvashat.

Kapcsolódó specek: [Főmenü](./main-menu.md#gombok) · [Irányítópult](./dashboard.md#elrendezés) · [Menürendszer](./ui_menu-sys.md)

## Elérés

- **Főmenü:** `TUTORIAL` gomb (magyarul `ÚTMUTATÓ`) a `SETTINGS` és a `WIKI` között. Saját képernyőn nyílik; `BACK` vagy `Esc` visszavisz a főmenübe.
- **Irányítópult:** `TUTORIAL` lap a `WIKI` felett. A játék közben is fut, a lap a kiválasztott fejezetet a munkamenet alatt megjegyzi.
- A két helyen ugyanaz a nézet és ugyanaz a szöveg (`game/src/ui/tutorialView.js`).

## Elrendezés

```
+----------------------+----------------------------------------+
| 1. A cél             |  5. FELOLDÁS ÉS ÉPÍTÉS                 |
| 2. Kamera ...        |                                        |
| ...                  |  a fejezet szövege, felsorolásokkal    |
| 5. Feloldás ...  <-- |  (hosszú szöveg: egérgörgővel görgetve) |
| ...                  |                                        |
| 10. Mentés ...       |  [ < ELŐZŐ ]            [ KÖVETKEZŐ > ]|
+----------------------+----------------------------------------+
```

- Balra a fejezetek számozott listája; a kiválasztott ki van emelve.
- Jobbra a fejezet címe és szövege. A felsorolás (`•`) és a számozott lépés (`1.`) jele kiemelt színű, a sortördelt folytatás a szöveg alá kerül, nem a jel alá; a bekezdések és tételek között kis térköz van. Ha nem fér ki, az egérgörgő görgeti; a görgetés jelzése a lapozógombok között áll, nem takarja a szöveget.
- Alul `PREVIOUS` / `NEXT` (`ELŐZŐ` / `KÖVETKEZŐ`) lapoz a fejezetek között.

## Fejezetek

| # | Cím | Tartalom |
|---|---|---|
| 1 | A cél | a dilemma; a CO₂ nem csökken, szén-keret (1248 pont), 15% figyelmeztet, 20% = vége; a zöld drágán indul, idővel olcsóbb; nincs győzelmi képernyő |
| 2 | Kamera és irányítás | WASD / nyilak / bal egérgombos húzás, görgő, Q/E, jobb egérgombos húzás, Tab, Esc, 1/2/3, kattintás egy épületre, lebontás |
| 3 | A felső sáv (HUD) | pénz, energia, CO₂ és a 20%-ig hátralévő napok, nap, időjárás és előrejelzés, raktár, kamera, sebesség, szünet; a játék az irányítópult mögött fut |
| 4 | A kezdés | 1000 $, pumpjack, kis raktár, 150 energia (kb. 30 perc); első feladat egy energiaforrás, az időjárásra figyelve |
| 5 | Feloldás és építés | TECH TREE → BUILD → lerakás; SHIFT, R / Shift+R / ⟳, CO₂-előrejelzés, 1 mező térköz, díszítési bírság, olcsóbbodó zöld, rátétek, szakosodás |
| 6 | Energia, alapanyag, raktár | energiaszabály (tárolt energiából teljes erő, kifogyáskor leállás és kézi visszakapcsolás), transzformátor, időjárásfüggő szél és nap, termelés ki/be, alapanyagok, közös raktár; a BUILDINGS oldal |
| 7 | Eladás (MARKET) | csúszka, tartalék, SELL ALL, piaci telítődés, kördiagram |
| 8 | Szennyezés és gáztisztítók | összegződő CO₂, szmog; 3 mezős hatókör, CO₂ −20% / −40%, szmog −50% / −80%; emelkedő szén-díj; a felesleges szennyező kikapcsolása |
| 9 | Atomenergia | a lánc; kiégett fűtőelem: 10 raktárhely, kézi elszállítás 30 $/db; urántermékek eladása |
| 10 | Mentés, időjárás, tippek | pause menü és 3 mentés; eső és hó naptár szerint (a szél és a nap termelését is megállítja); tippek (energia, gáztisztító elhelyezése, sebesség, piac, szén-díj) |

- A szövegek angolul és magyarul a `game/src/i18n/texts.js` `tutorial` csoportjában vannak. **Ha egy szabály vagy szám változik (árak, billentyűk, határértékek), az útmutatót is frissíteni kell.**

## Elfogadási feltételek

1. A főmenü `TUTORIAL` gombja megnyitja az útmutatót; `BACK` és `Esc` visszavisz.
2. Az irányítópulton a `WIKI` felett van a `TUTORIAL` lap, ugyanazzal a tartalommal.
3. Mind a 10 fejezet kiválasztható a listából és a lapozógombokkal; a hosszú fejezet görgethető.
4. 800 × 400 pixeles ablakban is (a [felületskálával](./ui_menu-sys.md#felületskála)) (főmenüből és az irányítópultról is) minden fejezet teljes szélességében olvasható: a sorok vége nincs levágva, nagy pixelsűrűségű kijelzőn sem.
5. A szöveg a választott nyelven jelenik meg, nyelvváltáskor azonnal frissül.
