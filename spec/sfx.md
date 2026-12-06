# Zene és hangeffektek

A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Pause menü – Settings](./pause-menu.md#settings) (hangerők) · [Animációk](./animations.md) · [Főmenü](./main-menu.md) · [Épületek és tech tree](./buildings-and-tech-tree.md) · [Technológiai stack](./tech-stack.md)

## Hangok

Hét hang van; mindegyik elkészült.

| Hang | Fájl | Mikor szól |
|---|---|---|
| Háttérzene | `assets/music/zene.mp3` | a főmenüben és játék közben, folyamatosan (ismétlődve) |
| Kamion | `assets/sfx/truck.mp3` | a markoló (kotró) mozgása közben; a járművek állnak, ezért náluk nem szól (jóváhagyva) |
| Gyár | `assets/sfx/factorysound.mp3` | a gyárak működése közben |
| Szélerőmű | `assets/sfx/windmill.mp3` | a szélerőmű forgása közben |
| Első lerakás | `assets/sfx/elsolerakas.mp3` | építéskor, amikor az épület lekerül |
| Második lerakás | `assets/sfx/masodiklerakas.mp3` | építéskor, amikor az épület lekerül |
| Markoló | `assets/sfx/excavator.mp3` | a kotró markolása közben |

## Szabályok

- **Zene:** a `MUSIC VOLUME` csúszka és a `MUSIC ON / OFF` kapcsoló állítja; a `MAIN VOLUME` mindent szoroz ([Settings](./pause-menu.md#settings)).
- **Effektek:** az `SFX VOLUME` állítja, a zenétől függetlenül.
- **Lerakás:** a két lerakáshang **(javaslat)** váltakozva szól, kis véletlen hangmagasság-eltéréssel (±10%), hogy a sorozatos (`SHIFT`) lerakás ne legyen egyhangú. A hangok szabadon mélyíthetők vagy vékonyíthatók (hangmagasság), ha szerkeszteni kell őket.
- **(javaslat) Gépzaj a pályán:** a gyár, a szélerőmű és a kotró hangja (markoló- és motorhang) térbeli: csak a kamera közelében hallható, a távolsággal halkul. Típusonként egyszerre legfeljebb egy hurok szól, a legközelebbi működő példány helyéről; így 50 gyár sem ad 50 egymásra szóló hangot.
- **(javaslat)** A gép hangja csak akkor szól, ha az épület működik: alapanyaghiánynál a termelés arányában halkabb, leállt épületnél (nincs alapanyag, kevés energia miatt leállt, kikapcsolva) elhallgat.
- **(javaslat)** Szünetben és nyitott pause menüben a gépzajok elhallgatnak, a zene halkabban tovább szól.
- A böngésző csak felhasználói művelet után enged hangot: a zene az első kattintás vagy billentyűleütés után indul.

## Elfogadási feltételek

1. A főmenüben és játék közben szól a zene; a `MUSIC OFF` elnémítja, a `MUSIC VOLUME` halkítja, és a beállítás újratöltés után is megmarad.
2. Az effektek hangereje a zenétől külön állítható.
3. Épület lerakásakor lerakáshang szól.
4. Működő gyár, szélerőmű és kotró közelében a hozzá tartozó hang hallható; leállt épületnél nem.

## Nyitott kérdések

- **Licenc:** a hangfájlok forrása és licence nincs rögzítve; a publikálás előtt tisztázandó.
