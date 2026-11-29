"""
tanker-truck: long-nose ("csoeros") conventional-cab tanker truck, 4x... 3-axle (1 front + tandem rear).

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/tanker-truck/scripts/tanker-truck.py

Outputs (same folder as this script's parent):
    assets/models/tanker-truck/tanker-truck.blend
    assets/models/tanker-truck/tanker-truck.glb

Conventions: 1 BU = 1 m, front of the truck faces -Y (Blender front), origin at ground
level between the wheel tracks, Z up. Overall ~2.5 m wide, ~10.4 m long, ~3.7 m tall.
Objects: TankerTruck_Cab, TankerTruck_Tank, TankerTruck_Chassis and ten Wheel_* objects
(origin at the wheel centre so the game can spin them around local X).
The scene is reset (factory empty) before building, so only run this in a background session.
"""
import math
from pathlib import Path

import bpy
import bmesh

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:  # executed through MCP exec(): fall back to the project path
    ROOT = Path(r"c:/development/turning-green/assets/models/tanker-truck")
SLUG = "tanker-truck"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

# ----------------------------------------------------------------------------- materials
MATS = {}


def make_mat(name, color, metal=0.0, rough=0.5, emit=None, emit_strength=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1.0)
        b.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
            try:
                setattr(m, attr, val)
            except (AttributeError, TypeError):
                pass
    MATS[name] = m
    return m


make_mat("paint_cab", (0.045, 0.30, 0.16), 0.2, 0.40)
make_mat("trim_dark", (0.035, 0.04, 0.04), 0.1, 0.6)
make_mat("tank_steel", (0.78, 0.80, 0.82), 0.7, 0.32)
make_mat("tank_ring", (0.55, 0.57, 0.60), 0.7, 0.40)
make_mat("hazard", (0.90, 0.55, 0.03), 0.1, 0.45)
make_mat("chassis_black", (0.025, 0.025, 0.03), 0.3, 0.6)
make_mat("tire", (0.012, 0.012, 0.014), 0.0, 0.85)
make_mat("rim", (0.60, 0.62, 0.65), 0.8, 0.35)
make_mat("glass", (0.30, 0.50, 0.60), 0.0, 0.05, alpha=0.35)
make_mat("chrome", (0.85, 0.86, 0.88), 1.0, 0.18)
make_mat("light_head", (1.0, 0.95, 0.70), 0.0, 0.2, emit=(1.0, 0.90, 0.55), emit_strength=1.5)
make_mat("light_red", (0.70, 0.03, 0.03), 0.0, 0.3, emit=(0.9, 0.02, 0.02), emit_strength=0.8)
make_mat("light_amber", (1.0, 0.50, 0.03), 0.0, 0.3, emit=(1.0, 0.45, 0.02), emit_strength=0.8)
make_mat("valve_red", (0.65, 0.04, 0.04), 0.3, 0.45)

# ----------------------------------------------------------------------------- geometry builder
collection = bpy.data.collections.new("TankerTruck")
scene.collection.children.link(collection)


class Builder:
    """Accumulates shells into one bmesh; every face carries a material index."""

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
        """8 corners: bot[0..3] and top[0..3], same winding order (a loop around the shape)."""
        v = [self.bm.verts.new(p) for p in list(bot) + list(top)]
        idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        faces = [self.bm.faces.new([v[i] for i in q]) for q in idx]
        self._shell(faces, mat)

    def bounds(self, xr, yr, zr, mat):
        (x0, x1), (y0, y1), (z0, z1) = xr, yr, zr
        bot = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]
        top = [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        self.hexa(bot, top, mat)

    def box(self, c, s, mat):
        self.bounds((c[0] - s[0] / 2, c[0] + s[0] / 2), (c[1] - s[1] / 2, c[1] + s[1] / 2),
                    (c[2] - s[2] / 2, c[2] + s[2] / 2), mat)

    def lathe(self, profile, center, axis, mat, segs=24, closed=False, smooth=True, mat_fn=None):
        """Revolve profile [(radius, along_axis)] around X/Y/Z axis through `center`."""
        cx, cy, cz = center

        def pos(r, a, t):
            c, s = math.cos(t), math.sin(t)
            if axis == "Y":
                return (cx + r * c, cy + a, cz + r * s)
            if axis == "X":
                return (cx + a, cy + r * c, cz + r * s)
            return (cx + r * c, cy + r * s, cz + a)

        rings = []
        for r, a in profile:
            if r < 1e-9:
                rings.append([self.bm.verts.new(pos(0, a, 0))])
            else:
                rings.append([self.bm.verts.new(pos(r, a, 2 * math.pi * i / segs)) for i in range(segs)])
        n = len(profile)
        faces = []
        for k in range(n if closed else n - 1):
            A, Bq = rings[k], rings[(k + 1) % n]
            if len(A) == 1 and len(Bq) == 1:
                continue
            am = (profile[k][1] + profile[(k + 1) % n][1]) / 2
            name = mat_fn(am) if mat_fn else mat
            mi = self.mi(name)
            for i in range(segs):
                j = (i + 1) % segs
                if len(A) == 1:
                    vs = [A[0], Bq[j], Bq[i]]
                elif len(Bq) == 1:
                    vs = [A[i], A[j], Bq[0]]
                else:
                    vs = [A[i], A[j], Bq[j], Bq[i]]
                f = self.bm.faces.new(vs)
                f.material_index = mi
                f.smooth = smooth
                faces.append(f)
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)

    def cyl(self, center, axis, r, a0, a1, mat, segs=16):
        self.lathe([(0, a0), (r, a0), (r, a1), (0, a1)], center, axis, mat, segs=segs)

    def finish(self, name, location=(0, 0, 0)):
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(MATS[m])
        ob = bpy.data.objects.new(name, me)
        ob.location = location
        collection.objects.link(ob)
        return ob


# ----------------------------------------------------------------------------- key dimensions
Y_FRONT_BUMPER = -5.12
Y_REAR = 5.25
FRONT_AXLE = -3.4
REAR_AXLES = (2.8, 4.1)
WHEEL_R = 0.52
TANK_R = 1.10
TANK_Z = 2.45
TANK_Y0, TANK_Y1 = -1.0, 5.1
CAB_Y0, CAB_Y1 = -3.0, -1.4

# ----------------------------------------------------------------------------- wheels
def make_wheel(name, x, y, side, hub):
    b = Builder()
    w = 0.15
    tire_profile = [(0.28, -w), (0.45, -w), (0.52, -w + 0.05), (0.52, w - 0.05), (0.45, w), (0.28, w)]
    b.lathe(tire_profile, (0, 0, 0), "X", "tire", segs=28, closed=True, smooth=False)
    b.lathe([(0, -0.16), (0.31, -0.16), (0.31, 0.16), (0, 0.16)], (0, 0, 0), "X", "rim", segs=28, smooth=False)
    if hub:
        b.cyl((0, 0, 0), "X", 0.12, 0.0, side * 0.19, "trim_dark", segs=12)
        for k in range(8):  # lug nuts
            t = 2 * math.pi * k / 8
            b.cyl((0, 0.2 * math.cos(t), 0.2 * math.sin(t)), "X", 0.022, 0.0, side * 0.19, "chrome", segs=6)
    return b.finish(name, (x, y, WHEEL_R))


for s, sn in ((-1, "L"), (1, "R")):
    make_wheel(f"Wheel_F_{sn}", s * 1.05, FRONT_AXLE, s, True)
    for i, ay in enumerate(REAR_AXLES, start=1):
        make_wheel(f"Wheel_R{i}_{sn}_out", s * 1.10, ay, s, True)
        make_wheel(f"Wheel_R{i}_{sn}_in", s * 0.76, ay, s, False)

# ----------------------------------------------------------------------------- chassis group
C = Builder()
# frame rails + crossmembers
for s in (-1, 1):
    C.bounds((s * 0.5 - 0.08, s * 0.5 + 0.08), (-4.95, Y_REAR), (0.85, 1.05), "chassis_black")
for cy in (-4.5, -2.2, -0.9, 2.0, 3.45, 4.9):
    C.bounds((-0.52, 0.52), (cy - 0.06, cy + 0.06), (0.88, 1.02), "chassis_black")
# sub-frame under the tank + saddles
for s in (-1, 1):
    C.bounds((s * 0.5 - 0.1, s * 0.5 + 0.1), (-0.95, 5.0), (1.0, 1.2), "chassis_black")
for cy in (-0.6, 1.4, 2.9, 4.4):
    C.bounds((-0.55, 0.55), (cy - 0.15, cy + 0.15), (1.15, 1.5), "chassis_black")
# engine block under the hood and cab floor
C.bounds((-0.55, 0.55), (-4.7, CAB_Y1 - 0.1), (1.0, 1.36), "chassis_black")
# axles + spring blocks
for ay, span in [(FRONT_AXLE, 1.05)] + [(a, 1.10) for a in REAR_AXLES]:
    C.cyl((0, ay, WHEEL_R), "X", 0.08, -(span - 0.06), span - 0.06, "chassis_black", segs=12)
    C.bounds((-0.15, 0.15), (ay - 0.12, ay + 0.12), (0.4, 0.62), "chassis_black")  # diff / axle housing
    for s in (-1, 1):
        C.bounds((s * 0.5 - 0.07, s * 0.5 + 0.07), (ay - 0.3, ay + 0.3), (0.58, 0.88), "chassis_black")
# rear mudguards + flaps
for s in (-1, 1):
    xr = (0.55, 1.34) if s > 0 else (-1.34, -0.55)
    C.bounds(xr, (2.1, 4.8), (1.14, 1.18), "chassis_black")
    fx = (0.62, 1.30) if s > 0 else (-1.30, -0.62)
    C.bounds(fx, (4.76, 4.79), (0.5, 1.16), "chassis_black")
# fuel tank on the left, tool box on the right
C.cyl((-1.02, -0.15, 0.98), "Y", 0.30, -0.8, 0.8, "tank_ring", segs=16)
for by in (-0.7, 0.4):
    C.bounds((-1.02, -0.5), (by - 0.05, by + 0.05), (0.9, 1.0), "chassis_black")
C.bounds((0.9, 1.22), (-0.55, 0.85), (1.08, 1.55), "chassis_black")
C.bounds((0.5, 0.95), (-0.15, 0.15), (1.10, 1.18), "chassis_black")
# exhaust stack behind the cab
C.cyl((1.02, -1.34, 2.4), "Z", 0.075, -1.4, 1.4, "chrome", segs=12)
C.lathe([(0, 1.4), (0.11, 1.4), (0.11, 1.46), (0, 1.5)], (1.02, -1.34, 2.4), "Z", "chrome", segs=12)
C.cyl((0.76, -1.34, 1.0), "X", 0.06, -0.3, 0.3, "chrome", segs=10)
C.bounds((0.45, 0.6), (-1.42, -1.26), (0.9, 1.1), "chassis_black")
# rear underride bar, plate, lights
C.bounds((-1.12, 1.12), (5.12, 5.25), (0.58, 0.8), "chassis_black")
for s in (-1, 1):
    C.bounds((s * 0.9 - 0.04, s * 0.9 + 0.04), (5.0, 5.14), (0.78, 1.05), "chassis_black")
    C.bounds((s * 1.0 - 0.1, s * 1.0 + 0.1), (5.22, 5.27), (0.62, 0.76), "light_red")
C.bounds((-0.32, 0.32), (5.22, 5.265), (0.6, 0.76), "hazard")
# discharge pipe + valve at the rear
C.cyl((0, 4.95, 1.45), "Y", 0.1, -0.3, 0.5, "chrome", segs=12)
C.cyl((0, 5.45, 1.45), "Y", 0.14, -0.03, 0.03, "chrome", segs=12)
C.box((0, 5.1, 1.45), (0.3, 0.2, 0.3), "valve_red")
C.lathe([(0.13, -0.02), (0.17, -0.02), (0.17, 0.02), (0.13, 0.02)], (0, 5.1, 1.62), "Z", "valve_red", segs=12, closed=True)
chassis = C.finish("TankerTruck_Chassis")

# ----------------------------------------------------------------------------- cab group
K = Builder()
# hood ("csor"): long tapered nose
K.hexa(
    [(-0.65, -4.85, 1.28), (0.65, -4.85, 1.28), (0.68, -2.95, 1.28), (-0.68, -2.95, 1.28)],
    [(-0.65, -4.85, 2.12), (0.65, -4.85, 2.12), (0.68, -2.95, 2.40), (-0.68, -2.95, 2.40)],
    "paint_cab",
)
# grille + slats + badge
K.bounds((-0.40, 0.40), (-4.90, -4.80), (1.42, 1.98), "trim_dark")
for zz in (1.52, 1.64, 1.76, 1.88):
    K.bounds((-0.38, 0.38), (-4.94, -4.88), (zz - 0.02, zz + 0.02), "chrome")
# headlights + indicators
for s in (-1, 1):
    K.bounds((s * 0.50 - 0.09, s * 0.50 + 0.09), (-4.89, -4.80), (1.78, 1.98), "light_head")
    K.bounds((s * 0.50 - 0.09, s * 0.50 + 0.09), (-4.89, -4.80), (1.52, 1.64), "light_amber")
# front fenders (plates over the front wheels)
for s in (-1, 1):
    xr = (0.58, 1.24) if s > 0 else (-1.24, -0.58)
    K.bounds(xr, (-4.45, -2.6), (1.2, 1.32), "paint_cab")
    xo = (1.19, 1.23) if s > 0 else (-1.23, -1.19)
    K.bounds(xo, (-4.43, -2.62), (1.04, 1.30), "paint_cab")
# bumper + tow hooks
K.bounds((-1.15, 1.15), (-5.12, -4.90), (0.78, 1.10), "chrome")
K.bounds((-0.5, 0.5), (-4.92, -4.6), (0.9, 1.0), "chassis_black")
# license plate
K.bounds((-0.25, 0.25), (-5.145, -5.11), (0.84, 1.0), "tank_steel")
# lower cab + upper cab (raked windshield)
K.bounds((-1.15, 1.15), (CAB_Y0, CAB_Y1), (1.3, 2.3), "paint_cab")
yf = lambda z: CAB_Y0 + 0.30 * (z - 2.2) / 1.15
K.hexa(
    [(-1.10, yf(2.2), 2.2), (1.10, yf(2.2), 2.2), (1.10, CAB_Y1 - 0.01, 2.2), (-1.10, CAB_Y1 - 0.01, 2.2)],
    [(-1.10, yf(3.35), 3.35), (1.10, yf(3.35), 3.35), (1.10, CAB_Y1 - 0.01, 3.35), (-1.10, CAB_Y1 - 0.01, 3.35)],
    "paint_cab",
)
# windshield (raked) + rear window + side windows
z0, z1 = 2.42, 3.22
K.hexa(
    [(-0.95, yf(z0) - 0.02, z0), (0.95, yf(z0) - 0.02, z0), (0.95, yf(z0) + 0.04, z0), (-0.95, yf(z0) + 0.04, z0)],
    [(-0.95, yf(z1) - 0.02, z1), (0.95, yf(z1) - 0.02, z1), (0.95, yf(z1) + 0.04, z1), (-0.95, yf(z1) + 0.04, z1)],
    "glass",
)
K.bounds((-0.55, 0.55), (CAB_Y1 - 0.03, CAB_Y1 + 0.03), (2.55, 3.1), "glass")
for s in (-1, 1):
    K.bounds((s * 1.10 - 0.025, s * 1.10 + 0.025), (-2.72, -1.75), (2.42, 3.2), "glass")
    # door seams, handle, step, mirror
    xh = (s * 1.15 - 0.03, s * 1.15 + 0.03)
    K.bounds(xh, (-2.0, -1.8), (2.05, 2.12), "chrome")
    K.bounds((s * 1.30 - 0.12, s * 1.30 + 0.12), (-2.75, -2.15), (1.0, 1.06), "chassis_black")  # step
    K.bounds((s * 1.20 - 0.06, s * 1.20 + 0.06), (-2.45, -2.35), (1.04, 1.32), "chassis_black")  # step bracket
    K.bounds((s * 1.30 - 0.25, s * 1.30 + 0.25), (-2.88, -2.84), (2.78, 2.82), "chassis_black")  # mirror arm
    K.bounds((s * 1.48 - 0.03, s * 1.48 + 0.03), (-2.93, -2.79), (2.55, 3.05), "trim_dark")  # mirror
# sun visor + roof marker lights
K.bounds((-1.05, 1.05), (-2.93, -2.63), (3.27, 3.32), "paint_cab")
for x in (-0.4, 0.0, 0.4):
    K.bounds((x - 0.07, x + 0.07), (-2.62, -2.50), (3.31, 3.41), "light_amber")
# air-horn pipes on the roof
K.cyl((-0.8, -2.0, 3.45), "Z", 0.04, -0.14, 0.14, "chrome", segs=8)
cab = K.finish("TankerTruck_Cab")

# ----------------------------------------------------------------------------- tank group
T = Builder()
cap = 0.35
prof = [(0.0, TANK_Y0)]
for k in range(1, 9):
    phi = math.radians(90 * k / 8)
    prof.append((TANK_R * math.sin(phi), TANK_Y0 + cap - cap * math.cos(phi)))
prof.append((TANK_R, TANK_Y1 - cap))
for k in range(1, 9):
    phi = math.radians(90 * k / 8)
    prof.append((TANK_R * math.cos(phi), TANK_Y1 - cap + cap * math.sin(phi)))
prof[-1] = (0.0, TANK_Y1)
T.lathe(prof, (0, 0, TANK_Z), "Y", "tank_steel", segs=40,
        mat_fn=lambda a: "hazard" if 1.55 < a < 2.35 else "tank_steel")
# stiffening rings
for ry in (-0.55, 0.85, 3.65, 4.55):
    ring = [(TANK_R - 0.04, ry - 0.05), (TANK_R + 0.03, ry - 0.05), (TANK_R + 0.03, ry + 0.05), (TANK_R - 0.04, ry + 0.05)]
    T.lathe(ring, (0, 0, TANK_Z), "Y", "tank_ring", segs=40, closed=True, smooth=False)
# manholes with hinged lids
for my in (0.3, 2.2, 4.1):
    T.cyl((0, my, TANK_Z + TANK_R), "Z", 0.33, -0.1, 0.13, "tank_ring", segs=20)
    T.cyl((0, my, TANK_Z + TANK_R), "Z", 0.28, 0.12, 0.17, "tank_steel", segs=20)
    T.bounds((-0.05, 0.05), (my - 0.3, my - 0.18), (TANK_Z + TANK_R + 0.1, TANK_Z + TANK_R + 0.2), "trim_dark")
# breather / vapour recovery pipe on top
T.cyl((0.0, 1.25, TANK_Z + TANK_R), "Z", 0.05, -0.05, 0.25, "chrome", segs=10)
tank = T.finish("TankerTruck_Tank")

# ----------------------------------------------------------------------------- root + export
root = bpy.data.objects.new("TankerTruck", None)
collection.objects.link(root)
for ob in list(collection.objects):
    if ob is not root:
        ob.parent = root

bpy.context.view_layer.update()

# summary numbers
import mathutils

mn = mathutils.Vector((1e9,) * 3)
mx = mathutils.Vector((-1e9,) * 3)
tris = 0
for ob in collection.objects:
    if ob.type != "MESH":
        continue
    tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for c in ob.bound_box:
        w = ob.matrix_world @ mathutils.Vector(c)
        mn = mathutils.Vector(map(min, mn, w))
        mx = mathutils.Vector(map(max, mx, w))
print("DIMS", tuple(round(v, 3) for v in (mx - mn)), "TRIS", tris, "MIN", tuple(round(v, 3) for v in mn))

ROOT.mkdir(parents=True, exist_ok=True)
blend_path = ROOT / f"{SLUG}.blend"
glb_path = ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_apply=True, export_yup=True)
print("WROTE", blend_path, glb_path)
