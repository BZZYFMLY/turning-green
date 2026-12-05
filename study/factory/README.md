# Gyár study

Interaktív nézegető az `assets/models/factory/factory.glb` modellhez: egy 11 x 11 m-es téglagyár fűrészfogas tetővel, két kéménnyel (az egyiken létra), előtetős rakodóajtóval és oldalajtóval, falpillérekkel, lábazattal, ablakkeretekkel és ereszcsatornákkal.
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Füst: a GLB minden `Smoke_*` jelölője részecskéket bocsát ki (`src/smoke.js`, a paraméterek a jelölő glTF extras mezőjéből jönnek, lásd `spec/environment.md`). A „Pause rotation” a füstöt nem állítja meg; a studyban nincs minőségcsúszka.

Irányítás: húzással a modell körül forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető az automatikus forgatás, vagy visszaállítható a kamera.

Eredet: az `assets/models/factory/scripts/factory.py` (Blender 5.2, headless) az eredeti v1-es `scripts/factory_base.blend` modellből indul, beégeti az objektum skáláját, és hozzáadja a további részleteket; a kimenete a `factory.blend` és a `factory.glb`. Újrafuttatás:
`python .github/skills/blender-core/scripts/run_in_blender.py assets/models/factory/scripts/factory.py`
