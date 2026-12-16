# Asset-wiki

A felület szövegei angolul és magyarul jelennek meg (a nyelv a [beállításokban](./pause-menu.md#settings) választható). A **(javaslat)** jelölésű részek kiegészítések, amelyeket a projekt gazdája még nem hagyott jóvá.

Kapcsolódó specek: [Menürendszer](./ui_menu-sys.md) · [Főmenü](./main-menu.md) · [Épületek és tech tree](./buildings-and-tech-tree.md)

**Jóváhagyva:** az első verzió része. A főmenü `WIKI` gombjával nyílik, és a játék **összes** assetjét bemutatja, mentéstől függetlenül.

## Tartalom assetenként

- 3D kép az assetről, amely lassan forog jobbra (élő modell, canvasra rajzolva).
- Mit termel, és mennyit?
- Milyen anyag (és energia) szükséges a működéséhez, és mennyi?
- Mekkora a kibocsátása (szennyezés, pont/perc)?
- Mennyibe kerül a tech tree-ben feloldani?
- Mennyibe kerül megépíteni?

~~A díszítő elemeknél (erdő, tó, famező, bokormező) a termelési és ársorok helyén a `DECORATION` felirat látszik~~ (2026-12-16: a díszítő elemek kikerültek a listából); a járműveknél a +1% eladási bónusz.

**Jóváhagyva (2026-12-06):** a lista minden sorában az asset ikonja látszik, a díszítő elemeknek is saját ikonjuk van (erdő: három fenyő, famező: két lombos fa, bokormező: bokrok, tó: víztükör hullámokkal). Az ikonok 32×32 px-es, egyszínű, átlátszó hátterű PNG-k az `assets/icons/` mappában, a többi ikon stílusában; forrásuk és licencük: `assets/icons/LICENSES.md`.

## Elrendezés (javaslat)

```
+----------------+------------------------------------------[<]-+
| COAL MINE      |  +-----------+   COAL MINE                   |
| EXCAVATOR      |  |  forgó    |   Produces: 10 coal / min     |
| POWERPLANT     |  |  3D       |   Needs: 5 energy / min       |
| ...            |  |  modell   |   Emission: +3 / min          |
|                |  +-----------+   Unlock: $0   Build: $500    |
+----------------+-------------------------------------------------+
```

- Balra görgethető lista az épületekről és járművekről, tier szerint; jobbra a kiválasztott asset. **Jóváhagyva (2026-12-16):** a díszítő elemek (erdők, tó, famező, bokormező) nem szerepelnek a listában; az Atomerőmű az utolsó.
- Bal felül vagy jobb felül vissza gomb (`BACK`), illetve az `Esc` visszavisz a főmenübe.
- Az adatok ugyanabból a konfigurációból jönnek, mint a játékéi; kézzel írt, külön szöveg nincs.
- A 3D képet ugyanaz a közös kártya-renderer rajzolja, mint a [`BUILD` kártyákat](./dashboard.md#élő-3d-modell-a-kártyán); egy WebGL-kontextus, csak a látható modell rajzolódik. A füstjelölős modellek itt is füstölnek.

## Elfogadási feltételek

1. A főmenü `WIKI` gombja megnyitja a wikit, a vissza gomb a főmenübe visz.
2. Mind a 27 asset szerepel, forgó 3D modellel.
3. A kijelzett számok megegyeznek az [épülettáblázat](./buildings-and-tech-tree.md#épületek) és a [költségtáblázat](./buildings-and-tech-tree.md#technológiafeloldási-és-építési-költségek-javaslat) értékeivel.
