"""Tracked hydraulic excavator with a skeleton: it can swing (rotate) and dig (grab).

Inputs : none (the scene is cleared and rebuilt from scratch).
Outputs: assets/models/excavator/excavator.blend
         assets/models/excavator/excavator.glb   (skinned mesh + armature + clips "Dig", "Swing")
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : machine centred on the origin, tracks on the ground (z = 0), the arm reaches towards -Y.
         Undercarriage 2.75 m wide x 4.2 m long, swing house on top (cab on the left, boom on the right).
Skeleton (the hydraulic cylinders are flat children of Root, the rest is one chain):
         Root      static: two tracks, track frame, swing ring
         Swing     upper structure (deck, cab, engine hood, counterweight, tank). Rotates about +Z through
                   the swing ring (full 360 degrees).
         Boom      child of Swing, hinge about X at the boom foot
         Stick     child of Boom, hinge about X at the boom tip (the "dipper arm")
         Bucket    child of Stick, hinge about X at the stick tip (curl = grab, open = dump)
         BoomCyl/BoomRod, StickCyl/StickRod, BucketCyl/BucketRod: hydraulic cylinders (barrel + piston rod).
                   Their pose is solved every frame from the pivot and the attachment point, so the rods
                   always stay connected while the arm moves.
Layout of the front (revised 2026-12-06, backhoe arrangement):
         - bucket: rounded back outwards, the mouth and the teeth face the machine; curling = teeth towards the cab
         - stick cylinder on TOP of the boom (bracket above the knee) pushing the stick heel above the boom-tip pin
         - bucket cylinder on the OUTER side of the stick (bracket near the boom tip) to the lugs on the bucket back
         - boom cylinders (a pair) from the deck to the underside of the boom
         - barrel and rod lengths come from the full stroke of both clips, so a rod never leaves its barrel
Animation: both clips are 24 fps, 0..120 frames (5 s) and loop seamlessly (last frame == first frame).
         "Dig"   : reach out, lower the bucket, curl it to grab, lift, swing 90 degrees, dump, swing back.
                   On the ground keys the boom angle is solved so the lowest point of the bucket just touches z = 0.
         "Swing" : arm held in carry position, upper structure turns one full 360 degree revolution.
Smoke    : Smoke_Exhaust empty above the exhaust pipe (bone-parented to Swing, custom properties for the game).
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/excavator/scripts/excavator.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

SLUG = "excavator"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

FPS, CYCLE = 24, 120

# ---------------------------------------------------------------- key points (world, rest pose)
SWING_PIVOT = Vector((0.0, 0.0, 1.0))
F = Vector((0.40, -0.60, 1.65))        # boom foot hinge
M = Vector((0.40, -2.10, 3.70))        # boom knee (gooseneck)
E = Vector((0.40, -4.00, 3.50))        # boom tip = stick hinge
K = Vector((0.40, -5.10, 1.50))        # stick tip = bucket hinge
STICK_DIR = (K - E).normalized()                       # along the stick, towards the bucket
STICK_OUT = Vector((0.0, STICK_DIR.z, -STICK_DIR.y))   # normal on the OUTER side of the stick (away from the machine)
if STICK_OUT.y > 0:
    STICK_OUT = -STICK_OUT
H = E - STICK_DIR * 0.75                               # stick heel above the boom-tip pin (stick cylinder rod eye)
BUCKET_LUG_REL = STICK_OUT * 0.40 - STICK_DIR * 0.15   # bucket link lug (cylinder attachment) relative to K
# The bucket body sits below and outside the pins, so both pins are on lugs on top of the bucket (backhoe).
BUCKET_SHIFT = Vector((0.0, -0.30, -0.35))
TIP_REL = Vector((0.0, 1.05, -0.50)) + BUCKET_SHIFT   # bucket tooth tip relative to K: teeth point towards the machine


def my(y):
    """Mirror a Y coordinate about the bucket pin (the scoop is drawn mouth-out, then turned round) and shift it."""
    return 2.0 * K.y - y + BUCKET_SHIFT.y


def mz(z):
    return z + BUCKET_SHIFT.z

BONES = ["Root", "Swing", "Boom", "Stick", "Bucket",
         "BoomCyl", "BoomRod", "StickCyl", "StickRod", "BucketCyl", "BucketRod"]
MAT_NAMES = ["rubber", "steel", "body", "glass", "chrome", "cylinder", "weight", "black", "bucket", "light"]


def srgb(r, g, b):
    def c(u):
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)


def make_mat(name, rgb, rough, metal):
    mat = bpy.data.materials.new(name)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = srgb(*rgb)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    mat.diffuse_color = (*rgb, 1.0)
    return mat


def _measure():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    cube = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts)
    bm.clear()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=1, radius2=1, depth=1)
    cone = max(v.co.z for v in bm.verts) - min(v.co.z for v in bm.verts)
    bm.free()
    return cube, cone


CUBE_SPAN, CONE_DEPTH = _measure()


class Builder:
    """One bmesh; every primitive is tagged with a material and a bone (vertex group, weight 1)."""

    def __init__(self):
        self.bm = bmesh.new()
        self.dl = self.bm.verts.layers.deform.verify()
        self.bone = 0

    def _tag(self, before, mat):
        for f in [f for f in self.bm.faces if f not in before]:
            f.material_index = MAT_NAMES.index(mat)
            for v in f.verts:
                v[self.dl][self.bone] = 1.0

    def box(self, center, size, mat, rot=None):
        scale = Matrix.Diagonal(Vector((size[0] / CUBE_SPAN, size[1] / CUBE_SPAN, size[2] / CUBE_SPAN, 1.0)))
        r = rot if rot is not None else Matrix.Identity(4)
        before = set(self.bm.faces)
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=Matrix.Translation(center) @ r @ scale)
        self._tag(before, mat)

    def span(self, x0, x1, y0, y1, z0, z1, mat):
        self.box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), mat)

    def beam(self, p0, p1, sx, sy, mat, extend=0.0):
        """Rectangular bar from p0 to p1; sx = width along X, sy = thickness in the YZ plane."""
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        if d.length < 1e-4:
            return
        z = d / d.length
        x = Vector((1, 0, 0)) if abs(z.x) < 0.9 else Vector((0, 1, 0))
        y = z.cross(x).normalized()
        x = y.cross(z)
        rot = Matrix(((x.x, y.x, z.x, 0), (x.y, y.y, z.y, 0), (x.z, y.z, z.z, 0), (0, 0, 0, 1)))
        self.box((p0 + p1) / 2, (sx, sy, d.length + 2 * extend), mat, rot)

    def cyl(self, p0, p1, radius, mat, seg=14):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        if d.length < 1e-4:
            return
        quat = d.to_track_quat("Z", "Y")
        matrix = Matrix.Translation((p0 + p1) / 2) @ quat.to_matrix().to_4x4()
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=radius,
                              radius2=radius, depth=d.length / CONE_DEPTH, matrix=matrix)
        self._tag(before, mat)

    def shell(self, pts, th, x0, x1, mat, center):
        """Thin curved wall: the polyline `pts` (y, z) offset by `th` away from `center`, extruded x0..x1."""
        before = set(self.bm.faces)
        n = len(pts)
        outer, inner = [], []
        for i, (y, z) in enumerate(pts):
            a = Vector(pts[max(i - 1, 0)])
            c = Vector(pts[min(i + 1, n - 1)])
            d = (c - a).normalized()
            nor = Vector((d.y, -d.x))
            if nor.dot(Vector((y, z)) - Vector(center)) < 0:
                nor = -nor
            outer.append((y, z))
            inner.append((y - nor.x * th, z - nor.y * th))
        v = {}
        for name, line in (("o", outer), ("i", inner)):
            for xi, x in ((0, x0), (1, x1)):
                v[name, xi] = [self.bm.verts.new((x, y, z)) for y, z in line]
        for name in ("o", "i"):
            for k in range(n - 1):
                self.bm.faces.new((v[name, 0][k], v[name, 0][k + 1], v[name, 1][k + 1], v[name, 1][k]))
        for xi in (0, 1):
            for k in range(n - 1):                       # side walls, one quad per segment
                self.bm.faces.new((v["o", xi][k], v["o", xi][k + 1], v["i", xi][k + 1], v["i", xi][k]))
        for k in (0, n - 1):                             # end faces
            self.bm.faces.new((v["o", 0][k], v["o", 1][k], v["i", 1][k], v["i", 0][k]))
        self._tag(before, mat)

    def prism(self, pts, x0, x1, mat):
        """Plate with the outline `pts` (list of (y, z), counter-clockwise seen from +X) between x0 and x1."""
        before = set(self.bm.faces)
        a = [self.bm.verts.new((x0, y, z)) for y, z in pts]
        b = [self.bm.verts.new((x1, y, z)) for y, z in pts]
        self.bm.faces.new(a[::-1])
        self.bm.faces.new(b)
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            self.bm.faces.new((a[i], a[j], b[j], b[i]))
        self._tag(before, mat)


def _bucket_profile():
    cy0, cz0, rad = K.y - 0.40, K.z - 0.05, 0.50
    arc = [(my(cy0 + rad * math.cos(math.radians(t))), mz(cz0 + rad * math.sin(math.radians(t))))
           for t in (58, 40, 20, 0, -20, -40, -60, -75, -90)]            # back-top -> bottom
    floor_end = (my(K.y - 0.92), mz(K.z - 0.51))
    lip_top = (my(K.y - 0.80), mz(K.z + 0.30))
    return arc, floor_end, lip_top, my(cy0), mz(cz0)


BUCKET_PROFILE = _bucket_profile()
# points of the bucket that can touch the ground (outer arc, floor, teeth), in the rest pose
BUCKET_LOW_POINTS = [Vector((0.40, y, z)) for y, z in BUCKET_PROFILE[0] + [BUCKET_PROFILE[1]]] + [K + TIP_REL]


# ---------------------------------------------------------------- kinematics
def rot_about(point, ang):
    return Matrix.Translation(point) @ Matrix.Rotation(ang, 4, "X") @ Matrix.Translation(-point)


def pose_matrices(yaw, tb, ts, tk):
    """World delta matrices D (rest -> posed) for Swing, Boom, Stick, Bucket."""
    Dsw = Matrix.Rotation(yaw, 4, "Z")
    Db = Dsw @ rot_about(F, tb)
    Dst = Db @ rot_about(E, ts)
    Dk = Dst @ rot_about(K, tk)
    return Dsw, Db, Dst, Dk


def tip_world(yaw, tb, ts, tk):
    return pose_matrices(yaw, tb, ts, tk)[3] @ (K + TIP_REL)


# hydraulic cylinders: pivot P on the parent part, attachment A on the child part
def _cyl_points():
    dir_fm = (M - F).normalized()
    up_fm = Vector((0.0, dir_fm.z, -dir_fm.y))                     # normal on the top side of the boom
    if up_fm.z < 0:
        up_fm = -up_fm
    return {
        # pair under the boom: deck front -> boom underside
        "Boom": dict(P=Vector((0.40, -0.95, 1.30)), A=F + 0.55 * (M - F) - up_fm * 0.38, parent="Swing", child="Boom"),
        # on top of the boom: bracket above the knee -> stick heel above the boom-tip pin (extends = crowd in)
        "Stick": dict(P=M + Vector((0.0, 0.35, 0.58)), A=H, parent="Boom", child="Stick"),
        # outer side of the stick: bracket below the boom tip -> lugs on the bucket back (extends = curl)
        "Bucket": dict(P=E + 0.20 * (K - E) + STICK_OUT * 0.34, A=K + BUCKET_LUG_REL, parent="Stick", child="Bucket"),
    }


CYL = _cyl_points()
CYL_X = {"Boom": (0.40 - 0.34, 0.40 + 0.34), "Stick": (0.40,), "Bucket": (0.40,)}


# ---------------------------------------------------------------- mesh
def build_mesh(b):
    # ---- Root: undercarriage -----------------------------------------------------------
    b.bone = BONES.index("Root")
    for sx in (-1, 1):
        x = sx * 1.0
        b.span(x - 0.36, x + 0.36, -1.75, 1.75, 0.03, 0.90, "rubber")                  # belt
        for y in (-1.75, 1.75):
            b.cyl((x - 0.38, y, 0.47), (x + 0.38, y, 0.47), 0.45, "rubber", 18)        # idler / sprocket
            b.cyl((x - 0.40, y, 0.47), (x + 0.40, y, 0.47), 0.22, "steel", 12)         # hub
        for k in range(15):                                                            # cleats on the belt
            y = -1.70 + k * 0.243
            b.span(x - 0.40, x + 0.40, y - 0.045, y + 0.045, 0.0, 0.05, "steel")
            b.span(x - 0.40, x + 0.40, y - 0.045 + 0.02, y + 0.045 + 0.02, 0.88, 0.94, "steel")
        for y in (-0.9, 0.0, 0.9):                                                     # bottom rollers
            b.cyl((x - 0.37, y, 0.20), (x + 0.37, y, 0.20), 0.17, "steel", 12)
        b.span(x - 0.34, x + 0.34, -1.5, 1.5, 0.93, 1.02, "body")                      # track fender
    b.span(-0.95, 0.95, -1.2, 1.2, 0.35, 0.95, "steel")                                # centre frame
    b.cyl((0, 0, 0.92), (0, 0, 1.0), 0.95, "black", 28)                                # swing ring
    b.span(-0.50, 0.50, -0.50, 0.50, 0.30, 0.92, "body")                               # centre hub

    # ---- Swing: upper structure -------------------------------------------------------------
    b.bone = BONES.index("Swing")
    b.span(-1.30, 1.30, -1.55, 2.00, 1.00, 1.25, "steel")                              # deck
    b.span(-1.25, 1.25, 1.10, 2.00, 1.25, 2.40, "weight")                               # counterweight
    b.span(-1.1, 1.1, 1.20, 1.95, 2.40, 2.55, "weight")
    b.span(-1.25, 1.25, 0.00, 1.10, 1.25, 2.20, "body")                                 # engine hood
    b.span(-1.1, 1.1, 0.10, 1.00, 2.20, 2.30, "steel")
    for k in range(5):                                                                  # radiator grille slats
        b.span(-1.05 + k * 0.5, -0.80 + k * 0.5, 1.995, 2.005, 1.5, 2.0, "black")
    b.span(0.78, 1.25, -1.45, 0.00, 1.25, 1.85, "body")                                 # fuel tank
    b.span(-1.25, -0.15, -1.45, 0.00, 1.25, 3.00, "body")                               # cab shell
    b.span(-1.35, -0.05, -1.58, 0.15, 2.95, 3.07, "steel")                              # cab roof
    b.span(-1.0, -0.40, -1.47, -1.44, 1.80, 2.85, "glass")                              # front window
    b.span(-0.17, -0.14, -1.20, -0.30, 1.80, 2.85, "glass")                             # right window
    b.span(-1.27, -1.24, -1.20, -0.30, 1.80, 2.85, "glass")                             # left window
    b.span(-1.27, -1.24, -0.20, -0.05, 1.45, 2.00, "black")                             # door handle zone
    b.span(-1.15, -0.25, -0.02, 0.02, 1.9, 2.8, "glass")                                # rear window
    b.cyl((0.85, 0.55, 2.30), (0.85, 0.55, 3.30), 0.09, "black", 10)                    # exhaust pipe
    b.cyl((0.85, 0.55, 3.30), (0.85, 0.55, 3.36), 0.12, "steel", 10)
    b.cyl((-0.70, -0.8, 3.07), (-0.70, -0.8, 3.22), 0.07, "light", 10)                  # beacon on the cab
    b.span(-0.22, -0.08, -1.62, -1.55, 2.90, 2.99, "light")                             # work light
    for sx in (-1, 1):                                                                  # boom foot brackets
        b.span(0.40 + sx * 0.30 - 0.05, 0.40 + sx * 0.30 + 0.05, -0.85, -0.35, 1.25, 1.95, "body")
    b.span(0.30, 0.50, -1.05, -0.85, 1.25, 1.40, "body")                                # boom cylinder foot
    for sx in (-1, 1):                                                                  # grab handles
        b.beam((sx * 1.26, 0.2, 1.3), (sx * 1.26, 0.2, 2.1), 0.05, 0.05, "steel")
    b.span(1.25, 1.35, -0.6, 0.2, 1.25, 1.30, "steel")                                  # side step

    # ---- Boom ---------------------------------------------------------------------------------
    b.bone = BONES.index("Boom")
    b.beam(F, M, 0.42, 0.50, "body", extend=0.05)
    b.beam(M, E, 0.40, 0.42, "body", extend=0.05)
    b.box(M, (0.46, 0.55, 0.55), "body")
    for sx in (-1, 1):                                                                  # hinge plates at the tip
        b.span(0.40 + sx * 0.26 - 0.04, 0.40 + sx * 0.26 + 0.04, E.y - 0.20, E.y + 0.20, E.z - 0.32, E.z + 0.22, "body")
    sp = CYL["Stick"]["P"]                                                            # stick cylinder bracket
    for sx in (-1, 1):
        x = 0.40 + sx * 0.14
        b.prism([(M.y + 0.20, M.z), (M.y - 0.20, M.z), (sp.y - 0.12, sp.z + 0.10), (sp.y + 0.14, sp.z + 0.10)],
                x - 0.025, x + 0.025, "body")
    b.cyl((0.40 - 0.17, sp.y, sp.z), (0.40 + 0.17, sp.y, sp.z), 0.07, "steel", 10)     # bracket pin
    b.cyl((0.40 - 0.34, F.y, F.z), (0.40 + 0.34, F.y, F.z), 0.08, "steel", 10)       # foot pin
    b.cyl((0.40 - 0.34, E.y, E.z), (0.40 + 0.34, E.y, E.z), 0.08, "steel", 10)       # tip pin

    # ---- Stick ---------------------------------------------------------------------------------
    b.bone = BONES.index("Stick")
    b.beam(H, K, 0.30, 0.34, "body", extend=0.10)                                    # stick with its heel
    b.beam(E + 0.42 * (K - E), E + 0.58 * (K - E), 0.36, 0.44, "body")              # reinforcement, along the stick
    bp = CYL["Bucket"]["P"]                                                           # bucket cylinder bracket
    for sx in (-1, 1):                     # two plates from inside the stick out to the pin
        off = Vector((sx * 0.12, 0.0, 0.0))
        b.beam(bp - STICK_OUT * 0.36 + off, bp + STICK_OUT * 0.10 + off, 0.04, 0.26, "body")
    b.cyl((0.40 - 0.15, bp.y, bp.z), (0.40 + 0.15, bp.y, bp.z), 0.06, "steel", 10)    # bracket pin
    b.cyl((0.40 - 0.26, K.y, K.z), (0.40 + 0.26, K.y, K.z), 0.075, "steel", 10)        # bucket pin
    b.cyl((0.40 - 0.21, E.y, E.z), (0.40 + 0.21, E.y, E.z), 0.12, "steel", 12)         # stick eye

    # ---- Bucket --------------------------------------------------------------------------------
    b.bone = BONES.index("Bucket")
    # curved scoop: round back (arc) -> flat floor -> teeth. Drawn with the mouth towards -Y, then mirrored
    # about the pin (my()), so the round back faces outwards and the mouth and teeth face the machine (backhoe).
    arc, floor_end, lip_top, cy_, cz_ = BUCKET_PROFILE
    prof = arc + [floor_end]
    b.shell(prof, 0.06, 0.40 - 0.50, 0.40 + 0.50, "bucket", (cy_, cz_))            # scoop shell (1.0 m wide)
    for sx in (-1, 1):                                                              # side plates
        xa, xb = (0.40 + sx * 0.495, 0.40 + sx * 0.56)
        b.prism(prof[::-1] + [lip_top], min(xa, xb), max(xa, xb), "bucket")
    b.shell([lip_top, arc[0]], 0.045, 0.40 - 0.50, 0.40 + 0.50, "steel",
            (my(K.y - 0.35), mz(K.z - 0.40)))                                      # top plate
    for i in range(5):                                                              # tapered teeth
        x = 0.40 - 0.40 + i * 0.20
        tooth = [(my(K.y - 0.86), mz(K.z - 0.43)), (my(K.y - 0.86), mz(K.z - 0.59)), (TIP_REL.y + K.y, TIP_REL.z + K.z)]
        b.prism(tooth, x - 0.055, x + 0.055, "steel")
    lug = K + BUCKET_LUG_REL
    base_z = min(arc[0][1], lip_top[1]) - 0.06                       # into the top plate
    for sx in (-1, 1):                     # lugs on top of the bucket: the stick pin (K) and the cylinder (link) pin
        x = 0.40 + sx * 0.22
        b.prism([(K.y + 0.22, base_z), (K.y + 0.16, K.z + 0.14), (lug.y + 0.08, lug.z + 0.12),
                 (lug.y - 0.12, lug.z + 0.02), (lug.y - 0.14, base_z)],
                x - 0.03, x + 0.03, "bucket")
    b.cyl((0.40 - 0.27, lug.y, lug.z), (0.40 + 0.27, lug.y, lug.z), 0.06, "steel", 10)  # link pin, 2 cm out of the lugs

    # ---- cylinders -----------------------------------------------------------------------------
    for name, c in CYL.items():
        P, A = c["P"], c["A"]
        d = A - P
        u = d / d.length
        barrel, rod = CYL_LEN[name]["barrel"], CYL_LEN[name]["rod"]
        for x in CYL_X[name]:
            Px, Ax = Vector((x, P.y, P.z)), Vector((x, A.y, A.z))
            b.bone = BONES.index(name + "Cyl")
            b.cyl(Px, Px + u * barrel, 0.095, "cylinder", 14)
            b.cyl(Px - Vector((0.10, 0, 0)), Px + Vector((0.10, 0, 0)), 0.08, "steel", 10)    # pivot eye
            b.bone = BONES.index(name + "Rod")
            b.cyl(Ax - u * rod, Ax, 0.055, "chrome", 12)
            b.cyl(Ax - Vector((0.10, 0, 0)), Ax + Vector((0.10, 0, 0)), 0.075, "steel", 10)   # rod eye


def add_uv(me):
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        u_i, v_i = [i for i in range(3) if i != ax]
        coords = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
        us, vs = [c[u_i] for c in coords], [c[v_i] for c in coords]
        du, dv = max(max(us) - min(us), 1e-6), max(max(vs) - min(vs), 1e-6)
        for li, c in zip(poly.loop_indices, coords):
            uv.data[li].uv = ((c[u_i] - min(us)) / du, (c[v_i] - min(vs)) / dv)


# ---------------------------------------------------------------- armature
def make_armature(col):
    data = bpy.data.armatures.new("Excavator_Rig")
    arm = bpy.data.objects.new("Excavator_Rig", data)
    col.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    spec = {
        "Root": ((0, 0, 0.3), (0, 0, 0.9), None),
        "Swing": (SWING_PIVOT, SWING_PIVOT + Vector((0, 0, 0.7)), "Root"),
        "Boom": (F, M, "Swing"),
        "Stick": (E, K, "Boom"),
        "Bucket": (K, K + TIP_REL, "Stick"),
    }
    for name, c in CYL.items():
        P, A = c["P"], c["A"]
        u = (A - P).normalized()
        spec[name + "Cyl"] = (P, P + u * 0.5 * (A - P).length, "Root")
        spec[name + "Rod"] = (A - u * 0.5 * (A - P).length, A, "Root")
    for name in BONES:
        head, tail, parent = spec[name]
        eb = data.edit_bones.new(name)
        eb.head, eb.tail = Vector(head), Vector(tail)
        eb.roll = 0.0
        if parent:
            eb.parent = data.edit_bones[parent]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


# ---------------------------------------------------------------- animation
def smooth(t):
    return t * t * (3 - 2 * t)


def interp(keys, f):
    """keys = [(frame, (yaw, boom, stick, bucket) in degrees)]; ease-in/out between consecutive keys."""
    for (f0, v0), (f1, v1) in zip(keys, keys[1:]):
        if f0 <= f <= f1:
            t = smooth((f - f0) / (f1 - f0)) if f1 > f0 else 0.0
            return tuple(math.radians(a + (c - a) * t) for a, c in zip(v0, v1))
    return tuple(math.radians(a) for a in keys[-1][1])


# (yaw, boom, stick, bucket) in degrees; boom + = down, stick + = crowd in (towards the cab),
# bucket + = curl (teeth towards the cab, mouth up), bucket - = open / dump.
# GROUND as the boom angle: solved so the lowest bucket point is at GROUND_Z (teeth in the ground line).
GROUND, GROUND_Z = "ground", 0.02
DIG_KEYS = [
    (0, (0, 6, -28, -55)),         # reach out, bucket open, above the ground
    (16, (0, GROUND, -24, -45)),   # lower until the teeth touch the ground
    (24, (0, GROUND, -10, -35)),   # start dragging the bucket in
    (34, (0, GROUND, 6, -20)),     # crowd (stick in) - the bucket stays on the ground
    (44, (0, GROUND, 18, 5)),
    (52, (0, GROUND, 24, 40)),     # curl the bucket = grab
    (62, (0, -8, 28, 80)),         # lift, bucket full (mouth up)
    (76, (60, -6, 12, 80)),        # swing towards the dump point
    (88, (90, -6, 2, 80)),
    (96, (90, 4, -14, 80)),        # over the dump point
    (104, (90, 4, -14, -60)),      # open the bucket = dump
    (120, (0, 6, -28, -55)),       # swing back
]
SWING = [(0, (0, -8, -18, 40)), (120, (360, -8, -18, 40))]


def bucket_low(tb, ts, tk):
    """Lowest z of the bucket (outer arc, floor, teeth) in a pose (radians)."""
    Dk = pose_matrices(0.0, tb, ts, tk)[3]
    return min((Dk @ p).z for p in BUCKET_LOW_POINTS)


def solve_ground(ts, tk):
    """Boom angle (degrees) that puts the lowest bucket point on GROUND_Z (bisection, boom + = down)."""
    lo, hi = -30.0, 60.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if bucket_low(math.radians(mid), math.radians(ts), math.radians(tk)) > GROUND_Z:
            lo = mid
        else:
            hi = mid
    return round((lo + hi) / 2, 3)


DIG = [(f, (y, solve_ground(s, k) if b == GROUND else b, s, k)) for f, (y, b, s, k) in DIG_KEYS]


def _cyl_lengths():
    """Shortest and longest cylinder length over both clips -> barrel and rod lengths that always overlap."""
    joint_pt = {"Boom": F, "Stick": E, "Bucket": K}
    idx = {"Boom": 1, "Stick": 2, "Bucket": 3}
    out = {}
    for nm, c in CYL.items():
        P, A = c["P"], c["A"]
        lens = []
        for keys in (DIG, SWING):
            for f in range(CYCLE + 1):
                ang = interp(keys, f)[idx[nm]]
                lens.append(((rot_about(joint_pt[nm], ang) @ A) - P).length)
        lmin, lmax = min(lens), max(lens)
        barrel = 0.86 * lmin                       # never reaches the rod eye, even fully retracted
        rod = lmax - barrel + 0.14                 # still 14 cm inside the barrel fully extended
        out[nm] = {"min": round(lmin, 3), "max": round(lmax, 3), "rest": round((A - P).length, 3),
                   "barrel": barrel, "rod": rod, "rod_fits": rod <= lmin - 0.04}
    return out


def animate(arm):
    pose = arm.pose
    for pb in pose.bones:
        pb.rotation_mode = "QUATERNION"
    rest = {bn.name: bn.matrix_local.copy() for bn in arm.data.bones}
    parents = {bn.name: (bn.parent.name if bn.parent else None) for bn in arm.data.bones}
    stats = {"min_tip_z": 9.0, "max_reach": 0.0, "cyl": {n: [9.0, 0.0] for n in CYL}}

    def run(keys, name):
        prev = {}
        arm.animation_data_create()
        arm.animation_data.action = None
        for pb in pose.bones:
            pb.location, pb.rotation_quaternion = (0, 0, 0), (1, 0, 0, 0)
        for f in range(CYCLE + 1):
            yaw, tb, ts, tk = interp(keys, f)
            Dsw, Db, Dst, Dk = pose_matrices(yaw, tb, ts, tk)
            D = {"Root": Matrix.Identity(4), "Swing": Dsw, "Boom": Db, "Stick": Dst, "Bucket": Dk}
            joint = {"Boom": rot_about(F, tb), "Stick": rot_about(E, ts), "Bucket": rot_about(K, tk)}
            par = {"Boom": Dsw, "Stick": Db, "Bucket": Dst}
            for nm, c in CYL.items():
                P, A = c["P"], c["A"]
                Acur = joint[nm] @ A                                     # attachment in the parent's frame
                v0, v1 = A - P, Acur - P
                phi = math.atan2(v1.z, v1.y) - math.atan2(v0.z, v0.y)
                D[nm + "Cyl"] = par[nm] @ rot_about(P, phi)
                D[nm + "Rod"] = par[nm] @ Matrix.Translation(Acur) @ Matrix.Rotation(phi, 4, "X") @ Matrix.Translation(-A)
                st = stats["cyl"][nm]
                st[0], st[1] = min(st[0], v1.length), max(st[1], v1.length)
            for nm in BONES:
                p = parents[nm]
                loc_d = D[p].inverted() @ D[nm] if p else D[nm]      # delta relative to the parent bone
                basis = rest[nm].inverted() @ loc_d @ rest[nm]
                loc, rot, _ = basis.decompose()
                if nm in prev and prev[nm].dot(rot) < 0:
                    rot = -rot
                prev[nm] = rot.copy()
                pb = pose.bones[nm]
                pb.location, pb.rotation_quaternion = loc, rot
                pb.keyframe_insert("location", frame=f, group=nm)
                pb.keyframe_insert("rotation_quaternion", frame=f, group=nm)
            tip = tip_world(yaw, tb, ts, tk)
            low = bucket_low(tb, ts, tk)
            key = "min_bucket_z_dig" if name == "Dig" else "min_bucket_z_swing"
            stats[key] = round(min(stats.get(key, 9.0), low), 3)
            stats["min_tip_z"] = min(stats["min_tip_z"], tip.z) if name == "Dig" else stats["min_tip_z"]
            stats["max_reach"] = max(stats["max_reach"], abs(tip.y)) if name == "Dig" else stats["max_reach"]
        act = arm.animation_data.action
        act.name = name
        act.use_fake_user = True
        return act

    dig = run(DIG, "Dig")
    run(SWING, "Swing")
    arm.animation_data.action = dig
    for pb in pose.bones:
        pb.location, pb.rotation_quaternion = (0, 0, 0), (1, 0, 0, 0)
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.frame_start, sc.frame_end = 0, CYCLE
    sc.frame_set(0)
    stats["min_tip_z"] = round(stats["min_tip_z"], 3)
    stats["max_reach"] = round(stats["max_reach"], 3)
    stats["cyl"] = {k: [round(v[0], 3), round(v[1], 3)] for k, v in stats["cyl"].items()}
    return stats


CYL_LEN = _cyl_lengths()


# ---------------------------------------------------------------- scene
def scene_setup():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.armatures,
                  bpy.data.actions, bpy.data.collections, bpy.data.lights):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    sc.unit_settings.length_unit = "METERS"
    col = bpy.data.collections.new("Excavator")
    sc.collection.children.link(col)
    return col


def main():
    col = scene_setup()
    mats = [
        make_mat("M_ExcRubber", (0.05, 0.05, 0.055), 0.90, 0.0),
        make_mat("M_ExcSteel", (0.26, 0.27, 0.29), 0.55, 0.8),
        make_mat("M_ExcBody", (0.95, 0.62, 0.04), 0.50, 0.1),
        make_mat("M_ExcGlass", (0.42, 0.62, 0.72), 0.08, 0.0),
        make_mat("M_ExcChrome", (0.82, 0.83, 0.85), 0.22, 1.0),
        make_mat("M_ExcCylinder", (0.16, 0.17, 0.19), 0.45, 0.7),
        make_mat("M_ExcWeight", (0.20, 0.21, 0.22), 0.65, 0.4),
        make_mat("M_ExcBlack", (0.02, 0.02, 0.025), 0.80, 0.1),
        make_mat("M_ExcBucket", (0.30, 0.30, 0.32), 0.50, 0.75),
        make_mat("M_ExcLight", (1.00, 0.55, 0.08), 0.30, 0.0),
    ]
    b = Builder()
    build_mesh(b)
    bm = b.bm
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if e.is_manifold and e.calc_face_angle(0.0) > math.radians(35):
            e.smooth = False
    me = bpy.data.meshes.new("SK_Excavator")
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    add_uv(me)
    me.update()
    ob = bpy.data.objects.new("SK_Excavator", me)
    col.objects.link(ob)
    for name in BONES:
        ob.vertex_groups.new(name=name)

    arm = make_armature(col)
    ob.parent = arm
    mod = ob.modifiers.new("Armature", "ARMATURE")
    mod.object = arm

    smoke = bpy.data.objects.new("Smoke_Exhaust", None)
    smoke.empty_display_type = "SINGLE_ARROW"
    smoke.empty_display_size = 0.4
    smoke.parent = arm
    smoke.parent_type = "BONE"
    smoke.parent_bone = "Swing"
    bone = arm.data.bones["Swing"]               # bone children sit relative to the bone TAIL: cancel that offset
    smoke.matrix_parent_inverse = (arm.matrix_world @ bone.matrix_local @ Matrix.Translation((0, bone.length, 0))).inverted()
    smoke.location = (0.85, 0.55, 3.41)         # just above the exhaust pipe, rest pose, world metres
    smoke["emitter"] = "smoke"
    for k, v in (("rate", 4.0), ("radius", 0.14), ("speed", 1.4), ("life", 3.0), ("grow", 2.5), ("color", "#3b3b3f")):
        smoke[k] = v
    col.objects.link(smoke)

    stats = animate(arm)
    bpy.context.view_layer.update()
    os.makedirs(ROOT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    for o in bpy.data.objects:
        o.select_set(False)
    for o in (arm, ob, smoke):
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True, export_yup=True,
                              export_animations=True, export_animation_mode="ACTIONS", export_skins=True,
                              export_apply=False, export_extras=True)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    print("@@JSON@@" + json.dumps({
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "dimensions_m": [round(v, 3) for v in ob.dimensions], "tris": tris,
        "bones": [bn.name for bn in arm.data.bones], "actions": [a.name for a in bpy.data.actions],
        "frames": [0, CYCLE], "fps": FPS, "motion": stats,
        "dig_keys": [[f, list(v)] for f, v in DIG],
        "cylinders": {k: {kk: (round(vv, 3) if isinstance(vv, float) else vv) for kk, vv in v.items()} for k, v in CYL_LEN.items()}}))


if __name__ == "__main__":
    main()
