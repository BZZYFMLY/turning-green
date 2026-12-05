# Olajkút (pumpjack) study

Interaktív nézegető az `assets/models/oil-pumpjack/oil-pumpjack.glb` modellhez: egy 5 x 10 m-es olajkút-szivattyú („bólogató szamár”, kb. 7 m magas) csontvázzal és egy ismétlődő `Pumping` animációval (4 s, 96 képkocka, 24 fps).
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t az egyetlen látható canvasra, és `THREE.AnimationMixer`-rel játssza le a glTF csontanimációt (a Phaser sprite-animációi nem tudnak glTF csontvázat lejátszani).

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással forgatható a kamera, görgővel nagyítható; gombokkal szüneteltethető vagy folytatható a szivattyúzás, megjeleníthető a csontváz, ki-be kapcsolható az automatikus forgatás és visszaállítható a kamera; a csúszka az animáció sebességét állítja.

## Csontváz

`Root` (alaplap, talp, Samson-oszlop, hajtómű, motor, kútfej), gyerekei: `Beam` (-> `Horsehead`), `Crank`, `Pitman`, `PolishedRod`, `Cable`.
A himba szöge minden képkockán a valódi forgattyú–hajtórúd négycsuklós mechanizmusból van kiszámolva, a rúd `R * beam_angle` értékkel mozog (a lófejen letekert ívhossz), a kábel csontja pedig úgy nyúlik, hogy a teteje az íven maradjon.

## Eredet

Az `assets/models/oil-pumpjack/scripts/oil-pumpjack.py` készíti (Blender 5.2, headless); a forrás `.blend` a GLB mellett van. Újrafuttatás:
`python .github/skills/blender-core/scripts/run_in_blender.py assets/models/oil-pumpjack/scripts/oil-pumpjack.py`
majd az oldal frissítése az újragenerált modellhez.
