# Szélturbina study

Interaktív nézegető az `assets/models/wind-turbine/wind-turbine.glb` modellhez: egy kb. 40 m-es, háromlapátos szélturbina 5 x 5 m-es alapon, csontvázzal (`Root > Tower > Nacelle > Rotor`) és az ismétlődő `Rotor_Spin` glTF animációval (fordulatonként 4 s, egyenletes).
Egy Phaser 3 scene kezeli az életciklust és a frissítési hurkot; a Three.js rajzolja a GLB-t, és `AnimationMixer`-rel játssza le az animációt.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Irányítás: húzással forgatható a kamera, görgővel nagyítható; a lapátok szüneteltethetők és indíthatók, a sebesség csúszkával állítható (a mixer timeScale értéke), az automatikus kameraforgatás szüneteltethető, a kamera visszaállítható.
Játékbeli használat: a `Rotor_Spin` lejátszása, a `timeScale` a szélsebességgel arányos; a `Nacelle` csontot a saját Y tengelye (= függőleges) körül forgatva a gondola a szél felé fordítható.

Eredet: az `assets/models/wind-turbine/scripts/wind-turbine.py` készíti (Blender 5.2, headless); a forrás `.blend` a GLB mellett van.
