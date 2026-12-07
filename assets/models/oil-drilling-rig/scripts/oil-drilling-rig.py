"""
oil-drilling-rig: a land oil drilling rig on a 10 x 15 m concrete pad (bigger than the 5 x 5 m
gas-drilling-rig, red / white / navy colour scheme instead of orange / dark grey).

Layout (X -5..5, Y -7.5..7.5, front = -Y, pad top at z = 0.2, origin at the pad centre):
  * 28 m red lattice derrick (square, 3.4 m base -> 1.4 m top, centre (0, 1.5)) with racking board,
    crown block + sheaves, traveling block, kelly / drill line, rotary table over a BOP stack
  * steel substructure with the drill floor at z = 3.2, railings, V-door ramp from the front, doghouse
  * engine house with two exhaust stacks (+X front), mud pump house (-X front), pipe rack (front centre)
  * three mud tanks along the back, fuel tank (+X), small crane (-X), ladder
  * Smoke_Exhaust_A/B empties above the stacks (custom props -> glTF extras, same scheme as the other models)

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/oil-drilling-rig/scripts/oil-drilling-rig.py

Outputs (model folder = parent of this script's folder):
    assets/models/oil-drilling-rig/oil-drilling-rig.blend
    assets/models/oil-drilling-rig/oil-drilling-rig.glb
Static model, 1 BU = 1 m, Z up (glTF Y up after export).
"""
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"d:/Development/turning-green/assets/models/oil-drilling-rig")
SLUG = "oil-drilling-rig"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

PAD_X, PAD_Y, PAD_H = 10.0, 15.0, 0.2
Z = PAD_H                 # pad top
DECK = 3.4                # drill floor height (absolute)
DC = (0.0, 1.5)           # derrick axis
MAST_H = 28.0             # derrick height above the deck
HB, HT = 1.7, 0.7         # half width at base / top
SECTIONS = 9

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


make_mat("pad", (0.38, 0.38, 0.36), 0.0, 0.95)
make_mat("rig_red", (0.70, 0.12, 0.10), 0.2, 0.5)
make_mat("white_panel", (0.88, 0.89, 0.90), 0.1, 0.55)
make_mat("navy", (0.08, 0.14, 0.28), 0.2, 0.55)
make_mat("steel", (0.55, 0.57, 0.60), 0.8, 0.4)
make_mat("dark_grey", (0.06, 0.065, 0.07), 0.3, 0.55)
make_mat("tank_blue", (0.20, 0.38, 0.58), 0.3, 0.5)
make_mat("glass", (0.10, 0.18, 0.26), 0.5, 0.2)
make_mat("pipe", (0.72, 0.72, 0.74), 0.5, 0.4)
make_mat("beacon", (1.0, 0.1, 0.05), 0.0, 0.3)

collection = bpy.data.collections.new("OilDrillingRig")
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

    def lathe(self, profile, center, axis, mat, segs=16, smooth=True):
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

    def finish(self, name):
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(MATS[m])
        ob = bpy.data.objects.new(name, me)
        collection.objects.link(ob)
        return ob


objs = []
cx0, cy0 = DC

# ----------------------------------------------------------------------------- pad
P = Builder()
P.box((-PAD_X / 2, PAD_X / 2), (-PAD_Y / 2, PAD_Y / 2), (0.0, PAD_H), "pad")
# cellar / well mouth marking under the rotary table
P.cyl((cx0, cy0, 0), "Z", 0.9, PAD_H - 0.02, PAD_H + 0.03, "dark_grey", segs=24)
objs.append(P.finish("Rig_Pad"))

# ----------------------------------------------------------------------------- substructure + drill floor
S = Builder()
for sx in (-3.0, 3.0):
    for sy in (-1.6, 4.6):
        S.box((sx - 0.25, sx + 0.25), (sy - 0.25, sy + 0.25), (Z + 0.02, DECK - 0.3), "rig_red")   # stands on its plate
        S.box((sx - 0.4, sx + 0.4), (sy - 0.4, sy + 0.4), (Z, Z + 0.15), "steel")
for sy in (-1.6, 4.6):
    S.beam((-3.0, sy, Z + 0.2), (3.0, sy, DECK - 0.5), 0.05, "steel")
    S.beam((3.0, sy, Z + 0.2), (-3.0, sy, DECK - 0.5), 0.05, "steel")
for sx in (-3.0, 3.0):
    S.beam((sx, -1.6, Z + 0.2), (sx, 4.6, DECK - 0.5), 0.05, "steel")
    S.beam((sx, 4.6, Z + 0.2), (sx, -1.6, DECK - 0.5), 0.05, "steel")
S.box((-3.6, 3.6), (-2.2, 5.2), (DECK - 0.3, DECK), "steel")                       # drill floor
# railings (front opening for the V-door ramp). The rails along y are a little thicker and higher than those along x,
# so where two rails meet at a corner no faces share a plane; a corner post is built once, ending inside the top rail.
posts = set()
for (x0, x1, y0, y1) in [(-3.6, -0.9, -2.2, -2.2), (0.9, 3.6, -2.2, -2.2), (-3.6, 3.6, 5.2, 5.2), (-3.6, -3.6, -2.2, 5.2), (3.6, 3.6, -2.2, 5.2)]:
    along_y = x0 == x1
    e, dz = (0.025, 0.01) if along_y else (0.02, 0.0)
    for h in (0.55, 1.1):
        S.box((x0 - e, x1 + e), (y0 - e, y1 + e), (DECK + h + dz, DECK + h + 0.05 + dz), "white_panel")
    nposts = max(2, int(max(abs(x1 - x0), abs(y1 - y0)) / 1.2) + 1)
    for i in range(nposts):
        t = i / (nposts - 1)
        px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        if (round(px, 2), round(py, 2)) in posts:
            continue
        posts.add((round(px, 2), round(py, 2)))
        S.box((px - 0.03, px + 0.03), (py - 0.03, py + 0.03), (DECK + 0.01, DECK + 1.13), "white_panel")
# V-door ramp from the pad to the floor, with side rails
S.hexa([(-0.7, -6.0, Z), (0.7, -6.0, Z), (0.7, -2.2, DECK - 0.3), (-0.7, -2.2, DECK - 0.3)],
       [(-0.7, -6.0, Z + 0.12), (0.7, -6.0, Z + 0.12), (0.7, -2.2, DECK - 0.18), (-0.7, -2.2, DECK - 0.18)], "steel")
for sx in (-0.68, 0.68):  # ramp side rails (posts at both ends touch the ramp)
    S.beam((sx, -6.0, Z + 1.0), (sx, -2.2, DECK + 0.9), 0.03, "white_panel")
    S.beam((sx, -6.0, Z + 0.1), (sx, -6.0, Z + 1.0), 0.03, "white_panel")
    S.beam((sx, -2.2, DECK - 0.2), (sx, -2.2, DECK + 0.9), 0.03, "white_panel")
# doghouse (driller's cabin) on the floor, front left
S.box((-3.4, -1.9), (-1.9, 0.5), (DECK, DECK + 2.5), "white_panel")
S.hexa([(-3.5, -2.0, DECK + 2.5), (-1.8, -2.0, DECK + 2.5), (-1.8, 0.6, DECK + 2.5), (-3.5, 0.6, DECK + 2.5)],
       [(-3.5, -2.0, DECK + 2.7), (-1.8, -2.0, DECK + 2.7), (-1.8, 0.6, DECK + 2.7), (-3.5, 0.6, DECK + 2.7)], "navy")
S.box((-3.1, -2.2), (-1.93, -1.87), (DECK + 1.2, DECK + 2.1), "glass")
S.box((-1.93, -1.87), (-1.6, 0.2), (DECK + 1.2, DECK + 2.1), "glass")
# rotary table, kelly, BOP stack below the floor
S.cyl((cx0, cy0, 0), "Z", 0.75, DECK, DECK + 0.45, "dark_grey", segs=20)
S.cyl((cx0, cy0, 0), "Z", 0.45, Z + 0.1, DECK - 0.3, "steel", segs=16)
S.cyl((cx0, cy0, 0), "Z", 0.62, Z + 0.4, Z + 1.3, "rig_red", segs=16)
S.cyl((cx0, cy0, 0), "Z", 0.62, Z + 1.7, Z + 2.5, "rig_red", segs=16)
S.cyl((cx0, cy0, 0), "Z", 0.12, DECK + 0.45, DECK + 11.0, "pipe", segs=10)                   # kelly + drill string
objs.append(S.finish("Rig_Substructure"))

# ----------------------------------------------------------------------------- derrick (lattice)
D = Builder()
legs = [(-1, -1), (1, -1), (1, 1), (-1, 1)]


def half(t):
    return HB + (HT - HB) * t


def leg(k, t):
    sx, sy = legs[k]
    h = half(t)
    return Vector((cx0 + sx * h, cy0 + sy * h, DECK + MAST_H * t))


for k in range(4):
    D.beam(leg(k, 0.0), leg(k, 1.0), 0.17, "rig_red")
levels = [i / SECTIONS for i in range(SECTIONS + 1)]
for t0, t1 in zip(levels[:-1], levels[1:]):
    for k in range(4):
        k2 = (k + 1) % 4
        D.beam(leg(k, t1), leg(k2, t1), 0.07, "rig_red")                  # horizontal ring
        D.beam(leg(k, t0), leg(k2, t1), 0.05, "steel")                    # X-bracing, both diagonals
        D.beam(leg(k2, t0), leg(k, t1), 0.05, "steel")
for k in range(4):
    D.beam(leg(k, 0.0), leg((k + 1) % 4, 0.0), 0.08, "rig_red")
ztop = DECK + MAST_H
# racking board (monkey board) at 62 %
zr = DECK + MAST_H * 0.62
hr = half(0.62)
D.box((cx0 - hr - 0.25, cx0 + hr + 0.25), (cy0 - hr - 0.25, cy0 + hr + 0.25), (zr, zr + 0.1), "navy")
for i in range(9):
    x = cx0 - hr + i * hr / 4.0
    D.box((x - 0.03, x + 0.03), (cy0 + hr + 0.25, cy0 + hr + 1.1), (zr, zr + 0.08), "steel")   # fingers
# crown block platform with sheaves and beacon
ht = half(1.0)
D.box((cx0 - ht - 0.5, cx0 + ht + 0.5), (cy0 - ht - 0.5, cy0 + ht + 0.5), (ztop, ztop + 0.18), "navy")
D.box((cx0 - 0.9, cx0 + 0.9), (cy0 - 0.6, cy0 + 0.6), (ztop + 0.18, ztop + 1.3), "rig_red")
for k, sx in enumerate((-0.5, 0.0, 0.5)):   # overlapping sheaves: each a little narrower, so their sides never share a plane
    D.cyl((sx + cx0, cy0, ztop + 1.0), "Y", 0.34, -0.7 + 0.03 * k, 0.7 - 0.03 * k, "dark_grey", segs=16)
for sx in (-0.9, 0.9):
    D.box((cx0 + sx - 0.04, cx0 + sx + 0.04), (cy0 - 0.5, cy0 + 0.5), (ztop + 1.3, ztop + 1.45), "steel")
D.cyl((cx0, cy0, 0), "Z", 0.05, ztop + 1.3, ztop + 2.4, "steel", segs=6)
D.cyl((cx0, cy0, 0), "Z", 0.16, ztop + 2.4, ztop + 2.65, "beacon", segs=12)
# traveling block + hook hanging in the derrick
zt = DECK + 15.0
D.box((cx0 - 0.5, cx0 + 0.5), (cy0 - 0.35, cy0 + 0.35), (zt, zt + 1.4), "navy")
D.cyl((cx0, cy0, 0), "Z", 0.04, zt + 1.4, ztop + 1.0, "dark_grey", segs=6)                  # drill line
D.beam((cx0 - 0.3, cy0 + 0.5, zt + 1.4), (cx0 - 0.3, cy0 + 0.5, ztop + 1.0), 0.03, "dark_grey")
D.beam((cx0 + 0.3, cy0 + 0.5, zt + 1.4), (cx0 + 0.3, cy0 + 0.5, ztop + 1.0), 0.03, "dark_grey")
# derrick ladder rungs on the back face (from 0.5 m: the side rails start on the deck)
for i in range(1, int(MAST_H / 0.5)):
    t = (i * 0.5) / MAST_H
    h = half(t) + 0.2
    D.box((cx0 - 0.3, cx0 + 0.3), (cy0 + h, cy0 + h + 0.03), (DECK + t * MAST_H, DECK + t * MAST_H + 0.03), "steel")
for sx in (-0.3, 0.3):  # ladder side rails
    D.beam((cx0 + sx, cy0 + half(0.0) + 0.2, DECK), (cx0 + sx, cy0 + half(1.0) + 0.2, ztop), 0.02, "steel")
objs.append(D.finish("Rig_Derrick"))

# ----------------------------------------------------------------------------- ground equipment
E = Builder()
# engine house (+X front) with 2 exhaust stacks
E.box((2.6, 4.8), (-6.6, -2.8), (Z, Z + 3.0), "white_panel")
E.hexa([(2.5, -6.7, Z + 3.0), (4.9, -6.7, Z + 3.0), (4.9, -2.7, Z + 3.0), (2.5, -2.7, Z + 3.0)],
       [(2.5, -6.7, Z + 3.25), (4.9, -6.7, Z + 3.25), (4.9, -2.7, Z + 3.25), (2.5, -2.7, Z + 3.25)], "navy")
for i in range(4):  # louvres on the -X face
    y = -6.0 + i * 0.9
    E.box((2.55, 2.62), (y, y + 0.6), (Z + 0.8, Z + 2.2), "dark_grey")
STACKS = [(3.2, -3.8), (4.2, -3.8)]
for sx, sy in STACKS:
    E.cyl((sx, sy, 0), "Z", 0.17, Z + 3.25, Z + 5.4, "dark_grey", segs=10)
    E.cyl((sx, sy, 0), "Z", 0.24, Z + 5.4, Z + 5.5, "steel", segs=10)
# mud pump house (-X front)
E.box((-4.8, -2.6), (-6.6, -3.2), (Z, Z + 2.6), "white_panel")
E.hexa([(-4.9, -6.7, Z + 2.6), (-2.5, -6.7, Z + 2.6), (-2.5, -3.1, Z + 2.6), (-4.9, -3.1, Z + 2.6)],
       [(-4.9, -6.7, Z + 2.85), (-2.5, -6.7, Z + 2.85), (-2.5, -3.1, Z + 2.85), (-4.9, -3.1, Z + 2.85)], "navy")
E.box((-4.4, -3.0), (-6.63, -6.57), (Z + 0.1, Z + 2.0), "dark_grey")  # door
# pipe rack in front of the ramp: two stacked rows of drill pipe
for row, z in enumerate((Z + 0.45, Z + 0.45 + 0.2)):
    for i in range(6 - row):
        x = -2.3 + i * 0.28 + row * 0.14
        E.cyl((x, -4.4, z), "Y", 0.13, -2.0, 2.0, "pipe", segs=10)
for y in (-6.2, -4.5, -2.7):
    E.box((-2.5, -0.8), (y - 0.1, y + 0.1), (Z, Z + 0.35), "steel")
# mud tanks along the back (+Y)
for k, (x0, x1) in enumerate([(-4.7, -1.7), (-1.5, 1.5), (1.7, 4.7)]):
    E.box((x0, x1), (5.8, 7.2), (Z, Z + 2.2), "tank_blue")
    E.box((x0 - 0.05, x1 + 0.05), (5.75, 7.25), (Z + 2.2, Z + 2.28), "steel")
    for i in range(1, 4):
        E.box((x0 + i * (x1 - x0) / 4 - 0.04, x0 + i * (x1 - x0) / 4 + 0.04), (5.78, 5.8), (Z, Z + 2.2), "steel")  # ribs
    E.cyl(((x0 + x1) / 2, 6.5, 0), "Z", 0.25, Z + 2.28, Z + 2.9, "dark_grey", segs=10)                         # agitator motor
E.box((-4.7, 4.7), (5.7, 5.8), (Z + 1.0, Z + 1.15), "pipe")   # mud line along the tanks
# fuel tank (+X, horizontal)
E.lathe([(0.0, -1.8), (0.7, -1.8), (0.8, -1.5), (0.8, 1.5), (0.7, 1.8), (0.0, 1.8)], (4.0, 2.2, Z + 0.9), "Y", "tank_blue", segs=20)
for y in (-1.0, 1.0):
    E.box((3.3, 4.7), (2.2 + y - 0.1, 2.2 + y + 0.1), (Z, Z + 0.3), "steel")
# crane on the -X side
CR = (-4.1, 3.2)
E.cyl((CR[0], CR[1], 0), "Z", 0.45, Z, Z + 1.4, "steel", segs=12)
E.box((CR[0] - 0.5, CR[0] + 0.5), (CR[1] - 0.5, CR[1] + 0.5), (Z + 1.4, Z + 2.2), "navy")
E.beam((CR[0], CR[1], Z + 2.0), (CR[0], CR[1] - 4.5, Z + 7.0), 0.12, "rig_red")
E.beam((CR[0], CR[1] - 4.5, Z + 7.0), (CR[0], CR[1] - 4.5, Z + 5.0), 0.015, "dark_grey")
E.box((CR[0] - 0.12, CR[0] + 0.12), (CR[1] - 4.62, CR[1] - 4.38), (Z + 4.7, Z + 5.0), "steel")
objs.append(E.finish("Rig_Equipment"))

# ----------------------------------------------------------------------------- smoke empties (exhaust stacks)
for name, (sx, sy) in zip(("Smoke_Exhaust_A", "Smoke_Exhaust_B"), STACKS):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "SINGLE_ARROW"
    e.empty_display_size = 0.8
    e.location = (sx, sy, Z + 5.55)
    e["emitter"] = "smoke"
    e["radius"], e["rate"], e["speed"], e["life"], e["grow"], e["color"] = 0.12, 5.0, 1.6, 3.5, 3.0, "#3b3b3f"
    collection.objects.link(e)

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
      "MAX", tuple(round(v, 3) for v in mx), "TRIS", tris)

ROOT.mkdir(parents=True, exist_ok=True)
blend_path = ROOT / f"{SLUG}.blend"
glb_path = ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_apply=True, export_yup=True,
                          export_extras=True)
print("WROTE", blend_path, glb_path)
