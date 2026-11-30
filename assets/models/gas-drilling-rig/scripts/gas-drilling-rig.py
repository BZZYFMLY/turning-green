"""Natural-gas drilling rig, 5 x 5 m footprint.

Inputs : none (built from primitives in an empty scene).
Outputs: assets/models/gas-drilling-rig/gas-drilling-rig.blend
         assets/models/gas-drilling-rig/gas-drilling-rig.glb   (mesh "SM_GasDrillingRig" + Smoke_* empties)
Units  : 1 Blender unit = 1 m, Z-up (glTF export converts to Y-up). Plot X/Y -2.5..2.5, ladder / doghouse side = -Y.
Layout : concrete pad (5 x 5 m) -> steel substructure with deck at z = 1.55 -> square lattice derrick (centre
         x = 0, y = 0.8, 2.0 m base tapering to 0.8 m at 14.5 m) with racking board, crown block and sheaves,
         traveling block, kelly / drill pipe, rotary table over a blowout-preventer stack, doghouse (front left),
         engine house with two exhaust stacks (right), mud pump house (left), pipe rack, ladder and deck railing.
         Two Smoke_Exhaust* empties sit just above the exhaust stacks (custom props emitter/rate/radius/...).
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/gas-drilling-rig/scripts/gas-drilling-rig.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

SLUG = "gas-drilling-rig"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

DECK_Z = 1.55          # top of the drill floor
MAST_C = (0.0, 0.8)    # derrick axis (x, y)
MAST_H = 13.0          # derrick height above the deck
MAST_B, MAST_T = 1.0, 0.4   # half-width at base / top
SECTIONS = 8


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
    def __init__(self, bm, ix):
        self.bm, self.ix = bm, ix

    def _tag(self, before, mat):
        for f in [f for f in self.bm.faces if f not in before]:
            f.material_index = self.ix[mat]

    def box(self, center, size, mat, rot=None):
        scale = Matrix.Diagonal(Vector((size[0] / CUBE_SPAN, size[1] / CUBE_SPAN, size[2] / CUBE_SPAN, 1.0)))
        r = rot if rot is not None else Matrix.Identity(4)
        before = set(self.bm.faces)
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=Matrix.Translation(center) @ r @ scale)
        self._tag(before, mat)

    def beam(self, p0, p1, sx, sy, mat, extend=0.0):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        if d.length < 1e-4:
            return
        z = d / d.length
        up = Vector((0, 0, 1)) if abs(z.z) < 0.9 else Vector((0, 1, 0))
        x = up.cross(z).normalized()
        y = z.cross(x)
        rot = Matrix(((x.x, y.x, z.x, 0), (x.y, y.y, z.y, 0), (x.z, y.z, z.z, 0), (0, 0, 0, 1)))
        self.box((p0 + p1) / 2, (sx, sy, d.length + 2 * extend), mat, rot)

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


def half_at(t):
    """Derrick half-width at relative height t (0 base .. 1 top)."""
    return MAST_B + (MAST_T - MAST_B) * t


def build(b):
    CO, RS, DS, CB, GL, HZ, RD, PS = ("Concrete", "Rig_Steel", "Dark_Steel", "Cabin", "Window_Glass",
                                      "Hazard_Yellow", "Beacon_Red", "Pipe_Steel")
    cx, cy = MAST_C

    # ---- pad + substructure ---------------------------------------------------------
    b.box((0, 0, 0.1), (5.0, 5.0, 0.2), CO)                                   # 5 x 5 m concrete pad
    for x in (-2.0, 2.0):                                                     # skid beams
        b.box((x, 0, 0.35), (0.4, 4.6, 0.3), DS)
    for x in (-2.0, 2.0):                                                     # corner posts
        for y in (-2.0, 2.0):
            b.box((x, y, 0.85), (0.3, 0.3, 1.3), RS)
    for x in (-2.0, 2.0):                                                     # side bracing
        for z0, z1 in ((0.3, 1.4),):
            b.beam((x, -2.0, z0), (x, 2.0, z1), 0.1, 0.1, RS)
            b.beam((x, 2.0, z0), (x, -2.0, z1), 0.12, 0.12, RS)
    for y in (-2.0, 2.0):
        b.beam((-2.0, y, 0.3), (2.0, y, 1.4), 0.1, 0.1, RS)
        b.beam((2.0, y, 0.3), (-2.0, y, 1.4), 0.12, 0.12, RS)
    b.box((0, 0, DECK_Z - 0.075), (4.8, 4.8, 0.15), DS)                       # deck plate
    for i in range(-3, 4):                                                    # deck stiffeners
        b.box((i * 0.7, 0, DECK_Z - 0.19), (0.12, 4.8, 0.08), RS)

    # ---- blowout preventer stack under the rotary table -------------------------------
    b.cyl((cx, cy, 0.2), (cx, cy, 1.4), 0.3, RS, 20)
    for z in (0.5, 0.9, 1.3):
        b.cyl((cx, cy, z - 0.05), (cx, cy, z + 0.05), 0.4, DS, 20)
    for s in (-1, 1):
        b.cyl((cx + s * 0.4, cy, 0.9), (cx + s * 0.85, cy, 0.9), 0.07, PS, 10)
        b.cyl((cx + s * 0.85, cy, 0.9), (cx + s * 0.9, cy, 0.9), 0.14, RD, 12)  # side valves
    b.box((cx, cy, DECK_Z + 0.125), (1.0, 1.0, 0.25), DS)                      # rotary table
    b.cyl((cx, cy, DECK_Z + 0.25), (cx, cy, DECK_Z + 0.32), 0.3, PS, 16)

    # ---- derrick: 4 legs + rings, X-bracing --------------------------------------------
    z_base = DECK_Z
    for k in range(SECTIONS + 1):
        t = k / SECTIONS
        h = half_at(t)
        z = z_base + MAST_H * t
        if k < SECTIONS:
            t2 = (k + 1) / SECTIONS
            h2 = half_at(t2)
            z2 = z_base + MAST_H * t2
            # front/back faces (y = ±h): diagonals in X-Z plane
            for sy in (-1, 1):
                b.beam((cx - h, cy + sy * h, z), (cx + h2, cy + sy * h2, z2), 0.05, 0.05, RS)
                b.beam((cx + h, cy + sy * h, z), (cx - h2, cy + sy * h2, z2), 0.05, 0.05, RS)
            for sx in (-1, 1):                                                # side faces (x = ±h)
                b.beam((cx + sx * h, cy - h, z), (cx + sx * h2, cy + h2, z2), 0.05, 0.05, RS)
                b.beam((cx + sx * h, cy + h, z), (cx + sx * h2, cy - h2, z2), 0.05, 0.05, RS)
        # horizontal ring beams
        for sy in (-1, 1):
            b.beam((cx - h, cy + sy * h, z), (cx + h, cy + sy * h, z), 0.07, 0.07, RS, extend=0.035)
        for sx in (-1, 1):
            b.beam((cx + sx * h, cy - h, z), (cx + sx * h, cy + h, z), 0.09, 0.09, RS, extend=0.035)
    for sx in (-1, 1):                                                         # the four legs
        for sy in (-1, 1):
            b.beam((cx + sx * MAST_B, cy + sy * MAST_B, z_base), (cx + sx * MAST_T, cy + sy * MAST_T, z_base + MAST_H),
                   0.14, 0.14, DS)
    for sx in (-1, 1):                                                         # leg feet on the deck
        for sy in (-1, 1):
            b.box((cx + sx * MAST_B, cy + sy * MAST_B, DECK_Z + 0.06), (0.4, 0.4, 0.12), DS)

    # racking board, crown block, sheaves, beacon
    zr = z_base + MAST_H * 0.62
    hr = half_at(0.62)
    b.box((cx, cy, zr), (2 * hr + 0.5, 2 * hr + 0.5, 0.08), DS)
    for sy in (-1, 1):
        b.box((cx, cy + sy * (hr + 0.25), zr + 0.3), (2 * hr + 0.5, 0.04, 0.6), RS)
    zt = z_base + MAST_H
    b.box((cx, cy, zt + 0.25), (1.3, 1.3, 0.5), DS)
    for i, x in enumerate((-0.35, 0.0, 0.35)):
        b.cyl((cx + x - 0.07, cy, zt + 0.75), (cx + x + 0.07, cy, zt + 0.75), 0.3, PS, 18)
    b.box((cx, cy - 0.35, zt + 0.75), (1.0, 0.05, 0.7), RS)
    b.box((cx, cy + 0.35, zt + 0.75), (1.0, 0.05, 0.7), RS)
    b.cyl((cx, cy, zt + 1.05), (cx, cy, zt + 1.4), 0.03, PS, 6)
    b.cyl((cx, cy, zt + 1.4), (cx, cy, zt + 1.55), 0.1, RD, 10)                # aviation beacon

    # traveling block, hook, kelly / drill pipe
    ztb = z_base + MAST_H * 0.45
    b.box((cx, cy, ztb), (0.55, 0.4, 0.8), RS)
    b.cyl((cx - 0.08, cy, ztb + 0.4), (cx + 0.08, cy, ztb + 0.4), 0.18, PS, 14)
    b.cyl((cx, cy, DECK_Z + 0.3), (cx, cy, ztb - 0.4), 0.09, PS, 12)           # kelly / drill pipe
    b.cyl((cx, cy, ztb - 0.4), (cx, cy, ztb - 0.5), 0.13, DS, 12)

    # ---- doghouse (front left) ------------------------------------------------------
    dx, dy = -1.5, -1.55
    b.box((dx, dy, DECK_Z + 0.95), (1.7, 1.4, 1.9), CB)
    b.box((dx, dy, DECK_Z + 1.95), (1.9, 1.6, 0.12), DS)                        # roof overhang
    b.box((dx + 0.4, dy - 0.7, DECK_Z + 1.2), (0.7, 0.04, 0.6), GL)            # window
    b.box((dx + 0.85, dy - 0.2, DECK_Z + 1.1), (0.04, 0.55, 1.5), DS)          # door (right wall)
    b.box((dx - 0.4, dy - 0.7, DECK_Z + 1.2), (0.05, 0.06, 0.65), DS)          # window mullions
    b.box((dx + 0.4, dy - 0.72, DECK_Z + 0.88), (0.8, 0.07, 0.05), DS)         # sill

    # ---- engine house (right) with exhaust stacks ---------------------------------------
    ex, ey = 1.75, 1.2
    b.box((ex, ey, DECK_Z + 0.8), (1.3, 2.4, 1.6), RS)
    b.box((ex, ey, DECK_Z + 1.65), (1.4, 2.5, 0.1), DS)
    for yy in (0.45, 1.2, 1.95):                                              # louvres facing +X
        b.box((ex + 0.66, yy, DECK_Z + 0.8), (0.04, 0.5, 0.9), DS)
    stacks = []
    for yy in (0.6, 1.8):
        b.cyl((ex - 0.2, yy, DECK_Z + 1.7), (ex - 0.2, yy, DECK_Z + 3.0), 0.1, DS, 12)
        b.cyl((ex - 0.2, yy, DECK_Z + 3.0), (ex - 0.2, yy, DECK_Z + 3.06), 0.14, PS, 12)
        stacks.append((ex - 0.2, yy, DECK_Z + 3.06))

    # ---- mud pump house (left) ------------------------------------------------------------
    mx, my = -1.8, 1.25
    b.box((mx, my, DECK_Z + 0.6), (1.2, 2.3, 1.2), DS)
    b.box((mx, my, DECK_Z + 1.22), (1.3, 2.4, 0.08), RS)
    for yy in (0.55, 1.25, 1.95):
        b.cyl((mx + 0.6, yy, DECK_Z + 0.6), (mx + 0.9, yy, DECK_Z + 0.6), 0.09, PS, 10)   # discharge lines
    b.cyl((mx + 0.9, 0.55, DECK_Z + 0.6), (mx + 0.9, 1.95, DECK_Z + 0.6), 0.1, PS, 10)     # manifold
    b.cyl((mx + 0.9, 1.25, DECK_Z + 0.6), (cx - 0.5, 1.25, DECK_Z + 0.6), 0.09, PS, 10)    # to the rig

    # ---- pipe rack (front right) -------------------------------------------------------------
    for i, (yy, zz) in enumerate(((-1.95, 0.12), (-1.65, 0.12), (-1.8, 0.24))):
        b.cyl((0.2, yy, DECK_Z + zz), (1.6, yy, DECK_Z + zz), 0.1, PS, 12)
    b.box((0.4, -1.8, DECK_Z + 0.02), (0.1, 0.8, 0.04), DS)
    b.box((1.4, -1.8, DECK_Z + 0.02), (0.1, 0.8, 0.04), DS)

    # ---- deck railing (open at the ladder, front centre) ---------------------------------------
    ladder_x = 0.9
    pts = []
    for i in range(-4, 5):
        step = 4.7 / 8
        pts += [(i * step, -2.35), (i * step, 2.35), (-2.35, i * step), (2.35, i * step)]
    done = set()
    for (px, py) in pts:
        k = (round(px, 2), round(py, 2))
        if k in done or (abs(px - ladder_x) < 0.4 and py < -2.0):
            continue
        done.add(k)
        b.cyl((px, py, DECK_Z), (px, py, DECK_Z + 1.0), 0.025, PS, 6)
    for z in (DECK_Z + 1.0, DECK_Z + 0.55):
        b.beam((-2.35, 2.35, z), (2.35, 2.35, z), 0.05, 0.05, PS, extend=0.025)
        b.beam((-2.35, -2.35, z), (ladder_x - 0.4, -2.35, z), 0.05, 0.05, PS, extend=0.025)
        b.beam((ladder_x + 0.4, -2.35, z), (2.35, -2.35, z), 0.05, 0.05, PS, extend=0.025)
        for x in (-2.35, 2.35):
            b.beam((x, -2.35, z), (x, 2.35, z), 0.06, 0.06, PS, extend=0.03)

    # ---- ladder to the deck + yellow landing -----------------------------------------------------
    for off in (-0.2, 0.2):
        b.beam((ladder_x + off, -2.45, 0.2), (ladder_x + off, -2.45, DECK_Z + 0.9), 0.05, 0.05, HZ)
    for i in range(1, int((DECK_Z + 0.7) / 0.3) + 1):
        b.box((ladder_x, -2.45, 0.2 + i * 0.3 - 0.1), (0.4, 0.04, 0.04), HZ)
    b.box((ladder_x, -2.0, DECK_Z + 0.005), (0.9, 0.7, 0.03), HZ)

    # ---- floodlights on the mast ----------------------------------------------------------------
    for sx in (-1, 1):
        b.box((cx + sx * (half_at(0.3) + 0.14), cy - half_at(0.3), z_base + MAST_H * 0.3), (0.2, 0.2, 0.15), DS)
        b.box((cx + sx * (half_at(0.8) + 0.14), cy - half_at(0.8), z_base + MAST_H * 0.8), (0.2, 0.2, 0.15), DS)
    return stacks


def separate_coplanar(bm, shift=0.004, passes=3):
    """Push the later island of every coplanar, same-facing, overlapping face pair out by `shift` m
    along the face normal, so nothing z-fights. Returns the number of islands moved."""
    import numpy as np
    moved = 0
    for _ in range(passes):
        bm.faces.ensure_lookup_table()
        faces = list(bm.faces)
        island = {}
        n_isl = 0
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
        coords = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
        us, vs = [c[u_i] for c in coords], [c[v_i] for c in coords]
        du, dv = max(max(us) - min(us), 1e-6), max(max(vs) - min(vs), 1e-6)
        for li, c in zip(poly.loop_indices, coords):
            uv.data[li].uv = ((c[u_i] - min(us)) / du, (c[v_i] - min(vs)) / dv)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [
        make_mat("Concrete", (0.55, 0.55, 0.53), 0.9, 0.0),
        make_mat("Rig_Steel", (0.86, 0.38, 0.07), 0.5, 0.6),
        make_mat("Dark_Steel", (0.17, 0.18, 0.2), 0.55, 0.7),
        make_mat("Cabin", (0.22, 0.38, 0.58), 0.6, 0.1),
        make_mat("Window_Glass", (0.45, 0.65, 0.75), 0.1, 0.0),
        make_mat("Hazard_Yellow", (0.95, 0.78, 0.08), 0.6, 0.0),
        make_mat("Beacon_Red", (0.85, 0.1, 0.08), 0.4, 0.0),
        make_mat("Pipe_Steel", (0.6, 0.62, 0.65), 0.35, 0.9),
    ]
    me = bpy.data.meshes.new("SM_GasDrillingRig")
    ob = bpy.data.objects.new("SM_GasDrillingRig", me)
    bpy.context.scene.collection.objects.link(ob)
    for m in mats:
        me.materials.append(m)
    ix = {m.name: i for i, m in enumerate(me.materials)}

    bm = bmesh.new()
    stacks = build(Builder(bm, ix))
    moved = separate_coplanar(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if e.is_manifold and e.calc_face_angle(0.0) > math.radians(35):
            e.smooth = False
    bm.to_mesh(me)
    bm.free()
    add_uv(me)
    me.update()

    made = []
    for i, (x, y, z) in enumerate(stacks):
        e = bpy.data.objects.new("Smoke_Exhaust%d" % (i + 1), None)
        e.empty_display_type = "SINGLE_ARROW"
        e.empty_display_size = 0.4
        e.location = (x, y, z + 0.05)
        e["emitter"] = "smoke"
        for k, v in (("rate", 4.0), ("radius", 0.18), ("speed", 1.2), ("life", 3.5), ("grow", 2.4),
                     ("color", "#55555a")):
            e[k] = v
        bpy.context.scene.collection.objects.link(e)
        made.append(e)

    keep = {ob, *made}
    for o in bpy.data.objects:
        o.select_set(o in keep)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True, export_extras=True)
    print("@@JSON@@" + json.dumps({
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "dimensions_m": [round(v, 3) for v in ob.dimensions],
        "tris": sum(len(p.vertices) - 2 for p in me.polygons),
        "islands_separated": moved, "emitters": {e.name: [round(v, 3) for v in e.location] for e in made}}))


if __name__ == "__main__":
    main()
