"""
wind-turbine: small 3-blade wind turbine on a 5 x 5 m concrete foundation, ~40 m tall (2x scale, 5 x 5 m foundation unchanged),
with a skeleton (armature) so that the rotor spins.

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/wind-turbine/scripts/wind-turbine.py

Outputs (the model folder = parent of this script's folder):
    assets/models/wind-turbine/wind-turbine.blend
    assets/models/wind-turbine/wind-turbine.glb   (skin + animation clip "Rotor_Spin")

Conventions: 1 BU = 1 m, Z up, ground at z = 0, origin at the centre of the foundation.
The rotor / nacelle face -Y (Blender front; glTF +Z after export).

Skeleton (hierarchy): Root -> Tower -> Nacelle -> Rotor
  Root    : at origin, no weights (movement / placement of the whole turbine)
  Tower   : weights of foundation + tower (static)
  Nacelle : yaw bone, head on the tower top, local Y = world +Z -> rotate around local Y to yaw
  Rotor   : head at the hub centre (0, -4.0, 25.4), local Y = world -Y. Rotating around the
            bone's local Y axis spins the three blades (hub, spinner and blades are 100% weighted
            to this bone).
Animation: action "Rotor_Spin", 120 frames @ 30 fps (4 s per revolution, 15 rpm), linear,
quaternion keys (every 10 frames, hemisphere-continuous, LINEAR) on the Rotor bone, frames 1..121 (frame 121 == frame 1, drop it when looping).

The scene is reset (factory empty) before building, so only run this in a background session.
"""
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Quaternion, Vector

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:  # executed through MCP exec()
    ROOT = Path(r"c:/development/turning-green/assets/models/wind-turbine")
SLUG = "wind-turbine"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
scene.render.fps = 30
scene.frame_start, scene.frame_end = 1, 121

# ----------------------------------------------------------------------------- key dimensions
S = 2.0                  # the turbine (tower, nacelle, rotor) is built at 1x and scaled by S in finish()
FOUNDATION = 5.0          # 5 x 5 m base: footprint stays the same (NOT scaled)
FOUND_H = 0.45
TOWER_Z0, TOWER_Z1 = 0.5, 12.2
TOWER_R0, TOWER_R1 = 1.0, 0.55
NACELLE_Z0, NACELLE_Z1 = 12.1, 13.3
HUB = Vector((0.0, -2.0, 12.7))
BLADE_R0, BLADE_LEN = 0.45, 7.35   # blade root radius from hub centre, tip radius -> top at ~20 m

# ----------------------------------------------------------------------------- materials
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
make_mat("tower_white", (0.80, 0.82, 0.84), 0.1, 0.5)
make_mat("blade_white", (0.90, 0.91, 0.93), 0.0, 0.35)
make_mat("accent_red", (0.70, 0.06, 0.05), 0.1, 0.4)
make_mat("dark_grey", (0.06, 0.065, 0.07), 0.3, 0.55)
make_mat("steel", (0.55, 0.57, 0.60), 0.8, 0.4)

collection = bpy.data.collections.new("WindTurbine")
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

    def bounds(self, xr, yr, zr, mat):
        (x0, x1), (y0, y1), (z0, z1) = xr, yr, zr
        bot = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]
        top = [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        self.hexa(bot, top, mat)

    def hexa(self, bot, top, mat):
        v = [self.bm.verts.new(p) for p in list(bot) + list(top)]
        idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        self._finish_shell([self.bm.faces.new([v[i] for i in q]) for q in idx], mat, False)

    def lathe(self, profile, center, axis, mat, segs=24, closed=False, smooth=True):
        cx, cy, cz = center

        def pos(r, a, t):
            c, s = math.cos(t), math.sin(t)
            if axis == "Y":
                return (cx + r * c, cy + a, cz + r * s)
            return (cx + r * c, cy + r * s, cz + a)  # axis Z

        rings = []
        for r, a in profile:
            if r < 1e-9:
                rings.append([self.bm.verts.new(pos(0, a, 0))])
            else:
                rings.append([self.bm.verts.new(pos(r, a, 2 * math.pi * i / segs)) for i in range(segs)])
        n = len(profile)
        faces = []
        for k in range(n if closed else n - 1):
            A, B = rings[k], rings[(k + 1) % n]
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
        self.lathe([(0, a0), (r, a0), (r, a1), (0, a1)], center, axis, mat, segs=segs, smooth=True)

    def loft(self, rings, mat_fn):
        """rings: list of equal-length point lists; quads between consecutive rings, flat caps."""
        vr = [[self.bm.verts.new(p) for p in ring] for ring in rings]
        n = len(vr[0])
        for k in range(len(vr) - 1):
            faces = []
            for i in range(n):
                j = (i + 1) % n
                faces.append(self.bm.faces.new([vr[k][i], vr[k][j], vr[k + 1][j], vr[k + 1][i]]))
            self._finish_shell(faces, mat_fn(k), False)
        for ring in (vr[0], vr[-1]):
            self._finish_shell([self.bm.faces.new(ring)], mat_fn(0 if ring is vr[0] else len(vr) - 2), False)
        # one orientation pass over the whole shell so caps match the sides
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))

    def finish(self, name, bone, scale=S):
        bmesh.ops.scale(self.bm, vec=(scale,) * 3, space=Matrix.Identity(4), verts=list(self.bm.verts))
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(MATS[m])
        ob = bpy.data.objects.new(name, me)
        collection.objects.link(ob)
        vg = ob.vertex_groups.new(name=bone)
        vg.add(list(range(len(me.vertices))), 1.0, "REPLACE")
        return ob


# ----------------------------------------------------------------------------- tower + foundation  (bone: Tower)
T = Builder()
# slab + pedestal are built pre-divided by S so that after the global x S they keep the 5 x 5 m footprint
T.bounds((-FOUNDATION / 2 / S, FOUNDATION / 2 / S), (-FOUNDATION / 2 / S, FOUNDATION / 2 / S), (0.0, FOUND_H), "concrete")
T.bounds((-2.4 / S, 2.4 / S), (-2.4 / S, 2.4 / S), (FOUND_H - 0.05, 0.62), "concrete")
# tapered tower (smooth, 24 segments) with a base flange and a top flange
T.lathe([(0.0, TOWER_Z0), (TOWER_R0, TOWER_Z0), (TOWER_R1, TOWER_Z1), (0.0, TOWER_Z1)], (0, 0, 0), "Z",
        "tower_white", segs=24)
T.cyl((0, 0, 0), "Z", 1.15, TOWER_Z0 + 0.06, TOWER_Z0 + 0.26, "steel", segs=24)
T.cyl((0, 0, 0), "Z", 0.72, TOWER_Z1 - 0.28, TOWER_Z1 - 0.05, "steel", segs=24)
# access door on the back (+Y) and a red safety band at the bottom
T.bounds((-0.4, 0.4), (0.86, 1.02), (0.85, 2.45), "dark_grey")
T.bounds((-0.33, 0.33), (1.0, 1.05), (0.95, 2.35), "steel")
tower = T.finish("WindTurbine_Tower", "Tower")

# ----------------------------------------------------------------------------- nacelle (bone: Nacelle)
N = Builder()
N.bounds((-0.65, 0.65), (-1.5, 1.6), (NACELLE_Z0, NACELLE_Z1), "tower_white")
N.hexa(  # tapered tail
    [(-0.6, 1.5, NACELLE_Z0 + 0.05), (0.6, 1.5, NACELLE_Z0 + 0.05), (0.35, 2.4, NACELLE_Z0 + 0.4), (-0.35, 2.4, NACELLE_Z0 + 0.4)],
    [(-0.6, 1.5, NACELLE_Z1 - 0.05), (0.6, 1.5, NACELLE_Z1 - 0.05), (0.35, 2.4, NACELLE_Z1 - 0.4), (-0.35, 2.4, NACELLE_Z1 - 0.4)],
    "tower_white",
)
N.bounds((-0.35, 0.35), (0.2, 1.3), (NACELLE_Z1 - 0.05, NACELLE_Z1 + 0.1), "steel")  # cooling vent hatch
# wind sensors on the roof
N.cyl((0.3, 1.8, 0), "Z", 0.03, NACELLE_Z1 - 0.2, NACELLE_Z1 + 0.65, "steel", segs=8)
N.bounds((0.05, 0.55), (1.78, 1.82), (NACELLE_Z1 + 0.6, NACELLE_Z1 + 0.64), "dark_grey")
N.bounds((0.28, 0.32), (1.5, 2.1), (NACELLE_Z1 + 0.3, NACELLE_Z1 + 0.5), "dark_grey")  # wind vane
nacelle = N.finish("WindTurbine_Nacelle", "Nacelle")

# ----------------------------------------------------------------------------- rotor (bone: Rotor)
R = Builder()
# hub + spinner, built around the hub centre (local coordinates, then moved to HUB)
R.lathe([(0.0, 0.7), (0.6, 0.7), (0.62, 0.0), (0.56, -0.5), (0.34, -1.0), (0.0, -1.3)],
        (HUB.x, HUB.y, HUB.z), "Y", "accent_red", segs=24)
# blades: lofted diamond sections with twist (pitch), tip painted red
sections = [  # (radius from hub centre, chord)
    (BLADE_R0, 0.70), (1.2, 1.00), (2.5, 0.88), (4.5, 0.58), (6.4, 0.34), (BLADE_LEN, 0.12)]
for k in range(3):
    phi = math.radians(120 * k)
    cph, sph = math.cos(phi), math.sin(phi)
    rings = []
    for rad, chord in sections:
        twist = math.radians(18.0 - 14.0 * (rad - BLADE_R0) / (BLADE_LEN - BLADE_R0))
        ct, st = math.cos(twist), math.sin(twist)
        th = max(0.2 * chord, 0.03)
        pts2 = [(-0.30 * chord, 0.0), (0.05 * chord, th / 2), (0.70 * chord, 0.0), (0.05 * chord, -th / 2)]
        ring = []
        for u, v in pts2:
            ur, vr = u * ct - v * st, u * st + v * ct   # section twist -> (tangential, axial)
            # blade 0 points along +Z; rotate around the rotor axis (Y) by phi
            x0, z0 = ur, rad
            ring.append((HUB.x + x0 * cph + z0 * sph, HUB.y + vr, HUB.z - x0 * sph + z0 * cph))
        rings.append(ring)
    R.loft(rings, lambda seg: "accent_red" if seg == len(sections) - 2 else "blade_white")
rotor = R.finish("WindTurbine_Rotor", "Rotor")

# ----------------------------------------------------------------------------- skeleton
arm_data = bpy.data.armatures.new("WindTurbine_Armature")
arm = bpy.data.objects.new("WindTurbine_Armature", arm_data)
collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones


def add_bone(name, head, tail, parent=None):
    b = eb.new(name)
    b.head, b.tail = head, tail
    b.roll = 0.0
    if parent:
        b.parent = eb[parent]
    return b


add_bone("Root", (0, 0, 0), (0, 0, 1.0 * S))
add_bone("Tower", (0, 0, 0.5 * S), (0, 0, 12.0 * S), "Root")
add_bone("Nacelle", (0, 0, 12.0 * S), (0, 0, 12.8 * S), "Tower")
add_bone("Rotor", tuple(HUB * S), (HUB.x * S, (HUB.y - 0.9) * S, HUB.z * S), "Nacelle")
bpy.ops.object.mode_set(mode="OBJECT")

for ob in (tower, nacelle, rotor):
    ob.parent = arm
    mod = ob.modifiers.new("Armature", "ARMATURE")
    mod.object = arm

# ----------------------------------------------------------------------------- animation: Rotor_Spin
pb = arm.pose.bones["Rotor"]
pb.rotation_mode = "QUATERNION"
KEY_STEP = 10  # 30 deg per key
for f in range(1, 122, KEY_STEP):
    ang = 2 * math.pi * (f - 1) / 120.0
    pb.rotation_quaternion = Quaternion((0.0, 1.0, 0.0), ang)  # about the bone's local Y (the rotor axis)
    pb.keyframe_insert("rotation_quaternion", frame=f)
pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
act = arm.animation_data.action
act.name = "Rotor_Spin"
act.use_fake_user = True

# Fix: keyframe_insert normalises the quaternion sign (hemisphere flip at 180 deg -> the rotor snapped
# there) and the default interpolation is BEZIER (ease in/out -> uneven speed). Rewrite the key values
# with a continuous (non-flipping) quaternion and force LINEAR + constant extrapolation-free loop.
from bpy_extras import anim_utils
cb = anim_utils.action_get_channelbag_for_slot(act, arm.animation_data.action_slot)
for fc in cb.fcurves:
    if fc.data_path != 'pose.bones["Rotor"].rotation_quaternion':
        continue
    for kp in fc.keyframe_points:
        ang = 2 * math.pi * (kp.co[0] - 1) / 120.0
        q = (math.cos(ang / 2), 0.0, math.sin(ang / 2), 0.0)[fc.array_index]
        kp.co[1] = q
        kp.interpolation = "LINEAR"
        kp.handle_left_type = kp.handle_right_type = "VECTOR"
    fc.update()

# ----------------------------------------------------------------------------- summary + save + export
bpy.context.view_layer.update()
mn = Vector((1e9,) * 3)
mx = Vector((-1e9,) * 3)
tris = 0
for ob in (tower, nacelle, rotor):
    tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for c in ob.bound_box:
        mn = Vector(map(min, mn, c))
        mx = Vector(map(max, mx, c))
print("DIMS", tuple(round(v, 3) for v in (mx - mn)), "TRIS", tris, "ZMAX", round(mx.z, 3))

ROOT.mkdir(parents=True, exist_ok=True)
blend_path = ROOT / f"{SLUG}.blend"
glb_path = ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_apply=True, export_yup=True,
                          export_skins=True, export_animations=True)
print("WROTE", blend_path, glb_path)
