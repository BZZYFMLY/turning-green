"""Power plant v2: the original 11 x 11 m power plant with a moderate amount of extra detail.

Inputs : assets/models/powerplant/scripts/powerplant_base.blend  (the untouched v1 model, one mesh
         "PowerPlant" with a non-uniform object scale (11, 11, 0.3); it is never modified).
Outputs: assets/models/powerplant/powerplant.blend
         assets/models/powerplant/powerplant.glb
Units  : 1 Blender unit = 1 m, Z-up (glTF export converts to Y-up). Plot X/Y -5.5..5.5, hall door side = -Y.
         Layout: machine hall front (-Y), boiler house back-left, stack on the boiler house,
         hyperboloid cooling tower back-right.
v3 change: machine hall 0.6 m taller, door/hazard lintel 0.4 m lower, front windows + roof details lifted by 0.6 m.
What it does: bakes the object scale into the mesh, then adds plinth/pilasters/window frames/louvres/step/
         bollards/lamps on the hall, a parapet with HVAC units, skylights and a bushing pad on the hall
         roof, ribs/windows/roof railing/ladder/penthouse on the boiler house, a collar, ladder, beacon and
         lightning rod on the stack, a base ring and a rail on the cooling tower, and flanges, supports and
         a valve on the pipework. Finally every coplanar overlapping face pair is pushed apart by 4 mm.
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/powerplant/scripts/powerplant.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

SLUG = "powerplant"
HALL_RAISE = 0.6    # machine hall made this much taller (walls 4.8 -> 5.4 m, roof slab 5.05 -> 5.65 m)
DOOR_CUT = 0.4      # door + hazard lintel made this much lower (door top 3.1 -> 2.7 m, stripe 3.3 -> 2.9 m)
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BASE_PATH = os.path.join(HERE, SLUG + "_base.blend")
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")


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
        r = r_at(prof, z) + 0.1
        return Vector((cx + dx * r + tx * off, cy + dy * r + ty * off, z))

    for off in (-0.16, 0.16):
        b.beam(at(z0, off), at(z1, off), 0.04, 0.04, mat)
    for i in range(1, int((z1 - z0) / rung) + 1):
        z = z0 + i * rung
        size = (0.03, 0.36, 0.03) if abs(dx) > 0.5 else (0.36, 0.03, 0.03)
        b.box(at(z, 0), size, mat)


def flat_ladder(b, x, y, z0, z1, d, mat, rung=0.35):
    """Ladder on a flat wall; d = outward direction (dx, dy). Rails 0.32 m apart."""
    dx, dy = d
    tx, ty = -dy, dx
    for off in (-0.16, 0.16):
        b.beam((x + tx * off, y + ty * off, z0), (x + tx * off, y + ty * off, z1), 0.04, 0.04, mat)
    for i in range(1, int((z1 - z0) / rung) + 1):
        size = (0.03, 0.36, 0.03) if abs(dx) > 0.5 else (0.36, 0.03, 0.03)
        b.box((x, y, z0 + i * rung), size, mat)


def ring_rail(b, cx, cy, r, z, n, mat, sec=0.05):
    pts = [Vector((cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n), z))
           for i in range(n)]
    for i in range(n):
        w = sec + 0.012 * (i % 2)          # alternate: overlapping neighbours must not be coplanar
        b.beam(pts[i], pts[(i + 1) % n], w, w, mat, extend=0.01)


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
                    if abs(vec @ nrm[i]) < shift * 0.5:          # not already pushed along this normal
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


def reshape_hall_front(me, ix):
    """Machine hall (first building): raise walls + roof slab by HALL_RAISE, lower the door and its hazard
    lintel by DOOR_CUT and lift the front windows by exactly HALL_RAISE, so door and windows never overlap."""
    gl, dr, hz = ix["Window_Glass"], ix["Door_Metal"], ix["Hazard_Yellow"]
    hall_top = {v for p in me.polygons if me.materials[p.material_index].name in ("Hall_Panel", "Boiler_Steel")
                for v in p.vertices if me.vertices[v].co.y < -0.5 and me.vertices[v].co.z > 4.5}
    win = {v for p in me.polygons if p.material_index == gl for v in p.vertices if me.vertices[v].co.y < -4.0}
    door = {v for p in me.polygons if p.material_index in (dr, hz) for v in p.vertices}
    for v in hall_top | win:
        me.vertices[v].co.z += HALL_RAISE
    for v in door:
        if me.vertices[v].co.z > 3.0:
            me.vertices[v].co.z -= DOOR_CUT


# ----------------------------------------------------------------- details
def add_details(b, me, ix):
    HR = HALL_RAISE
    C, HP, BS, G, D, Y = "Concrete", "Hall_Panel", "Boiler_Steel", "Window_Glass", "Door_Metal", "Hazard_Yellow"
    P, TR, CE, SR = "Pipe_Steel", "Transformer", "Ceramic", "Stack_Red"

    # ---- machine hall --------------------------------------------------------
    b.box((-3.075, -4.94, 0.6), (3.45, 0.08, 0.6), C)               # plinth, split around the door
    b.box((3.075, -4.94, 0.6), (3.45, 0.08, 0.6), C)
    b.box((-4.84, -2.9, 0.6), (0.08, 4.0, 0.6), C)
    for x in (-4.6, -2.4, 2.4, 4.6):                                # front pilasters
        b.box((x, -4.96, 2.85 + HR / 2), (0.4, 0.12, 3.9 + HR), HP)
    for y in (-4.5, -1.3):                                          # left-wall pilasters
        b.box((-4.86, y, 2.85 + HR / 2), (0.12, 0.4, 3.9 + HR), HP)
    for xc in (-3.6, -1.2, 1.2, 3.6):                               # front window frames
        b.box((xc, -4.99, 4.05 + HR), (1.5, 0.14, 0.1), C)
        if abs(xc) > 2:
            b.box((xc, -5.0, 2.95 + HR), (1.6, 0.2, 0.1), C)
        b.box((xc, -5.0, 3.5 + HR), (0.05, 0.04, 1.0), D)
        b.box((xc, -5.0, 3.5 + HR), (1.4, 0.05, 0.05), D)
    b.box((0, -5.25, 0.375), (3.4, 0.5, 0.15), C)                   # door step
    for s in (-1, 1):
        b.cyl((s * 1.9, -5.3, 0.3), (s * 1.9, -5.3, 1.2), 0.1, Y, 10)   # bollards
        b.cyl((s * 1.9, -5.3, 1.2), (s * 1.9, -5.3, 1.24), 0.11, D, 10)
        b.box((s * 1.75, -4.95, 2.7), (0.16, 0.16, 0.2), D)         # lamps
    for y in (-3.95, -1.85):                                        # louvres on the left wall
        b.box((-4.86, y, 2.9), (0.12, 0.1, 1.4), D)
    for i in range(6):
        b.box((-4.86, -2.9, 2.35 + 0.2 * i), (0.14, 2.0, 0.07), D)

    # hall roof: parapet, HVAC units, skylights, bushing pad
    b.box((0, -4.95, 5.275 + HR), (9.8, 0.1, 0.45), HP)
    b.box((0, -0.85, 5.275 + HR), (9.8, 0.1, 0.45), HP)
    for s in (-1, 1):
        b.box((s * 4.85, -2.9, 5.275 + HR), (0.1, 4.0, 0.45), HP)
    b.box((-2.5, -3.0, 5.4 + HR), (1.6, 1.0, 0.7), D)
    b.cyl((-2.5, -3.0, 5.75 + HR), (-2.5, -3.0, 5.83 + HR), 0.38, P, 14)
    b.box((2.0, -3.5, 5.3 + HR), (1.2, 0.9, 0.5), D)
    b.cyl((2.0, -3.5, 5.55 + HR), (2.0, -3.5, 5.62 + HR), 0.32, P, 14)
    for sx in (-1, 1):
        b.box((sx * 1.0, -1.9, 5.1 + HR), (1.34, 1.04, 0.1), C)
        b.box((sx * 1.0, -1.9, 5.2 + HR), (1.2, 0.9, 0.2), G)
    b.box((3.2, -1.6, 5.2 + HR), (2.0, 1.0, 0.3), TR)                    # transformer pad + bushings
    for x in (2.5, 3.2, 3.9):
        b.cyl((x, -1.6, 5.35 + HR), (x, -1.6, 6.2 + HR), 0.07, CE, 10)
        b.cyl((x, -1.6, 6.2 + HR), (x, -1.6, 6.28 + HR), 0.10, P, 10)
        for k in range(4):
            z = 5.5 + HR + 0.17 * k
            b.cyl((x, -1.6, z), (x, -1.6, z + 0.03), 0.14, CE, 12)

    # ---- boiler house ----------------------------------------------------------
    for x in (-4.2, -2.5, -0.8):                                    # back-wall ribs
        b.box((x, 4.71, 4.8), (0.3, 0.12, 9.0), BS)
    for y in (0.7, 4.0):                                            # left-wall ribs
        b.box((-4.81, y, 4.8), (0.12, 0.3, 9.0), BS)
    for yc in (1.6, 3.2):                                           # lower windows, left wall
        b.box((-4.78, yc, 3.75), (0.08, 1.0, 1.1), G)
        b.box((-4.82, yc, 3.15), (0.18, 1.2, 0.08), C)
        b.box((-4.84, yc, 3.75), (0.04, 0.05, 1.0), D)
        b.box((-4.84, yc, 3.75), (0.05, 1.0, 0.05), D)
    b.box((-4.82, 2.4, 6.2), (0.18, 2.2, 0.08), C)                  # existing upper window: sill + bars
    b.box((-4.84, 2.4, 6.8), (0.04, 0.05, 1.0), D)
    b.box((-4.84, 2.4, 6.8), (0.05, 2.0, 0.05), D)
    for xc in (-3.35, -1.65):                                       # back-wall windows
        b.box((xc, 4.64, 3.75), (1.0, 0.08, 1.1), G)
        b.box((xc, 4.68, 3.15), (1.2, 0.18, 0.08), C)
        b.box((xc, 4.68, 3.75), (0.05, 0.04, 1.0), D)
        b.box((xc, 4.68, 3.75), (1.0, 0.05, 0.05), D)
    flat_ladder(b, -0.17, 2.4, 0.5, 9.3, (1.0, 0.0), D)             # ladder on the right wall
    x0, x1, y0, y1 = -4.65, -0.35, 0.25, 4.55                        # roof railing
    zt, zm, zb = 10.3, 9.8, 9.3
    posts = []
    for x in [x0 + (x1 - x0) * i / 3 for i in range(4)]:
        posts += [(x, y0), (x, y1)]
    for y in [y0 + (y1 - y0) * i / 3 for i in range(1, 3)]:
        posts += [(x0, y), (x1, y)]
    for (px, py) in posts:
        b.cyl((px, py, zb), (px, py, zt), 0.03, P, 6)
    for z in (zt, zm):
        for y in (y0, y1):
            b.beam((x0, y, z), (x1, y, z), 0.05, 0.05, P)
        for x in (x0, x1):
            b.beam((x, y0, z), (x, y1, z), 0.06, 0.06, P)
    b.box((-1.2, 1.2, 9.7), (1.4, 1.0, 0.8), D)                     # roof penthouse + vent
    b.cyl((-1.2, 1.2, 10.1), (-1.2, 1.2, 10.5), 0.15, P, 10)

    # ---- stack -----------------------------------------------------------------
    sc = (-2.5, 2.4)
    sp = [p for p in profile(me, ix["Stack_Concrete"], sc[0], sc[1], 0.8) if p[0] > 9.4]
    b.cyl((sc[0], sc[1], 9.3), (sc[0], sc[1], 10.0), 0.8, C, 16)    # collar
    ladder(b, sc[0], sc[1], sp, 10.3, 16.5, (0.0, -1.0), D, rung=0.4)
    b.cyl((sc[0], sc[1], 17.5), (sc[0], sc[1], 17.72), 0.11, SR, 10)     # beacon
    b.cyl((sc[0], sc[1], 17.72), (sc[0], sc[1], 18.3), 0.02, P, 6)       # lightning rod

    # ---- cooling tower ---------------------------------------------------------
    cx, cy = 2.75, 2.6
    tp = profile(me, ix["Cooling_Concrete"], cx, cy, 2.6)
    b.cyl((cx, cy, 0.3), (cx, cy, 0.7), r_at(tp, 0.5) + 0.25, C, 24)     # base ring
    rt = r_at(tp, 8.2) - 0.05
    for i in range(16):
        a = 2 * math.pi * i / 16
        px, py = cx + rt * math.cos(a), cy + rt * math.sin(a)
        b.cyl((px, py, 8.3), (px, py, 9.1), 0.03, P, 6)
    ring_rail(b, cx, cy, rt, 9.05, 16, P)
    ring_rail(b, cx, cy, rt, 8.7, 16, P, 0.04)

    # ---- pipework --------------------------------------------------------------
    for y in (0.8, 1.6, 2.4, 3.1):                                  # tower feed pipe (runs along Y)
        b.cyl((0.6, y - 0.03, 0.8), (0.6, y + 0.03, 0.8), 0.32, P, 12)
    for y in (0.8, 2.4):
        b.box((0.6, y, 0.44), (0.25, 0.25, 0.28), C)
    for x in (-0.5, 0.7, 2.0):                                      # horizontal header (runs along X)
        b.cyl((x - 0.03, 0.21, 1.6), (x + 0.03, 0.21, 1.6), 0.32, P, 12)
    for x in (0.2, 1.8):
        b.box((x, 0.21, 0.84), (0.22, 0.22, 1.08), C)
    b.box((1.2, 0.21, 1.6), (0.5, 0.45, 0.5), P)                    # gate valve
    b.cyl((1.2, 0.21, 1.85), (1.2, 0.21, 2.3), 0.03, P, 6)
    b.cyl((1.2, 0.21, 2.3), (1.2, 0.21, 2.34), 0.22, Y, 14)
    for z in (2.6, 3.8, 5.0):                                       # vertical riser flanges
        b.cyl((-1.2, 0.2, z - 0.03), (-1.2, 0.2, z + 0.03), 0.32, P, 12)


# ----------------------------------------------------------------- main
def main():
    bpy.ops.wm.open_mainfile(filepath=BASE_PATH)
    ob = next(o for o in bpy.data.objects if o.type == "MESH")
    me = ob.data
    me.transform(ob.matrix_world)            # bake the (11, 11, 0.3) object scale into the mesh
    ob.matrix_world = Matrix.Identity(4)
    ob.name = "SM_PowerPlant"
    me.materials.append(make_mat("Ceramic", (0.78, 0.84, 0.88), 0.22, 0.0))
    ix = {m.name: i for i, m in enumerate(me.materials)}
    reshape_hall_front(me, ix)

    bm = bmesh.new()
    bm.from_mesh(me)
    n_before = len(bm.faces)
    add_details(Builder(bm, ix), me, ix)
    # the red stack bands are flush with the tapered concrete body: push them out 5 mm radially
    bands = {v for f in bm.faces if f.material_index == ix["Stack_Red"] and f.calc_center_median().z < 17.4
             for v in f.verts}
    for v in bands:
        r = Vector((v.co.x + 2.5, v.co.y - 2.4, 0.0))
        if r.length > 1e-6:
            r.normalize()
            v.co.x += r.x * 0.005
            v.co.y += r.y * 0.005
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
