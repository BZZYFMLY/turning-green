"""
Settlement generator: low-poly villages, small towns and cities on a square tile (50 / 100 / 300 m).

This one file builds every settlement model; only the SLUG line differs between the copies in
assets/models/<slug>/scripts/<slug>.py. The preset table (PRESETS) holds the layout of all 10 variants:
    village-50-a  village-50-b  village-100-a  village-100-b
    town-50-a     town-50-b     town-100-a     town-100-b
    city-300-a    city-300-b    (300 x 300 m, skyscraper downtowns; b has a river with bridges)

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py

Outputs (model folder = parent of this script's folder):
    assets/models/<slug>/<slug>.blend
    assets/models/<slug>/<slug>.glb

Conventions: 1 BU = 1 m, Z up, footprint x/y -S/2..S/2, origin at the tile centre, flat ground at z 0 with a
0.3 m soil skirt below; the whole model is finally lifted so the skirt bottom lies on z = 0 (= the grid).
Static model, no animation. Front = -Y. Roads run to the tile edge so tiles can be placed side by side.
Road ports: every road end on the tile edge gets an Empty RoadPort_<n> (custom props road_port=1, dir=N/E/S/W
with +Y = N, width) on the road centreline at the edge, at ground-top height. Edge roads are centred on a 5 m game
cell (centreline at -S/2 + 2.5 + 5k) so game road tiles continue them without an offset.
Chimney smoke (villages): every house chimney gets an Empty Smoke_Chimney_<n> just above its top with the
project's smoke props (emitter="smoke", rate, radius, speed, life, grow, color), exported as glTF extras.
Layout: axis-aligned roads -> plots / buildings packed along both sides of every road (seeded) ->
trees scattered on the free grass. Village = detached houses with the gable facing the street, fenced
plots, sheds, gardens. Town = row buildings (2-5 floors) on sidewalks, squares, church / town hall.
"""
import math
import random
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

SLUG = "city-300-b"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green/assets/models") / SLUG

# ----------------------------------------------------------------------------- presets
# roads: (x0, y0, x1, y1, kind) kind = asphalt | dirt ; towns add sidewalks automatically (walk width).
# squares: (x0, y0, x1, y1) paved plazas ; parks/ponds: grass / water rects ; landmarks: (type, x, y, rot)
PRESETS = {
    "village-50-a": dict(kind="village", size=50, seed=21, walk=0,
                         roads=[(-25, -0.5, 25, 5.5, "asphalt")]),
    "village-50-b": dict(kind="village", size=50, seed=34, walk=0,
                         roads=[(-25, -10, 25, -5, "asphalt"), (5.25, -5, 9.75, 25, "dirt")],
                         ponds=[(-22, 12, -12, 21)], landmarks=[("chapel", 16.5, 15.5, 0)]),
    "village-100-a": dict(kind="village", size=100, seed=55, walk=0,
                          roads=[(-50, -0.5, 50, 5.5, "asphalt"), (10.25, 5.5, 14.75, 50, "dirt"),
                                 (-29.75, -50, -25.25, -0.5, "dirt")],
                          landmarks=[("church", 24, 19.5, 0)], ponds=[(32, 30, 46, 44)]),
    "village-100-b": dict(kind="village", size=100, seed=89, walk=0,
                          roads=[(-0.5, -50, 5.5, 50, "asphalt"), (5.5, 10.25, 50, 14.75, "dirt"),
                                 (-50, -24.75, -0.5, -20.25, "dirt")],
                          landmarks=[("church", -14, 8, 1)], ponds=[(26, -40, 42, -24)], farm=True),
    "town-50-a": dict(kind="town", size=50, seed=13, walk=2.0,
                      roads=[(-25, -0.5, 25, 5.5, "asphalt"), (-0.5, -25, 5.5, 25, "asphalt")],
                      squares=[(7.5, 7.5, 21, 21)], landmarks=[("fountain", 14.2, 14.2, 0)]),
    "town-50-b": dict(kind="town", size=50, seed=27, walk=2.0,
                      roads=[(-25, -15.5, 25, -9.5, "asphalt"), (14.5, -9.5, 20.5, 25, "asphalt")],
                      squares=[(-14, -6.5, 6, 10)], landmarks=[("church", -4, 4.5, 0), ("fountain", -11, 0, 0)]),
    "town-100-a": dict(kind="town", size=100, seed=42, walk=2.5,
                       roads=[(-50, -20.5, 50, -14.5, "asphalt"), (-50, 14.5, 50, 20.5, "asphalt"),
                              (-20.5, -50, -14.5, 50, "asphalt"), (14.5, -50, 20.5, 50, "asphalt")],
                       squares=[(-12, -12, 12, 12)],
                       landmarks=[("church", -5, 4, 0), ("townhall", 6.5, 3, 1), ("fountain", 4, -9, 0)]),
    "town-100-b": dict(kind="town", size=100, seed=77, walk=3.0,
                       roads=[(-50, -1.5, 50, 6.5, "asphalt"), (-30.5, -50, -24.5, -1.5, "asphalt"),
                              (4.5, -50, 10.5, -1.5, "asphalt"), (24.5, 6.5, 30.5, 50, "asphalt"),
                              (-20.5, 6.5, -14.5, 50, "asphalt")],
                       squares=[(-21, -26, 1, -9)], parks=[(37, 9, 48, 48)],
                       landmarks=[("church", -10, -19, 0), ("townhall", -2, 15.5, 0), ("fountain", -17, -13, 0)]),
    # cities: 300 x 300 m, 9 m avenues with 3.5 m sidewalks, skyscraper clusters (downtown: (x, y, radius))
    "city-300-a": dict(kind="city", size=300, seed=301, walk=3.5,
                       roads=[(c - 4.5, -150, c + 4.5, 150, "asphalt") for c in (-92.5, -32.5, 27.5, 87.5)]
                       + [(-150, c - 4.5, 150, c + 4.5, "asphalt") for c in (-92.5, -32.5, 27.5, 87.5)],
                       parks=[(-24.5, -24.5, 19.5, 19.5)], downtown=[(-2.5, -2.5, 80)],
                       landmarks=[("fountain", -2.5, -2.5, 0)]),
    "city-300-b": dict(kind="city", size=300, seed=302, walk=3.5,
                       roads=[(-150, -13.5, 150, -1.5, "asphalt"), (-150, -82, 150, -73, "asphalt"),
                              (-150, 98, 150, 107, "asphalt")]
                       + [(c - 4.5, -150, c + 4.5, 150, "asphalt") for c in (-112.5, -52.5, 7.5, 67.5, 122.5)],
                       river=(-150, 40, 150, 62), squares=[(-44.5, -45, -0.5, -17.5)],
                       downtown=[(-22.5, -40, 60), (95, 100, 45)],
                       landmarks=[("church", -35, -29, 0), ("fountain", -14, -31, 0)]),
}
P = PRESETS[SLUG]
KIND = P["kind"]
S = float(P["size"])
H = S / 2
SKIRT = 0.3
WALK = P.get("walk", 0)
rng = random.Random(P["seed"])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
collection = bpy.data.collections.new(SLUG.replace("-", "_"))
scene.collection.children.link(collection)

# ----------------------------------------------------------------------------- materials
MATS = {}


def make_mat(name, color, metal=0.0, rough=0.9):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*color, 1.0)  # viewport / Workbench colour
    MATS[name] = m


for _n, _c in {
    "grass": (0.26, 0.43, 0.15), "grass_lush": (0.21, 0.40, 0.13), "soil": (0.28, 0.20, 0.13),
    "dirt_road": (0.47, 0.38, 0.26), "asphalt": (0.16, 0.16, 0.17), "sidewalk": (0.55, 0.54, 0.51),
    "paving": (0.62, 0.56, 0.47), "water": (0.16, 0.34, 0.46), "garden_bed": (0.24, 0.16, 0.09),
    # the river: the water colour of the terrain study's rivers (sRGB #3f7fae, here linear), and its stone quays
    "river": (0.0497, 0.2122, 0.4233), "quay": (0.42, 0.40, 0.37), "river_bed": (0.17, 0.15, 0.12),
    "crop": (0.36, 0.52, 0.16),
    "wall_white": (0.86, 0.84, 0.78), "wall_cream": (0.86, 0.79, 0.62), "wall_yellow": (0.88, 0.72, 0.38),
    "wall_ochre": (0.74, 0.52, 0.30), "wall_pink": (0.80, 0.60, 0.56), "wall_blue": (0.56, 0.66, 0.74),
    "wall_green": (0.62, 0.72, 0.58), "wall_grey": (0.62, 0.62, 0.60), "plinth": (0.38, 0.36, 0.34),
    "wood": (0.36, 0.23, 0.13), "wood_light": (0.55, 0.40, 0.24),
    "roof_tile": (0.55, 0.20, 0.12), "roof_brown": (0.40, 0.20, 0.13), "roof_slate": (0.24, 0.26, 0.29),
    "roof_flat": (0.33, 0.33, 0.34), "roof_copper": (0.27, 0.48, 0.42), "thatch": (0.58, 0.47, 0.26),
    "window": (0.12, 0.17, 0.22), "door": (0.30, 0.18, 0.10), "stone": (0.55, 0.53, 0.50),
    "bark": (0.30, 0.20, 0.12), "leaf_a": (0.18, 0.40, 0.12), "leaf_b": (0.29, 0.49, 0.14),
    "leaf_c": (0.40, 0.52, 0.16), "pine": (0.08, 0.28, 0.14), "hay": (0.78, 0.65, 0.30),
    "gold": (0.85, 0.66, 0.22), "glass": (0.20, 0.32, 0.42), "glass_green": (0.22, 0.38, 0.36),
    "concrete": (0.70, 0.70, 0.68), "steel": (0.45, 0.47, 0.50), "marking": (0.92, 0.92, 0.88),
    "lamp_post": (0.22, 0.23, 0.25), "lamp": (0.98, 0.92, 0.70), "signal": (0.10, 0.10, 0.11),
    "shutter_green": (0.20, 0.40, 0.26), "shutter_brown": (0.38, 0.24, 0.14), "shutter_blue": (0.25, 0.36, 0.52),
    "awning_red": (0.68, 0.16, 0.13), "awning_green": (0.18, 0.44, 0.28), "awning_blue": (0.18, 0.32, 0.58),
    "awning_cream": (0.86, 0.80, 0.62), "tank": (0.42, 0.34, 0.27), "flower": (0.82, 0.30, 0.42),
}.items():
    make_mat(_n, _c)
next(n for n in MATS["window"].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Roughness"].default_value = 0.25


class Part:
    """One output mesh object accumulated in a bmesh; faces carry material indices."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def mi(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def finish(self):
        # box-projected UVs (4 m per UV unit) so every mesh has a valid, non-degenerate UV map
        uv = self.bm.loops.layers.uv.new("UVMap")
        for f in self.bm.faces:
            n = f.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            a, b = [(1, 2), (0, 2), (0, 1)][ax]
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co[a] / 4.0, lp.vert.co[b] / 4.0)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(MATS[m])
        ob = bpy.data.objects.new(self.name, me)
        collection.objects.link(ob)
        return ob


GROUND = Part(f"{SLUG}_Ground")
BUILD = Part(f"{SLUG}_Buildings")
ROOF = Part(f"{SLUG}_Roofs")
DETAIL = Part(f"{SLUG}_Details")
TREES = Part(f"{SLUG}_Trees")


def closed(part, verts, faces, mats):
    """verts: list of xyz, faces: index tuples, mats: material per face. Normals made consistent (closed)."""
    vs = [part.bm.verts.new(v) for v in verts]
    fs = []
    for f, m in zip(faces, mats):
        face = part.bm.faces.new([vs[i] for i in f])
        face.material_index = part.mi(m)
        fs.append(face)
    bmesh.ops.recalc_face_normals(part.bm, faces=fs)
    return fs


def box(part, x0, y0, z0, x1, y1, z1, mat, top=None):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    closed(part, v, f, [mat, top or mat, mat, mat, mat, mat])


def gable(part, x0, y0, x1, y1, zb, h, axis, mat):
    """Closed gable-roof prism over the rect; ridge along `axis` ('x' or 'y')."""
    if axis == "x":
        ym = (y0 + y1) / 2
        v = [(x0, y0, zb), (x1, y0, zb), (x1, y1, zb), (x0, y1, zb), (x0, ym, zb + h), (x1, ym, zb + h)]
        f = [(0, 3, 2, 1), (0, 1, 5, 4), (2, 3, 4, 5), (3, 0, 4), (1, 2, 5)]
    else:
        xm = (x0 + x1) / 2
        v = [(x0, y0, zb), (x1, y0, zb), (x1, y1, zb), (x0, y1, zb), (xm, y0, zb + h), (xm, y1, zb + h)]
        f = [(0, 3, 2, 1), (1, 2, 5, 4), (3, 0, 4, 5), (0, 1, 4), (2, 3, 5)]
    closed(part, v, f, [mat] * len(f))


def hip(part, x0, y0, x1, y1, zb, h, mat):
    w, d = x1 - x0, y1 - y0
    if w >= d:
        i = d / 2
        v = [(x0, y0, zb), (x1, y0, zb), (x1, y1, zb), (x0, y1, zb), (x0 + i, y0 + i, zb + h), (x1 - i, y0 + i, zb + h)]
        f = [(0, 3, 2, 1), (0, 1, 5, 4), (2, 3, 4, 5), (3, 0, 4), (1, 2, 5)]
    else:
        i = w / 2
        v = [(x0, y0, zb), (x1, y0, zb), (x1, y1, zb), (x0, y1, zb), (x0 + i, y0 + i, zb + h), (x0 + i, y1 - i, zb + h)]
        f = [(0, 3, 2, 1), (1, 2, 5, 4), (3, 0, 4, 5), (0, 1, 4), (2, 3, 5)]
    if abs(w - d) < 1e-6:  # pyramid
        c = ((x0 + x1) / 2, (y0 + y1) / 2, zb + h)
        v = [(x0, y0, zb), (x1, y0, zb), (x1, y1, zb), (x0, y1, zb), c]
        f = [(0, 3, 2, 1), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)]
    closed(part, v, f, [mat] * len(f))


def lathe(part, profile, c, mat, segs=8, rot=0.0):
    """Closed surface of revolution; profile = [(r, z)] starting and ending at r = 0."""
    verts, rings = [], []
    for r, z in profile:
        if r < 1e-9:
            rings.append([len(verts)])
            verts.append((c[0], c[1], c[2] + z))
        else:
            ring = []
            for i in range(segs):
                a = rot + 2 * math.pi * i / segs
                ring.append(len(verts))
                verts.append((c[0] + r * math.cos(a), c[1] + r * math.sin(a), c[2] + z))
            rings.append(ring)
    faces = []
    for k in range(len(rings) - 1):
        A, B = rings[k], rings[k + 1]
        for i in range(segs):
            j = (i + 1) % segs
            if len(A) == 1:
                faces.append((A[0], B[j], B[i]))
            elif len(B) == 1:
                faces.append((A[i], A[j], B[0]))
            else:
                faces.append((A[i], A[j], B[j], B[i]))
    closed(part, verts, faces, [mat] * len(faces))


def blob(part, c, r, mat, squash=0.85, jitter=0.15):
    geo = bmesh.ops.create_icosphere(part.bm, subdivisions=1, radius=r)
    vs = geo["verts"]
    bmesh.ops.scale(part.bm, vec=(1.0, 1.0, squash), verts=vs)
    for v in vs:
        v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * r * jitter
    bmesh.ops.translate(part.bm, vec=c, verts=vs)
    idx = part.mi(mat)
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = idx


# ----------------------------------------------------------------------------- rect helpers
def inter(a, b, m=0.0):
    return a[0] - m < b[2] and b[0] - m < a[2] and a[1] - m < b[3] and b[1] - m < a[3]


def inside(r, m=0.0):
    return r[0] >= -H + m and r[1] >= -H + m and r[2] <= H - m and r[3] <= H - m


def clip(r):
    return (max(r[0], -H), max(r[1], -H), min(r[2], H), min(r[3], H))


ROADS = [tuple(r[:4]) for r in P["roads"]]
ROAD_KIND = ["asphalt" for _ in P["roads"]]   # every street is painted asphalt, like the connecting road tiles
WALKS = []  # sidewalk rects (towns)
if WALK:
    for (x0, y0, x1, y1) in ROADS:
        if x1 - x0 >= y1 - y0:
            WALKS += [clip((x0, y0 - WALK, x1, y0)), clip((x0, y1, x1, y1 + WALK))]
        else:
            WALKS += [clip((x0 - WALK, y0, x0, y1)), clip((x1, y0, x1 + WALK, y1))]
SQUARES = [tuple(r) for r in P.get("squares", [])]
PARKS = [tuple(r) for r in P.get("parks", [])]
PONDS = [tuple(r) for r in P.get("ponds", [])]
# the river through the tile (city-300-b): a sunken channel W-E between stone quays; the avenues cross it on bridges.
# Its two ends are RiverPort empties, where the terrain's river arm joins it (plans/done/map-generation-plan.md 4.2).
RIVER = tuple(P["river"]) if "river" in P else None
RIVERS = [RIVER] if RIVER else []
RIVER_WATER = -0.95   # water surface under the ground (z 0 before the lift: 0.95 m under the city ground)
RIVER_BED = -1.5
QUAY = 0.4            # quay wall thickness (inside the channel)

# hard obstacles for buildings / plots
OBST = ROADS + WALKS + SQUARES + PARKS + PONDS + RIVERS
PLACED = []      # building footprints (for tree spacing)
PLOTS = []       # village plot rects
LANDMARK_RECTS = []

# ----------------------------------------------------------------------------- ground (non-uniform grid, one material per cell)
xs = sorted({-H, H, *[min(max(c, -H), H) for r in ROADS + WALKS + SQUARES + PARKS + PONDS + RIVERS for c in (r[0], r[2])]})
ys = sorted({-H, H, *[min(max(c, -H), H) for r in ROADS + WALKS + SQUARES + PARKS + PONDS + RIVERS for c in (r[1], r[3])]})


def densify(vals, step):
    out = []
    for a, b in zip(vals[:-1], vals[1:]):
        n = max(1, int(math.ceil((b - a) / step - 1e-6)))
        out += [a + (b - a) * k / n for k in range(n)]
    return out + [vals[-1]]


xs, ys = densify(xs, 10.0), densify(ys, 10.0)


def cell_mat(x, y):
    p = (x, y, x, y)
    if any(inter(r, p, 1e-6) for r in RIVERS):
        return None   # the river channel (and the bridges over it) are built below
    for r, k in zip(ROADS, ROAD_KIND):
        if inter(r, p, 1e-6):
            return "asphalt" if k == "asphalt" else "dirt_road"
    if any(inter(r, p, 1e-6) for r in WALKS):
        return "sidewalk"
    if any(inter(r, p, 1e-6) for r in SQUARES):
        return "paving"
    if any(inter(r, p, 1e-6) for r in PONDS):
        return "water"
    if any(inter(r, p, 1e-6) for r in PARKS):
        return "grass_lush"
    return "grass"


gv = [[GROUND.bm.verts.new((x, y, 0.0)) for y in ys] for x in xs]
nx, ny = len(xs) - 1, len(ys) - 1
for i in range(nx):
    for j in range(ny):
        m = cell_mat((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2)
        if m is None:
            continue
        f = GROUND.bm.faces.new([gv[i][j], gv[i + 1][j], gv[i + 1][j + 1], gv[i][j + 1]])
        f.material_index = GROUND.mi(m)
rim = [gv[i][0] for i in range(nx + 1)] + [gv[nx][j] for j in range(1, ny + 1)] + \
      [gv[i][ny] for i in reversed(range(nx))] + [gv[0][j] for j in reversed(range(1, ny))]
if RIVERS:   # the bottom is cut where the river channel goes down through it
    bv = [[GROUND.bm.verts.new((x, y, -SKIRT)) for y in ys] for x in xs]
    low = [bv[i][0] for i in range(nx + 1)] + [bv[nx][j] for j in range(1, ny + 1)] + \
          [bv[i][ny] for i in reversed(range(nx))] + [bv[0][j] for j in reversed(range(1, ny))]
else:
    low = [GROUND.bm.verts.new((v.co.x, v.co.y, -SKIRT)) for v in rim]
soil = GROUND.mi("soil")
def in_river_mouth(a, b):
    """A skirt piece across one of the river's open ends (the water runs on into the terrain there)."""
    return any(abs(a.co.x) > H - 1e-6 and abs(b.co.x) > H - 1e-6 and r[1] - 1e-6 <= min(a.co.y, b.co.y)
               and max(a.co.y, b.co.y) <= r[3] + 1e-6 for r in RIVERS)


for k in range(len(rim)):
    a, b = rim[k], rim[(k + 1) % len(rim)]
    if in_river_mouth(a, b):
        continue
    GROUND.bm.faces.new([a, low[k], low[(k + 1) % len(rim)], b]).material_index = soil
if RIVERS:
    for i in range(nx):
        for j in range(ny):
            if cell_mat((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2) is not None:
                GROUND.bm.faces.new([bv[i][j + 1], bv[i + 1][j + 1], bv[i + 1][j], bv[i][j]]).material_index = soil
else:
    GROUND.bm.faces.new(list(reversed(low))).material_index = soil
# the grid points inside the river channel carry no face: removed
bmesh.ops.delete(GROUND.bm, geom=[v for v in GROUND.bm.verts if not v.link_faces], context="VERTS")
bmesh.ops.recalc_face_normals(GROUND.bm, faces=list(GROUND.bm.faces))
for f in GROUND.bm.faces:  # ground top must face up
    if f.calc_center_median().z > -1e-4 and f.normal.z < 0:
        bmesh.ops.reverse_faces(GROUND.bm, faces=[f])

# ----------------------------------------------------------------------------- the river channel and its bridges
if RIVER:
    rx0, ry0, rx1, ry1 = RIVER
    # bridges: every street (with its sidewalks) running N-S across the channel
    spans = sorted((r[0] - WALK, r[2] + WALK) for r in ROADS if r[3] - r[1] > r[2] - r[0] and r[1] <= ry0 and r[3] >= ry1)
    # (the decks end inside the quay walls and the parapets start inside the decks: no touching faces)
    for (bx0, bx1) in spans:
        box(GROUND, bx0, ry0 + 0.1, RIVER_WATER + 0.5, bx1, ry1 - 0.1, 0.05, "quay", top="asphalt")
        for (px0, px1) in ((bx0, bx0 + 0.35), (bx1 - 0.35, bx1)):
            box(GROUND, px0, ry0 + 0.1, 0.0, px1, ry1 - 0.1, 1.0, "quay")       # parapets
    # quay walls along both banks (under the bridges too), the bed and the water surface
    box(GROUND, rx0, ry0, RIVER_BED, rx1, ry0 + QUAY, 0.15, "quay")
    box(GROUND, rx0, ry1 - QUAY, RIVER_BED, rx1, ry1, 0.15, "quay")
    def plane(z, mat, up=True):
        vs = [GROUND.bm.verts.new(v) for v in ((rx0, ry0 + QUAY, z), (rx1, ry0 + QUAY, z), (rx1, ry1 - QUAY, z), (rx0, ry1 - QUAY, z))]
        f = GROUND.bm.faces.new(vs if up else list(reversed(vs)))
        f.normal_update()   # the UV projection in finish() reads the normal
        f.material_index = GROUND.mi(mat)
    plane(RIVER_BED, "river_bed")
    plane(RIVER_WATER, "river")

# ----------------------------------------------------------------------------- building pieces
SINK = 0.15
N_HOUSES = [0]
SMOKE = []      # chimney tops (villages): Smoke_* empties  # walls start below the ground so nothing is coplanar with it


BLDG = []       # (rect) of every walled building, for party-wall detection
WIN_JOBS = []   # deferred window jobs, run after all buildings exist


def party_wall(x0, y0, x1, y1, side, gap=0.8):
    """True if another building stands within `gap` of this wall (row houses: no windows there)."""
    me = (x0, y0, x1, y1)
    probe = {"s": (x0 + 0.2, y0 - gap, x1 - 0.2, y0), "n": (x0 + 0.2, y1, x1 - 0.2, y1 + gap),
             "w": (x0 - gap, y0 + 0.2, x0, y1 - 0.2), "e": (x1, y0 + 0.2, x1 + gap, y1 - 0.2)}[side]
    return any(b != me and inter(probe, b) for b in BLDG)


def windows_on(*args):
    WIN_JOBS.append(args)


SHUTTER = "shutter_green"


def windows_now(x0, y0, x1, y1, z0, floors, fh, spacing, skip_front_door=None, front=None, shutter=None):
    """Thin dark window boxes slightly proud of each wall (back side buried 2 cm in the wall).
    Cities: one glazed band per floor and wall instead of single windows (far fewer triangles)."""
    global SHUTTER
    SHUTTER = shutter or "shutter_green"
    T, OUT = 0.06, 0.04
    for side in ("s", "n", "w", "e"):
        if party_wall(x0, y0, x1, y1, side):
            continue
        if KIND == "city":
            for fl in range(1 if side == front else 0, floors):
                za, zb = z0 + fl * fh + 0.9, z0 + fl * fh + fh - 0.6
                if side == "s":
                    box(DETAIL, x0 + 0.6, y0 - OUT, za, x1 - 0.6, y0 - OUT + T, zb, "window")
                elif side == "n":
                    box(DETAIL, x0 + 0.6, y1 + OUT - T, za, x1 - 0.6, y1 + OUT, zb, "window")
                elif side == "w":
                    box(DETAIL, x0 - OUT, y0 + 0.6, za, x0 - OUT + T, y1 - 0.6, zb, "window")
                else:
                    box(DETAIL, x1 + OUT - T, y0 + 0.6, za, x1 + OUT, y1 - 0.6, zb, "window")
            continue
        horiz = side in ("s", "n")
        a0, a1 = (x0, x1) if horiz else (y0, y1)
        L = a1 - a0
        n = int((L - 1.2) // spacing)
        if n < 1:
            continue
        step = L / (n + 1) if n > 0 else L / 2
        for fl in range(floors):
            zc = z0 + fl * fh + fh * 0.55
            for k in range(1, n + 1):
                c = a0 + k * step
                ww, wh = 0.9, 1.2 if fh > 2.8 else 1.0
                if front == side and fl == 0 and skip_front_door is not None and abs(c - skip_front_door) < 1.3:
                    continue
                if side == "s":
                    box(DETAIL, c - ww / 2, y0 - OUT, zc - wh / 2, c + ww / 2, y0 - OUT + T, zc + wh / 2, "window")
                elif side == "n":
                    box(DETAIL, c - ww / 2, y1 + OUT - T, zc - wh / 2, c + ww / 2, y1 + OUT, zc + wh / 2, "window")
                elif side == "w":
                    box(DETAIL, x0 - OUT, c - ww / 2, zc - wh / 2, x0 - OUT + T, c + ww / 2, zc + wh / 2, "window")
                else:
                    box(DETAIL, x1 + OUT - T, c - ww / 2, zc - wh / 2, x1 + OUT, c + ww / 2, zc + wh / 2, "window")
                # street-front details (only the front: cheap): village shutters, town sills with some flower boxes
                if side == front and KIND == "village":
                    for e in (-1, 1):
                        a = c + e * (ww / 2 + 0.03)
                        facade_box(side, x0, y0, x1, y1, min(a, a + e * 0.42), max(a, a + e * 0.42), -0.03, 0.055,
                                   zc - wh / 2, zc + wh / 2, SHUTTER)
                elif side == front and KIND == "town":
                    facade_box(side, x0, y0, x1, y1, c - ww / 2 - 0.1, c + ww / 2 + 0.1, -0.03, 0.15,
                               zc - wh / 2 - 0.1, zc - wh / 2 - 0.02, "stone")
                    if fl > 0 and rng.random() < 0.3:
                        facade_box(side, x0, y0, x1, y1, c - ww / 2, c + ww / 2, 0.15, 0.36,
                                   zc - wh / 2 - 0.02, zc - wh / 2 + 0.2, "flower")


def door(side, x0, y0, x1, y1, c, w=1.0, h=2.1, mat="door"):
    T, OUT = 0.08, 0.05
    if KIND != "city":   # door step
        dz = (N_HOUSES[0] % 3) * 0.025   # neighbouring buildings' steps never share a top face
        facade_box(side, x0, y0, x1, y1, c - w / 2 - 0.25, c + w / 2 + 0.25, -0.02, 0.45, -0.07 - dz, 0.17 + dz, "stone")
    if side == "s":
        box(DETAIL, c - w / 2, y0 - OUT, -0.05, c + w / 2, y0 - OUT + T, h, mat)
    elif side == "n":
        box(DETAIL, c - w / 2, y1 + OUT - T, -0.05, c + w / 2, y1 + OUT, h, mat)
    elif side == "w":
        box(DETAIL, x0 - OUT, c - w / 2, -0.05, x0 - OUT + T, c + w / 2, h, mat)
    else:
        box(DETAIL, x1 + OUT - T, c - w / 2, -0.05, x1 + OUT, c + w / 2, h, mat)


def facade_box(side, x0, y0, x1, y1, a0, a1, o0, o1, z0, z1, mat):
    """A box on a wall: a0..a1 along the wall, o0..o1 outwards from it (negative = into the wall), z0..z1 height."""
    if side == "s":
        box(DETAIL, a0, y0 - o1, z0, a1, y0 - o0, z1, mat)
    elif side == "n":
        box(DETAIL, a0, y1 + o0, z0, a1, y1 + o1, z1, mat)
    elif side == "w":
        box(DETAIL, x0 - o1, a0, z0, x0 - o0, a1, z1, mat)
    else:
        box(DETAIL, x1 + o0, a0, z0, x1 + o1, a1, z1, mat)


def front_side(nrm):
    """The wall that faces the road: the road lies in direction -nrm from the building."""
    return {(0, 1): "s", (0, -1): "n", (1, 0): "w", (-1, 0): "e"}[nrm]


def house(r, nrm, wall, roof, roof_kind="gable", floors=1, fh=3.0, ridge=None, chimney=True, pitch=0.9):
    x0, y0, x1, y1 = r
    ztop = floors * fh
    BLDG.append(r)
    box(BUILD, x0, y0, -SINK, x1, y1, ztop, wall)
    box(BUILD, x0 - 0.03, y0 - 0.03, -0.1, x1 + 0.03, y1 + 0.03, 0.45, "plinth")  # plinth band
    o = 0.35 if KIND == "village" else 0.04
    w, d = x1 - x0, y1 - y0
    zb = ztop - 0.08
    if roof_kind == "flat":
        box(ROOF, x0 - 0.04, y0 - 0.04, zb, x1 + 0.04, y1 + 0.04, ztop + 0.35, "plinth", top="roof_flat")
        if w * d > 60 and rng.random() < 0.7:  # roof-top unit
            cx, cy = x0 + w * rng.uniform(0.3, 0.7), y0 + d * rng.uniform(0.3, 0.7)
            box(ROOF, cx - 0.9, cy - 0.7, ztop + 0.2, cx + 0.9, cy + 0.7, ztop + 1.3, "wall_grey")
            if KIND == "city":
                # small air-conditioning boxes and, on some roofs, a water tank on legs (never overlapping)
                taken = [(cx - 1.0, cy - 0.8, cx + 1.0, cy + 0.8)]
                tx = x0 + w * (0.2 if cx > (x0 + x1) / 2 else 0.8)
                ty = y0 + d * (0.2 if cy > (y0 + y1) / 2 else 0.8)
                tank = rng.random() < 0.35 and not inter((tx - 1.2, ty - 1.2, tx + 1.2, ty + 1.2), taken[0])
                if tank:
                    taken.append((tx - 1.2, ty - 1.2, tx + 1.2, ty + 1.2))
                for _k in range(rng.randint(1, 3)):
                    ax, ay = x0 + w * rng.uniform(0.15, 0.85), y0 + d * rng.uniform(0.15, 0.85)
                    ar = (ax - 0.55, ay - 0.45, ax + 0.55, ay + 0.45)
                    if any(inter(ar, t) for t in taken):
                        continue
                    taken.append(ar)
                    box(ROOF, ax - 0.45, ay - 0.35, ztop + 0.25, ax + 0.45, ay + 0.35, ztop + 0.85 + _k * 0.03, "steel")
                if tank:
                    for lx in (-0.7, 0.7):
                        for ly in (-0.7, 0.7):
                            box(ROOF, tx + lx - 0.08, ty + ly - 0.08, ztop + 0.2, tx + lx + 0.08, ty + ly + 0.08, ztop + 1.6, "steel")
                    lathe(ROOF, [(0.0, ztop + 1.55), (1.05, ztop + 1.55), (1.05, ztop + 3.4), (0.6, ztop + 3.9), (0.0, ztop + 3.95)],
                          (tx, ty, 0.0), "tank", segs=8)
    else:
        if ridge is None:
            ridge = "x" if w >= d else "y"
        span = d if ridge == "x" else w
        h = span / 2 * pitch
        if roof_kind == "hip":
            hip(ROOF, x0 - o, y0 - o, x1 + o, y1 + o, zb, h, roof)
        else:
            gable(ROOF, x0 - o, y0 - o, x1 + o, y1 + o, zb, h, ridge, roof)
        if chimney:
            cx = x0 + w * rng.uniform(0.25, 0.75)
            cy = y0 + d * rng.uniform(0.25, 0.75)
            if ridge == "x":
                cy = (y0 + y1) / 2 + rng.choice((-1, 1)) * d * 0.18
            else:
                cx = (x0 + x1) / 2 + rng.choice((-1, 1)) * w * 0.18
            box(ROOF, cx - 0.3, cy - 0.3, ztop, cx + 0.3, cy + 0.3, ztop + h + 0.6, "stone")
            if KIND == "village":
                SMOKE.append((cx, cy, ztop + h + 0.6 + 0.15))
    fs = front_side(nrm)
    dc = ((x0 + x1) / 2 if fs in ("s", "n") else (y0 + y1) / 2) + rng.uniform(-0.25, 0.25) * min(w, d)
    door(fs, x0, y0, x1, y1, dc)
    windows_on(x0, y0, x1, y1, 0.0, floors, fh, 2.6 if KIND == "town" else 3.2, dc, fs,
               rng.choice(["shutter_green", "shutter_brown", "shutter_blue"]))
    if KIND == "town" and floors >= 2 and rng.random() < 0.55:   # shop awning over the ground floor
        a0, a1 = (x0, x1) if fs in ("s", "n") else (y0, y1)
        dz = (N_HOUSES[0] % 3) * 0.03   # corner buildings' awnings never share a face
        facade_box(fs, x0, y0, x1, y1, a0 + 0.5, a1 - 0.5, -0.03, 1.1, fh - 0.62 + dz, fh - 0.48 + dz,
                   rng.choice(["awning_red", "awning_green", "awning_blue", "awning_cream"]))
    PLACED.append(r)
    N_HOUSES[0] += 1


def shed(r, mat="wood", roof="roof_brown"):
    x0, y0, x1, y1 = r
    box(BUILD, x0, y0, -SINK, x1, y1, 2.4, mat)
    w, d = x1 - x0, y1 - y0
    gable(ROOF, x0 - 0.25, y0 - 0.25, x1 + 0.25, y1 + 0.25, 2.32, min(w, d) * 0.35, "x" if w >= d else "y", roof)
    PLACED.append(r)


def fence(x0, y0, x1, y1, sides, mat="wood_light", gate=None):
    """Picket-style fence: posts every ~2 m + two rails. sides subset of 'snwe'. gate=(side, centre, width)."""
    for side in sides:
        if side in "sn":
            y = y0 if side == "s" else y1
            a, b, horiz = x0, x1, True
        else:
            x = x0 if side == "w" else x1
            a, b, horiz = y0, y1, False
        segs = [(a, b)]
        if gate and gate[0] == side:
            segs = [(a, gate[1] - gate[2] / 2), (gate[1] + gate[2] / 2, b)]
        for s0, s1 in segs:
            if s1 - s0 < 0.3:
                continue
            n = max(1, int(round((s1 - s0) / 2.0)))
            for k in range(n + 1):
                t = s0 + (s1 - s0) * k / n
                if not horiz and ((k == 0 and s0 == a) or (k == n and s1 == b)):
                    continue  # corner post already placed by the s/n side
                if horiz:
                    box(DETAIL, t - 0.06, y - 0.06, -0.1, t + 0.06, y + 0.06, 1.1, mat)
                else:
                    box(DETAIL, x - 0.06, t - 0.06, -0.1, x + 0.06, t + 0.06, 1.1, mat)
            for zr in (0.35, 0.85):
                if horiz:
                    box(DETAIL, s0, y - 0.03, zr, s1, y + 0.03, zr + 0.1, mat)
                else:  # side rails stop at the front/back rails (no overlapping coplanar faces)
                    box(DETAIL, x - 0.03, s0 + (0.035 if s0 == a else 0), zr + 0.012, x + 0.03, s1 - (0.035 if s1 == b else 0), zr + 0.088, mat)


def tree(x, y, s=1.0, kind=None):
    kind = kind or rng.choice(["deciduous", "deciduous", "deciduous", "conifer"])
    zb = -0.1 - rng.uniform(0.0, 0.06)  # varied buried depth: neighbouring trunk bases never coplanar
    if kind == "conifer":
        lathe(TREES, [(0.0, 0.0), (0.16 * s, 0.0), (0.11 * s, 1.0 * s), (0.0, 1.0 * s)], (x, y, zb), "bark", segs=6)
        rot = rng.uniform(0, 1)
        for k, (r, h, z) in enumerate([(1.3, 1.7, 0.8), (1.0, 1.6, 1.9), (0.7, 1.4, 2.9), (0.42, 1.2, 3.8)]):
            lathe(TREES, [(0.0, z * s + h * s), (r * s, z * s), (0.3 * r * s, z * s - 0.15 * s), (0.0, z * s - 0.15 * s)],
                  (x, y, zb), "pine", segs=8, rot=rot + k * 0.4)
    else:
        th = 1.8 * s
        lathe(TREES, [(0.0, 0.0), (0.2 * s, 0.0), (0.14 * s, th * 0.6), (0.1 * s, th + 0.3 * s), (0.0, th + 0.3 * s)],
              (x, y, zb), "bark", segs=7, rot=rng.uniform(0, 1))
        mat = rng.choice(["leaf_a", "leaf_a", "leaf_b", "leaf_c"])
        blob(TREES, (x, y, th + 1.0 * s), 1.25 * s, mat)
        a = rng.uniform(0, 2 * math.pi)
        blob(TREES, (x + 0.8 * s * math.cos(a), y + 0.8 * s * math.sin(a), th + 0.55 * s), 0.85 * s, mat)


# ----------------------------------------------------------------------------- landmarks
def church(cx, cy, rot, big=True):
    """Nave + choir with a front tower; rot = 0: tower on -Y side (entrance south), 1: tower on -X side."""
    nw, nl = (8.0, 15.0) if big else (5.0, 7.5)
    th = 18.0 if big else 9.0
    if rot == 0:
        nave = (cx - nw / 2, cy - nl / 2, cx + nw / 2, cy + nl / 2)
        tw = (cx - 2.2, nave[1] - 4.0, cx + 2.2, nave[1] + 0.4) if big else (cx - 1.3, nave[1] - 2.4, cx + 1.3, nave[1] + 0.3)
        ridge, fs = "y", "s"
    else:
        nave = (cx - nl / 2, cy - nw / 2, cx + nl / 2, cy + nw / 2)
        tw = (nave[0] - 4.0, cy - 2.2, nave[0] + 0.4, cy + 2.2) if big else (nave[0] - 2.4, cy - 1.3, nave[0] + 0.3, cy + 1.3)
        ridge, fs = "x", "w"
    wall_h = 8.0 if big else 4.5
    box(BUILD, *nave[:2], -SINK, *nave[2:], wall_h, "wall_white")
    gable(ROOF, nave[0] - 0.4, nave[1] - 0.4, nave[2] + 0.4, nave[3] + 0.4, wall_h - 0.08, nw / 2 * 1.1, ridge, "roof_tile")
    box(BUILD, *tw[:2], -SINK - 0.05, *tw[2:], th, "wall_white")
    box(BUILD, tw[0] - 0.12, tw[1] - 0.12, th - 0.6, tw[2] + 0.12, tw[3] + 0.12, th + 0.08, "wall_cream")  # cornice
    tcx, tcy = (tw[0] + tw[2]) / 2, (tw[1] + tw[3]) / 2
    r = (tw[2] - tw[0]) / 2
    lathe(ROOF, [(0.0, 0.0), (r * 1.0, 0.0), (r * 0.95, 1.0), (r * 0.35, 2.2 if big else 1.2), (r * 0.6, 3.0 if big else 1.7),
                 (0.08, 6.5 if big else 3.6), (0.0, 6.5 if big else 3.6)], (tcx, tcy, th - 0.05), "roof_copper", segs=8,
          rot=math.pi / 8)
    lathe(DETAIL, [(0.0, 0.0), (0.05, 0.0), (0.05, 1.2), (0.0, 1.2)], (tcx, tcy, th + (6.4 if big else 3.5)), "gold", segs=6)
    # long windows on the nave + entrance
    for side in (("e", "w") if rot == 0 else ("s", "n")):
        L0, L1 = (nave[1], nave[3]) if rot == 0 else (nave[0], nave[2])
        for k in range(1, 4 if big else 3):
            c = L0 + (L1 - L0) * k / (4 if big else 3)
            hw, z0, z1 = 0.55, wall_h * 0.35, wall_h * 0.82
            if side == "e":
                box(DETAIL, nave[2] - 0.02, c - hw, z0, nave[2] + 0.05, c + hw, z1, "window")
            elif side == "w":
                box(DETAIL, nave[0] - 0.05, c - hw, z0, nave[0] + 0.02, c + hw, z1, "window")
            elif side == "s":
                box(DETAIL, c - hw, nave[1] - 0.05, z0, c + hw, nave[1] + 0.02, z1, "window")
            else:
                box(DETAIL, c - hw, nave[3] - 0.02, z0, c + hw, nave[3] + 0.05, z1, "window")
    door(fs, *tw, tcy if fs == "w" else tcx, w=1.4, h=2.8)
    # clock / belfry openings on the tower
    for side in ("s", "n", "e", "w"):
        z0 = th - (3.4 if big else 2.2)
        hw = 0.45
        if side == "s":
            box(DETAIL, tcx - hw, tw[1] - 0.05, z0, tcx + hw, tw[1] + 0.02, z0 + 1.6, "window")
        elif side == "n":
            box(DETAIL, tcx - hw, tw[3] - 0.02, z0, tcx + hw, tw[3] + 0.05, z0 + 1.6, "window")
        elif side == "e":
            box(DETAIL, tw[2] - 0.02, tcy - hw, z0, tw[2] + 0.05, tcy + hw, z0 + 1.6, "window")
        else:
            box(DETAIL, tw[0] - 0.05, tcy - hw, z0, tw[0] + 0.02, tcy + hw, z0 + 1.6, "window")
    fp = (min(nave[0], tw[0]), min(nave[1], tw[1]), max(nave[2], tw[2]), max(nave[3], tw[3]))
    PLACED.append(fp)
    return fp


def townhall(cx, cy, rot):
    w, d = (18.0, 11.0) if rot in (0, 2) else (11.0, 18.0)
    r = (cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2)
    nrm = {0: (0, 1), 1: (1, 0), 2: (0, 1), 3: (-1, 0)}[rot] if rot != 2 else (0, -1)
    house(r, nrm, "wall_yellow", "roof_tile", roof_kind="hip", floors=2, fh=4.0, chimney=False, pitch=0.7)
    # small clock tower on the ridge
    tz = 8.0 + 1.0
    box(BUILD, cx - 1.3, cy - 1.3, 7.0, cx + 1.3, cy + 1.3, tz + 3.0, "wall_cream")
    hip(ROOF, cx - 1.6, cy - 1.6, cx + 1.6, cy + 1.6, tz + 2.95, 2.6, "roof_copper")
    for (dx, dy) in ((0, -1), (0, 1), (1, 0), (-1, 0)):
        if dy:
            box(DETAIL, cx - 0.5, cy + dy * 1.3 - (0.05 if dy < 0 else -0.05) - 0.02, tz + 1.0,
                cx + 0.5, cy + dy * 1.3 + (0.02 if dy < 0 else 0.05), tz + 2.0, "gold")
        else:
            box(DETAIL, cx + dx * 1.3 - (0.05 if dx < 0 else -0.05) - 0.02, cy - 0.5, tz + 1.0,
                cx + dx * 1.3 + (0.02 if dx < 0 else 0.05), cy + 0.5, tz + 2.0, "gold")
    return r


def fountain(cx, cy):
    lathe(DETAIL, [(0.0, -0.05), (2.2, -0.05), (2.2, 0.55), (1.95, 0.55), (1.95, 0.25), (0.0, 0.25)], (cx, cy, 0), "stone", segs=12)
    lathe(DETAIL, [(0.0, 0.2), (1.96, 0.2), (1.96, 0.42), (0.0, 0.42)], (cx, cy, 0), "water", segs=12)
    lathe(DETAIL, [(0.0, 0.3), (0.3, 0.3), (0.22, 1.6), (0.9, 1.75), (0.85, 1.95), (0.15, 1.95), (0.15, 2.5), (0.0, 2.5)],
          (cx, cy, 0), "stone", segs=10)
    r = (cx - 2.2, cy - 2.2, cx + 2.2, cy + 2.2)
    PLACED.append(r)
    return r


def well(cx, cy):
    lathe(DETAIL, [(0.0, -0.05), (0.7, -0.05), (0.7, 0.8), (0.55, 0.8), (0.55, 0.3), (0.0, 0.3)], (cx, cy, 0), "stone", segs=10)
    box(DETAIL, cx - 0.65, cy - 0.06, 0.6, cx - 0.53, cy + 0.06, 2.0, "wood")
    box(DETAIL, cx + 0.53, cy - 0.06, 0.6, cx + 0.65, cy + 0.06, 2.0, "wood")
    gable(DETAIL, cx - 0.85, cy - 0.6, cx + 0.85, cy + 0.6, 1.95, 0.6, "x", "roof_brown")
    PLACED.append((cx - 0.8, cy - 0.8, cx + 0.8, cy + 0.8))


def haystack(cx, cy, s=1.0):
    lathe(DETAIL, [(0.0, -0.05), (1.3 * s, -0.05), (1.35 * s, 0.9 * s), (0.9 * s, 2.0 * s), (0.0, 2.7 * s)], (cx, cy, 0), "hay", segs=10)
    PLACED.append((cx - 1.4 * s, cy - 1.4 * s, cx + 1.4 * s, cy + 1.4 * s))


for lm in P.get("landmarks", []):
    t, x, y, rot = lm
    if t == "church":
        fp = church(x, y, rot, big=True)
    elif t == "chapel":
        fp = church(x, y, rot, big=False)
    elif t == "townhall":
        fp = townhall(x, y, rot)
    else:
        fp = fountain(x, y)
    LANDMARK_RECTS.append(fp)
    if t != "fountain":
        OBST.append((fp[0] - 1.5, fp[1] - 1.5, fp[2] + 1.5, fp[3] + 1.5))

# ----------------------------------------------------------------------------- packing along roads
def edges():
    """Yield (P0, along, nrm, length) for each road side; nrm points away from the road."""
    for i, (x0, y0, x1, y1) in enumerate(ROADS):
        if x1 - x0 >= y1 - y0:
            yield (x0, y1 + WALK), (1, 0), (0, 1), x1 - x0
            yield (x0, y0 - WALK), (1, 0), (0, -1), x1 - x0
        else:
            yield (x1 + WALK, y0), (0, 1), (1, 0), y1 - y0
            yield (x0 - WALK, y0), (0, 1), (-1, 0), y1 - y0
    for (x0, y0, x1, y1) in SQUARES:  # buildings around a square face the square
        yield (x0, y1), (1, 0), (0, 1), x1 - x0
        yield (x0, y0), (1, 0), (0, -1), x1 - x0
        yield (x1, y0), (0, 1), (1, 0), y1 - y0
        yield (x0, y0), (0, 1), (-1, 0), y1 - y0


def rect_local(P0, al, nrm, u0, u1, v0, v1):
    pts = [(P0[0] + al[0] * u + nrm[0] * v, P0[1] + al[1] * u + nrm[1] * v) for u in (u0, u1) for v in (v0, v1)]
    return (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))


def free_rect(r, obst, margin, edge_m):
    if not inside(r, edge_m):
        return False
    return not any(inter(r, o, margin) for o in obst)


def pack(make_unit, w_range, d_range, setback, gap, min_d, edge_m=0.4, margin=0.25):
    for P0, al, nrm, L in edges():
        t = edge_m + 0.02
        while t < L - 2:
            w = rng.uniform(*w_range)
            placed = False
            for d in [x for x in (rng.uniform(*d_range), d_range[0], (d_range[0] + min_d) / 2, min_d) if x >= min_d]:
                r = rect_local(P0, al, nrm, t, t + w, setback, setback + d)
                if free_rect(r, OBST, margin, edge_m):
                    make_unit(r, nrm, al)
                    OBST.append(r)
                    t += w + gap
                    placed = True
                    break
            if not placed:
                t += 0.5


# ----------------------------------------------------------------------------- village
WALLS_V = ["wall_white", "wall_white", "wall_white", "wall_cream", "wall_yellow", "wall_ochre"]
ROOFS_V = ["roof_tile", "roof_tile", "roof_brown", "roof_tile", "thatch"]


def village_plot(r, nrm, al):
    x0, y0, x1, y1 = r
    PLOTS.append(r)
    pw = (x1 - x0) if al[0] else (y1 - y0)   # along the street
    pd = (y1 - y0) if al[0] else (x1 - x0)   # depth from the street

    def loc(u0, u1, v0, v1):  # plot-local -> world rect; u along street from the plot's start, v from street fence
        if nrm == (0, 1):
            return (x0 + u0, y0 + v0, x0 + u1, y0 + v1)
        if nrm == (0, -1):
            return (x0 + u0, y1 - v1, x0 + u1, y1 - v0)
        if nrm == (1, 0):
            return (x0 + v0, y0 + u0, x0 + v1, y0 + u1)
        return (x1 - v1, y0 + u0, x1 - v0, y0 + u1)

    side_left = rng.random() < 0.5
    hw = min(rng.uniform(6.2, 7.6), pw - 3.0)
    hd = min(rng.uniform(11.0, 15.5), pd - 3.0)
    hu0 = 0.8 if side_left else pw - 0.8 - hw
    hv0 = rng.uniform(1.6, 2.6)
    if hd >= 6:
        house(loc(hu0, hu0 + hw, hv0, hv0 + hd), nrm, rng.choice(WALLS_V), rng.choice(ROOFS_V),
              ridge="y" if al[0] else "x", floors=1, fh=3.0, pitch=1.0)
    # shed / barn behind
    v = hv0 + hd + 2.0
    if pd - v > 5.5:
        bw = min(rng.uniform(4.0, 7.0), pw - 2.0)
        bd = min(rng.uniform(4.0, 6.0), pd - v - 1.2)
        su0 = 0.8 if side_left else pw - 0.8 - bw
        shed(loc(su0, su0 + bw, v, v + bd))
        v += bd + 1.5
    # vegetable garden at the back
    gl = pd - v - 1.0
    if gl > 3.0:
        g0, g1 = 1.0, pw - 1.0
        rows = int(gl // 1.6)
        for k in range(rows):
            bv = v + 0.3 + k * 1.6
            rr = loc(g0, g1, bv, bv + 1.0)
            box(DETAIL, rr[0], rr[1], -0.05, rr[2], rr[3], 0.16, "garden_bed", top="crop" if k % 2 else "garden_bed")
    # yard: well or fruit trees
    yu = (hu0 + hw + 1.8) if side_left else 1.8
    yu1 = (pw - 1.2) if side_left else (hu0 - 1.8)
    if yu1 - yu > 2.0:
        cu = (yu + yu1) / 2
        if rng.random() < 0.35:
            rr = loc(cu - 0.8, cu + 0.8, hv0 + 3, hv0 + 4.6)
            well((rr[0] + rr[2]) / 2, (rr[1] + rr[3]) / 2)
        for _k in range(rng.randint(1, 2)):
            vv = rng.uniform(hv0 + 2.0, max(hv0 + 2.5, min(pd - 2.0, hv0 + hd)))
            rr = loc(cu - 0.1, cu + 0.1, vv, vv + 0.01)
            canopy = (rr[0] - 1.6, rr[1] - 1.6, rr[2] + 1.6, rr[3] + 1.6)
            if inside(canopy, 0.0) and not any(inter(canopy, b) for b in PLACED):
                tree((rr[0] + rr[2]) / 2, (rr[1] + rr[3]) / 2, rng.uniform(0.75, 1.0), "deciduous")
                PLACED.append((rr[0] - 0.4, rr[1] - 0.4, rr[2] + 0.4, rr[3] + 0.4))
    # fence around the plot with a gate on the street side
    fs = front_side(nrm)
    if fs in "sn":
        gx = loc(hu0 + hw + 1.4, hu0 + hw + 1.4, 0, 0)[0] if side_left else loc(hu0 - 1.4, hu0 - 1.4, 0, 0)[0]
        gate = (fs, gx, 2.6)
    else:
        gy = loc(hu0 + hw + 1.4, hu0 + hw + 1.4, 0, 0)[1] if side_left else loc(hu0 - 1.4, hu0 - 1.4, 0, 0)[1]
        gate = (fs, gy, 2.6)
    fence(x0, y0, x1, y1, "snwe", gate=gate)


if KIND == "village":
    pw = P.get("plot_w", (14.5, 18.0))
    pd = (24.0, 34.0) if S >= 50 else (12.0, 16.0)
    pack(village_plot, pw, pd, setback=1.2 if S >= 50 else 0.6, gap=0.4, min_d=9.0)
    if P.get("farm"):
        # haystacks on free meadow
        n_hay = 0
        for _t in range(400):
            if n_hay >= (2 if S <= 20 else 4):
                break
            x, y = rng.uniform(-H + 2, H - 2), rng.uniform(-H + 2, H - 2)
            rr = (x - 1.6, y - 1.6, x + 1.6, y + 1.6)
            if free_rect(rr, OBST + PLACED + PLOTS, 0.6, 0.6):
                haystack(x, y, rng.uniform(0.8, 1.1))
                OBST.append(rr)
                n_hay += 1

# ----------------------------------------------------------------------------- town
WALLS_T = ["wall_cream", "wall_yellow", "wall_ochre", "wall_pink", "wall_blue", "wall_green", "wall_white", "wall_grey"]


def town_building(r, nrm, al):
    x0, y0, x1, y1 = r
    fl_max = {50: 4, 100: 5}[int(S)]
    floors = rng.randint(2, fl_max)
    kind = rng.choice(["gable", "gable", "hip", "flat"]) if floors < 4 else rng.choice(["hip", "flat", "flat"])
    roof = rng.choice(["roof_tile", "roof_tile", "roof_brown", "roof_slate"])
    house(r, nrm, rng.choice(WALLS_T), roof, roof_kind=kind, floors=floors, fh=3.2,
          ridge="x" if al[0] else "y", chimney=kind != "flat", pitch=0.75)


def skyscraper(r, nrm, al, strength):
    """Glass tower on a podium: 1-2 setback tiers, floor slabs every storey, flat crown with plant room and mast."""
    x0, y0, x1, y1 = r
    BLDG.append(r)
    N_HOUSES[0] += 1
    PLACED.append(r)
    fh = 3.6
    pod = rng.randint(2, 3)
    zp = pod * fh
    box(BUILD, x0, y0, -SINK, x1, y1, zp, "concrete")
    windows_now(x0, y0, x1, y1, 0.0, pod, fh, 0, None, front_side(nrm))
    fs = front_side(nrm)
    dc = (x0 + x1) / 2 if fs in "sn" else (y0 + y1) / 2
    door(fs, x0, y0, x1, y1, dc, w=2.4, h=2.8, mat="glass")
    floors = int(12 + strength * rng.uniform(14, 34))
    glass = rng.choice(["glass", "glass", "glass_green"])
    ins = 1.6
    tx0, ty0, tx1, ty1 = x0 + ins, y0 + ins, x1 - ins, y1 - ins
    tiers = [floors] if floors < 22 or rng.random() < 0.35 else [int(floors * rng.uniform(0.55, 0.7)), floors]
    z = zp
    done = 0
    for k, top in enumerate(tiers):
        n = top - done
        zt = z + n * fh
        box(BUILD, tx0, ty0, z - 0.1, tx1, ty1, zt, glass)
        for f in range(n):  # floor slab rings (proud of the glass by 8 cm)
            zs = z + f * fh
            box(DETAIL, tx0 - 0.08, ty0 - 0.08, zs, tx1 + 0.08, ty1 + 0.08, zs + 0.32, "concrete")
        box(ROOF, tx0 - 0.15, ty0 - 0.15, zt - 0.05, tx1 + 0.15, ty1 + 0.15, zt + 0.6, "concrete", top="roof_flat")
        done, z = top, zt + 0.55
        if k + 1 < len(tiers):  # setback for the next tier
            w, d = tx1 - tx0, ty1 - ty0
            tx0, ty0, tx1, ty1 = tx0 + w * 0.18, ty0 + d * 0.18, tx1 - w * 0.18, ty1 - d * 0.18
    cx, cy = (tx0 + tx1) / 2, (ty0 + ty1) / 2
    w, d = tx1 - tx0, ty1 - ty0
    box(ROOF, cx - w * 0.25, cy - d * 0.25, z - 0.1, cx + w * 0.25, cy + d * 0.25, z + 3.2, "steel")
    if rng.random() < 0.6:
        box(DETAIL, cx - 0.15, cy - 0.15, z + 3.0, cx + 0.15, cy + 0.15, z + 3.0 + rng.uniform(8, 18), "steel")


def downtown(x, y):
    """0..1: how deep inside a skyscraper cluster the point lies."""
    return max([max(0.0, 1.0 - math.hypot(x - cx, y - cy) / R) for cx, cy, R in P.get("downtown", [])] + [0.0])


def city_building(r, nrm, al):
    x0, y0, x1, y1 = r
    k = downtown((x0 + x1) / 2, (y0 + y1) / 2)
    if k > 0.15 and min(x1 - x0, y1 - y0) >= 12 and rng.random() < 0.35 + 0.6 * k:
        skyscraper(r, nrm, al, k)
        return
    floors = rng.randint(4, 6 + int(3 * k))
    house(r, nrm, rng.choice(WALLS_T), "roof_flat", roof_kind="flat", floors=floors, fh=3.3, chimney=False)


if KIND == "city":
    pack(city_building, (12.0, 24.0), (13.0, 20.0), setback=0.1, gap=0.12, min_d=8.0, edge_m=0.3, margin=0.04)
    for _t in range(int(S * S / 8)):
        w, d = rng.uniform(12.0, 20.0), rng.uniform(12.0, 18.0)
        x, y = rng.uniform(-H, H - w), rng.uniform(-H, H - d)
        rr = (x, y, x + w, y + d)
        if not free_rect(rr, OBST, 3.0, 0.6):
            continue
        c = (x + w / 2, y + d / 2)
        best = min(ROADS + SQUARES, key=lambda q: math.hypot(min(max(c[0], q[0]), q[2]) - c[0], min(max(c[1], q[1]), q[3]) - c[1]))
        qx, qy = min(max(c[0], best[0]), best[2]) - c[0], min(max(c[1], best[1]), best[3]) - c[1]
        nrm = ((-1 if qx > 0 else 1), 0) if abs(qx) > abs(qy) else (0, (-1 if qy > 0 else 1))
        city_building(rr, nrm, (0, 1) if nrm[0] else (1, 0))
        OBST.append(rr)

if KIND == "town":
    pack(town_building, (7.0, 13.0), (9.0, 13.0), setback=0.1, gap=0.12, min_d=5.0, edge_m=0.3, margin=0.04)
    # courtyard buildings inside the blocks (keep 2.5 m yards around them)
    for _t in range(int(S * S / 6)):
        w, d = rng.uniform(7.0, 12.0), rng.uniform(7.0, 11.0)
        x, y = rng.uniform(-H, H - w), rng.uniform(-H, H - d)
        r = (x, y, x + w, y + d)
        if not free_rect(r, OBST, 2.5, 0.6):
            continue
        c = (x + w / 2, y + d / 2)
        best = min(ROADS + SQUARES, key=lambda q: math.hypot(min(max(c[0], q[0]), q[2]) - c[0], min(max(c[1], q[1]), q[3]) - c[1]))
        qx, qy = min(max(c[0], best[0]), best[2]) - c[0], min(max(c[1], best[1]), best[3]) - c[1]
        nrm = ((-1 if qx > 0 else 1), 0) if abs(qx) > abs(qy) else (0, (-1 if qy > 0 else 1))
        town_building(r, nrm, (0, 1) if nrm[0] else (1, 0))
        OBST.append(r)

# ----------------------------------------------------------------------------- squares / parks / street furniture
for (x0, y0, x1, y1) in SQUARES:
    # trees at the square corners (if free)
    for (x, y) in ((x0 + 2, y0 + 2), (x1 - 2, y0 + 2), (x0 + 2, y1 - 2), (x1 - 2, y1 - 2)):
        rr = (x - 1.2, y - 1.2, x + 1.2, y + 1.2)
        if not any(inter(rr, b) for b in PLACED):
            tree(x, y, 0.9, "deciduous")
            PLACED.append(rr)
    # benches
    for (x, y, horiz) in (((x0 + x1) / 2 - 3, y0 + 1.0, True), ((x0 + x1) / 2 + 3, y1 - 1.0, True)):
        rr = (x - 1.0, y - 0.4, x + 1.0, y + 0.4)
        if not any(inter(rr, b, 0.3) for b in PLACED):
            box(DETAIL, x - 0.9, y - 0.25, 0.38, x + 0.9, y + 0.25, 0.48, "wood")
            box(DETAIL, x - 0.8, y - 0.2, -0.065, x - 0.65, y + 0.2, 0.4, "plinth")
            box(DETAIL, x + 0.65, y - 0.2, -0.065, x + 0.8, y + 0.2, 0.4, "plinth")
            PLACED.append(rr)

# street trees along wide sidewalks
if WALK >= 2.0:
    for w in WALKS:
        x0, y0, x1, y1 = w
        horiz = x1 - x0 >= y1 - y0
        L = (x1 - x0) if horiz else (y1 - y0)
        n = int(L // (16 if KIND == "city" else 11))
        for k in range(n):
            t = (k + 0.5) * L / n
            x, y = ((x0 + t, (y0 + y1) / 2) if horiz else ((x0 + x1) / 2, y0 + t))
            rr = (x - 1.6, y - 1.6, x + 1.6, y + 1.6)
            road_hit = any(inter((x - 0.3, y - 0.3, x + 0.3, y + 0.3), r) for r in ROADS)
            if not road_hit and not any(inter(rr, b) for b in PLACED + LANDMARK_RECTS) and inside(rr, 0.2):
                tree(x, y, 0.75, "deciduous")
                PLACED.append((x - 0.5, y - 0.5, x + 0.5, y + 0.5))

# reeds around ponds
for (x0, y0, x1, y1) in PONDS:
    for _k in range(int((x1 - x0 + y1 - y0) * 0.7)):
        side = rng.randrange(4)
        if side < 2:
            x, y = rng.uniform(x0, x1), (y0 - 0.4 if side == 0 else y1 + 0.4)
        else:
            x, y = (x0 - 0.4 if side == 2 else x1 + 0.4), rng.uniform(y0, y1)
        if inside((x - 0.5, y - 0.5, x + 0.5, y + 0.5), 0.1) and not any(inter((x, y, x, y), r, 0.6) for r in ROADS + PLACED + PLOTS):
            blob(TREES, (x, y, 0.35), rng.uniform(0.3, 0.45), "leaf_c", squash=1.6, jitter=0.2)

# ----------------------------------------------------------------------------- tree scatter on free grass (Poisson)
def grass_at(x, y):
    p = (x, y, x, y)
    return not any(inter(r, p, 0.0) for r in ROADS + WALKS + SQUARES + PONDS + RIVERS)


density = {"village": 1 / 90.0, "town": 1 / 260.0, "city": 1 / 900.0}[KIND]
density_park = 1 / 30.0
target = int(S * S * density)
trees_pts = []
for _t in range(target * 60):
    if len(trees_pts) >= target:
        break
    x, y = rng.uniform(-H + 2.1, H - 2.1), rng.uniform(-H + 2.1, H - 2.1)
    if not grass_at(x, y):
        continue
    rr = (x - 1.7, y - 1.7, x + 1.7, y + 1.7)
    if any(inter(rr, b) for b in PLACED + LANDMARK_RECTS) or any(inter((x - 1.0, y - 1.0, x + 1.0, y + 1.0), r) for r in ROADS + WALKS + SQUARES + PONDS + RIVERS):
        continue
    if KIND == "village" and any(inter((x - 1.6, y - 1.6, x + 1.6, y + 1.6), p) for p in PLOTS):
        continue  # plots have their own fruit trees; keep fences clear
    if any(math.hypot(x - a, y - b) < 4.2 for a, b in trees_pts):
        continue
    trees_pts.append((x, y))
    tree(x, y, rng.uniform(0.8, 1.15))
for (x0, y0, x1, y1) in PARKS:
    n = int((x1 - x0) * (y1 - y0) * density_park)
    pts = []
    for _t in range(n * 60):
        if len(pts) >= n:
            break
        x, y = rng.uniform(x0 + 1.5, x1 - 1.5), rng.uniform(y0 + 1.5, y1 - 1.5)
        if any(math.hypot(x - a, y - b) < 3.6 for a, b in pts + trees_pts) or any(inter((x - 1.7, y - 1.7, x + 1.7, y + 1.7), q) for q in PLACED + LANDMARK_RECTS):
            continue
        pts.append((x, y))
        tree(x, y, rng.uniform(0.8, 1.2))
    # footpath stones across the park
    for k in range(int((y1 - y0) // 1.4)):
        yy = y0 + 0.7 + k * 1.4
        xx = (x0 + x1) / 2 + math.sin(yy * 0.25) * (x1 - x0) * 0.25
        sr = (xx - 0.5, yy - 0.4, xx + 0.5, yy + 0.4)
        if not any(math.hypot(xx - a, yy - b) < 1.0 for a, b in pts) and not any(inter(sr, q) for q in PLACED + LANDMARK_RECTS):
            box(DETAIL, xx - 0.5, yy - 0.4, -0.05, xx + 0.5, yy + 0.4, 0.04, "paving")

# ----------------------------------------------------------------------------- road markings
# Dashed centre line with the road tiles' rhythm (1.25 m dash, 2.5 m period, measured from the 5 m cell edges, so it
# continues across the tile edge onto the connecting road), zebra crossings at the junctions of towns and cities.
# Markings are closed thin boxes from 1 cm below to 1.2 cm above the asphalt (never coplanar with it).
MARK_Z = (-0.01, 0.012)
JUNCTIONS = [(inter_r) for i, a in enumerate(ROADS) for b in ROADS[i + 1:]
             for inter_r in [(max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3]))]
             if inter_r[0] < inter_r[2] - 1e-6 and inter_r[1] < inter_r[3] - 1e-6]
ZEBRA = KIND in ("town", "city")
KEEP_OUT = 4.2 if ZEBRA else 0.4      # no centre dashes this close to a junction (room for the zebra)


def mark(x0, y0, x1, y1):
    box(DETAIL, x0, y0, MARK_Z[0], x1, y1, MARK_Z[1], "marking")


N_MARK = [0]
for (x0, y0, x1, y1) in ROADS:
    along_x = x1 - x0 >= y1 - y0
    a0, a1 = (x0, x1) if along_x else (y0, y1)
    c = (y0 + y1) / 2 if along_x else (x0 + x1) / 2
    k = math.floor((a0 + H) / 2.5)
    while True:
        d0, d1 = -H + k * 2.5 + 0.625, -H + k * 2.5 + 1.875
        k += 1
        if d0 >= a1 - 1e-6:
            break
        if d0 < a0 - 1e-6 or d1 > a1 + 1e-6 or d0 < -H or d1 > H:
            continue
        seg = (d0, c - 0.075, d1, c + 0.075) if along_x else (c - 0.075, d0, c + 0.075, d1)
        if any(inter(seg, j, KEEP_OUT) for j in JUNCTIONS):
            continue
        mark(*seg)
        N_MARK[0] += 1
if ZEBRA:
    for j in JUNCTIONS:
        for (x0, y0, x1, y1) in ROADS:
            if not inter((x0, y0, x1, y1), j, 1e-6):
                continue
            along_x = x1 - x0 >= y1 - y0
            if along_x and (j[1] > y0 + 1e-6 or j[3] < y1 - 1e-6):
                continue      # this road is not the one crossing the junction across its full width
            if not along_x and (j[0] > x0 + 1e-6 or j[2] < x1 - 1e-6):
                continue
            w0, w1 = (y0, y1) if along_x else (x0, x1)
            for side in (-1, 1):
                e = (j[0] if side < 0 else j[2]) if along_x else (j[1] if side < 0 else j[3])
                s0, s1 = sorted((e + side * 0.8, e + side * 3.2))
                if s0 < -H or s1 > H or s0 < (x0 if along_x else y0) or s1 > (x1 if along_x else y1):
                    continue
                if any(inter((s0, w0, s1, w1) if along_x else (w0, s0, w1, s1), o, -0.01) for o in JUNCTIONS if o != j):
                    continue
                t = w0 + 0.35
                while t + 0.5 <= w1 - 0.3:
                    mark(*((s0, t, s1, t + 0.5) if along_x else (t, s0, t + 0.5, s1)))
                    t += 1.0
                    N_MARK[0] += 1
print("MARKINGS", N_MARK[0], "JUNCTIONS", len(JUNCTIONS))

# ----------------------------------------------------------------------------- street furniture
# street lamps: towns and cities on the kerb side of the sidewalk (both sides, staggered), villages on one side
LAMP_N = [0]


def lamp(x, y, ax, ay):
    """Post with an arm reaching (ax, ay) towards the road and a lamp head."""
    if not inside((x - 0.3, y - 0.3, x + 0.3, y + 0.3), 0.3):
        return
    rr = (x - 0.4, y - 0.4, x + 0.4, y + 0.4)
    if any(inter(rr, b, 0.1) for b in PLACED + LANDMARK_RECTS + PLOTS + PONDS + RIVERS + JUNCTIONS):
        return
    box(DETAIL, x - 0.07, y - 0.07, -0.1, x + 0.07, y + 0.07, 4.6, "lamp_post")
    ex, ey = x + ax * 1.1, y + ay * 1.1
    box(DETAIL, min(x, ex) - 0.04, min(y, ey) - 0.04, 4.46, max(x, ex) + 0.04, max(y, ey) + 0.04, 4.56, "lamp_post")
    box(DETAIL, ex - 0.2, ey - 0.2, 4.31, ex + 0.2, ey + 0.2, 4.48, "lamp")
    PLACED.append(rr)
    LAMP_N[0] += 1


for (x0, y0, x1, y1) in ROADS:
    horiz = x1 - x0 >= y1 - y0
    a0, a1 = (x0, x1) if horiz else (y0, y1)
    step = {"village": 26.0, "town": 18.0, "city": 24.0}[KIND]
    out = (WALK * 0.3 if WALK else 0.8)
    k = 0
    t = a0 + 6.0
    while t < a1 - 3.0:
        sides = (1,) if KIND == "village" else ((-1,) if k % 2 else (1,))
        for sd in sides:
            if horiz:
                y = (y1 + out) if sd > 0 else (y0 - out)
                lamp(t, y, 0, -sd)
            else:
                x = (x1 + out) if sd > 0 else (x0 - out)
                lamp(x, t, -sd, 0)
        t += step / (1 if KIND == "village" else 2)
        k += 1

# traffic lights at the town and city junctions (a post with a signal head at each corner)
if ZEBRA:
    for (jx0, jy0, jx1, jy1) in JUNCTIONS:
        for (x, y) in ((jx0 - 0.5, jy0 - 0.5), (jx1 + 0.5, jy0 - 0.5), (jx0 - 0.5, jy1 + 0.5), (jx1 + 0.5, jy1 + 0.5)):
            if not inside((x - 0.3, y - 0.3, x + 0.3, y + 0.3), 0.2) or any(inter((x - 0.3, y - 0.3, x + 0.3, y + 0.3), b) for b in PLACED):
                continue
            box(DETAIL, x - 0.06, y - 0.06, -0.1, x + 0.06, y + 0.06, 3.0, "lamp_post")
            box(DETAIL, x - 0.17, y - 0.17, 2.2, x + 0.17, y + 0.17, 3.15, "signal")
            PLACED.append((x - 0.3, y - 0.3, x + 0.3, y + 0.3))

# benches along park paths (cities) and round the squares
for (x0, y0, x1, y1) in PARKS + SQUARES:
    for _k in range(int((x1 - x0 + y1 - y0) / 9)):
        horiz = rng.random() < 0.5
        x = rng.uniform(x0 + 2, x1 - 2) if horiz else (x0 + 1.2 if rng.random() < 0.5 else x1 - 1.2)
        y = (y0 + 1.2 if rng.random() < 0.5 else y1 - 1.2) if horiz else rng.uniform(y0 + 2, y1 - 2)
        hx, hy = (0.9, 0.25) if horiz else (0.25, 0.9)
        rr = (x - hx - 0.2, y - hy - 0.2, x + hx + 0.2, y + hy + 0.2)
        if any(inter(rr, b, 0.2) for b in PLACED + LANDMARK_RECTS + PONDS + RIVERS):
            continue
        box(DETAIL, x - hx, y - hy, 0.38, x + hx, y + hy, 0.48, "wood")
        for e in (-0.75, 0.75):
            lx, ly = (x + e, y) if horiz else (x, y + e)
            box(DETAIL, lx - 0.07, ly - 0.2, -0.065, lx + 0.07, ly + 0.2, 0.4, "plinth") if horiz else \
                box(DETAIL, lx - 0.2, ly - 0.07, -0.065, lx + 0.2, ly + 0.07, 0.4, "plinth")
        PLACED.append(rr)
print("LAMPS", LAMP_N[0])

# ----------------------------------------------------------------------------- windows (after every building exists)
for job in WIN_JOBS:
    windows_now(*job)

# ----------------------------------------------------------------------------- finish + summary + save + export
objs = [p.finish() for p in (GROUND, BUILD, ROOF, DETAIL, TREES) if len(p.bm.faces)]


def empty(name, loc, props, size=0.5):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = size
    e.location = loc
    for k, v in props.items():
        e[k] = v
    collection.objects.link(e)
    return e


EMPTIES = []
for k, (x, y, z) in enumerate(SMOKE):
    EMPTIES.append(empty(f"Smoke_Chimney_{k + 1}", (x, y, z),
                         dict(emitter="smoke", rate=1.5, radius=0.22, speed=0.7, life=5.0, grow=3.0, color="#8f8f8f")))
ports = []
for (x0, y0, x1, y1) in ROADS:
    if x1 - x0 >= y1 - y0:
        c, w = (y0 + y1) / 2, y1 - y0
        if x0 <= -H + 1e-6:
            ports.append(("W", -H, c, w))
        if x1 >= H - 1e-6:
            ports.append(("E", H, c, w))
    else:
        c, w = (x0 + x1) / 2, x1 - x0
        if y0 <= -H + 1e-6:
            ports.append(("S", c, -H, w))
        if y1 >= H - 1e-6:
            ports.append(("N", c, H, w))
for k, (d, x, y, w) in enumerate(ports):
    off = (x + H) if d in "SN" else (y + H)
    assert abs((off - 2.5) / 5 - round((off - 2.5) / 5)) < 1e-6, f"port {d} at {x},{y} is not on a 5 m cell centre"
    EMPTIES.append(empty(f"RoadPort_{k + 1}", (x, y, 0.0), dict(road_port=1, dir=d, width=round(w, 2)), size=2.0))
# River ports: the two open ends of the channel, at the middle of the water surface. dir = the side it opens to;
# flow = "in" upstream (W), "out" downstream (E) (the model can be turned so the river flows the right way);
# width = the water between the quays (m), depth = the water surface under the city ground (m).
for k, r in enumerate(RIVERS):
    yc, ww = (r[1] + r[3]) / 2, r[3] - r[1] - 2 * QUAY
    for d, x, flow in (("W", r[0], "in"), ("E", r[2], "out")):
        EMPTIES.append(empty(f"RiverPort_{d}", (x, yc, RIVER_WATER),
                             dict(river_port=1, dir=d, flow=flow, width=round(ww, 2), depth=round(-RIVER_WATER, 2)), size=4.0))
# Street centrelines for the game's traffic (one Empty "Streets", prop streets = "x0,y0,x1,y1;..." in model metres,
# Blender x/y). A street ending on the side of another one is extended to that one's centreline, so they meet.
streets = []
for (x0, y0, x1, y1) in ROADS:
    along_x = x1 - x0 >= y1 - y0
    c = (y0 + y1) / 2 if along_x else (x0 + x1) / 2
    ends = [x0, x1] if along_x else [y0, y1]
    for n, e in enumerate(ends):
        pt = (e, c) if along_x else (c, e)
        for o in ROADS:
            if o == (x0, y0, x1, y1) or not inter((pt[0], pt[1], pt[0], pt[1]), o, 0.01):
                continue
            o_x = o[2] - o[0] >= o[3] - o[1]
            if o_x != along_x:
                ends[n] = (o[0] + o[2]) / 2 if along_x else (o[1] + o[3]) / 2
    streets.append((ends[0], c, ends[1], c) if along_x else (c, ends[0], c, ends[1]))
EMPTIES.append(empty("Streets", (0.0, 0.0, 0.0), dict(streets=";".join(",".join(f"{v:g}" for v in s) for s in streets)), size=1.0))
print("PORTS", [(d, x, y) for d, x, y, _ in ports], "SMOKE", len(SMOKE), "STREETS", len(streets))
bpy.context.view_layer.update()
mn = Vector((1e9,) * 3)
mx = Vector((-1e9,) * 3)
tris = 0
for ob in objs:
    tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for c in ob.bound_box:
        mn = Vector(map(min, mn, c))
        mx = Vector(map(max, mx, c))
print("DIMS", tuple(round(v, 3) for v in (mx - mn)), "TRIS", tris, "HOUSES", N_HOUSES[0], "PLOTS", len(PLOTS))

# Put the model ON the grid: lift everything so the soil skirt lies exactly on z = 0 (the city ground at SKIRT); a
# river channel reaches below it (the terrain's river runs under the ground level of the pad).
_low = -SKIRT
for _o in objs + EMPTIES:
    _o.location.z -= _low
bpy.context.view_layer.update()

ROOT.mkdir(parents=True, exist_ok=True)
blend_path = ROOT / f"{SLUG}.blend"
glb_path = ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_apply=True, export_yup=True,
                          export_extras=True)
print("WROTE", blend_path, glb_path)
