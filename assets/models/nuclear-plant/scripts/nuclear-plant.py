"""Nuclear power plant (atomeromu): 20 x 20 m site with two reactor containments, a turbine hall,
two hyperboloid cooling towers (steam), a control building, a switchyard and a tall vent stack.

Inputs : none (the scene is cleared and rebuilt from scratch).
Outputs: assets/models/nuclear-plant/nuclear-plant.blend
         assets/models/nuclear-plant/nuclear-plant.glb   (meshes + 2 Smoke_* empties as glTF extras)
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Scale  : same plot size as the oil-refinery (20 x 20 m) and power-station (20 x 15 m); containments ~10.4 m,
         turbine hall 6.7 m, cooling towers 16.5 m, vent stack 15 m.
Layout : concrete slab x -10..10, y -10..10, top at z = 0.2 (footprint exactly 20 x 20 m), front = -Y.
         Back row   : containment A (-6.8, 5.8) and B (-0.3, 5.8), r = 3 m, steel-lined domes.
         Middle     : turbine hall x -9.6..3.4, y -3.2..1.6, steam pipes to the containments,
                      cooling-water header to the towers.
         Right      : cooling towers T1 (6.7, 5.6) and T2 (6.7, -3.6).
         Front      : control building (-6.8, -7.4), entrance gap x -3.6..-1.6, switchyard (2.3, -7.2),
                      vent stack (8.0, -8.3).
Smoke  : Smoke_CoolingTower_A / _B (white steam) at the tower rims, measured from the mesh (top of the faces that
         use M_Tower), like the powerplant model.
Style  : chunky low-poly flat colours like the oil-refinery / factory models.
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py \
      assets/models/nuclear-plant/scripts/nuclear-plant.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

SLUG = "nuclear-plant"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

G = 0.2                                     # slab top
REACTORS = (Vector((-6.8, 5.8, 0.0)), Vector((-0.3, 5.8, 0.0)))
REACTOR_R = 3.0
PAD_TOP = 0.45
TOWERS = (Vector((6.7, 5.6, 0.0)), Vector((6.7, -3.6, 0.0)))
HALL = (-9.6, 3.4, -3.2, 1.6)               # x0, x1, y0, y1
HALL_H = 6.5
CONTROL = (-9.6, -4.0, -9.2, -5.6)
SWITCH = (-0.6, 5.0, -9.2, -5.2)
VENT = Vector((8.0, -8.3, 0.0))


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
    "concrete": ((0.58, 0.58, 0.55), 0.85, 0.0),
    "containment": ((0.78, 0.78, 0.74), 0.80, 0.0),
    "tower": ((0.72, 0.72, 0.70), 0.85, 0.0),
    "tower_dark": ((0.10, 0.11, 0.13), 1.00, 0.0),
    "hall": ((0.70, 0.73, 0.76), 0.60, 0.1),
    "roof": ((0.27, 0.36, 0.46), 0.50, 0.5),
    "steel": ((0.17, 0.18, 0.20), 0.45, 0.8),
    "pipe": ((0.62, 0.66, 0.70), 0.35, 0.7),
    "blue": ((0.20, 0.35, 0.60), 0.50, 0.3),
    "red": ((0.72, 0.15, 0.12), 0.55, 0.1),
    "white": ((0.92, 0.92, 0.90), 0.60, 0.0),
    "yellow": ((0.90, 0.74, 0.16), 0.50, 0.0),
    "green": ((0.22, 0.45, 0.30), 0.55, 0.3),
    "glass": ((0.55, 0.72, 0.82), 0.10, 0.0),
    "dark": ((0.02, 0.02, 0.025), 1.00, 0.0),
    "gravel": ((0.50, 0.47, 0.42), 0.95, 0.0),
    "grass": ((0.32, 0.46, 0.18), 0.95, 0.0),
    "lamp": ((1.00, 0.85, 0.50), 0.30, 0.0),
    "ceramic": ((0.62, 0.38, 0.22), 0.30, 0.0),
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


def tag(bm, before, mat):
    for f in bm.faces:
        if f not in before:
            f.material_index = MI[mat]


def box(bm, center, size, mat, quat=None):
    s = Vector((size[0] / CUBE_SPAN, size[1] / CUBE_SPAN, size[2] / CUBE_SPAN))
    rot = quat.to_matrix().to_4x4() if quat else Matrix.Identity(4)
    m = Matrix.Translation(center) @ rot @ Matrix.Diagonal(s.to_4d())
    before = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    tag(bm, before, mat)


def span(bm, x0, x1, y0, y1, z0, z1, mat):
    box(bm, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), mat)


def cone(bm, p0, p1, r0, r1, seg, mat):
    d = Vector(p1) - Vector(p0)
    q = d.to_track_quat("Z", "Y")
    m = Matrix.Translation((Vector(p0) + Vector(p1)) / 2) @ q.to_matrix().to_4x4()
    before = set(bm.faces)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=seg,
                          radius1=r0, radius2=r1, depth=d.length / CONE_DEPTH, matrix=m)
    tag(bm, before, mat)


def cyl(bm, p0, p1, r, seg, mat):
    cone(bm, p0, p1, r, r, seg, mat)


def lathe(bm, profile, c, mat, seg=24, cap_bottom=True):
    """Surface of revolution around Z through c; profile = [(radius, z)] bottom -> top (radius 0 = apex)."""
    before = set(bm.faces)
    rings = []
    for r, z in profile:
        if r < 1e-9:
            rings.append([bm.verts.new((c[0], c[1], z))])
        else:
            rings.append([bm.verts.new((c[0] + r * math.cos(2 * math.pi * i / seg),
                                        c[1] + r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
    for A, B in zip(rings[:-1], rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            if len(A) == 1 and len(B) == 1:
                continue
            if len(A) == 1:
                bm.faces.new((A[0], B[j], B[i]))
            elif len(B) == 1:
                bm.faces.new((A[i], A[j], B[0]))
            else:
                bm.faces.new((A[i], A[j], B[j], B[i]))
    if cap_bottom and len(rings[0]) > 1:
        bm.faces.new(rings[0][::-1])
    tag(bm, before, mat)


def bar(bm, p0, p1, sx, sy, mat):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    if d.length < 1e-4:
        return
    z = d / d.length
    up = Vector((0, 0, 1)) if abs(z.z) < 0.9 else Vector((0, 1, 0))
    x = up.cross(z).normalized()
    y = z.cross(x)
    q = Matrix(((x.x, y.x, z.x), (x.y, y.y, z.y), (x.z, y.z, z.z))).to_quaternion()
    box(bm, (p0 + p1) / 2, (sx, sy, d.length), mat, quat=q)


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


# ----------------------------------------------------------------- parts
def build_ground(mats, col):
    bm = bmesh.new()
    span(bm, -10, 10, -10, 10, 0.0, G, "concrete")
    span(bm, -9.97, 9.97, 9.0, 9.97, G - 0.02, G + 0.04, "grass")                     # lawn strip along the back
    span(bm, 9.2, 9.97, -9.97, 9.0, G - 0.03, G + 0.04, "grass")                      # and the right edge
    span(bm, -9.97, -9.3, -4.8, 9.0, G - 0.03, G + 0.04, "grass")                     # and the left edge
    span(bm, SWITCH[0], SWITCH[1], SWITCH[2], SWITCH[3], G - 0.02, G + 0.05, "gravel")  # switchyard gravel
    span(bm, -3.6, -1.6, -9.97, -4.2, G - 0.04, G + 0.03, "gravel")                  # entrance road
    return finish("SM_Nuclear_Ground", bm, mats, col)


def build_reactors(mats, col):
    bm = bmesh.new()
    for k, c in enumerate(REACTORS):
        span(bm, c.x - 3.15, c.x + 3.15, c.y - 3.2, c.y + 3.0, G, PAD_TOP, "concrete")
        prof = [(REACTOR_R, PAD_TOP - 0.02), (REACTOR_R, 8.2), (2.95, 8.55), (2.7, 9.1), (2.3, 9.6), (1.7, 10.0),
                (0.9, 10.25), (0.0, 10.35)]
        lathe(bm, prof, (c.x, c.y), "containment", seg=28)
        for z in (2.6, 5.4):                                                               # construction joints
            cyl(bm, (c.x, c.y, z), (c.x, c.y, z + 0.14), REACTOR_R + 0.05, 28, "concrete")
        cyl(bm, (c.x, c.y, 8.2), (c.x, c.y, 8.38), REACTOR_R + 0.08, 28, "steel")           # dome ring beam
        cyl(bm, (c.x, c.y, 10.3), (c.x, c.y, 10.75), 0.28, 10, "steel")                     # vent cap
        # equipment hatch (front) + airlock
        cyl(bm, (c.x - 0.9, c.y - REACTOR_R + 0.1, 2.4), (c.x - 0.9, c.y - REACTOR_R - 0.2, 2.4), 0.8, 14, "steel")
        cyl(bm, (c.x - 0.9, c.y - REACTOR_R - 0.1, 2.4), (c.x - 0.9, c.y - REACTOR_R - 0.28, 2.4), 0.55, 14, "dark")
        span(bm, c.x + 1.0, c.x + 1.9, c.y - REACTOR_R - 0.3, c.y - REACTOR_R + 0.4, PAD_TOP, 2.0, "concrete")
        span(bm, c.x + 1.25, c.x + 1.65, c.y - REACTOR_R - 0.34, c.y - REACTOR_R - 0.28, PAD_TOP + 0.1, 1.7, "dark")
        # steam line to the turbine hall
        cyl(bm, (c.x + 0.5, c.y - REACTOR_R + 0.2, 4.2), (c.x + 0.5, HALL[3] - 0.2, 4.2), 0.32, 10, "pipe")
        # warning stripe near the foot of the shell
        cyl(bm, (c.x, c.y, PAD_TOP + 0.55), (c.x, c.y, PAD_TOP + 0.75), REACTOR_R + 0.03, 28, "red")
    return finish("SM_Nuclear_Reactors", bm, mats, col)


def build_hall(mats, col):
    bm = bmesh.new()
    x0, x1, y0, y1 = HALL
    span(bm, x0, x1, y0, y1, G, HALL_H, "hall")
    span(bm, x0 - 0.15, x1 + 0.15, y0 - 0.15, y1 + 0.15, HALL_H, HALL_H + 0.22, "concrete")       # cornice
    span(bm, x0 + 0.5, x1 - 0.5, y0 + 0.5, y1 - 0.5, HALL_H + 0.22, HALL_H + 0.5, "roof")            # roof pan
    for x in [x0 + 0.5 + i * 2.6 for i in range(5)]:                                               # roof ribs
        span(bm, x - 0.06, x + 0.06, y0 + 0.5, y1 - 0.5, HALL_H + 0.5, HALL_H + 0.6, "roof")
    for x in (-5.2, 0.0):                                                                           # skylights
        span(bm, x - 1.0, x + 1.0, y0 + 1.5, y1 - 1.5, HALL_H + 0.5, HALL_H + 0.75, "glass")
    for i in range(10):                                                                             # pilasters (front)
        x = x0 + 0.65 + i * 1.3
        span(bm, x - 0.12, x + 0.12, y0 - 0.1, y0 + 0.03, G - 0.02, HALL_H - 0.05, "concrete")
    span(bm, x0 + 0.3, x1 - 0.3, y0 - 0.03, y0 + 0.05, 4.1, 5.4, "glass")                                  # window band
    for i in range(10):
        x = x0 + 0.65 + i * 1.3
        span(bm, x - 0.04, x + 0.04, y0 - 0.06, y0 - 0.02, 4.08, 5.42, "steel")
    span(bm, -4.0, -0.6, y0 - 0.08, y0 + 0.04, G - 0.03, 3.6, "dark")                                      # big door
    span(bm, -4.2, -0.4, y0 - 0.12, y0 - 0.04, 3.6, 3.9, "yellow")
    span(bm, x1 - 0.04, x1 + 0.06, -2.4, -0.4, G - 0.03, 2.4, "blue")                                      # side door
    # cooling-water header to the towers
    cyl(bm, (x1 - 0.4, 1.0, 1.4), (TOWERS[0].x, 1.0, 1.4), 0.4, 12, "pipe")
    cyl(bm, (TOWERS[0].x, 1.0, 1.4), (TOWERS[0].x, TOWERS[0].y - 3.0 + 0.5, 1.4), 0.4, 12, "pipe")
    cyl(bm, (TOWERS[1].x, 1.0, 1.4), (TOWERS[1].x, TOWERS[1].y + 3.0 - 0.5, 1.4), 0.4, 12, "pipe")
    for x in (4.6, 6.0):
        span(bm, x - 0.12, x + 0.12, 0.7, 1.3, G, 1.2, "steel")
    return finish("SM_Nuclear_Hall", bm, mats, col)


TOWER_PROFILE = [(3.0, 0.25), (2.9, 2.5), (2.6, 5.5), (2.3, 8.5), (2.15, 11.0), (2.2, 13.0), (2.4, 15.0), (2.55, 16.5)]


def build_towers(mats, col):
    bm = bmesh.new()
    for t in TOWERS:
        span(bm, t.x - 3.2, t.x + 3.2, t.y - 3.2, t.y + 3.2, G, 0.3, "concrete")
        lathe(bm, TOWER_PROFILE + [(2.35, 16.5), (2.35, 15.5)], (t.x, t.y), "tower", seg=28, cap_bottom=False)
        lathe(bm, [(0.0, 15.5), (2.4, 15.5)], (t.x, t.y), "tower_dark", seg=28, cap_bottom=False)
        cyl(bm, (t.x, t.y, 16.38), (t.x, t.y, 16.6), 2.6, 28, "concrete")                      # rim ring
        for z in (4.0, 9.0):                                                                    # stiffening bands
            r = 2.9 - (z - 2.5) * 0.0 if z < 5 else 2.3
            cyl(bm, (t.x, t.y, z), (t.x, t.y, z + 0.12), r + 0.06, 28, "concrete")
        # air inlet columns at the base (dark gaps)
        for k in range(14):
            a = 2 * math.pi * k / 14
            px, py = t.x + 3.0 * math.cos(a), t.y + 3.0 * math.sin(a)
            span(bm, px - 0.18, px + 0.18, py - 0.18, py + 0.18, 0.3, 1.5, "concrete")
    return finish("SM_Nuclear_Towers", bm, mats, col)


def build_buildings(mats, col):
    bm = bmesh.new()
    # control building
    x0, x1, y0, y1 = CONTROL
    span(bm, x0, x1, y0, y1, G, 3.9, "white")
    span(bm, x0 - 0.2, x1 + 0.2, y0 - 0.2, y1 + 0.2, 3.9, 4.12, "concrete")
    span(bm, x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3, 4.12, 4.35, "roof")
    span(bm, x0 + 0.5, x1 - 1.8, y0 - 0.03, y0, 1.7, 3.0, "glass")                                  # window band
    for i in range(1, 6):
        x = x0 + 0.5 + i * (x1 - x0 - 2.3) / 6
        span(bm, x - 0.04, x + 0.04, y0 - 0.06, y0 - 0.02, 1.68, 3.02, "steel")
    span(bm, x1 - 1.4, x1 - 0.5, y0 - 0.08, y0 + 0.1, G + 0.1, 2.3, "blue")                        # door
    cyl(bm, (x0 + 1.6, y0 - 0.06, 3.3), (x0 + 1.6, y0 - 0.1, 3.3), 0.42, 18, "yellow")             # radiation sign
    cyl(bm, (x0 + 1.6, y0 - 0.1, 3.3), (x0 + 1.6, y0 - 0.14, 3.3), 0.14, 10, "dark")
    for i in range(3):
        a = 2 * math.pi * i / 3 + math.pi / 2
        box(bm, (x0 + 1.6 + 0.26 * math.cos(a), y0 - 0.12, 3.3 + 0.26 * math.sin(a)), (0.2, 0.05, 0.2), "dark")
    span(bm, x0 + 0.7, x0 + 2.3, y1 - 0.9, y1 - 0.4, 4.3, 5.0, "steel")                           # roof HVAC box
    # switchyard: gravel pad, two transformers, gantry
    sx0, sx1, sy0, sy1 = SWITCH
    for cx in (sx0 + 1.4, sx0 + 4.2):
        span(bm, cx - 0.85, cx + 0.85, sy0 + 1.6, sy0 + 3.2, G + 0.05, 2.2, "green")
        span(bm, cx - 0.9, cx + 0.9, sy0 + 1.5, sy0 + 3.3, 2.2, 2.35, "steel")
        for k in range(5):                                                                          # cooling fins
            span(bm, cx - 0.75 + k * 0.375, cx - 0.65 + k * 0.375, sy0 + 3.2, sy0 + 3.5, G + 0.4, 2.0, "green")
        for k in (-0.5, 0.0, 0.5):                                                                  # bushings
            cyl(bm, (cx + k, sy0 + 2.4, 2.35), (cx + k, sy0 + 2.4, 3.1), 0.09, 8, "ceramic")
    for gx in (sx0 + 0.4, sx1 - 0.4):                                                               # gantry
        span(bm, gx - 0.12, gx + 0.12, sy1 - 1.4 - 0.12, sy1 - 1.4 + 0.12, G + 0.05, 4.8, "steel")
    span(bm, sx0 + 0.3, sx1 - 0.3, sy1 - 1.52, sy1 - 1.28, 4.5, 4.75, "steel")
    for k in range(5):
        px = sx0 + 0.9 + k * 0.95
        cyl(bm, (px, sy1 - 1.4, 4.5), (px, sy1 - 1.4, 3.6), 0.07, 8, "ceramic")
    return finish("SM_Nuclear_Buildings", bm, mats, col)


def build_props(mats, col):
    bm = bmesh.new()
    # vent stack with red / white bands
    v = VENT
    span(bm, v.x - 0.9, v.x + 0.9, v.y - 0.9, v.y + 0.9, G, 0.5, "concrete")
    cone(bm, (v.x, v.y, 0.45), (v.x, v.y, 15.0), 0.62, 0.42, 14, "white")
    for z0, z1 in ((4.0, 6.5), (9.0, 11.5), (13.0, 14.8)):
        r0 = 0.62 - (0.2 * (z0 - 0.45) / 14.55)
        r1 = 0.62 - (0.2 * (z1 - 0.45) / 14.55)
        cone(bm, (v.x, v.y, z0), (v.x, v.y, z1), r0 + 0.02, r1 + 0.02, 14, "red")
    cyl(bm, (v.x, v.y, 14.9), (v.x, v.y, 15.1), 0.5, 14, "steel")
    cyl(bm, (v.x, v.y, 15.1), (v.x, v.y, 15.9), 0.03, 6, "steel")                                     # lightning rod
    # front fence with an entrance gap
    for x in [-9.6 + 1.6 * i for i in range(13)]:
        if -3.8 < x < -1.4:
            continue
        span(bm, x - 0.07, x + 0.07, -9.87, -9.73, G, 1.4, "steel")
    for (xa, xb) in ((-9.6, -3.9), (-1.3, 9.6)):
        for z0 in (0.55, 1.05):
            span(bm, xa - 0.1, xb + 0.1, -9.86, -9.74, G + z0 - 0.04, G + z0 + 0.04, "yellow")
    for x in (-3.8, -1.4):
        span(bm, x - 0.12, x + 0.12, -9.92, -9.68, G, 1.9, "yellow")
    # floodlight masts
    for (x, y) in ((-9.3, -2.6), (9.3, -0.6), (-3.0, 9.3)):
        span(bm, x - 0.09, x + 0.09, y - 0.09, y + 0.09, G - 0.04, 5.2, "steel")
        span(bm, x - 0.45, x + 0.45, y - 0.2, y + 0.2, 5.2, 5.4, "steel")
        span(bm, x - 0.38, x + 0.38, y - 0.24, y - 0.12, 5.22, 5.38, "lamp")
    # bollards along the road
    for x in (-3.4, -1.8):
        cyl(bm, (x, -4.0, G), (x, -4.0, G + 0.8), 0.1, 8, "yellow")
    return finish("SM_Nuclear_Props", bm, mats, col)


def outlet(ob, material):
    me = ob.data
    idx = next(i for i, m in enumerate(me.materials) if m and m.name == material)
    pts = [me.vertices[vi].co for p in me.polygons if p.material_index == idx for vi in p.vertices]
    top = max(c.z for c in pts)
    return top


def main():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.collections, bpy.data.lights,
                  bpy.data.cameras):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    col = bpy.data.collections.new("NuclearPlant")
    sc.collection.children.link(col)
    mats = [make_mat("M_" + n.title().replace("_", ""), *v) for n, v in MATS.items()]

    for fn in (build_ground, build_reactors, build_hall, build_towers, build_buildings, build_props):
        fn(mats, col)
    bpy.context.view_layer.update()

    towers = bpy.data.objects["SM_Nuclear_Towers"]
    top = outlet(towers, "M_Tower")
    emitters = []
    for name, t in (("Smoke_CoolingTower_A", TOWERS[0]), ("Smoke_CoolingTower_B", TOWERS[1])):
        e = bpy.data.objects.new(name, None)
        e.empty_display_type = "SINGLE_ARROW"
        e.empty_display_size = 0.8
        e.location = (t.x, t.y, top + 0.15)
        e["emitter"] = "smoke"
        e["radius"] = round(2.35 * 0.6, 3)
        e["rate"], e["speed"], e["life"], e["grow"], e["color"] = 12.0, 1.2, 7.5, 3.0, "#e8eaec"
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
        "emitters": {e.name: [round(v, 3) for v in e.location] for e in emitters},
    }))


if __name__ == "__main__":
    main()
