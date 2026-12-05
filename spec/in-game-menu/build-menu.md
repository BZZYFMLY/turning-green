# Irányítópult – Build

> Összefoglaló. Az irányadó leírás: [Irányítópult – Build](../dashboard.md#build). A felület szövegei angolul és magyarul jelennek meg (a nyelv a [beállításokban](../pause-menu.md#settings) választható).

Itt érhetők el a [Tech Tree](./tech-tree.md)-ben feloldott technológiák, és itt lehet őket pénzért megépíteni.

## Épületkártya

- Balra négyzet alakú, **élő 3D modell** az épületről, canvasra rajzolva.
- Mellette felül az épület neve, alatta a fontosabb adatok: szükséges energia és alapanyag, átlagos termelés, építési ár.
- Bal alul `PRICE` és az ár.

## Építés menete

1. Első kattintás a kártyára: a `PRICE` felirat `PURCHASE`-re vált, mellette az ár.
2. Második kattintás: az irányítópult bezárul, és megjelenik az épület átlátszó előnézete (ghost), amely követi az egeret.
3. Kattintás a pályán: az épület véglegesen lekerül.
4. `SHIFT` nyomva tartásával további kattintásokkal több ugyanilyen épület helyezhető le.

## Lehelyezett épület

Az épületre kattintva a kurzor mellett kis ablak jelenik meg az épület adataival, alatta egy `DESTROY` gombbal, amely lerombolja az épületet, és visszaadja a rá kifizetett pénz felét.

**Jóváhagyva:** épületfejlesztés (`UPGRADE`) az első verzióban **nincs**; a kártyákon nincs továbbfejlesztett modellváltozat. Későbbi bővítésként visszatérhet.
