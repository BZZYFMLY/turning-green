# Zene és hangeffektek

A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Pause menü – Settings](./pause-menu.md#settings) (hangerők) · [Animációk](./animations.md) · [Főmenü](./main-menu.md) · [Épületek és tech tree](./buildings-and-tech-tree.md) · [Technológiai stack](./tech-stack.md)

## Hangok

Tizenhárom hang van; mindegyik elkészült.

| Hang | Fájl | Mikor szól |
|---|---|---|
| Háttérzene | `assets/music/zene.mp3` („Turnin' Green”) | a főmenüben és játék közben, folyamatosan (ismétlődve) |
| Háttérzene (választható) | `assets/music/lonepeak-dual-air.mp3` („Dual Air”, LonePeakMusic) | ha a játékos a beállításokban ezt választja (`ZENESZÁM`) |
| Háttérzene (választható) | `assets/music/mojo-rock-solid.mp3` („Rock-Solid”, Mojo Soundtrack) | ha a játékos a beállításokban ezt választja (`ZENESZÁM`) |
| Kamion | `assets/sfx/truck.mp3` | a markoló (kotró) mozgása közben; a járművek állnak, ezért náluk nem szól (jóváhagyva) |
| Gyár | `assets/sfx/factorysound.mp3` | a gyárak működése közben |
| Szélerőmű | `assets/sfx/windmill.mp3` | a szélerőmű forgása közben |
| Első lerakás | `assets/sfx/elsolerakas.mp3` | építéskor, amikor az épület lekerül |
| Második lerakás | `assets/sfx/masodiklerakas.mp3` | építéskor, amikor az épület lekerül |
| Markoló | `assets/sfx/excavator.mp3` | a kotró markolása közben |
| Eső | `assets/sfx/rain.mp3` | amíg esik (ismétlődve) |
| Mennydörgés | `assets/sfx/thunder.mp3` | viharban, minden villám után |
| Repülő | `assets/sfx/plane.mp3` | amikor egy repülőgép elhalad a kamera közelében |
| Szél | `assets/sfx/wind.mp3` | játék közben véletlenszerűen, néha |

## Szabályok

- **Zene:** a `MUSIC VOLUME` csúszka és a `MUSIC ON / OFF` kapcsoló állítja; a `MAIN VOLUME` mindent szoroz ([Settings](./pause-menu.md#settings)).
- **Effektek:** az `SFX VOLUME` állítja, a zenétől függetlenül.
- **Lerakás:** a két lerakáshang **(javaslat)** váltakozva szól, kis véletlen hangmagasság-eltéréssel (±10%), hogy a sorozatos (`SHIFT`) lerakás ne legyen egyhangú. A hangok szabadon mélyíthetők vagy vékonyíthatók (hangmagasság), ha szerkeszteni kell őket.
- **(javaslat) Gépzaj a pályán:** a gyár, a szélerőmű és a kotró hangja (markoló- és motorhang) térbeli: csak a kamera közelében hallható, a távolsággal halkul. Típusonként egyszerre legfeljebb egy hurok szól, a legközelebbi működő példány helyéről; így 50 gyár sem ad 50 egymásra szóló hangot.
- **(javaslat)** A gép hangja csak akkor szól, ha az épület működik: alapanyaghiánynál a termelés arányában halkabb, leállt épületnél (nincs alapanyag, kevés energia miatt leállt, kikapcsolva) elhallgat.
- **(javaslat)** Szünetben és nyitott pause menüben a gépzajok elhallgatnak, a zene halkabban tovább szól.
- **Zeneválasztás (2026-12-08):** három zeneszám van; a beállításokban (`ZENESZÁM`) választható, a választás megmarad.
- **Eső (2026-12-08):** az eső hangja a szimuláció időjárását követi (minden részecskeszinten): az eső erősségével együtt erősödik és halkul, viharban kicsit hangosabb. Szünetben és nyitott pause menüben fél hangerővel szól tovább.
- **Vihar (2026-12-08):** a záporok egy része zivatar ([Részecske-extrák](./lighting-shadows-particles.md#részecske-extrák-megvalósítva)). Minden villám után 0,3–1,8 s késéssel szól a mennydörgés, az esőhang fölött, véletlen hangerővel és hangmagassággal.
- **Repülő (2026-12-08):** minden repülőgép egyszer szól, kb. 2 mp-cel azelőtt, hogy a kamerához a legközelebb ér, így a hang csúcsa az elhaladásra esik. A hangerő a legkisebb távolsággal csökken; 220 m-en túl nem hallatszik. A repülő alaphangereje a korábbi 50%-a (0,4), mert hangosabban zavaró volt.
- **Szél (2026-12-08):** játék közben 30–90 mp-enként véletlenszerűen egy széllökés, kicsit eltérő hangerővel és hangmagassággal.
- Az eső, a mennydörgés, a repülő és a szél effekt: az `SFX VOLUME` állítja. Szünetben új mennydörgés, repülő és szél nem indul.
- **Fájlformátum (2026-12-09):** minden hang MP3, **joint stereo**, 48 kHz; bitráta: zene 112–128 kb/s, effekt 80–96 kb/s (a rövid, mono lerakáshang marad). Új hang ilyen beállítással kerüljön be (pl. `ffmpeg -i be.wav -c:a libmp3lame -b:a 96k -joint_stereo 1 ki.mp3`); 320 kb/s-os forrást ne commitoljunk, a böngészőnek ez csak felesleges letöltés.
- A böngésző csak felhasználói művelet után enged hangot: a zene az első kattintás vagy billentyűleütés után indul.

## Elfogadási feltételek

1. A főmenüben és játék közben szól a zene; a `MUSIC OFF` elnémítja, a `MUSIC VOLUME` halkítja, és a beállítás újratöltés után is megmarad.
2. Az effektek hangereje a zenétől külön állítható.
3. Épület lerakásakor lerakáshang szól.
4. Működő gyár, szélerőmű és kotró közelében a hozzá tartozó hang hallható; leállt épületnél nem.
5. A beállításokban a három zeneszám közül választható; a választott szól.
6. Esőben szól az eső hangja, és elhallgat, ha eláll.
7. Viharban villámlás után mennydörgés hallható.
8. A kamera közelében elhaladó repülőgép hangja hallható.
9. Játék közben időnként szélzúgás hallható.

## Nyitott kérdések

- **Licenc:** a hangfájlok forrása és licence nincs rögzítve; a publikálás előtt tisztázandó. A 2026-12-08-án hozzáadott fájlok eredeti címei: „LonePeakMusic - Dual Air”, „Background Music for Trailers Sports and Action Videos - Mojo Soundtrack - Rock-Solid Music for Videos”, „Rain Sounds 15 seconds soundtrack - Teodor MIHALACHE”, „Thunder Sound effect - MrSoundtabel”, „Plane Sound Effect #4”, „Wind sound effect”.
