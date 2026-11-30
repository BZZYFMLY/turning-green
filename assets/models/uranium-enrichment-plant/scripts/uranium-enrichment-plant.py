"""10 x 15 m uranium enrichment plant (gas-centrifuge cascade hall) - stylised low-poly game building.

Inputs : none (the scene is cleared and rebuilt from scratch).
Outputs: assets/models/uranium-enrichment-plant/uranium-enrichment-plant.blend
         assets/models/uranium-enrichment-plant/uranium-enrichment-plant.glb   (mesh + Smoke_Stack empty)
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : concrete pad 10 x 15 m centred on the origin (X -5..5, Y -7.5..7.5, top z = 0.15). Gate side = -Y.
         Cascade hall (gable roof, clerestory windows, roller door, roof vents) on the left/back,
         control building and guard hut at the front-left, a yard with four UF6 transport cylinders on
         cradles (right), two chiller units with fans, a pipe run between hall and chillers, a
         transformer, a red/white striped exhaust stack (13 m) and a perimeter fence with a gate gap.
         Radiation warning signs (yellow board + black disc) at the gate and above the hall door.
Smoke  : Smoke_Stack empty above the stack mouth (steam: light grey, custom props for the game).
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/uranium-enrichment-plant/scripts/uranium-enrichment-plant.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

SLUG = "uranium-enrichment-plant"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

PX, PY = 10.0, 15.0
PAD = 0.15                     # concrete pad top
MATS = {
    "concrete": ((0.58, 0.58, 0.55), 0.90, 0.0),
    "road": ((0.20, 0.21, 0.22), 0.90, 0.0),
    "wall": ((0.82, 0.82, 0.79), 0.75, 0.0),
    "plinth": ((0.40, 0.41, 0.42), 0.85, 0.0),
    "roof": ((0.26, 0.29, 0.33), 0.60, 0.4),
    "glass": ((0.40, 0.62, 0.74), 0.08, 0.0),
    "door": ((0.30, 0.34, 0.40), 0.55, 0.6),
    "steel": ((0.62, 0.64, 0.67), 0.40, 0.9),
    "dark": ((0.10, 0.11, 0.12), 0.70, 0.3),
    "red": ((0.78, 0.10, 0.08), 0.55, 0.0),
    "white": ((0.93, 0.93, 0.91), 0.60, 0.0),
    "yellow": ((0.96, 0.78, 0.08), 0.55, 0.0),
    "fence": ((0.50, 0.52, 0.54), 0.50, 0.8),
    "paint": ((0.14, 0.34, 0.27), 0.50, 0.0),
    "ceramic": ((0.78, 0.84, 0.88), 0.22, 0.0),
    "cylinder": ((0.64, 0.66, 0.64), 0.45, 0.6),
    "blue": ((0.12, 0.30, 0.55), 0.55, 0.0),
}
MI = {n: i for i, n in enumerate(MATS)}


def srgb(r, g, b):
    def c(u):
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)


def make_mat(name, rgb, rough, metal):
    mat = bpy.data.materials.new("M_" + name.title())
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
    def __init__(self):
        self.bm = bmesh.new()

    def _tag(self, before, mat):
        for f in [f for f in self.bm.faces if f not in before]:
            f.material_index = MI[mat]

    def box(self, x0, x1, y0, y1, z0, z1, mat):
        s = Matrix.Diagonal(Vector(((x1 - x0) / CUBE_SPAN, (y1 - y0) / CUBE_SPAN, (z1 - z0) / CUBE_SPAN, 1.0)))
        before = set(self.bm.faces)
        bmesh.ops.create_cube(self.bm, size=1.0,
                              matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ s)
        self._tag(before, mat)

    def cyl(self, p0, p1, radius, mat, seg=16, radius2=None):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        if d.length < 1e-4:
            return
        quat = d.to_track_quat("Z", "Y")
        matrix = Matrix.Translation((p0 + p1) / 2) @ quat.to_matrix().to_4x4()
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=radius,
                              radius2=radius if radius2 is None else radius2, depth=d.length / CONE_DEPTH,
                              matrix=matrix)
        self._tag(before, mat)

    def prism_y(self, pts, y0, y1, mat):
        """Gable / extrusion along Y: outline `pts` (list of (x, z)) extruded from y0 to y1."""
        before = set(self.bm.faces)
        a = [self.bm.verts.new((x, y0, z)) for x, z in pts]
        b = [self.bm.verts.new((x, y1, z)) for x, z in pts]
        self.bm.faces.new(a)
        self.bm.faces.new(b[::-1])
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            self.bm.faces.new((a[i], a[j], b[j], b[i]))
        self._tag(before, mat)


def sign(b, x, y, z, facing_y=-1, size=0.5):
    """Radiation warning sign: yellow board with a black disc, facing -Y (facing_y = -1) or +Y."""
    h = size / 2
    b.box(x - h, x + h, y - 0.02, y + 0.02, z - h, z + h, "yellow")
    f = facing_y
    b.cyl((x, y + f * 0.01, z), (x, y + f * 0.035, z), size * 0.32, "dark", 16)
    b.cyl((x, y + f * 0.03, z), (x, y + f * 0.047, z), size * 0.08, "yellow", 12)


def build(b):
    # ---- pad + service road ---------------------------------------------------------------
    b.box(-PX / 2, PX / 2, -PY / 2, PY / 2, 0.0, PAD, "concrete")
    b.box(-1.4, 0.6, -PY / 2, -0.6, PAD, PAD + 0.02, "road")                       # entrance road to the hall door

    # ---- cascade hall ----------------------------------------------------------------------
    X0, X1, Y0, Y1, WH = -4.6, 2.0, -0.6, 6.8, 5.0
    b.box(X0 - 0.05, X1 + 0.05, Y0 - 0.05, Y1 + 0.05, PAD, PAD + 0.45, "plinth")
    b.box(X0, X1, Y0, Y1, PAD + 0.45, WH, "wall")
    for i in range(5):                                                             # pilasters
        y = Y0 + i * 1.85
        for xx in (X0, X1):
            s = -1 if xx == X0 else 1
            b.box(xx - 0.1 if s < 0 else xx, xx if s < 0 else xx + 0.1, y - 0.15, y + 0.15, PAD + 0.45, WH, "plinth")
    for i in range(4):                                                             # clerestory windows
        yc = Y0 + 0.925 + i * 1.85
        for xx, s in ((X0, -1), (X1, 1)):
            b.box(xx - 0.03 if s < 0 else xx - 0.02, xx + 0.02 if s < 0 else xx + 0.03, yc - 0.5, yc + 0.5, 3.5, 4.4, "glass")
    cx = (X0 + X1) / 2
    b.prism_y([(X0 - 0.25, WH), (X1 + 0.25, WH), (cx, 6.6)], Y0 - 0.25, Y1 + 0.25, "roof")      # gable roof
    for k in range(3):                                                             # roof vents on the ridge
        yv = Y0 + 1.6 + k * 2.4
        b.box(cx - 0.4, cx + 0.4, yv - 0.4, yv + 0.4, 6.2, 6.85, "steel")
        b.box(cx - 0.5, cx + 0.5, yv - 0.5, yv + 0.5, 6.85, 6.95, "dark")
    # front: roller door + hazard lintel + sign
    b.box(-2.9, -0.2, Y0 - 0.05, Y0 + 0.02, PAD + 0.45, PAD + 3.6, "door")
    b.box(-3.0, -0.1, Y0 - 0.07, Y0 + 0.01, PAD + 3.6, PAD + 3.8, "yellow")
    for k in range(7):
        b.box(-2.8 + k * 0.38, -2.78 + k * 0.38 + 0.02, Y0 - 0.07, Y0 - 0.05, PAD + 0.9, PAD + 3.5, "steel")
    sign(b, -1.55, Y0 - 0.06, 4.45, -1, 0.7)
    b.box(X0 + 0.2, X0 + 1.4, Y0 - 0.05, Y0 + 0.02, PAD + 0.45, PAD + 2.2, "blue")    # personnel door
    b.box(X0 + 0.2, X0 + 1.4, Y0 - 0.07, Y0 + 0.0, PAD + 2.2, PAD + 2.35, "steel")

    # ---- control building + guard hut -----------------------------------------------------------
    b.box(-4.6, -1.2, -5.0, -1.6, PAD, 3.4, "wall")
    b.box(-4.75, -1.05, -5.15, -1.45, 3.37, 3.58, "roof")
    for xc in (-3.7, -2.1):
        b.box(xc - 0.5, xc + 0.5, -5.03, -4.99, 1.5, 2.5, "glass")
        b.box(xc - 0.55, xc + 0.55, -5.05, -5.0, 1.4, 1.5, "plinth")
    b.box(-1.21, -1.17, -3.6, -2.7, PAD, 2.3, "door")
    b.box(-4.6, -1.2, -5.01, -4.98, 3.0, 3.3, "blue")
    b.box(-3.8, -2.4, -6.6, -5.4, PAD, 2.4, "wall")                                  # guard hut
    b.box(-3.95, -2.25, -6.75, -5.25, 2.37, 2.55, "roof")
    b.box(-3.5, -2.7, -6.63, -6.58, 1.1, 1.9, "glass")
    b.box(-2.41, -2.37, -6.2, -5.7, PAD, 2.0, "door")

    # ---- UF6 transport cylinders (yard, right) -----------------------------------------------------
    for xc in (3.2, 4.25):
        for yc in (-3.3, -0.4):
            zc = PAD + 0.12 + 0.45
            b.box(xc - 0.4, xc + 0.4, yc - 1.0, yc - 0.8, PAD, PAD + 0.2, "plinth")          # cradle feet
            b.box(xc - 0.4, xc + 0.4, yc + 0.8, yc + 1.0, PAD, PAD + 0.2, "plinth")
            b.cyl((xc, yc - 1.3, zc), (xc, yc + 1.3, zc), 0.45, "cylinder", 20)
            for dy in (-0.9, 0.9):
                b.cyl((xc, yc + dy - 0.07, zc), (xc, yc + dy + 0.07, zc), 0.465, "yellow", 20)   # ID bands
            b.cyl((xc, yc - 1.36, zc), (xc, yc - 1.3, zc), 0.30, "steel", 12)                 # valve end
            b.cyl((xc, yc + 1.3, zc), (xc, yc + 1.36, zc), 0.30, "steel", 12)

    # ---- chillers + pipe run ------------------------------------------------------------------------
    for yc in (2.7, 4.7):
        b.box(2.75, 4.65, yc - 0.85, yc + 0.85, PAD, 1.65, "steel")
        for k in range(5):                                                                       # louvres
            b.box(4.64, 4.68, yc - 0.65, yc + 0.65, 0.4 + k * 0.22, 0.5 + k * 0.22, "dark")
        b.cyl((3.7, yc, 1.65), (3.7, yc, 1.72), 0.62, "dark", 20)                                # fan guard
        b.cyl((3.7, yc, 1.72), (3.7, yc, 1.78), 0.12, "steel", 10)
        b.cyl((2.0, yc, 0.9), (2.8, yc, 0.9), 0.12, "steel", 12)                                 # pipes hall -> chiller
        b.cyl((2.0, yc + 0.35, 1.3), (2.8, yc + 0.35, 1.3), 0.09, "yellow", 10)
        b.box(2.4, 2.5, yc - 0.2, yc + 0.2, PAD, 0.78, "steel")                                  # pipe support
    b.box(2.7, 2.78, 3.2, 4.2, PAD, 0.5, "plinth")

    # ---- exhaust stack (red/white bands) -----------------------------------------------------------------
    sx, sy = 3.7, 6.5
    b.box(sx - 0.7, sx + 0.7, sy - 0.7, sy + 0.7, PAD, 0.6, "plinth")
    r0, r1, zb, zt = 0.50, 0.32, 0.6, 13.0
    nb = 8
    for k in range(nb):
        za, zb2 = zb + (zt - zb) * k / nb, zb + (zt - zb) * (k + 1) / nb
        ra = r0 + (r1 - r0) * (za - zb) / (zt - zb)
        rb = r0 + (r1 - r0) * (zb2 - zb) / (zt - zb)
        b.cyl((sx, sy, za), (sx, sy, zb2), ra, "red" if k % 2 == 0 else "white", 20, radius2=rb)
    b.cyl((sx, sy, zt), (sx, sy, zt + 0.15), 0.40, "dark", 20, radius2=0.40)               # rim
    b.cyl((sx, sy, 9.0), (sx, sy, 9.06), 0.52, "steel", 20)                                    # platform ring
    for sxx in (-1, 1):                                                                        # ladder
        b.box(sx + sxx * 0.1 - 0.015, sx + sxx * 0.1 + 0.015, sy - 0.62, sy - 0.56, 0.6, 8.8, "steel")
    for k in range(1, 28):
        b.box(sx - 0.1, sx + 0.1, sy - 0.62, sy - 0.56, 0.6 + k * 0.3, 0.6 + k * 0.3 + 0.03, "steel")
    b.cyl((sx, sy, zt + 0.15), (sx, sy, zt + 0.7), 0.025, "steel", 6)                         # lightning rod

    # ---- transformer ----------------------------------------------------------------------------------------
    tx, ty = 3.5, -5.7
    b.box(tx - 0.9, tx + 0.9, ty - 0.6, ty + 0.6, PAD, 1.4, "paint")
    b.box(tx - 0.95, tx + 0.95, ty - 0.65, ty + 0.65, 1.4, 1.48, "steel")
    for k in range(3):
        xx = tx - 0.5 + k * 0.5
        b.cyl((xx, ty, 1.48), (xx, ty, 1.95), 0.05, "ceramic", 8)
        for i in range(3):
            b.cyl((xx, ty, 1.58 + i * 0.12), (xx, ty, 1.62 + i * 0.12), 0.11, "ceramic", 10)

    # ---- fence with a gate gap -----------------------------------------------------------------------------------
    fx, fy = PX / 2 - 0.2, PY / 2 - 0.2
    posts = set()

    def run(p0, p1, rail_off=0.0):
        n = max(1, int(round((Vector(p1) - Vector(p0)).length / 1.6)))
        pts = [Vector(p0).lerp(Vector(p1), i / n) for i in range(n + 1)]
        for p in pts:
            key = (round(p.x, 2), round(p.y, 2))
            if key not in posts:
                posts.add(key)
                b.box(p.x - 0.04, p.x + 0.04, p.y - 0.04, p.y + 0.04, PAD, 2.1, "fence")
        a, c = pts[0], pts[-1]
        for z in (0.5, 1.2, 1.9):
            z += rail_off
            b.box(min(a.x, c.x) - 0.015, max(a.x, c.x) + 0.015, min(a.y, c.y) - 0.015, max(a.y, c.y) + 0.015,
                  z - 0.015, z + 0.015, "fence")

    run((-fx, -fy), (-1.6, -fy))
    run((1.2, -fy), (fx, -fy))
    run((-fx, fy), (fx, fy))
    run((-fx, -fy), (-fx, fy), rail_off=0.04)
    run((fx, -fy), (fx, fy), rail_off=0.04)
    for gx in (-1.6, 1.2):                                                                   # gate pillars
        b.box(gx - 0.12, gx + 0.12, -fy - 0.12, -fy + 0.12, PAD, 2.4, "plinth")
    sign(b, -1.9, -fy - 0.06, 1.5, -1, 0.5)
    sign(b, 1.5, -fy - 0.06, 1.5, -1, 0.5)
    b.box(-1.95, -1.85, -fy - 0.08, -fy - 0.04, PAD, 1.2, "steel")


def separate_coplanar(bm, shift=0.004, passes=3):
    """Push the later island of every coplanar, same-facing, overlapping face pair out by `shift` m."""
    import numpy as np
    moved = 0
    for _ in range(passes):
        bm.faces.ensure_lookup_table()
        faces = list(bm.faces)
        island, n_isl = {}, 0
        for f in faces:
            if f.index in island:
                continue
            stack = [f]
            island[f.index] = n_isl
            while stack:
                c = stack.pop()
                for e in c.edges:
                    for g in e.link_faces:
                        if g.index not in island:
                            island[g.index] = n_isl
                            stack.append(g)
            n_isl += 1
        isl = np.array([island[f.index] for f in faces])
        nrm = np.array([f.normal[:] for f in faces])
        cen = np.array([f.calc_center_median()[:] for f in faces])
        lo = np.array([np.min([v.co[:] for v in f.verts], axis=0) for f in faces])
        hi = np.array([np.max([v.co[:] for v in f.verts], axis=0) for f in faces])
        push = {}
        for i in range(len(faces)):
            d = nrm[i + 1:] @ nrm[i]
            cand = np.where((d > 0.999) & (isl[i + 1:] != isl[i]))[0] + i + 1
            for j in cand:
                if abs(nrm[i] @ (cen[i] - cen[j])) > 1.5e-3:
                    continue
                ov = np.minimum(hi[i], hi[j]) - np.maximum(lo[i], lo[j])
                ax = int(np.argmax(np.abs(nrm[i])))
                if (np.delete(ov, ax) > 1e-3).all():
                    later = isl[j]
                    vec = push.setdefault(later, np.zeros(3))
                    if abs(vec @ nrm[i]) < shift * 0.5:
                        push[later] = vec + nrm[i] * shift
        if not push:
            break
        bm.verts.index_update()
        done = set()
        for f in faces:
            vec = push.get(island[f.index])
            if vec is None:
                continue
            for v in f.verts:
                if v.index not in done:
                    done.add(v.index)
                    v.co += Vector(vec.tolist())
        moved += len(push)
    return moved


def add_uv(me):
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        u_i, v_i = [i for i in range(3) if i != ax]
        co = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
        us, vs = [c[u_i] for c in co], [c[v_i] for c in co]
        du, dv = max(max(us) - min(us), 1e-6), max(max(vs) - min(vs), 1e-6)
        for li, c in zip(poly.loop_indices, co):
            uv.data[li].uv = ((c[u_i] - min(us)) / du, (c[v_i] - min(vs)) / dv)


def main():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.collections):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    col = bpy.data.collections.new("UraniumEnrichmentPlant")
    sc.collection.children.link(col)
    mats = [make_mat(n, *v) for n, v in MATS.items()]

    b = Builder()
    build(b)
    bm = b.bm
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    moved = separate_coplanar(bm, shift=0.005, passes=5)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if e.is_manifold and e.calc_face_angle(0.0) > math.radians(35):
            e.smooth = False
    me = bpy.data.meshes.new("SM_UraniumEnrichmentPlant")
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    add_uv(me)
    me.update()
    ob = bpy.data.objects.new("SM_UraniumEnrichmentPlant", me)
    col.objects.link(ob)

    smoke = bpy.data.objects.new("Smoke_Stack", None)
    smoke.empty_display_type = "SINGLE_ARROW"
    smoke.empty_display_size = 0.6
    smoke.location = (3.7, 6.5, 13.0 + 0.15 + 0.05)          # just above the stack rim
    smoke["emitter"] = "smoke"
    for k, v in (("rate", 6.0), ("radius", 0.30), ("speed", 1.4), ("life", 5.5), ("grow", 3.0), ("color", "#d8d8dc")):
        smoke[k] = v
    col.objects.link(smoke)

    os.makedirs(ROOT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    for o in bpy.data.objects:
        o.select_set(o in (ob, smoke))
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True, export_apply=True,
                              export_yup=True, export_extras=True)
    print("@@JSON@@" + json.dumps({
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "dimensions_m": [round(v, 3) for v in ob.dimensions],
        "tris": sum(len(p.vertices) - 2 for p in me.polygons), "islands_separated": moved}))
    assert abs(ob.dimensions.x - PX) < 0.05 and abs(ob.dimensions.y - PY) < 0.05, ob.dimensions


if __name__ == "__main__":
    main()
