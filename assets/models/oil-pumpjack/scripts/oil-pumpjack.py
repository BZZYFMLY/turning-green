"""Build the 5 x 10 m oil pumpjack ("nodding donkey") with a skeleton and a pumping loop.

Inputs : none (the scene is cleared and rebuilt from scratch).
Outputs: assets/models/oil-pumpjack/oil-pumpjack.blend
         assets/models/oil-pumpjack/oil-pumpjack.glb   (skinned mesh + armature + "Pumping" clip)
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : 5 x 10 m concrete pad centred on the origin (X -2.5..2.5, Y -5..5, top z = 0.2).
         The long axis is Y. Wellhead + horsehead at the front (-Y), Samson post in the middle,
         gearbox / crank / counterweights and the electric motor at the back (+Y).
Skeleton (all bones are children of Root, only Beam -> Horsehead is nested):
         Root        static: pad, skid, Samson post, gearbox, motor, wellhead
         Beam        walking beam, rotates about X through the saddle bearing
         Horsehead   rigid child of Beam (the arc the bridle cables run over)
         Crank       crank arms + counterweights, one full turn per cycle
         Pitman      connecting rods, solved from the 4-bar linkage crank pin -> beam rear
         PolishedRod rod + carrier bar, moves up/down by R * beam_angle (arc length unwound)
         Cable       bridle cables, scaled along the bone so the top stays on the horsehead arc
Animation: action "Pumping", frames 0..96 @ 24 fps = 4.0 s (frame 96 == frame 0, so it loops seamlessly).
         The beam angle for every frame is solved from the real crank/pitman linkage, so the
         motion is kinematically consistent (no constraints needed, plain baked keys).
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py -- \
      assets/models/oil-pumpjack/scripts/oil-pumpjack.py
(run_in_blender executes this file with __name__ == "__main__".)
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

SLUG = "oil-pumpjack"
FPS = 24
CYCLE = 96                      # frames per pump stroke cycle

try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:               # executed through exec() without __file__
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

# ------------------------------------------------------------- key dimensions (m)
PAD_X, PAD_Y, PAD_T = 5.0, 10.0, 0.2
PAD_TOP = PAD_T
SKID_TOP = 0.4
P = Vector((0.0, 0.2, 5.5))             # walking-beam pivot (saddle bearing)
BEAM_REAR = 2.2                         # pivot -> rear pin distance along the beam
REAR = P + Vector((0, BEAM_REAR, 0))    # rear pin (pitman top), beam level
HH_R = 3.9                              # horsehead arc radius (centre = P)
C = Vector((0.0, 2.4, 2.0))             # crank axis
CR = 0.36                               # crank radius
PIN0 = C + Vector((0, CR, 0))           # crank pin at rest (phase 0, beam level)
LP = (REAR - PIN0).length               # pitman length
YW = P.y - HH_R - 0.03                  # wellhead / polished rod axis (y)
ZB0 = 2.75                              # carrier bar height at rest
ZT = P.z                                # cable top (tangent point on the arc)
ROD_LEN = 1.85

BONES = ["Root", "Beam", "Horsehead", "Crank", "Pitman", "PolishedRod", "Cable"]
MAT_NAMES = ["concrete", "paint", "accent", "steel", "polished", "weight", "cable", "rubber"]


# ----------------------------------------------------------------- helpers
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
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4,
                          radius1=1, radius2=1, depth=1)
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
            f.material_index = mat
            for v in f.verts:
                v[self.dl][self.bone] = 1.0

    def box(self, center, size, mat, rot=None):
        scale = Matrix.Diagonal(Vector((size[0] / CUBE_SPAN, size[1] / CUBE_SPAN,
                                        size[2] / CUBE_SPAN, 1.0)))
        r = rot if rot is not None else Matrix.Identity(4)
        before = set(self.bm.faces)
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=Matrix.Translation(center) @ r @ scale)
        self._tag(before, mat)

    def beam(self, p0, p1, sx, sy, mat, extend=0.0):
        """Rectangular bar from p0 to p1. sx/sy = the two cross-section sizes."""
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        length = d.length
        if length < 1e-4:
            return
        z = d / length
        up = Vector((0, 0, 1)) if abs(z.z) < 0.9 else Vector((0, 1, 0))
        x = up.cross(z).normalized()
        y = z.cross(x)
        rot = Matrix(((x.x, y.x, z.x, 0), (x.y, y.y, z.y, 0), (x.z, y.z, z.z, 0), (0, 0, 0, 1)))
        self.box((p0 + p1) / 2, (sx, sy, length + 2 * extend), mat, rot)

    def cyl(self, p0, p1, radius, mat, seg=12):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        if d.length < 1e-4:
            return
        quat = d.to_track_quat("Z", "Y")
        matrix = Matrix.Translation((p0 + p1) / 2) @ quat.to_matrix().to_4x4()
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=True, segments=seg,
                              radius1=radius, radius2=radius,
                              depth=d.length / CONE_DEPTH, matrix=matrix)
        self._tag(before, mat)

    def arc_pts(self, r, t0, t1, n):
        """Points on the horsehead circle (centre P, in the YZ plane), angle t from the horizontal."""
        pts = []
        for i in range(n + 1):
            t = math.radians(t0 + (t1 - t0) * i / n)
            pts.append(Vector((0.0, P.y - r * math.cos(t), P.z + r * math.sin(t))))
        return pts

    def arc_bar(self, x, r, t0, t1, n, sx, sy, mat):
        pts = self.arc_pts(r, t0, t1, n)
        for i, (a, b) in enumerate(zip(pts, pts[1:])):
            # alternate the width a little: overlapping neighbours must not share coplanar faces
            self.beam(a + Vector((x, 0, 0)), b + Vector((x, 0, 0)), sx + 0.012 * (i % 2),
                      sy + 0.012 * (i % 2), mat, extend=0.025)


def add_uv(me):
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        u_i, v_i = [i for i in range(3) if i != ax]
        coords = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
        us, vs = [c[u_i] for c in coords], [c[v_i] for c in coords]
        du, dv = max(max(us) - min(us), 1e-6), max(max(vs) - min(vs), 1e-6)
        for li, c in zip(poly.loop_indices, coords):
            uv.data[li].uv = ((c[u_i] - min(us)) / du, (c[v_i] - min(vs)) / dv)


# ----------------------------------------------------------------- geometry
def build_mesh(b, mats):
    cn, paint, acc, steel, pol, wt, cab, rub = range(8)
    ix = {n: i for i, n in enumerate(BONES)}

    # ---- Root: pad, skid, Samson post, gearbox, motor, wellhead -----------------
    b.bone = ix["Root"]
    b.box((0, 0, PAD_T / 2), (PAD_X, PAD_Y, PAD_T), cn)
    for sx in (-1, 1):                                              # skid I-beams
        b.box((sx * 1.25, 1.1, 0.3), (0.16, 4.5, 0.2), steel)
    for y in (-0.8, 0.5, 1.8, 3.2):                                 # skid cross members
        b.box((0, y, 0.3), (2.5, 0.14, 0.14), steel)
    b.box((1.95, 4.25, 0.3), (1.0, 0.9, 0.2), steel)                # motor sled
    b.beam((1.25, 3.35, 0.3), (1.95, 3.85, 0.3), 0.12, 0.18, steel)  # link skid -> sled

    # Samson post (A-frame)
    legs = {}
    for sx in (-1, 1):
        for sy in (-1, 1):
            base = Vector((sx * 1.15, P.y + sy * 1.0, SKID_TOP))
            top = Vector((sx * 0.36, P.y + sy * 0.2, 5.1))
            legs[(sx, sy)] = (base, top)
            b.beam(base, top, 0.16, 0.16, paint)
            b.box(base + Vector((0, 0, 0.04)), (0.34, 0.34, 0.08), steel)   # foot plate

    def on_leg(key, z):
        base, top = legs[key]
        return base.lerp(top, (z - base.z) / (top.z - base.z))

    for z in (1.9, 3.5):
        for sy in (-1, 1):
            b.beam(on_leg((-1, sy), z), on_leg((1, sy), z), 0.10, 0.10, paint, 0.04)
        for sx in (-1, 1):
            lo, hi = on_leg((sx, -1), z + 0.04), on_leg((sx, 1), z + 0.04)   # offset: no coplanar faces
            b.beam(lo, hi, 0.10, 0.10, paint, 0.04)
    for sx in (-1, 1):                                              # X braces on the side faces
        b.beam(on_leg((sx, -1), 1.9), on_leg((sx, 1), 3.5), 0.08, 0.08, paint)
        b.beam(on_leg((sx, 1), 1.9), on_leg((sx, -1), 3.5), 0.07, 0.07, paint)
    b.box((0, P.y, 5.05), (1.0, 0.6, 0.3), steel)                   # saddle bearing block
    for sx in (-1, 1):                                              # bearing cheek plates
        b.box((sx * 0.29, P.y, 5.55), (0.06, 0.62, 0.85), steel)
        b.cyl((sx * 0.29, P.y, 5.5), (sx * 0.33, P.y, 5.5), 0.17, steel, 16)

    # Gearbox (static) + shaft housing + input shaft/sheave + belts
    b.box((0, C.y, 1.075), (1.0, 1.3, 1.25), paint)
    b.cyl((-0.52, C.y, C.z), (0.52, C.y, C.z), 0.52, paint, 20)
    b.box((0, C.y, 0.5), (1.1, 1.4, 0.2), steel)
    b.cyl((0.5, 2.9, 0.6), (1.56, 2.9, 0.6), 0.04, polished_idx(pol), 8)
    b.cyl((1.35, 2.9, 0.6), (1.5, 2.9, 0.6), 0.22, steel, 16)       # gearbox sheave
    # electric motor
    b.cyl((1.55, 4.25, 0.7), (2.35, 4.25, 0.7), 0.30, acc, 16)
    b.cyl((1.30, 4.25, 0.7), (1.55, 4.25, 0.7), 0.05, polished_idx(pol), 8)
    b.cyl((1.35, 4.25, 0.7), (1.5, 4.25, 0.7), 0.22, steel, 16)     # motor sheave
    b.box((1.95, 4.25, 0.42), (0.7, 0.5, 0.06), steel)
    b.box((2.2, 4.25, 1.05), (0.25, 0.25, 0.15), steel)             # terminal box
    d = (Vector((0, 4.25, 0.7)) - Vector((0, 2.9, 0.6))).normalized()
    n = Vector((0, -d.z, d.y))
    for s in (-1, 1):
        for xx in (1.40, 1.47):
            b.beam(Vector((xx, 2.9, 0.6)) + n * 0.22 * s, Vector((xx, 4.25, 0.7)) + n * 0.22 * s,
                   0.05, 0.02, rub)

    # Wellhead
    b.cyl((0, YW, PAD_TOP), (0, YW, PAD_TOP + 0.12), 0.34, steel, 20)
    b.cyl((0, YW, PAD_TOP + 0.12), (0, YW, 0.75), 0.21, steel, 16)
    b.cyl((0, YW, 0.75), (0, YW, 1.40), 0.13, steel, 12)
    b.cyl((0, YW, 1.40), (0, YW, 1.68), 0.17, paint, 12)            # stuffing box
    b.cyl((0, YW, 1.68), (0, YW, 1.80), 0.09, steel, 12)
    b.cyl((0, YW, 1.0), (-2.3, YW, 1.0), 0.07, steel, 10)           # flow line
    b.cyl((-2.3, YW, 1.0), (-2.3, YW, PAD_TOP), 0.07, steel, 10)
    b.box((-0.7, YW, 1.0), (0.22, 0.22, 0.22), paint)               # gate valve
    b.cyl((-0.7, YW, 1.11), (-0.7, YW, 1.40), 0.025, steel, 6)
    b.cyl((-0.7, YW, 1.40), (-0.7, YW, 1.44), 0.15, acc, 14)        # handwheel
    b.cyl((0.13, YW, 0.95), (0.40, YW, 0.95), 0.05, steel, 8)       # annulus stub
    b.cyl((0.40, YW, 0.95), (0.40, YW, 1.10), 0.045, polished_idx(pol), 8)

    # ---- Beam -------------------------------------------------------------------
    b.bone = ix["Beam"]
    y0, y1 = P.y - 1.1, REAR.y + 0.16
    ym = (y0 + y1) / 2
    b.box((0, ym, P.z + 0.225), (0.42, y1 - y0, 0.05), paint)       # I-beam: top flange
    b.box((0, ym, P.z - 0.225), (0.42, y1 - y0, 0.05), paint)       # bottom flange
    b.box((0, ym, P.z), (0.07, y1 - y0, 0.40), paint)               # web
    for yy in (P.y - 0.5, P.y + 0.9, P.y + 1.8):                    # stiffeners
        b.box((0, yy, P.z), (0.20, 0.05, 0.41), paint)
    b.cyl((-0.5, P.y, P.z), (0.5, P.y, P.z), 0.09, polished_idx(pol), 12)   # pivot pin
    b.cyl((-0.95, REAR.y, REAR.z), (0.95, REAR.y, REAR.z), 0.07, polished_idx(pol), 10)  # rear pin
    b.box((0, REAR.y, REAR.z), (0.30, 0.12, 0.42), steel)           # equalizer lug

    # ---- Horsehead ---------------------------------------------------------------
    b.bone = ix["Horsehead"]
    b.arc_bar(0.0, 3.81, -22, 22, 12, 0.50, 0.18, acc)              # face plate
    for sx in (-1, 1):
        b.arc_bar(sx * 0.30, 3.74, -22, 22, 12, 0.05, 0.28, paint)  # cheek plates
    b.arc_bar(-0.20, 3.93, 0, 22, 8, 0.045, 0.06, cab)              # cable strip on the arc
    b.arc_bar(0.20, 3.93, 0, 22, 8, 0.045, 0.06, cab)
    top_pt = b.arc_pts(3.78, 22, 22, 1)[0]
    bot_pt = b.arc_pts(3.78, -22, -22, 1)[0]
    mid_pt = b.arc_pts(3.78, 0, 0, 1)[0]
    front = Vector((0, P.y - 1.1, P.z))
    for sx in (-1, 1):
        o = Vector((sx * 0.30, 0, 0))
        b.beam(front + Vector((sx * 0.30, 0, 0.2)), top_pt + o, 0.070, 0.14, paint, 0.03)
        b.beam(front + Vector((sx * 0.30, 0, -0.2)), bot_pt + o, 0.080, 0.14, paint, 0.03)
        b.beam(front + Vector((sx * 0.30, 0, 0)), mid_pt + o, 0.090, 0.14, paint, 0.03)
        b.beam(top_pt + o, bot_pt + o, 0.100, 0.10, paint, 0.03)
    b.box((0, P.y - 1.1, P.z), (0.5, 0.12, 0.54), paint)             # mounting block
    b.box(b.arc_pts(3.94, 22, 22, 1)[0] + Vector((0, 0.0, 0.0)), (0.5, 0.12, 0.12), steel)  # cable anchor

    # ---- Crank (arms + counterweights), both sides ---------------------------------
    b.bone = ix["Crank"]
    b.cyl((-0.95, C.y, C.z), (0.95, C.y, C.z), 0.12, polished_idx(pol), 12)  # crank shaft
    b.cyl((-1.05, PIN0.y, PIN0.z), (1.05, PIN0.y, PIN0.z), 0.07, polished_idx(pol), 10)  # crank pin
    for sx in (-1, 1):
        ya, yb = C.y - 0.80, PIN0.y + 0.22
        b.box((sx * 0.67, (ya + yb) / 2, C.z), (0.14, yb - ya, 0.46), paint)   # crank arm
        b.cyl((sx * 0.55, C.y, C.z), (sx * 0.80, C.y, C.z), 0.28, paint, 16)   # hub
        b.box((sx * 0.92, C.y - 1.0, C.z), (0.36, 0.62, 0.95), wt)             # counterweight
        b.cyl((sx * 0.92, PIN0.y, PIN0.z), (sx * 1.0, PIN0.y, PIN0.z), 0.11, steel, 12)  # pin cap

    # ---- Pitman arms -------------------------------------------------------------
    b.bone = ix["Pitman"]
    for sx in (-1, 1):
        xo = sx * 0.89
        b.beam((xo, PIN0.y, PIN0.z), (xo, REAR.y, REAR.z), 0.09, 0.20, steel)
        b.cyl((xo - 0.05, PIN0.y, PIN0.z), (xo + 0.05, PIN0.y, PIN0.z), 0.15, steel, 14)
        b.cyl((xo - 0.05, REAR.y, REAR.z), (xo + 0.05, REAR.y, REAR.z), 0.15, steel, 14)

    # ---- Polished rod + carrier bar --------------------------------------------------
    b.bone = ix["PolishedRod"]
    b.cyl((0, YW, ZB0 - ROD_LEN), (0, YW, ZB0 + 0.22), 0.03, polished_idx(pol), 10)
    b.box((0, YW, ZB0), (0.56, 0.10, 0.07), steel)                  # carrier bar
    b.box((0, YW, ZB0 + 0.075), (0.10, 0.10, 0.08), paint)          # rod clamp
    for sx in (-1, 1):
        b.box((sx * 0.20, YW, ZB0 + 0.07), (0.07, 0.07, 0.10), steel)   # cable sockets

    # ---- Bridle cables ---------------------------------------------------------------
    b.bone = ix["Cable"]
    for sx in (-1, 1):
        b.cyl((sx * 0.20, YW, ZB0 + 0.1), (sx * 0.20, YW, ZT), 0.022, cab, 6)


def polished_idx(pol):
    return pol


# ----------------------------------------------------------------- skeleton + animation
def make_armature(col):
    data = bpy.data.armatures.new("OilPumpjack_Rig")
    arm = bpy.data.objects.new("OilPumpjack_Rig", data)
    col.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    spec = {
        "Root": ((0, 0, PAD_TOP), (0, 0, PAD_TOP + 0.8), None),
        "Beam": (P, REAR, "Root"),
        "Horsehead": (P, (0, P.y - 1.5, P.z + 0.6), "Beam"),
        "Crank": (C, PIN0, "Root"),
        "Pitman": (PIN0, REAR, "Root"),
        "PolishedRod": ((0, YW, ZB0), (0, YW, ZB0 + 0.6), "Root"),
        "Cable": ((0, YW, ZB0), (0, YW, ZT), "Root"),
    }
    for name in BONES:
        head, tail, parent = spec[name]
        eb = data.edit_bones.new(name)
        eb.head, eb.tail, eb.roll = Vector(head), Vector(tail), 0.0
        if parent:
            eb.parent = data.edit_bones[parent]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def rot_about(point, angle):
    return Matrix.Translation(point) @ Matrix.Rotation(angle, 4, "X") @ Matrix.Translation(-point)


def solve_beam(phi):
    """Beam angle (rad, + = rear up / horsehead down) for crank phase phi."""
    qy, qz = C.y + CR * math.cos(phi), C.z + CR * math.sin(phi)

    def g(a):
        return math.hypot(P.y + BEAM_REAR * math.cos(a) - qy, P.z + BEAM_REAR * math.sin(a) - qz) - LP

    lo, hi = -0.6, 0.6
    for _ in range(60):
        mid = (lo + hi) / 2
        if g(mid) > 0:
            hi = mid
        else:
            lo = mid
    return (lo + hi) / 2


def animate(arm):
    pose = arm.pose
    for pb in pose.bones:
        pb.rotation_mode = "QUATERNION"
    rest = {bn.name: bn.matrix_local.copy() for bn in arm.data.bones}
    prev = {}
    L0 = ZT - ZB0
    H = Vector((0, YW, ZB0))
    stats = {"a_min": 9, "a_max": -9, "rod_min": 9, "rod_max": -9, "rod_bottom_min": 9}

    def key(name, D, frame, use_scale=False):
        basis = rest[name].inverted() @ D @ rest[name]
        loc, rot, sca = basis.decompose()
        if name in prev and prev[name].dot(rot) < 0:
            rot = -rot
        prev[name] = rot.copy()
        pb = pose.bones[name]
        pb.location, pb.rotation_quaternion = loc, rot
        pb.keyframe_insert("location", frame=frame, group=name)
        pb.keyframe_insert("rotation_quaternion", frame=frame, group=name)
        if use_scale:
            pb.scale = sca
            pb.keyframe_insert("scale", frame=frame, group=name)

    for f in range(CYCLE + 1):
        frame = f
        phi = 2 * math.pi * f / CYCLE
        a = solve_beam(phi)
        drop = HH_R * a                                    # arc length unwound at the horsehead
        pin = C + CR * Vector((0, math.cos(phi), math.sin(phi)))
        rear = P + BEAM_REAR * Vector((0, math.cos(a), math.sin(a)))
        ang = math.atan2(rear.z - pin.z, rear.y - pin.y)
        ang0 = math.atan2(REAR.z - PIN0.z, REAR.y - PIN0.y)
        s = (L0 + drop) / L0
        key("Beam", rot_about(P, a), frame)
        key("Crank", rot_about(C, phi), frame)
        key("Pitman", Matrix.Translation(pin - PIN0) @ rot_about(PIN0, ang - ang0), frame)
        key("PolishedRod", Matrix.Translation((0, 0, -drop)), frame)
        key("Cable", Matrix.Translation((0, 0, -drop)) @ Matrix.Translation(H)
            @ Matrix.Diagonal((1, 1, s, 1)) @ Matrix.Translation(-H), frame, use_scale=True)
        stats["a_min"] = min(stats["a_min"], a)
        stats["a_max"] = max(stats["a_max"], a)
        stats["rod_min"] = min(stats["rod_min"], ZB0 - drop)
        stats["rod_max"] = max(stats["rod_max"], ZB0 - drop)
        stats["rod_bottom_min"] = min(stats["rod_bottom_min"], ZB0 - drop - ROD_LEN)
        assert abs((rear - pin).length - LP) < 1e-4, "pitman length drifted"
    act = arm.animation_data.action
    act.name = "Pumping"
    act.use_fake_user = True
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.frame_start, sc.frame_end = 0, CYCLE
    sc.frame_set(0)
    return {k: round(math.degrees(v) if k.startswith("a_") else v, 3) for k, v in stats.items()}


# ----------------------------------------------------------------- scene
def scene_setup():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.armatures,
                  bpy.data.actions, bpy.data.collections, bpy.data.lights):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    sc.unit_settings.length_unit = "METERS"
    col = bpy.data.collections.new("OilPumpjack")
    sc.collection.children.link(col)
    return col


def main():
    col = scene_setup()
    mats = [
        make_mat("M_PumpConcrete", (0.60, 0.59, 0.55), 0.85, 0.0),
        make_mat("M_PumpPaint", (0.10, 0.30, 0.52), 0.50, 0.0),
        make_mat("M_PumpAccent", (0.85, 0.62, 0.08), 0.50, 0.0),
        make_mat("M_PumpSteel", (0.20, 0.21, 0.22), 0.60, 0.8),
        make_mat("M_PumpPolished", (0.80, 0.80, 0.82), 0.25, 1.0),
        make_mat("M_PumpWeight", (0.70, 0.18, 0.08), 0.65, 0.0),
        make_mat("M_PumpCable", (0.12, 0.12, 0.13), 0.55, 0.6),
        make_mat("M_PumpRubber", (0.04, 0.04, 0.045), 0.90, 0.0),
    ]
    b = Builder()
    build_mesh(b, MAT_NAMES.index("polished"))
    bm = b.bm
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if e.is_manifold and e.calc_face_angle(0.0) > math.radians(35):
            e.smooth = False
    me = bpy.data.meshes.new("SK_OilPumpjack")
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    add_uv(me)
    me.update()
    ob = bpy.data.objects.new("SK_OilPumpjack", me)
    col.objects.link(ob)
    for name in BONES:
        ob.vertex_groups.new(name=name)

    arm = make_armature(col)
    ob.parent = arm
    mod = ob.modifiers.new("Armature", "ARMATURE")
    mod.object = arm

    stats = animate(arm)

    bpy.context.view_layer.update()
    os.makedirs(ROOT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    for o in bpy.data.objects:
        o.select_set(False)
    arm.select_set(True)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = arm
    kw = dict(filepath=GLB_PATH, export_format="GLB", use_selection=True, export_yup=True,
              export_animations=True, export_animation_mode="ACTIONS", export_skins=True,
              export_apply=False)
    bpy.ops.export_scene.gltf(**kw)

    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    info = {
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "dimensions_m": [round(v, 3) for v in ob.dimensions], "tris": tris,
        "bones": [bn.name for bn in arm.data.bones], "frames": [0, CYCLE], "fps": FPS,
        "motion": stats,
    }
    print("@@JSON@@" + json.dumps(info))
    assert abs(ob.dimensions.x - PAD_X) < 1e-3 and abs(ob.dimensions.y - PAD_Y) < 1e-3, ob.dimensions
    assert stats["rod_bottom_min"] > PAD_TOP, "polished rod would poke through the pad"


if __name__ == "__main__":
    main()
