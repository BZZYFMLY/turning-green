"""
tree-field: a 10 x 10 m meadow with sparsely scattered trees (mixed deciduous + conifers), a few bushes,
rocks and flower tufts. Low-poly, flat shaded foliage.

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/tree-field/scripts/tree-field.py

Outputs (model folder = parent of this script's folder):
    assets/models/tree-field/tree-field.blend
    assets/models/tree-field/tree-field.glb

Conventions: 1 BU = 1 m, Z up, footprint x -5..5, y -5..5, origin at the centre of the field,
ground ~ z 0 (gentle +-0.12 m undulation, 0.3 m skirt below; the whole model is finally lifted so the skirt bottom lies on z = 0 = the grid). Static model. Front = -Y.
Trees are placed with a seeded Poisson-disc rule (min spacing 3.2 m, 1.6 m from the border).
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
    ROOT = Path(r"d:/Development/turning-green/assets/models/tree-field")
SLUG = "tree-field"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

SIZE = 10.0
H = SIZE / 2
CELL = 0.25
SKIRT = 0.3
rng = random.Random(11)

MATS = {}


def make_mat(name, color, metal=0.0, rough=0.9):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    MATS[name] = m


make_mat("grass_a", (0.25, 0.42, 0.14))
make_mat("grass_b", (0.32, 0.48, 0.17))
make_mat("grass_dry", (0.46, 0.45, 0.20))
make_mat("soil", (0.28, 0.20, 0.13))
make_mat("bark", (0.30, 0.20, 0.12))
make_mat("leaf_a", (0.18, 0.40, 0.12))
make_mat("leaf_b", (0.30, 0.50, 0.14))
make_mat("leaf_autumn", (0.62, 0.38, 0.10))
make_mat("pine", (0.08, 0.28, 0.14))
make_mat("rock", (0.42, 0.40, 0.37))
make_mat("flower_white", (0.92, 0.92, 0.85))
make_mat("flower_yellow", (0.95, 0.78, 0.12))

collection = bpy.data.collections.new("TreeField")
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


def ground_h(x, y):
    edge = min(1.0, min(H - abs(x), H - abs(y)) / 0.8)  # flat at the border so tiles can butt together
    return edge * (0.07 * math.sin(0.9 * x + 0.4) * math.cos(0.7 * y) + 0.05 * math.sin(2.1 * y - 0.8) * math.sin(1.7 * x))


# ----------------------------------------------------------------------------- ground
gb = bmesh.new()
gm = []


def gmi(name):
    if name not in gm:
        gm.append(name)
    return gm.index(name)


n = int(SIZE / CELL)
grid = [[gb.verts.new((-H + i * CELL, -H + j * CELL, ground_h(-H + i * CELL, -H + j * CELL))) for j in range(n + 1)] for i in range(n + 1)]
for i in range(n):
    for j in range(n):
        f = gb.faces.new([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]])
        x, y = -H + (i + 0.5) * CELL, -H + (j + 0.5) * CELL
        v = math.sin(1.3 * x + 0.5) * math.sin(1.1 * y + 1.0) + 0.6 * math.sin(3.1 * x) * math.cos(2.7 * y)
        f.material_index = gmi("grass_dry" if v > 0.95 else "grass_b" if v > 0.15 else "grass_a")
rim = ([grid[i][0] for i in range(n + 1)], [grid[n][j] for j in range(n + 1)],
       [grid[i][n] for i in reversed(range(n + 1))], [grid[0][j] for j in reversed(range(n + 1))])
bot = {}
for side in rim:
    for v in side:
        k = (round(v.co.x, 4), round(v.co.y, 4))
        if k not in bot:
            bot[k] = gb.verts.new((v.co.x, v.co.y, -SKIRT))
    for a, b in zip(side[:-1], side[1:]):
        gb.faces.new([a, bot[(round(a.co.x, 4), round(a.co.y, 4))], bot[(round(b.co.x, 4), round(b.co.y, 4))], b]).material_index = gmi("soil")
gb.faces.new([bot[(-H, -H)], bot[(H, -H)], bot[(H, H)], bot[(-H, H)]]).material_index = gmi("soil")
bmesh.ops.recalc_face_normals(gb, faces=list(gb.faces))
ground = finish(gb, gm, "Field_Ground")

# ----------------------------------------------------------------------------- tree placement (Poisson disc)
pts = []
tries = 0
while len(pts) < 7 and tries < 4000:
    tries += 1
    p = (rng.uniform(-H + 1.4, H - 1.6), rng.uniform(-H + 1.4, H - 1.6))
    if all(math.hypot(p[0] - q[0], p[1] - q[1]) > 3.2 for q in pts):
        pts.append(p)

tb = bmesh.new()
tm = []


def tmi(name):
    if name not in tm:
        tm.append(name)
    return tm.index(name)


def paint(faces, mat, smooth=False):
    for f in faces:
        f.material_index = tmi(mat)
        f.smooth = smooth


def lathe(profile, c, mat, segs=8, smooth=False, rot=0.0):
    rings = []
    for r, z in profile:
        if r < 1e-9:
            rings.append([tb.verts.new((c[0], c[1], c[2] + z))])
        else:
            rings.append([tb.verts.new((c[0] + r * math.cos(rot + 2 * math.pi * i / segs), c[1] + r * math.sin(rot + 2 * math.pi * i / segs), c[2] + z)) for i in range(segs)])
    faces = []
    for k in range(len(profile) - 1):
        A, B = rings[k], rings[k + 1]
        for i in range(segs):
            j = (i + 1) % segs
            if len(A) == 1:
                vs = [A[0], B[j], B[i]]
            elif len(B) == 1:
                vs = [A[i], A[j], B[0]]
            else:
                vs = [A[i], A[j], B[j], B[i]]
            faces.append(tb.faces.new(vs))
    bmesh.ops.recalc_face_normals(tb, faces=faces)
    paint(faces, mat, smooth)


def blob(c, r, mat, squash=0.85, jitter=0.18):
    geo = bmesh.ops.create_icosphere(tb, subdivisions=2, radius=r)
    vs = geo["verts"]
    bmesh.ops.scale(tb, vec=(1.0, 1.0, squash), verts=vs)
    for v in vs:
        v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * r * jitter
    bmesh.ops.translate(tb, vec=c, verts=vs)
    paint(list({f for v in vs for f in v.link_faces}), mat)


def deciduous(x, y, z0, s):
    th = 1.3 * s
    lathe([(0.0, 0.0), (0.17 * s, 0.0), (0.12 * s, th * 0.6), (0.09 * s, th), (0.0, th)], (x, y, z0 - 0.05), "bark", segs=8, rot=rng.uniform(0, 1))
    mat = rng.choice(["leaf_a", "leaf_a", "leaf_b", "leaf_autumn"])
    top = z0 + th
    blob((x, y, top + 0.75 * s), 0.85 * s, mat)
    for k in range(3):
        a = rng.uniform(0, 2 * math.pi) + k * 2.1
        blob((x + 0.6 * s * math.cos(a), y + 0.6 * s * math.sin(a), top + (0.35 + 0.2 * k) * s), 0.55 * s, mat)


def conifer(x, y, z0, s):
    lathe([(0.0, 0.0), (0.14 * s, 0.0), (0.1 * s, 0.9 * s), (0.0, 0.9 * s)], (x, y, z0 - 0.05), "bark", segs=6)
    rot = rng.uniform(0, 1)
    for k, (r, h, z) in enumerate([(1.0, 1.3, 0.7), (0.78, 1.2, 1.55), (0.55, 1.1, 2.3), (0.34, 0.9, 3.0)]):
        lathe([(0.0, z * s + h * s), (r * s, z * s), (0.3 * r * s, z * s - 0.12 * s), (0.0, z * s - 0.12 * s)], (x, y, z0 - 0.05), "pine", segs=9, rot=rot + k * 0.4)


kinds = ["deciduous", "conifer", "deciduous", "conifer", "deciduous", "conifer", "deciduous"]
for (x, y), kind in zip(pts, kinds):
    z0 = ground_h(x, y)
    s = rng.uniform(0.85, 1.15)
    (deciduous if kind == "deciduous" else conifer)(x, y, z0, s)

# bushes, rocks and flower tufts in the gaps
def free(p, d):
    return all(math.hypot(p[0] - q[0], p[1] - q[1]) > d for q in pts) and abs(p[0]) < H - 0.4 and abs(p[1]) < H - 0.4


for _ in range(5):  # bushes
    for _t in range(50):
        p = (rng.uniform(-H, H), rng.uniform(-H, H))
        if free(p, 1.6):
            # centre low enough that the squashed, jittered blob always sinks into the ground (no floating bush)
            blob((p[0], p[1], ground_h(*p) + 0.16), rng.uniform(0.35, 0.5), rng.choice(["leaf_a", "leaf_b"]), squash=0.7, jitter=0.2)
            pts.append(p)
            break
for _ in range(5):  # rocks
    for _t in range(50):
        p = (rng.uniform(-H, H), rng.uniform(-H, H))
        if free(p, 1.4):
            blob((p[0], p[1], ground_h(*p) + 0.05), rng.uniform(0.18, 0.32), "rock", squash=0.6, jitter=0.25)
            pts.append(p)
            break
for _ in range(7):  # flower tufts: small cluster of tiny blobs
    for _t in range(50):
        p = (rng.uniform(-H, H), rng.uniform(-H, H))
        if free(p, 1.2):
            mat = rng.choice(["flower_white", "flower_yellow"])
            for k in range(5):
                q = (p[0] + rng.uniform(-0.25, 0.25), p[1] + rng.uniform(-0.25, 0.25))
                blob((q[0], q[1], ground_h(*q) + 0.04), 0.045, mat, squash=1.0, jitter=0.0)
            pts.append(p)
            break

trees = finish(tb, tm, "Field_Trees")

# ----------------------------------------------------------------------------- summary + save + export
bpy.context.view_layer.update()
mn = Vector((1e9,) * 3)
mx = Vector((-1e9,) * 3)
tris = 0
for ob in (ground, trees):
    tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for c in ob.bound_box:
        mn = Vector(map(min, mn, c))
        mx = Vector(map(max, mx, c))
print("DIMS", tuple(round(v, 3) for v in (mx - mn)), "MIN", tuple(round(v, 3) for v in mn),
      "MAX", tuple(round(v, 3) for v in mx), "TRIS", tris, "TREES", len(kinds))

# Put the model ON the grid: lift everything so the lowest point (the terrain skirt) lies exactly on z = 0.
bpy.context.view_layer.update()
_low = min((o.matrix_world @ Vector(c)).z for o in bpy.data.objects if o.type == "MESH" for c in o.bound_box)
for _o in bpy.data.objects:
    if _o.parent is None:
        _o.location.z -= _low
bpy.context.view_layer.update()

ROOT.mkdir(parents=True, exist_ok=True)
blend_path = ROOT / f"{SLUG}.blend"
glb_path = ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_apply=True, export_yup=True)
print("WROTE", blend_path, glb_path)
