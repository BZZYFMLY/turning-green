# Irányítópult – Statistics

> Összefoglaló. A részletes, irányadó leírás: [Irányítópult – Statistics](../dashboard.md#statistics). A felület szövegei angolul és magyarul jelennek meg (a nyelv a [beállításokban](../pause-menu.md#settings) választható).

Az irányítópult első oldala. Felülről lefelé:

1. **Kördiagram:** a raktárkészlet megoszlása termékenként, a termékek színével: Energy zöld, Gas szürke, Oil bordó, Goods narancssárga, Coal sötétbarna, Fuel sárga. **(javaslat)** A szín mellett a termék ikonja is látszik (`assets/icons/`). Eladás után azonnal frissül.
2. **Eladási sorok** termékenként: név, készletmennyiség, a termék színű csúszka két oldalán `-` és `+` gomb, mellette `SELL`. A kitöltés a gombokkal, a csúszka húzásával vagy a sávra kattintással állítható, és a `SELL` ennek megfelelő mennyiséget ad el. A működési tartalék alá nem lehet eladni.
3. **Nem eladható készletek** (read-only): uránérc, reaktorfűtőanyag, kiégett fűtőelem (x / 100).
4. **Épületkártyák:** a diagrammal és a navigációs sávval azonos hosszúságú, hosszúkás kártyák, megépített épülettípusonként egy: darabszám, termelőosztály, mit és mennyit termel, miből mennyit használ fel, mi kell a működéséhez.
