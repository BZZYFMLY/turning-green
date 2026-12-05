# Száraz gáztisztító study

Interaktív nézegető az `assets/models/scrubber-dry/scrubber-dry.glb` modellhez: egy száraz füstgáztisztító üzem 8 x 12 m-es alapon, 17,05 m magas (eleje −Y): porlasztva szárító abszorber, zsákos szűrő, füstgázventilátor, 17 m-es kémény, mésziszap-tartály és szivattyú, a `scrubbers` stílusában (szürke esztergált köpenyek, acélgyűrűk, sárga korlátok, kék csövek). A nedves gáztisztító párja a `scrubbers`. Statikus, animáció és füstkibocsátó nélkül.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/scrubber-dry/scripts/scrubber-dry.py` készíti el Blenderben a `scrubber-dry.blend` és a `.glb` fájlt.
