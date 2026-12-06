# Kotró study

Interaktív nézegető az `assets/models/excavator/excavator.glb` modellhez: lánctalpas kotró, kb. 2,8 m széles, 7,7 m hosszú (alappózban a gém −Y felé néz) és 4,4 m magas, 11 csontos vázzal (`Root`, a 360 fokban körbeforduló `Swing` felsőtest, `Boom`, `Stick`, `Bucket`, valamint a hidraulikus henger–dugattyú párok: `BoomCyl/BoomRod`, `StickCyl/StickRod`, `BucketCyl/BucketRod`) és két ismétlődő animációval 24 fps-sel, 0..120. képkocka: `Dig` (kinyúlás, leengedés, behajlítás, merítés, emelés, 90 fokos fordulás, ürítés, visszafordulás) és `Swing` (gém szállítási pózban, teljes fordulat). A két animáció ugyanazokat a csontokat mozgatja, ezért a nézegető egyszerre egyet játszik le (legördülő lista). A `Swing` csonthoz egy `Smoke_Exhaust` füstkibocsátó tartozik (itt és a `study/all-assets` oldalon is látszik).
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t és a füstkibocsátókat, és `AnimationMixer`-rel játssza le az animációt; a füst követi a forduló kipufogót.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető a forgatás és az animáció, legördülő listából választható az animáció, csúszkával állítható a lejátszási sebesség.

Eredet: az `assets/models/excavator/scripts/excavator.py` készíti el Blenderben a `excavator.blend` és a `.glb` fájlt.

**Javítás (2026-12-06):** a kanál a valódi kotrókhoz hasonlóan áll: a lekerekített háta kifelé, a szája és a fogai a gép felé néznek, mindkét csapja a kanál tetején lévő füleken van. A karhenger a gém tetején, egy bakon ül, és a kar csapja fölé nyúló „sarkát” tolja; a kanálhenger a kar külső oldalán van. A hengerek csöve és dugattyúrúdja a két animáció teljes lökete alapján van méretezve, így a rúd sosem csúszik ki a csőből. Az ásás földet érő kulcskockáin a gém szögét a szkript számolja ki úgy, hogy a kanál alja éppen a talajig érjen.
