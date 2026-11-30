"""
lake: a 10 x 10 m terrain tile with a small lake (~7 m across, irregular shoreline, ~0.8 m deep),
a sandy shore band, grass banks and small stones scattered around the water (a few lie in the shallows).

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/lake/scripts/lake.py

Outputs (model folder = parent of this script's folder):
    assets/models/lake/lake.blend
    assets/models/lake/lake.glb

Conventions: 1 BU = 1 m, Z up, footprint x -5..5, y -5..5, origin at the tile centre. Nothing lies below the grid:
the underside is z = 0, lake bed z = 0.05, water surface z = 0.22 (semi-transparent), bank z ~ 0.32.
Static model. Front = -Y.
"""
import math
import random
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"d:/Development/turning-green/assets/models/lake")
SLUG = "lake"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

SIZE = 10.0
H = SIZE / 2
CELL = 0.2
BANK = 0.32     # bank height above the grid (z = 0 is the lowest point of the model)
DEPTH = -0.05   # terrain_h(bed) = -DEPTH -> lake bed at z = +0.05 (nothing below the grid)
WATER_Z = 0.22  # water surface
BASE = 0.0      # underside of the model
rng = random.Random(5)
LC = (0.2, -0.1)   # lake centre

MATS = {}


def make_mat(name, color, rough=0.9, alpha=1.0):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Roughness"].default_value = rough
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        b.inputs["Metallic"].default_value = 0.0
        for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
            try:
                setattr(m, attr, val)
            except (AttributeError, TypeError):
                pass
    MATS[name] = m


make_mat("grass_a", (0.25, 0.42, 0.14))
make_mat("grass_b", (0.32, 0.48, 0.17))
make_mat("sand", (0.62, 0.55, 0.38))
make_mat("mud", (0.20, 0.17, 0.12))
make_mat("soil", (0.28, 0.20, 0.13))
make_mat("water", (0.10, 0.34, 0.48), rough=0.08, alpha=0.72)
make_mat("stone_a", (0.45, 0.43, 0.40))
make_mat("stone_b", (0.34, 0.33, 0.32))
make_mat("stone_c", (0.55, 0.52, 0.46))

collection = bpy.data.collections.new("Lake")
scene.collection.children.link(collection)


def finish(bm, mats, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MATS[m])
    ob = bpy.data.objects.new(name, me)
    collection.objects.link(ob)
    return ob


def shore_r(a):
    """irregular shoreline radius around the lake centre at angle a."""
    return 3.1 + 0.35 * math.sin(2 * a + 0.6) + 0.22 * math.sin(3 * a + 2.0) + 0.12 * math.sin(5 * a)


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def terrain_h(x, y):
    dx, dy = x - LC[0], y - LC[1]
    d, a = math.hypot(dx, dy), math.atan2(dy, dx)
    r = shore_r(a)
    bump = 0.05 * math.sin(1.7 * x + 0.3) * math.cos(1.3 * y)
    edge = min(1.0, min(H - abs(x), H - abs(y)) / 0.6)       # flat at the tile border (tileable)
    bank = BANK + bump * edge
    # slope from the bank down into the lake: bank at the shoreline + 0.35, lake bed 1.4 m further in
    t = smooth((r + 0.35 - d) / 1.5)
    return bank - (bank + DEPTH) * t


# ----------------------------------------------------------------------------- terrain
tb = bmesh.new()
tmats = []


def tmi(name):
    if name not in tmats:
        tmats.append(name)
    return tmats.index(name)


n = int(SIZE / CELL)
grid = [[tb.verts.new((-H + i * CELL, -H + j * CELL, terrain_h(-H + i * CELL, -H + j * CELL))) for j in range(n + 1)] for i in range(n + 1)]
for i in range(n):
    for j in range(n):
        f = tb.faces.new([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]])
        x, y = -H + (i + 0.5) * CELL, -H + (j + 0.5) * CELL
        z = (grid[i][j].co.z + grid[i + 1][j + 1].co.z) / 2
        d, a = math.hypot(x - LC[0], y - LC[1]), math.atan2(y - LC[1], x - LC[0])
        r = shore_r(a)
        if z < WATER_Z + 0.02:
            m = "mud"
        elif d < r + 0.9:
            m = "sand"
        else:
            m = "grass_b" if math.sin(1.3 * x + 0.5) * math.sin(1.1 * y + 1.0) > 0.1 else "grass_a"
        f.material_index = tmi(m)
rim = ([grid[i][0] for i in range(n + 1)], [grid[n][j] for j in range(n + 1)],
       [grid[i][n] for i in reversed(range(n + 1))], [grid[0][j] for j in reversed(range(n + 1))])
bot = {}
for side in rim:
    for v in side:
        k = (round(v.co.x, 4), round(v.co.y, 4))
        if k not in bot:
            bot[k] = tb.verts.new((v.co.x, v.co.y, BASE))
    for a, b in zip(side[:-1], side[1:]):
        tb.faces.new([a, bot[(round(a.co.x, 4), round(a.co.y, 4))], bot[(round(b.co.x, 4), round(b.co.y, 4))], b]).material_index = tmi("soil")
tb.faces.new([bot[(-H, -H)], bot[(H, -H)], bot[(H, H)], bot[(-H, H)]]).material_index = tmi("soil")
bmesh.ops.recalc_face_normals(tb, faces=list(tb.faces))
terrain = finish(tb, tmats, "Lake_Terrain")

# ----------------------------------------------------------------------------- water surface (follows the shoreline, z = 0)
wb = bmesh.new()
SEG, RINGS = 64, 8
wv = [[wb.verts.new((LC[0] + (shore_r(2 * math.pi * i / SEG) + 0.12) * (k / RINGS) * math.cos(2 * math.pi * i / SEG),
                      LC[1] + (shore_r(2 * math.pi * i / SEG) + 0.12) * (k / RINGS) * math.sin(2 * math.pi * i / SEG), WATER_Z))
       for i in range(SEG)] for k in range(1, RINGS + 1)]
centre = wb.verts.new((LC[0], LC[1], WATER_Z))
for i in range(SEG):
    j = (i + 1) % SEG
    wb.faces.new([centre, wv[0][i], wv[0][j]])
    for k in range(RINGS - 1):
        wb.faces.new([wv[k][i], wv[k + 1][i], wv[k + 1][j], wv[k][j]])
for f in wb.faces:
    f.material_index = 0
bmesh.ops.recalc_face_normals(wb, faces=list(wb.faces))
for f in wb.faces:
    if f.normal.z < 0:
        f.normal_flip()
water = finish(wb, ["water"], "Lake_Water")

# ----------------------------------------------------------------------------- stones
sb = bmesh.new()
smats = []


def smi(name):
    if name not in smats:
        smats.append(name)
    return smats.index(name)


placed = []


def stone(x, y, r):
    geo = bmesh.ops.create_icosphere(sb, subdivisions=1, radius=r)
    vs = geo["verts"]
    bmesh.ops.scale(sb, vec=(rng.uniform(0.9, 1.4), rng.uniform(0.8, 1.2), rng.uniform(0.5, 0.75)), verts=vs)
    for v in vs:
        v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * r * 0.15
    bmesh.ops.rotate(sb, cent=(0, 0, 0), matrix=Matrix.Rotation(rng.uniform(0, 6.28), 3, "Z"), verts=vs)
    z = terrain_h(x, y) + r * 0.2
    bmesh.ops.translate(sb, vec=(x, y, z), verts=vs)
    m = rng.choice(["stone_a", "stone_a", "stone_b", "stone_c"])
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = smi(m)
        f.smooth = False
    placed.append((x, y, r))


def ok(x, y, r):
    return abs(x) < H - r - 0.1 and abs(y) < H - r - 0.1 and all(math.hypot(x - px, y - py) > r + pr + 0.03 for px, py, pr in placed)


def scatter(count, r_lo, r_hi, off_lo, off_hi):
    made = 0
    for _ in range(count * 30):
        if made >= count:
            break
        a = rng.uniform(0, 2 * math.pi)
        r = rng.uniform(r_lo, r_hi)
        d = shore_r(a) + rng.uniform(off_lo, off_hi)
        x, y = LC[0] + d * math.cos(a), LC[1] + d * math.sin(a)
        if ok(x, y, r):
            stone(x, y, r)
            made += 1


scatter(5, 0.28, 0.4, 0.25, 0.9)      # a few larger boulders on the bank
scatter(30, 0.1, 0.2, -0.1, 0.8)      # many small stones hugging the shoreline
scatter(14, 0.05, 0.1, -0.3, 1.3)     # pebbles
scatter(5, 0.08, 0.16, -0.6, -0.15)   # stones in the shallows
stones = finish(sb, smats, "Lake_Stones")

# ----------------------------------------------------------------------------- summary + save + export
bpy.context.view_layer.update()
mn = Vector((1e9,) * 3)
mx = Vector((-1e9,) * 3)
tris = 0
for ob in (terrain, water, stones):
    tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for c in ob.bound_box:
        mn = Vector(map(min, mn, c))
        mx = Vector(map(max, mx, c))
print("DIMS", tuple(round(v, 3) for v in (mx - mn)), "MIN", tuple(round(v, 3) for v in mn),
      "MAX", tuple(round(v, 3) for v in mx), "TRIS", tris, "STONES", len(placed))

ROOT.mkdir(parents=True, exist_ok=True)
blend_path = ROOT / f"{SLUG}.blend"
glb_path = ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_apply=True, export_yup=True)
print("WROTE", blend_path, glb_path)
