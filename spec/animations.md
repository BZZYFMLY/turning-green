# Animációk

A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Környezet: füst a modelleken](./environment.md) · [Fény, árnyék és részecskék](./lighting-shadows-particles.md) · [Zene és hangeffektek](./sfx.md) · [Épületek és tech tree](./buildings-and-tech-tree.md) · [Technológiai stack](./tech-stack.md)

## Követelmény

**Jóváhagyva:** amelyik modell animál a saját studyjában (`study/<slug>/`), az a játékban is animál, ugyanazzal a mozgással. Ez a pályán lévő példányokra, a [`BUILD` kártyákra](./dashboard.md#élő-3d-modell-a-kártyán) és az [asset-wikire](./Wiki_page.md) is vonatkozik. A mérce a study **alapállapota** (ahogy betöltés után, gombnyomás nélkül mozog).

## Animált modellek

| Modell | Animáció a studyban (alapállapot) | Forrás | A játékban |
|---|---|---|---|
| `excavator` | `Dig` klip, ismétlődve | GLB-klip, csontváz (`Root > Swing > Boom > Stick > Bucket`) | `Dig` ismétlődve |

**Kotró (javítva 2026-12-06):** hátrafelé ásó (backhoe) elrendezés. A kanál lekerekített háta kifelé, a szája és a fogai a gép felé néznek, a behajlítás a fülke felé húzza; mindkét csap a kanál tetején lévő füleken van. A karhenger a gém tetején ül (bak a gém könyöke fölött), és a kar csap fölé nyúló sarkát tolja; a kanálhenger a kar külső oldalán van; két gémhenger a fedélzet és a gém alja között. A hengerek csöve és rúdja a két klip teljes löketéből van méretezve, a rúd sosem hagyja el a csövet. A `Dig` földet érő kulcskockáin a gém szögét az építőszkript számolja ki, hogy a kanál legalsó pontja a talajon legyen (`assets/models/excavator/scripts/excavator.py`).
| `oil-pumpjack` | `Pumping` klip, ismétlődve | GLB-klip | `Pumping` ismétlődve |
| `wind-turbine` | `Rotor_Spin` klip, ismétlődve | GLB-klip | `Rotor_Spin` ismétlődve |
| `plane-small`, `plane-medium` | `Prop_Spin` klip, ismétlődve (a légcsavar 0,4 s alatt fordul körbe; kisgép: `Prop`, légcsavaros utasszállító: `Prop_L`, `Prop_R`) | GLB-klip, objektumanimáció | `Prop_Spin` ismétlődve, repülés közben mindig teljes sebességgel |

A study kezelőgombjai (sebesség, klipválasztás, forgatás leállítása) csak a nézegetőhöz tartoznak, a játékba nem kerülnek át. A nézegetők lassú körbeforgatása kameramozgás, nem modellanimáció; a kártyákon és a wikiben a modell ettől függetlenül lassan forog.

**Nem animál (jóváhagyva):**

- A **járművek** (`truck`, `tanker-truck`, `semi-truck`) állnak, és a kerekük sem forog. A `tanker-truck` studyjának kerékforgatás-gombja alapból ki van kapcsolva, ezért ez nem kötelező játékbeli animáció. A kipufogójuk ettől még füstöl ([környezet](./environment.md)).
- Az `excavator` `Swing` klipje a studyban választható, de nem alapállapot; a játékban az első verzióban nincs használva.
- A többi modellnek nincs animációja; működésüket a füst és a felület adatai jelzik.

## Szabályok

- **Adatvezérelt:** a GLB-ben tárolt klip automatikusan lejátszódik; modellenként kódba írt animáció nem kell. Több klip esetén a GLB első klipje az alapértelmezett (az `excavator`-nál ez a `Dig`). Új, klippel exportált modell kódmódosítás nélkül animál.
- **Kapcsolat a termeléssel** (a [fény-spec](./lighting-shadows-particles.md#kapcsolat-a-szennyezéssel) szerint): alapanyaghiánynál az animáció a termelési aránnyal lassul, leállt épületnél (kevés energia, kikapcsolva) megáll.
  - `oil-pumpjack`: a saját termelési aránya szerint.
  - `wind-turbine`: nincs bemenete, ezért mindig teljes sebességgel forog.
  - `excavator` **(javaslat)**: a hozzá rendelt szénbánya termelési aránya szerint; ha nincs bányája (`NO MINE`), áll.
- **(javaslat)** Szünetben és nyitott pause menüben a pálya animációi megállnak; a `BUILD` kártyákon és a wikiben a modell mindig teljes sebességgel animál.
- A füstjelölő a mozgó alkatrésszel együtt mozog (pl. a kotró kipufogója a `Swing` csonton), lásd [környezet](./environment.md#követelmény).
- **(javaslat) Teljesítmény:** egy `AnimationMixer` példányonként; a kamerán kívüli példányok nem frissülnek, a távoliak ritkábban (pl. minden második–negyedik képkockán). A csontvázas modell (`excavator`) befoglaló doboza a mozgással változik, ezért nála a frustum culling kikapcsolandó vagy bővített dobozzal kezelendő.
- A lerakáskor játszott „felépülési” tween ([tech stack](./tech-stack.md#rangsorolt-javaslatok-javaslat) 8. javaslat) nem modellanimáció, és ettől a szabálytól független.

## Elfogadási feltételek

1. A pályán a működő `excavator`, `oil-pumpjack` és `wind-turbine` ugyanazzal a mozgással animál, mint a saját studyja alapállapotában.
2. A `BUILD` kártyákon és az asset-wikiben ugyanez a három modell animál.
3. Alapanyaghiánynál az animáció lassul, leállt épületnél (kevés energia, kikapcsolva) megáll; a szélerőmű forog, amíg termel (esőben áll, 2026-12-06).
4. A járművek állnak, a kerekük nem forog.
5. Egy új, klippel exportált GLB kódmódosítás nélkül animál.
6. 50 épülettel, köztük animált modellekkel is legalább 30 kép/mp ([mérési körülmények](./tech-stack.md#teljesítmény)).
