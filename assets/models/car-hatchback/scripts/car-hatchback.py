"""
Vehicle generator: low-poly road traffic (decoration only) - five cars and two buses.

This one file builds every traffic model; only the SLUG line differs between the copies in
assets/models/<slug>/scripts/<slug>.py:
    car-sedan  car-hatchback  car-suv  car-pickup  car-van  bus-city  bus-coach

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py

Outputs (model folder = parent of this script's folder): <slug>.blend and <slug>.glb.

Conventions: 1 BU = 1 m, Z up, front = +Y (three.js -Z, the game's yaw 0 = north), width along X,
origin at the centre of the footprint, wheels touching z = 0. Static model, no animation.
Build: side-profile prisms (lower body, glass greenhouse, roof slab) extruded across the width, so every part
is a closed solid; wheels are 12-sided cylinders standing 1-2 cm out of the body side; lights, bumpers, mirrors
and doors are small closed boxes. No two faces are coplanar (offsets >= 1 cm).
"""
import math
from pathlib import Path

import bpy
import bmesh

SLUG = "car-hatchback"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green/assets/models") / SLUG

# ----------------------------------------------------------------------------- presets
# body / glass / roof: side profiles (y, z), counter-clockwise seen from +X, extruded to +-half width.
# axles: y of each axle; r: wheel radius; colour: body paint.
PRESETS = {
    "car-sedan": dict(
        L=4.6, W=1.8, r=0.33, axles=(1.42, -1.38), colour=(0.62, 0.08, 0.07),
        body=[(-2.3, 0.25), (2.3, 0.25), (2.3, 0.62), (2.15, 0.8), (1.0, 0.93), (-1.3, 0.93), (-2.18, 0.9), (-2.3, 0.7)],
        glass=[(-1.32, 0.9), (1.02, 0.9), (0.45, 1.38), (-0.75, 1.38)], glass_w=0.82,
        roof=[(-0.82, 1.35), (0.52, 1.35), (0.44, 1.45), (-0.72, 1.45)],
        light_z=(0.6, 0.74), tail_z=(0.66, 0.82)),
    "car-hatchback": dict(
        L=4.0, W=1.76, r=0.31, axles=(1.25, -1.22), colour=(0.13, 0.33, 0.66),
        body=[(-2.0, 0.24), (2.0, 0.24), (2.0, 0.6), (1.85, 0.79), (0.95, 0.95), (-2.0, 0.95)],
        glass=[(-1.96, 0.92), (0.97, 0.92), (0.36, 1.43), (-1.82, 1.43)], glass_w=0.8,
        roof=[(-1.88, 1.4), (0.42, 1.4), (0.33, 1.5), (-1.8, 1.5)],
        light_z=(0.6, 0.74), tail_z=(0.7, 0.88)),
    "car-suv": dict(
        L=4.7, W=1.9, r=0.38, axles=(1.45, -1.42), colour=(0.22, 0.30, 0.24),
        body=[(-2.35, 0.34), (2.35, 0.34), (2.35, 0.78), (2.2, 0.96), (1.15, 1.06), (-2.35, 1.06)],
        glass=[(-2.3, 1.03), (1.18, 1.03), (0.6, 1.68), (-2.2, 1.68)], glass_w=0.88,
        roof=[(-2.27, 1.65), (0.66, 1.65), (0.56, 1.77), (-2.21, 1.77)],
        light_z=(0.76, 0.9), tail_z=(0.82, 1.0), rails=True),
    "car-pickup": dict(
        L=5.3, W=1.9, r=0.4, axles=(1.75, -1.6), colour=(0.86, 0.86, 0.84),
        body=[(-2.65, 0.4), (2.65, 0.4), (2.65, 0.76), (2.5, 0.98), (1.25, 1.06), (-2.65, 1.06)],
        glass=[(-0.55, 1.03), (1.28, 1.03), (0.66, 1.74), (-0.5, 1.74)], glass_w=0.88,
        roof=[(-0.58, 1.71), (0.72, 1.71), (0.61, 1.84), (-0.55, 1.84)],
        light_z=(0.78, 0.92), tail_z=(0.8, 1.0), bed=(-2.65, -0.66, 1.46)),
    "car-van": dict(
        L=4.9, W=1.96, r=0.36, axles=(1.62, -1.55), colour=(0.93, 0.78, 0.18),
        body=[(-2.45, 0.3), (2.45, 0.3), (2.45, 0.7), (2.35, 0.95), (1.62, 1.14), (-2.45, 1.14)],
        cargo=(-2.45, 0.9, 1.1, 2.02),
        glass=[(0.84, 1.11), (1.68, 1.11), (1.16, 1.86), (0.84, 1.86)], glass_w=0.92,
        roof=[(0.87, 1.83), (1.22, 1.83), (1.14, 1.95), (0.87, 1.95)],
        light_z=(0.72, 0.86), tail_z=(0.8, 1.05)),
    "bus-city": dict(
        L=12.0, W=2.55, r=0.5, axles=(3.55, -2.65), colour=(0.10, 0.36, 0.72), bus=True,
        lower=(0.32, 1.15), band=(1.1, 2.58), upper=(2.52, 2.98), doors=(4.6, 0.3, -3.6), pillar_step=1.55,
        light_z=(0.55, 0.75), tail_z=(0.7, 1.0)),
    "bus-coach": dict(
        L=12.5, W=2.55, r=0.52, axles=(4.55, -2.55, -3.85), colour=(0.93, 0.93, 0.91), bus=True, stripe=(0.75, 0.10, 0.10),
        lower=(0.38, 1.6), band=(1.55, 3.12), upper=(3.06, 3.56), doors=(5.2, -0.6), pillar_step=1.75,
        light_z=(0.66, 0.86), tail_z=(0.8, 1.2)),
}
P = PRESETS[SLUG]
HW = P["W"] / 2

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
col = bpy.data.collections.new(SLUG.replace("-", "_"))
scene.collection.children.link(col)

MATS = {}


def make_mat(name, color, metal=0.0, rough=0.8):
    m = bpy.data.materials.new(f"{SLUG}_{name}")
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*color, 1.0)
    MATS[name] = m


make_mat("paint", P["colour"], 0.0, 0.45)
make_mat("glass", (0.10, 0.15, 0.20), 0.0, 0.15)
make_mat("tyre", (0.05, 0.05, 0.05), 0.0, 0.95)
make_mat("hub", (0.62, 0.63, 0.65), 0.6, 0.4)
make_mat("plastic", (0.12, 0.12, 0.13), 0.0, 0.8)
make_mat("headlight", (0.95, 0.93, 0.80), 0.0, 0.2)
make_mat("taillight", (0.75, 0.06, 0.05), 0.0, 0.3)
make_mat("sign", (0.95, 0.55, 0.10), 0.0, 0.4)
if P.get("stripe"):
    make_mat("stripe", P["stripe"], 0.0, 0.45)

bm = bmesh.new()
MAT_INDEX = {}


def mi(name):
    if name not in MAT_INDEX:
        MAT_INDEX[name] = len(MAT_INDEX)
    return MAT_INDEX[name]


def solid(verts, faces, mat):
    vs = [bm.verts.new(v) for v in verts]
    fs = [bm.faces.new([vs[i] for i in f]) for f in faces]
    for f in fs:
        f.material_index = mi(mat)
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    return fs


def box(x0, y0, z0, x1, y1, z1, mat):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    solid(v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat)


def prism(profile, hw, mat):
    """Side profile (y, z) extruded from x = -hw to +hw; caps triangulated."""
    n = len(profile)
    verts = [(-hw, y, z) for y, z in profile] + [(hw, y, z) for y, z in profile]
    faces = [tuple(range(n)), tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    fs = solid(verts, faces, mat)
    bmesh.ops.triangulate(bm, faces=[f for f in fs if len(f.verts) > 4])


def cylinder_x(x0, x1, y, z, r, mat, segs=12):
    verts = []
    for x in (x0, x1):
        for k in range(segs):
            a = 2 * math.pi * (k + 0.5) / segs
            verts.append((x, y + r * math.cos(a), z + r * math.sin(a)))
    faces = [tuple(range(segs)), tuple(range(segs, 2 * segs))]
    faces += [(k, (k + 1) % segs, segs + (k + 1) % segs, segs + k) for k in range(segs)]
    fs = solid(verts, faces, mat)
    bmesh.ops.triangulate(bm, faces=[f for f in fs if len(f.verts) > 4])


L, r = P["L"], P["r"]
F, R = L / 2, -L / 2

# ----------------------------------------------------------------------------- body
if P.get("bus"):
    lo, band, up = P["lower"], P["band"], P["upper"]
    box(-HW, R, lo[0], HW, F, lo[1], "paint")
    box(-HW + 0.04, R + 0.03, band[0], HW - 0.04, F - 0.03, band[1], "glass")          # window band all round
    box(-HW, R, up[0], HW, F, up[1], "paint")
    # pillars between the side windows, and the corner posts
    y = R + 0.4
    while y + 0.14 < F - 0.45:
        if any(abs(y + 0.07 - dy) < 0.75 for dy in P["doors"]):
            y += P["pillar_step"]
            continue
        for s in (-1, 1):
            x0, x1 = sorted((s * (HW - 0.1), s * (HW - 0.02)))
            box(x0, y, band[0] + 0.02, x1, y + 0.14, band[1] - 0.02, "paint")
        y += P["pillar_step"]
    for yy in (F - 0.2, R + 0.05):
        for s in (-1, 1):
            x0, x1 = sorted((s * (HW - 0.15), s * (HW - 0.02)))
            box(x0, yy, band[0] + 0.02, x1, yy + 0.15, band[1] - 0.02, "paint")
    # doors on the right side (+X: kerb side in right-hand traffic)
    for dy in P["doors"]:
        box(HW - 0.01, dy - 0.6, lo[0] + 0.08, HW + 0.03, dy + 0.6, band[1] - 0.06, "glass")
    if P.get("stripe"):
        for s in (-1, 1):
            x0, x1 = sorted((s * (HW - 0.03), s * (HW + 0.04)))
            box(x0, R + 0.4, lo[1] - 0.32, x1, F - 0.6, lo[1] - 0.18, "stripe")
    box(-0.6, -2.5, up[1] - 0.02, 0.6, 1.5, up[1] + 0.28, "paint")                     # roof air conditioning
    box(-0.9, F - 0.045, band[1] - 0.34, 0.9, F + 0.012, band[1] - 0.1, "sign")         # destination sign
    box(-HW + 0.05, F - 0.05, lo[0] - 0.02, HW - 0.05, F + 0.06, lo[0] + 0.22, "plastic")  # bumpers
    box(-HW + 0.05, R - 0.06, lo[0] - 0.02, HW - 0.05, R + 0.05, lo[0] + 0.22, "plastic")
    for s in (-1, 1):                                                                     # mirrors on arms
        x0, x1 = sorted((s * (HW - 0.1), s * (HW + 0.22)))
        box(x0, F - 0.17, band[1] - 0.55, x1, F - 0.08, band[1] - 0.5, "plastic")
        x0, x1 = sorted((s * (HW + 0.16), s * (HW + 0.21)))
        box(x0, F - 0.145, band[1] - 0.95, x1, F - 0.105, band[1] - 0.53, "plastic")
else:
    prism(P["body"], HW, "paint")
    prism(P["glass"], P["glass_w"], "glass")
    prism(P["roof"], HW - 0.05, "paint")
    if P.get("cargo"):
        y0, y1, z0, z1 = P["cargo"]
        box(-HW + 0.005, y0 + 0.015, z0, HW - 0.005, y1, z1, "paint")
    if P.get("bed"):
        y0, y1, z1 = P["bed"]
        zb = P["body"][-1][1] - 0.04
        for s in (-1, 1):
            x0, x1 = sorted((s * (HW - 0.12), s * (HW - 0.005)))
            box(x0, y0 + 0.01, zb, x1, y1, z1, "paint")
        box(-HW + 0.12, y0 - 0.01, zb, HW - 0.12, y0 + 0.11, z1 - 0.02, "paint")          # tailgate
        box(-HW + 0.12, y1 - 0.12, zb, HW - 0.12, y1 + 0.01, z1 + 0.04, "paint")          # front wall of the bed
    if P.get("rails"):
        for s in (-1, 1):
            x0, x1 = sorted((s * (HW - 0.2), s * (HW - 0.26)))
            box(x0, P["roof"][0][0] + 0.15, P["roof"][2][1] - 0.02, x1, P["roof"][1][0] - 0.25, P["roof"][2][1] + 0.06, "plastic")
    z0 = P["body"][0][1]
    box(-HW + 0.04, F - 0.06, z0 - 0.02, HW - 0.04, F + 0.05, z0 + 0.2, "plastic")       # bumpers
    box(-HW + 0.04, R - 0.05, z0 - 0.02, HW - 0.04, R + 0.06, z0 + 0.2, "plastic")
    gl = P["glass"]
    my = max(y for y, _ in gl) - 0.12                                                     # mirrors at the A pillar
    mz = min(z for _, z in gl) + 0.12
    for s in (-1, 1):
        x0, x1 = sorted((s * (P["glass_w"] - 0.03), s * (HW + 0.14)))   # starts inside the glass: attached
        box(x0, my - 0.08, mz, x1, my + 0.04, mz + 0.12, "plastic")

# lights (protruding 1-3 cm from the front / back faces)
lz, tz = P["light_z"], P["tail_z"]
for s in (-1, 1):
    x0, x1 = sorted((s * (HW - 0.12), s * (HW - 0.42)))
    box(x0, F - 0.05, lz[0], x1, F + 0.025, lz[1], "headlight")
    box(x0, R - 0.025, tz[0], x1, R + 0.05, tz[1], "taillight")

# ----------------------------------------------------------------------------- wheels
ZC = r * math.cos(math.pi / 12)   # 12-sided tyre: its lowest flat lies exactly on z = 0
for ay in P["axles"]:
    for s in (-1, 1):
        a, b = sorted((s * (HW - 0.24), s * (HW + 0.015)))
        cylinder_x(a, b, ay, ZC, r, "tyre")
        a, b = sorted((s * (HW + 0.005), s * (HW + 0.045)))
        cylinder_x(a, b, ay, ZC, r * 0.55, "hub", segs=8)

# ----------------------------------------------------------------------------- finish
uv = bm.loops.layers.uv.new("UVMap")
for f in bm.faces:
    ax = max(range(3), key=lambda i: abs(f.normal[i]))
    a, b = [(1, 2), (0, 2), (0, 1)][ax]
    for lp in f.loops:
        lp[uv].uv = (lp.vert.co[a] / 2.0, lp.vert.co[b] / 2.0)
me = bpy.data.meshes.new(SLUG)
bm.to_mesh(me)
bm.free()
for name in sorted(MAT_INDEX, key=MAT_INDEX.get):
    me.materials.append(MATS[name])
ob = bpy.data.objects.new(SLUG, me)
col.objects.link(ob)
bpy.context.view_layer.update()
print("DIMS", tuple(round(v, 3) for v in ob.dimensions), "TRIS", sum(len(p.vertices) - 2 for p in me.polygons),
      "ZMIN", round(min(v.co.z for v in me.vertices), 4))

ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
bpy.ops.export_scene.gltf(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True)
print("WROTE", ROOT)
