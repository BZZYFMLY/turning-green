"""
scrubbers: two vertical wet flue-gas scrubber towers on a 5 x 10 m concrete foundation.
Each tower: cylindrical absorber shell with stiffening rings, conical top + exhaust stack,
sump skirt, caged ladder, service platform with railing. A shared gas header pipe with branch
pipes links the towers; a pump skid with two pumps stands on the +X side.

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/scrubbers/scripts/scrubbers.py

Outputs (model folder = parent of this script's folder):
    assets/models/scrubbers/scrubbers.blend
    assets/models/scrubbers/scrubbers.glb

Conventions: 1 BU = 1 m, Z up, ground z = 0, origin at the centre of the 5 (X) x 10 (Y) m foundation.
Static model (no armature / animation). Front = -Y (glTF +Z after export).
"""
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"d:/Development/turning-green/assets/models/scrubbers")
SLUG = "scrubbers"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

FOUND_X, FOUND_Y, FOUND_H = 5.0, 10.0, 0.4
TOWER_R = 1.6
TOWER_X = -0.2
TOWER_Y = (-2.6, 2.6)
ZB = FOUND_H + 0.25      # tower base (on the plinth)
Z_SHELL = 9.0
Z_CONE = 11.0
Z_TOP = 13.6
STUB_Z = 3.0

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


make_mat("concrete", (0.42, 0.42, 0.40), 0.0, 0.92)
make_mat("shell_grey", (0.62, 0.66, 0.68), 0.15, 0.55)
make_mat("steel", (0.55, 0.57, 0.60), 0.8, 0.4)
make_mat("dark_grey", (0.06, 0.065, 0.07), 0.3, 0.55)
make_mat("safety_yellow", (0.85, 0.65, 0.05), 0.0, 0.5)
make_mat("pipe_blue", (0.10, 0.28, 0.55), 0.2, 0.45)
make_mat("pump_red", (0.65, 0.07, 0.05), 0.2, 0.45)

collection = bpy.data.collections.new("Scrubbers")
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

    def box(self, xr, yr, zr, mat):
        (x0, x1), (y0, y1), (z0, z1) = xr, yr, zr
        v = [self.bm.verts.new(p) for p in [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
                                           (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]]
        idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        self._finish_shell([self.bm.faces.new([v[i] for i in q]) for q in idx], mat, False)

    def lathe(self, profile, center, axis, mat, segs=32, smooth=True):
        """profile: [(radius, along-axis)], revolved around axis X, Y or Z through center."""
        cx, cy, cz = center

        def pos(r, a, t):
            c, s = math.cos(t), math.sin(t)
            if axis == "Z":
                return (cx + r * c, cy + r * s, cz + a)
            if axis == "Y":
                return (cx + r * c, cy + a, cz + r * s)
            return (cx + a, cy + r * c, cz + r * s)  # X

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
        """solid capped cylinder along `axis` from a0 to a1."""
        self.lathe([(0, a0), (r, a0), (r, a1), (0, a1)], center, axis, mat, segs=segs)

    def band(self, center, r, z0, z1, mat, segs=32, t=0.05):
        """closed thin ring r..r+t (stiffening ring / railing)."""
        r0 = r - 0.02  # inner wall sits slightly inside the host surface (no coplanar faces)
        self.lathe([(r0, z0), (r + t, z0), (r + t, z1), (r0, z1), (r0, z0)], center, "Z", mat, segs=segs, smooth=False)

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

# ----------------------------------------------------------------------------- foundation 5 x 10 m
F = Builder()
F.box((-FOUND_X / 2, FOUND_X / 2), (-FOUND_Y / 2, FOUND_Y / 2), (0.0, FOUND_H), "concrete")
for ty in TOWER_Y:  # tower plinths
    F.cyl((TOWER_X, ty, 0), "Z", TOWER_R + 0.25, FOUND_H - 0.05, ZB, "concrete", segs=32)
F.box((1.75, 2.45), (-1.2, 1.2), (FOUND_H - 0.05, FOUND_H + 0.2), "concrete")  # pump skid plinth
objs.append(F.finish("Scrubber_Foundation"))


# ----------------------------------------------------------------------------- towers
def tower(name, ty, side):
    """side = -1 / +1: the outer Y side that carries the ladder."""
    B = Builder()
    c = (TOWER_X, ty, 0)
    # absorber shell + cone + stack, one smooth lathe
    B.lathe([(0, ZB - 0.05), (TOWER_R, ZB - 0.05), (TOWER_R, Z_SHELL), (0.62, Z_CONE), (0.62, Z_TOP), (0, Z_TOP)],
            c, "Z", "shell_grey", segs=32)
    B.band(c, TOWER_R, ZB - 0.03, ZB + 1.2, "steel", t=0.06)                  # sump skirt (bottom 2 cm above the shell's)
    B.band(c, 0.62, Z_TOP - 0.25, Z_TOP + 0.05, "steel", segs=24, t=0.08)  # stack rim
    for z in (2.5, 4.5, 6.5, 8.5):                                     # stiffening rings
        B.band(c, TOWER_R, z, z + 0.12, "steel", t=0.06)
    B.band(c, TOWER_R, Z_SHELL - 0.1, Z_SHELL + 0.1, "steel", t=0.1)   # shell/cone flange
    # inspection hatch (-X side)
    B.box((TOWER_X - TOWER_R - 0.1, TOWER_X - TOWER_R + 0.05), (ty - 0.35, ty + 0.35), (1.3, 2.1), "dark_grey")
    # caged ladder on the outer Y side
    lx = TOWER_X - 0.3
    ly = ty + side * (TOWER_R + 0.35)
    top = Z_SHELL - 0.7
    for dx in (-0.22, 0.22):
        B.box((lx + dx - 0.02, lx + dx + 0.02), (ly - 0.02, ly + 0.02), (ZB, top), "steel")
    z = ZB + 0.3
    while z < top:
        B.box((lx - 0.22, lx + 0.22), (ly - 0.015, ly + 0.015), (z - 0.015, z + 0.015), "steel")
        z += 0.3
    for z in (ZB + 2.2, ZB + 4.2, ZB + 6.2):  # cage hoops
        B.band((lx, ly, 0), 0.38, z, z + 0.03, "safety_yellow", segs=12, t=0.03)
    # wall brackets: tie the ladder to the shell (shell surface at lx is a bit inside TOWER_R)
    shell_y = ty + side * math.sqrt(TOWER_R ** 2 - (lx - TOWER_X) ** 2)
    y0, y1 = sorted((shell_y - side * 0.05, ly))
    for z in (ZB + 1.0, ZB + 4.0, ZB + 7.0):
        B.box((lx - 0.2, lx + 0.2), (y0, y1), (z, z + 0.05), "steel")
    # service platform ring + railing
    zp = Z_SHELL - 0.6
    B.lathe([(TOWER_R, zp), (TOWER_R + 0.65, zp), (TOWER_R + 0.65, zp + 0.06), (TOWER_R, zp + 0.06), (TOWER_R, zp)],
            c, "Z", "steel", segs=32, smooth=False)
    B.band(c, TOWER_R + 0.59, zp + 1.06, zp + 1.1, "safety_yellow", t=0.03)
    B.band(c, TOWER_R + 0.59, zp + 0.56, zp + 0.6, "safety_yellow", t=0.03)
    for i in range(16):
        a = 2 * math.pi * i / 16
        px, py = TOWER_X + (TOWER_R + 0.605) * math.cos(a), ty + (TOWER_R + 0.605) * math.sin(a)
        B.box((px - 0.02, px + 0.02), (py - 0.02, py + 0.02), (zp + 0.06, zp + 1.08), "safety_yellow")  # ends inside the rail
    # gas inlet stub (+X side) with flange
    xs = TOWER_X + TOWER_R
    B.cyl((0, ty, STUB_Z), "X", 0.38, xs - 0.1, xs + 0.5, "pipe_blue")
    B.cyl((0, ty, STUB_Z), "X", 0.5, xs + 0.45, xs + 0.55, "steel")
    return B.finish(name)


objs.append(tower("Scrubber_A", TOWER_Y[0], -1))
objs.append(tower("Scrubber_B", TOWER_Y[1], +1))

# ----------------------------------------------------------------------------- piping + pump skid
P = Builder()
XS = TOWER_X + TOWER_R          # tower +X surface (1.2)
HX = XS + 0.7                   # header axis x (2.1)
# gas header along Y at the stub height, branches back to the stub flanges
P.cyl((HX, 0, STUB_Z), "Y", 0.38, TOWER_Y[0] - 0.38, TOWER_Y[1] + 0.38, "pipe_blue")
for ty in TOWER_Y:
    P.cyl((0, ty, STUB_Z), "X", 0.38, XS + 0.55, HX, "pipe_blue")
for y in (-3.5, 0.0, 3.5):  # header supports
    P.box((HX - 0.1, HX + 0.1), (y - 0.1, y + 0.1), (FOUND_H, STUB_Z - 0.38), "steel")
# recirculation pipes: sump -> spray level
for ty in TOWER_Y:
    px, py = XS + 0.3, ty + 0.9
    P.cyl((px, py, 0), "Z", 0.12, FOUND_H + 0.7, 7.0, "steel", segs=10)
    shell_x = TOWER_X + math.sqrt(TOWER_R ** 2 - 0.9 ** 2)
    for z in (7.0, FOUND_H + 0.7):
        P.cyl((0, py, z), "X", 0.12, shell_x - 0.05, px, "steel", segs=10)
# pump skid: frame, two pumps (motor + casing), discharge risers
P.box((1.8, 2.4), (-1.15, 1.15), (FOUND_H + 0.2, FOUND_H + 0.3), "dark_grey")
for py in (-0.55, 0.55):
    zc = FOUND_H + 0.55
    P.cyl((0, py, zc), "X", 0.22, 1.85, 2.15, "pump_red", segs=16)       # motor
    P.cyl((0, py, zc), "X", 0.3, 2.15, 2.3, "steel", segs=16)           # casing
    P.box((1.85, 2.35), (py - 0.2, py + 0.2), (FOUND_H + 0.3, FOUND_H + 0.35), "steel")
    P.cyl((2.1, py, 0), "Z", 0.07, FOUND_H + 0.35, FOUND_H + 1.4, "pipe_blue", segs=10)
objs.append(P.finish("Scrubber_Piping"))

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
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_apply=True, export_yup=True)
print("WROTE", blend_path, glb_path)
