"""
scrubber-dry: a DRY flue-gas cleaning train (the other kind of scrubber, compare with `scrubbers`, which are two
wet towers): spray-dryer absorber + pulse-jet baghouse + induced-draft fan + exhaust stack + lime-slurry tank,
all on an 8 x 12 m concrete foundation.

  flue gas -> spray-dryer absorber (squat tower, cone hopper, atomizer on top)
           -> square duct -> baghouse (6 hoppers, rotary valves, screw conveyors, pulse-jet plenum on the roof)
           -> clean-gas duct over the roof -> ID fan -> pipe -> 17 m stack
  lime slurry tank + pump -> riser along the absorber -> atomizer

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/scrubber-dry/scripts/scrubber-dry.py

Outputs (model folder = parent of this script's folder):
    assets/models/scrubber-dry/scrubber-dry.blend
    assets/models/scrubber-dry/scrubber-dry.glb

Conventions: 1 BU = 1 m, Z up, ground z = 0, origin at the centre of the 8 (X) x 12 (Y) m foundation.
Static model (no armature / animation). Front = -Y (glTF +Z after export). Same visual language as `scrubbers`
(smooth grey lathe shells, steel rings, yellow railings, blue pipes).
"""
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"d:/Development/turning-green/assets/models/scrubber-dry")
SLUG = "scrubber-dry"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

FX, FY, FH = 8.0, 12.0, 0.4          # foundation
SDA = Vector((-1.6, -3.2, 0.0))      # spray-dryer absorber axis
SDA_R = 2.0
BH_X0, BH_X1, BH_Y0, BH_Y1 = -3.6, 0.8, 0.4, 5.6
BH_Z0, BH_Z1 = 6.0, 10.0             # filter chamber
FAN = Vector((2.8, 3.0, 0.0))
STACK = Vector((2.8, -3.0, 0.0))
TANK = Vector((2.8, -5.0, 0.0))
STACK_H = 17.0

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


make_mat("concrete", (0.42, 0.42, 0.40), 0.0, 0.92)
make_mat("shell_grey", (0.62, 0.66, 0.68), 0.15, 0.55)
make_mat("steel", (0.55, 0.57, 0.60), 0.8, 0.4)
make_mat("dark_grey", (0.06, 0.065, 0.07), 0.3, 0.55)
make_mat("safety_yellow", (0.85, 0.65, 0.05), 0.0, 0.5)
make_mat("pipe_blue", (0.10, 0.28, 0.55), 0.2, 0.45)
make_mat("pump_red", (0.65, 0.07, 0.05), 0.2, 0.45)
make_mat("baghouse_green", (0.30, 0.45, 0.38), 0.2, 0.55)

collection = bpy.data.collections.new("ScrubberDry")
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

    def frustum(self, cx, cy, z0, z1, bot, top, mat):
        """Rectangular frustum: bot / top = (half-x, half-y)."""
        self.hexa([(cx - bot[0], cy - bot[1], z0), (cx + bot[0], cy - bot[1], z0),
                   (cx + bot[0], cy + bot[1], z0), (cx - bot[0], cy + bot[1], z0)],
                  [(cx - top[0], cy - top[1], z1), (cx + top[0], cy - top[1], z1),
                   (cx + top[0], cy + top[1], z1), (cx - top[0], cy + top[1], z1)], mat)

    def lathe(self, profile, center, axis, mat, segs=32, smooth=True):
        """profile: [(radius, along-axis)], revolved around axis X, Y or Z through center."""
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
        r0 = r - 0.02
        self.lathe([(r0, z0), (r + t, z0), (r + t, z1), (r0, z1), (r0, z0)], center, "Z", mat, segs=segs, smooth=False)

    def tube(self, a, b, r, mat, segs=12):
        """Capped round tube between two arbitrary points."""
        a, b = Vector(a), Vector(b)
        d = b - a
        if d.length < 1e-6:
            return
        z = d.normalized()
        ref = Vector((0, 0, 1)) if abs(z.z) < 0.9 else Vector((1, 0, 0))
        x = z.cross(ref).normalized()
        y = z.cross(x)
        ra, rb = [], []
        for i in range(segs):
            t = 2 * math.pi * i / segs
            off = x * (r * math.cos(t)) + y * (r * math.sin(t))
            ra.append(self.bm.verts.new(a + off))
            rb.append(self.bm.verts.new(b + off))
        faces = [self.bm.faces.new((ra[i], ra[(i + 1) % segs], rb[(i + 1) % segs], rb[i])) for i in range(segs)]
        faces.append(self.bm.faces.new(ra[::-1]))
        faces.append(self.bm.faces.new(rb))
        self._finish_shell(faces, mat, True)

    def ball(self, c, r, mat, segs=12):
        """Sphere used as a pipe elbow."""
        prof = [(r * math.sin(math.pi * k / 6), -r * math.cos(math.pi * k / 6)) for k in range(7)]
        prof[0] = (0, -r)
        prof[-1] = (0, r)
        self.lathe(prof, c, "Z", mat, segs=segs)

    def finish(self, name):
        bmesh.ops.triangulate(self.bm, faces=[f for f in self.bm.faces if len(f.verts) > 4])
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        add_uv(me)
        for m in self.mats:
            me.materials.append(MATS[m])
        ob = bpy.data.objects.new(name, me)
        collection.objects.link(ob)
        return ob


def railing_ring(B, c, z, r_out, posts=16, gap_angles=()):
    """Round guard rail: posts + two bands, standing on a platform at height z."""
    for k in range(posts):
        a = 2 * math.pi * k / posts
        if any(abs(math.atan2(math.sin(a - g), math.cos(a - g))) < 0.2 for g in gap_angles):
            continue
        px, py = c[0] + (r_out - 0.06) * math.cos(a), c[1] + (r_out - 0.06) * math.sin(a)
        B.box((px - 0.025, px + 0.025), (py - 0.025, py + 0.025), (z + 0.08, z + 1.1), "safety_yellow")
    for h in (0.55, 1.05):
        B.band((c[0], c[1], 0), r_out - 0.06, z + h - 0.02, z + h + 0.02, "safety_yellow", segs=posts * 2, t=0.03)


def ladder(B, x, y, z0, z1, axis="x"):
    """Simple rung ladder, rails along Z; `axis` is the direction the rungs run in (x or y)."""
    for s in (-0.22, 0.22):
        if axis == "x":
            B.box((x + s - 0.02, x + s + 0.02), (y - 0.02, y + 0.02), (z0, z1), "steel")
        else:
            B.box((x - 0.02, x + 0.02), (y + s - 0.02, y + s + 0.02), (z0, z1), "steel")
    z = z0 + 0.3
    while z < z1 - 0.1:
        if axis == "x":
            B.box((x - 0.22, x + 0.22), (y - 0.015, y + 0.015), (z, z + 0.03), "steel")
        else:
            B.box((x - 0.015, x + 0.015), (y - 0.22, y + 0.22), (z, z + 0.03), "steel")
        z += 0.32


objs = []

# ----------------------------------------------------------------------------- foundation 8 x 12 m
F = Builder()
F.box((-FX / 2, FX / 2), (-FY / 2, FY / 2), (0.0, FH), "concrete")
F.cyl((SDA.x, SDA.y, 0), "Z", SDA_R + 0.38, FH - 0.05, FH + 0.15, "concrete", segs=32)      # absorber plinth
F.cyl((TANK.x, TANK.y, 0), "Z", 1.0, FH - 0.05, FH + 0.15, "concrete", segs=24)              # tank plinth
F.cyl((STACK.x, STACK.y, 0), "Z", 1.0, FH - 0.05, FH + 0.2, "concrete", segs=24)             # stack plinth
F.box((1.9, 3.7), (2.1, 4.9), (FH - 0.05, FH + 0.18), "concrete")                             # fan skid
F.box((0.3, 1.9), (-5.9, -5.15), (FH - 0.05, FH + 0.15), "concrete")                          # pump skid
objs.append(F.finish("ScrubberDry_Foundation"))

# ----------------------------------------------------------------------------- spray-dryer absorber
A = Builder()
c = (SDA.x, SDA.y, 0)
Z_VALVE, Z_CONE0, Z_CONE1, Z_TOP_SHELL = 3.0, 3.3, 7.5, 11.0
A.lathe([(0, Z_VALVE), (0.5, Z_VALVE), (0.5, Z_CONE0), (SDA_R, Z_CONE1), (SDA_R, Z_TOP_SHELL), (1.3, 11.7),
         (0.62, 12.2), (0.62, 12.9), (0, 12.9)], c, "Z", "shell_grey", segs=36)
for z in (8.4, 9.6):                                                       # stiffening rings
    A.band(c, SDA_R, z, z + 0.12, "steel", t=0.06, segs=36)
A.band(c, SDA_R, Z_TOP_SHELL - 0.1, Z_TOP_SHELL + 0.1, "steel", t=0.1, segs=36)   # shell/dome flange
A.band(c, SDA_R, Z_CONE1 - 0.15, Z_CONE1 + 0.15, "steel", t=0.1, segs=36)         # girder ring on the legs
A.band(c, 0.62, 12.6, 12.95, "steel", t=0.08, segs=24)                               # atomizer cap
for sx in (-1, 1):                                                          # four legs
    for sy in (-1, 1):
        lx, ly = SDA.x + sx * 1.55, SDA.y + sy * 1.55
        A.box((lx - 0.17, lx + 0.17), (ly - 0.17, ly + 0.17), (FH + 0.1, Z_CONE1), "steel")
for z in (2.2, 5.0):                                                        # leg bracing frames
    for sx in (-1, 1):
        lx = SDA.x + sx * 1.55
        A.box((lx - 0.07, lx + 0.07), (SDA.y - 1.55, SDA.y + 1.55), (z, z + 0.14), "steel")
    for sy in (-1, 1):
        ly = SDA.y + sy * 1.55
        A.box((SDA.x - 1.55, SDA.x + 1.55), (ly - 0.07, ly + 0.07), (z + 0.3, z + 0.44), "steel")
# rotary valve + discharge drum under the hopper
A.cyl((SDA.x, SDA.y, 0), "Z", 0.3, 2.35, Z_VALVE + 0.02, "dark_grey", segs=16)
A.box((SDA.x - 0.45, SDA.x + 0.45), (SDA.y - 0.45, SDA.y + 0.45), (FH + 0.1, 1.5), "steel")        # ash bin
A.cyl((SDA.x, SDA.y, 0), "Z", 0.2, 1.5, 2.4, "steel", segs=12)
# service platform at z = 9.2 with railing, ladder on the -X side
PZ = 9.2
A.lathe([(SDA_R - 0.03, PZ), (SDA_R + 0.35, PZ), (SDA_R + 0.35, PZ + 0.08), (SDA_R - 0.03, PZ + 0.08), (SDA_R - 0.03, PZ)],
        c, "Z", "steel", segs=36, smooth=False)
railing_ring(A, (SDA.x, SDA.y), PZ, SDA_R + 0.35, posts=18, gap_angles=(math.pi, -math.pi / 2))
ladder(A, SDA.x - SDA_R - 0.12, SDA.y, FH, PZ + 1.0, axis="y")
# atomizer motor on top
A.box((SDA.x - 0.35, SDA.x + 0.35), (SDA.y - 0.35, SDA.y + 0.35), (12.85, 13.45), "pump_red")
# hot-gas inlet duct (front, upper cone) and outlet duct to the baghouse (+Y side)
A.box((SDA.x + SDA_R - 0.1, SDA.x + SDA_R + 1.2), (SDA.y - 0.6, SDA.y + 0.6), (10.1, 11.3), "steel")
A.box((SDA.x + SDA_R + 1.2, SDA.x + SDA_R + 1.35), (SDA.y - 0.7, SDA.y + 0.7), (10.0, 11.4), "dark_grey")   # inlet flange
A.box((SDA.x - 0.6, SDA.x + 0.6), (SDA.y + SDA_R - 0.1, BH_Y0 + 0.1), (7.3, 8.5), "steel")               # outlet duct
for yy in (SDA.y + SDA_R + 0.3, BH_Y0 - 0.3):
    A.box((SDA.x - 0.67, SDA.x + 0.67), (yy - 0.04, yy + 0.04), (7.23, 8.57), "dark_grey")                # flanges
objs.append(A.finish("ScrubberDry_Absorber"))

# ----------------------------------------------------------------------------- baghouse
H = Builder()
cx, cy = (BH_X0 + BH_X1) / 2, (BH_Y0 + BH_Y1) / 2
H.box((BH_X0, BH_X1), (BH_Y0, BH_Y1), (BH_Z0, BH_Z1), "baghouse_green")
for i in range(1, 4):                                                       # vertical panel ribs, both long faces
    x = BH_X0 + i * (BH_X1 - BH_X0) / 4
    H.box((x - 0.05, x + 0.05), (BH_Y0 - 0.06, BH_Y0), (BH_Z0 + 0.1, BH_Z1 - 0.1), "steel")
    H.box((x - 0.05, x + 0.05), (BH_Y1, BH_Y1 + 0.06), (BH_Z0 + 0.1, BH_Z1 - 0.1), "steel")
for i in range(1, 5):
    y = BH_Y0 + i * (BH_Y1 - BH_Y0) / 5
    H.box((BH_X0 - 0.06, BH_X0), (y - 0.05, y + 0.05), (BH_Z0 + 0.1, BH_Z1 - 0.1), "steel")
    H.box((BH_X1, BH_X1 + 0.06), (y - 0.05, y + 0.05), (BH_Z0 + 0.1, BH_Z1 - 0.1), "steel")
H.box((BH_X0 - 0.08, BH_X1 + 0.08), (BH_Y0 - 0.08, BH_Y1 + 0.08), (BH_Z1 - 0.05, BH_Z1 + 0.1), "steel")   # roof deck
H.frustum(cx, cy, BH_Z1 + 0.1, 11.3, (2.1, 2.3), (1.5, 1.8), "baghouse_green")                            # clean-air plenum
# doors (dark panels) on the +X face
for yy in (cy - 1.3, cy + 1.3):
    H.box((BH_X1 + 0.06, BH_X1 + 0.1), (yy - 0.4, yy + 0.4), (BH_Z0 + 0.8, BH_Z0 + 2.6), "dark_grey")
# six hoppers (2 x 3) with rotary valves, two screw conveyors underneath
hx = [BH_X0 + (BH_X1 - BH_X0) * (0.25 + 0.5 * k) for k in (0, 1)]
hy = [BH_Y0 + (BH_Y1 - BH_Y0) * (1 / 6 + k / 3) for k in range(3)]
hw, hd = (BH_X1 - BH_X0) / 4, (BH_Y1 - BH_Y0) / 6
for x in hx:
    for y in hy:
        H.frustum(x, y, 3.9, BH_Z0, (0.28, 0.28), (hw, hd), "baghouse_green")
        H.cyl((x, y, 0), "Z", 0.22, 3.2, 3.95, "dark_grey", segs=14)
    H.box((x - 0.3, x + 0.3), (BH_Y0 + 0.05, BH_Y1 - 0.05), (2.6, 3.25), "steel")                   # screw conveyor trough
# legs and girders
for x in (BH_X0 + 0.15, (BH_X0 + BH_X1) / 2, BH_X1 - 0.15):
    for y in (BH_Y0 + 0.15, cy, BH_Y1 - 0.15):
        H.box((x - 0.15, x + 0.15), (y - 0.15, y + 0.15), (FH + 0.1, BH_Z0 + 0.05), "steel")
for z in (2.0,):
    for x in (BH_X0 + 0.15, BH_X1 - 0.15):
        H.box((x - 0.07, x + 0.07), (BH_Y0 + 0.15, BH_Y1 - 0.15), (z, z + 0.14), "steel")
    for y in (BH_Y0 + 0.15, BH_Y1 - 0.15):
        H.box((BH_X0 + 0.15, BH_X1 - 0.15), (y - 0.07, y + 0.07), (z + 0.5, z + 0.64), "steel")
# pulse-jet manifold + valves on the plenum
H.tube((cx, BH_Y0 + 1.0, 11.55), (cx, BH_Y1 - 1.0, 11.55), 0.2, "steel", segs=12)
for i in range(4):
    y = BH_Y0 + 1.3 + i * (BH_Y1 - BH_Y0 - 2.6) / 3
    H.cyl((cx - 0.3, y, 0), "Z", 0.1, 11.26, 11.6, "pump_red", segs=10)
    H.cyl((cx + 0.3, y, 0), "Z", 0.1, 11.26, 11.6, "pump_red", segs=10)
# roof guard rail (rectangular) and access ladder on the +X side
rx0, rx1, ry0, ry1 = BH_X0 - 0.05, BH_X1 + 0.05, BH_Y0 - 0.05, BH_Y1 + 0.05
RZ = BH_Z1 + 0.1
for i in range(0, 6):
    for (px, py) in ((rx0 + i * (rx1 - rx0) / 5, ry0), (rx0 + i * (rx1 - rx0) / 5, ry1)):
        H.box((px - 0.025, px + 0.025), (py - 0.025, py + 0.025), (RZ - 0.02, RZ + 1.05), "safety_yellow")
    for (px, py) in ((rx0, ry0 + i * (ry1 - ry0) / 5), (rx1, ry0 + i * (ry1 - ry0) / 5)):
        if i in (0, 5):
            continue
        if px == rx1 and abs(py - (BH_Y1 - 0.6)) < 0.5:
            continue                                                      # ladder opening
        H.box((px - 0.025, px + 0.025), (py - 0.025, py + 0.025), (RZ - 0.02, RZ + 1.05), "safety_yellow")
for h in (0.5, 1.0):
    H.box((rx0, rx1), (ry0 - 0.02, ry0 + 0.02), (RZ + h, RZ + h + 0.04), "safety_yellow")
    H.box((rx0, rx1), (ry1 - 0.02, ry1 + 0.02), (RZ + h, RZ + h + 0.04), "safety_yellow")
    H.box((rx0 - 0.02, rx0 + 0.02), (ry0, ry1), (RZ + h, RZ + h + 0.04), "safety_yellow")
    H.box((rx1 - 0.02, rx1 + 0.02), (ry0, ry0 + (ry1 - ry0) * 0.78), (RZ + h, RZ + h + 0.04), "safety_yellow")
ladder(H, BH_X1 + 0.3, BH_Y1 - 0.6, FH, RZ + 1.05, axis="y")
objs.append(H.finish("ScrubberDry_Baghouse"))

# ----------------------------------------------------------------------------- fan, ducts, stack, tank, pumps
D = Builder()
# clean-gas duct: plenum -> over the roof -> down to the fan
Z_DUCT = 12.6
D.tube((cx, cy, 11.2), (cx, cy, Z_DUCT), 0.45, "steel", segs=16)
D.ball((cx, cy, Z_DUCT), 0.45, "steel")
D.tube((cx, cy, Z_DUCT), (FAN.x, cy, Z_DUCT), 0.45, "steel", segs=16)
D.ball((FAN.x, cy, Z_DUCT), 0.45, "steel")
D.tube((FAN.x, cy, Z_DUCT), (FAN.x, FAN.y, 2.45), 0.45, "steel", segs=16)
for z in (4.0, 8.0):                                                          # supports for the downcomer
    D.box((FAN.x - 0.55, FAN.x + 0.55), (FAN.y - 0.05, FAN.y + 0.05), (z, z + 0.1), "steel")
D.band((FAN.x, cy, 0), 0.45, 12.0, 12.14, "dark_grey", segs=16, t=0.05)
# ID fan: scroll housing (lathe on Y), motor, base
D.lathe([(0, 2.45), (0.95, 2.45), (0.95, 3.55), (0, 3.55)], (FAN.x, 0, 1.55), "Y", "shell_grey", segs=24)
D.band((FAN.x, FAN.y, 0), 0.45, 2.3, 2.5, "dark_grey", segs=16, t=0.05)
D.box((FAN.x - 0.8, FAN.x + 0.8), (FAN.y - 0.8, FAN.y + 1.8), (FH + 0.15, 0.62), "steel")
D.lathe([(0, 3.55), (0.35, 3.55), (0.35, 4.75), (0, 4.75)], (FAN.x, 0, 1.55), "Y", "pump_red", segs=18)
D.box((FAN.x - 0.5, FAN.x + 0.5), (FAN.y + 0.6, FAN.y + 1.6), (0.6, 1.3), "steel")                 # motor pedestal
D.box((FAN.x - 0.5, FAN.x + 0.5), (FAN.y - 0.6, FAN.y + 0.2), (0.6, 0.95), "steel")                # housing saddle
# exhaust pipe fan -> stack, then the stack
Z_PIPE = 1.55
D.tube((FAN.x, FAN.y - 0.4, Z_PIPE - 0.5), (FAN.x, STACK.y, Z_PIPE - 0.5), 0.4, "steel", segs=16)
D.tube((FAN.x, FAN.y - 0.4, Z_PIPE - 0.5), (FAN.x, FAN.y - 0.4, Z_PIPE), 0.4, "steel", segs=16)
D.ball((STACK.x, STACK.y, Z_PIPE - 0.5), 0.4, "steel")
for y in (1.2, -1.2):
    D.box((FAN.x - 0.45, FAN.x + 0.45), (y - 0.05, y + 0.05), (FH + 0.15, Z_PIPE - 0.7), "steel")     # pipe supports
sc = (STACK.x, STACK.y, 0)
D.lathe([(0, Z_PIPE - 0.5), (0.7, Z_PIPE - 0.5), (0.7, 3.0), (0.6, 3.2), (0.6, STACK_H), (0, STACK_H)], sc, "Z",
        "shell_grey", segs=24)
for z in (6.0, 10.0, 14.0):
    D.band(sc, 0.6, z, z + 0.12, "steel", segs=24, t=0.05)
D.band(sc, 0.6, STACK_H - 0.3, STACK_H + 0.05, "steel", segs=24, t=0.08)
D.band(sc, 0.6, 8.0, 8.5, "safety_yellow", segs=24, t=0.03)                                           # sampling port band
D.band(sc, 0.6, STACK_H - 1.2, STACK_H - 0.8, "pump_red", segs=24, t=0.03)                            # aviation band
# lime-slurry tank (cone roof) + agitator
tc = (TANK.x, TANK.y, 0)
D.lathe([(0, FH + 0.15), (0.85, FH + 0.15), (0.85, 3.4), (0.3, 4.0), (0, 4.0)], tc, "Z", "pipe_blue", segs=24)
D.band(tc, 0.85, 1.2, 1.32, "steel", segs=24, t=0.04)
D.band(tc, 0.85, 2.4, 2.52, "steel", segs=24, t=0.04)
D.box((TANK.x - 0.3, TANK.x + 0.3), (TANK.y - 0.2, TANK.y + 0.2), (4.0, 4.5), "pump_red")                 # agitator motor
D.cyl((TANK.x, TANK.y, 0), "Z", 0.06, 3.9, 4.05, "steel", segs=8)
# slurry pump skid: pump + motor in line on X, suction from the tank, discharge to the riser
PY, PZ0 = -5.55, 0.95
D.box((0.5, 1.7), (PY - 0.3, PY + 0.3), (FH + 0.1, 0.62), "steel")
D.lathe([(0, 1.2), (0.3, 1.2), (0.3, 1.7), (0, 1.7)], (0, PY, PZ0), "X", "pump_red", segs=16)             # casing
D.lathe([(0, 0.65), (0.26, 0.65), (0.26, 1.2), (0, 1.2)], (0, PY, PZ0), "X", "pump_red", segs=16)         # motor
D.box((0.7, 0.9), (PY - 0.2, PY + 0.2), (0.62, PZ0 - 0.24), "steel")
D.box((1.35, 1.55), (PY - 0.2, PY + 0.2), (0.62, PZ0 - 0.28), "steel")
D.tube((2.15, PY, PZ0), (1.7, PY, PZ0), 0.1, "pipe_blue", segs=10)                                         # suction
D.tube((1.45, PY, PZ0), (SDA.x, PY, PZ0), 0.1, "pipe_blue", segs=10)                                       # discharge
D.ball((SDA.x, PY, PZ0), 0.1, "pipe_blue", segs=10)
D.tube((SDA.x, PY, PZ0), (SDA.x, SDA.y - SDA_R - 0.1, PZ0), 0.1, "pipe_blue", segs=10)
D.ball((SDA.x, SDA.y - SDA_R - 0.1, PZ0), 0.1, "pipe_blue", segs=10)
D.tube((SDA.x, SDA.y - SDA_R - 0.1, PZ0), (SDA.x, SDA.y - SDA_R - 0.1, 12.3), 0.1, "pipe_blue", segs=10)    # riser
D.ball((SDA.x, SDA.y - SDA_R - 0.1, 12.3), 0.1, "pipe_blue", segs=10)
D.tube((SDA.x, SDA.y - SDA_R - 0.1, 12.3), (SDA.x, SDA.y - 0.5, 12.3), 0.1, "pipe_blue", segs=10)
for z in (2.0, 5.0, 8.0, 11.0):                                               # riser clamps
    D.box((SDA.x - 0.12, SDA.x + 0.12), (SDA.y - SDA_R - 0.14, SDA.y - SDA_R + 0.0), (z, z + 0.08), "steel")
objs.append(D.finish("ScrubberDry_Piping"))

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
