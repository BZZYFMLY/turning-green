# Terv: vízparti díszek – stég, hajók, világítótorony

> **Állapot:** kész a tanulmányban (2026-12-17). Mind a 9 modell elkészült (2026-12-14); a tanulmányban (`study/terrain-gen/`) a stég és a világítótorony a parton áll, a világítótorony forgó fénye éjjel látszik (`beaconLayer.js`, Napszak csúszka), a hajók a tengeren, a folyókon és a tavakon járnak (`trafficLayer.js`). A játékba a terep-integrációval kerülnek: [`terrain-integration-plan.md`](../terrain-integration-plan.md). A [`map-generation-plan.md`](../map-generation-plan.md) 6.2 fejezetéből vált ki (a projekt gazdájának döntése, 2026-12-14).
>
> **A játékban:** a terepgenerálás tanulmányának elfogadása után, a víz (tenger, tavak, folyók) bevezetésével együtt.
>
> A modellek azonosítói (M7–M11) a pályagenerálási tervből maradtak, hogy a hivatkozások ne törjenek el.

## 1. Közös szabályok

Minden modellre érvényesek a [`map-generation-plan.md` 6. fejezetének](../map-generation-plan.md#6-elkészítendő-modellek) kötelező szabályai és közös elfogadási feltételei (K1–K7). A K7 itt: a modell megjelenik a `study/terrain-gen/` tanulmányban a víz mentén.

A mozgó díszek (M8–M10) csak a megjelenítés részei, a szimulációban nincsenek; mozgásuk a seedből és az időből jön, így minden böngészőben ugyanott látszanak, de ez nem feltétel.

## 2. Modellek

**M7. `jetty`: stég csónakkal (15 × 5 m)**
- Prompt: *„Készíts egy 15 m hosszú, 2 m széles fa stéget a partról a vízbe (a part felőli 3 m a talajon, a többi cölöpökön a víz fölött, z 0,22 fölött 0,6 m). Deszkák, cölöpök, a végén egy kikötött, 4 m-es evezős csónak. A talp 15 × 5 m (3 × 1 cella), a part a −Y felől van.”*
- Elfogadás: K1–K7, továbbá **M7-a:** a cölöpök a víz alá érnek, a csónak a vízen ül, nem lebeg.

**M8. `boat-small`: kis halászcsónak (mozgó dísz)**
- Prompt: *„Készíts egy 6 m-es motoros halászcsónakot (kabin, árboc, háló), low-poly, a vízvonal z = 0-n. A tavakon és folyókon lassan mozog; a hajtómű helyére füstjelölő nem kell. Az orra +Y felé.”*
- Elfogadás: K1–K5, továbbá:
  - **M8-a:** vízvonal pontosan z = 0;
  - **M8-b:** 1500 háromszög alatt.

**M9. `sailboat`: vitorlás (mozgó dísz)**
- Prompt: *„Készíts egy 10 m-es vitorlást, fehér hajótesttel, egy árboccal, felhúzott vitorlával. Low-poly; vízvonal z = 0, orra +Y.”*
- Elfogadás: K1–K5, továbbá **M9-a** (vízvonal z = 0) és **M9-b** (2000 háromszög alatt).

**M10. `cargo-ship`: teherhajó (mozgó dísz a tengeren)**
- Prompt: *„Készíts egy 90 m-es konténerhajót: hajótest, hátul felépítmény hídházzal és kéménnyel, a fedélzeten színes konténersorok. Low-poly, vízvonal z = 0, orra +Y. A kéményre füstjelölőt tegyél (`Smoke_Funnel_1`, a `spec/environment.md` szerinti extras-szal).”*
- Elfogadás: K1–K5, továbbá:
  - **M10-a:** vízvonal z = 0;
  - **M10-b:** a füstjelölő látható füstöt ad az `all-assets` lapon;
  - **M10-c:** 6000 háromszög alatt.

**M11. `lighthouse`: világítótorony (10 × 10 m)**
- Prompt: *„Készíts egy 25 m magas, fehér-piros csíkos világítótornyot sziklás alapon, 10 × 10 m-es talppal (a talp széle a terep színe, a közepe szikla). Lámpaház üvegezéssel és erkéllyel, mellette egy kis őrház. A lámpaház fényforrása külön objektum (`Beacon_Light`), hogy a játék éjjel forgó fényt adhasson neki.”*
- Elfogadás: K1–K7, továbbá:
  - **M11-a:** a `Beacon_Light` megvan;
  - **M11-b:** 4000 háromszög alatt.


**Kész (2026-12-14), a fentieken túl a projekt gazdájának kérésére:**
- `sailboat-small`: 4,6 m-es vitorlás dingi (uszony, kormányrúd, fő- és orrvitorla), 456 háromszög;
- `fishing-barge`: 12 m-es halászbárka (elöl kormányállás, kitámasztó rudak, hátul A-keret és hálódob, ládák, bóják), 1271 háromszög;
- `river-boat`: 26 m-es folyami utasszállító (nagy ablakos szalon, ponyvás felső fedélzet, kormányállás, `Smoke_Exhaust`), 1523 háromszög;
- `passenger-ship`: 50 m-es, háromszintes utasszállító (sétányok korláttal, napozófedélzet, kormányállás, `Smoke_Funnel_1`, mentőtutajok és -csónakok), 3993 háromszög.

A hajók (M8–M10 és a fenti négy) részletesebbek lettek: vízvonal-csík, mellvéd, korlátok, ablaksorok, mentőöv, horgony, domború vitorlák. A teherhajó kéménye gépházon áll. Mind egy közös szkriptből épül (`assets/models/jetty/scripts/jetty.py`, másolatai csak a `SLUG` sorban térnek el). A stég és a világítótorony a terepgenerálás tanulmányában szórva megjelenik (K7); a hajók mozgó díszként még nincsenek bekötve.

## 3. Prioritás

1. **M7** (stég) és **M11** (világítótorony): helyhez kötöttek, a part díszei.
2. **M8–M9** (csónak, vitorlás) a tavakon és folyókon.
3. **M10** (teherhajó) a tengeren.
