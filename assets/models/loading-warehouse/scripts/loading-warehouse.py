"""Twin loading warehouse (berakodo raktar): two 10 x 10 m bays on one concrete apron.

Inputs : none (the scene is cleared and rebuilt from scratch).
Outputs: assets/models/loading-warehouse/loading-warehouse.blend
         assets/models/loading-warehouse/loading-warehouse.glb
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : complex centred on X=0, the gate (front) face at Y=0, trucks arrive from -Y.
         Bay A (x -10.5..-0.5): roller gate OPEN, racks and pallets visible inside.
         Bay B (x   0.5..10.5): roller gate CLOSED.
         Apron slab x -11..11, y -12..10.5, top at z=0.15 (parking lines, curb, joints).
Style  : chunky low-poly flat colours like the factory / truck models: brick-salmon walls,
         grey concrete trim, blue roller gates, yellow safety details, steel-blue roof.
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py -- \
      assets/models/loading-warehouse/scripts/loading-warehouse.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

SLUG = "loading-warehouse"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

W = D = 10.0          # bay outer size (X, Y)
HH = 6.0              # wall height to the cornice
RIDGE = 7.5           # roof ridge height
WT = 0.25             # wall thickness
GAP = 1.0             # gap between the two bays
GATE_W, GATE_H = 4.5, 4.2
OV = 0.4              # roof overhang
SLAB = 0.15           # apron thickness (bays stand on top of it)
GX0, GX1 = (W - GATE_W) / 2, (W + GATE_W) / 2


# ----------------------------------------------------------------- helpers
def srgb(r, g, b):
    def c(u):
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)


def make_mat(name, rgb, rough, metal=0.0):
    mat = bpy.data.materials.new(name)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = srgb(*rgb)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    mat.diffuse_color = (*rgb, 1.0)
    return mat


MATS = {  # name -> (rgb, roughness, metallic); order = material slot order
    "brick": ((0.68, 0.50, 0.43), 0.80, 0.0),
    "concrete": ((0.60, 0.60, 0.57), 0.85, 0.0),
    "roof": ((0.36, 0.42, 0.48), 0.45, 0.6),
    "steel": ((0.17, 0.18, 0.20), 0.45, 0.8),
    "gate": ((0.25, 0.45, 0.60), 0.45, 0.5),
    "yellow": ((0.90, 0.74, 0.16), 0.50, 0.0),
    "glass": ((0.55, 0.72, 0.82), 0.10, 0.0),
    "wood": ((0.62, 0.45, 0.28), 0.80, 0.0),
    "carton": ((0.72, 0.57, 0.36), 0.85, 0.0),
    "rack_blue": ((0.20, 0.35, 0.60), 0.50, 0.3),
    "rack_orange": ((0.85, 0.45, 0.12), 0.50, 0.3),
    "lamp": ((1.00, 0.85, 0.50), 0.30, 0.0),
    "asphalt": ((0.20, 0.20, 0.21), 0.90, 0.0),
}
MI = {n: i for i, n in enumerate(MATS)}


def measure():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    cube = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts)
    bm.clear()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4,
                          radius1=1, radius2=1, depth=1)
    cone = max(v.co.z for v in bm.verts) - min(v.co.z for v in bm.verts)
    bm.free()
    return cube, cone


CUBE_SPAN, CONE_DEPTH = measure()


def box(bm, center, size, mat, quat=None):
    s = Vector((size[0] / CUBE_SPAN, size[1] / CUBE_SPAN, size[2] / CUBE_SPAN))
    rot = quat.to_matrix().to_4x4() if quat else Matrix.Identity(4)
    m = Matrix.Translation(center) @ rot @ Matrix.Diagonal(s.to_4d())
    before = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    for f in bm.faces:
        if f not in before:
            f.material_index = MI[mat]


def span(bm, x0, x1, y0, y1, z0, z1, mat):
    """Axis-aligned box from min/max coordinates."""
    box(bm, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), mat)


def cyl(bm, p0, p1, radius, segments, mat):
    d = Vector(p1) - Vector(p0)
    q = d.to_track_quat("Z", "Y")
    m = Matrix.Translation((Vector(p0) + Vector(p1)) / 2) @ q.to_matrix().to_4x4()
    before = set(bm.faces)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=segments,
                          radius1=radius, radius2=radius, depth=d.length / CONE_DEPTH, matrix=m)
    for f in bm.faces:
        if f not in before:
            f.material_index = MI[mat]


def wbox(bm, face, a, z0, z1, along, out0, out1, mat):
    """Box on a wall face. face: L(x=0) R(x=W) F(y=0) B(y=D); a: position along the wall;
    out0..out1: outward offset range (negative = sunk into the wall)."""
    if face in "LR":
        lo, hi = (-out1, -out0) if face == "L" else (W + out0, W + out1)
        span(bm, lo, hi, a - along / 2, a + along / 2, z0, z1, mat)
    else:
        lo, hi = (-out1, -out0) if face == "F" else (D + out0, D + out1)
        span(bm, a - along / 2, a + along / 2, lo, hi, z0, z1, mat)


def add_uv(me):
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


def finish(name, bm, mats, col):
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    used = sorted({f.material_index for f in bm.faces})          # keep only the slots in use
    for f in bm.faces:
        f.material_index = used.index(f.material_index)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    add_uv(me)
    me.validate(clean_customdata=False)
    ob = bpy.data.objects.new(name, me)
    for i in used:
        ob.data.materials.append(mats[i])
    col.objects.link(ob)
    return ob


# ----------------------------------------------------------------- bay parts
def window(bm, face, a, z, w=1.3, h=0.9):
    """Glass pane with a four-bar frame and a sill on a wall face."""
    wbox(bm, face, a, z - h / 2, z + h / 2, w - 0.04, -0.05, 0.02, "glass")
    wbox(bm, face, a, z + h / 2, z + h / 2 + 0.08, w + 0.2, -0.05, 0.07, "concrete")        # head
    wbox(bm, face, a, z - h / 2 - 0.10, z - h / 2, w + 0.3, -0.05, 0.12, "concrete")        # sill
    for side in (-1, 1):
        wbox(bm, face, a + side * (w / 2 + 0.05), z - h / 2, z + h / 2, 0.10, -0.05, 0.07, "concrete")
    wbox(bm, face, a, z - 0.03, z + 0.03, w - 0.10, 0.0, 0.05, "concrete")                          # mullion


def lamp(bm, face, a, z):
    wbox(bm, face, a, z - 0.12, z + 0.12, 0.30, 0.0, 0.10, "steel")
    wbox(bm, face, a, z - 0.08, z + 0.08, 0.22, 0.10, 0.17, "lamp")


def pallet(bm, x, y, cartons=True, z0=0.0):
    span(bm, x - 0.6, x + 0.6, y - 0.4, y + 0.4, z0 + 0.10, z0 + 0.15, "wood")
    for dx in (-0.54, 0.0, 0.54):
        span(bm, x + dx - 0.06, x + dx + 0.06, y - 0.4, y + 0.4, z0, z0 + 0.10, "wood")
    if cartons:
        for ix in (-0.3, 0.3):
            for iy in (-0.2, 0.2):
                for k in range(2):
                    span(bm, x + ix - 0.27, x + ix + 0.27, y + iy - 0.17, y + iy + 0.17,
                         z0 + 0.14 + k * 0.40, z0 + 0.14 + k * 0.40 + 0.41, "carton")


def rack(bm, x0, x1, y0, y1):
    n_bays = 2
    xs = [x0 + (x1 - x0) * i / n_bays for i in range(n_bays + 1)]
    for x in xs:
        for y in (y0, y1):
            span(bm, x - 0.05, x + 0.05, y - 0.05, y + 0.05, 0.0, 4.0, "rack_blue")
    for z in (1.1, 2.4, 3.7):
        for y in (y0, y1):
            span(bm, x0, x1, y - 0.04, y + 0.04, z, z + 0.14, "rack_orange")
        span(bm, x0 + 0.05, x1 - 0.05, y0, y1, z + 0.06, z + 0.12, "wood")      # shelf deck
    for i in range(n_bays):
        xc = (xs[i] + xs[i + 1]) / 2
        for z in (0.0, 1.1, 2.4):                       # floor level + two beam levels
            base = -0.01 if z == 0.0 else z + 0.11      # cartons sink 1 cm into the shelf deck
            for dx in (-1.0, 0.0, 1.0):
                if abs(dx) > (xs[i + 1] - xs[i]) / 2 - 0.4:
                    continue
                span(bm, xc + dx - 0.4, xc + dx + 0.4, (y0 + y1) / 2 - 0.35, (y0 + y1) / 2 + 0.35,
                     base, base + 0.71, "carton")


def build_gate(bm, open_gate):
    # steel frame: jambs + header, plus a dock plate and bumpers in front of the opening
    for x0, x1 in ((GX0 - 0.16, GX0 + 0.02), (GX1 - 0.02, GX1 + 0.16)):
        span(bm, x0, x1, -0.07, 0.20, -0.02, GATE_H + 0.20, "steel")
    span(bm, GX0 - 0.18, GX1 + 0.18, -0.07, 0.20, GATE_H - 0.03, GATE_H + 0.25, "steel")
    span(bm, GX0 + 0.1, GX1 - 0.1, -0.9, 0.05, -0.04, 0.05, "steel")                    # dock plate
    for x in (GX0 - 0.5, GX1 + 0.5):                                                    # bumpers
        span(bm, x - 0.2, x + 0.2, -0.22, -0.02, 0.5, 1.1, "steel")
    inner_w = GATE_W - 0.12
    if open_gate:
        # roller guides inside the opening + the rolled-up door coil under the lintel
        for x in (GX0 + 0.02, GX1 - 0.12):
            span(bm, x, x + 0.10, 0.10, 0.20, 0.0, GATE_H - 0.03, "steel")
        cyl(bm, (GX0 + 0.12, 0.62, GATE_H + 0.42), (GX1 - 0.12, 0.62, GATE_H + 0.42), 0.34, 14, "gate")
        for x in (GX0 + 0.05, GX1 - 0.15):
            span(bm, x, x + 0.10, 0.25, 0.80, GATE_H + 0.02, GATE_H + 0.86, "steel")
    else:
        x0, x1 = GX0 + 0.06, GX1 - 0.06
        span(bm, x0, x1, 0.08, 0.15, 0.06, GATE_H - 0.08, "gate")
        for k in range(1, 14):                                                          # slat ribs
            z = k * 0.30
            if z < GATE_H - 0.15:
                span(bm, x0 + 0.02, x1 - 0.02, 0.04, 0.08, z - 0.03, z + 0.03, "steel")
        for i in range(4):                                                              # vision panels
            xc = x0 + (inner_w * (i + 0.5) / 4)
            span(bm, xc - 0.45, xc + 0.45, -0.01, 0.09, 3.40, 3.75, "glass")
        span(bm, x0 + 0.04, x1 - 0.04, 0.02, 0.09, 0.05, 0.22, "yellow")                              # safety strip
        span(bm, x0 + 1.9, x0 + 2.05, 0.02, 0.09, 0.9, 1.4, "steel")                    # pull handle


def build_bay(name, open_gate, personnel_face, mats, col):
    bm = bmesh.new()
    top = HH + 0.05
    # walls: sides full length, back and front strips between them, lintel over the gate
    span(bm, 0, WT, 0, D, 0, top, "brick")
    span(bm, W - WT, W, 0, D, 0, top, "brick")
    span(bm, WT, W - WT, D - WT, D, 0, top, "brick")
    span(bm, WT, GX0, 0, WT, 0, top, "brick")
    span(bm, GX1, W - WT, 0, WT, 0, top, "brick")
    span(bm, GX0, GX1, 0, WT, GATE_H, top, "brick")
    # plinth (heights differ by 2 cm per side so overlapping corners never share a plane)
    span(bm, -0.05, GX0 - 0.18, -0.05, 0.1, -0.02, 0.60, "concrete")
    span(bm, GX1 + 0.18, W + 0.05, -0.05, 0.1, -0.02, 0.60, "concrete")
    span(bm, -0.05, 0.1, 0.1, D - 0.1, -0.04, 0.58, "concrete")
    span(bm, W - 0.1, W + 0.05, 0.1, D - 0.1, -0.04, 0.58, "concrete")
    span(bm, -0.05, W + 0.05, D - 0.1, D + 0.05, -0.06, 0.56, "concrete")
    # cornice slab, gables and roof
    span(bm, -0.12, W + 0.12, -0.12, D + 0.12, HH, HH + 0.2, "concrete")
    m = (RIDGE - 0.1 - (HH + 0.12)) / (W / 2)
    for y0, y1 in ((0.0, WT), (D - WT, D)):
        verts = [(0, HH + 0.05), (W, HH + 0.05), (W, HH + 0.09), (W / 2, RIDGE - 0.13), (0, HH + 0.09)]
        va = [bm.verts.new((x, y0, z)) for x, z in verts]
        vb = [bm.verts.new((x, y1, z)) for x, z in verts]
        faces = [bm.faces.new(va[::-1]), bm.faces.new(vb)]
        n = len(verts)
        for i in range(n):
            faces.append(bm.faces.new((va[i], va[(i + 1) % n], vb[(i + 1) % n], vb[i])))
        for f in faces:
            f.material_index = MI["brick"]
    # gable vents (front and back)
    for face in "FB":
        wbox(bm, face, W / 2, HH + 0.55, HH + 1.25, 1.4, -0.05, 0.05, "glass")
        for k in range(3):
            wbox(bm, face, W / 2, HH + 0.65 + k * 0.22, HH + 0.69 + k * 0.22, 1.4, 0.05, 0.09, "steel")
    theta = math.atan(m)
    xa = -OV
    za = HH + 0.12 + m * xa
    u_end = (W / 2 - xa) / math.cos(theta)
    t = 0.14
    ylen = D + 2 * OV

    def on_roof(side, u, h):
        """World-local point at distance u along the panel bottom line and h along its normal."""
        x = xa + u * math.cos(theta) - h * math.sin(theta)
        z = za + u * math.sin(theta) + h * math.cos(theta)
        return (x if side < 0 else W - x), z

    for side in (-1, 1):
        q = Quaternion((0, 1, 0), -theta * (1 if side < 0 else -1))
        cx, cz = on_roof(side, u_end / 2, t / 2)
        box(bm, (cx, D / 2, cz), (u_end, ylen, t), "roof", q)
        for k in range(10):                                         # corrugation ribs
            y = 0.5 + k
            if abs(y - 3.0) < 0.9 or abs(y - 7.0) < 0.9:
                continue
            cx, cz = on_roof(side, u_end / 2 - 0.1, t + 0.025)
            box(bm, (cx, y, cz), (u_end - 0.3, 0.08, 0.05), "roof", q)
        for y in (3.0, 7.0):                                        # skylights
            cx, cz = on_roof(side, u_end * 0.55, t / 2)
            box(bm, (cx, y, cz), (1.8, 1.6, t + 0.08), "glass", q)
        gx, gz = on_roof(side, 0.05, -0.12)                         # gutter at the eave
        span(bm, gx - 0.09, gx + 0.09, -OV, D + OV, gz - 0.07, gz + 0.07, "steel")
        outward = -1 if side < 0 else 1
        for y in (0.7, D - 0.7):                                    # downpipes + wall brackets
            px = gx
            cyl(bm, (px, y, gz - 0.05), (px, y, -0.02), 0.05, 8, "steel")
            wall_x = 0.0 if side < 0 else W
            for z in (2.0, 4.0):
                span(bm, min(px, wall_x), max(px, wall_x), y - 0.04, y + 0.04, z - 0.04, z + 0.04, "steel")
    cx, cz = on_roof(-1, u_end, t + 0.03)
    span(bm, W / 2 - 0.4, W / 2 + 0.4, -OV, D + OV, cz - 0.06, cz + 0.12, "steel")         # ridge cap
    for y in (2.5, 7.5):                                                                      # vents
        span(bm, W / 2 - 0.35, W / 2 + 0.35, y - 0.3, y + 0.3, cz + 0.10, cz + 0.52, "roof")
        span(bm, W / 2 - 0.45, W / 2 + 0.45, y - 0.4, y + 0.4, cz + 0.50, cz + 0.56, "steel")
    # piers (corner + every 2.5 m on the sides/back) with windows between them
    for face in "LR":
        for y in (0, 2.5, 5, 7.5, 10):
            wbox(bm, face, y, 0.55, HH + 0.1, 0.30, -0.2, 0.08, "concrete")
    for x in (2.5, 5, 7.5):
        wbox(bm, "B", x, 0.55, HH + 0.1, 0.30, -0.2, 0.08, "concrete")
    for a in (1.25, 3.75, 6.25, 8.75):
        for face in "LR":
            if face == personnel_face and a == 1.25:
                continue
            window(bm, face, a, 4.2)
        window(bm, "B", a, 4.2)
    # personnel door with a step and a lamp
    wbox(bm, personnel_face, 1.25, -0.01, 2.1, 1.0, -0.05, 0.06, "steel")
    wbox(bm, personnel_face, 1.25, 0.01, 0.12, 1.5, 0.06, 0.6, "concrete")
    wbox(bm, personnel_face, 1.25, 2.1, 2.2, 1.2, -0.05, 0.10, "concrete")
    lamp(bm, personnel_face, 1.25, 2.6)
    # front: gate, number plate, lamps
    build_gate(bm, open_gate)
    wbox(bm, "F", W / 2, GATE_H + 0.45, GATE_H + 1.05, 1.5, 0.0, 0.07, "steel")
    wbox(bm, "F", W / 2, GATE_H + 0.50, GATE_H + 0.62, 1.3, 0.07, 0.10, "yellow")
    lamp(bm, "F", 1.4, GATE_H - 0.5)
    lamp(bm, "F", W - 1.4, GATE_H - 0.5)
    for x in (GX0 - 0.55, GX1 + 0.55):                         # safety bollards
        cyl(bm, (x, -1.1, 0.0), (x, -1.1, 1.0), 0.12, 10, "yellow")
        cyl(bm, (x, -1.1, 0.55), (x, -1.1, 0.68), 0.125, 10, "steel")
    # interior (visible through the open gate)
    if open_gate:
        rack(bm, 0.9, W - 0.9, D - 1.8, D - 0.8)
        pallet(bm, 2.0, 3.2)
        pallet(bm, 2.0, 4.8)
        pallet(bm, 8.0, 3.2)
        pallet(bm, 8.0, 4.8, cartons=False)
        for ix in (-0.3, 0.3):
            span(bm, 8.0 + ix - 0.27, 8.0 + ix + 0.27, 4.6, 5.0, 0.14, 0.55, "carton")
    return finish(name, bm, mats, col)


def build_apron(mats, col):
    bm = bmesh.new()
    x0, x1 = -(W + GAP / 2 + 0.5), W + GAP / 2 + 0.5
    span(bm, x0, x1, -12.0, 10.5, 0.0, SLAB, "concrete")
    span(bm, x0 + 0.05, x1 - 0.05, -11.95, -11.65, SLAB, SLAB + 0.05, "yellow")           # curb
    for cx in (-(W + GAP) / 2, (W + GAP) / 2):                                             # lane lines
        for dx in (-2.7, 2.7):
            span(bm, cx + dx - 0.06, cx + dx + 0.06, -11.4, -1.4, SLAB - 0.01, SLAB + 0.02, "yellow")
        span(bm, cx - 2.64, cx + 2.64, -1.72, -1.6, SLAB - 0.01, SLAB + 0.02, "yellow")      # stop line
    for y in (-4.0, -8.0):                                                                  # expansion joints
        span(bm, x0 + 0.02, x1 - 0.02, y - 0.02, y + 0.02, SLAB - 0.005, SLAB + 0.005, "asphalt")
    for ya, yb in ((-11.6, -8.03), (-7.97, -4.03), (-3.97, -0.2)):
        span(bm, -0.02, 0.02, ya, yb, SLAB - 0.005, SLAB + 0.005, "asphalt")
    return finish("SM_Warehouse_Apron", bm, mats, col)


def main():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.collections, bpy.data.lights,
                  bpy.data.cameras):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    col = bpy.data.collections.new("LoadingWarehouse")
    sc.collection.children.link(col)
    mats = [make_mat("M_" + n.title().replace("_", ""), *v) for n, v in MATS.items()]

    apron = build_apron(mats, col)
    bay_a = build_bay("SM_Warehouse_A", True, "L", mats, col)
    bay_a.location = (-(W + GAP / 2), 0.0, SLAB)
    bay_b = build_bay("SM_Warehouse_B", False, "R", mats, col)
    bay_b.location = (GAP / 2, 0.0, SLAB)

    bpy.context.view_layer.update()
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    os.makedirs(ROOT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    for o in bpy.data.objects:
        o.select_set(False)
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True)
    print("@@JSON@@" + json.dumps({
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "tris": {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes},
        "dimensions": {o.name: [round(v, 3) for v in o.dimensions] for o in meshes},
    }))


if __name__ == "__main__":
    main()
