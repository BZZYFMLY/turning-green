"""35 x 21 m stylised low-poly uranium mine (open-pit terraced quarry + adit + headframe + processing & yellowcake yard).

Inputs : none (clears scene and builds everything deterministically from seeded math).
Outputs: assets/models/uranium-mine/uranium-mine.blend
         assets/models/uranium-mine/uranium-mine.glb   (meshes + Smoke_Vent & Smoke_Generator empties)
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : 35.0 x 21.0 m footprint centred at (0, 0): X in [-17.5, 17.5], Y in [-10.5, 10.5], Front = -Y.
         Terrain skirt bottom sits exactly on Z = 0.0 (flat yard ground at Z = 0.25 m).
         - Left/Back (-X/+Y): stepped mesa & 3-bench open-pit quarry with exposed glowing uranium ore veins,
           crystal clusters, concrete tunnel adit, narrow-gauge rails, ore carts, ventilation duct, guardrails.
         - Front-Left: hazmat assay lab & decon shower, diesel generator house + fuel tank, floodlight mast.
         - Front-Center: haul road entrance with twin-pillar radiation portal monitor, security booth, gate.
         - Center-Right: primary crusher & screening tower, dust cyclone & vent stack, covered belt conveyor,
           ore stockpile, twin chemical leach tanks with pipe bridge, bermed tailings pond.
         - Right (+X): 16.5 m steel lattice headframe with skip & sheave wheel, hoist house + cables,
           concrete loading pad with yellowcake drum pallets, forklift, and mining haul truck.
Smoke  : Smoke_Vent above the crusher/tunnel exhaust stack; Smoke_Generator above the diesel exhaust.
Run (headless, from repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/uranium-mine/scripts/uranium-mine.py
"""
import json
import math
import random
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

SLUG = "uranium-mine"
try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path("assets/models") / SLUG

WIDTH_X = 35.0
DEPTH_Y = 21.0
HX_HALF = WIDTH_X / 2.0   # 17.5
HY_HALF = DEPTH_Y / 2.0   # 10.5
CELL = 0.25
SKIRT = 0.25
G = 0.0                   # terrain base Z before final +SKIRT lift

# Mesa & open-pit quarry geometry (left/back quadrant, keeping perimeter edges at Z = 0)
HILL_C1 = (-10.0, 5.0)
HILL_R1 = 10.2
HILL_H1 = 7.6
HILL_C2 = (-4.5, 6.2)
HILL_R2 = 6.2
HILL_H2 = 5.8

# Scooped quarry benches: (cx, cy, radius, floor_z)
BITES = [
    (-8.5, -0.2, 4.0, 1.4),   # lowest pit floor: tunnel adit, rail tipple, haul road arrival
    (-12.2, 4.8, 3.4, 3.2),   # middle ore bench
    (-4.8, 5.4, 3.1, 4.0),    # upper east ore bench
]
BENCH_P, BENCH_WALL, BENCH_RISE = 1.05, 0.55, 1.7

# Haul road from front gate (-4.0, -10.5) into pit floor (-8.5, -0.4) + east spur to loading yard
ROAD_MAIN = [(-4.0, -10.5), (-4.2, -6.5), (-6.2, -3.2), (-8.5, -0.4)]
ROAD_SPUR = [(-4.2, -6.5), (2.5, -6.5), (10.5, -6.5)]
PZ = BITES[0][3]


def srgb_to_linear(r, g, b):
    def c(u):
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)


MAT_DEFS = {
    # Terrain & rock strata (arid desert / uranium mesa palette)
    "soil":         ((0.36, 0.27, 0.18), 0.0, 0.94, 0.0),
    "soil_light":   ((0.48, 0.37, 0.24), 0.0, 0.94, 0.0),
    "gravel":       ((0.46, 0.43, 0.37), 0.0, 0.95, 0.0),
    "gravel_dark":  ((0.25, 0.23, 0.21), 0.0, 0.95, 0.0),
    "grass":        ((0.33, 0.38, 0.16), 0.0, 0.93, 0.0),
    "grass_dry":    ((0.52, 0.46, 0.22), 0.0, 0.94, 0.0),
    "grass_dark":   ((0.22, 0.29, 0.12), 0.0, 0.94, 0.0),
    "rock":         ((0.42, 0.37, 0.31), 0.0, 0.90, 0.0),
    "rock_light":   ((0.58, 0.51, 0.41), 0.0, 0.88, 0.0),
    "rock_dark":    ((0.24, 0.23, 0.22), 0.0, 0.90, 0.0),
    "rock_ochre":   ((0.68, 0.49, 0.22), 0.0, 0.88, 0.0),
    "rock_red":     ((0.54, 0.30, 0.20), 0.0, 0.90, 0.0),
    "ore_floor":    ((0.20, 0.21, 0.18), 0.0, 0.88, 0.0),
    "floor_dust":   ((0.47, 0.42, 0.33), 0.0, 0.94, 0.0),
    "boulder":      ((0.44, 0.41, 0.36), 0.0, 0.90, 0.0),
    # Uranium ore & industrial accents
    "ore_pile":     ((0.14, 0.16, 0.13), 0.0, 0.90, 0.0),
    "uranium_glow": ((0.52, 0.94, 0.14), 0.0, 0.35, 2.2),
    "uranium_crys": ((0.68, 0.98, 0.22), 0.0, 0.22, 1.4),
    "yellowcake":   ((0.92, 0.74, 0.10), 0.0, 0.65, 0.0),
    "tailings":     ((0.18, 0.56, 0.48), 0.0, 0.10, 0.25),
    # Structural & industrial materials
    "concrete":     ((0.58, 0.58, 0.55), 0.0, 0.90, 0.0),
    "concrete_dark":((0.38, 0.39, 0.38), 0.0, 0.92, 0.0),
    "steel":        ((0.60, 0.63, 0.66), 0.92, 0.40, 0.0),
    "steel_dark":   ((0.26, 0.28, 0.31), 0.85, 0.50, 0.0),
    "dark_grey":    ((0.08, 0.085, 0.09), 0.25, 0.60, 0.0),
    "rubber":       ((0.04, 0.04, 0.045), 0.0, 0.82, 0.0),
    "safety_yellow":((0.94, 0.72, 0.06), 0.0, 0.48, 0.0),
    "head_orange":  ((0.84, 0.35, 0.08), 0.0, 0.48, 0.0),
    "wall_white":   ((0.86, 0.86, 0.82), 0.0, 0.68, 0.0),
    "roof_grey":    ((0.36, 0.40, 0.44), 0.40, 0.52, 0.0),
    "glass":        ((0.28, 0.50, 0.64), 0.0, 0.08, 0.0),
    "door_teal":    ((0.14, 0.36, 0.34), 0.0, 0.55, 0.0),
    "pipe_green":   ((0.18, 0.46, 0.28), 0.0, 0.48, 0.0),
    "tank_silver":  ((0.72, 0.74, 0.76), 0.85, 0.34, 0.0),
    "sign_red":     ((0.82, 0.11, 0.09), 0.0, 0.55, 0.0),
    "sign_white":   ((0.94, 0.94, 0.90), 0.0, 0.58, 0.0),
    "timber":       ((0.52, 0.35, 0.19), 0.0, 0.85, 0.0),
    "timber_dark":  ((0.33, 0.22, 0.12), 0.0, 0.90, 0.0),
    "trunk":        ((0.30, 0.20, 0.11), 0.0, 0.90, 0.0),
    "leaf":         ((0.20, 0.38, 0.16), 0.0, 0.88, 0.0),
    "leaf_olive":   ((0.40, 0.45, 0.16), 0.0, 0.88, 0.0),
    "lamp":         ((1.00, 0.90, 0.58), 0.0, 0.25, 3.2),
    "lamp_red":     ((0.95, 0.15, 0.10), 0.0, 0.25, 2.5),
    "lamp_green":   ((0.25, 0.95, 0.35), 0.0, 0.25, 2.0),
}

MATS = {}


def init_materials():
    for name, (rgb, metal, rough, emit) in MAT_DEFS.items():
        m = bpy.data.materials.new("M_" + name)
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = srgb_to_linear(*rgb)
        b.inputs["Metallic"].default_value = metal
        b.inputs["Roughness"].default_value = rough
        if emit > 0.0:
            b.inputs["Emission Color"].default_value = srgb_to_linear(*rgb)
            b.inputs["Emission Strength"].default_value = emit
        m.diffuse_color = (*rgb, 1.0)
        MATS[name] = m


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
        return v

    def box(self, xr, yr, zr, mat):
        (x0, x1), (y0, y1), (z0, z1) = xr, yr, zr
        return self.hexa(
            [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)],
            [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
            mat,
        )

    def rbeam(self, a, b, wu, wv, mat, up=(0, 0, 1)):
        a, b = Vector(a), Vector(b)
        if (b - a).length < 1e-4:
            return None
        d = (b - a).normalized()
        ref = Vector(up) if abs(d.dot(Vector(up))) < 0.9 else Vector((1, 0, 0))
        u = d.cross(ref).normalized() * wu
        v = u.normalized().cross(d).normalized() * wv
        sq = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        return self.hexa([tuple(a + u * s + v * t) for s, t in sq],
                         [tuple(b + u * s + v * t) for s, t in sq], mat)

    def beam(self, a, b, w, mat):
        return self.rbeam(a, b, w, w, mat)

    def lathe(self, profile, center, axis, mat, segs=16, smooth=True, phase=0.0):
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
                rings.append([self.bm.verts.new(pos(r, a, phase + 2 * math.pi * i / segs)) for i in range(segs)])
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
        return rings

    def cyl(self, center, axis, r, a0, a1, mat, segs=16, smooth=True):
        return self.lathe([(0, a0), (r, a0), (r, a1), (0, a1)], center, axis, mat, segs=segs, smooth=smooth)

    def blob(self, center, radius, scale, mat, rng, jitter=0.14, subdiv=1, mats=None):
        geo = bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv, radius=radius)
        vs = geo["verts"]
        bmesh.ops.scale(self.bm, vec=scale, verts=vs)
        for v in vs:
            v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * radius * jitter
        bmesh.ops.translate(self.bm, vec=center, verts=vs)
        for f in {f for v in vs for f in v.link_faces}:
            f.material_index = self.mi(mats[rng.randint(0, len(mats) - 1)] if mats else mat)
            f.smooth = False
        return vs

    def prism_z(self, pts, z0, z1, mat):
        """Extrude a 2D polygon (CCW list of (x, y)) from z0 to z1."""
        bot = [self.bm.verts.new((x, y, z0)) for x, y in pts]
        top = [self.bm.verts.new((x, y, z1)) for x, y in pts]
        fs = [self.bm.faces.new(list(reversed(bot))), self.bm.faces.new(top)]
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            fs.append(self.bm.faces.new([bot[i], bot[j], top[j], top[i]]))
        self._finish_shell(fs, mat, False)

    def finish(self, name, collection, fix_coplanar=False):
        bmesh.ops.dissolve_degenerate(self.bm, dist=1e-4, edges=list(self.bm.edges))
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        if fix_coplanar:
            separate_coplanar(self.bm, shift=0.005, passes=5)
            bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        self.bm.normal_update()
        uv = self.bm.loops.layers.uv.new("UVMap")
        for f in self.bm.faces:
            n = f.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            u_i, v_i = ((1, 2), (0, 2), (0, 1))[ax]
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co[u_i] * 0.25, lp.vert.co[v_i] * 0.25)
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(MATS[m])
        ob = bpy.data.objects.new(name, me)
        collection.objects.link(ob)
        return ob


def separate_coplanar(bm, shift=0.005, passes=5):
    """Push the later island of every coplanar, same-facing, overlapping face pair out by `shift` m."""
    import numpy as np
    for _ in range(passes):
        bm.faces.ensure_lookup_table()
        faces = list(bm.faces)
        if not faces:
            break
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
                if abs(nrm[i] @ (cen[i] - cen[j])) > 3.5e-3:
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


# ----------------------------------------------------------------------------- architectural helpers
def wall_box(B, axis, plane, sign, u0, u1, n0, n1, z0, z1, mat):
    a, b = sorted((plane + sign * n0, plane + sign * n1))
    if axis == "y":
        B.box((u0, u1), (a, b), (z0, z1), mat)
    else:
        B.box((a, b), (u0, u1), (z0, z1), mat)


def window(B, axis, plane, sign, uc, w, z0, h, frame="steel_dark", mullion=True):
    t = 0.06
    wall_box(B, axis, plane, sign, uc - w / 2, uc + w / 2, -0.02, 0.035, z0, z0 + h, "glass")
    for s in (-1, 1):
        wall_box(B, axis, plane, sign, *sorted((uc + s * w / 2, uc + s * (w / 2 + t))), -0.03, 0.055,
                 z0 - t * 0.5, z0 + h + t * 0.5, frame)
    wall_box(B, axis, plane, sign, uc - w / 2 - t, uc + w / 2 + t, -0.04, 0.065, z0 + h, z0 + h + t, frame)
    wall_box(B, axis, plane, sign, uc - w / 2 - t, uc + w / 2 + t, -0.04, 0.065, z0 - t, z0, frame)
    if mullion:
        wall_box(B, axis, plane, sign, uc - 0.025, uc + 0.025, 0.0, 0.048, z0, z0 + h, frame)


def door(B, axis, plane, sign, uc, w, z0, h, panel="door_teal", frame="steel_dark", step_z=None, awning=None):
    wall_box(B, axis, plane, sign, uc - w / 2, uc + w / 2, -0.02, 0.04, z0 + 0.01, z0 + h, panel)
    for s in (-1, 1):
        wall_box(B, axis, plane, sign, *sorted((uc + s * w / 2, uc + s * (w / 2 + 0.08))), -0.03, 0.065,
                 z0, z0 + h + 0.05, frame)
    wall_box(B, axis, plane, sign, uc - w / 2 - 0.08, uc + w / 2 + 0.08, -0.04, 0.075, z0 + h, z0 + h + 0.09, frame)
    wall_box(B, axis, plane, sign, uc + w / 2 - 0.18, uc + w / 2 - 0.10, 0.035, 0.08, z0 + h * 0.45, z0 + h * 0.5, "steel")
    if step_z is not None:
        wall_box(B, axis, plane, sign, uc - w / 2 - 0.25, uc + w / 2 + 0.25, -0.05, 0.55, step_z, z0 + 0.005, "concrete")
    if awning:
        zt = z0 + h + 0.22
        u0, u1 = uc - w / 2 - 0.3, uc + w / 2 + 0.3

        def P(u, n, zz):
            return (u, plane + sign * n, zz) if axis == "y" else (plane + sign * n, u, zz)

        bot = [P(u0, -0.02, zt + 0.22), P(u1, -0.02, zt + 0.22), P(u1, 0.78, zt), P(u0, 0.78, zt)]
        top = [(p[0], p[1], p[2] + 0.07) for p in bot]
        B.hexa(bot, top, awning)


def rad_sign(B, axis, plane, sign, uc, zc, size=0.65):
    """Yellow warning plate with black radiation trefoil motif (embedded inside plate to prevent floating or z-fighting)."""
    hs = size / 2.0
    wall_box(B, axis, plane, sign, uc - hs, uc + hs, 0.015, 0.045, zc - hs, zc + hs, "safety_yellow")
    # Center dot + 3 trefoil blades embedded into the plate (n0=0.035 < 0.045)
    r_dot = size * 0.11
    wall_box(B, axis, plane, sign, uc - r_dot, uc + r_dot, 0.035, 0.072, zc - r_dot, zc + r_dot, "dark_grey")
    for a_deg in (30, 150, 270):
        a = math.radians(a_deg)
        du, dz = math.cos(a) * size * 0.24, math.sin(a) * size * 0.24
        bw = size * 0.11
        wall_box(B, axis, plane, sign, uc + du - bw, uc + du + bw, 0.035, 0.068, zc + dz - bw, zc + dz + bw, "dark_grey")


def gable_roof(B, x0, x1, y0, y1, z0, z1, mat, end_mat, over=0.25, thick=0.12):
    ym = (y0 + y1) / 2
    xa, xb = x0 - 0.1, x1 + 0.1
    ya, yb = y0 - over, y1 + over
    k = (z1 - z0) / ((y1 - y0) / 2)
    ze = z0 - over * k
    v = [B.bm.verts.new(p) for p in [
        (xa, ya, ze), (xb, ya, ze), (xb, ym, z1), (xa, ym, z1), (xa, yb, ze), (xb, yb, ze),
        (xa, ya, ze + thick), (xb, ya, ze + thick), (xb, ym, z1 + thick), (xa, ym, z1 + thick),
        (xa, yb, ze + thick), (xb, yb, ze + thick),
    ]]
    faces_r, faces_e = [], []
    for q in ((6, 7, 8, 9), (9, 8, 11, 10), (0, 3, 2, 1), (3, 4, 5, 2), (0, 1, 7, 6), (5, 4, 10, 11)):
        faces_r.append(B.bm.faces.new([v[i] for i in q]))
    for q in ((0, 6, 9, 3), (3, 9, 10, 4), (1, 2, 8, 7), (2, 5, 11, 8)):
        faces_e.append(B.bm.faces.new([v[i] for i in q]))
    B._finish_shell(faces_r, mat, False)
    B._finish_shell(faces_e, end_mat, False)
    for xx, s in ((x0 + 0.02, 1), (x1 - 0.02, -1)):
        tri = [B.bm.verts.new(p) for p in [(xx, y0, z0 - 0.04), (xx, y1, z0 - 0.04), (xx, ym, z1 - 0.02)]]
        tri2 = [B.bm.verts.new((p.co.x + 0.08 * s, p.co.y, p.co.z)) for p in tri]
        fs = [B.bm.faces.new(tri), B.bm.faces.new(list(reversed(tri2)))]
        for i in range(3):
            j = (i + 1) % 3
            fs.append(B.bm.faces.new([tri[i], tri2[i], tri2[j], tri[j]]))
        B._finish_shell(fs, end_mat, False)
    B.box((xa - 0.02, xb + 0.02), (ym - 0.12, ym + 0.12), (z1 + thick - 0.04, z1 + thick + 0.06), "dark_grey")


# ----------------------------------------------------------------------------- terrain math
def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def edge_fade(x, y):
    """Zero on the outer 1.2 m border so the perimeter stays clean and flat for fencing."""
    dx = HX_HALF - abs(x)
    dy = HY_HALF - abs(y)
    return smoothstep((min(dx, dy) - 0.75) / 1.5)


def hill_h(x, y):
    d1 = math.hypot(x - HILL_C1[0], (y - HILL_C1[1]) * 1.1)
    d1 += 0.55 * math.sin(1.4 * x + 0.4) * math.cos(1.2 * y)
    f1 = smoothstep(1.0 - d1 / HILL_R1)
    h1 = HILL_H1 * (f1 ** 0.78)
    h1 += 0.28 * math.sin(0.6 * x + 0.9) * math.sin(0.5 * y) * f1

    d2 = math.hypot(x - HILL_C2[0], (y - HILL_C2[1]) * 1.15)
    d2 += 0.40 * math.sin(1.8 * x) * math.cos(1.5 * y + 0.5)
    f2 = smoothstep(1.0 - d2 / HILL_R2)
    h2 = HILL_H2 * (f2 ** 0.82)

    h = max(h1, h2) * edge_fade(x, y)
    return max(h, 0.0)


def bite_h(x, y):
    best = 1e9
    for cx, cy, r, floor in BITES:
        s = max(0.0, math.hypot(x - cx, y - cy) - 0.58 * r)
        k = int(s // BENCH_P)
        f = s - k * BENCH_P
        best = min(best, floor + k * BENCH_RISE + min(f / BENCH_WALL, 1.0) * BENCH_RISE)
    return best


def poly_dist(x, y, pts):
    best = 1e9
    for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / L2))
        best = min(best, math.hypot(x - ax - t * dx, y - ay - t * dy))
    return best


def road_dist(x, y):
    return min(poly_dist(x, y, ROAD_MAIN), poly_dist(x, y, ROAD_SPUR))


def height(x, y):
    h = min(hill_h(x, y), bite_h(x, y))
    # Carve a smooth ramp along the main haul road from gate to Bite 0 floor
    rd = poly_dist(x, y, ROAD_MAIN)
    if rd < 2.2 and y < -0.5:
        # Blend down toward linear ramp from (-4, -9.5, z=0) to (-8.5, -0.5, z=PZ)
        t_ramp = smoothstep((-y - 0.5) / 8.5)
        ramp_z = PZ * (1.0 - t_ramp)
        w = smoothstep(1.0 - (rd - 1.1) / 1.1)
        h = h * (1.0 - w) + min(h, ramp_z + 0.05) * w
    # Keep tailings pond basin sunken slightly at X: 5.5..9.1, Y: 6.4..9.4
    if 5.5 <= x <= 9.1 and 6.4 <= y <= 9.4:
        h = min(h, 0.0)
    return max(h, 0.0)


def scooped(x, y):
    return bite_h(x, y) < hill_h(x, y) - 0.04


YARDS = [
    (-16.6, -6.0, -10.0, -3.0),   # lab + generator yard
    (0.0, 9.6, -5.2, 9.8),        # crusher, conveyor, leach tanks, pond
    (8.8, 17.0, -10.0, 9.8),      # loading pad, hoist house, headframe
]


def in_yard(x, y):
    wob = 0.35 * math.sin(1.2 * x + 0.5 * y) + 0.25 * math.cos(1.0 * y - 0.6 * x)
    return any(x0 - wob <= x <= x1 + wob and y0 - wob <= y <= y1 + wob for x0, x1, y0, y1 in YARDS)


def rock_band(z, x, y):
    k = int(max(z + 0.14 * x + 0.09 * y + 3.0, 0.0) * 1.05)
    # Occasional glowing uranium ore seam in rock strata
    if (k % 9 == 4) and math.sin(1.9 * x - 1.3 * y) > 0.35:
        return "uranium_glow"
    return ("rock", "rock_ochre", "rock_dark", "rock_light", "rock_red", "rock_ochre", "rock")[k % 7]


def ground_mat(cx, cy, zs):
    slope = (max(zs) - min(zs)) / CELL
    z = sum(zs) / 4.0
    if scooped(cx, cy):
        if slope > 0.75:
            return rock_band(z, cx, cy)
        floor = min(b[3] for b in BITES if math.hypot(cx - b[0], cy - b[1]) < b[2] * 1.6) \
            if any(math.hypot(cx - b[0], cy - b[1]) < b[2] * 1.6 for b in BITES) else z
        if z > floor + 0.45:
            return "floor_dust"
        n = math.sin(1.8 * cx + 0.4) * math.cos(1.6 * cy)
        if n > 0.76:
            return "uranium_glow"
        return "ore_floor" if n > -0.3 else "floor_dust"
    if road_dist(cx, cy) < 1.15 and slope < 1.3:
        return "gravel"
    if slope >= 1.7 or (slope >= 1.15 and math.sin(1.3 * cx - 0.4) * math.cos(1.1 * cy + 0.7) > 0.2):
        return rock_band(z, cx, cy)
    if z < 0.20 and in_yard(cx, cy):
        n = math.sin(0.9 * cx) * math.cos(0.75 * cy)
        return "soil_light" if n > 0.4 else ("gravel" if n < -0.5 else "soil")
    n = math.sin(0.8 * cx + 0.2) * math.cos(1.0 * cy)
    return "grass_dry" if n > 0.55 else ("grass_dark" if n < -0.55 else "grass")


def build_scene():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.collections):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0

    init_materials()
    col = bpy.data.collections.new("UraniumMine")
    sc.collection.children.link(col)

    objs = []
    OBST = []   # (x, y, radius) exclusion zones for vegetation

    # ------------------------------------------------------------------------- 1. TERRAIN
    T = Builder()
    nx = int(round(WIDTH_X / CELL))
    ny = int(round(DEPTH_Y / CELL))
    grid = [[T.bm.verts.new((-HX_HALF + i * CELL, -HY_HALF + j * CELL,
                             height(-HX_HALF + i * CELL, -HY_HALF + j * CELL)))
             for j in range(ny + 1)] for i in range(nx + 1)]
    for i in range(nx):
        for j in range(ny):
            vs = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]
            f = T.bm.faces.new(vs)
            f.material_index = T.mi(ground_mat(-HX_HALF + (i + 0.5) * CELL,
                                               -HY_HALF + (j + 0.5) * CELL,
                                               [v.co.z for v in vs]))
    rim = (
        [grid[i][0] for i in range(nx + 1)],
        [grid[nx][j] for j in range(ny + 1)],
        [grid[i][ny] for i in reversed(range(nx + 1))],
        [grid[0][j] for j in reversed(range(ny + 1))],
    )
    bot = {}
    for side in rim:
        for v in side:
            key = (round(v.co.x, 4), round(v.co.y, 4))
            if key not in bot:
                bot[key] = T.bm.verts.new((v.co.x, v.co.y, -SKIRT))
        for a, b in zip(side[:-1], side[1:]):
            ka, kb = (round(a.co.x, 4), round(a.co.y, 4)), (round(b.co.x, 4), round(b.co.y, 4))
            T.bm.faces.new([a, bot[ka], bot[kb], b]).material_index = T.mi("soil")
    T.bm.faces.new([
        bot[(-HX_HALF, -HY_HALF)], bot[(HX_HALF, -HY_HALF)],
        bot[(HX_HALF, HY_HALF)], bot[(-HX_HALF, HY_HALF)],
    ]).material_index = T.mi("soil")
    objs.append(T.finish("UM_Terrain", col))

    # ------------------------------------------------------------------------- 2. HEADFRAME & HOIST HOUSE (+X)
    H = Builder()
    HX, HY = 13.4, 5.4
    legs = [(-1.85, -1.85), (1.85, -1.85), (1.85, 1.85), (-1.85, 1.85)]
    tops = [(-0.70, -0.70), (0.70, -0.70), (0.70, 0.70), (-0.70, 0.70)]
    for bx, by in legs:
        H.box((HX + bx - 0.42, HX + bx + 0.42), (HY + by - 0.42, HY + by + 0.42), (G - 0.08, G + 0.50), "concrete")
    HT = 16.5
    zl = G + 0.50

    def hf_at(lz, k):
        t = lz / (G + HT - zl)
        (bx, by), (tx, ty) = legs[k], tops[k]
        return Vector((HX + bx + (tx - bx) * t, HY + by + (ty - by) * t, zl + lz))

    for (bx, by), (tx, ty) in zip(legs, tops):
        H.beam((HX + bx, HY + by, zl - 0.08), (HX + tx, HY + ty, G + HT), 0.14, "head_orange")
    levels = [0.0, 4.0, 8.0, 12.0, 16.0]
    for lz in levels[1:]:
        for k in range(4):
            H.beam(hf_at(lz, k), hf_at(lz, (k + 1) % 4), 0.068 if k % 2 == 0 else 0.062, "steel")
    for z0, z1 in zip(levels[:-1], levels[1:]):
        for k in range(4):
            H.beam(hf_at(z0, k), hf_at(z1, (k + 1) % 4), 0.048, "steel")
            H.beam(hf_at(z0, (k + 1) % 4), hf_at(z1, k), 0.043, "steel")
    # Ladder on +X face
    lad_a = Vector((hf_at(0.0, 1).x + 0.28, HY, G - 0.05))
    lad_b = Vector((hf_at(16.0, 1).x + 0.28, HY, hf_at(16.0, 1).z))
    for ly in (-0.24, 0.24):
        H.rbeam(lad_a + Vector((0, ly, 0)), lad_b + Vector((0, ly, 0)), 0.028, 0.028, "safety_yellow")
        for lz in levels[1:-1]:
            q = hf_at(lz, 1)
            H.beam((q.x - 0.05, HY + ly, q.z + 0.10), (q.x + 0.29, HY + ly, q.z + 0.10), 0.019, "steel")
    for k in range(1, 46):
        p = lad_a.lerp(lad_b, k / 46)
        H.beam((p.x, HY - 0.25, p.z), (p.x, HY + 0.25, p.z), 0.017, "steel")
    # Top sheave deck, railings, sheave wheel, floodlights & red aviation beacon
    ztop = G + HT
    H.box((HX - 1.35, HX + 1.35), (HY - 0.90, HY + 0.90), (ztop, ztop + 0.16), "safety_yellow")
    for sx in (-1.30, 0.0, 1.30):
        for sy in (-0.85, 0.85):
            H.box((HX + sx - 0.04, HX + sx + 0.04), (HY + sy - 0.04, HY + sy + 0.04), (ztop + 0.14, ztop + 1.05), "safety_yellow")
    for zr, wr in ((ztop + 1.0, 0.024), (ztop + 0.55, 0.020)):
        for sy in (-0.85, 0.85):
            H.beam((HX - 1.30, HY + sy, zr), (HX + 1.30, HY + sy, zr), wr, "safety_yellow")
        for sx in (-1.30, 1.30):
            H.beam((HX + sx, HY - 0.85, zr + 0.004), (HX + sx, HY + 0.85, zr + 0.004), wr - 0.003, "safety_yellow")
    H.box((HX - 0.85, HX - 0.70), (HY - 0.28, HY + 0.28), (ztop + 0.14, ztop + 1.75), "steel")
    H.box((HX + 0.70, HX + 0.85), (HY - 0.28, HY + 0.28), (ztop + 0.14, ztop + 1.75), "steel")
    H.lathe([(0, -0.26), (0.95, -0.26), (1.28, -0.15), (1.28, 0.15), (0.95, 0.26), (0, 0.26)],
            (HX, HY, ztop + 1.65), "X", "dark_grey", segs=24, smooth=False)
    for k in range(6):
        a = k * math.pi / 3.0
        H.beam((HX - 0.28, HY + 0.18 * math.cos(a), ztop + 1.65 + 0.18 * math.sin(a)),
               (HX - 0.28, HY + 0.98 * math.cos(a), ztop + 1.65 + 0.98 * math.sin(a)), 0.036, "head_orange")
    H.lathe([(0, -0.55), (0.22, -0.55), (0.22, 0.55), (0, 0.55)], (HX, HY, ztop + 1.65), "X", "steel", segs=12)
    # Aviation warning beacon & deck lamps
    H.cyl((HX + 1.2, HY + 0.75, 0), "Z", 0.04, ztop + 1.0, ztop + 1.55, "steel", segs=8)
    H.cyl((HX + 1.2, HY + 0.75, 0), "Z", 0.10, ztop + 1.52, ztop + 1.72, "lamp_red", segs=10)
    for sx in (-1.1, 1.1):
        H.box((HX + sx - 0.08, HX + sx + 0.08), (HY - 0.90, HY - 0.80), (ztop + 0.94, ztop + 1.06), "steel_dark")
        H.box((HX + sx - 0.14, HX + sx + 0.14), (HY - 0.96, HY - 0.78), (ztop + 1.00, ztop + 1.24), "lamp")
    # Shaft collar + suspended ore skip + guide cables
    H.box((HX - 1.15, HX + 1.15), (HY - 1.15, HY + 1.15), (G - 0.08, G + 0.35), "concrete")
    H.box((HX - 0.75, HX + 0.75), (HY - 0.75, HY + 0.75), (G + 0.10, G + 0.38), "dark_grey")
    H.box((HX - 0.45, HX + 0.45), (HY - 0.45, HY + 0.45), (G + 10.5, G + 12.2), "steel")
    H.box((HX - 0.47, HX + 0.47), (HY - 0.47, HY + 0.47), (G + 12.1, G + 12.25), "safety_yellow")
    H.box((HX - 0.35, HX + 0.35), (HY - 0.35, HY + 0.35), (G + 12.22, G + 12.42), "uranium_glow")
    H.beam((HX, HY, G + 12.2), (HX, HY, ztop + 0.45), 0.03, "dark_grey")
    H.beam((HX, HY, G + 0.32), (HX, HY, G + 10.55), 0.024, "dark_grey")

    # Hoist / winding house south of headframe (X: 10.8..15.6, Y: -1.4..2.0)
    WX0, WX1, WY0, WY1 = 10.8, 15.6, -1.4, 2.0
    H.box((WX0 - 0.10, WX1 + 0.10), (WY0 - 0.10, WY1 + 0.10), (G - 0.08, G + 0.36), "concrete")
    H.box((WX0, WX1), (WY0, WY1), (G + 0.32, G + 3.30), "wall_white")
    H.box((WX0 - 0.03, WX1 + 0.03), (WY0 - 0.03, WY1 + 0.03), (G + 0.32, G + 0.90), "concrete_dark")
    gable_roof(H, WX0, WX1, WY0, WY1, G + 3.25, G + 4.45, "roof_grey", "wall_white")
    for u in (12.0, 14.2):
        window(H, "y", WY0, -1, u, 0.95, G + 1.35, 1.05)
    door(H, "x", WX0, -1, 0.2, 1.15, G + 0.36, 2.15, step_z=G - 0.05, awning="roof_grey")
    rad_sign(H, "x", WX0, -1, 1.35, G + 2.0, size=0.60)
    # Rope port on +Y roof/wall facing headframe sheave
    H.box((HX - 0.45, HX + 0.45), (WY1 - 0.05, WY1 + 0.30), (G + 2.55, G + 3.15), "dark_grey")
    H.beam((HX, HY, ztop + 2.90), (HX, WY1 + 0.15, G + 2.85), 0.034, "dark_grey")
    H.beam((HX - 0.18, HY, ztop + 2.85), (HX - 0.18, WY1 + 0.15, G + 2.85), 0.026, "dark_grey")
    objs.append(H.finish("UM_Headframe", col, fix_coplanar=True))
    OBST += [(HX, HY, 3.2), ((WX0 + WX1) / 2, (WY0 + WY1) / 2, 3.0)]

    # ------------------------------------------------------------------------- 3. CRUSHER, CONVEYOR, LEACH & TAILINGS
    P = Builder()
    CX, CY = 2.6, -2.4
    # Concrete pad under processing zone
    P.box((0.2, 9.4), (-4.6, 9.6), (G - 0.08, G + 0.18), "concrete")
    GP = G + 0.18

    # Primary jaw crusher & screening hopper (CX=2.6, CY=-2.4)
    for sx in (-1.35, 1.35):
        for sy in (-1.35, 1.35):
            P.box((CX + sx - 0.12, CX + sx + 0.12), (CY + sy - 0.12, CY + sy + 0.12), (GP - 0.04, GP + 2.8), "steel")
    for sy in (-1.35, 1.35):
        P.beam((CX - 1.35, CY + sy, GP + 0.3), (CX + 1.35, CY + sy, GP + 2.4), 0.05, "steel")
        P.beam((CX + 1.35, CY + sy, GP + 0.3), (CX - 1.35, CY + sy, GP + 2.4), 0.05, "steel")
    P.hexa(
        [(CX - 0.7, CY - 0.7, GP + 2.4), (CX + 0.7, CY - 0.7, GP + 2.4),
         (CX + 0.7, CY + 0.7, GP + 2.4), (CX - 0.7, CY + 0.7, GP + 2.4)],
        [(CX - 1.65, CY - 1.65, GP + 4.3), (CX + 1.65, CY - 1.65, GP + 4.3),
         (CX + 1.65, CY + 1.65, GP + 4.3), (CX - 1.65, CY + 1.65, GP + 4.3)],
        "safety_yellow",
    )
    P.box((CX - 1.75, CX + 1.75), (CY - 1.75, CY + 1.75), (GP + 4.25, GP + 4.85), "steel_dark")
    # Grizzly bars + glowing uranium ore inside hopper
    P.box((CX - 1.50, CX + 1.50), (CY - 1.50, CY + 1.50), (GP + 4.68, GP + 4.88), "ore_pile")
    for gx in (-1.1, -0.55, 0.0, 0.55, 1.1):
        P.box((CX + gx - 0.04, CX + gx + 0.04), (CY - 1.58, CY + 1.58), (GP + 4.86, GP + 4.94), "steel")
    for ox, oy in ((-0.6, -0.4), (0.4, 0.5), (-0.2, 0.7), (0.8, -0.6)):
        P.blob((CX + ox, CY + oy, GP + 4.90), 0.24, (1.1, 0.9, 0.6), "uranium_glow", random.Random(1), jitter=0.15)

    # Crusher side platform + stairs (+X side)
    PX0, PX1, PY0, PY1, PZT = CX + 1.72, CX + 2.80, CY - 1.65, CY + 1.65, GP + 4.25
    P.box((PX0, PX1), (PY0, PY1), (PZT - 0.12, PZT), "steel")
    for yy in (PY0 + 0.12, PY1 - 0.12):
        P.box((PX1 - 0.20, PX1 - 0.10), (yy - 0.06, yy + 0.06), (GP - 0.02, PZT - 0.10), "steel")
    for (xx, yy) in [(PX1 - 0.05, PY0 + 0.06), (PX1 - 0.05, PY1 - 0.06), (PX1 - 0.05, CY), (PX0 + 0.08, PY0 + 0.06)]:
        P.box((xx - 0.035, xx + 0.035), (yy - 0.035, yy + 0.035), (PZT - 0.02, PZT + 1.02), "safety_yellow")
    for zr, wr in ((PZT + 0.98, 0.024), (PZT + 0.55, 0.020)):
        P.beam((PX1 - 0.05, PY0 + 0.06, zr), (PX1 - 0.05, PY1 - 0.06, zr), wr, "safety_yellow")
        P.beam((PX0 + 0.08, PY0 + 0.06, zr + 0.004), (PX1 - 0.05, PY0 + 0.06, zr + 0.004), wr - 0.003, "safety_yellow")
    # Stairs down along +Y
    SX0, SX1 = PX0 + 0.12, PX1 - 0.12
    RUN = PZT / math.tan(math.radians(42))
    s_top, s_bot = Vector((0, PY1 - 0.05, PZT - 0.05)), Vector((0, PY1 + RUN, GP - 0.02))
    for xx in (SX0, SX1):
        P.rbeam((xx, s_top.y, s_top.z), (xx, s_bot.y, s_bot.z), 0.04, 0.11, "steel", up=(1, 0, 0))
        P.beam((xx, s_top.y, s_top.z + 0.92), (xx, s_bot.y - 0.22, s_bot.z + 0.92), 0.024, "safety_yellow")
        P.box((xx - 0.035, xx + 0.035), (s_bot.y - 0.22 - 0.035, s_bot.y - 0.22 + 0.035), (GP - 0.02, GP + 1.0), "safety_yellow")
        for tk in (0.0, 0.33, 0.66):
            bp = s_top.lerp(s_bot, tk)
            P.box((xx - 0.03, xx + 0.03), (bp.y - 0.03, bp.y + 0.03), (bp.z + 0.04, bp.z + 0.94), "safety_yellow")
    for k in range(1, 16):
        p = s_top.lerp(s_bot, k / 16)
        P.box((SX0 + 0.04, SX1 - 0.04), (p.y - 0.12, p.y + 0.12), (p.z + 0.06, p.z + 0.10), "steel")

    # Dust cyclone & red/white striped ventilation stack (X=0.8, Y=-3.2) -> Smoke_Vent
    VX, VY = 0.85, -3.2
    P.box((VX - 0.55, VX + 0.55), (VY - 0.55, VY + 0.55), (GP - 0.04, GP + 2.2), "steel_dark")
    P.cyl((VX, VY, 0), "Z", 0.52, GP + 2.1, GP + 3.4, "safety_yellow", segs=16, smooth=False)
    # Red/white striped stack segments up to z = GP + 10.6 m
    band_z = [GP + 3.4, GP + 4.8, GP + 6.2, GP + 7.6, GP + 9.0, GP + 10.4]
    for k, (z0, z1) in enumerate(zip(band_z[:-1], band_z[1:])):
        r0 = 0.36 - 0.02 * k
        r1 = 0.36 - 0.02 * (k + 1)
        P.lathe([(0, z0), (r0, z0), (r1, z1), (0, z1)], (VX, VY, 0), "Z",
                "sign_red" if k % 2 == 0 else "sign_white", segs=16, smooth=False)
    P.cyl((VX, VY, 0), "Z", 0.32, GP + 10.35, GP + 10.55, "dark_grey", segs=16, smooth=False)
    P.beam((VX + 0.3, VY + 0.3, GP + 2.8), (CX - 1.1, CY - 0.6, GP + 3.2), 0.16, "steel")  # duct to crusher

    # Covered inclined truss conveyor from crusher (Y=-1.8) to yellowcake ore stockpile (Y=5.2)
    b0 = Vector((CX, CY + 0.4, GP + 1.9))
    b1 = Vector((CX, 5.1, GP + 5.2))
    dv = b1 - b0
    dn = dv.normalized()
    upv = Vector((0, -dn.z, dn.y))
    for sx in (-0.58, 0.58):
        P.rbeam(b0 + Vector((sx, 0, 0)), b1 + Vector((sx, 0, 0)), 0.05, 0.085, "steel")
        P.rbeam(b0 + Vector((sx, 0, 0)) - upv * 0.65, b1 + Vector((sx, 0, 0)) - upv * 0.65, 0.042, 0.065, "steel")
        for k in range(8):
            p = b0 + dv * (k / 7.0) + Vector((sx, 0, 0))
            P.beam(p - upv * 0.65, p, 0.032, "steel")
            if k < 7:
                q = b0 + dv * ((k + 1) / 7.0) + Vector((sx, 0, 0))
                P.beam(p - upv * 0.65, q, 0.028, "steel")
    P.rbeam(b0 + upv * 0.12, b1 + upv * 0.12, 0.50, 0.05, "rubber")
    # Corrugated dust hood over middle/upper conveyor + ore on belt
    P.rbeam(b0 + upv * 0.19 + dn * 0.5, b1 + upv * 0.19 - dn * 0.2, 0.28, 0.045, "ore_pile")
    P.rbeam(b0 + upv * 0.48 + dn * 0.8, b1 + upv * 0.48 - dn * 0.1, 0.56, 0.20, "roof_grey")
    for k in range(0, 5):
        p = b0 + dv * (k / 4.0) - upv * 0.65
        for sx in (-0.62, 0.62):
            P.box((p.x + sx - 0.08, p.x + sx + 0.08), (p.y - 0.08, p.y + 0.08), (GP - 0.04, p.z + 0.04), "steel")
        P.box((p.x - 0.72, p.x + 0.72), (p.y - 0.07, p.y + 0.07), (p.z - 0.16, p.z - 0.03), "steel")
    P.cyl((b1.x, b1.y, b1.z + 0.05), "X", 0.30, -0.58, 0.58, "steel", segs=12)

    # Crushed uranium ore stockpile (X=2.6, Y=6.6, radius 2.2) with glowing nuggets
    PILE_Y = 6.6
    rng_p = random.Random(42)
    rings = P.lathe(
        [(2.25, GP - 0.06), (2.05, GP + 0.35), (1.55, GP + 1.35), (0.95, GP + 2.35), (0.35, GP + 3.05), (0.0, GP + 3.2)],
        (CX, PILE_Y, 0), "Z", "ore_pile", segs=18, smooth=False,
    )
    for ring in rings[1:-1]:
        for v in ring:
            rr = Vector((v.co.x - CX, v.co.y - PILE_Y, 0))
            v.co += rr.normalized() * rng_p.uniform(-0.14, 0.14) + Vector((0, 0, rng_p.uniform(-0.08, 0.08)))
    for k in range(10):
        a = k * 0.63 + 0.2
        rr = 0.70 + (k % 3) * 0.42
        # Cone slope goes from (0.35, GP+3.05) -> (0.95, GP+2.35) -> (1.55, GP+1.35) -> (2.05, GP+0.35)
        zz = GP + max(0.32, 3.20 - rr * 1.48)
        P.blob((CX + math.cos(a) * rr, PILE_Y + math.sin(a) * rr, zz), 0.23, (1.15, 0.95, 0.75),
               "uranium_glow" if k % 2 == 0 else "uranium_crys", rng_p, jitter=0.18)

    # Two chemical leach / acid tanks (X=7.2, Y=0.8 and Y=3.8) + overhead catwalk & piping
    for ty in (0.8, 3.8):
        P.box((5.95, 8.45), (ty - 1.25, ty + 1.25), (GP - 0.04, GP + 0.38), "concrete_dark")
        P.lathe([(0, GP + 0.35), (1.15, GP + 0.35), (1.15, GP + 3.95), (0.85, GP + 4.35), (0, GP + 4.35)],
                (7.2, ty, 0), "Z", "tank_silver", segs=20, smooth=False)
        P.cyl((7.2, ty, 0), "Z", 1.18, GP + 3.25, GP + 3.55, "safety_yellow", segs=20, smooth=False)
        P.cyl((7.2, ty, 0), "Z", 1.18, GP + 1.15, GP + 1.40, "pipe_green", segs=20, smooth=False)
    # Catwalk bridge between tank tops + pipe to tailings pond
    P.box((6.75, 7.65), (0.8, 3.8), (GP + 4.32, GP + 4.42), "steel")
    for sx in (6.78, 7.62):
        P.beam((sx, 0.9, GP + 5.25), (sx, 3.7, GP + 5.25), 0.024, "safety_yellow")
        for py in (0.95, 1.9, 2.8, 3.65):
            P.box((sx - 0.03, sx + 0.03), (py - 0.03, py + 0.03), (GP + 4.38, GP + 5.28), "safety_yellow")
    # Process piping from crusher -> tanks -> tailings pond
    P.cyl((CX + 1.3, 0.8, GP + 1.2), "X", 0.14, 0.0, 3.4, "pipe_green", segs=10)
    P.cyl((7.2, 3.8, GP + 2.2), "Y", 0.13, 1.0, 2.8, "pipe_green", segs=10)
    P.cyl((7.2, 6.6, 0), "Z", 0.13, GP + 0.5, GP + 2.25, "pipe_green", segs=10)

    # Concrete-bermed tailings pond (X: 5.5..9.1, Y: 6.4..9.4) - non-overlapping dike corners
    P.box((5.35, 9.25), (6.25, 6.65), (G - 0.08, GP + 0.62), "concrete_dark")
    P.box((5.35, 9.25), (9.15, 9.55), (G - 0.08, GP + 0.62), "concrete_dark")
    P.box((5.35, 5.75), (6.65, 9.15), (G - 0.08, GP + 0.62), "concrete_dark")
    P.box((8.85, 9.25), (6.65, 9.15), (G - 0.08, GP + 0.62), "concrete_dark")
    P.box((5.70, 8.90), (6.60, 9.20), (G - 0.05, GP + 0.34), "tailings")
    for px in (5.55, 7.3, 9.05):
        for py in (6.45, 9.35):
            P.box((px - 0.05, px + 0.05), (py - 0.05, py + 0.05), (GP + 0.58, GP + 1.35), "safety_yellow")
    objs.append(P.finish("UM_Processing", col, fix_coplanar=True))
    OBST += [(CX, CY, 3.2), (CX, PILE_Y, 2.8), (7.2, 2.3, 3.0), (7.3, 7.9, 2.6)]

    # ------------------------------------------------------------------------- 4. SITE BUILDINGS, ADIT, PORTAL, TRUCK & PROPS
    S = Builder()
    rng = random.Random(17)

    # ---- A) Assay Lab & Decon Building (X: -16.0..-10.2, Y: -9.2..-5.8)
    AX0, AX1, AY0, AY1 = -16.0, -10.2, -9.2, -5.8
    S.box((AX0 - 0.10, AX1 + 0.10), (AY0 - 0.10, AY1 + 0.10), (G - 0.08, G + 0.25), "concrete")
    S.box((AX0, AX1), (AY0, AY1), (G + 0.22, G + 3.05), "wall_white")
    S.box((AX0 - 0.03, AX1 + 0.03), (AY0 - 0.03, AY1 + 0.03), (G + 2.88, G + 3.12), "safety_yellow")
    S.box((AX0 - 0.15, AX1 + 0.15), (AY0 - 0.15, AY1 + 0.15), (G + 3.08, G + 3.25), "roof_grey")
    door(S, "y", AY0, -1, -14.6, 1.0, G + 0.25, 2.05, step_z=G - 0.04, awning="roof_grey")
    window(S, "y", AY0, -1, -12.6, 1.4, G + 1.15, 0.95)
    window(S, "y", AY0, -1, -10.9, 0.9, G + 1.15, 0.95, mullion=False)
    window(S, "x", AX1, 1, -7.5, 1.2, G + 1.15, 0.95)
    rad_sign(S, "y", AY0, -1, -13.6, G + 2.15, size=0.58)
    # Roof HVAC unit
    S.box((-14.0, -12.4), (-8.2, -6.9), (G + 3.22, G + 3.85), "steel")
    S.cyl((-13.2, -7.55, 0), "Z", 0.32, G + 3.80, G + 3.92, "dark_grey", segs=12, smooth=False)
    # Decon annex booth on +X side
    S.box((-10.25, -8.85), (-8.6, -6.8), (G - 0.06, G + 2.45), "safety_yellow")
    S.box((-10.30, -8.80), (-8.68, -6.72), (G + 2.40, G + 2.55), "roof_grey")
    door(S, "y", -8.6, -1, -9.55, 0.78, G + 0.05, 1.95, panel="door_teal", step_z=G - 0.04)

    # ---- B) Diesel Generator House & Fuel Tank (X: -16.0..-12.6, Y: -5.0..-3.1)
    GX0, GX1, GY0, GY1 = -16.0, -13.6, -5.0, -3.1
    S.box((GX0 - 0.08, GX1 + 0.08), (GY0 - 0.08, GY1 + 0.08), (G - 0.08, G + 0.16), "concrete")
    S.box((GX0, GX1), (GY0, GY1), (G + 0.14, G + 1.65), "concrete_dark")
    S.box((GX0 - 0.12, GX1 + 0.12), (GY0 - 0.12, GY1 + 0.12), (G + 1.60, G + 1.78), "roof_grey")
    for k in range(4):
        zz = G + 0.45 + k * 0.22
        S.box((GX0 + 0.35, GX1 - 0.35), (GY0 - 0.06, GY0 + 0.02), (zz, zz + 0.09), "dark_grey")
    S.cyl((GX0 + 0.5, GY1 - 0.45, 0), "Z", 0.10, G + 1.70, G + 3.00, "steel", segs=8)
    S.cyl((GX0 + 0.5, GY1 - 0.45, 0), "Z", 0.13, G + 2.95, G + 3.08, "dark_grey", segs=8)
    # Fuel tank beside generator
    for yy in (-4.6, -3.5):
        S.box((-13.1, -12.1), (yy - 0.10, yy + 0.10), (G - 0.05, G + 0.42), "concrete")
    S.cyl((-12.6, -4.05, G + 0.85), "Y", 0.48, -0.9, 0.9, "sign_white", segs=12)
    S.cyl((-12.6, -4.05, G + 0.85), "Y", 0.495, -0.3, -0.18, "sign_red", segs=12)
    S.cyl((-12.6, -4.05, G + 0.85), "Y", 0.495, 0.18, 0.3, "sign_red", segs=12)
    S.beam((-12.6, -3.5, G + 0.65), (-13.6, -3.5, G + 0.65), 0.035, "dark_grey")

    # ---- C) Floodlight Tower near quarry edge (-15.5, -1.6)
    FX, FY = -15.5, -1.6
    S.cyl((FX, FY, 0), "Z", 0.32, G - 0.08, G + 0.30, "concrete", segs=10)
    S.cyl((FX, FY, 0), "Z", 0.12, G + 0.25, G + 9.2, "steel", segs=10)
    S.box((FX - 0.65, FX + 0.65), (FY - 0.20, FY + 0.20), (G + 9.15, G + 9.35), "dark_grey")
    for kx in (-0.42, 0.0, 0.42):
        S.box((FX + kx - 0.14, FX + kx + 0.14), (FY - 0.15, FY + 0.22), (G + 9.30, G + 9.65), "safety_yellow")
        S.box((FX + kx - 0.10, FX + kx + 0.10), (FY + 0.18, FY + 0.26), (G + 9.35, G + 9.60), "lamp")

    # ---- D) Radiation Portal Monitor & Security Guard Booth at Entrance (-4.0, -9.2)
    S.box((-7.6, -5.9), (-9.8, -8.1), (G - 0.08, G + 0.20), "concrete")
    S.box((-7.5, -6.0), (-9.7, -8.2), (G + 0.18, G + 2.45), "wall_white")
    S.box((-7.65, -5.85), (-9.85, -8.05), (G + 2.40, G + 2.58), "roof_grey")
    window(S, "x", -6.0, 1, -8.95, 0.9, G + 1.05, 0.95, mullion=False)
    window(S, "y", -9.7, -1, -6.75, 0.9, G + 1.05, 0.95, mullion=False)
    # Twin radiation portal scanner pillars straddling road at X = -5.6 and X = -2.4, Y = -9.1
    for px in (-5.6, -2.4):
        S.box((px - 0.25, px + 0.25), (-9.35, -8.85), (G - 0.08, G + 0.25), "concrete")
        S.box((px - 0.18, px + 0.18), (-9.28, -8.92), (G + 0.20, G + 3.45), "safety_yellow")
        S.box((px - 0.20, px + 0.20), (-9.32, -8.88), (G + 1.2, G + 2.6), "dark_grey")
        S.box((px - 0.10, px + 0.10), (-9.20, -9.00), (G + 3.42, G + 3.68), "lamp_green" if px < -4 else "lamp_red")
    S.box((-5.75, -2.25), (-9.30, -8.90), (G + 3.25, G + 3.65), "steel_dark")
    S.box((-4.7, -3.3), (-9.36, -8.84), (G + 3.12, G + 3.78), "safety_yellow")
    rad_sign(S, "y", -9.36, -1, -4.0, G + 3.45, size=0.52)

    # ---- E) Tunnel Portal (Adit) + Rails + Ore Carts + Vent Pipe (Bite 0: X=-8.5, Y=1.4..3.5, floor PZ=1.4)
    TXC = -8.5
    S.box((TXC - 1.9, TXC + 1.9), (1.35, 3.2), (PZ - 0.12, PZ + 3.2), "concrete")
    S.box((TXC - 2.0, TXC + 2.0), (1.28, 3.15), (PZ + 3.15, PZ + 3.38), "concrete_dark")
    S.box((TXC - 0.95, TXC + 0.95), (1.30, 3.10), (PZ - 0.02, PZ + 2.15), "dark_grey")
    for sx in (-1.05, 1.05):
        S.box((TXC + sx - 0.14, TXC + sx + 0.14), (1.22, 1.55), (PZ - 0.05, PZ + 2.25), "safety_yellow")
    S.box((TXC - 1.25, TXC + 1.25), (1.20, 1.58), (PZ + 2.18, PZ + 2.45), "safety_yellow")
    for lx in (TXC - 1.45, TXC + 1.45):
        S.box((lx - 0.12, lx + 0.12), (1.18, 1.38), (PZ + 2.45, PZ + 2.72), "lamp")
    rad_sign(S, "y", 1.35, -1, TXC, PZ + 2.82, size=0.52)
    # Ventilation pipe emerging from top-right of portal and running down to ground blower
    S.cyl((TXC + 1.45, 2.2, PZ + 2.85), "Y", 0.22, -1.3, 1.2, "pipe_green", segs=12)
    S.cyl((TXC + 1.45, 0.9, 0), "Z", 0.20, PZ + 0.4, PZ + 2.90, "pipe_green", segs=12)
    S.box((TXC + 1.05, TXC + 1.85), (0.45, 1.35), (PZ - 0.05, PZ + 0.65), "steel_dark")

    # Narrow-gauge rails from tunnel (Y=2.5) to Bite 0 edge (Y=-2.0)
    y_end = -1.9
    for rx in (TXC - 0.36, TXC + 0.36):
        S.box((rx - 0.04, rx + 0.04), (y_end, 2.4), (PZ + 0.05, PZ + 0.13), "steel")
    for k in range(8):
        yy = y_end + 0.20 + k * 0.56
        S.box((TXC - 0.72, TXC + 0.72), (yy - 0.08, yy + 0.08), (PZ - 0.04, PZ + 0.065), "timber_dark")
    S.box((TXC - 0.65, TXC + 0.65), (y_end - 0.08, y_end + 0.12), (PZ - 0.04, PZ + 0.55), "safety_yellow")
    # Two uranium ore carts on the rails
    for yc, glow_fill in ((0.45, True), (-1.05, True)):
        S.box((TXC - 0.58, TXC + 0.58), (yc - 0.58, yc + 0.58), (PZ + 0.24, PZ + 0.78), "steel")
        S.box((TXC - 0.62, TXC + 0.62), (yc - 0.62, yc + 0.62), (PZ + 0.74, PZ + 0.84), "safety_yellow")
        for wx in (TXC - 0.45, TXC + 0.45):
            for wy in (yc - 0.38, yc + 0.38):
                S.cyl((wx, wy, PZ + 0.24), "X", 0.13, -0.04, 0.04, "dark_grey", segs=10)
        if glow_fill:
            S.hexa(
                [(TXC - 0.52, yc - 0.52, PZ + 0.80), (TXC + 0.52, yc - 0.52, PZ + 0.80),
                 (TXC + 0.52, yc + 0.52, PZ + 0.80), (TXC - 0.52, yc + 0.52, PZ + 0.80)],
                [(TXC - 0.34, yc - 0.34, PZ + 1.08), (TXC + 0.34, yc - 0.34, PZ + 1.08),
                 (TXC + 0.34, yc + 0.34, PZ + 1.08), (TXC - 0.34, yc + 0.34, PZ + 1.08)],
                "ore_pile",
            )
            S.blob((TXC, yc, PZ + 1.02), 0.22, (1.2, 1.0, 0.6), "uranium_glow", rng, jitter=0.2)

    # ---- F) Glowing Uranium Ore Veins, Crystal Clusters & Boulders on Quarry Benches
    crystal_spots = [
        (-10.8, 1.8, PZ + 0.15, 0.42),
        (-6.2, 1.5, PZ + 0.15, 0.38),
        (-12.2, 6.8, BITES[1][3] + 0.1, 0.48),
        (-14.0, 4.4, BITES[1][3] + 0.1, 0.40),
        (-4.6, 7.2, BITES[2][3] + 0.1, 0.46),
        (-3.2, 4.8, BITES[2][3] + 0.1, 0.36),
    ]
    for cx0, cy0, cz0, sc_c in crystal_spots:
        # Base ore mound + sharp hexagonal uranium crystal spikes
        S.blob((cx0, cy0, cz0 + 0.05), sc_c * 0.9, (1.3, 1.1, 0.55), "ore_pile", rng, jitter=0.18)
        for k in range(5):
            ang = k * 1.25 + rng.uniform(-0.2, 0.2)
            ox, oy = math.cos(ang) * sc_c * 0.45, math.sin(ang) * sc_c * 0.45
            tip = (cx0 + ox * 1.5, cy0 + oy * 1.5, cz0 + sc_c * rng.uniform(1.0, 1.75))
            base = (cx0 + ox * 0.3, cy0 + oy * 0.3, cz0 - 0.08)
            S.rbeam(base, tip, sc_c * 0.16, sc_c * 0.16, "uranium_crys" if k % 2 == 0 else "uranium_glow")

    # Guardrail fences along pit rims
    fence_pts = []
    for bcx, bcy, br, bfl in BITES:
        rim_r = 0.58 * br + 2.7
        nang = max(8, int(2 * math.pi * rim_r / 1.4))
        posts = []
        for k in range(nang):
            a = 2 * math.pi * k / nang
            ca, sa = math.cos(a), math.sin(a)
            s = 0.58 * br
            while s < 10.0 and scooped(bcx + ca * s, bcy + sa * s):
                s += 0.06
            s += 0.35
            x, y = bcx + ca * s, bcy + sa * s
            z = height(x, y)
            ok = (abs(x) < HX_HALF - 0.9 and abs(y) < HY_HALF - 0.9 and not scooped(x, y) and z - bfl > 1.1
                  and road_dist(x, y) > 1.6 and x < 0.0
                  and min(math.hypot(x - px, y - py) for px, py, _ in fence_pts or [(99, 99, 0)]) > 0.75
                  and abs(height(x + 0.15, y) - z) < 0.25 and abs(height(x, y + 0.15) - z) < 0.25)
            posts.append((x, y, z) if ok else None)
        for k, p in enumerate(posts):
            if p is None:
                continue
            x, y, z = p
            S.box((x - 0.045, x + 0.045), (y - 0.045, y + 0.045), (z - 0.18, z + 0.98), "timber_dark")
            fence_pts.append((x, y, z))
            q = posts[(k + 1) % nang]
            if q is not None and math.hypot(q[0] - x, q[1] - y) < 2.2 and abs(q[2] - z) < 0.75:
                S.beam((x, y, z + 0.90), (q[0], q[1], q[2] + 0.90), 0.028, "safety_yellow")
                S.beam((x, y, z + 0.48), (q[0], q[1], q[2] + 0.48), 0.022, "sign_white")
    OBST += [(x, y, 0.7) for x, y, _ in fence_pts]

    # Haul road dark tire ruts (clamped inside footprint, spur starts past main intersection)
    for r_idx, pts in enumerate((ROAD_MAIN, [(-3.0, -6.5), (2.5, -6.5), (10.5, -6.5)])):
        path = []
        for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
            nseg = max(2, int(math.hypot(bx - ax, by - ay) / 0.45))
            for k in range(nseg):
                path.append(Vector((ax + (bx - ax) * k / nseg, ay + (by - ay) * k / nseg, 0)))
        path.append(Vector((*pts[-1], 0)))
        tang = []
        for i in range(len(path)):
            a, b = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
            t = (b - a).normalized()
            tang.append(Vector((-t.y, t.x, 0)))
        for off in (-0.48, 0.48):
            rows = []
            for i in range(len(path)):
                c = path[i] + tang[i] * off
                row = []
                for ss in (-0.12, 0.12):
                    p = c + tang[i] * ss
                    px = max(-HX_HALF + 0.06, min(HX_HALF - 0.06, p.x))
                    py = max(-HY_HALF + 0.06, min(HY_HALF - 0.06, p.y))
                    gz = height(px, py)
                    row.append(S.bm.verts.new((px, py, gz - 0.04)))
                    row.append(S.bm.verts.new((px, py, gz + 0.022)))
                rows.append(row)
            fs = []
            for r0, r1 in zip(rows[:-1], rows[1:]):
                for q in ((1, 3), (3, 2), (2, 0), (0, 1)):
                    fs.append(S.bm.faces.new([r0[q[0]], r0[q[1]], r1[q[1]], r1[q[0]]]))
            fs.append(S.bm.faces.new([rows[0][0], rows[0][1], rows[0][3], rows[0][2]]))
            fs.append(S.bm.faces.new([rows[-1][2], rows[-1][3], rows[-1][1], rows[-1][0]]))
            S._finish_shell(fs, "gravel_dark", False)

    # ---- G) Yellowcake Loading Pad, Drum Pallets, Forklift & Haul Truck (+X/-Y)
    S.box((9.6, 16.6), (-9.6, -2.8), (G - 0.08, G + 0.16), "concrete")
    GY = G + 0.16
    # Yellow hazard parking box for haul truck
    for (bx0, bx1, by0, by1, bz1) in (
        (9.9, 12.7, -9.2, -9.08, GY + 0.025),
        (9.9, 12.7, -3.5, -3.38, GY + 0.025),
        (9.9, 10.02, -9.2, -3.38, GY + 0.032),
        (12.58, 12.7, -9.2, -3.38, GY + 0.032),
    ):
        S.box((bx0, bx1), (by0, by1), (GY - 0.02, bz1), "safety_yellow")

    # Mining haul truck parked at (11.3, -6.3), facing -Y
    TX, TY = 11.3, -6.3
    S.box((TX - 0.55, TX + 0.55), (TY - 2.2, TY + 2.2), (GY + 0.52, GY + 0.84), "dark_grey")
    S.box((TX - 1.12, TX + 1.12), (TY - 2.45, TY - 1.15), (GY + 0.72, GY + 2.50), "safety_yellow")
    wall_box(S, "y", TY - 2.45, -1, TX - 0.95, TX + 0.95, 0.0, 0.035, GY + 1.65, GY + 2.35, "glass")
    for sx in (-1, 1):
        wall_box(S, "x", TX + sx * 1.12, sx, TY - 2.2, TY - 1.4, 0.0, 0.035, GY + 1.70, GY + 2.30, "glass")
    S.box((TX - 1.18, TX + 1.18), (TY - 2.60, TY - 2.42), (GY + 0.52, GY + 0.82), "dark_grey")
    for sx in (-0.82, 0.82):
        S.box((TX + sx - 0.14, TX + sx + 0.14), (TY - 2.52, TY - 2.44), (GY + 1.02, GY + 1.22), "lamp")
    S.hexa(
        [(TX - 1.08, TY - 1.0, GY + 0.92), (TX + 1.08, TY - 1.0, GY + 0.92),
         (TX + 1.08, TY + 2.35, GY + 0.92), (TX - 1.08, TY + 2.35, GY + 0.92)],
        [(TX - 1.22, TY - 1.1, GY + 2.22), (TX + 1.22, TY - 1.1, GY + 2.22),
         (TX + 1.22, TY + 2.55, GY + 1.90), (TX - 1.22, TY + 2.55, GY + 1.90)],
        "safety_yellow",
    )
    S.box((TX - 1.26, TX + 1.26), (TY - 1.20, TY - 1.05), (GY + 2.15, GY + 2.65), "safety_yellow")
    # Truck load: shielded uranium ore + glowing accents
    S.hexa(
        [(TX - 0.95, TY - 0.85, GY + 1.95), (TX + 0.95, TY - 0.85, GY + 1.95),
         (TX + 0.95, TY + 2.20, GY + 1.70), (TX - 0.95, TY + 2.20, GY + 1.70)],
        [(TX - 0.55, TY - 0.45, GY + 2.40), (TX + 0.55, TY - 0.45, GY + 2.40),
         (TX + 0.55, TY + 1.70, GY + 2.15), (TX - 0.55, TY + 1.70, GY + 2.15)],
        "ore_pile",
    )
    S.blob((TX + 0.1, TY + 0.5, GY + 2.25), 0.25, (1.2, 1.0, 0.55), "uranium_glow", rng, jitter=0.18)
    for wy in (TY - 1.75, TY + 0.85, TY + 1.85):
        for sx in (-1, 1):
            S.cyl((TX + sx * 0.94, wy, GY + 0.50), "X", 0.52, -0.22, 0.22, "rubber", segs=12, smooth=False)
            S.cyl((TX + sx * 0.94, wy, GY + 0.50), "X", 0.24, -0.24, 0.24, "steel", segs=8, smooth=False)
        S.cyl((TX, wy, GY + 0.50), "X", 0.08, -0.8, 0.8, "dark_grey", segs=6)

    # Yellowcake drums on timber pallets (X: 13.8..16.2, Y: -9.0..-4.0)
    DRUM = [
        (0, 0.0), (0.30, 0.0), (0.30, 0.08), (0.32, 0.10), (0.30, 0.12),
        (0.30, 0.44), (0.32, 0.46), (0.30, 0.48), (0.30, 0.82), (0.32, 0.84),
        (0.30, 0.87), (0.30, 0.94), (0, 0.94),
    ]
    for py in (-8.4, -6.5, -4.6):
        S.box((13.9, 16.0), (py - 0.72, py + 0.72), (GY - 0.04, GY + 0.14), "timber")
        for dx in (14.4, 15.1, 15.65):
            for dy in (py - 0.34, py + 0.34):
                S.lathe(DRUM, (dx, dy, GY + 0.12), "Z", "yellowcake", segs=10, smooth=False)
                S.cyl((dx, dy, 0), "Z", 0.315, GY + 0.52, GY + 0.68, "dark_grey", segs=10, smooth=False)
    # Second tier of drums on back pallet
    for dx in (14.7, 15.4):
        S.lathe(DRUM, (dx, -4.6, GY + 1.04), "Z", "yellowcake", segs=10, smooth=False)
        S.cyl((dx, -4.6, 0), "Z", 0.315, GY + 1.44, GY + 1.60, "dark_grey", segs=10, smooth=False)

    # Small yellow forklift beside drum pallets (X=13.5, Y=-3.55, facing +X)
    FXL, FYL = 13.5, -3.55
    S.box((FXL - 0.75, FXL + 0.45), (FYL - 0.45, FYL + 0.45), (GY + 0.22, GY + 0.82), "head_orange")
    S.box((FXL - 0.75, FXL - 0.35), (FYL - 0.42, FYL + 0.42), (GY + 0.80, GY + 1.05), "dark_grey")
    for sy in (-0.38, 0.38):
        S.box((FXL - 0.38, FXL + 0.25), (FYL + sy - 0.04, FYL + sy + 0.04), (GY + 0.80, GY + 1.85), "dark_grey")
        S.box((FXL + 0.46, FXL + 0.56), (FYL + sy - 0.05, FYL + sy + 0.05), (GY + 0.16, GY + 2.05), "steel_dark")
        S.box((FXL + 0.54, FXL + 1.38), (FYL + sy * 0.65 - 0.05, FYL + sy * 0.65 + 0.05), (GY + 0.22, GY + 0.28), "steel")
    # Forklift carriage crossbar connecting mast uprights & forks + palletized drum on forks
    S.box((FXL + 0.44, FXL + 0.56), (FYL - 0.42, FYL + 0.42), (GY + 0.20, GY + 0.55), "steel_dark")
    S.box((FXL + 0.68, FXL + 1.36), (FYL - 0.38, FYL + 0.38), (GY + 0.27, GY + 0.38), "timber")
    S.lathe(DRUM, (FXL + 1.02, FYL, GY + 0.37), "Z", "yellowcake", segs=10, smooth=False)
    S.cyl((FXL + 1.02, FYL, 0), "Z", 0.315, GY + 0.77, GY + 0.93, "dark_grey", segs=10, smooth=False)
    S.box((FXL - 0.40, FXL + 0.28), (FYL - 0.42, FYL + 0.42), (GY + 1.82, GY + 1.90), "dark_grey")
    for wx in (FXL - 0.55, FXL + 0.25):
        for sy in (-0.48, 0.48):
            S.cyl((wx, FYL + sy, GY + 0.24), "Y", 0.24, -0.10, 0.10, "rubber", segs=10)

    # ---- H) Perimeter Security Fence (inside [-17.0, 17.0] x [-10.0, 10.0], gate gap X: -5.8..-2.2 at Y=-10.0)
    fence_seg = [
        ((-17.0, -10.0), (-5.8, -10.0), 0.0),
        ((-2.2, -10.0), (17.0, -10.0), 0.0),
        ((17.0, -10.0), (17.0, 10.0), 0.025),
        ((17.0, 10.0), (-17.0, 10.0), 0.0),
        ((-17.0, 10.0), (-17.0, -10.0), 0.025),
    ]
    seen_posts = set()
    for (x0, y0), (x1, y1), z_off in fence_seg:
        L = math.hypot(x1 - x0, y1 - y0)
        nposts = max(2, int(round(L / 2.2)))
        for k in range(nposts + 1):
            t = k / nposts
            px = x0 + (x1 - x0) * t
            py = y0 + (y1 - y0) * t
            pkey = (round(px, 2), round(py, 2))
            if pkey not in seen_posts:
                seen_posts.add(pkey)
                pz = height(px, py)
                S.box((px - 0.045, px + 0.045), (py - 0.045, py + 0.045), (pz - 0.15, pz + 1.65), "steel_dark")
        for k in range(nposts):
            t0, t1 = k / nposts, (k + 1) / nposts
            ax, ay = x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0
            bx, by = x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1
            za, zb = height(ax, ay), height(bx, by)
            S.beam((ax, ay, za + 1.52 + z_off), (bx, by, zb + 1.52 + z_off), 0.025, "steel")
            S.beam((ax, ay, za + 0.85 + z_off), (bx, by, zb + 0.85 + z_off), 0.020, "steel")

    # Scattered boulders on ridge & yard edges (kept inside +-16.5 x +-9.8)
    boulder_spots = [
        (-15.2, 2.2, 0.75), (-14.8, 7.8, 0.85), (-8.5, 8.8, 0.80), (-1.5, 8.6, 0.70),
        (-2.2, 1.2, 0.65), (-13.0, -1.5, 0.60), (0.2, 2.8, 0.55), (-6.8, -4.5, 0.55),
    ]
    for bx, by, br in boulder_spots:
        gz = height(bx, by)
        S.blob((bx, by, gz + br * 0.25), br, (1.05, rng.uniform(0.8, 1.15), 0.65),
               None, rng, mats=["boulder", "rock", "rock_ochre"])
        OBST.append((bx, by, br + 0.4))

    objs.append(S.finish("UM_Site", col, fix_coplanar=True))
    OBST += [
        (-13.1, -7.5, 3.8), (-14.5, -4.0, 2.5), (-15.5, -1.6, 1.2),
        (-6.7, -9.0, 1.8), (-4.0, -9.1, 2.2), (TX, TY, 3.2), (14.8, -6.5, 2.8),
    ]

    # ------------------------------------------------------------------------- 5. HARDY VEGETATION ON PERIMETER RIDGE
    N = Builder()
    rng_v = random.Random(99)
    trees = []

    def tree_ok(x, y):
        if abs(x) > HX_HALF - 1.6 or abs(y) > HY_HALF - 1.6:
            return False
        if x > -0.8 and y < 8.5:
            return False
        if road_dist(x, y) < 2.2 or scooped(x, y):
            return False
        if any(math.hypot(x - ox, y - oy) < orr for ox, oy, orr in OBST):
            return False
        if any(math.hypot(x - tx, y - ty) < 2.4 for tx, ty in trees):
            return False
        z = height(x, y)
        if abs(height(x + 0.35, y) - z) > 0.35 or abs(height(x, y + 0.35) - z) > 0.35:
            return False
        return True

    for _ in range(2500):
        if len(trees) >= 14:
            break
        x = rng_v.uniform(-15.8, -0.5)
        y = rng_v.uniform(-2.0, 9.0)
        if tree_ok(x, y):
            trees.append((x, y))
            z = height(x, y)
            s = rng_v.uniform(0.75, 1.15)
            N.lathe([(0, 0), (0.15 * s, 0), (0.11 * s, 1.4 * s), (0, 1.4 * s)], (x, y, z - 0.14), "Z", "trunk", segs=6, smooth=False)
            for k, (r, a0, a1) in enumerate(((1.15, 0.85, 2.4), (0.85, 1.8, 3.2), (0.55, 2.7, 4.0))):
                N.lathe([(0, a0 * s), (r * s, a0 * s), (0, a1 * s)], (x, y, z - 0.05), "Z",
                        "leaf" if k % 2 == 0 else "leaf_olive", segs=7, smooth=False, phase=0.4 * k)

    # Dry scrub grass tufts
    tufts = 0
    for _ in range(2500):
        if tufts >= 90:
            break
        x = rng_v.uniform(-16.2, 16.2)
        y = rng_v.uniform(-9.4, 9.4)
        if scooped(x, y) or in_yard(x, y) or road_dist(x, y) < 1.6:
            continue
        if any(math.hypot(x - ox, y - oy) < orr * 0.7 for ox, oy, orr in OBST):
            continue
        z = height(x, y)
        if abs(height(x + 0.25, y) - z) > 0.18 or abs(height(x, y + 0.25) - z) > 0.18:
            continue
        tufts += 1
        a0 = rng_v.uniform(0, 6.28)
        tone = ("grass_dry", "grass", "grass_dark")[tufts % 3]
        for k in range(3):
            a = a0 + k * 2.094
            ox, oy = math.cos(a) * 0.06, math.sin(a) * 0.06
            hh = rng_v.uniform(0.22, 0.38)
            N.lathe([(0, -0.05), (0.06, 0), (0, hh)], (x + ox, y + oy, z - 0.08), "Z", tone, segs=4, smooth=False, phase=a)

    objs.append(N.finish("UM_Nature", col))

    # ------------------------------------------------------------------------- 6. SMOKE EMITTERS
    def make_smoke(name, loc, rate, radius, speed, life, grow, color):
        em = bpy.data.objects.new(name, None)
        em.empty_display_type = "SINGLE_ARROW"
        em.empty_display_size = 0.6
        em.location = loc
        em["emitter"] = "smoke"
        em["rate"] = rate
        em["radius"] = radius
        em["speed"] = speed
        em["life"] = life
        em["grow"] = grow
        em["color"] = color
        col.objects.link(em)
        return em

    sm_vent = make_smoke("Smoke_Vent", (VX, VY, GP + 10.65), 6.0, 0.30, 1.3, 5.0, 3.0, "#cfd8cc")
    sm_gen = make_smoke("Smoke_Generator", (GX0 + 0.5, GY1 - 0.45, G + 3.15), 4.0, 0.12, 1.0, 3.2, 2.6, "#55585a")

    # ------------------------------------------------------------------------- 7. GROUND ON Z = 0 & EXPORT
    bpy.context.view_layer.update()
    low_z = min((o.matrix_world @ Vector(c)).z for o in objs for c in o.bound_box)
    for o in bpy.data.objects:
        if o.parent is None:
            o.location.z -= low_z
    bpy.context.view_layer.update()

    # Apply location offset into object origins/mesh? Keep object locations clean or apply transforms:
    # Actually applying location keeps origin at (0,0,0) while vertex z >= 0!
    for o in objs:
        with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o], selected_editable_objects=[o]):
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.context.view_layer.update()

    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    tris = 0
    for ob in objs:
        tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
        for c in ob.bound_box:
            wc = ob.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, wc))
            mx = Vector(map(max, mx, wc))

    ROOT.mkdir(parents=True, exist_ok=True)
    blend_path = ROOT / f"{SLUG}.blend"
    glb_path = ROOT / f"{SLUG}.glb"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    for o in bpy.data.objects:
        o.select_set(o in objs or o in (sm_vent, sm_gen))
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_extras=True,
    )

    dims = [round(v, 3) for v in (mx - mn)]
    print("@@JSON@@" + json.dumps({
        "blend": str(blend_path),
        "glb": str(glb_path),
        "glb_bytes": glb_path.stat().st_size,
        "dimensions_m": dims,
        "min_xyz": [round(v, 3) for v in mn],
        "max_xyz": [round(v, 3) for v in mx],
        "tris": tris,
        "trees": len(trees),
        "tufts": tufts,
    }))


if __name__ == "__main__":
    build_scene()
