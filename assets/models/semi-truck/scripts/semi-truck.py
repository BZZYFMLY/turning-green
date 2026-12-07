"""
semi-truck: cab-over articulated lorry (tractor unit + semi-trailer), ~17.5 m long, 2.55 m wide, 4.0 m high.

VARIANT = "box"       -> blue tractor + white box-van trailer with a blue stripe          (model `semi-truck`)
VARIANT = "container" -> red tractor + flat-bed trailer carrying a teal 40 ft container   (model `semi-truck-container`)
The two models share this generator; each model folder holds its own copy of the script with VARIANT / SLUG set.

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/semi-truck/scripts/semi-truck.py

Outputs (model folder = parent of this script's folder):
    assets/models/<slug>/<slug>.blend
    assets/models/<slug>/<slug>.glb

Conventions: 1 BU = 1 m, Z up, front of the truck faces -Y, origin at ground level on the centre line,
y = 0 halfway along the 17.5 m (front bumper y = -8.75, trailer rear y = +8.75). Same conventions as `tanker-truck`:
root empty "SemiTruck", meshes SemiTruck_Tractor / SemiTruck_Trailer and 22 Wheel_* objects (origin at the wheel
centre so the game can spin them around local X: 2 steer, 8 drive (2 axles, dual), 12 trailer (3 axles, dual)).
Smoke_Exhaust empty (glTF extras) on top of the exhaust stack, like the tanker truck.
The scene is reset (factory empty) before building, so only run this in a background session.
"""
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

VARIANT = "box"
SLUG = "semi-truck"
try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"d:/Development/turning-green/assets/models") / SLUG

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

# ----------------------------------------------------------------------------- key dimensions
Y_FRONT, Y_REAR = -8.75, 8.75
FRONT_AX = -7.45
DRIVE_AX = (-3.4, -2.05)
TRAILER_AX = (5.1, 6.4, 7.7)
FIFTH_Y = -2.7
WHEEL_R = 0.52
DUAL_X = (0.78, 1.08)                  # |x| of the inner / outer dual wheel centres
CAB_Y0, CAB_Y1 = -8.6, -5.9
EXH_X, EXH_Y = 1.12, -5.76             # exhaust stack axis

COLORS = {
    "box": {"paint": (0.15, 0.34, 0.62), "body": (0.88, 0.89, 0.90), "stripe": (0.15, 0.34, 0.62)},
    "container": {"paint": (0.70, 0.12, 0.10), "body": (0.10, 0.45, 0.48), "stripe": (0.92, 0.92, 0.90)},
}[VARIANT]

MATS = {}


def make_mat(name, color, metal=0.0, rough=0.5):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*color, 1.0)   # viewport / review-render colour
    MATS[name] = m


make_mat("paint", COLORS["paint"], 0.2, 0.45)
make_mat("body", COLORS["body"], 0.1, 0.6)
make_mat("stripe", COLORS["stripe"], 0.1, 0.55)
make_mat("steel", (0.30, 0.31, 0.33), 0.7, 0.45)
make_mat("chrome", (0.75, 0.77, 0.80), 0.9, 0.2)
make_mat("dark", (0.04, 0.04, 0.045), 0.2, 0.7)
make_mat("glass", (0.20, 0.30, 0.38), 0.0, 0.1)
make_mat("tire", (0.03, 0.03, 0.035), 0.0, 0.9)
make_mat("rim", (0.62, 0.64, 0.66), 0.8, 0.4)
make_mat("lamp", (1.0, 0.92, 0.65), 0.0, 0.3)
make_mat("red_light", (0.85, 0.05, 0.04), 0.0, 0.35)
make_mat("amber", (0.95, 0.55, 0.05), 0.0, 0.35)
make_mat("yellow", (0.90, 0.72, 0.10), 0.0, 0.5)
make_mat("floor", (0.45, 0.33, 0.20), 0.0, 0.85)

collection = bpy.data.collections.new("SemiTruck")
scene.collection.children.link(collection)


def add_uv(me):
    """Box-projected UVs (flat-colour materials)."""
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


class Builder:
    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def mi(self, name):
        if name not in self.mats:
            self.mats.append(name)
        return self.mats.index(name)

    def _shell(self, faces, mat, smooth=False):
        mi = self.mi(mat)
        for f in faces:
            f.material_index = mi
            f.smooth = smooth
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)

    def hexa(self, bot, top, mat):
        v = [self.bm.verts.new(p) for p in list(bot) + list(top)]
        idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        self._shell([self.bm.faces.new([v[i] for i in q]) for q in idx], mat)

    def box(self, xr, yr, zr, mat):
        (x0, x1), (y0, y1), (z0, z1) = xr, yr, zr
        self.hexa([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)],
                  [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], mat)

    def wedge(self, xr, yr, z0, z_front, z_back, mat):
        """Box whose top rises from z_front (at y0) to z_back (at y1)."""
        (x0, x1), (y0, y1) = xr, yr
        self.hexa([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)],
                  [(x0, y0, z_front), (x1, y0, z_front), (x1, y1, z_back), (x0, y1, z_back)], mat)

    def lathe(self, profile, center, axis, mat, segs=16, smooth=False, closed=False):
        """profile [(radius, along-axis)] revolved around X, Y or Z through center (closed: ring profile)."""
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
        pairs = list(zip(rings[:-1], rings[1:]))
        if closed:
            pairs.append((rings[-1], rings[0]))
        for A, B in pairs:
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
        self._shell(faces, mat, smooth)

    def cyl(self, center, axis, r, a0, a1, mat, segs=12):
        self.lathe([(0, a0), (r, a0), (r, a1), (0, a1)], center, axis, mat, segs=segs)

    def finish(self, name, location=(0, 0, 0)):
        bmesh.ops.triangulate(self.bm, faces=[f for f in self.bm.faces if len(f.verts) > 4])
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(MATS[m])
        add_uv(me)
        ob = bpy.data.objects.new(name, me)
        ob.location = location
        collection.objects.link(ob)
        return ob


root = bpy.data.objects.new("SemiTruck", None)
root.empty_display_type = "PLAIN_AXES"
collection.objects.link(root)
objs = []

# ----------------------------------------------------------------------------- tractor unit
T = Builder()
# frame rails + cross members
for sx in (-1, 1):
    T.box((sx * 0.5 - 0.06, sx * 0.5 + 0.06), (-8.6, -1.0), (0.75, 1.1), "steel")
for y in (-8.0, -6.5, -4.9, -1.8):
    T.box((-0.5, 0.5), (y - 0.06, y + 0.06), (0.80, 0.95), "steel")
# axles, differentials, springs
for ay, drive in [(FRONT_AX, False), (DRIVE_AX[0], True), (DRIVE_AX[1], True)]:
    T.cyl((0, ay, WHEEL_R), "X", 0.08, -1.02, 1.02, "steel", segs=10)
    if drive:
        T.cyl((0, ay, WHEEL_R), "X", 0.2, -0.22, 0.22, "steel", segs=14)
    for sx in (-1, 1):
        T.box((sx * 0.55 - 0.1, sx * 0.55 + 0.1), (ay - 0.07, ay + 0.07), (WHEEL_R, 0.78), "steel")
# fifth-wheel plate
T.box((-0.55, 0.55), (FIFTH_Y - 0.65, FIFTH_Y + 0.65), (1.1, 1.2), "steel")
T.box((-0.1, 0.1), (FIFTH_Y - 0.5, FIFTH_Y + 0.1), (1.2, 1.205), "dark")
# cab-over cab on two mounts
for sx in (-1, 1):
    T.box((sx * 0.5 - 0.08, sx * 0.5 + 0.08), (-8.1, -6.4), (1.05, 1.4), "steel")
T.box((-1.25, 1.25), (CAB_Y0, CAB_Y1), (1.35, 3.4), "paint")                         # cab body
T.box((-1.2, 1.2), (CAB_Y0 + 0.1, CAB_Y1), (3.4, 3.55), "paint")                    # roof
T.wedge((-1.15, 1.15), (-7.5, CAB_Y1 - 0.0), 3.55, 3.57, 4.0, "paint")             # roof air deflector (2 cm front lip: no flat face)
T.box((-1.1, 1.1), (CAB_Y0 - 0.04, CAB_Y0 + 0.02), (2.0, 3.2), "glass")             # windscreen
T.box((-0.8, 0.8), (CAB_Y0 - 0.04, CAB_Y0 + 0.02), (1.45, 1.95), "dark")            # grille
for z in (1.55, 1.72, 1.89):
    T.box((-0.75, 0.75), (CAB_Y0 - 0.07, CAB_Y0 - 0.03), (z, z + 0.05), "chrome")
for sx in (-1, 1):
    T.box((sx * 1.0 - 0.15, sx * 1.0 + 0.15), (CAB_Y0 - 0.05, CAB_Y0 + 0.02), (1.5, 1.8), "lamp")   # headlights
    T.box((sx * 1.0 - 0.12, sx * 1.0 + 0.12), (CAB_Y0 - 0.05, CAB_Y0 + 0.02), (1.88, 1.96), "amber")  # indicators
    T.box((sx * 1.25 - 0.02, sx * 1.25 + 0.02), (-8.2, -6.4), (2.1, 3.1), "glass")          # side windows
    T.box((sx * 1.25 - 0.03, sx * 1.25 + 0.03), (-6.95, -6.9), (1.5, 3.0), "dark")          # door seam
    T.box((sx * 1.25 - 0.06, sx * 1.25 + 0.06), (-6.5, -6.3), (2.0, 2.06), "chrome")        # door handle
    # steps + brackets (behind the steer wheel)
    T.box((sx * 1.28 - 0.14, sx * 1.28 + 0.14), (-6.8, -6.1), (0.62, 0.72), "steel")
    T.box((sx * 1.28 - 0.14, sx * 1.28 + 0.14), (-6.8, -6.1), (0.98, 1.08), "steel")
    T.box((sx * 1.22 - 0.05, sx * 1.22 + 0.05), (-6.5, -6.4), (0.63, 1.4), "steel")   # bracket (bottom off the step's)
    # mirrors
    T.box((sx * 1.4 - 0.2, sx * 1.4 + 0.2), (-8.45, -8.38), (2.7, 2.76), "steel")
    T.box((sx * 1.58 - 0.04, sx * 1.58 + 0.04), (-8.5, -8.3), (2.2, 3.0), "dark")
    # steer-wheel arch blocks above the wheels
    T.box((sx * 1.05 - 0.27, sx * 1.05 + 0.27), (-8.0, -6.9), (1.08, 1.4), "dark")
    # fenders over the drive axles + mud flaps
    T.box((sx * 0.875 - 0.425, sx * 0.875 + 0.425), (-4.4, -1.3), (1.12, 1.2), "dark")
    T.box((sx * 1.0 - 0.3, sx * 1.0 + 0.3), (-1.4, -1.34), (0.25, 1.18), "dark")
# bumper
T.box((-1.25, 1.25), (Y_FRONT, CAB_Y0 + 0.05), (0.78, 1.2), "steel")
T.box((-1.2, 1.2), (Y_FRONT - 0.01, Y_FRONT + 0.05), (0.9, 1.0), "yellow")   # stands 1 cm proud of the bumper
# fuel tank (right), battery box (left), exhaust stack
T.cyl((1.0, -5.0, 0.85), "Y", 0.4, -0.65, 0.65, "chrome", segs=14)
T.box((0.5, 1.0), (-5.1, -4.9), (0.75, 0.95), "steel")
T.box((-1.0, -0.5), (-5.5, -4.8), (0.5, 1.0), "dark")
T.box((EXH_X - 0.07, EXH_X + 0.07), (-5.88, -5.68), (0.95, 1.1), "steel")
T.box((0.5, EXH_X), (-5.85, -5.67), (0.96, 1.08), "steel")
T.cyl((EXH_X, EXH_Y, 0), "Z", 0.09, 1.0, 3.7, "chrome", segs=10)
T.cyl((EXH_X, EXH_Y, 0), "Z", 0.13, 3.55, 3.68, "steel", segs=10)
T.box((EXH_X - 0.15, EXH_X + 0.15), (-5.92, -5.88), (1.6, 1.7), "steel")
T.box((EXH_X - 0.15, EXH_X + 0.15), (-5.92, -5.88), (2.8, 2.9), "steel")
# air line / chassis details
T.cyl((0, -1.35, 1.0), "X", 0.05, -0.45, 0.45, "dark", segs=8)
tractor = T.finish("SemiTruck_Tractor")
objs.append(tractor)

# ----------------------------------------------------------------------------- trailer
R = Builder()
TY0 = -3.9
# kingpin plate, main beams, floor
R.box((-0.6, 0.6), (TY0 + 0.05, FIFTH_Y + 0.9), (1.14, 1.22), "steel")   # kingpin plate just under the floor
for sx in (-1, 1):
    R.box((sx * 0.55 - 0.08, sx * 0.55 + 0.08), (-3.4, 8.6), (0.95, 1.16), "steel")
for y in (-2.2, 0.5, 3.2, 5.9, 8.3):
    R.box((-0.55, 0.55), (y - 0.05, y + 0.05), (1.0, 1.1), "steel")
R.box((-1.27, 1.27), (TY0, Y_REAR), (1.15, 1.3 if VARIANT == "container" else 1.25), "floor" if VARIANT == "box" else "steel")
# landing gear (retracted) with cross brace and crank
for sx in (-1, 1):
    R.box((sx * 1.0 - 0.07, sx * 1.0 + 0.07), (-1.27, -1.13), (0.3, 1.16), "steel")
    R.box((sx * 1.0 - 0.14, sx * 1.0 + 0.14), (-1.39, -1.0), (0.26, 0.32), "steel")   # foot (off the tractor's mud flap)
R.box((-1.0, 1.0), (-1.23, -1.17), (0.7, 0.76), "steel")
R.cyl((1.0, -1.2, 0.9), "X", 0.03, 0.0, 0.45, "steel", segs=6)
# axles, hangers, mud flaps, under-run bar, side skirts
for ay in TRAILER_AX:
    R.cyl((0, ay, WHEEL_R), "X", 0.08, -1.02, 1.02, "steel", segs=10)
    for sx in (-1, 1):
        R.box((sx * 0.55 - 0.1, sx * 0.55 + 0.1), (ay - 0.06, ay + 0.06), (WHEEL_R, 0.98), "steel")
for sx in (-1, 1):
    R.box((sx * 1.0 - 0.28, sx * 1.0 + 0.28), (8.25, 8.3), (0.3, 1.18), "dark")
    R.box((sx * 1.05 - 0.045, sx * 1.05 + 0.045), (8.35, 8.45), (0.51, 1.2), "steel")
    R.box((sx * 1.24 - 0.02, sx * 1.24 + 0.02), (-0.8, 4.2), (0.55, 1.16), "dark")           # aero skirt
R.box((-1.1, 1.1), (8.3, 8.5), (0.5, 0.68), "steel")
for z, mat in ((0.6, "red_light"),):
    R.box((-1.12, -0.7), (8.28, 8.52), (0.52, 0.66), mat)   # lamps stand proud of the under-run bar
    R.box((0.7, 1.12), (8.28, 8.52), (0.52, 0.66), mat)
if VARIANT == "box":
    # --- box-van body
    R.box((-1.27, 1.27), (TY0, Y_REAR), (1.25, 3.95), "body")
    R.box((-1.29, 1.29), (TY0 - 0.02, Y_REAR + 0.02), (3.95, 4.02), "steel")                 # roof frame
    for sx in (-1, 1):
        R.box((sx * 1.27 - 0.005, sx * 1.27 + 0.015), (-3.5, 8.4), (2.35, 3.05), "stripe")   # blue side band
        for i in range(12):
            y = -3.5 + i * 1.0 + 0.5
            R.box((sx * 1.27 - 0.01, sx * 1.27 + 0.04), (y - 0.04, y + 0.04), (1.35, 3.9), "steel")
    for z in (1.55, 3.7):
        for sx in (-1, 1):
            R.box((sx * 1.27 - 0.012, sx * 1.27 + 0.045), (TY0 + 0.1, Y_REAR - 0.1), (z, z + 0.05), "steel")   # proud of the ribs
    # front wall (cab side) + rear doors
    R.box((-1.2, 1.2), (TY0 - 0.04, TY0 + 0.01), (1.4, 3.9), "stripe")
    # rear details: each starts at its own depth inside the body, so their hidden back faces never share a plane
    R.box((-0.02, 0.02), (Y_REAR - 0.012, Y_REAR + 0.04), (1.35, 3.9), "dark")                # door seam
    for x in (-1.0, -0.5, 0.5, 1.0):
        R.box((x - 0.03, x + 0.03), (Y_REAR - 0.014, Y_REAR + 0.06), (1.4, 3.9), "steel")    # locking bars
    for x in (-0.55, 0.55):
        R.box((x - 0.06, x + 0.06), (Y_REAR + 0.02, Y_REAR + 0.1), (2.3, 2.5), "chrome")      # handles
    R.box((-0.9, 0.9), (Y_REAR - 0.016, Y_REAR + 0.02), (3.1, 3.6), "stripe")                # rear logo plate
    for sx in (-1, 1):
        R.box((sx * 1.1 - 0.11, sx * 1.1 + 0.11), (Y_REAR - 0.018, Y_REAR + 0.07), (1.3, 1.65), "red_light")
        R.box((sx * 1.1 - 0.11, sx * 1.1 + 0.11), (Y_REAR - 0.02, Y_REAR + 0.07), (3.7, 3.85), "amber")
else:
    # --- 40 ft container on a flat-bed
    CY0, CY1 = -3.55, 8.65
    R.box((-1.22, 1.22), (CY0, CY1), (1.3, 3.9), "body")
    for sx in (-1, 1):                                                    # corrugation ribs
        n = int((CY1 - CY0 - 0.5) / 0.4)
        for i in range(n):
            y = CY0 + 0.35 + i * 0.4
            R.box((sx * 1.22 - 0.01, sx * 1.22 + 0.04), (y - 0.08, y + 0.08), (1.45, 3.75), "body")
        R.box((sx * 1.22 - 0.01, sx * 1.22 + 0.05), (CY0 + 1.0, CY0 + 4.2), (2.9, 3.4), "stripe")   # white logo band
    for sx in (-1, 1):                                                    # corner posts + top / bottom rails
        for y in (CY0 + 0.07, CY1 - 0.07):
            R.box((sx * 1.19 - 0.08, sx * 1.19 + 0.08), (y - 0.08, y + 0.08), (1.3, 3.9), "steel")
        R.box((sx * 1.22 - 0.02, sx * 1.22 + 0.06), (CY0, CY1), (3.84, 3.9), "steel")
        R.box((sx * 1.22 - 0.02, sx * 1.22 + 0.06), (CY0, CY1), (1.3, 1.36), "steel")
        for y in (CY0 + 0.15, CY1 - 0.15):
            R.box((sx * 1.05 - 0.1, sx * 1.05 + 0.1), (y - 0.1, y + 0.1), (1.22, 1.3), "dark")   # twist locks
    R.box((-1.22, 1.22), (CY0 - 0.04, CY0 + 0.01), (1.35, 3.85), "stripe")                       # front end
    R.box((-1.2, 1.2), (CY0 - 0.06, CY0 - 0.02), (3.3, 3.8), "steel")
    for x in (-0.75, -0.25, 0.25, 0.75):                                                          # door locking bars
        R.box((x - 0.04, x + 0.04), (CY1 - 0.01, CY1 + 0.07), (1.4, 3.8), "steel")
        R.box((x - 0.08, x + 0.08), (CY1 + 0.03, CY1 + 0.09), (2.0, 2.1), "chrome")
    R.box((-0.02, 0.02), (CY1 - 0.01, CY1 + 0.03), (1.35, 3.85), "dark")
    for sx in (-1, 1):
        R.box((sx * 1.1 - 0.1, sx * 1.1 + 0.1), (Y_REAR - 0.11, Y_REAR - 0.04), (1.18, 1.28), "red_light")
for sx in (-1, 1):                                                       # side marker lights
    for y in (-2.0, 1.5, 5.0):
        R.box((sx * 1.27 - 0.01, sx * 1.27 + 0.05), (y - 0.1, y + 0.1), (1.18, 1.24), "amber")   # below the floor top
trailer = R.finish("SemiTruck_Trailer")
objs.append(trailer)

# ----------------------------------------------------------------------------- wheels (origin at the wheel centre)
tire = bpy.data.meshes.new("SemiWheel")
W = Builder()
w = 0.15
W.lathe([(0.28, -w), (0.45, -w), (0.52, -w + 0.05), (0.52, w - 0.05), (0.45, w), (0.28, w)], (0, 0, 0), "X", "tire",
        segs=24, closed=True)
W.lathe([(0, -0.16), (0.31, -0.16), (0.31, 0.16), (0, 0.16)], (0, 0, 0), "X", "rim", segs=24)
for k in range(8):
    t = 2 * math.pi * k / 8
    W.cyl((0, 0.2 * math.cos(t), 0.2 * math.sin(t)), "X", 0.022, 0.16, 0.2, "chrome", segs=6)
W.cyl((0, 0, 0), "X", 0.1, 0.16, 0.22, "steel", segs=10)
bmesh.ops.triangulate(W.bm, faces=[f for f in W.bm.faces if len(f.verts) > 4])
W.bm.to_mesh(tire)
W.bm.free()
for m in W.mats:
    tire.materials.append(MATS[m])
add_uv(tire)


def wheel(name, x, y):
    o = bpy.data.objects.new(name, tire)
    o.location = (x, y, WHEEL_R)
    collection.objects.link(o)
    objs.append(o)
    return o


for s, sn in ((-1, "L"), (1, "R")):
    wheel(f"Wheel_F_{sn}", s * 1.05, FRONT_AX)
    for i, ay in enumerate(DRIVE_AX, start=1):
        wheel(f"Wheel_D{i}_{sn}_in", s * DUAL_X[0], ay)
        wheel(f"Wheel_D{i}_{sn}_out", s * DUAL_X[1], ay)
    for i, ay in enumerate(TRAILER_AX, start=1):
        wheel(f"Wheel_T{i}_{sn}_in", s * DUAL_X[0], ay)
        wheel(f"Wheel_T{i}_{sn}_out", s * DUAL_X[1], ay)

for o in objs:
    o.parent = root

# exhaust smoke emitter (measured from the stack top)
bpy.context.view_layer.update()
stack_top = max((o.matrix_world @ v.co).z for o in (tractor,) for v in o.data.vertices
                if math.hypot((o.matrix_world @ v.co).x - EXH_X, (o.matrix_world @ v.co).y - EXH_Y) < 0.2)
smoke = bpy.data.objects.new("Smoke_Exhaust", None)
smoke.empty_display_type = "SINGLE_ARROW"
smoke.empty_display_size = 0.3
collection.objects.link(smoke)
smoke.parent = root
smoke.location = (EXH_X, EXH_Y, stack_top + 0.05)
for k, v in {"emitter": "smoke", "rate": 9.0, "radius": 0.1, "speed": 1.5, "life": 2.8, "grow": 8.0,
             "color": "#8a8a90"}.items():
    smoke[k] = v

# ----------------------------------------------------------------------------- summary + save + export
bpy.context.view_layer.update()
mn = Vector((1e9,) * 3)
mx = Vector((-1e9,) * 3)
tris = 0
for ob in objs:
    tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for c in ob.bound_box:
        wv = ob.matrix_world @ Vector(c)
        mn = Vector(map(min, mn, wv))
        mx = Vector(map(max, mx, wv))
print("DIMS", tuple(round(v, 3) for v in (mx - mn)), "MIN", tuple(round(v, 3) for v in mn),
      "MAX", tuple(round(v, 3) for v in mx), "TRIS", tris, "WHEELS", sum(o.name.startswith("Wheel_") for o in objs),
      "SMOKE_Z", round(smoke.location.z, 3))

ROOT.mkdir(parents=True, exist_ok=True)
blend_path = ROOT / f"{SLUG}.blend"
glb_path = ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_apply=True, export_yup=True,
                          export_extras=True)
print("WROTE", blend_path, glb_path)
