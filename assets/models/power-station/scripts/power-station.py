"""
power-station: a coal-fired thermal power station on a 20 x 15 m plot (modelled at 40 x 30 m, then scaled by SCALE = 0.5).

Layout (dimensions below are before the 0.5 scale; X -20..20, Y -15..15, front = -Y, ground top at z = 0, origin at the plot centre):
  * turbine hall  (front, x -19..3, y -14..-6, 12 m) with window strip, roof ridge vents, door
  * boiler house  (x -19..-5, y -5..8, 24 m) with steel ribs, gallery bands, bunker + stair tower
  * 50 m chimney with red/white bands, flue duct from the boiler, coal pile + inclined coal conveyor
  * two hyperboloid cooling towers (x +12, y -7.5 / +7.5, 30 m) with a steam pipe from the hall
  * transformer yard (x -3..4, y -2..13): 2 transformers, gantry with insulators and busbars
  * Smoke_* empties (custom props = glTF extras) like the existing powerplant model:
    Smoke_Stack, Smoke_CoolingTower_A, Smoke_CoolingTower_B (game reads emitter/rate/radius/speed/life/grow/color)

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/power-station/scripts/power-station.py

Outputs (model folder = parent of this script's folder):
    assets/models/power-station/power-station.blend
    assets/models/power-station/power-station.glb
Static model, 1 BU = 1 m, Z up (glTF Y up after export).
"""
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"d:/Development/turning-green/assets/models/power-station")
SLUG = "power-station"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

SCALE = 0.5  # the whole station is modelled at full size (40 x 30 m) and scaled by SCALE -> 20 x 15 m
PLOT_X, PLOT_Y, PAD_H = 40.0, 30.0, 0.2
MATS = {}


def make_mat(name, color, metal=0.0, rough=0.5):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    MATS[name] = m


make_mat("pad", (0.36, 0.36, 0.34), 0.0, 0.95)
make_mat("concrete", (0.58, 0.58, 0.56), 0.0, 0.9)
make_mat("hall_wall", (0.62, 0.66, 0.70), 0.1, 0.65)
make_mat("hall_roof", (0.25, 0.27, 0.30), 0.2, 0.6)
make_mat("boiler", (0.40, 0.46, 0.52), 0.4, 0.55)
make_mat("steel", (0.55, 0.57, 0.60), 0.8, 0.4)
make_mat("dark_grey", (0.06, 0.065, 0.07), 0.3, 0.55)
make_mat("glass", (0.10, 0.18, 0.26), 0.5, 0.2)
make_mat("safety_yellow", (0.85, 0.65, 0.05), 0.0, 0.5)
make_mat("stack_red", (0.70, 0.08, 0.06), 0.0, 0.7)
make_mat("stack_white", (0.90, 0.90, 0.88), 0.0, 0.7)
make_mat("tower_concrete", (0.72, 0.72, 0.70), 0.0, 0.85)
make_mat("transformer", (0.30, 0.38, 0.32), 0.3, 0.5)
make_mat("insulator", (0.45, 0.30, 0.18), 0.0, 0.3)
make_mat("coal", (0.05, 0.05, 0.055), 0.0, 0.95)
make_mat("pipe", (0.75, 0.75, 0.78), 0.4, 0.4)

collection = bpy.data.collections.new("PowerStation")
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

    def box(self, xr, yr, zr, mat):
        (x0, x1), (y0, y1), (z0, z1) = xr, yr, zr
        self.hexa([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)],
                  [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], mat)

    def beam(self, a, b, w, mat):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        u = d.cross(ref).normalized() * w
        v = d.cross(u).normalized() * w
        sq = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        self.hexa([tuple(a + u * s + v * t) for s, t in sq], [tuple(b + u * s + v * t) for s, t in sq], mat)

    def lathe(self, profile, center, axis, mat, segs=32, smooth=True):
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
                rings.append([self.bm.verts.new(pos(r, a, 2 * math.pi * i / segs)) for i in range(segs)])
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

    def cyl(self, center, axis, r, a0, a1, mat, segs=16):
        self.lathe([(0, a0), (r, a0), (r, a1), (0, a1)], center, axis, mat, segs=segs)

    def band(self, center, r, z0, z1, mat, segs=32, t=0.05):
        r0 = r - 0.03
        self.lathe([(r0, z0), (r + t, z0), (r + t, z1), (r0, z1), (r0, z0)], center, "Z", mat, segs=segs, smooth=False)

    def finish(self, name):
        bmesh.ops.scale(self.bm, vec=(SCALE,) * 3, space=Matrix.Identity(4), verts=list(self.bm.verts))
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(MATS[m])
        ob = bpy.data.objects.new(name, me)
        collection.objects.link(ob)
        return ob


objs = []
Z = PAD_H  # all structures stand on the pad

# ----------------------------------------------------------------------------- pad
B = Builder()
B.box((-PLOT_X / 2, PLOT_X / 2), (-PLOT_Y / 2, PLOT_Y / 2), (0.0, PAD_H), "pad")
objs.append(B.finish("PowerStation_Pad"))

# ----------------------------------------------------------------------------- turbine hall (front)
H = Builder()
HX0, HX1, HY0, HY1, HZ = -19.0, 3.0, -14.0, -6.0, 12.0
H.box((HX0, HX1), (HY0, HY1), (Z - 0.05, Z + HZ), "hall_wall")
H.box((HX0 - 0.2, HX1 + 0.2), (HY0 - 0.2, HY1 + 0.2), (Z + HZ, Z + HZ + 0.4), "hall_roof")            # roof slab
H.box((HX0 - 0.2, HX1 + 0.2), (HY0 - 0.2, HY0 - 0.1), (Z + HZ + 0.4, Z + HZ + 1.0), "concrete")       # parapet front
H.box((HX0 - 0.2, HX1 + 0.2), (HY1 + 0.1, HY1 + 0.2), (Z + HZ + 0.4, Z + HZ + 1.0), "concrete")
# side parapets a hair thinner and lower, so at the corners they share no plane with the front/back ones
H.box((HX0 - 0.19, HX0 - 0.1), (HY0 - 0.15, HY1 + 0.15), (Z + HZ + 0.4, Z + HZ + 0.98), "concrete")
H.box((HX1 + 0.1, HX1 + 0.19), (HY0 - 0.15, HY1 + 0.15), (Z + HZ + 0.4, Z + HZ + 0.98), "concrete")
H.box((HX0, HX1), (HY0 - 0.12, HY0), (Z - 0.05, Z + 1.0), "concrete")                                 # plinth band
# pilasters + window strip on the front
for i in range(12):
    x = HX0 + 1.0 + i * 1.8
    H.box((x - 0.2, x + 0.2), (HY0 - 0.15, HY0), (Z + 1.0, Z + HZ - 0.2), "concrete")
    if i < 11:
        H.box((x + 0.35, x + 1.45), (HY0 - 0.05, HY0 + 0.02), (Z + 6.5, Z + 10.0), "glass")
H.box((-4.0, -1.0), (HY0 - 0.1, HY0 + 0.02), (Z, Z + 4.5), "dark_grey")                              # roller door
H.box((-4.1, -0.9), (HY0 - 0.12, HY0 - 0.08), (Z + 4.5, Z + 4.8), "safety_yellow")                    # lintel
# roof ridge vents + overhead crane rail pylon
for i in range(5):
    x = HX0 + 3.0 + i * 4.0
    H.hexa([(x - 1.2, -11.5, Z + HZ + 0.4), (x + 1.2, -11.5, Z + HZ + 0.4), (x + 1.2, -8.5, Z + HZ + 0.4), (x - 1.2, -8.5, Z + HZ + 0.4)],
           [(x - 0.9, -11.0, Z + HZ + 1.6), (x + 0.9, -11.0, Z + HZ + 1.6), (x + 0.9, -9.0, Z + HZ + 1.6), (x - 0.9, -9.0, Z + HZ + 1.6)], "steel")
objs.append(H.finish("PowerStation_TurbineHall"))

# ----------------------------------------------------------------------------- boiler house
BH = Builder()
BX0, BX1, BY0, BY1, BZ = -19.0, -5.0, -5.0, 8.0, 24.0
BH.box((BX0, BX1), (BY0, BY1), (Z - 0.05, Z + BZ), "boiler")
BH.box((BX0 - 0.15, BX1 + 0.15), (BY0 - 0.15, BY1 + 0.15), (Z + BZ, Z + BZ + 0.4), "hall_roof")
for z in (6.0, 12.0, 18.0):  # gallery bands
    BH.box((BX0 - 0.35, BX1 + 0.35), (BY0 - 0.35, BY1 + 0.35), (Z + z, Z + z + 0.18), "steel")
for i in range(8):  # vertical ribs front/back
    x = BX0 + 1.0 + i * 1.8
    for y0, y1 in ((BY0 - 0.25, BY0), (BY1, BY1 + 0.25)):
        BH.box((x - 0.15, x + 0.15), (y0, y1), (Z, Z + BZ), "steel")
for i in range(7):  # ribs on the -X/+X walls
    y = BY0 + 1.0 + i * 1.9
    for x0, x1 in ((BX0 - 0.25, BX0), (BX1, BX1 + 0.25)):
        BH.box((x0, x1), (y - 0.15, y + 0.15), (Z, Z + BZ), "steel")
for i in range(4):  # window slots between galleries (front)
    for k in range(3):
        z = 2.0 + k * 6.0
        BH.box((BX0 + 1.5 + i * 3.2, BX0 + 3.2 + i * 3.2), (BY0 - 0.28, BY0 - 0.02), (Z + z, Z + z + 1.2), "glass")
# coal bunker + roof equipment
BH.box((-17.5, -12.5), (-3.0, 5.0), (Z + BZ + 0.4, Z + BZ + 3.2), "boiler")
BH.hexa([(-17.5, -3.0, Z + BZ + 3.2), (-12.5, -3.0, Z + BZ + 3.2), (-12.5, 5.0, Z + BZ + 3.2), (-17.5, 5.0, Z + BZ + 3.2)],
        [(-16.5, -2.0, Z + BZ + 4.4), (-13.5, -2.0, Z + BZ + 4.4), (-13.5, 4.0, Z + BZ + 4.4), (-16.5, 4.0, Z + BZ + 4.4)], "hall_roof")
BH.cyl((-9.0, 3.0, 0), "Z", 0.7, Z + BZ + 0.4, Z + BZ + 4.0, "steel", segs=12)                       # steam drum vents
BH.cyl((-7.5, -1.0, 0), "Z", 0.5, Z + BZ + 0.4, Z + BZ + 3.0, "steel", segs=12)
# stair tower on the +X face
BH.box((BX1 + 0.3, BX1 + 2.3), (-3.0, -0.5), (Z - 0.05, Z + BZ - 2.0), "concrete")
for k in range(10):
    z = 1.0 + k * 2.2
    BH.beam((BX1 + 2.35, -2.8 if k % 2 == 0 else -0.7, Z + z), (BX1 + 2.35, -0.7 if k % 2 == 0 else -2.8, Z + z + 2.0), 0.05, "safety_yellow")
# flue duct to the chimney (+Y side)
BH.box((-11.5, -8.5), (BY1 - 0.1, 10.2), (Z + 3.0, Z + 7.5), "steel")   # starts inside the wall, not in its plane
objs.append(BH.finish("PowerStation_BoilerHouse"))

# ----------------------------------------------------------------------------- chimney + coal handling
C = Builder()
CHX, CHY = -10.0, 12.0
R_BASE, R_TOP, H_STACK = 2.4, 1.5, 50.0
C.lathe([(0, Z - 0.05), (R_BASE, Z - 0.05), (R_TOP, Z + H_STACK), (0, Z + H_STACK)], (CHX, CHY, 0), "Z", "stack_white", segs=32)


def stack_r(z):
    return R_BASE + (R_TOP - R_BASE) * (z - Z) / H_STACK


for z0 in (Z + 28.0, Z + 40.0):
    # red bands built as thin cones hugging the surface
    C.lathe([(stack_r(z0) + 0.04, z0), (stack_r(z0 + 6.0) + 0.04, z0 + 6.0), (stack_r(z0 + 6.0) - 0.03, z0 + 6.0), (stack_r(z0) - 0.03, z0), (stack_r(z0) + 0.04, z0)],
            (CHX, CHY, 0), "Z", "stack_red", segs=32, smooth=False)
C.lathe([(R_TOP + 0.12, Z + H_STACK - 0.4), (R_TOP + 0.12, Z + H_STACK + 0.1), (R_TOP - 0.1, Z + H_STACK + 0.1), (R_TOP - 0.1, Z + H_STACK - 0.4), (R_TOP + 0.12, Z + H_STACK - 0.4)],
        (CHX, CHY, 0), "Z", "steel", segs=32, smooth=False)
for z in (12.0, 24.0, 36.0):  # service platforms
    r = stack_r(Z + z)
    C.lathe([(r - 0.03, Z + z), (r + 0.7, Z + z), (r + 0.7, Z + z + 0.08), (r - 0.03, Z + z + 0.08), (r - 0.03, Z + z)], (CHX, CHY, 0), "Z", "steel", segs=24, smooth=False)
    C.band((CHX, CHY, 0), r + 0.66, Z + z + 1.0, Z + z + 1.05, "safety_yellow", segs=24, t=0.03)
C.cyl((CHX, CHY, 0), "Z", 0.1, Z + H_STACK - 0.1, Z + H_STACK + 2.5, "steel", segs=8)  # lightning rod
# coal pile + inclined conveyor gallery to the bunker
PILE = (-16.0, 11.2)
C.lathe([(3.4, Z - 0.05), (3.2, Z + 0.3), (2.0, Z + 1.8), (0.6, Z + 2.8), (0.0, Z + 2.9)], (PILE[0], PILE[1], 0), "Z", "coal", segs=24)
p0 = Vector((PILE[0], PILE[1] - 1.0, Z + 1.2))
p1 = Vector((PILE[0], 2.5, Z + BZ + 2.0))
C.beam(p0, p1, 0.5, "steel")
C.beam(p0 + Vector((0, 0, 0.45)), p1 + Vector((0, 0, 0.45)), 0.4, "dark_grey")
for k in range(1, 6):
    t = k / 6.0
    p = p0 + (p1 - p0) * t
    if p.y > BY1 + 0.2:
        C.box((p.x - 0.4, p.x + 0.4), (p.y - 0.1, p.y + 0.1), (Z - 0.05, p.z - 0.5), "steel")
C.box((PILE[0] - 0.8, PILE[0] + 0.8), (PILE[1] - 1.6, PILE[1] - 0.4), (Z, Z + 1.3), "steel")  # feed hopper
objs.append(C.finish("PowerStation_Chimney"))

# ----------------------------------------------------------------------------- cooling towers
T = Builder()
TOWERS = [(12.0, -7.6), (12.0, 7.6)]
TH = 30.0


def tower_profile():
    prof = [(0.0, Z - 0.05)]
    n = 14
    for i in range(n + 1):
        t = i / n
        z = Z + TH * t
        # hyperboloid: wide base, throat at ~72% height, slightly wider rim
        r = 4.0 + 2.2 * (1 - t / 0.72) ** 2 if t < 0.72 else 4.0 + 0.8 * ((t - 0.72) / 0.28) ** 2
        prof.append((r, z))
    prof.append((prof[-1][0] - 0.25, prof[-1][1]))
    return prof


prof = tower_profile()
for cx, cy in TOWERS:
    T.lathe(prof, (cx, cy, 0), "Z", "tower_concrete", segs=36)
    rbase = prof[1][0]
    T.band((cx, cy, 0), rbase, Z + 0.02, Z + 0.9, "concrete", segs=36, t=0.1)                # base ring (off the shell bottom)
    for k in range(18):  # inlet columns around the base (V-legs)
        a = 2 * math.pi * k / 18
        T.beam((cx + (rbase + 0.55) * math.cos(a), cy + (rbase + 0.55) * math.sin(a), Z),
               (cx + (rbase - 0.05) * math.cos(a), cy + (rbase - 0.05) * math.sin(a), Z + 2.0), 0.14, "concrete")
    rr = prof[-2][0]
    T.band((cx, cy, 0), rr, Z + TH - 0.5, Z + TH + 0.05, "concrete", segs=36, t=0.15)             # rim band
    T.band((cx, cy, 0), rr + 0.1, Z + TH + 0.0, Z + TH + 0.9, "safety_yellow", segs=36, t=0.04)  # rim rail
    # dark water basin ring around the base
    T.lathe([(rbase + 0.5, Z), (rbase + 1.1, Z), (rbase + 1.1, Z + 0.1), (rbase + 0.5, Z + 0.1), (rbase + 0.5, Z)], (cx, cy, 0), "Z", "dark_grey", segs=36, smooth=False)
objs.append(T.finish("PowerStation_CoolingTowers"))

# ----------------------------------------------------------------------------- piping (hall -> towers, hall -> boiler)
P = Builder()
for cx, cy in TOWERS:  # cooling-water pipes along the ground, then up into the tower base
    P.cyl((0, cy, Z + 1.0), "X", 0.5, 4.0, cx - 4.8, "pipe", segs=14)
P.cyl((4.0, 0, Z + 1.0), "Y", 0.5, -7.5, 7.5, "pipe", segs=14)
for y in (-5.0, 0.0, 5.0):
    P.box((3.8, 4.2), (y - 0.15, y + 0.15), (Z, Z + 0.5), "steel")
# steam pipe bridge from the boiler to the hall (z 9)
P.cyl((-8.0, 0, Z + 9.0), "Y", 0.45, HY1, BY0 + 0.1, "pipe", segs=14)   # ends inside the boiler wall
P.cyl((-6.8, 0, Z + 9.0), "Y", 0.45, HY1, BY0 + 0.1, "pipe", segs=14)
objs.append(P.finish("PowerStation_Piping"))

# ----------------------------------------------------------------------------- transformer yard
Y = Builder()
Y.box((-3.5, 4.5), (-1.5, 13.5), (Z - 0.04, Z + 0.05), "concrete")  # yard slab (bottom off the stair tower's)
for ty in (2.5, 9.0):
    tx = -0.5
    Y.box((tx - 1.5, tx + 1.5), (ty - 1.3, ty + 1.3), (Z + 0.3, Z + 3.5), "transformer")
    Y.box((tx - 1.7, tx + 1.7), (ty - 1.5, ty + 1.5), (Z + 0.05, Z + 0.3), "dark_grey")              # base
    for i in range(7):  # cooling fins on the +X side
        y = ty - 1.05 + i * 0.35
        Y.box((tx + 1.5, tx + 1.9), (y - 0.08, y + 0.08), (Z + 0.6, Z + 3.0), "steel")
    for k in (-0.9, 0.0, 0.9):  # 3 HV bushings on top
        Y.cyl((tx + k, ty, 0), "Z", 0.14, Z + 3.5, Z + 4.7, "insulator", segs=10)
# gantry: two lattice-ish poles + crossbeam with insulators and busbars
GX = 3.0
for gy in (1.0, 11.0):
    Y.beam((GX, gy, Z), (GX, gy, Z + 8.0), 0.15, "steel")
    Y.beam((GX + 0.5, gy, Z), (GX, gy, Z + 8.0), 0.07, "steel")
    Y.beam((GX - 0.5, gy, Z), (GX, gy, Z + 8.0), 0.07, "steel")
Y.beam((GX, 1.0, Z + 8.0), (GX, 11.0, Z + 8.0), 0.12, "steel")
for yy in (3.5, 6.0, 8.5):
    Y.cyl((GX, yy, 0), "Z", 0.1, Z + 7.0, Z + 8.0, "insulator", segs=8)
    Y.beam((GX, yy, Z + 7.0), (-0.5 + (yy - 6.0) * 0.1, 2.5 if yy < 6.0 else 9.0, Z + 4.7), 0.025, "dark_grey")
    Y.beam((GX, yy, Z + 7.0), (GX, yy, Z + 5.0), 0.025, "dark_grey")
# fence posts around the yard
for i in range(9):
    for x in (-3.5, 4.5):
        Y.box((x - 0.05, x + 0.05), (-1.5 + i * 1.875 - 0.05, -1.5 + i * 1.875 + 0.05), (Z, Z + 1.8), "steel")
for x in (-3.5, 4.5):
    Y.box((x - 0.02, x + 0.02), (-1.5, 13.5), (Z + 1.0, Z + 1.06), "steel")
    Y.box((x - 0.02, x + 0.02), (-1.5, 13.5), (Z + 1.7, Z + 1.76), "steel")
objs.append(Y.finish("PowerStation_TransformerYard"))

# ----------------------------------------------------------------------------- smoke empties (game reads the custom props)
bpy.context.view_layer.update()
EMITTERS = [
    ("Smoke_Stack", (CHX, CHY, Z + H_STACK + 0.1), R_TOP * 0.5, 9.0, 1.6, 7.0, 3.5, "#3b3b3f"),
    ("Smoke_CoolingTower_A", (TOWERS[0][0], TOWERS[0][1], Z + TH + 0.05), prof[-2][0] * 0.6, 12.0, 1.2, 7.5, 3.0, "#e8eaec"),
    ("Smoke_CoolingTower_B", (TOWERS[1][0], TOWERS[1][1], Z + TH + 0.05), prof[-2][0] * 0.6, 12.0, 1.2, 7.5, 3.0, "#e8eaec"),
]
for name, loc, rad, rate, speed, life, grow, col in EMITTERS:
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "SINGLE_ARROW"
    e.empty_display_size = 0.8
    e.location = Vector(loc) * SCALE
    e["emitter"] = "smoke"
    e["radius"] = round(rad * SCALE, 3)
    e["rate"], e["speed"], e["life"], e["grow"], e["color"] = rate, speed * SCALE, life, grow, col
    collection.objects.link(e)

# ----------------------------------------------------------------------------- summary + save + export
mn = Vector((1e9,) * 3)
mx = Vector((-1e9,) * 3)
tris = 0
for ob in objs:
    tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for c in ob.bound_box:
        mn = Vector(map(min, mn, c))
        mx = Vector(map(max, mx, c))
print("DIMS", tuple(round(v, 3) for v in (mx - mn)), "MIN", tuple(round(v, 3) for v in mn),
      "MAX", tuple(round(v, 3) for v in mx), "TRIS", tris)

ROOT.mkdir(parents=True, exist_ok=True)
blend_path = ROOT / f"{SLUG}.blend"
glb_path = ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_apply=True, export_yup=True,
                          export_extras=True)
print("WROTE", blend_path, glb_path)
