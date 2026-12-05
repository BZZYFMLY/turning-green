"""
coal-mine: a 30 x 30 m coal mine site with a large hill (~9.5 m) that has been bitten into: four scooped-out pits with
flat floors and terraced rock walls (coloured strata), guard-rail fences along the pit rims, a gravel haul road
(ruts, edge stones, signs) up to the lowest pit, a timbered tunnel portal with lamps, a rail track with two ore
carts running to a tipple chute at the pit edge, spoil heaps, a wheelbarrow and boulders; a steel lattice
headframe (ladder, skip, shaft collar, sheave wheel) with a winding house (windows, door, gable roof) in the
+X/-Y corner; an ore hopper with a stair + platform and a truss belt conveyor feeding a stockpile; a dump truck
and a pipe stack; an office container, generator house with fuel tank, a lean-to timber shed, crates, barrels,
a floodlight mast; pine and broadleaf trees, bushes, grass and flower tufts and a pond with reeds.
No plinth: the terrain edge lies on z = 0.

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/coal-mine/scripts/coal-mine.py

Outputs (model folder = parent of this script's folder):
    assets/models/coal-mine/coal-mine.blend
    assets/models/coal-mine/coal-mine.glb

Conventions: 1 BU = 1 m, Z up, footprint x -15..20, y -15..15 (35 x 30 m: the +X side, beside the dump truck, is 5 m longer for the excavator), flat ground at z = 0
(terrain skirt 0.3 m below; the whole model is finally lifted so the skirt bottom lies on z = 0 = the grid), origin at the centre of the original 30 x 30 m square (the +5 m strip lies on +X). Static model (no armature / animation).
Front = -Y (glTF +Z after export). Flat-colour materials (no textures); a simple box-projected UV map is
generated so engines get valid UVs. Everything is deterministic (seeded random).
"""
import math
import random
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"d:/Development/turning-green/assets/models/coal-mine")
SLUG = "coal-mine"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

SIZE = 30.0
H = SIZE / 2
EXT_X = 5.0                      # the terrain is 5 m longer on the +X side (the dump truck yard), room for the excavator
XMAX = H + EXT_X
CELL = 0.25
SKIRT = 0.3
HILL_C = (-4.5, 4.0)
HILL_R = 12.0
HILL_H = 8.5
# scooped-out bites: (x, y, radius, floor height) - flat floors with terraced walls, like chunks dug out of the hill
BITES = [(-4.5, -3.0, 5.4, 2.0), (2.5, 5.5, 4.4, 4.2), (-10.0, 7.5, 4.2, 5.2), (-4.5, 8.0, 3.0, 6.4)]
BENCH_P, BENCH_WALL, BENCH_RISE = 1.0, 0.6, 1.8      # terrace period / wall width (horizontal m) / rise per wall
ROAD = [(0.0, -15.0), (-0.5, -10.5), (-2.5, -6.5), (-4.5, -3.0)]  # gravel haul road up to the lowest bite
PZ = BITES[0][3]                                      # floor height of the lowest bite (portal, rails)

MATS = {}


def make_mat(name, color, metal=0.0, rough=0.5, emit=0.0):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emit > 0:
        b.inputs["Emission Color"].default_value = (*color, 1.0)
        b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = (*color, 1.0)   # viewport / review-render colour
    MATS[name] = m


for _name, _col, _metal, _rough in [
    ("soil", (0.30, 0.22, 0.14), 0.0, 0.95), ("soil_light", (0.40, 0.31, 0.20), 0.0, 0.95),
    ("grass", (0.28, 0.36, 0.14), 0.0, 0.95), ("grass_light", (0.40, 0.48, 0.19), 0.0, 0.95),
    ("grass_dark", (0.19, 0.28, 0.11), 0.0, 0.95), ("grass_dry", (0.50, 0.46, 0.22), 0.0, 0.95),
    ("gravel", (0.47, 0.42, 0.35), 0.0, 0.95), ("gravel_dark", (0.27, 0.24, 0.21), 0.0, 0.95),
    ("rock", (0.40, 0.35, 0.30), 0.0, 0.9), ("rock_light", (0.54, 0.48, 0.40), 0.0, 0.9),
    ("rock_dark", (0.28, 0.25, 0.22), 0.0, 0.9), ("rock_ochre", (0.60, 0.43, 0.24), 0.0, 0.9),
    ("rock_red", (0.48, 0.28, 0.19), 0.0, 0.9), ("ore_floor", (0.17, 0.15, 0.14), 0.0, 0.85),
    ("floor_dust", (0.44, 0.39, 0.32), 0.0, 0.95), ("stone_light", (0.62, 0.60, 0.56), 0.0, 0.9),
    ("boulder", (0.42, 0.39, 0.36), 0.0, 0.9), ("ore_pile", (0.10, 0.09, 0.09), 0.0, 0.95),
    ("concrete", (0.55, 0.55, 0.52), 0.0, 0.92), ("steel", (0.58, 0.60, 0.63), 1.0, 0.4),
    ("dark_grey", (0.06, 0.065, 0.07), 0.0, 0.55), ("rubber", (0.04, 0.04, 0.045), 0.0, 0.8),
    ("safety_yellow", (0.88, 0.66, 0.05), 0.0, 0.5), ("headframe_orange", (0.80, 0.36, 0.08), 0.0, 0.5),
    ("building", (0.70, 0.62, 0.48), 0.0, 0.75), ("brick", (0.55, 0.25, 0.16), 0.0, 0.85),
    ("roof_red", (0.50, 0.12, 0.08), 0.0, 0.6), ("roof_grey", (0.42, 0.45, 0.48), 0.0, 0.45),
    ("trim_white", (0.86, 0.86, 0.82), 0.0, 0.6), ("glass", (0.22, 0.36, 0.48), 0.0, 0.1),
    ("door_green", (0.16, 0.33, 0.22), 0.0, 0.6), ("container_blue", (0.12, 0.27, 0.50), 0.0, 0.55),
    ("container_frame", (0.07, 0.15, 0.30), 0.0, 0.55), ("barrel_red", (0.62, 0.13, 0.08), 0.0, 0.55),
    ("barrel_blue", (0.10, 0.30, 0.62), 0.0, 0.55), ("pipe_green", (0.18, 0.44, 0.28), 0.0, 0.5),
    ("sign_white", (0.92, 0.92, 0.88), 0.0, 0.6), ("sign_red", (0.78, 0.10, 0.08), 0.0, 0.6),
    ("timber", (0.52, 0.35, 0.19), 0.0, 0.85), ("timber_dark", (0.33, 0.22, 0.12), 0.0, 0.9),
    ("crate", (0.68, 0.52, 0.30), 0.0, 0.85), ("trunk", (0.30, 0.20, 0.11), 0.0, 0.9),
    ("leaf", (0.15, 0.36, 0.17), 0.0, 0.9), ("leaf_dark", (0.09, 0.26, 0.13), 0.0, 0.9),
    ("leaf_light", (0.30, 0.46, 0.18), 0.0, 0.9), ("leaf_olive", (0.42, 0.50, 0.16), 0.0, 0.9),
    ("leaf_autumn", (0.72, 0.48, 0.12), 0.0, 0.9), ("reed", (0.40, 0.45, 0.20), 0.0, 0.9),
    ("lily", (0.22, 0.50, 0.20), 0.0, 0.7), ("water", (0.16, 0.38, 0.52), 0.0, 0.08),
    ("flower_yellow", (0.96, 0.80, 0.15), 0.0, 0.7), ("flower_white", (0.94, 0.94, 0.90), 0.0, 0.7),
    ("flower_violet", (0.56, 0.36, 0.78), 0.0, 0.7), ("flower_red", (0.82, 0.18, 0.12), 0.0, 0.7),
]:
    make_mat(_name, _col, _metal, _rough)
make_mat("lamp", (1.00, 0.85, 0.50), 0.0, 0.3, emit=3.0)

collection = bpy.data.collections.new("Mine")
scene.collection.children.link(collection)


class Builder:
    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def mi(self, name):
        if name not in self.mats:
            self.mats.append(name)
        return self.mats.index(name)

    def _finish_shell(self, faces, mat, smooth):
        mi = self.mi(mat)
        for f in faces:
            f.material_index = mi
            f.smooth = smooth
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)

    def hexa(self, bot, top, mat):
        v = [self.bm.verts.new(p) for p in list(bot) + list(top)]
        idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        self._finish_shell([self.bm.faces.new([v[i] for i in q]) for q in idx], mat, False)
        return v

    def box(self, xr, yr, zr, mat):
        (x0, x1), (y0, y1), (z0, z1) = xr, yr, zr
        return self.hexa([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)],
                         [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], mat)

    def rbeam(self, a, b, wu, wv, mat, up=(0, 0, 1)):
        """rectangular beam from a to b: half-width wu (sideways), half-height wv (towards `up`)."""
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        ref = Vector(up) if abs(d.dot(Vector(up))) < 0.9 else Vector((1, 0, 0))
        u = d.cross(ref).normalized() * wu
        v = u.normalized().cross(d).normalized() * wv
        sq = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        return self.hexa([tuple(a + u * s + v * t) for s, t in sq], [tuple(b + u * s + v * t) for s, t in sq], mat)

    def beam(self, a, b, w, mat):
        """square-section beam of half-width w from point a to point b."""
        return self.rbeam(a, b, w, w, mat)

    def lathe(self, profile, center, axis, mat, segs=24, smooth=True, phase=0.0):
        cx, cy, cz = center

        def pos(r, a, t):
            c, s = math.cos(t), math.sin(t)
            if axis == "Z":
                return (cx + r * c, cy + r * s, cz + a)
            if axis == "Y":
                return (cx + r * c, cy + a, cz + r * s)
            return (cx + a, cy + r * c, cz + r * s)

        rings = []
        for r, a in profile:
            if r < 1e-9:
                rings.append([self.bm.verts.new(pos(0, a, 0))])
            else:
                rings.append([self.bm.verts.new(pos(r, a, phase + 2 * math.pi * i / segs)) for i in range(segs)])
        faces = []
        for k in range(len(profile) - 1):
            A, B = rings[k], rings[k + 1]
            if len(A) == 1 and len(B) == 1:
                continue
            for i in range(segs):
                j = (i + 1) % segs
                if len(A) == 1:
                    vs = [A[0], B[j], B[i]]
                elif len(B) == 1:
                    vs = [A[i], A[j], B[0]]
                else:
                    vs = [A[i], A[j], B[j], B[i]]
                faces.append(self.bm.faces.new(vs))
        self._finish_shell(faces, mat, smooth)
        return rings

    def cyl(self, center, axis, r, a0, a1, mat, segs=16, smooth=True):
        return self.lathe([(0, a0), (r, a0), (r, a1), (0, a1)], center, axis, mat, segs=segs, smooth=smooth)

    def blob(self, center, radius, scale, mat, rng, jitter=0.12, subdiv=1, mats=None):
        geo = bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv, radius=radius)
        vs = geo["verts"]
        bmesh.ops.scale(self.bm, vec=scale, verts=vs)
        for v in vs:
            v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * radius * jitter
        bmesh.ops.translate(self.bm, vec=center, verts=vs)
        for f in {f for v in vs for f in v.link_faces}:
            f.material_index = self.mi(mats[rng.randint(0, len(mats) - 1)] if mats else mat)
            f.smooth = False
        return vs

    def finish(self, name):
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        self.bm.normal_update()
        uv = self.bm.loops.layers.uv.new("UVMap")             # simple box projection (flat colours, no textures)
        for f in self.bm.faces:
            n = f.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            u_i, v_i = ((1, 2), (0, 2), (0, 1))[ax]
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co[u_i] * 0.25, lp.vert.co[v_i] * 0.25)
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(MATS[m])
        ob = bpy.data.objects.new(name, me)
        collection.objects.link(ob)
        return ob


def wall_box(B, axis, plane, sign, u0, u1, n0, n1, z0, z1, mat):
    """box on a wall: axis 'y' = wall plane y=plane (u along x), 'x' = wall plane x=plane (u along y);
    n0..n1 = distance out of the wall along its outward normal (sign = +1 / -1)."""
    a, b = sorted((plane + sign * n0, plane + sign * n1))
    if axis == "y":
        B.box((u0, u1), (a, b), (z0, z1), mat)
    else:
        B.box((a, b), (u0, u1), (z0, z1), mat)


def window(B, axis, plane, sign, uc, w, z0, h, frame="trim_white", mullion=True):
    t = 0.07
    wall_box(B, axis, plane, sign, uc - w / 2 - 0.02, uc + w / 2 + 0.02, -0.02, 0.03, z0 - 0.02, z0 + h + 0.02, "glass")
    for s in (-1, 1):                                                   # side bars
        wall_box(B, axis, plane, sign, *sorted((uc + s * w / 2, uc + s * (w / 2 + t))), -0.035, 0.055,
                 z0 - t * 0.5, z0 + h + t * 0.5, frame)
    wall_box(B, axis, plane, sign, uc - w / 2 - t - 0.015, uc + w / 2 + t + 0.015, -0.05, 0.07, z0 + h, z0 + h + t, frame)
    wall_box(B, axis, plane, sign, uc - w / 2 - t - 0.015, uc + w / 2 + t + 0.015, -0.05, 0.07, z0 - t, z0, frame)
    if mullion:
        wall_box(B, axis, plane, sign, uc - 0.025, uc + 0.025, -0.008, 0.045, z0 - 0.01, z0 + h + 0.01, frame)
    wall_box(B, axis, plane, sign, uc - w / 2 - t - 0.05, uc + w / 2 + t + 0.05, -0.065, 0.13,
             z0 - t - 0.05, z0 - t + 0.01, "concrete")                  # sill


def door(B, axis, plane, sign, uc, w, z0, h, panel="door_green", frame="trim_white", step_z=None, awning=None):
    wall_box(B, axis, plane, sign, uc - w / 2, uc + w / 2, -0.03, 0.035, z0 + 0.01, z0 + h, panel)
    for s in (-1, 1):
        wall_box(B, axis, plane, sign, *sorted((uc + s * (w / 2 - 0.01), uc + s * (w / 2 + 0.08))), -0.045, 0.07,
                 z0, z0 + h + 0.05, frame)
    wall_box(B, axis, plane, sign, uc - w / 2 - 0.095, uc + w / 2 + 0.095, -0.06, 0.085, z0 + h, z0 + h + 0.1, frame)
    wall_box(B, axis, plane, sign, uc + w / 2 - 0.18, uc + w / 2 - 0.1, 0.03, 0.08, z0 + h * 0.45, z0 + h * 0.5,
             "steel")                                                   # handle
    if step_z is not None:
        wall_box(B, axis, plane, sign, uc - w / 2 - 0.25, uc + w / 2 + 0.25, -0.07, 0.55, step_z, z0 + 0.005, "concrete")
    if awning:
        zt = z0 + h + 0.25
        u0, u1 = uc - w / 2 - 0.35, uc + w / 2 + 0.35
        pts = []
        for n, zz in ((-0.02, zt + 0.25), (0.85, zt)):
            pts.append((n, zz))

        def P(u, n, zz):
            return (u, plane + sign * n, zz) if axis == "y" else (plane + sign * n, u, zz)
        (n0, z_0), (n1, z_1) = pts
        bot = [P(u0, n0, z_0), P(u1, n0, z_0), P(u1, n1, z_1), P(u0, n1, z_1)]
        top = [(p[0], p[1], p[2] + 0.07) for p in bot]
        B.hexa(bot, top, awning)


def gable_roof(B, x0, x1, y0, y1, z0, z1, mat, end_mat, over=0.3, thick=0.12):
    """gable roof with the ridge along X: eaves at z0 (overhang `over` in Y), ridge at z1, slab thickness."""
    ym = (y0 + y1) / 2
    xa, xb = x0 - 0.12, x1 + 0.12
    ya, yb = y0 - over, y1 + over
    k = (z1 - z0) / ((y1 - y0) / 2)                      # roof slope
    ze = z0 - over * k                                     # eave height after overhang
    v = [B.bm.verts.new(p) for p in [
        (xa, ya, ze), (xb, ya, ze), (xb, ym, z1), (xa, ym, z1), (xa, yb, ze), (xb, yb, ze),
        (xa, ya, ze + thick), (xb, ya, ze + thick), (xb, ym, z1 + thick), (xa, ym, z1 + thick),
        (xa, yb, ze + thick), (xb, yb, ze + thick)]]
    faces_r, faces_e = [], []
    for q in ((6, 7, 8, 9), (9, 8, 11, 10), (0, 3, 2, 1), (3, 4, 5, 2), (0, 1, 7, 6), (5, 4, 10, 11)):
        faces_r.append(B.bm.faces.new([v[i] for i in q]))
    for q in ((0, 6, 9, 3), (3, 9, 10, 4), (1, 2, 8, 7), (2, 5, 11, 8)):
        faces_e.append(B.bm.faces.new([v[i] for i in q]))
    B._finish_shell(faces_r, mat, False)
    B._finish_shell(faces_e, end_mat, False)
    # gable triangles (wall colour) filling the space between the wall top and the roof underside
    for xx, s in ((x0 + 0.02, 1), (x1 - 0.02, -1)):
        tri = [B.bm.verts.new(p) for p in [(xx, y0, z0 - 0.05), (xx, y1, z0 - 0.05), (xx, ym, z1 - 0.03)]]
        tri2 = [B.bm.verts.new((p.co.x + 0.08 * s, p.co.y, p.co.z)) for p in tri]
        fs = [B.bm.faces.new(tri), B.bm.faces.new(list(reversed(tri2)))]
        for i in range(3):
            j = (i + 1) % 3
            fs.append(B.bm.faces.new([tri[i], tri2[i], tri2[j], tri[j]]))
        B._finish_shell(fs, end_mat, False)
    # ridge cap
    B.box((xa - 0.03, xb + 0.03), (ym - 0.13, ym + 0.13), (z1 + thick - 0.05, z1 + thick + 0.07), "dark_grey")


objs = []


# ----------------------------------------------------------------------------- terrain: hill with bites scooped out
def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def hill_h(x, y):
    d = math.hypot(x - HILL_C[0], (y - HILL_C[1]) * 1.05)
    d += 0.6 * math.sin(1.7 * x + 0.5) * math.cos(1.3 * y)          # lumpy outline
    d += 0.35 * math.sin(0.9 * y - 0.6 * x + 2.0)                      # broader lobes
    f = smoothstep(1.0 - d / HILL_R)
    h = HILL_H * f ** 0.75
    h += 0.35 * math.sin(0.55 * x + 1.0) * math.sin(0.43 * y) * f       # gentle undulation
    h += 0.25 * abs(math.sin(1.1 * x + 0.8 * y) * math.cos(0.7 * x - 1.2 * y)) * f * f   # craggy ridges near the top
    # a second, lower shoulder towards the -X/+Y corner (gives the silhouette two peaks)
    d2 = math.hypot(x + 10.0, y - 10.0) + 0.4 * math.sin(2.1 * x) * math.cos(1.7 * y)
    h = max(h, 6.6 * smoothstep(1.0 - d2 / 6.5) ** 0.85)
    return max(h, 0.0)


def bite_h(x, y):
    """lowest 'scooped' surface of all bites (large when outside every bite): flat floor + terraced walls."""
    best = 1e9
    for cx, cy, r, floor in BITES:
        s = max(0.0, math.hypot(x - cx, y - cy) - 0.6 * r)
        k = int(s // BENCH_P)
        f = s - k * BENCH_P
        best = min(best, floor + k * BENCH_RISE + min(f / BENCH_WALL, 1.0) * BENCH_RISE)
    return best


def height(x, y):
    return min(hill_h(x, y), bite_h(x, y))


def scooped(x, y):
    return bite_h(x, y) < hill_h(x, y) - 0.03


def road_near(x, y):
    """(distance to the road centre line, arc-length parameter of the nearest point)."""
    best, best_s, s0 = 1e9, 0.0, 0.0
    for (ax, ay), (bx, by) in zip(ROAD[:-1], ROAD[1:]):
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / L2))
        d = math.hypot(x - ax - t * dx, y - ay - t * dy)
        if d < best:
            best, best_s = d, s0 + t * math.sqrt(L2)
        s0 += math.sqrt(L2)
    return best, best_s


def road_dist(x, y):
    return road_near(x, y)[0]


ROAD_LEN = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(ROAD[:-1], ROAD[1:]))

# work yards (bare soil / gravel instead of grass): (x0, x1, y0, y1)
YARDS = [(-14.2, -6.6, -14.2, -5.9), (0.8, 11.9, -14.4, -6.2), (6.8, 12.4, -4.8, 4.8), (5.0, 13.2, 6.8, 14.8),
         (11.7, 14.7, -7.9, 2.2), (-5.6, -1.4, -14.3, -10.6),
         (14.0, XMAX, -14.2, 14.2)]      # the +5 m strip beside the dump truck: bare gravel/soil work yard


def yard(x, y):
    wob = 0.45 * math.sin(1.3 * x + 0.4 * y) + 0.35 * math.cos(1.1 * y - 0.7 * x)
    return any(x0 - wob <= x <= x1 + wob and y0 - wob <= y <= y1 + wob for x0, x1, y0, y1 in YARDS)


def rock_band(z, x, y):
    k = int(max(z + 0.12 * x + 0.07 * y + 3.0, 0.0) * 0.95)
    return ("rock", "rock_light", "rock_ochre", "rock_dark", "rock_red", "rock_light", "rock")[k % 7]


def grass_tone(x, y):
    n = math.sin(0.9 * x + 0.3) * math.cos(1.1 * y) + 0.6 * math.sin(0.37 * x - 0.5 * y)
    if math.sin(0.45 * x + 1.3) * math.cos(0.52 * y - 0.4) > 0.72:
        return "grass_dry"
    return "grass_light" if n > 0.55 else ("grass_dark" if n < -0.5 else "grass")


def ground_mat(cx, cy, zs):
    slope = (max(zs) - min(zs)) / CELL
    z = sum(zs) / 4
    if scooped(cx, cy):
        if slope > 0.8:
            return rock_band(z, cx, cy)
        floor = min(b[3] for b in BITES if math.hypot(cx - b[0], cy - b[1]) < b[2] * 1.6) \
            if any(math.hypot(cx - b[0], cy - b[1]) < b[2] * 1.6 for b in BITES) else z
        if z > floor + 0.5:
            return "floor_dust"                                            # terrace ledges
        return "ore_floor" if math.sin(1.7 * cx + 0.3) * math.cos(1.5 * cy) > -0.35 else "floor_dust"
    if road_dist(cx, cy) < 0.95 and slope < 1.2:
        return "gravel"
    if slope >= 2.0 or (slope >= 1.3 and math.sin(1.3 * cx - 0.4) * math.cos(1.1 * cy + 0.7) > 0.3):
        return rock_band(z, cx, cy)
    if z < 0.15 and yard(cx, cy):
        n = math.sin(0.8 * cx) * math.cos(0.7 * cy)
        return "soil_light" if n > 0.45 else ("gravel" if n < -0.55 else "soil")
    return grass_tone(cx, cy)


T = Builder()
NC = int(SIZE / CELL)
NCX = int((SIZE + EXT_X) / CELL)
grid = [[T.bm.verts.new((-H + i * CELL, -H + j * CELL, height(-H + i * CELL, -H + j * CELL)))
         for j in range(NC + 1)] for i in range(NCX + 1)]
for i in range(NCX):
    for j in range(NC):
        vs = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]
        f = T.bm.faces.new(vs)
        f.material_index = T.mi(ground_mat(-H + (i + 0.5) * CELL, -H + (j + 0.5) * CELL, [v.co.z for v in vs]))
# thin skirt below the edge and a bottom face (no plinth: the terrain edge sits on z = 0)
rim = ([grid[i][0] for i in range(NCX + 1)], [grid[NCX][j] for j in range(NC + 1)],
       [grid[i][NC] for i in reversed(range(NCX + 1))], [grid[0][j] for j in reversed(range(NC + 1))])
bot = {}
for side in rim:
    for v in side:
        key = (round(v.co.x, 4), round(v.co.y, 4))
        if key not in bot:
            bot[key] = T.bm.verts.new((v.co.x, v.co.y, -SKIRT))
    for a, b in zip(side[:-1], side[1:]):
        ka, kb = (round(a.co.x, 4), round(a.co.y, 4)), (round(b.co.x, 4), round(b.co.y, 4))
        T.bm.faces.new([a, bot[ka], bot[kb], b]).material_index = T.mi("soil")
T.bm.faces.new([bot[(-H, -H)], bot[(XMAX, -H)], bot[(XMAX, H)], bot[(-H, H)]]).material_index = T.mi("soil")
bmesh.ops.recalc_face_normals(T.bm, faces=list(T.bm.faces))
objs.append(T.finish("Mine_Terrain"))

# obstacles for the vegetation scatter: (x, y, radius)
OBST = []

# ----------------------------------------------------------------------------- headframe + winding house (+X/-Y)
G = 0.0  # flat ground around the hill
S = Builder()
HX, HY = 9.0, -9.0
for bx, by in [(-2.0, -2.0), (2.0, -2.0), (2.0, 2.0), (-2.0, 2.0)]:  # concrete footings
    S.box((HX + bx - 0.4, HX + bx + 0.4), (HY + by - 0.4, HY + by + 0.4), (G - 0.05, G + 0.5), "concrete")
HT = 18.0
legs = [(-2.0, -2.0), (2.0, -2.0), (2.0, 2.0), (-2.0, 2.0)]
tops = [(-0.7, -0.7), (0.7, -0.7), (0.7, 0.7), (-0.7, 0.7)]
zl = G + 0.5
for (bx, by), (tx, ty) in zip(legs, tops):
    S.beam((HX + bx, HY + by, zl - 0.1), (HX + tx, HY + ty, G + HT), 0.14, "headframe_orange")
levels = [0.0, 4.5, 9.0, 13.5, 17.5]


def at(level_z, k):
    """leg k position at height level_z above zl (linear taper)."""
    t = level_z / (G + HT - zl)
    (bx, by), (tx, ty) = legs[k], tops[k]
    return Vector((HX + bx + (tx - bx) * t, HY + by + (ty - by) * t, zl + level_z))


for li, lz in enumerate(levels[1:]):
    for k in range(4):
        w = 0.07 if k % 2 == 0 else 0.065                 # alternate sizes: no coplanar faces where beams cross
        S.beam(at(lz, k), at(lz, (k + 1) % 4), w, "steel")
for z0, z1 in zip(levels[:-1], levels[1:]):
    for k in range(4):
        S.beam(at(z0, k), at(z1, (k + 1) % 4), 0.05, "steel")          # diagonals (one direction)
        S.beam(at(z0, (k + 1) % 4), at(z1, k), 0.045, "steel")         # X-bracing
# ladder on the +X face (follows the taper, 0.3 m outside the bracing) with stand-offs at every level
LAD_A = Vector((at(0.0, 1).x + 0.3, HY, G - 0.05))
LAD_B = Vector((at(17.5, 1).x + 0.3, HY, at(17.5, 1).z))
for ly in (-0.25, 0.25):
    S.rbeam(LAD_A + Vector((0, ly, 0)), LAD_B + Vector((0, ly, 0)), 0.03, 0.03, "safety_yellow")
    for lz in levels[1:-1]:
        q = at(lz, 1)
        S.beam((q.x - 0.05, HY + ly, q.z + 0.12), (q.x + 0.31, HY + ly, q.z + 0.12), 0.019, "steel")
N_RUNG = 52
for k in range(1, N_RUNG):
    p = LAD_A.lerp(LAD_B, k / N_RUNG)
    S.beam((p.x, HY - 0.262, p.z), (p.x, HY + 0.262, p.z), 0.018, "steel")
# top: sheave support deck + guard rails + sheave wheel (axis along X)
ztop = G + HT
S.box((HX - 1.4, HX + 1.4), (HY - 0.9, HY + 0.9), (ztop, ztop + 0.15), "safety_yellow")
for sx, sy in [(-1.35, -0.85), (0, -0.85), (1.35, -0.85), (1.35, 0.85), (0, 0.85), (-1.35, 0.85)]:
    S.box((HX + sx - 0.04, HX + sx + 0.04), (HY + sy - 0.04, HY + sy + 0.04), (ztop + 0.1, ztop + 1.05), "safety_yellow")
for zr, wr in ((ztop + 1.0, 0.025), (ztop + 0.55, 0.02)):
    for sy in (-0.85, 0.85):
        S.beam((HX - 1.35, HY + sy, zr), (HX + 1.35, HY + sy, zr), wr, "safety_yellow")
    for sx in (-1.35, 1.35):
        S.beam((HX + sx, HY - 0.85, zr + 0.004), (HX + sx, HY + 0.85, zr + 0.004), wr - 0.003, "safety_yellow")
S.box((HX - 0.9, HX - 0.75), (HY - 0.3, HY + 0.3), (ztop + 0.1, ztop + 1.8), "steel")
S.box((HX + 0.75, HX + 0.9), (HY - 0.3, HY + 0.3), (ztop + 0.1, ztop + 1.8), "steel")
S.lathe([(0, -0.3), (1.0, -0.3), (1.35, -0.18), (1.35, 0.18), (1.0, 0.3), (0, 0.3)], (HX, HY, ztop + 1.7), "X",
        "dark_grey", segs=24, smooth=False)
for k in range(6):                                                    # spokes look: hub + dark wheel + red rim marks
    a = k * math.pi / 3
    S.beam((HX - 0.32, HY + 0.2 * math.cos(a), ztop + 1.7 + 0.2 * math.sin(a)),
           (HX - 0.32, HY + 1.05 * math.cos(a), ztop + 1.7 + 1.05 * math.sin(a)), 0.04, "headframe_orange")
S.lathe([(0.0, -0.6), (0.25, -0.6), (0.25, 0.6), (0.0, 0.6)], (HX, HY, ztop + 1.7), "X", "steel", segs=12)
for sx in (-1.25, 1.25):                                              # floodlights on the deck
    S.box((HX + sx - 0.15, HX + sx + 0.15), (HY - 0.95, HY - 0.75), (ztop + 1.05, ztop + 1.3), "lamp")
# shaft collar + skip hanging in the tower
S.box((HX - 1.0, HX + 1.0), (HY - 1.0, HY + 1.0), (G - 0.05, G + 0.3), "concrete")
S.box((HX - 0.65, HX + 0.65), (HY - 0.65, HY + 0.65), (G + 0.1, G + 0.33), "dark_grey")
S.box((HX - 0.45, HX + 0.45), (HY - 0.45, HY + 0.45), (G + 12.5, G + 14.2), "steel")
S.box((HX - 0.47, HX + 0.47), (HY - 0.47, HY + 0.47), (G + 14.1, G + 14.25), "safety_yellow")
S.beam((HX, HY, G + 14.2), (HX, HY, ztop + 0.35), 0.03, "dark_grey")          # rope above the skip
S.beam((HX, HY, G + 0.2), (HX, HY, G + 12.6), 0.025, "dark_grey")             # guide rope below
# winding house (-X of the headframe): plinth, walls, gable roof, windows, door
WX0, WX1, WY0, WY1 = 1.5, 6.5, -13.8, -9.2
S.box((WX0 - 0.08, WX1 + 0.08), (WY0 - 0.08, WY1 + 0.08), (G - 0.05, G + 0.4), "concrete")
S.box((WX0, WX1), (WY0, WY1), (G + 0.3, G + 3.45), "brick")
gable_roof(S, WX0, WX1, WY0, WY1, G + 3.4, G + 4.7, "roof_red", "building")
for u in (2.4, 4.0, 5.6):
    window(S, "y", WY0, -1, u, 0.9, G + 1.4, 1.1)                       # front (-Y)
window(S, "x", WX1, 1, (WY0 + WY1) / 2 - 1.2, 1.0, G + 1.4, 1.1)         # +X wall (rope side)
window(S, "x", WX0, -1, (WY0 + WY1) / 2, 1.0, G + 1.4, 1.1)              # -X wall
door(S, "y", WY1, 1, WX0 + 1.8, 1.1, G + 0.42, 2.1, step_z=G - 0.03, awning="roof_grey")
window(S, "y", WY1, 1, WX0 + 3.6, 0.9, G + 1.4, 1.1)
S.box((WX1 + 0.0, WX1 + 0.35), ((WY0 + WY1) / 2 + 0.5, (WY0 + WY1) / 2 + 1.1), (G + 2.9, G + 3.35), "dark_grey")  # rope port
S.cyl((WX0 + 0.8, WY0 + 1.0, 0), "Z", 0.18, G + 3.6, G + 5.6, "brick", segs=8, smooth=False)   # chimney
S.cyl((WX0 + 0.8, WY0 + 1.0, 0), "Z", 0.22, G + 5.5, G + 5.7, "dark_grey", segs=8, smooth=False)
# hoist rope: sheave -> winding house rope port
S.beam((HX, HY, ztop + 3.0), (WX1 + 0.2, (WY0 + WY1) / 2 + 0.8, G + 3.12), 0.03, "dark_grey")
objs.append(S.finish("Mine_Headframe"))
OBST += [(HX, HY, 3.2), ((WX0 + WX1) / 2, (WY0 + WY1) / 2, 3.6)]

# ----------------------------------------------------------------------------- ore hopper + conveyor + stockpile
C = Builder()
CX = 9.0
HOP_Y = -2.5
for sx in (-1.4, 1.4):
    for sy in (-1.4, 1.4):
        C.box((CX + sx - 0.12, CX + sx + 0.12), (HOP_Y + sy - 0.12, HOP_Y + sy + 0.12), (G - 0.05, G + 2.8), "steel")
for sy in (-1.4, 1.4):                                                 # leg bracing
    C.beam((CX - 1.4, HOP_Y + sy, G + 0.3), (CX + 1.4, HOP_Y + sy, G + 2.3), 0.05, "steel")
C.hexa([(CX - 0.6, HOP_Y - 0.6, G + 2.4), (CX + 0.6, HOP_Y - 0.6, G + 2.4), (CX + 0.6, HOP_Y + 0.6, G + 2.4), (CX - 0.6, HOP_Y + 0.6, G + 2.4)],
       [(CX - 1.7, HOP_Y - 1.7, G + 4.45), (CX + 1.7, HOP_Y - 1.7, G + 4.45), (CX + 1.7, HOP_Y + 1.7, G + 4.45), (CX - 1.7, HOP_Y + 1.7, G + 4.45)],
       "safety_yellow")
C.box((CX - 1.8, CX + 1.8), (HOP_Y - 1.8, HOP_Y + 1.8), (G + 4.4, G + 5.0), "dark_grey")  # hopper rim box
C.box((CX - 1.6, CX + 1.6), (HOP_Y - 1.6, HOP_Y + 1.6), (G + 4.95, G + 5.08), "ore_pile")  # ore in the hopper
# platform on the +X side of the hopper with railing, plus a stair down to the ground along +Y
PX0, PX1, PY0, PY1, PZT = CX + 1.78, CX + 2.9, HOP_Y - 1.8, HOP_Y + 1.8, G + 4.4
C.box((PX0, PX1), (PY0, PY1), (PZT - 0.1, PZT), "steel")
for yy in (PY0 + 0.1, PY1 - 0.1):
    C.box((PX1 - 0.2, PX1 - 0.1), (yy - 0.05, yy + 0.05), (G - 0.05, PZT - 0.1), "steel")
for (xx, yy) in [(PX1 - 0.05, PY0 + 0.05), (PX1 - 0.05, PY1 - 0.05), (PX1 - 0.05, (PY0 + PY1) / 2), (PX0 + 0.1, PY0 + 0.05)]:
    C.box((xx - 0.035, xx + 0.035), (yy - 0.035, yy + 0.035), (PZT - 0.02, PZT + 1.05), "safety_yellow")
for zr, wr in ((PZT + 1.0, 0.025), (PZT + 0.55, 0.02)):
    C.beam((PX1 - 0.05, PY0 + 0.05, zr), (PX1 - 0.05, PY1 - 0.05, zr), wr, "safety_yellow")
    C.beam((PX0 + 0.1, PY0 + 0.05, zr + 0.004), (PX1 - 0.05, PY0 + 0.05, zr + 0.004), wr - 0.003, "safety_yellow")
SX0, SX1 = PX0 + 0.1, PX1 - 0.12
RUN = PZT / math.tan(math.radians(40))
s_top, s_bot = Vector((0, PY1 - 0.05, PZT - 0.05)), Vector((0, PY1 + RUN, G - 0.05))
for xx in (SX0, SX1):
    C.rbeam((xx, s_top.y, s_top.z), (xx, s_bot.y, s_bot.z), 0.04, 0.12, "steel", up=(1, 0, 0))
    C.beam((xx, s_top.y, s_top.z + 0.95), (xx, s_bot.y, s_bot.z + 0.95), 0.025, "safety_yellow")
    C.box((xx - 0.035, xx + 0.035), (s_bot.y - 0.25 - 0.035, s_bot.y - 0.25 + 0.035), (G - 0.05, G + 1.05), "safety_yellow")
N_TREAD = 18
for k in range(1, N_TREAD):
    p = s_top.lerp(s_bot, k / N_TREAD)
    C.box((SX0 + 0.04, SX1 - 0.04), (p.y - 0.13, p.y + 0.13), (p.z + 0.06, p.z + 0.1), "steel")
# inclined truss conveyor: from under the hopper to the stockpile
b0 = Vector((CX, HOP_Y + 0.4, G + 2.0))
b1 = Vector((CX, 9.0, G + 5.6))
d = (b1 - b0)
L = d.length
dn = d.normalized()
upv = Vector((0, -dn.z, dn.y))                                       # perpendicular to the belt in the YZ plane
for sx in (-0.6, 0.6):
    C.rbeam(b0 + Vector((sx, 0, 0)), b1 + Vector((sx, 0, 0)), 0.05, 0.09, "steel")                 # top chord
    C.rbeam(b0 + Vector((sx, 0, 0)) - upv * 0.7, b1 + Vector((sx, 0, 0)) - upv * 0.7, 0.045, 0.07, "steel")  # bottom chord
    nseg = 8
    for k in range(nseg + 1):
        p = b0 + d * (k / nseg) + Vector((sx, 0, 0))
        C.beam(p - upv * 0.7, p, 0.035, "steel")
        if k < nseg:
            q = b0 + d * ((k + 1) / nseg) + Vector((sx, 0, 0))
            C.beam(p - upv * 0.7, q, 0.03, "steel")
C.rbeam(b0 + upv * 0.12, b1 + upv * 0.12, 0.55, 0.05, "rubber")                                     # belt
C.rbeam(b0 + upv * 0.19 + dn * 0.6, b1 + upv * 0.19 - dn * 0.3, 0.3, 0.04, "ore_pile")             # ore on the belt
for k in range(1, 9):                                                  # walkway railing on the +X side
    p = b0 + d * (k / 9) + Vector((0.6, 0, 0))
    C.beam(p, p + Vector((0, 0, 0.95)), 0.025, "safety_yellow")
C.beam(b0 + d / 9 + Vector((0.6, 0, 0.95)), b0 + d * 8 / 9 + Vector((0.6, 0, 0.95)), 0.022, "safety_yellow")
for k in range(0, 6):                                                  # supports: two legs + cross beam
    t = k / 5
    p = b0 + d * t - upv * 0.7
    for sx in (-0.65, 0.65):
        C.box((p.x + sx - 0.08, p.x + sx + 0.08), (p.y - 0.08, p.y + 0.08), (G - 0.05, p.z + 0.05), "steel")
    C.box((p.x - 0.75, p.x + 0.75), (p.y - 0.07, p.y + 0.07), (p.z - 0.18, p.z - 0.04), "steel")
    if k > 1:
        C.beam((p.x - 0.65, p.y, G + 0.4), (p.x + 0.65, p.y, p.z - 0.25), 0.035, "steel")
C.cyl((b1.x, b1.y, b1.z + 0.05), "X", 0.32, -0.62, 0.62, "steel", segs=12)                       # head pulley
C.hexa([(CX - 0.7, b1.y - 0.4, b1.z - 0.3), (CX + 0.7, b1.y - 0.4, b1.z - 0.3), (CX + 0.7, b1.y + 0.6, b1.z - 0.3), (CX - 0.7, b1.y + 0.6, b1.z - 0.3)],
       [(CX - 0.7, b1.y - 0.4, b1.z + 0.8), (CX + 0.7, b1.y - 0.4, b1.z + 0.8), (CX + 0.7, b1.y + 0.3, b1.z + 0.8), (CX - 0.7, b1.y + 0.3, b1.z + 0.8)],
       "roof_grey")                                                    # head hood
PILE_Y = 11.0
rng_p = random.Random(3)
rings = C.lathe([(3.7, G - 0.08), (3.45, G + 0.4), (2.7, G + 1.5), (1.9, G + 2.5), (1.1, G + 3.4), (0.4, G + 3.95), (0.0, G + 4.1)],
                (CX, PILE_Y, 0), "Z", "ore_pile", segs=20, smooth=False)
for ring in rings[1:-1]:
    for v in ring:
        rr = Vector((v.co.x - CX, v.co.y - PILE_Y, 0))
        v.co += rr.normalized() * rng_p.uniform(-0.18, 0.18) + Vector((0, 0, rng_p.uniform(-0.1, 0.1)))
objs.append(C.finish("Mine_Conveyor"))
OBST += [(CX, HOP_Y, 2.6), (CX, PILE_Y, 4.2), (CX + 2.3, 1.8, 2.8)]

# ----------------------------------------------------------------------------- site buildings, portal, rails, props
Q = Builder()
rng = random.Random(7)
# office container (front = +Y face) with corrugation ribs, windows, door, steps, AC unit
OX0, OX1, OY0, OY1, OZ = -13.5, -7.5, -13.5, -11.0, G + 2.6
Q.box((OX0, OX1), (OY0, OY1), (G - 0.05, OZ), "container_blue")
for x in [OX0 + 0.3 + 0.45 * k for k in range(13)]:                    # ribs on the back face
    Q.box((x - 0.08, x + 0.08), (OY0 - 0.05, OY0 + 0.02), (G + 0.15, OZ - 0.15), "container_blue")
for xx in (OX0, OX1):                                                  # corner posts / end frames
    for yy in (OY0, OY1):
        Q.box((xx - 0.09, xx + 0.09), (yy - 0.09, yy + 0.09), (G - 0.07, OZ + 0.06), "container_frame")
for yy in (OY0, OY1):
    Q.box((OX0 + 0.05, OX1 - 0.05), (yy - 0.08, yy + 0.08), (OZ - 0.12, OZ + 0.04), "container_frame")
    Q.box((OX0 + 0.05, OX1 - 0.05), (yy - 0.08, yy + 0.08), (G - 0.09, G + 0.12), "container_frame")
door(Q, "y", OY1, 1, -12.3, 0.95, G + 0.15, 2.0, panel="trim_white", frame="container_frame", step_z=G - 0.05)
window(Q, "y", OY1, 1, -10.6, 1.4, G + 1.0, 0.9)
window(Q, "y", OY1, 1, -8.6, 1.0, G + 1.0, 0.9)
window(Q, "x", OX1, 1, (OY0 + OY1) / 2, 1.0, G + 1.0, 0.9, mullion=False)
Q.box((-9.6, -8.6), (-12.6, -11.9), (OZ, OZ + 0.55), "trim_white")      # roof AC unit
Q.cyl((-9.1, -12.25, OZ + 0.55), "Z", 0.25, -0.02, 0.03, "dark_grey", segs=10, smooth=False)
Q.box((-12.2, -9.8), (OY1 + 0.07, OY1 + 0.12), (OZ - 0.1, OZ + 0.35), "safety_yellow")   # name board
Q.box((-11.9, -10.1), (OY1 + 0.115, OY1 + 0.14), (OZ + 0.0, OZ + 0.25), "dark_grey")
# generator house with roof slab, louvres, exhaust, fuel tank
GX0, GX1, GY0, GY1 = -13.0, -11.0, -8.5, -6.5
Q.box((GX0, GX1), (GY0, GY1), (G - 0.05, G + 1.45), "concrete")
Q.box((GX0 - 0.15, GX1 + 0.15), (GY0 - 0.15, GY1 + 0.15), (G + 1.4, G + 1.58), "roof_grey")
for k in range(4):
    z = G + 0.35 + k * 0.17
    Q.box((GX0 + 0.4, GX1 - 0.4), (GY0 - 0.07, GY0 + 0.02), (z, z + 0.08), "dark_grey")   # louvre slats
door(Q, "x", GX1, 1, (GY0 + GY1) / 2, 0.8, G + 0.0, 1.2, panel="roof_grey", frame="dark_grey")
Q.cyl((GX0 + 0.5, GY1 - 0.5, 0), "Z", 0.09, G + 1.5, G + 2.6, "steel", segs=8)
Q.cyl((GX0 + 0.5, GY1 - 0.5, 0), "Z", 0.12, G + 2.55, G + 2.65, "dark_grey", segs=8)
for yy in (-8.2, -7.0):
    Q.box((-10.45, -9.55), (yy - 0.1, yy + 0.1), (G - 0.05, G + 0.4), "concrete")
Q.cyl((-10.0, -7.6, G + 0.85), "Y", 0.5, -0.95, 0.95, "trim_white", segs=12)
Q.cyl((-10.0, -7.6, G + 0.85), "Y", 0.51, -0.3, -0.2, "sign_red", segs=12)
Q.cyl((-10.0, -7.6, G + 0.85), "Y", 0.51, 0.2, 0.3, "sign_red", segs=12)
Q.beam((-10.0, -6.7, G + 0.6), (-10.9, -6.7, G + 0.6), 0.03, "dark_grey")          # fuel line to the generator house
OBST += [(-10.5, -12.2, 3.6), (-12.0, -7.5, 1.8), (-10.0, -7.6, 1.2)]
# crates on a pallet
Q.box((-9.25, -7.75), (-10.35, -9.45), (G - 0.05, G + 0.15), "timber")
for (x0, y0, s, z0, m) in ((-9.15, -10.25, 0.65, G + 0.14, "crate"), (-8.42, -10.22, 0.58, G + 0.14, "crate"),
                           (-9.05, -10.15, 0.5, G + 0.78, "timber")):
    Q.box((x0, x0 + s), (y0, y0 + s), (z0, z0 + s), m)
    Q.box((x0 - 0.02, x0 + s + 0.02), (y0 + s * 0.4, y0 + s * 0.6), (z0 + 0.06, z0 + s - 0.06), "timber_dark")
OBST += [(-8.5, -9.8, 1.2)]
# floodlight mast near the pit rim
Q.cyl((-13.0, -3.0, 0), "Z", 0.12, G + 0.1, G + 9.05, "steel", segs=10)
Q.cyl((-13.0, -3.0, 0), "Z", 0.3, G - 0.05, G + 0.25, "concrete", segs=10)
Q.box((-13.6, -12.4), (-3.3, -2.7), (G + 9.0, G + 9.2), "dark_grey")
for k in (-0.4, 0.4):
    Q.box((-13.0 + k - 0.16, -13.0 + k + 0.16), (-2.95, -2.75), (G + 9.15, G + 9.5), "safety_yellow")
    Q.box((-13.0 + k - 0.12, -13.0 + k + 0.12), (-2.77, -2.7), (G + 9.2, G + 9.45), "lamp")
OBST += [(-13.0, -3.0, 1.0)]
# lean-to timber shed over the log stack
for (px, py) in ((-5.0, -13.6), (-2.1, -13.6), (-5.0, -11.1), (-2.1, -11.1)):
    top = G + (2.35 if py < -12 else 2.85)
    Q.box((px - 0.08, px + 0.08), (py - 0.08, py + 0.08), (G - 0.05, top), "timber_dark")
Q.hexa([(-5.3, -13.9, G + 2.3), (-1.8, -13.9, G + 2.3), (-1.8, -10.8, G + 2.85), (-5.3, -10.8, G + 2.85)],
       [(-5.3, -13.9, G + 2.38), (-1.8, -13.9, G + 2.38), (-1.8, -10.8, G + 2.93), (-5.3, -10.8, G + 2.93)], "roof_grey")
for yy in (-13.6, -11.1):
    Q.box((-5.05, -2.05), (yy - 0.06, yy + 0.06), (G + 2.05 + (0.5 if yy > -12 else 0.0), G + 2.33 + (0.5 if yy > -12 else 0.0)), "timber_dark")
for k, (z, n_logs) in enumerate(((0.2, 4), (0.55, 3), (0.9, 2))):                    # log stack
    for j in range(n_logs):
        hl = 1.3 + 0.07 * ((j + k) % 3)
        Q.cyl((-3.55 + 0.05 * j - 0.03 * k, -13.1 + j * 0.38 + k * 0.19, z), "X", 0.2, -hl, hl, "timber", segs=8, smooth=False)
OBST += [(-3.5, -12.3, 2.2)]
# barrels (with rims) in a cluster + one lying down
BARREL = [(0, 0.0), (0.3, 0.0), (0.3, 0.08), (0.32, 0.1), (0.3, 0.12), (0.3, 0.45), (0.32, 0.47), (0.3, 0.49),
          (0.3, 0.83), (0.32, 0.85), (0.3, 0.88), (0.3, 0.95), (0, 0.95)]
for (bx, by, m) in ((-6.3, -12.4, "safety_yellow"), (-5.75, -12.75, "barrel_red"), (-5.85, -11.85, "barrel_blue"),
                    (-6.45, -11.75, "barrel_red"), (-6.9, -12.6, "barrel_blue")):
    Q.lathe(BARREL, (bx, by, G - 0.05), "Z", m, segs=10, smooth=False)
Q.lathe(BARREL, (-7.25, -13.2, G + 0.27), "X", "safety_yellow", segs=10, smooth=False)
OBST += [(-6.4, -12.3, 1.4)]
# pipe stack on timber sleepers (+X/-Y yard)
for yy in (-6.6, -4.4):
    Q.box((12.4, 14.0), (yy - 0.12, yy + 0.12), (G - 0.05, G + 0.15), "timber_dark")
for k, (xx, zz) in enumerate(((12.7, 0.37), (13.2, 0.37), (13.7, 0.37), (12.95, 0.75), (13.45, 0.75), (13.2, 1.13))):
    Q.cyl((xx, -5.5, G + zz), "Y", 0.23, -1.6, 1.6, "pipe_green" if k % 3 else "steel", segs=10, smooth=False)
    Q.cyl((xx, -5.5, G + zz), "Y", 0.16, -1.612, 1.612, "dark_grey", segs=10, smooth=False)
OBST += [(13.2, -5.5, 2.2)]
# excavator bay painted on the new +X strip (x 15..20): 3.6 x 9.0 m outline beside the dump truck
BAY = (16.0, 19.6, -5.4, 3.6)
for (bx0, bx1, by0, by1, bz1) in ((BAY[0], BAY[1], BAY[2], BAY[2] + 0.14, 0.02), (BAY[0], BAY[1], BAY[3] - 0.14, BAY[3], 0.02),
                                  (BAY[0] - 0.01, BAY[0] + 0.13, BAY[2] - 0.01, BAY[3] + 0.01, 0.027),
                                  (BAY[1] - 0.13, BAY[1] + 0.01, BAY[2] - 0.01, BAY[3] + 0.01, 0.027)):
    Q.box((bx0, bx1), (by0, by1), (-0.02, bz1), "safety_yellow")      # side bars are 7 mm higher: no coplanar corners
# dump truck parked on the +X yard (along Y, cab towards -Y)
TX, TY = 13.4, -0.9
Q.box((TX - 0.55, TX + 0.55), (TY - 2.3, TY + 2.3), (G + 0.55, G + 0.85), "dark_grey")              # chassis
Q.box((TX - 1.15, TX + 1.15), (TY - 2.55, TY - 1.2), (G + 0.75, G + 2.55), "safety_yellow")        # cab
for sx in (-1, 1):
    wall_box(Q, "x", TX + sx * 1.15, sx, TY - 2.3, TY - 1.45, -0.02, 0.03, G + 1.75, G + 2.35, "glass")
wall_box(Q, "y", TY - 2.55, -1, TX - 1.0, TX + 1.0, -0.02, 0.03, G + 1.7, G + 2.4, "glass")
Q.box((TX - 1.2, TX + 1.2), (TY - 2.7, TY - 2.5), (G + 0.55, G + 0.85), "dark_grey")               # bumper
for sx in (-0.85, 0.85):
    Q.box((TX + sx - 0.15, TX + sx + 0.15), (TY - 2.6, TY - 2.54), (G + 1.05, G + 1.25), "lamp")
Q.hexa([(TX - 1.1, TY - 1.05, G + 0.95), (TX + 1.1, TY - 1.05, G + 0.95), (TX + 1.1, TY + 2.45, G + 0.95), (TX - 1.1, TY + 2.45, G + 0.95)],
       [(TX - 1.25, TY - 1.15, G + 2.3), (TX + 1.25, TY - 1.15, G + 2.3), (TX + 1.25, TY + 2.65, G + 1.95), (TX - 1.25, TY + 2.65, G + 1.95)],
       "safety_yellow")                                                                              # dump bed
Q.hexa([(TX - 1.0, TY - 0.9, G + 2.0), (TX + 1.0, TY - 0.9, G + 2.0), (TX + 1.0, TY + 2.3, G + 1.75), (TX - 1.0, TY + 2.3, G + 1.75)],
       [(TX - 0.6, TY - 0.5, G + 2.45), (TX + 0.6, TY - 0.5, G + 2.45), (TX + 0.6, TY + 1.8, G + 2.2), (TX - 0.6, TY + 1.8, G + 2.2)],
       "ore_pile")                                                                                   # load
Q.box((TX - 1.3, TX + 1.3), (TY - 1.25, TY - 1.1), (G + 2.2, G + 2.7), "safety_yellow")             # cab guard
Q.cyl((TX + 0.95, TY - 1.05, 0), "Z", 0.07, G + 2.0, G + 3.0, "steel", segs=8)                     # exhaust
for wy in (TY - 1.8, TY + 0.9, TY + 1.9):
    for sx in (-1, 1):
        Q.cyl((TX + sx * 0.95, wy, G + 0.53), "X", 0.53, -0.22, 0.22, "rubber", segs=12, smooth=False)
        Q.cyl((TX + sx * 0.95, wy, G + 0.53), "X", 0.25, -0.24, 0.24, "steel", segs=8, smooth=False)
    Q.cyl((TX, wy, G + 0.53), "X", 0.08, -0.8, 0.8, "dark_grey", segs=6)                                # axle
OBST += [(TX, TY, 3.2)]
# signs: entrance board and speed-limit disc by the road, warning board at the portal
for px in (-3.1, -1.6):
    Q.box((px - 0.05, px + 0.05), (-14.25, -14.15), (G - 0.05, G + 2.0), "timber_dark")
Q.box((-3.3, -1.4), (-14.33, -14.25), (G + 1.2, G + 1.95), "safety_yellow")
Q.box((-3.15, -1.55), (-14.36, -14.32), (G + 1.42, G + 1.73), "dark_grey")
Q.cyl((0.0, -7.75, 0), "Z", 0.04, G - 0.05, G + 1.9, "steel", segs=6)
Q.cyl((0.0, -7.8, G + 1.85), "Y", 0.32, -0.02, 0.02, "sign_red", segs=16, smooth=False)
Q.cyl((0.0, -7.8, G + 1.85), "Y", 0.24, -0.035, -0.015, "sign_white", segs=16, smooth=False)
Q.box((-0.1, 0.1), (-7.85, -7.825), (G + 1.75, G + 1.95), "dark_grey")
OBST += [(-2.35, -14.2, 1.2), (0.0, -7.8, 0.8)]

# ---- tunnel portal (adit) in the wall of the lowest bite: concrete headwall, timber sets, canopy, lamps
Q.box((-6.3, -2.7), (-0.9, 1.0), (PZ - 0.1, PZ + 3.1), "concrete")                 # headwall (back buried in rock)
Q.box((-6.4, -2.6), (-0.98, 0.95), (PZ + 3.05, PZ + 3.25), "concrete")              # coping
Q.box((-5.0, -4.0), (-0.95, 0.9), (PZ + 0.0, PZ + 1.95), "dark_grey")              # opening (tunnel darkness)
for py0 in (-1.1, -2.35):                                                           # two timber sets
    for px in (-5.5, -3.75):
        Q.box((px, px + 0.25), (py0, py0 + 0.25), (PZ - 0.05, PZ + 2.12), "timber")
    Q.box((-5.65, -3.35), (py0 - 0.02, py0 + 0.27), (PZ + 2.0, PZ + 2.3), "timber")
    for px, s in ((-5.38, 1), (-3.62, -1)):                                           # knee braces
        Q.beam((px + 0.12 * s, py0 + 0.12, PZ + 1.55), (px + 0.55 * s, py0 + 0.12, PZ + 2.02), 0.06, "timber")
for k in range(11):                                                                 # canopy planks
    xx = -5.75 + k * 0.235
    Q.box((xx, xx + 0.21), (-2.45 - 0.03 * (k % 2), -0.95), (PZ + 2.29, PZ + 2.37 + 0.012 * (k % 2)), "timber_dark")
for lx in (-6.05, -2.95):                                                           # lamps on brackets
    Q.box((lx - 0.04, lx + 0.04), (-1.4, -0.85), (PZ + 2.55, PZ + 2.62), "steel")
    Q.box((lx - 0.12, lx + 0.12), (-1.5, -1.26), (PZ + 2.3, PZ + 2.56), "lamp")
    Q.box((lx - 0.15, lx + 0.15), (-1.53, -1.23), (PZ + 2.535, PZ + 2.63), "dark_grey")
Q.box((-5.2, -3.8), (-1.03, -0.92), (PZ + 2.45, PZ + 2.95), "safety_yellow")       # warning board
Q.box((-5.05, -3.95), (-1.06, -1.0), (PZ + 2.55, PZ + 2.85), "dark_grey")
# rails: from inside the tunnel to the pit edge (stops where the floor ends), buffer stop + tipple chute
RX = (-4.85, -4.15)
y_end = -0.6
while height(-4.5, y_end - 0.3) > PZ - 0.01 and height(-5.2, y_end - 0.3) > PZ - 0.01 \
        and height(-3.8, y_end - 0.3) > PZ - 0.01 and y_end > -8:
    y_end -= 0.1
y_end += 0.05
for rx in RX:
    Q.box((rx - 0.035, rx + 0.035), (y_end, 0.8), (PZ + 0.06, PZ + 0.13), "steel")
nsl = int((0.6 - y_end) / 0.55)
for k in range(nsl):
    yy = y_end + 0.15 + k * 0.55
    Q.box((-5.25, -3.75), (yy - 0.08, yy + 0.08), (PZ - 0.03, PZ + 0.065), "timber_dark")
Q.box((-5.2, -3.8), (y_end - 0.05, y_end + 0.15), (PZ - 0.05, PZ + 0.55), "timber")  # buffer stop
Q.box((-5.0, -4.0), (y_end + 0.14, y_end + 0.24), (PZ + 0.3, PZ + 0.45), "safety_yellow")
# tipple chute over the pit edge down to an ore heap at the foot of the plateau
cz_top = PZ - 0.05
foot_y = y_end - 2.2
foot_z = height(-4.5, foot_y)
Q.hexa([(-5.0, y_end - 0.05, cz_top), (-4.0, y_end - 0.05, cz_top), (-4.0, foot_y, foot_z + 0.35), (-5.0, foot_y, foot_z + 0.35)],
       [(-5.05, y_end - 0.05, cz_top + 0.12), (-3.95, y_end - 0.05, cz_top + 0.12), (-3.95, foot_y, foot_z + 0.47), (-5.05, foot_y, foot_z + 0.47)],
       "steel")
for sx in (-5.0, -4.0):
    Q.box((sx - 0.06, sx + 0.06), (foot_y + 0.3, foot_y + 0.42), (foot_z - 0.1, foot_z + 0.55), "timber_dark")


def cart(B, yc, loaded):
    B.box((-5.1, -3.9), (yc - 0.6, yc + 0.6), (PZ + 0.25, PZ + 0.75), "steel")
    B.box((-5.15, -3.85), (yc - 0.65, yc + 0.65), (PZ + 0.7, PZ + 0.8), "dark_grey")
    for wx in (-4.95, -4.05):
        for wy in (yc - 0.4, yc + 0.4):
            B.cyl((wx, wy, PZ + 0.27), "X", 0.14, -0.04, 0.04, "dark_grey", segs=10)
    B.box((-4.7, -4.3), (yc - 0.6, yc + 0.6), (PZ + 0.17, PZ + 0.26), "dark_grey")     # axle frame
    if loaded:
        B.hexa([(-5.05, yc - 0.55, PZ + 0.78), (-3.95, yc - 0.55, PZ + 0.78), (-3.95, yc + 0.55, PZ + 0.78), (-5.05, yc + 0.55, PZ + 0.78)],
               [(-4.85, yc - 0.35, PZ + 1.05), (-4.15, yc - 0.35, PZ + 1.05), (-4.15, yc + 0.35, PZ + 1.05), (-4.85, yc + 0.35, PZ + 1.05)], "ore_pile")


cart(Q, -1.75, True)
cart(Q, max(y_end + 0.95, -3.2), False)
# wheelbarrow on the pit floor near the portal
WBX, WBY = -2.6, -2.2
Q.hexa([(WBX - 0.25, WBY - 0.3, PZ + 0.35), (WBX + 0.25, WBY - 0.3, PZ + 0.35), (WBX + 0.25, WBY + 0.3, PZ + 0.35), (WBX - 0.25, WBY + 0.3, PZ + 0.35)],
       [(WBX - 0.38, WBY - 0.5, PZ + 0.68), (WBX + 0.38, WBY - 0.5, PZ + 0.68), (WBX + 0.38, WBY + 0.42, PZ + 0.68), (WBX - 0.38, WBY + 0.42, PZ + 0.68)],
       "barrel_red")
Q.cyl((WBX, WBY - 0.55, PZ + 0.19), "X", 0.2, -0.06, 0.06, "rubber", segs=10)
Q.cyl((WBX, WBY - 0.55, PZ + 0.19), "X", 0.03, -0.14, 0.14, "steel", segs=6)
for sx in (-0.2, 0.2):
    Q.beam((WBX + sx * 0.6, WBY - 0.55, PZ + 0.2), (WBX + sx * 1.3, WBY + 0.95, PZ + 0.6), 0.025, "steel")
    Q.beam((WBX + sx, WBY + 0.3, PZ + 0.37), (WBX + sx, WBY + 0.35, PZ - 0.02), 0.025, "steel")
Q.hexa([(WBX - 0.28, WBY - 0.4, PZ + 0.62), (WBX + 0.28, WBY - 0.4, PZ + 0.62), (WBX + 0.28, WBY + 0.32, PZ + 0.62), (WBX - 0.28, WBY + 0.32, PZ + 0.62)],
       [(WBX - 0.1, WBY - 0.15, PZ + 0.74), (WBX + 0.1, WBY - 0.15, PZ + 0.74), (WBX + 0.1, WBY + 0.1, PZ + 0.74), (WBX - 0.1, WBY + 0.1, PZ + 0.74)],
       "ore_pile")


# ---- spoil heaps (lumpy mounds) on the pit floors and the ore heap below the tipple
def mound(B, x, y, z, r, h, mat, seed, segs=12):
    rr = random.Random(seed)
    rings = B.lathe([(r, -0.12), (r * 0.92, 0.22 * h), (r * 0.68, 0.58 * h), (r * 0.36, 0.88 * h), (0.0, h)],
                    (x, y, z), "Z", mat, segs=segs, smooth=False)
    for ring in rings[1:-1]:
        for v in ring:
            rad = Vector((v.co.x - x, v.co.y - y, 0))
            v.co += rad.normalized() * rr.uniform(-0.12, 0.12) * r + Vector((0, 0, rr.uniform(-0.08, 0.08) * h))


mound(Q, -6.7, -2.0, PZ, 1.0, 0.8, "soil_light", 1)
mound(Q, -10.2, 7.2, BITES[2][3], 1.4, 1.0, "rock_light", 2)
mound(Q, 3.9, 4.0, BITES[1][3], 0.9, 0.65, "rock_ochre", 3)
mound(Q, -4.5, foot_y - 0.2, foot_z - 0.05, 1.1, 0.7, "ore_pile", 4)

# ---- haul road: ruts (thin dark strips) and edge stones
path = []
for (ax, ay), (bx, by) in zip(ROAD[:-1], ROAD[1:]):
    nseg = max(1, int(math.hypot(bx - ax, by - ay) / 0.4))
    for k in range(nseg):
        path.append(Vector((ax + (bx - ax) * k / nseg, ay + (by - ay) * k / nseg, 0)))
path.append(Vector((*ROAD[-1], 0)))
acc = [0.0]
for a, b in zip(path[:-1], path[1:]):
    acc.append(acc[-1] + (b - a).length)
tang = []
for i in range(len(path)):
    a, b = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
    t = (b - a).normalized()
    tang.append(Vector((-t.y, t.x, 0)))
rut_idx = [i for i in range(len(path)) if acc[i] < ROAD_LEN - 2.4 and abs(path[i].y) < H - 0.15]
for off in (-0.45, 0.45):
    rows = []
    for i in rut_idx:
        c = path[i] + tang[i] * off
        row = []
        for s in (-0.12, 0.12):
            p = c + tang[i] * s
            gz = height(p.x, p.y)
            row.append(Q.bm.verts.new((p.x, p.y, gz - 0.04)))
            row.append(Q.bm.verts.new((p.x, p.y, gz + 0.025)))
        rows.append(row)                                                    # [lb, lt, rb, rt]
    fs = []
    for r0, r1 in zip(rows[:-1], rows[1:]):
        for q in ((1, 3), (3, 2), (2, 0), (0, 1)):
            fs.append(Q.bm.faces.new([r0[q[0]], r0[q[1]], r1[q[1]], r1[q[0]]]))
    fs.append(Q.bm.faces.new([rows[0][0], rows[0][1], rows[0][3], rows[0][2]]))
    fs.append(Q.bm.faces.new([rows[-1][2], rows[-1][3], rows[-1][1], rows[-1][0]]))
    Q._finish_shell(fs, "gravel_dark", False)
rng_s = random.Random(11)
s_pos = 0.6
while s_pos < ROAD_LEN - 0.3:
    i = min(range(len(path)), key=lambda k: abs(acc[k] - s_pos))
    for side in (-1, 1):
        p = path[i] + tang[i] * side * rng_s.uniform(1.05, 1.2)
        if abs(p.x) > H - 0.4 or abs(p.y) > H - 0.4 or scooped(p.x, p.y):
            continue
        if -5.6 < p.x < -3.4 and p.y > y_end - 2.6:
            continue
        gz = height(p.x, p.y)
        if abs(height(p.x + 0.2, p.y) - gz) > 0.12 or abs(height(p.x, p.y + 0.2) - gz) > 0.12:
            continue
        sz = rng_s.uniform(0.22, 0.34)
        geo = bmesh.ops.create_cube(Q.bm, size=1.0)
        vs = geo["verts"]
        bmesh.ops.scale(Q.bm, vec=(sz * 1.3, sz, sz * 0.8), verts=vs)
        bmesh.ops.rotate(Q.bm, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(rng_s.uniform(0, 3.14), 3, "Z"), verts=vs)
        for v in vs:
            v.co += Vector((rng_s.uniform(-1, 1), rng_s.uniform(-1, 1), rng_s.uniform(-1, 1))) * sz * 0.12
        bmesh.ops.translate(Q.bm, vec=(p.x, p.y, gz + sz * 0.15), verts=vs)
        for f in {f for v in vs for f in v.link_faces}:
            f.material_index = Q.mi("stone_light" if rng_s.random() < 0.6 else "boulder")
    s_pos += rng_s.uniform(0.9, 1.3)

# ---- guard-rail fences along the pit rims (only where the wall below is higher than 1.2 m)
fence_pts = []
for bi, (bcx, bcy, br, bfl) in enumerate(BITES):
    rim_r = 0.6 * br + 3.0
    nang = max(8, int(2 * math.pi * rim_r / 1.4))
    posts = []
    for k in range(nang):
        a = 2 * math.pi * k / nang
        ca, sa = math.cos(a), math.sin(a)
        s = 0.6 * br
        while s < 12 and scooped(bcx + ca * s, bcy + sa * s):
            s += 0.05
        s += 0.4
        x, y = bcx + ca * s, bcy + sa * s
        z = height(x, y)
        ok = (abs(x) < H - 0.6 and abs(y) < H - 0.6 and not scooped(x, y) and z - bfl > 1.2
              and road_dist(x, y) > 1.6 and min(math.hypot(x - px, y - py) for px, py, _ in fence_pts or [(99, 99, 0)]) > 0.7
              and abs(height(x + 0.15, y) - z) < 0.25 and abs(height(x, y + 0.15) - z) < 0.25)
        posts.append((x, y, z) if ok else None)
    for k, p in enumerate(posts):
        if p is None:
            continue
        x, y, z = p
        Q.box((x - 0.05, x + 0.05), (y - 0.05, y + 0.05), (z - 0.2, z + 1.0), "timber_dark")
        fence_pts.append((x, y, z))
        q = posts[(k + 1) % nang]
        if q is not None and math.hypot(q[0] - x, q[1] - y) < 2.2 and abs(q[2] - z) < 0.8:
            Q.beam((x, y, z + 0.92), (q[0], q[1], q[2] + 0.92), 0.03, "safety_yellow")
            Q.beam((x, y, z + 0.5), (q[0], q[1], q[2] + 0.5), 0.025, "sign_white")
OBST += [(x, y, 0.7) for x, y, _ in fence_pts]

# ---- boulders scattered around the bites and the road, plus summit crags (deterministic)
for (bx, by, br) in [(-8.2, -3.2, 0.9), (-1.0, -5.6, 0.7), (0.8, -2.0, 0.6), (-9.6, 3.0, 0.8), (3.4, 4.0, 0.7),
                     (-12.5, 9.5, 0.9), (-3.0, 9.8, 0.7), (-7.2, -6.6, 0.5), (12.6, 4.6, 0.8), (-12.0, -1.0, 0.6),
                     (-1.2, 12.5, 0.6), (5.2, 0.5, 0.5), (-13.6, 3.6, 0.7)]:
    if scooped(bx, by) and (bx, by) != (3.4, 4.0):
        continue
    gz = height(bx, by)
    Q.blob((bx, by, gz + br * 0.3), br, (1.0, rng.uniform(0.8, 1.2), 0.65), None, rng, mats=["boulder", "rock", "rock_light"])
    OBST.append((bx, by, br + 0.4))
for (bx, by, br, hz) in [(-4.0, 3.2, 0.7, 1.6), (-5.6, 3.9, 0.55, 1.2), (-3.2, 2.0, 0.5, 1.0), (-10.4, 11.0, 0.6, 1.4),
                         (-0.8, 4.4, 0.45, 1.0)]:
    if scooped(bx, by):
        continue
    gz = height(bx, by)
    Q.blob((bx, by, gz + br * 0.6), br, (1.0, 0.85, hz / br * 0.5 + 0.4), None, rng, jitter=0.18,
           mats=["rock_light", "rock", "rock_ochre"])
    OBST.append((bx, by, br + 0.5))
objs.append(Q.finish("Mine_Site"))

# ----------------------------------------------------------------------------- vegetation + pond
N = Builder()
NX = [(-14, -6.5, -14, -5.5), (-14, -11.5, -14, 5), (0.5, 7.5, -15, -8.5), (6.5, 11.8, -11.5, -6.0),   # (x0, x1, y0, y1)
      (6.5, 12.2, -5.0, 11.0), (4.5, 14.5, 7.0, 15.0), (-6.0, 15.0, -15.0, -12.5), (11.8, 15, -7.8, 2.0)]
rng_t = random.Random(21)
POND = (2.0, 6.6, 1.3)
placed = []


def free_spot(x, y, clear=2.2, margin=2.4, obst_k=1.0):
    if abs(x) > H - margin or abs(y) > H - margin:
        return False
    if road_dist(x, y) < 1.9 or bite_h(x, y) < hill_h(x, y) + 0.5:
        return False
    if any(x0 <= x <= x1 and y0 <= y <= y1 for x0, x1, y0, y1 in NX):
        return False
    if math.hypot(x - POND[0], y - POND[1]) < 2.0:
        return False
    if any(math.hypot(x - ox, y - oy) < orr * obst_k for ox, oy, orr in OBST):
        return False
    z = height(x, y)
    e = 0.4
    if abs(height(x + e, y) - z) > 0.35 or abs(height(x, y + e) - z) > 0.35:
        return False                                                              # too steep
    return all(math.hypot(x - px, y - py) > clear for px, py in placed)


def pine(b, x, y, z, s, tone):
    b.lathe([(0, 0), (0.16 * s, 0), (0.12 * s, 1.5 * s), (0, 1.5 * s)], (x, y, z - 0.12), "Z", "trunk", segs=6, smooth=False)
    for k, (r, a0, a1) in enumerate(((1.35, 0.9, 2.7), (1.05, 2.0, 3.6), (0.7, 3.0, 4.5))):
        b.lathe([(0, a0 * s), (r * s, a0 * s), (0, a1 * s)], (x, y, z - 0.05), "Z",
                ("leaf_dark", "leaf", "leaf_light")[(tone + k) % 3] if k else ("leaf_dark", "leaf")[tone % 2],
                segs=8, smooth=False, phase=0.4 * k)


def broadleaf(b, x, y, z, s, tone):
    b.lathe([(0, 0), (0.17 * s, 0), (0.12 * s, 2.1 * s), (0, 2.1 * s)], (x, y, z - 0.12), "Z", "trunk", segs=6, smooth=False)
    mats = (["leaf_olive", "leaf_light"], ["leaf_light", "leaf"], ["leaf_autumn", "leaf_olive"])[tone]
    b.blob((x, y, z + 2.6 * s), 1.15 * s, (1.0, 1.0, 0.85), None, rng_t, jitter=0.15, mats=mats)
    b.blob((x + 0.45 * s, y - 0.3 * s, z + 2.05 * s), 0.75 * s, (1.0, 1.0, 0.8), None, rng_t, jitter=0.15, mats=mats)


for _ in range(6000):
    if len(placed) >= 34:
        break
    x, y = rng_t.uniform(-H + 1, H - 1), rng_t.uniform(-H + 1, H - 1)
    if free_spot(x, y):
        placed.append((x, y))
        if len(placed) % 4 == 3:
            broadleaf(N, x, y, height(x, y), rng_t.uniform(0.8, 1.1), rng_t.randint(0, 2))
        else:
            pine(N, x, y, height(x, y), rng_t.uniform(0.75, 1.35), rng_t.randint(0, 2))
bushes = []
for _ in range(5000):
    if len(bushes) >= 30:
        break
    x, y = rng_t.uniform(-H + 1, H - 1), rng_t.uniform(-H + 1, H - 1)
    if free_spot(x, y, 1.0, margin=1.2, obst_k=0.6) and all(math.hypot(x - bx, y - by) > 1.4 for bx, by in bushes):
        bushes.append((x, y))
        r = rng_t.uniform(0.35, 0.7)
        N.blob((x, y, height(x, y) + r * 0.3), r, (1.0, 1.0, 0.7), None, rng_t, jitter=0.1,
               mats=[("leaf", "leaf_light", "leaf_dark", "leaf_olive")[rng_t.randint(0, 3)]])
# grass tufts and flowers on grassy, gentle ground
tufts = 0
for _ in range(9000):
    if tufts >= 260:
        break
    x, y = rng_t.uniform(-H + 0.4, H - 0.4), rng_t.uniform(-H + 0.4, H - 0.4)
    if scooped(x, y) or road_dist(x, y) < 1.4 or (height(x, y) < 0.15 and yard(x, y)):
        continue
    if any(x0 - 0.3 <= x <= x1 + 0.3 and y0 - 0.3 <= y <= y1 + 0.3 for x0, x1, y0, y1 in NX[:4] + NX[7:]):
        continue
    if any(math.hypot(x - ox, y - oy) < orr * 0.6 for ox, oy, orr in OBST) or math.hypot(x - POND[0], y - POND[1]) < 1.5:
        continue
    gi, gj = math.floor((x + H) / CELL), math.floor((y + H) / CELL)
    corners = [height(-H + (gi + a) * CELL, -H + (gj + b) * CELL) for a in (0, 1) for b in (0, 1)]
    if max(corners) - min(corners) > 0.12:
        continue
    z = min(corners)                                    # never above the (linear) terrain surface
    tufts += 1
    flower = rng_t.random() < 0.3
    tone = ("grass_light", "grass", "grass_dark", "leaf_olive")[rng_t.randint(0, 3)]
    a0 = rng_t.uniform(0, 6.28)
    for k in range(3):
        a = a0 + k * 2.094 + rng_t.uniform(-0.3, 0.3)
        ox, oy = math.cos(a) * 0.07, math.sin(a) * 0.07
        hh = rng_t.uniform(0.22, 0.42)
        N.lathe([(0, -0.05), (0.07, 0), (0, hh)], (x + ox, y + oy, z - 0.08), "Z", tone, segs=4, smooth=False, phase=a + 0.4)
        if flower and k < 2:
            fm = ("flower_yellow", "flower_white", "flower_violet", "flower_red")[(tufts + k) % 4]
            N.lathe([(0, -0.055), (0.06, 0.0), (0, 0.04)], (x + ox, y + oy, z - 0.08 + hh - 0.02), "Z", fm, segs=5,
                    smooth=False, phase=a)
# pond on the second bench: water, rim stones, reeds, lily pads
pz = bite_h(POND[0], POND[1])
N.lathe([(0.0, 0.0), (POND[2], 0.0), (POND[2], -0.08), (0.0, -0.08)], (POND[0], POND[1], pz + 0.04), "Z", "water",
        segs=16, smooth=False)
for k in range(13):
    a = 2 * math.pi * k / 13 + rng_t.uniform(-0.1, 0.1)
    N.blob((POND[0] + math.cos(a) * (POND[2] + 0.05), POND[1] + math.sin(a) * (POND[2] + 0.05), pz + 0.03),
           rng_t.uniform(0.14, 0.22), (1.2, 1.0, 0.6), None, rng_t, jitter=0.1, subdiv=1,
           mats=["stone_light", "boulder", "rock"])
for k in range(9):
    a = 2.2 + k * 0.17 + rng_t.uniform(-0.05, 0.05)
    rr = POND[2] - 0.2 - rng_t.uniform(0, 0.15)
    x, y = POND[0] + math.cos(a) * rr, POND[1] + math.sin(a) * rr
    hh = rng_t.uniform(0.6, 0.95)
    N.cyl((x, y, 0), "Z", 0.025, pz - 0.06, pz + hh, "reed", segs=4, smooth=False)
    if k % 2 == 0:
        N.cyl((x, y, 0), "Z", 0.05, pz + hh - 0.2, pz + hh - 0.04, "timber_dark", segs=5, smooth=False)
for (lx, ly) in ((0.3, 0.2), (-0.4, -0.35), (0.5, -0.4)):
    N.cyl((POND[0] + lx, POND[1] + ly, 0), "Z", 0.17, pz + 0.02, pz + 0.055, "lily", segs=7, smooth=False)
objs.append(N.finish("Mine_Nature"))

# ----------------------------------------------------------------------------- summary + save + export
bpy.context.view_layer.update()
mn = Vector((1e9,) * 3)
mx = Vector((-1e9,) * 3)
tris = 0
for ob in objs:
    tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for c in ob.bound_box:
        mn = Vector(map(min, mn, c))
        mx = Vector(map(max, mx, c))
print("DIMS", tuple(round(v, 3) for v in (mx - mn)), "MIN", tuple(round(v, 3) for v in mn),
      "MAX", tuple(round(v, 3) for v in mx), "TRIS", tris, "TREES", len(placed), "BUSHES", len(bushes),
      "TUFTS", tufts, "FENCE_POSTS", len(fence_pts), "RAIL_END_Y", round(y_end, 2))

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
