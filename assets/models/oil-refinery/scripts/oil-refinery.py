"""Oil refinery (olajfinomito): 20 x 20 m site with two distillation columns, a fired heater with stack,
storage tanks in a bund, an LPG sphere, an air cooler, a pipe rack, a control room and a flare stack.

Inputs : none (the scene is cleared and rebuilt from scratch).
Outputs: assets/models/oil-refinery/oil-refinery.blend
         assets/models/oil-refinery/oil-refinery.glb   (meshes + Smoke_* empties as glTF extras)
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : concrete slab x -10..10, y -10..10, top at z = 0.2 (footprint exactly 20 x 20 m).
         Back (+Y): column A (-6, 6), column B (-2, 6.5), fired heater + stack (3.5, 6.5), flare (8.6, 8.6).
         Middle   : pipe rack along X at y = 1.5, process pipes at y = 3.6.
         Front (-Y): two tanks in a bund (-6.5, -6.5) / (-1.2, -6.5), LPG sphere (6.5, -6.5), control room
         (-8.4, -1.9), air cooler (6.2, -2.2). Entrance gap in the front fence at x -2..2.
Smoke  : two emitters, Smoke_Stack (heater stack) and Smoke_Flare (flare tip), see model-script-and-scale-sheet.
         Their heights are measured from the mesh (top of the faces using M_Stack / M_Flame).
Style  : chunky low-poly flat colours like the factory / coal-mine models.
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py \
      assets/models/oil-refinery/scripts/oil-refinery.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

SLUG = "oil-refinery"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

G = 0.2                      # ground slab top
COL_A = Vector((-6.0, 6.0, 0.0))
COL_B = Vector((-2.0, 6.5, 0.0))
HEATER = Vector((3.5, 6.5, 0.0))
FLARE = Vector((8.6, 8.6, 0.0))
TANK_A = Vector((-6.5, -6.5, 0.0))
TANK_B = Vector((-1.2, -6.5, 0.0))
SPHERE = Vector((6.5, -6.5, 0.0))
RACK_Y = 1.5
PIPE_Y = 3.6


# ----------------------------------------------------------------- helpers
def srgb(r, g, b):
    def c(u):
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)


def make_mat(name, rgb, rough, metal=0.0):
    mat = bpy.data.materials.new(name)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = srgb(*rgb)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    mat.diffuse_color = (*rgb, 1.0)
    return mat


MATS = {  # name -> (rgb, roughness, metallic); order = material slot order
    "concrete": ((0.60, 0.60, 0.57), 0.85, 0.0),
    "gravel": ((0.50, 0.47, 0.42), 0.95, 0.0),
    "column": ((0.66, 0.69, 0.72), 0.40, 0.7),
    "steel": ((0.17, 0.18, 0.20), 0.45, 0.8),
    "tank": ((0.84, 0.86, 0.87), 0.55, 0.2),
    "red": ((0.62, 0.22, 0.16), 0.60, 0.2),
    "stack": ((0.40, 0.20, 0.16), 0.70, 0.1),
    "orange": ((0.85, 0.45, 0.12), 0.50, 0.3),
    "yellow": ((0.90, 0.74, 0.16), 0.50, 0.0),
    "blue": ((0.20, 0.35, 0.60), 0.50, 0.3),
    "green": ((0.22, 0.55, 0.30), 0.50, 0.3),
    "dark": ((0.02, 0.02, 0.025), 1.00, 0.0),
    "glass": ((0.55, 0.72, 0.82), 0.10, 0.0),
    "lamp": ((1.00, 0.85, 0.50), 0.30, 0.0),
    "flame": ((1.00, 0.55, 0.10), 0.50, 0.0),
}
MI = {n: i for i, n in enumerate(MATS)}


def measure():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    cube = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts)
    bm.clear()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4,
                          radius1=1, radius2=1, depth=1)
    cone = max(v.co.z for v in bm.verts) - min(v.co.z for v in bm.verts)
    bm.free()
    return cube, cone


CUBE_SPAN, CONE_DEPTH = measure()


def box(bm, center, size, mat, quat=None):
    s = Vector((size[0] / CUBE_SPAN, size[1] / CUBE_SPAN, size[2] / CUBE_SPAN))
    rot = quat.to_matrix().to_4x4() if quat else Matrix.Identity(4)
    m = Matrix.Translation(center) @ rot @ Matrix.Diagonal(s.to_4d())
    before = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    for f in bm.faces:
        if f not in before:
            f.material_index = MI[mat]


def span(bm, x0, x1, y0, y1, z0, z1, mat):
    box(bm, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), mat)


def cone(bm, p0, p1, r0, r1, seg, mat):
    """Frustum from p0 (radius r0) to p1 (radius r1); r0 == r1 gives a cylinder."""
    d = Vector(p1) - Vector(p0)
    q = d.to_track_quat("Z", "Y")
    m = Matrix.Translation((Vector(p0) + Vector(p1)) / 2) @ q.to_matrix().to_4x4()
    before = set(bm.faces)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=seg,
                          radius1=r0, radius2=r1, depth=d.length / CONE_DEPTH, matrix=m)
    for f in bm.faces:
        if f not in before:
            f.material_index = MI[mat]


def cyl(bm, p0, p1, radius, segments, mat):
    cone(bm, p0, p1, radius, radius, segments, mat)


def bar(bm, p0, p1, sx, sy, mat, extend=0.0):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    if d.length < 1e-4:
        return
    z = d / d.length
    up = Vector((0, 0, 1)) if abs(z.z) < 0.9 else Vector((0, 1, 0))
    x = up.cross(z).normalized()
    y = z.cross(x)
    q = Matrix(((x.x, y.x, z.x), (x.y, y.y, z.y), (x.z, y.z, z.z))).to_quaternion()
    box(bm, (p0 + p1) / 2, (sx, sy, d.length + 2 * extend), mat, quat=q)


def pipe(bm, pts, r, mat, seg=8):
    """Polyline pipe: a cylinder per leg plus a small sphere-ish joint (short cylinder) at the corners."""
    for a, b in zip(pts, pts[1:]):
        cyl(bm, a, b, r, seg, mat)


def add_uv(me):
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        u_i, v_i = [i for i in range(3) if i != ax]
        co = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
        us, vs = [c[u_i] for c in co], [c[v_i] for c in co]
        du, dv = max(max(us) - min(us), 1e-6), max(max(vs) - min(vs), 1e-6)
        for li, c in zip(poly.loop_indices, co):
            uv.data[li].uv = ((c[u_i] - min(us)) / du, (c[v_i] - min(vs)) / dv)


def finish(name, bm, mats, col):
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    used = sorted({f.material_index for f in bm.faces})
    for f in bm.faces:
        f.material_index = used.index(f.material_index)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    add_uv(me)
    me.validate(clean_customdata=False)
    ob = bpy.data.objects.new(name, me)
    for i in used:
        ob.data.materials.append(mats[i])
    col.objects.link(ob)
    return ob


def platform(bm, c, z, r, posts=10, ladder_side=None):
    """Round grating platform around a column with a two-rail guard."""
    cyl(bm, (c.x, c.y, z), (c.x, c.y, z + 0.1), r, 20, "steel")
    pts = []
    for i in range(posts):
        a = 2 * math.pi * i / posts
        p = Vector((c.x + (r - 0.06) * math.cos(a), c.y + (r - 0.06) * math.sin(a), z + 0.1))
        pts.append(p)
        span(bm, p.x - 0.04, p.x + 0.04, p.y - 0.04, p.y + 0.04, z + 0.1, z + 1.1, "yellow")
    for h in (0.55, 1.08):
        for a, b in zip(pts, pts[1:] + pts[:1]):
            bar(bm, a + Vector((0, 0, h)), b + Vector((0, 0, h)), 0.05, 0.05, "yellow", extend=0.03)


def column(bm, c, r, h, plats, pad):
    span(bm, c.x - pad, c.x + pad, c.y - pad, c.y + pad, G, 0.5 - (0.08 if r < 1.3 else 0), "concrete")
    top0 = 0.5 - (0.08 if r < 1.3 else 0)
    cyl(bm, (c.x, c.y, top0 + 0.05), (c.x, c.y, h), r, 20, "column")
    cyl(bm, (c.x, c.y, top0 - 0.03), (c.x, c.y, top0 + 0.6), r + 0.12, 20, "steel")                # skirt
    for z in [top0 + 2.2 + 2.6 * i for i in range(int((h - top0) / 2.6))]:                # stiffener rings
        if all(abs(z - p) > 0.6 for p in plats):
            cyl(bm, (c.x, c.y, z), (c.x, c.y, z + 0.18), r + 0.06, 20, "steel")
    cone(bm, (c.x, c.y, h), (c.x, c.y, h + 1.0), r, 0.45, 20, "column")                     # dome
    cyl(bm, (c.x, c.y, h + 1.0), (c.x, c.y, h + 1.35), 0.2, 8, "steel")
    for z in plats:
        platform(bm, c, z, r + 0.65)
    # ladder with cage on the +X side
    x = c.x + r + 0.08
    for dy in (-0.2, 0.2):
        span(bm, x - 0.03, x + 0.03, c.y + dy - 0.03, c.y + dy + 0.03, top0, h - 0.2, "steel")
    z = top0 + 0.3
    while z < h - 0.4:
        span(bm, x - 0.025, x + 0.025, c.y - 0.2, c.y + 0.2, z, z + 0.05, "steel")
        z += 0.45
    # side vapour pipe
    cyl(bm, (c.x - r - 0.1, c.y, 1.0), (c.x - r - 0.1, c.y, h - 0.8), 0.11, 8, "green")
    for z in (1.5, h * 0.5, h - 1.5):
        span(bm, c.x - r - 0.1, c.x - r + 0.02, c.y - 0.05, c.y + 0.05, z - 0.04, z + 0.04, "steel")


def tank(bm, c, r, h):
    cyl(bm, (c.x, c.y, G), (c.x, c.y, G + 0.18), r + 0.1, 20, "concrete")                   # ring foundation
    cyl(bm, (c.x, c.y, G + 0.12), (c.x, c.y, G + h), r, 20, "tank")
    for z in (G + 1.5, G + 3.0):
        cyl(bm, (c.x, c.y, z), (c.x, c.y, z + 0.14), r + 0.05, 20, "steel")
    cyl(bm, (c.x, c.y, G + h - 0.1), (c.x, c.y, G + h + 0.04), r + 0.08, 20, "steel")         # top curb
    cone(bm, (c.x, c.y, G + h + 0.04), (c.x, c.y, G + h + 0.8), r + 0.03, 0.4, 20, "tank")
    cyl(bm, (c.x, c.y, G + h + 0.8), (c.x, c.y, G + h + 1.05), 0.28, 8, "steel")             # vent cap
    x = c.x + r * 0.7071 + 0.08                                                              # ladder on the NE side
    y = c.y + r * 0.7071 + 0.08
    for d in (-0.2, 0.2):
        span(bm, x + d * 0.7 - 0.03, x + d * 0.7 + 0.03, y - d * 0.7 - 0.03, y - d * 0.7 + 0.03, G + 0.1, G + h + 0.3, "steel")
    z = G + 0.35
    while z < G + h:
        bar(bm, (x - 0.28, y + 0.28, z), (x + 0.28, y - 0.28, z), 0.05, 0.05, "steel")
        z += 0.45


# ----------------------------------------------------------------- parts
def build_ground(mats, col):
    bm = bmesh.new()
    span(bm, -10, 10, -10, 10, 0.0, G, "concrete")
    span(bm, -9.5, 2.0, -9.5, -3.6, G - 0.02, G + 0.03, "gravel")                       # bund floor
    # bund walls
    for (x0, x1, y0, y1) in ((-9.7, 2.2, -9.7, -9.5), (-9.7, 2.2, -3.6, -3.4),
                             (-9.7, -9.5, -9.5, -3.6), (2.0, 2.2, -9.5, -3.6)):
        span(bm, x0, x1, y0, y1, G - 0.02, G + 0.6, "concrete")
    span(bm, SPHERE.x - 2.6, SPHERE.x + 2.6, SPHERE.y - 2.6, SPHERE.y + 2.6, G - 0.02, G + 0.08, "gravel")
    span(bm, 1.3, 9.3, 3.3, 9.7, G - 0.03, G + 0.05, "gravel")                          # process area
    return finish("SM_Refinery_Ground", bm, mats, col)


def build_columns(mats, col):
    bm = bmesh.new()
    column(bm, COL_A, 1.5, 16.0, (5.0, 9.0, 13.0), 2.4)
    column(bm, COL_B, 1.1, 11.5, (4.0, 7.5), 1.5)
    # transfer pipe between the two columns and the feed lines at ground level
    cyl(bm, (COL_A.x + 1.4, 6.2, 10.4), (COL_B.x - 1.0, 6.2, 10.4), 0.14, 8, "orange")
    return finish("SM_Refinery_Columns", bm, mats, col)


def build_heater(mats, col):
    bm = bmesh.new()
    x, y = HEATER.x, HEATER.y
    span(bm, x - 2.5, x + 2.5, y - 2.0, y + 2.0, G, 0.5, "concrete")
    span(bm, x - 2.0, x + 2.0, y - 1.5, y + 1.5, 0.5, 5.2, "red")
    span(bm, x - 2.1, x + 2.1, y - 1.6, y + 1.6, 5.2, 5.4, "steel")
    for z in (1.5, 2.6, 3.7):                                                               # horizontal bands
        span(bm, x - 2.06, x + 2.06, y - 1.56, y + 1.56, z, z + 0.14, "steel")
    cone(bm, (x, y, 5.35), (x, y, 6.2), 1.0, 0.6, 16, "stack")                               # breeching
    cyl(bm, (x, y, 6.2), (x, y, 13.9), 0.6, 16, "stack")                                    # stack
    for z in (8.5, 11.2):
        cyl(bm, (x, y, z), (x, y, z + 0.16), 0.68, 16, "steel")
    cyl(bm, (x, y, 13.7), (x, y, 14.0), 0.7, 16, "stack")                                   # stack rim
    # burner boxes + peep doors on the front (-Y) face
    for dx in (-1.1, 0.0, 1.1):
        span(bm, x + dx - 0.35, x + dx + 0.35, y - 1.8, y - 1.45, 1.0, 1.7, "steel")
        span(bm, x + dx - 0.18, x + dx + 0.18, y - 1.84, y - 1.78, 1.2, 1.5, "flame")
    # access stair + platform on the +X side
    span(bm, x + 2.0, x + 3.0, y - 0.5, y + 0.5, 3.6, 3.7, "steel")
    for dy in (-0.3, 0.3):
        span(bm, x + 2.85, x + 2.93, y + dy - 0.03, y + dy + 0.03, G, 3.6, "steel")
    z = 0.8
    while z < 3.5:
        span(bm, x + 2.8, x + 2.98, y - 0.3, y + 0.3, z, z + 0.05, "steel")
        z += 0.4
    # feed pipe into the heater and supports
    pipe(bm, [(x, PIPE_Y, 1.2), (x, y - 1.5, 1.2)], 0.16, "orange")
    return finish("SM_Refinery_Heater", bm, mats, col)


def build_tanks(mats, col):
    bm = bmesh.new()
    tank(bm, TANK_A, 2.4, 4.8)
    tank(bm, TANK_B, 2.4, 4.2)
    # LPG sphere on legs
    cz = G + 2.4 + 2.0
    before = set(bm.faces)
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=2.0,
                              matrix=Matrix.Translation((SPHERE.x, SPHERE.y, cz)))
    for f in bm.faces:
        if f not in before:
            f.material_index = MI["tank"]
    cyl(bm, (SPHERE.x, SPHERE.y, cz - 0.05), (SPHERE.x, SPHERE.y, cz + 0.05), 2.04, 16, "steel")   # equator band
    for k in range(6):
        a = 2 * math.pi * k / 6 + 0.26
        x, y = SPHERE.x + 1.55 * math.cos(a), SPHERE.y + 1.55 * math.sin(a)
        span(bm, x - 0.1, x + 0.1, y - 0.1, y + 0.1, G, cz - 0.1, "steel")
    cyl(bm, (SPHERE.x, SPHERE.y, G + 0.4), (SPHERE.x, SPHERE.y, G + 0.5), 1.52, 12, "steel")       # leg ring tie
    cyl(bm, (SPHERE.x, SPHERE.y, cz + 1.9), (SPHERE.x, SPHERE.y, cz + 2.35), 0.3, 8, "steel")      # top nozzle
    # outlet piping: sphere -> down -> cooler
    pipe(bm, [(SPHERE.x, SPHERE.y, G + 2.3), (SPHERE.x, SPHERE.y, 1.0), (SPHERE.x, -3.0, 1.0), (SPHERE.x, -3.0, 2.25)],
         0.16, "blue")
    # drops from the rack to the two tanks
    for t in (TANK_A, TANK_B):
        pipe(bm, [(t.x, 1.2, 4.45), (t.x, 1.2, 1.0), (t.x, t.y + 2.35, 1.0)], 0.16, "yellow")
    return finish("SM_Refinery_Tanks", bm, mats, col)


def build_pipes(mats, col):
    bm = bmesh.new()
    # pipe rack along X
    for x in (-9.0, -4.5, 0.0, 4.5, 9.0):
        for dy in (-0.55, 0.55):
            span(bm, x - 0.11, x + 0.11, RACK_Y + dy - 0.11, RACK_Y + dy + 0.11, G, 4.2, "steel")
        span(bm, x - 0.14, x + 0.14, RACK_Y - 0.75, RACK_Y + 0.75, 4.0, 4.3, "yellow")
        span(bm, x - 0.12, x + 0.12, RACK_Y - 0.1, RACK_Y + 0.1, 4.3, 4.64, "steel")
        bar(bm, (x, RACK_Y - 0.55, 0.9), (x, RACK_Y + 0.55, 3.9), 0.07, 0.07, "steel")           # cross brace
    cyl(bm, (-9.2, 1.2, 4.45), (9.2, 1.2, 4.45), 0.16, 8, "orange")
    cyl(bm, (-9.2, 1.8, 4.45), (9.2, 1.8, 4.45), 0.16, 8, "blue")
    cyl(bm, (-9.2, RACK_Y, 4.85), (9.2, RACK_Y, 4.85), 0.22, 8, "green")
    # process lines at y = 3.6 with supports
    pipe(bm, [(-6.0, PIPE_Y, 1.2), (3.5, PIPE_Y, 1.2)], 0.16, "orange")
    for x in (-3.2, -0.5, 1.5):
        span(bm, x - 0.07, x + 0.07, PIPE_Y - 0.07, PIPE_Y + 0.07, G, 1.1, "steel")
    pipe(bm, [(-6.0, PIPE_Y, 1.2), (-6.0, COL_A.y - 1.4, 1.2)], 0.16, "orange")
    pipe(bm, [(COL_B.x, PIPE_Y, 1.2), (COL_B.x, COL_B.y - 1.0, 1.2)], 0.16, "orange")
    pipe(bm, [(5.2, PIPE_Y, 1.2), (5.2, 1.8, 1.2), (5.2, 1.8, 4.45)], 0.16, "blue")
    span(bm, 5.13, 5.27, PIPE_Y - 0.07, PIPE_Y + 0.07, G, 1.1, "steel")
    return finish("SM_Refinery_Pipes", bm, mats, col)


def build_buildings(mats, col):
    bm = bmesh.new()
    # control room
    x0, x1, y0, y1 = -9.7, -7.2, -3.4, -0.4
    span(bm, x0, x1, y0, y1, G + 0.02, 3.4, "concrete")
    span(bm, x0 - 0.15, x1 + 0.15, y0 - 0.15, y1 + 0.15, 3.4, 3.62, "steel")
    span(bm, x0 + 0.5, x1 - 0.5, y0 + 0.5, y1 - 0.5, 3.62, 3.85, "orange")
    span(bm, -8.9, -8.0, y0 - 0.06, y0 + 0.1, G + 0.08, 2.3, "blue")                         # door
    span(bm, x1 - 0.1, x1 + 0.06, -2.9, -1.0, 1.4, 2.5, "glass")
    span(bm, x1 - 0.1, x1 + 0.1, -3.0, -0.9, 2.5, 2.62, "steel")
    span(bm, x1 - 0.1, x1 + 0.1, -3.0, -0.9, 1.28, 1.4, "steel")
    # air cooler on legs with fans
    cx0, cx1, cy0, cy1 = 3.2, 9.2, -3.6, -0.9
    for x in (cx0 + 0.2, (cx0 + cx1) / 2, cx1 - 0.2):
        for y in (cy0 + 0.2, cy1 - 0.2):
            span(bm, x - 0.12, x + 0.12, y - 0.12, y + 0.12, G, 2.25, "steel")
    span(bm, cx0, cx1, cy0, cy1, 2.2, 2.6, "column")
    for i, x in enumerate((4.2, 6.2, 8.2)):
        cyl(bm, (x, -2.25, 2.6), (x, -2.25, 2.95), 0.85, 16, "steel")
        cyl(bm, (x, -2.25, 2.9), (x, -2.25, 2.97), 0.72, 16, "dark")
        cyl(bm, (x, -2.25, 2.93), (x, -2.25, 2.99), 0.16, 8, "yellow")
    span(bm, cx0 - 0.05, cx0 + 0.02, cy0 + 0.03, cy1 - 0.03, 2.23, 2.57, "yellow")
    return finish("SM_Refinery_Buildings", bm, mats, col)


def build_flare(mats, col):
    bm = bmesh.new()
    x, y = FLARE.x, FLARE.y
    span(bm, x - 0.9, x + 0.9, y - 0.9, y + 0.9, G, 0.6, "concrete")
    cone(bm, (x, y, 0.6), (x, y, 16.5), 0.45, 0.2, 10, "steel")
    for z in (3.0, 6.0, 9.0, 12.0, 15.0):                                                    # flare mast rings
        r = 0.45 - (0.25 * (z - 0.6) / 15.9)
        cyl(bm, (x, y, z), (x, y, z + 0.14), r + 0.06, 10, "yellow")
    cyl(bm, (x, y, 16.5), (x, y, 17.6), 0.24, 10, "steel")                                   # flare tip
    cone(bm, (x, y, 17.62), (x, y, 18.9), 0.30, 0.0, 8, "flame")                              # flame
    cone(bm, (x, y, 17.6), (x, y, 18.4), 0.45, 0.0, 8, "orange")
    # guy struts to the base
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        bar(bm, (x + dx * 1.2, y + dy * 1.2, G), (x + dx * 0.2, y + dy * 0.2, 5.0), 0.09, 0.09, "steel")
    return finish("SM_Refinery_Flare", bm, mats, col)


def build_props(mats, col):
    bm = bmesh.new()
    # front fence with an entrance gap
    for x in [-9.6 + 1.6 * i for i in range(13)]:
        if -2.0 < x < 2.0:
            continue
        span(bm, x - 0.07, x + 0.07, -9.87, -9.73, G, 1.4, "steel")
    for (xa, xb) in ((-9.6, -2.4), (2.4, 9.6)):
        for z0 in (0.55, 1.05):
            span(bm, xa - 0.1, xb + 0.1, -9.86, -9.74, G + z0 - 0.04, G + z0 + 0.04, "yellow")
    for x in (-2.0, 2.0):
        span(bm, x - 0.12, x + 0.12, -9.92, -9.68, G, 1.9, "yellow")
    # floodlight masts
    for (x, y) in ((-9.2, 2.6), (9.2, -4.2), (0.0, 9.2)):
        span(bm, x - 0.09, x + 0.09, y - 0.09, y + 0.09, G, 5.2, "steel")
        span(bm, x - 0.45, x + 0.45, y - 0.2, y + 0.2, 5.2, 5.4, "steel")
        span(bm, x - 0.38, x + 0.38, y - 0.24, y - 0.12, 5.22, 5.38, "lamp")
    # drums + fire extinguisher cabinet
    for (x, y, m) in ((9.0, 0.2, "yellow"), (9.0, -0.5, "red"), (8.3, -0.1, "blue")):
        cyl(bm, (x, y, G), (x, y, G + 0.9), 0.25, 10, m)
        cyl(bm, (x, y, G + 0.9), (x, y, G + 0.94), 0.22, 10, "steel")
    return finish("SM_Refinery_Props", bm, mats, col)


def outlet(ob, material):
    """(top z, rim radius, axis x, axis y) of the faces using `material`."""
    me = ob.data
    idx = next(i for i, m in enumerate(me.materials) if m and m.name == material)
    pts = [me.vertices[vi].co for p in me.polygons if p.material_index == idx for vi in p.vertices]
    top = max(c.z for c in pts)
    rim = [c for c in pts if c.z > top - 0.02]
    ax = sum(c.x for c in rim) / len(rim)
    ay = sum(c.y for c in rim) / len(rim)
    return top, max(math.hypot(c.x - ax, c.y - ay) for c in rim), ax, ay


def main():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.collections, bpy.data.lights,
                  bpy.data.cameras):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    col = bpy.data.collections.new("OilRefinery")
    sc.collection.children.link(col)
    mats = [make_mat("M_" + n.title().replace("_", ""), *v) for n, v in MATS.items()]

    objs = [fn(mats, col) for fn in (build_ground, build_columns, build_heater, build_tanks, build_pipes,
                                     build_buildings, build_flare, build_props)]
    bpy.context.view_layer.update()

    # smoke emitters measured from the mesh
    emitters = []
    for name, mesh_name, mat, rate, speed, life, grow, color, rs in (
            ("Smoke_Stack", "SM_Refinery_Heater", "M_Stack", 9.0, 1.7, 6.5, 3.2, "#3b3b3f", 0.55),
            ("Smoke_Flare", "SM_Refinery_Flare", "M_Flame", 14.0, 2.2, 5.5, 4.0, "#1d1d20", 0.9)):
        top, rim, ax, ay = outlet(bpy.data.objects[mesh_name], mat)
        e = bpy.data.objects.new(name, None)
        e.empty_display_type = "SINGLE_ARROW"
        e.empty_display_size = 0.8
        e.location = (ax, ay, top + 0.05)
        e["emitter"] = "smoke"
        e["radius"] = round(max(rim * rs, 0.2), 3)
        e["rate"], e["speed"], e["life"], e["grow"], e["color"] = rate, speed, life, grow, color
        col.objects.link(e)
        emitters.append(e)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    os.makedirs(ROOT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    for o in bpy.data.objects:
        o.select_set(False)
    for o in meshes + emitters:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True, export_extras=True)
    lo = Vector((min((o.matrix_world @ Vector(c))[i] for o in meshes for c in o.bound_box) for i in range(3)))
    hi = Vector((max((o.matrix_world @ Vector(c))[i] for o in meshes for c in o.bound_box) for i in range(3)))
    print("@@JSON@@" + json.dumps({
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "tris": {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes},
        "size": [round(h - l, 3) for h, l in zip(hi, lo)], "min": [round(v, 3) for v in lo],
        "max": [round(v, 3) for v in hi],
        "emitters": {e.name: {"pos": [round(v, 3) for v in e.location], "radius": e["radius"]} for e in emitters},
    }))


if __name__ == "__main__":
    main()
