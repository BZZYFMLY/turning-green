"""
Big forest generator: a dense mixed forest on a square tile - forest-100 (100 x 100 m) and forest-200 (200 x 200 m).

This one file builds both; only the SLUG line differs between the copies in assets/models/<slug>/scripts/<slug>.py.
Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py
Outputs (model folder = parent of this script's folder): <slug>.blend and <slug>.glb.

Conventions: 1 BU = 1 m, Z up, footprint x/y -S/2..S/2, origin at the tile centre. Ground top at z 0 with a 0.3 m
soil skirt; the whole model is finally lifted so the skirt bottom lies on z = 0 (ground top 0.3 m, the same level as
the settlements and road tiles). Static, no animation. Style: chunky flat-colour low poly like `forest`
(pines of stacked cones, broadleaf crowns of squashed double pyramids, mixed tones with some autumn crowns).
Layout (seeded): trees on a jittered grid, thinning out towards a ragged edge where bushes stand on a meadow rim;
round clearings with grass, boulders and a fallen log; forest-200 also has a pond. Every tree base starts at its
own random depth below the ground, and every crown is turned randomly, so no two faces are coplanar.
"""
import math
import random
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

SLUG = "forest-200"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green/assets/models") / SLUG

PRESETS = {
    "forest-100": dict(size=100, seed=101, spacing=4.0, clearings=[(18, -14, 9), (-22, 20, 7)], pond=None),
    "forest-200": dict(size=200, seed=202, spacing=4.4,
                       clearings=[(40, -35, 14), (-50, 45, 10), (-20, -60, 8), (60, 55, 9)],
                       pond=(-35, -10, 15, 10)),
}
P = PRESETS[SLUG]
S = P["size"]
H = S / 2
SKIRT = 0.3
RIM = 3.0                      # meadow rim inside the tile edge (no trees)
rng = random.Random(P["seed"])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
col = bpy.data.collections.new(SLUG.replace("-", "_"))
scene.collection.children.link(col)

MATS = {}
# the palette of the small `forest` model (assets/models/forest/scripts/forest.py), so all forests match
for name, c in {
    "soil": (0.30, 0.22, 0.14), "grass": (0.32, 0.46, 0.18), "grass_light": (0.45, 0.58, 0.22),
    "grass_dark": (0.22, 0.34, 0.14), "moss": (0.16, 0.26, 0.12), "water": (0.16, 0.34, 0.46),
    "rock": (0.46, 0.44, 0.41), "rock_dark": (0.32, 0.31, 0.30), "bark": (0.33, 0.22, 0.13), "stump": (0.62, 0.50, 0.34),
    "birch": (0.82, 0.80, 0.74), "pine_dark": (0.09, 0.26, 0.14), "pine": (0.14, 0.35, 0.18), "pine_light": (0.24, 0.45, 0.20),
    "leaf": (0.30, 0.50, 0.16), "leaf_light": (0.45, 0.62, 0.20), "leaf_autumn": (0.78, 0.46, 0.12),
    "path": (0.45, 0.36, 0.24), "mush_red": (0.80, 0.15, 0.12), "mush_cap": (0.90, 0.86, 0.75),
}.items():
    m = bpy.data.materials.new(f"{SLUG}_{name}")
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*c, 1.0)
    b.inputs["Roughness"].default_value = 0.2 if name == "water" else 0.9
    m.diffuse_color = (*c, 1.0)
    MATS[name] = m


class Part:
    def __init__(self, name):
        self.name, self.bm, self.mats = name, bmesh.new(), []

    def mi(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def solid(self, verts, faces, mat):
        vs = [self.bm.verts.new(v) for v in verts]
        fs = [self.bm.faces.new([vs[i] for i in f]) for f in faces]
        for f in fs:
            f.material_index = self.mi(mat)
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)

    def finish(self):
        uv = self.bm.loops.layers.uv.new("UVMap")
        for f in self.bm.faces:
            ax = max(range(3), key=lambda i: abs(f.normal[i]))
            a, b = [(1, 2), (0, 2), (0, 1)][ax]
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co[a] / 4.0, lp.vert.co[b] / 4.0)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(MATS[m])
        ob = bpy.data.objects.new(self.name, me)
        col.objects.link(ob)
        return ob


GROUND, TRUNKS, CROWNS, DETAIL = Part(f"{SLUG}_Ground"), Part(f"{SLUG}_Trunks"), Part(f"{SLUG}_Crowns"), Part(f"{SLUG}_Details")


def ring(cx, cy, z, r, n, rot):
    return [(cx + r * math.cos(rot + 2 * math.pi * k / n), cy + r * math.sin(rot + 2 * math.pi * k / n), z) for k in range(n)]


def cone(part, cx, cy, z0, z1, r, n, rot, mat):
    v = ring(cx, cy, z0, r, n, rot) + [(cx, cy, z1)]
    part.solid(v, [tuple(reversed(range(n)))] + [(k, (k + 1) % n, n) for k in range(n)], mat)


def prism(part, cx, cy, z0, z1, r, n, rot, mat):
    v = ring(cx, cy, z0, r, n, rot) + ring(cx, cy, z1, r * 0.8, n, rot)
    part.solid(v, [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], mat)


def bipyramid(part, cx, cy, zc, r, h_up, h_dn, n, rot, mat):
    v = ring(cx, cy, zc, r, n, rot) + [(cx, cy, zc + h_up), (cx, cy, zc - h_dn)]
    part.solid(v, [(k, (k + 1) % n, n) for k in range(n)] + [((k + 1) % n, k, n + 1) for k in range(n)], mat)


# ----------------------------------------------------------------------------- layout
CLEAR = [(x, y, r) for x, y, r in P["clearings"]]
POND = P["pond"]


def in_pond(x, y, m=0.0):
    return POND is not None and ((x - POND[0]) / (POND[2] + m)) ** 2 + ((y - POND[1]) / (POND[3] + m)) ** 2 < 1.0


def edge_noise(x, y):
    return 4.0 + 3.0 * math.sin(x * 0.11 + 1.3) * math.cos(y * 0.09 + 0.4) + 2.0 * math.sin((x + y) * 0.05)


def trail_x(y):
    """A winding forest trail from the south edge to the north edge."""
    return P["size"] * 0.12 * math.sin(y * 0.035 + 0.6) + P["size"] * 0.05 * math.sin(y * 0.09)


def near_trail(x, y, m):
    return abs(x - trail_x(y)) < 1.2 + m


def tree_ok(x, y, rad):
    if near_trail(x, y, rad * 0.7):
        return False
    d_edge = H - max(abs(x), abs(y))
    if d_edge < RIM + rad or d_edge < edge_noise(x, y) + rad:
        return False
    if any(math.hypot(x - cx, y - cy) < r + rad for cx, cy, r in CLEAR):
        return False
    return not in_pond(x, y, rad + 2.0)


# ----------------------------------------------------------------------------- ground (10 m grid, grass on the rim and the clearings)
step = 5.0
n = int(S / step)
gv = [[GROUND.bm.verts.new((-H + i * step, -H + j * step, 0.0)) for j in range(n + 1)] for i in range(n + 1)]
for i in range(n):
    for j in range(n):
        cx, cy = -H + (i + 0.5) * step, -H + (j + 0.5) * step
        d_edge = H - max(abs(cx), abs(cy))
        nz = math.sin(cx * 0.21 + 1.7) * math.cos(cy * 0.17 - 0.4) + 0.6 * math.sin((cx - cy) * 0.11)
        open_ = d_edge < RIM + edge_noise(cx, cy) - 1.0 or any(math.hypot(cx - a, cy - b) < r - 1.5 for a, b, r in CLEAR)
        if open_:
            mat = "grass_light" if nz > 0.5 else ("grass" if nz > -0.6 else "grass_dark")
        else:
            mat = "moss" if nz > 0.7 else ("grass_dark" if nz > -0.4 else "grass")
        if in_pond(cx, cy, -1.0):
            mat = "water"
        f = GROUND.bm.faces.new([gv[i][j], gv[i + 1][j], gv[i + 1][j + 1], gv[i][j + 1]])
        f.material_index = GROUND.mi(mat)
rim = [gv[i][0] for i in range(n + 1)] + [gv[n][j] for j in range(1, n + 1)] + \
      [gv[i][n] for i in reversed(range(n))] + [gv[0][j] for j in reversed(range(1, n))]
low = [GROUND.bm.verts.new((v.co.x, v.co.y, -SKIRT)) for v in rim]
soil = GROUND.mi("soil")
for k in range(len(rim)):
    GROUND.bm.faces.new([rim[k], low[k], low[(k + 1) % len(rim)], rim[(k + 1) % len(rim)]]).material_index = soil
GROUND.bm.faces.new(list(reversed(low))).material_index = soil
bmesh.ops.recalc_face_normals(GROUND.bm, faces=list(GROUND.bm.faces))
for f in GROUND.bm.faces:
    if f.calc_center_median().z > -1e-4 and f.normal.z < 0:
        bmesh.ops.reverse_faces(GROUND.bm, faces=[f])

# ----------------------------------------------------------------------------- trees
TREES = 0
sp = P["spacing"]
k = int(S / sp)
for i in range(k):
    for j in range(k):
        x = -H + (i + 0.5) * sp + rng.uniform(-0.38, 0.38) * sp
        y = -H + (j + 0.5) * sp + rng.uniform(-0.38, 0.38) * sp
        s = rng.uniform(0.8, 1.3)
        pine = rng.random() < 0.55
        spruce = pine and rng.random() < 0.3
        rad = (1.7 if pine else 2.0) * s
        if not tree_ok(x, y, rad * 0.6):
            continue
        rot = rng.uniform(0, 2 * math.pi)
        zb = -rng.uniform(0.05, 0.25)
        if spruce:   # tall slim spruce: one long cone and a thin top
            h = 10.0 * s
            prism(TRUNKS, x, y, zb, 2.6 * s, 0.2 * s, 4, rot, "bark")
            zb0 = round(0.1 * h / 0.54) * 0.54 + ((i % 3) * 3 + j % 3) * 0.06
            cone(CROWNS, x, y, zb0, h, rad * 0.62, 6, rot, "pine_dark")
        elif pine:
            h = 7.5 * s
            prism(TRUNKS, x, y, zb, 1.4 * s, 0.22 * s, 4, rot, "bark")
            tone = rng.randint(0, 2)
            for lvl, (a0, a1, rr) in enumerate(((0.12, 0.55, 1.0), (0.38, 0.8, 0.75), (0.62, 1.0, 0.5))):
                # flat cone bases: snapped to 0.54 m steps plus a per-grid-cell class (9 x 6 cm), so neighbouring
                # pines (whose crowns overlap) never put their bases at the same height
                zb0 = round(a0 * h / 0.54) * 0.54 + ((i % 3) * 3 + j % 3) * 0.06 + lvl * 0.013
                cone(CROWNS, x, y, zb0, a1 * h, rad * rr, 6, rot + lvl * 0.37,
                     ("pine_dark", "pine", "pine_light")[(tone + lvl) % 3 if lvl % 2 else tone % 2])
        else:
            birch = rng.random() < 0.2
            h = 6.0 * s
            prism(TRUNKS, x, y, zb, 2.6 * s, 0.2 * s, 4, rot, "birch" if birch else "bark")
            # as the small forest: every third broadleaf has an autumn crown part among its green ones
            tone = rng.randint(0, 2)
            mats_ = ("leaf", "leaf_light", "leaf_autumn") if tone == 2 else ("leaf", "leaf_light", "leaf")
            bipyramid(CROWNS, x, y, h * 0.55, rad, h * 0.42, h * 0.3, 6, rot, mats_[tone % 3])
            ox, oy = rng.uniform(-0.7, 0.7) * s, rng.uniform(-0.7, 0.7) * s
            bipyramid(CROWNS, x + ox, y + oy, h * 0.72, rad * 0.62, h * 0.3, h * 0.2, 5, rot + 0.5, mats_[(tone + 1) % 3])
        TREES += 1

# ----------------------------------------------------------------------------- bushes on the rim, clearing details
for _ in range(int(S * 0.9)):
    side = rng.randint(0, 3)
    t = rng.uniform(-H + 2, H - 2)
    d = rng.uniform(1.6, RIM + 3.0)
    x, y = [(t, -H + d), (H - d, t), (t, H - d), (-H + d, t)][side]
    r = rng.uniform(0.7, 1.3)
    bipyramid(DETAIL, x, y, r * 0.5, r, r * 0.7, r * 0.6, 5, rng.uniform(0, 6.3), rng.choice(("leaf", "leaf_light", "pine")))
for cx, cy, r in CLEAR:
    for _ in range(int(r * 0.6)):
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0, r - 2)
        rr = rng.uniform(0.4, 1.0)
        bipyramid(DETAIL, cx + d * math.cos(a), cy + d * math.sin(a), rr * 0.25, rr, rr * 0.55, rr * 0.4, 5,
                  rng.uniform(0, 6.3), "rock")
    a = rng.uniform(0, math.pi)
    lx, ly = cx + 0.3 * r * math.cos(a + 1), cy + 0.3 * r * math.sin(a + 1)
    L = 4.0
    v = []
    for e in (-1, 1):
        ex, ey = lx + e * L / 2 * math.cos(a), ly + e * L / 2 * math.sin(a)
        for q in range(5):
            ang = 2 * math.pi * q / 5
            v.append((ex + 0.28 * math.cos(ang) * -math.sin(a), ey + 0.28 * math.cos(ang) * math.cos(a), 0.2 + 0.28 * math.sin(ang)))
    DETAIL.solid(v, [(4, 3, 2, 1, 0), (5, 6, 7, 8, 9)] + [(q, (q + 1) % 5, 5 + (q + 1) % 5, 5 + q) for q in range(5)], "bark")

# ----------------------------------------------------------------------------- forest floor details
# the trail: closed flat ribbons of 2 m wide segments lying 2 cm proud of the ground
y = -H + RIM
k_seg = 0
while y < H - RIM:
    k_seg += 1
    y2 = min(y + 3.0, H - RIM)
    xa, xb = trail_x(y), trail_x(y2)
    if not in_pond(xa, y, 1.5):
        zb_ = -0.02 - 0.008 * (k_seg % 2)
        v = [(xa - 1.0, y, zb_), (xa + 1.0, y, zb_), (xb + 1.0, y2, zb_), (xb - 1.0, y2, zb_)]
        v = v + [(px, py, 0.02 + 0.008 * (k_seg % 2)) for (px, py, _) in v]
        DETAIL.solid(v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "path")
    if y2 >= H - RIM:
        break
    y = y2 - 0.05


def in_forest(x, y):
    return H - max(abs(x), abs(y)) > RIM + 6 and not any(math.hypot(x - a, y - b) < r for a, b, r in CLEAR)         and not in_pond(x, y, 2.0) and not near_trail(x, y, 0.3)


# ferns and low shrubs under the trees
for _ in range(int(S * S / 55)):
    x, y = rng.uniform(-H, H), rng.uniform(-H, H)
    if not in_forest(x, y):
        continue
    r = rng.uniform(0.35, 0.8)
    bipyramid(DETAIL, x, y, r * 0.25, r, r * 0.6, r * 0.35, 4, rng.uniform(0, 6.3), rng.choice(("grass_dark", "grass", "pine_light")))
# stumps and fallen logs
for _ in range(int(S / 6)):
    x, y = rng.uniform(-H, H), rng.uniform(-H, H)
    if not in_forest(x, y):
        continue
    if rng.random() < 0.5:
        prism(DETAIL, x, y, -0.1 - rng.uniform(0, 0.05), rng.uniform(0.3, 0.55), rng.uniform(0.22, 0.35), 6, rng.uniform(0, 6.3), "stump")
    else:
        a, L, rr = rng.uniform(0, math.pi), rng.uniform(3, 5.5), rng.uniform(0.18, 0.3)
        v = []
        for e in (-1, 1):
            ex, ey = x + e * L / 2 * math.cos(a), y + e * L / 2 * math.sin(a)
            for q in range(5):
                ang = 2 * math.pi * q / 5 + 0.3
                v.append((ex + rr * math.cos(ang) * -math.sin(a), ey + rr * math.cos(ang) * math.cos(a), rr * 0.7 + rr * math.sin(ang)))
        DETAIL.solid(v, [(4, 3, 2, 1, 0), (5, 6, 7, 8, 9)] + [(q, (q + 1) % 5, 5 + (q + 1) % 5, 5 + q) for q in range(5)], "bark")
# mossy boulders in the forest, mushrooms in the clearings
for _ in range(int(S / 8)):
    x, y = rng.uniform(-H, H), rng.uniform(-H, H)
    if in_forest(x, y):
        r = rng.uniform(0.5, 1.2)
        bipyramid(DETAIL, x, y, r * 0.2, r, r * 0.65, r * 0.45, 5, rng.uniform(0, 6.3), rng.choice(("rock", "rock_dark")))
for cx, cy, cr in CLEAR:
    for _ in range(int(cr * 1.5)):
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(cr * 0.6, cr - 0.5)
        x, y = cx + d * math.cos(a), cy + d * math.sin(a)
        sc = rng.uniform(0.7, 1.3)
        prism(DETAIL, x, y, -0.05, 0.16 * sc, 0.04 * sc, 4, a, "mush_cap")
        cone(DETAIL, x, y, 0.13 * sc, 0.3 * sc, 0.14 * sc, 6, a, "mush_red")

objs = [p.finish() for p in (GROUND, TRUNKS, CROWNS, DETAIL)]
bpy.context.view_layer.update()
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
print("TREES", TREES, "TRIS", tris)

_low = min((o.matrix_world @ Vector(c)).z for o in objs for c in o.bound_box)
for _o in objs:
    _o.location.z -= _low
bpy.context.view_layer.update()
ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
bpy.ops.export_scene.gltf(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True)
print("WROTE", ROOT)
