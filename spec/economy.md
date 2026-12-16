# Gazdaság – összefoglaló

> **Jóváhagyva:** a gazdaság szabályainak forrása a [Játékmeneti dilemma](./game-dilemma.md#gazdaság-és-készletek) és az [Épületek és tech tree](./buildings-and-tech-tree.md). Ez az oldal csak összefoglal és hivatkozik; eltérés esetén azok az irányadók. A számok balanszjavaslatok, kivéve a jóváhagyottként jelölteket.

## Alapszabályok

- **Idő:** a termelés és a fogyasztás egység/perc, a futó játékidő valós percében; 1 játéknap = 2 valós perc ([Egységek](./buildings-and-tech-tree.md#egységek)).
- **Központi készlet:** minden épület ebből vesz és ide termel; mérete a raktáraktól függ (kis raktár 500, nagy raktár 1 000 egység); megtelt raktárnál a többlet elvész ([Tárolás](./buildings-and-tech-tree.md#tárolás)).
- **Energia:** tárolható és eladható; transzformátor nélkül 10% veszteség. Amíg van tárolt energia, minden fogyasztó teljes erővel megy; ha elfogy, a lehető legtöbb fogyasztó marad bekapcsolva, a többi leáll, és csak kézzel kapcsolható vissza, ha a termelési többlet vagy 5 percnyi tárolt energia fedezi ([energiaszabály](./game-dilemma.md#gazdaság-és-készletek), 2026-12-06).
- **Bevétel:** kizárólag kézi eladásból, az [alapárakon](./buildings-and-tech-tree.md#alapárak), termékenkénti működési tartalékkal ([Eladás](./dashboard.md#eladás)).
- **Kiadás:** technológiafeloldás, építés, a díszített mezőkre építés bírsága, a kiégett fűtőelem elszállítása ([Technológiafeloldási és építési költségek](./buildings-and-tech-tree.md#technológiafeloldási-és-építési-költségek-javaslat)).
- **`DESTROY`:** a kifizetett építési ár felét visszaadja; ez nem bevétel. Raktár lerombolásakor a kapacitáson felüli készlet arányosan elvész (a kiégett fűtőelem kivételével, [Tárolás](./buildings-and-tech-tree.md#tárolás)).

## Termékek

| Termék | Eladható | Ár | Előállítja | Felhasználja |
|---|---|---:|---|---|
| Szén (`coal`) | igen | 10 $ | szénbánya (+ kotró) | erőmű, hőerőmű, gyár |
| Olaj (`oil`) | igen | 15 $ | pumpjack, olajfúrótorony | finomító |
| Gáz (`gas`) | igen | 11 $ | gázfúrótorony | – |
| Üzemanyag (`fuel`) | igen | 30 $ | finomító | – |
| Áru (`goods`) | igen | 45 $ | gyár | – |
| Energia (`energy`) | igen | 3 $ | erőmű, hőerőmű, szél, nap, atomerőmű | szinte minden épület |
| Uránérc (`uraniumOre`) | igen (2026-12-06) | 14 $ (javaslat) | uránbánya (+ kotró) | urándúsító |
| Reaktorfűtőanyag (`reactorFuel`) | igen (2026-12-06) | 450 $ (javaslat) | urándúsító | atomerőmű |
| Kiégett fűtőelem (`spentFuel`) | nem; kézi elszállítás 30 $/db, 10 raktárhelyet foglal | – | atomerőmű | – |

## Piac, szén-díj, zöld árak (jóváhagyva, 2026-12-06)

A [gazdasági vizsgálat](../plans/done/economy-review.md) alapján. Részletek: [Játékmeneti dilemma](./game-dilemma.md#gazdasági-szabályok-2026-12-06).

- **Piaci telítődés:** egy termék ára az elmúlt napokban eladott mennyiséggel csökken, és idővel visszaáll. Egy eladás bevétele az ár integrálja (a darabolt eladás nem ad többet). Állandók: `BALANCE.marketDepth`, `marketDepthMul`, `marketHalfLife`. **Az energia piaca 40%-kal sekélyebb** (`marketDepthMul.energy` = 0,6; 2026-12-06): a csak energiát eladó stratégia bevétele korlátos, ezért a tiszta ág nem skálázódik végtelenül.
- **Szén-díj:** minden kibocsátott CO₂-pontért fizetni kell; a díj naponta 0,25 $/ponttal nő, legfeljebb 20 $/pontig (`carbonFeePerDay`, `carbonFeeMax`). Csak a meglévő pénzből vonódik le, adósság nincs.
- **Zöld árcsökkenés:** a szél- és napenergia építése idővel és tapasztalattal olcsóbb (lásd [Épületek](./buildings-and-tech-tree.md#technológiafeloldási-és-építési-költségek-javaslat)).

## Járművek

**Jóváhagyva:** a járművek (`truck`, `tanker-truck`, `semi-truck`) díszítő elemek kis bónusszal: lehelyezett járművenként +1% eladási ár, összesen legfeljebb +10%. Mindhárom járműtípus példányonként +2 kibocsátási pontot ad percenként. Az eladáshoz **nem** kell jármű, és a járművek nem szállítanak.

## Elvetett korai ötletek

Egy korábbi vázlat ezeket javasolta; a jóváhagyott spec **nem** veszi át őket:

- az eladáshoz jármű kell (olajhoz, gázhoz és üzemanyaghoz tartálykocsi, a többihez teherautó);
- vasbánya és vas mint a gyár alapanyaga (nincs hozzá modell);
- két fejlesztési szint (stage 1: 10 s, stage 2: 5 s egységenként) – az `UPGRADE` az első verzióban nincs;
- eltérő építési árak (pl. pumpa 100 $, bánya 200 $, uránbánya 500 $, erőmű 500 / 850 $);
- eladható urán és finomított urán.
