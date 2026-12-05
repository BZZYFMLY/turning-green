# Minden asset – méretellenőrzés

Vite + Three.js oldal, amely minden `assets/models/<slug>/<slug>.glb` modellt egymás mellett jelenít meg egy 1 m-es rácson, egy 1,8 m magas ember mellett, a befoglaló dobozok méreteivel. Alapból semmi sincs kijelölve: egy modellre (vagy a listában a sorára) kattintva sárga körvonalat és névcímkét kap; a többi modell nem mutat címkét. A szkript továbbra is megírja a `new-asset.json`-t, de az oldal már nem emeli ki azt a modellt.

```
npm install
npm run dev     # utána nyisd meg a kiírt URL-t
npm run build
```

Új asset ellenőrzése és felvétele: `python study/all-assets/scripts/set_new_asset.py --new <model-slug>` (megírja a `new-asset.json`-t).
