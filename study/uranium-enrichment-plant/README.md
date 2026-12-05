# Urándúsító üzem study

Interaktív nézegető az `assets/models/uranium-enrichment-plant/uranium-enrichment-plant.glb` modellhez: egy urándúsító üzem 10 x 15 m-es alapon, a kémény tetejéig 13,7 m magas (kapu a −Y oldalon): kaszkádcsarnok nyeregtetővel, tetőablakokkal, redőnyös kapuval és tetőszellőzőkkel; vezérlőépület és portásfülke; négy UF6 szállítóhenger bölcsőkön; két hűtőegység ventilátorokkal és csövezéssel; 13 m-es piros-fehér csíkos kémény; egy transzformátor; kapus kerítés sugárveszély-táblákkal. A kémény fölött egy `Smoke_Stack` kibocsátó van (világosszürke gőz; itt és a `study/all-assets` oldalon is látszik). Statikus, animáció nélkül.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t és a füstkibocsátókat az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/uranium-enrichment-plant/scripts/uranium-enrichment-plant.py` készíti el Blenderben a `.blend` és a `.glb` fájlt.
