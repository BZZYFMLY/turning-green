"""Factory v2: the original 11 x 11 m factory with a moderate amount of extra detail.

Inputs : assets/models/factory/scripts/factory_base.blend  (the untouched v1 model, one mesh "Factory"
         with a non-uniform object scale (11, 11, 0.3); it is never modified).
Outputs: assets/models/factory/factory.blend
         assets/models/factory/factory.glb
Units  : 1 Blender unit = 1 m, Z-up (glTF export converts to Y-up). Plot X/Y -5.5..5.5, door side = -Y.
What it does: bakes the object scale into the mesh (so the object has scale 1), then adds
         plinth, pilasters, window sills/frames/mullions, sawtooth-glazing mullions, a door awning with
         posts, bollards and lamps, side-door step/canopy/frame, electric boxes, downpipes, pipe
         brackets/flanges/valve wheels on the back wall, a ladder + bands + lightning rods on the chimneys.
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/factory/scripts/factory.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

SLUG = "factory"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BASE_PATH = os.path.join(HERE, SLUG + "_base.blend")
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")


# ----------------------------------------------------------------- helpers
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

    def cyl(self, p0, p1, radius, mat, seg=12):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        if d.length < 1e-4:
            return
        quat = d.to_track_quat("Z", "Y")
        matrix = Matrix.Translation((p0 + p1) / 2) @ quat.to_matrix().to_4x4()
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=True, segments=seg, radius1=radius,
                              radius2=radius, depth=d.length / CONE_DEPTH, matrix=matrix)
        self._tag(before, mat)


def profile(me, mat_index, cx, cy, rmax):
    """[(z, r)] outline of a round tower: max horizontal distance of its vertices per height ring."""
    rings = {}
    used = {v for p in me.polygons if p.material_index == mat_index for v in p.vertices}
    for vi in used:
        co = me.vertices[vi].co
        d = math.hypot(co.x - cx, co.y - cy)
        if d < rmax:
            k = round(co.z, 2)
            rings[k] = max(rings.get(k, 0.0), d)
    return sorted(rings.items())


def r_at(prof, z):
    if z <= prof[0][0]:
        return prof[0][1]
    for (z0, r0), (z1, r1) in zip(prof, prof[1:]):
        if z <= z1:
            return r0 + (r1 - r0) * (z - z0) / max(z1 - z0, 1e-6)
    return prof[-1][1]


def ladder(b, cx, cy, prof, z0, z1, d, mat, rung=0.35):
    """Ladder standing off a round tower in horizontal direction d=(dx,dy); rails follow the taper."""
    dx, dy = d
    tx, ty = -dy, dx

    def at(z, off):
        r = r_at(prof, z) + 0.04
        return Vector((cx + dx * r + tx * off, cy + dy * r + ty * off, z))

    for off in (-0.16, 0.16):
        b.beam(at(z0, off), at(z1, off), 0.04, 0.04, mat)
    n = int((z1 - z0) / rung)
    for i in range(1, n + 1):
        z = z0 + i * rung
        size = (0.03, 0.36, 0.03) if abs(dx) > 0.5 else (0.36, 0.03, 0.03)
        b.box(at(z, 0), size, mat)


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
                    axis = nrm[i]
                    if abs(vec @ axis) < shift * 0.5:        # not already pushed along this normal
                        push[later] = vec + axis * shift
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


# ----------------------------------------------------------------- details
def add_details(b, me, ix):
    C, W, Y, D, P, G = "Concrete", "Wall_Brick", "Hazard_Yellow", "Door_Metal", "Pipe_Steel", "Window_Glass"

    # plinth band (front is split around the door frame, +X side around the side door)
    b.box((-3.55, -5.04, 0.6), (2.9, 0.08, 0.6), C)
    b.box((3.55, -5.04, 0.6), (2.9, 0.08, 0.6), C)
    b.box((0, 5.04, 0.6), (10.16, 0.08, 0.6), C)
    b.box((-5.04, 0, 0.6), (0.08, 10.0, 0.6), C)
    b.box((5.04, -4.8, 0.6), (0.08, 0.4, 0.6), C)
    b.box((5.04, 0.9, 0.6), (0.08, 8.2, 0.6), C)

    # brick pilasters
    for sx in (-1, 1):
        for y in (-4.75, -1.25, 1.25, 4.75):
            b.box((sx * 5.09, y, 3.1), (0.18, 0.4, 4.4), W)
    for x in (-4.75, -3.5, 3.5, 4.75):
        b.box((x, -5.09, 3.1), (0.4, 0.18, 4.4), W)
    for x in (-4.75, -2.0, 0.0, 2.0, 4.75):
        b.box((x, 5.09, 3.1), (0.4, 0.18, 4.4), W)

    # side windows: sill + cross bars
    for sx in (-1, 1):
        for yc in (-2.5, 0.0, 2.5):
            b.box((sx * 5.11, yc, 2.65), (0.24, 1.8, 0.1), C)
            b.box((sx * 5.08, yc, 3.4), (0.04, 0.05, 1.1), D)
            b.box((sx * 5.08, yc, 3.4), (0.05, 1.5, 0.05), D)
    # back windows: frame, sill, bars
    for xc in (-3.0, -1.0, 1.0, 3.0):
        b.box((xc, 5.04, 4.0), (1.4, 0.12, 0.1), C)
        b.box((xc, 5.08, 2.85), (1.5, 0.2, 0.1), C)
        for s in (-1, 1):
            b.box((xc + s * 0.65, 5.04, 3.45), (0.1, 0.14, 1.1), C)
        b.box((xc, 5.08, 3.4), (0.05, 0.04, 1.0), D)
        b.box((xc, 5.08, 3.4), (1.2, 0.05, 0.05), D)
    # sawtooth glazing: mullions + transom
    for yc in (-5.02, -2.52, -0.02, 2.48):
        for x in (-3.3, -2.2, -1.1, 0.0, 1.1, 2.2, 3.3):
            b.box((x, yc, 6.5), (0.06, 0.12, 1.24), D)
        b.box((0, yc, 6.5), (8.8, 0.10, 0.05), D)

    # front dock door: awning, posts, bollards, lamps
    b.box((0, -5.55, 3.99), (5.0, 1.1, 0.18), C)
    for s in (-1, 1):
        b.cyl((s * 2.35, -6.05, 0.3), (s * 2.35, -6.05, 3.96), 0.07, D, 10)
        b.box((s * 2.35, -6.05, 0.33), (0.3, 0.3, 0.07), D)
        for y in (-6.9, -5.55):
            b.cyl((s * 2.3, y, 0.3), (s * 2.3, y, 1.2), 0.1, Y, 10)
            b.cyl((s * 2.3, y, 1.2), (s * 2.3, y, 1.24), 0.11, D, 10)
        b.box((s * 2.3, -5.13, 3.5), (0.16, 0.16, 0.2), D)
        b.cyl((s * 2.3, -5.21, 3.5), (s * 2.3, -5.25, 3.5), 0.06, Y, 8)

    # side door (+X): posts, header, step, canopy, electric boxes
    for y in (-4.4, -3.2):
        b.box((5.12, y, 1.4), (0.14, 0.1, 2.2), C)
    b.box((5.1, -3.8, 2.6), (0.3, 1.4, 0.2), C)
    b.box((5.25, -3.8, 0.4), (0.5, 1.6, 0.2), C)
    b.box((5.3, -4.075, 2.8), (0.7, 1.25, 0.08), C)
    b.box((5.1, -2.9, 1.4), (0.2, 0.5, 0.8), D)
    b.box((5.07, -2.2, 1.5), (0.14, 0.3, 0.4), D)

    # downpipes at the four corners
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.cyl((sx * 5.1, sy * 5.1, 0.3), (sx * 5.1, sy * 5.1, 5.3), 0.05, P, 8)

    # back-wall pipes: brackets, flanges, valve wheels
    for z in (1.0, 2.2, 3.4):
        b.box((-3.2, 5.075, z), (1.0, 0.15, 0.1), P)
    for px in (-3.5, -3.0):
        for z in (1.8, 3.4):
            b.cyl((px, 5.25, z - 0.03), (px, 5.25, z + 0.03), 0.22, P, 12)
    for px, z in ((-3.5, 1.2), (-3.0, 2.6)):
        b.cyl((px, 5.4, z), (px, 5.55, z), 0.025, P, 6)
        b.cyl((px, 5.55, z), (px, 5.59, z), 0.17, Y, 12)

    # chimneys: ladder, bands, lightning rods
    mi = ix["Chimney_Brick"]
    for (cx, cy, rr, z_top, rod) in ((3.2, 3.2, 0.75, 10.8, True), (2.0, 3.2, 0.62, 9.5, False)):
        prof = profile(me, mi, cx, cy, rr)
        prof = [p for p in prof if p[0] > 5.3] or prof
        z_lo, z_hi = prof[0][0], prof[-1][0]
        if rr > 0.7:
            ladder(b, cx, cy, prof, 6.0, 10.3, (1.0, 0.0), D)
        for z in (z_lo + 0.9, z_lo + 0.9 + (z_hi - z_lo) * 0.45):
            b.cyl((cx, cy, z - 0.04), (cx, cy, z + 0.04), r_at(prof, z) + 0.06, C, 14)
        if rod:
            top = z_top + 0.25
            b.cyl((cx, cy, top), (cx, cy, top + 0.9), 0.025, P, 6)
            b.cyl((cx, cy, top + 0.5), (cx, cy, top + 0.53), 0.1, P, 8)


# ----------------------------------------------------------------- main
def main():
    bpy.ops.wm.open_mainfile(filepath=BASE_PATH)
    ob = next(o for o in bpy.data.objects if o.type == "MESH")
    me = ob.data
    me.transform(ob.matrix_world)            # bake the (11, 11, 0.3) object scale into the mesh
    ob.matrix_world = Matrix.Identity(4)
    ob.name = "SM_Factory"
    ix = {m.name: i for i, m in enumerate(me.materials)}

    bm = bmesh.new()
    bm.from_mesh(me)
    n_before = len(bm.faces)
    add_details(Builder(bm, ix), me, ix)
    moved = separate_coplanar(bm)
    dz = min(v.co.z for v in bm.verts)                   # keep the lowest point exactly on z = 0
    bmesh.ops.translate(bm, vec=(0, 0, -dz), verts=bm.verts)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if e.is_manifold and e.calc_face_angle(0.0) > math.radians(35):
            e.smooth = False
    bm.to_mesh(me)
    bm.free()
    add_uv(me)
    me.update()

    for o in bpy.data.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True)
    info = {"blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
            "dimensions_m": [round(v, 3) for v in ob.dimensions],
            "tris": sum(len(p.vertices) - 2 for p in me.polygons),
            "faces_before_after": [n_before, len(me.polygons)], "islands_separated": moved}
    print("@@JSON@@" + json.dumps(info))


if __name__ == "__main__":
    main()
