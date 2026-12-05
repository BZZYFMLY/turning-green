# Uránbánya study

Interaktív nézegető az `assets/models/uranium-mine/uranium-mine.glb` modellhez: egy 35 x 21 m-es stilizált, low-poly uránbánya (kb. 19,7 m magas, a szoknya alja `z = 0`-n):

- **Teraszos külszíni fejtés és földalatti táró** (`-X/+Y`): háromlépcsős sziklás fennsík világító uránérc-erekkel és kristálycsoportokkal, beton robbantott bejárat, keskeny nyomtávú sínek, két világító érccsille, szellőzőcsövek és peremkorlátok.
- **Labor, mentesítő fülke és aggregátorudvar** (`-X/-Y`): moduláris laborépület sugárveszély-jelzéssel, hozzá csatolt mentesítő zuhany, dízelaggregátor `Smoke_Generator` kibocsátóval, üzemanyagtartály és reflektortorony.
- **Sugárzásmérő kapu és sorompó** (az elülső szállítóúton): két szkenneroszlop felső kerettel a tömörített kavicsos szállítóút fölött.
- **Ércfeldolgozás és meddő** (középen jobbra): pofástörő torony rostélyrudakkal, lépcsőkkel, piros-fehér csíkos elszívókéménnyel (`Smoke_Vent` kibocsátó), fedett rácsos szállítószalag, érckupac urántömbökkel, két vegyi lúgozótartály járdával és csövezéssel, valamint egy töltéssel körülvett, kékeszöld meddőtó.
- **Aknatorony és yellowcake-udvar** (`+X`): 16,5 m-es acél rácsos aknatorony szkippel, kötélkerékkel és légi jelzőfénnyel, felvonógépház, szállító teherautó, raklapokon álló yellowcake-hordók és egy hordót vivő targonca.

Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t és a füstkibocsátókat az egyetlen látható canvasra.

```sh
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/uranium-mine/scripts/uranium-mine.py` készíti el Blenderben a `uranium-mine.blend` és a `.glb` fájlt (headless módban).
