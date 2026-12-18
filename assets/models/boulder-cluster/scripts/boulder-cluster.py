"""
Terrain decor kit (plans/done/map-generation-plan.md 6.2 M5, M6; 6.3 M12, M13): the larger natural set pieces the terrain
study scatters next to the single vegetation elements. This one file builds every piece; only the SLUG line differs
between the copies in assets/models/<slug>/scripts/<slug>.py:
    reeds            M5  a 15 x 15 m reed bed: a shallow, muddy pool (water at z 0.22) in dense reed, sedge and
                         cattail clumps that thin out to a ragged edge
    shore-rocks      M6  a 10 x 10 m group of 8 rounded, angular stones (0.5-2.5 m) on a gravel patch, a few low
                         enough to stand half in water at z 0.22, moss on their tops
    rock-outcrop-a   M12 a 20 x 20 m rock outcrop for steep mountain sides: one layered block 3-8 m high
    rock-outcrop-b   M12 the same, as two or three smaller layered blocks
    boulder-cluster  M13 a 10 x 10 m cluster of 7 boulders like those at the foot of mountain-1000-a (bipyramids in
                         its rock colours), with moss

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py
Outputs (model folder = parent of this script's folder):
    assets/models/<slug>/<slug>.blend
    assets/models/<slug>/<slug>.glb

Conventions (6.1 K1-K7): 1 BU = 1 m, Z up, the centre on the origin. The ground level of the piece is z 0.3 (the rim of
the map elements, K6): the terrain study places the origin 0.3 m under the ground. The rocks reach well under it
(outcrops 1.5 m, boulders 1 m) so they sit on a slope without a gap (M12-a). Every piece is two objects, <Piece>_LOD0
and <Piece>_LOD1 (the far step: the same silhouette, fewer faces). One material: face-corner colours (glTF COLOR_0),
flat low-poly; the edges that meet the ground take the terrain colour (#7fa35a). Seeded (random.Random): reproducible.
"""
import math
import random
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

SLUG = "boulder-cluster"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green-bf/assets/models") / SLUG

GROUND = 0.3   # the ground level of the pieces (K6)
WATER = 0.22   # the water surface of the reed bed's pool and of the shore (M5, M6)


def lin(r, g, b):
    f = lambda u: u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), 1.0)


C = {k: lin(*v) for k, v in {
    "terrain": (0x7f / 255, 0xa3 / 255, 0x5a / 255), "mud": (0.36, 0.30, 0.20), "mud_wet": (0.26, 0.22, 0.15),
    "water": (0.24, 0.42, 0.50),
    "reed": (0.56, 0.60, 0.30), "reed_dark": (0.40, 0.48, 0.22), "plume": (0.50, 0.38, 0.24), "sedge": (0.30, 0.44, 0.18),
    "cattail": (0.36, 0.22, 0.12),
    "gravel": (0.62, 0.58, 0.50), "gravel_dark": (0.48, 0.45, 0.40), "sand": (0.74, 0.68, 0.52),
    "stone": (0.52, 0.50, 0.46), "stone_brown": (0.50, 0.43, 0.35), "stone_dark": (0.36, 0.35, 0.33),
    "moss": (0.28, 0.40, 0.16),
    # mountain-1000-a's rock colours (scree, rock, rock_dark), sRGB of its linear values
    "m_scree": (0.75, 0.73, 0.70), "m_rock": (0.71, 0.70, 0.68), "m_rock_dark": (0.60, 0.59, 0.58),
    "strata_a": (0.58, 0.55, 0.50), "strata_b": (0.46, 0.44, 0.41), "strata_c": (0.66, 0.60, 0.52),
    "pine": (0.14, 0.35, 0.18), "pine_dark": (0.09, 0.26, 0.14), "bark": (0.30, 0.20, 0.12),
}.items()}


class Mesh:
    """One object's bmesh; every new face gets a colour (face-corner attribute "Col")."""

    def __init__(self):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new("Col")

    def paint_new(self, before, fn):
        self.bm.normal_update()
        for f in self.bm.faces:
            if f in before:
                continue
            c = fn(f)
            for lp in f.loops:
                lp[self.col] = c

    def cone(self, p0, p1, r0, r1, seg, colour, cap=True):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        m = Matrix.Translation((p0 + p1) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=cap, cap_tris=True, segments=seg, radius1=r0, radius2=r1, depth=d.length, matrix=m)
        self.paint_new(before, lambda f: colour)

    def stone(self, centre, radii, colour, rng, u=7, v=5, jitter=0.16, moss=None, rot=None):
        before = set(self.bm.faces)
        m = Matrix.Translation(centre) @ Matrix.Rotation(rng.uniform(0, math.pi) if rot is None else rot, 4, "Z") @ Matrix.Diagonal(Vector((*radii, 1.0)))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1.0, matrix=m)
        for vert in res["verts"]:
            vert.co += Vector((rng.uniform(-1, 1) * radii[0], rng.uniform(-1, 1) * radii[1], rng.uniform(-0.5, 1) * radii[2])) * jitter

        def col(f):
            c = moss if (moss and f.normal.z > 0.85 and rng.random() < 0.55) else colour   # moss on some tops
            k = 1.0 + rng.uniform(-0.07, 0.07)
            return (c[0] * k, c[1] * k, c[2] * k, 1.0)
        self.paint_new(before, col)

    def disc(self, centre_z, radius_fn, seg, colour_in, colour_rim, rim_z, rings=2):
        """A flat, ragged patch on the ground: a centre fan at centre_z, the rim at rim_z in the rim colour."""
        before = set(self.bm.faces)
        centre = self.bm.verts.new((0, 0, centre_z))
        loops = []
        for k in range(1, rings + 1):
            t = k / rings
            z = centre_z + (rim_z - centre_z) * t
            loops.append([self.bm.verts.new((radius_fn(2 * math.pi * i / seg) * t * math.cos(2 * math.pi * i / seg),
                                             radius_fn(2 * math.pi * i / seg) * t * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
        inner = loops[0]
        for i in range(seg):
            self.bm.faces.new((centre, inner[i], inner[(i + 1) % seg]))
        for a, b in zip(loops, loops[1:]):
            for i in range(seg):
                self.bm.faces.new((a[i], b[i], b[(i + 1) % seg], a[(i + 1) % seg]))
        rim = set(loops[-1])
        self.paint_new(before, lambda f: colour_rim if all(v in rim for v in f.verts[:2]) or sum(v in rim for v in f.verts) >= 2 else colour_in)
        return loops[-1]

    def tris(self):
        return sum(len(f.verts) - 2 for f in self.bm.faces)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
col = bpy.data.collections.new(SLUG.replace("-", "_"))
scene.collection.children.link(col)

MAT = bpy.data.materials.new(f"M_{SLUG}")
if MAT.node_tree is None:
    MAT.use_nodes = True
_nt = MAT.node_tree
_bsdf = next(n for n in _nt.nodes if n.type == "BSDF_PRINCIPLED")
_attr = _nt.nodes.new("ShaderNodeVertexColor")
_attr.layer_name = "Col"
_nt.links.new(_attr.outputs["Color"], _bsdf.inputs["Base Color"])
_bsdf.inputs["Roughness"].default_value = 0.9
MAT.diffuse_color = (0.45, 0.45, 0.4, 1.0)

REPORT = []


def emit(mesh, name, lod, x_off):
    bmesh.ops.triangulate(mesh.bm, faces=[f for f in mesh.bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(mesh.bm, faces=list(mesh.bm.faces))
    uv = mesh.bm.loops.layers.uv.new("UVMap")
    mesh.bm.normal_update()
    for f in mesh.bm.faces:
        ax = max(range(3), key=lambda i: abs(f.normal[i]))
        a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co[a] / 8.0, lp.vert.co[b] / 8.0)
    full = f"{name}_LOD{lod}"
    me = bpy.data.meshes.new(full)
    tris = mesh.tris()
    mesh.bm.to_mesh(me)
    mesh.bm.free()
    ca = me.color_attributes
    ca.active_color = ca["Col"]
    try:
        ca.render_color_index = ca.find("Col")
    except AttributeError:
        pass
    me.materials.append(MAT)
    ob = bpy.data.objects.new(full, me)
    ob.location = (x_off, 0.0, 0.0)
    ob["decor"] = SLUG
    ob["lod"] = str(lod)
    col.objects.link(ob)
    REPORT.append((full, tris))


def ragged(rng, base, amp, k=5):
    """A ragged outline: radius by angle (a few sines with random phases)."""
    ph = [rng.uniform(0, 2 * math.pi) for _ in range(k)]
    am = [amp * rng.uniform(0.4, 1.0) / (1 + 0.6 * q) for q in range(k)]
    return lambda a: base * (1 + sum(am[q] * math.sin((q + 2) * a + ph[q]) for q in range(k)))


# ----------------------------------------------------------------------------- M5 reeds
def reed_clump(m, x, y, h, rng, lod):
    """A clump of reed stalks with plumes leaning out of one rootstock (LOD1: one tapered cone with its plume)."""
    if lod:
        m.cone((x, y, GROUND - 0.3), (x, y, GROUND + h * 0.8), 0.45, 0.2, 4, C["reed"], cap=False)
        m.cone((x, y, GROUND + h * 0.7), (x, y, GROUND + h), 0.28, 0.0, 4, C["plume"], cap=False)
        return
    for k in range(5):
        a = 2 * math.pi * k / 5 + rng.uniform(-0.3, 0.3)
        d = rng.uniform(0.2, 0.45)
        root, tip = Vector((x, y, GROUND - 0.3)), Vector((x + math.cos(a) * d, y + math.sin(a) * d, GROUND + h * rng.uniform(0.8, 1.05)))
        m.cone(root, tip, 0.04, 0.015, 3, C["reed" if k % 2 else "reed_dark"], cap=False)   # all from one root: they meet
        # the plume: a spindle growing out of the stalk (its narrow foot cuts the stalk, so they are one)
        dn = (tip - root).normalized()
        foot, mid = root + (tip - root) * 0.84, tip + dn * 0.05
        m.cone(foot, mid, 0.01, 0.08, 3, C["plume"], cap=False)
        m.cone(mid, tip + dn * 0.3, 0.08, 0.0, 3, C["plume"], cap=False)


def sedge(m, x, y, rng):
    for k in range(5):
        a = 2 * math.pi * k / 5 + rng.uniform(-0.3, 0.3)
        m.cone((x, y, GROUND - 0.3), (x + math.cos(a) * 0.35, y + math.sin(a) * 0.35, GROUND + rng.uniform(0.5, 0.8)),
               0.05, 0.0, 3, C["sedge"], cap=False)


def cattail(m, x, y, rng):
    for k in range(4):
        a = 2 * math.pi * k / 4 + rng.uniform(-0.3, 0.3)
        m.cone((x, y, GROUND - 0.3), (x + math.cos(a) * 0.3, y + math.sin(a) * 0.3, GROUND + 1.5), 0.06, 0.0, 3, C["reed_dark"], cap=False)
    m.cone((x, y, GROUND - 0.3), (x + 0.05, y, GROUND + 1.8), 0.025, 0.015, 3, C["reed"], cap=False)
    m.cone((x + 0.04, y, GROUND + 1.45), (x + 0.05, y, GROUND + 1.75), 0.06, 0.055, 5, C["cattail"])


def reeds(x_off):
    rng = random.Random(505)
    pool = ragged(rng, 3.2, 0.18)     # the pool's shore line
    bed = ragged(rng, 6.4, 0.1)       # the reed bed's ragged outer edge
    # the clumps: a jittered grid inside the bed, outside the pool, thinning towards the edge
    spots = []
    for gx in range(-7, 8):
        for gy in range(-7, 8):
            x, y = gx * 0.95 + rng.uniform(-0.35, 0.35), gy * 0.95 + rng.uniform(-0.35, 0.35)
            a, r = math.atan2(y, x), math.hypot(x, y)
            if r < pool(a) + 0.2 or r > bed(a):
                continue
            edge = (r - pool(a)) / (bed(a) - pool(a))
            if rng.random() < edge * 0.75:   # the edge thins out
                continue
            spots.append((x, y, r, a))
    for lod in (0, 1):
        m = Mesh()
        # the pool: the water at z 0.22 and its muddy bank rising from the water's edge to the ground level, one
        # surface (the bank's inner ring is the water's rim)
        seg = 18 if lod == 0 else 10
        ang = [2 * math.pi * i / seg for i in range(seg)]
        before = set(m.bm.faces)
        centre = m.bm.verts.new((0, 0, WATER))
        rim = [m.bm.verts.new((pool(a) * math.cos(a), pool(a) * math.sin(a), WATER)) for a in ang]
        out = [m.bm.verts.new((pool(a) * 1.45 * math.cos(a), pool(a) * 1.45 * math.sin(a), GROUND + 0.02)) for a in ang]
        water = set()
        for i in range(seg):
            water.add(m.bm.faces.new((centre, rim[i], rim[(i + 1) % seg])))
            m.bm.faces.new((rim[i], out[i], out[(i + 1) % seg], rim[(i + 1) % seg]))
        m.paint_new(before, lambda f: C["water"] if f in water else C["mud"])
        rng2 = random.Random(77)
        for k, (x, y, r, a) in enumerate(spots):
            near_pool = r < pool(a) + 1.6
            kind = rng2.random()
            if lod == 1:
                if k % 3 == 0:
                    reed_clump(m, x, y, rng2.uniform(1.6, 2.5), rng2, 1)
                continue
            if kind < 0.7:
                reed_clump(m, x, y, rng2.uniform(1.5, 2.5), rng2, 0)
            elif kind < 0.88:
                sedge(m, x, y, rng2)
            elif near_pool:
                cattail(m, x, y, rng2)
            else:
                sedge(m, x, y, rng2)
        emit(m, "Reeds", lod, x_off)


# ----------------------------------------------------------------------------- M6 shore rocks
def shore_rocks(x_off):
    rng = random.Random(606)
    rocks = []   # (x, y, radii, colour, low)
    for k in range(8):
        a, d = k * 2.39996 + rng.uniform(-0.3, 0.3), 0.6 + 3.2 * ((k * 0.618) % 1.0)
        s = rng.uniform(0.5, 2.5) if k else 2.5
        low = d > 2.8   # the outer ones low: they stand half in the water at the shore
        rocks.append((math.cos(a) * d, math.sin(a) * d, (s * 0.55, s * 0.45, s * (0.28 if low else 0.42)),
                      C[("stone", "stone_brown", "stone_dark")[k % 3]], low))
    for lod in (0, 1):
        m = Mesh()
        # the gravel patch under them (ragged), its rim in the terrain colour
        patch = ragged(rng if lod == 0 else random.Random(1), 4.6, 0.12)
        m.disc(GROUND + 0.03, patch, 16 if lod == 0 else 9, C["gravel"], C["terrain"], GROUND - 0.02, rings=2 if lod == 0 else 1)
        if lod == 0:
            for k in range(14):   # pebbles on the gravel
                a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0.5, 4.2)
                m.stone((math.cos(a) * d, math.sin(a) * d, GROUND + 0.02), (0.14, 0.11, 0.06), C["gravel_dark"], rng, 4, 3, 0.1)
        for x, y, radii, colour, low in rocks:
            sink = radii[2] * (0.9 if low else 0.55)   # the low ones sink deeper: their tops near the water at 0.22
            r2 = random.Random(int(x * 100) + int(y * 10))
            if lod == 0:
                m.stone((x, y, GROUND + radii[2] - sink * 1.4), radii, colour, r2, 8, 6, 0.14, moss=C["moss"])
            else:
                m.stone((x, y, GROUND + radii[2] - sink * 1.4), radii, colour, r2, 5, 3, 0.08)
        emit(m, "ShoreRocks", lod, x_off)


# ----------------------------------------------------------------------------- M12 rock outcrops
def strata_block(m, cx, cy, w, d, h, rot, rng, sink=1.5, layers=None):
    """A layered rock block: stacked, slightly offset and tapering slabs (1-2 m each) in the rock's shades; the bottom
    slab reaches `sink` under the ground level."""
    z = GROUND - sink
    top = GROUND + h
    k = 0
    while z < top - 0.3:
        t = rng.uniform(1.0, 2.0) if layers is None else layers
        z1 = min(top, z + t)
        f = 1.0 - 0.35 * max(0.0, (z - GROUND)) / max(h, 1.0)
        ox, oy = rng.uniform(-0.25, 0.25) * w * 0.15, rng.uniform(-0.25, 0.25) * d * 0.15
        before = set(m.bm.faces)
        mat = Matrix.Translation((cx + ox, cy + oy, (z + z1) / 2 + 0.05)) @ Matrix.Rotation(rot + rng.uniform(-0.12, 0.12), 4, "Z") \
            @ Matrix.Diagonal(Vector((w * f * rng.uniform(0.9, 1.05), d * f * rng.uniform(0.9, 1.05), z1 - z + 0.1, 1.0)))
        res = bmesh.ops.create_cube(m.bm, size=1.0, matrix=mat)
        for v in res["verts"]:   # angular, not boxy: the corners pulled in and out
            v.co.x += rng.uniform(-0.12, 0.12) * w * f
            v.co.y += rng.uniform(-0.12, 0.12) * d * f
        shade = C[("strata_a", "strata_b", "strata_c")[k % 3]]
        m.paint_new(before, lambda fc, s=shade: C["m_scree"] if fc.normal.z > 0.7 else s)
        z = z1
        k += 1


def stunted_pine(m, x, y, z, h, rng):
    m.cone((x, y, z - 0.4), (x, y, z + h * 0.5), 0.12, 0.06, 4, C["bark"])
    for k in range(3):
        t0 = z + h * (0.2 + 0.25 * k)
        m.cone((x + rng.uniform(-0.1, 0.1), y, t0), (x, y, t0 + h * 0.45), h * (0.32 - 0.07 * k), 0.0, 6, C["pine" if k % 2 else "pine_dark"])


def outcrop(x_off, variant):
    rng = random.Random(1212 if variant == "a" else 1213)
    blocks = ([(0.0, 0.0, 9.0, 7.0, 7.5, 0.3)] if variant == "a"
              else [(-3.5, -2.0, 5.5, 4.5, 5.0, 0.5), (3.8, 1.5, 4.8, 4.0, 3.8, -0.4), (0.0, 5.0, 3.6, 3.2, 3.0, 1.1)])
    for lod in (0, 1):
        m = Mesh()
        r = random.Random(rng.random())
        # the skirt: a ragged ring sloping from the ground level into the ground, in the terrain colour, so the foot
        # never shows a gap on a slope (M12-a)
        skirt = ragged(r, 9.2, 0.08)
        seg = 16 if lod == 0 else 8
        before = set(m.bm.faces)
        top = [m.bm.verts.new((skirt(2 * math.pi * i / seg) * 0.75 * math.cos(2 * math.pi * i / seg),
                               skirt(2 * math.pi * i / seg) * 0.75 * math.sin(2 * math.pi * i / seg), GROUND + 0.35)) for i in range(seg)]
        low = [m.bm.verts.new((skirt(2 * math.pi * i / seg) * math.cos(2 * math.pi * i / seg),
                               skirt(2 * math.pi * i / seg) * math.sin(2 * math.pi * i / seg), GROUND - 1.5)) for i in range(seg)]
        for i in range(seg):
            m.bm.faces.new((top[i], low[i], low[(i + 1) % seg], top[(i + 1) % seg]))
        m.bm.faces.new(top)
        m.paint_new(before, lambda f: C["terrain"] if f.normal.z < 0.9 else C["m_scree"])
        for bx, by, w, d, h, rot in blocks:
            strata_block(m, bx, by, w, d, h, rot, random.Random(int(bx * 10 + by)), layers=None if lod == 0 else 2.6)
        if lod == 0:
            for k in range(10):   # scree at the foot
                a, dd = rng.uniform(0, 2 * math.pi), rng.uniform(5.0, 6.4)   # on the skirt's top, inside its rim
                m.stone((math.cos(a) * dd, math.sin(a) * dd, GROUND + 0.4), (rng.uniform(0.3, 0.7),) * 2 + (0.3,), C["m_rock"], rng, 5, 3, 0.15)
            for k, (px, py) in enumerate([(6.2, -4.5), (-6.8, 3.6), (4.0, 6.6)][: (2 if variant == "a" else 3)]):
                stunted_pine(m, px, py, GROUND, rng.uniform(2.5, 4.0), rng)
        emit(m, "Outcrop" + variant.upper(), lod, x_off)


# ----------------------------------------------------------------------------- M13 boulder cluster
def bipyramid(m, x, y, z, r, up, down, sides, rot, colour, moss):
    before = set(m.bm.faces)
    mid = [m.bm.verts.new((x + r * math.cos(rot + k * 2 * math.pi / sides), y + r * math.sin(rot + k * 2 * math.pi / sides), z)) for k in range(sides)]
    t, b = m.bm.verts.new((x, y, z + up)), m.bm.verts.new((x, y, z - down))
    for k in range(sides):
        m.bm.faces.new((mid[k], mid[(k + 1) % sides], t))
        m.bm.faces.new((mid[(k + 1) % sides], mid[k], b))
    m.paint_new(before, lambda f: moss if (moss and f.normal.z > 0.6 and f.calc_center_median().x > x) else colour)   # one side


def boulder_cluster(x_off):
    rng = random.Random(1313)
    stones = []
    for k in range(7):   # as mountain-1000-a's boulder groups: gaussian around the centre, 1.2-2.6 m
        x, y = rng.gauss(0, 2.2), rng.gauss(0, 2.2)
        x, y = max(-3.4, min(3.4, x)), max(-3.4, min(3.4, y))
        r = 2.6 * rng.uniform(0.45, 1.0)
        stones.append((x, y, r, r * rng.uniform(0.6, 1.0), rng.choice((5, 6, 7)), rng.uniform(0, 6.3),
                       C[rng.choice(("m_rock", "m_rock_dark", "m_scree"))]))
    for lod in (0, 1):
        m = Mesh()
        for k, (x, y, r, up, sides, rot, colour) in enumerate(stones):
            # the waist a little above the ground, the lower point 1 m under it
            z = GROUND + r * 0.15
            # moss on two of them (the mountain's boulders are bare rock)
            bipyramid(m, x, y, z, r, up, z - GROUND + 1.0, sides if lod == 0 else 4, rot, colour, C["moss"] if lod == 0 and k in (1, 4) else None)
        emit(m, "Boulders", lod, x_off)


# ----------------------------------------------------------------------------- build
BUILD = {
    "reeds": lambda: reeds(0.0),
    "shore-rocks": lambda: shore_rocks(0.0),
    "rock-outcrop-a": lambda: outcrop(0.0, "a"),
    "rock-outcrop-b": lambda: outcrop(0.0, "b"),
    "boulder-cluster": lambda: boulder_cluster(0.0),
}
BUILD[SLUG]()
# the LOD1 object next to the LOD0 (object location only; the game uses the meshes at their origin)
objs = [o for o in col.objects]
for o in objs:
    if o.name.endswith("_LOD1"):
        o.location.x = max(o2.dimensions.x for o2 in objs) + 4.0

bpy.context.view_layer.update()
for name, tris in REPORT:
    ob = bpy.data.objects[name]
    print("OBJ", name, tuple(round(v, 2) for v in ob.dimensions), "TRIS", tris,
          "ZMIN", round(min((ob.matrix_world @ Vector(c)).z for c in ob.bound_box), 2))

ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
kw = dict(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True, export_extras=True)
try:
    bpy.ops.export_scene.gltf(**kw, export_vertex_color="ACTIVE")
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("WROTE", ROOT)
