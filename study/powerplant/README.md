# Erőmű study

Interaktív nézegető az `assets/models/powerplant/powerplant.glb` modellhez: egy 11 x 11 m-es erőmű gépcsarnokkal, kazánházzal, kéménnyel (kb. 18 m), hiperboloid hűtőtoronnyal és csővezetékekkel, valamint mellvéddel, klímaegységekkel, tetőablakokkal, átvezetőkkel, bordákkal, ablakokkal, korlátokkal, létrákkal és karimákkal.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Füst: a GLB minden `Smoke_*` jelölője részecskéket bocsát ki (`src/smoke.js`, a paraméterek a jelölő glTF extras mezőjéből jönnek, lásd `spec/environment.md`). A „Pause rotation” a füstöt nem állítja meg; a studyban nincs minőségcsúszka.

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/powerplant/scripts/powerplant.py` (Blender 5.2, headless) az eredeti v1-es `scripts/powerplant_base.blend` modellből indul, beégeti az objektum skáláját, és hozzáadja a további részleteket; a kimenete a `powerplant.blend` és a `powerplant.glb`. Újrafuttatás:
`python .github/skills/blender-core/scripts/run_in_blender.py assets/models/powerplant/scripts/powerplant.py`
