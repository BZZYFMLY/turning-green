"""
Vegetation kit (plans/map-generation-plan.md 4.4, 6.4): single elements (trees, bushes, ground cover, rocks) that the
game scatters over the terrain, one family per model. This one file builds every family; only the SLUG line differs
between the copies in assets/models/<slug>/scripts/<slug>.py:
    veg-broadleaf  Oak, Beech, Birch, Maple, Willow, Poplar (LOD0, LOD1 and a leafless winter Bare_LOD0)
    veg-conifer    Spruce, ScotsPine, Fir, Larch, DwarfPine
    veg-bush       Hazel, Rosehip, Hawthorn, Juniper, Blueberry
    veg-ground     FlowersYellow, FlowersWhite, FlowersPurple, TallGrass, Fern, Moss (LOD0 only)
    veg-rock       SmallA, SmallB, SmallC (LOD0 only), BoulderA, BoulderB, FlatRock, MossyRock,
                   BlockA, BlockB (mountain blocks), PillarA, PillarB, PillarC (rock columns 9-16 m)

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py
Outputs (model folder = parent of this script's folder):
    assets/models/<slug>/<slug>.blend
    assets/models/<slug>/<slug>.glb

Conventions (6.4 V1-V6): 1 BU = 1 m, Z up. Every variant is its own objects <Variant>_LOD0 / <Variant>_LOD1; the
mesh's origin is the foot of the trunk (or the middle of the tuft / stone) on the ground (z 0), and the trunk or the
stone reaches 0.3 m under it so nothing floats on a slope. In the file the variants stand in a row (object location
only; the game uses the meshes as they are, at their origin). One material per family: the colours are a face-corner
colour attribute (glTF COLOR_0), flat low-poly like the forest / bush-field models. Seeded (random.Random), so the build
is reproducible. Custom properties: veg_family, veg_variant, lod ("0", "1", "bare").
"""
import math
import random
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

SLUG = "veg-broadleaf"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green-bf/assets/models") / SLUG

ROOT_DEPTH = 0.3   # trunks and stones reach this far under the ground


def lin(r, g, b):
    """sRGB 0..1 -> linear (the colour attribute is linear)."""
    f = lambda u: u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), 1.0)


C = {k: lin(*v) for k, v in {
    "bark": (0.33, 0.22, 0.13), "bark_grey": (0.45, 0.43, 0.40), "bark_birch": (0.86, 0.84, 0.78),
    "bark_pine": (0.62, 0.38, 0.22), "bark_dark": (0.24, 0.17, 0.11),
    "leaf": (0.30, 0.50, 0.16), "leaf_light": (0.45, 0.62, 0.20), "leaf_dark": (0.20, 0.38, 0.13),
    "leaf_yellow": (0.55, 0.62, 0.20), "leaf_silver": (0.47, 0.58, 0.36), "leaf_willow": (0.50, 0.62, 0.26),
    "pine_dark": (0.09, 0.26, 0.14), "pine": (0.14, 0.35, 0.18), "pine_light": (0.24, 0.45, 0.20),
    "fir_blue": (0.13, 0.30, 0.25), "larch": (0.42, 0.55, 0.22),
    "juniper": (0.22, 0.38, 0.30), "berry_red": (0.80, 0.12, 0.10), "berry_blue": (0.22, 0.25, 0.55),
    "blossom": (0.95, 0.94, 0.88),
    "grass": (0.36, 0.52, 0.20), "grass_light": (0.50, 0.64, 0.25), "stem": (0.22, 0.42, 0.15),
    "fern": (0.26, 0.50, 0.18), "moss": (0.24, 0.38, 0.14),
    "flower_yellow": (0.95, 0.80, 0.15), "flower_white": (0.95, 0.95, 0.90), "flower_purple": (0.55, 0.32, 0.75),
    "flower_centre": (0.95, 0.70, 0.10),
    "rock": (0.48, 0.46, 0.43), "rock_dark": (0.34, 0.33, 0.31), "rock_light": (0.60, 0.58, 0.54),
}.items()}


class Mesh:
    """One object's bmesh; every new face gets a colour (face-corner attribute "Col")."""

    def __init__(self):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new("Col")

    def _paint(self, before, colour, rng=None, shade=0.0):
        for f in self.bm.faces:
            if f in before:
                continue
            c = colour
            if rng is not None and shade:
                k = 1.0 + rng.uniform(-shade, shade)
                c = (c[0] * k, c[1] * k, c[2] * k, 1.0)
            for lp in f.loops:
                lp[self.col] = c

    def cone(self, p0, p1, r0, r1, seg, colour, cap=True):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        m = Matrix.Translation((p0 + p1) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=cap, cap_tris=True, segments=seg, radius1=r0, radius2=r1,
                              depth=d.length, matrix=m)
        self._paint(before, colour)

    def blob(self, centre, radii, colour, rng, u=8, v=6, jitter=0.12, rot=0.0):
        before = set(self.bm.faces)
        m = Matrix.Translation(centre) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Diagonal(Vector((*radii, 1.0)))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1.0, matrix=m)
        for vert in res["verts"]:
            vert.co += Vector((rng.uniform(-1, 1) * radii[0], rng.uniform(-1, 1) * radii[1], rng.uniform(-1, 1) * radii[2])) * jitter
        self._paint(before, colour, rng, 0.06)

    def stone(self, centre, radii, colour, rng, u=8, v=5, jitter=0.18, moss=None):
        before = set(self.bm.faces)
        m = Matrix.Translation(centre) @ Matrix.Rotation(rng.uniform(0, math.pi), 4, "Z") @ Matrix.Diagonal(Vector((*radii, 1.0)))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1.0, matrix=m)
        for vert in res["verts"]:
            vert.co += Vector((rng.uniform(-1, 1) * radii[0], rng.uniform(-1, 1) * radii[1], rng.uniform(-0.6, 1) * radii[2])) * jitter
        self.bm.normal_update()
        for f in self.bm.faces:
            if f in before:
                continue
            c = moss if (moss and f.normal.z > 0.55) else colour
            k = 1.0 + rng.uniform(-0.08, 0.08)
            for lp in f.loops:
                lp[self.col] = (c[0] * k, c[1] * k, c[2] * k, 1.0)

    def box(self, centre, size, colour, rot=0.0, tilt=(0.0, 0.0)):
        before = set(self.bm.faces)
        m = (Matrix.Translation(centre) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Rotation(tilt[0], 4, "X")
             @ Matrix.Rotation(tilt[1], 4, "Y") @ Matrix.Diagonal(Vector((*size, 1.0))))
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        self._paint(before, colour)

    def tris(self):
        return sum(len(f.verts) - 2 for f in self.bm.faces)


# ----------------------------------------------------------------------------- material and objects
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
_bsdf.inputs["Roughness"].default_value = 0.92
MAT.diffuse_color = (0.3, 0.45, 0.2, 1.0)

OBJS = []
REPORT = []


def emit(mesh, variant, lod, slot, row):
    bmesh.ops.triangulate(mesh.bm, faces=[f for f in mesh.bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(mesh.bm, faces=list(mesh.bm.faces))
    uv = mesh.bm.loops.layers.uv.new("UVMap")
    mesh.bm.normal_update()
    for f in mesh.bm.faces:
        ax = max(range(3), key=lambda i: abs(f.normal[i]))
        a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co[a] / 4.0, lp.vert.co[b] / 4.0)
    name = f"{variant}_{'Bare_LOD0' if lod == 'bare' else 'LOD' + lod}"
    me = bpy.data.meshes.new(name)
    tris = mesh.tris()
    mesh.bm.to_mesh(me)
    mesh.bm.free()
    ca = me.color_attributes   # the colours: the active and the render colour (viewport, Workbench, glTF)
    ca.active_color = ca["Col"]
    try:
        ca.render_color_index = ca.find("Col")
    except AttributeError:
        pass
    me.materials.append(MAT)
    ob = bpy.data.objects.new(name, me)
    ob.location = (slot * SPACING, row * SPACING, 0.0)
    ob["veg_family"] = SLUG
    ob["veg_variant"] = variant
    ob["lod"] = lod
    col.objects.link(ob)
    OBJS.append(ob)
    REPORT.append((name, tris))


def trunk(m, h, r, colour, seg=6, top=None):
    m.cone((0, 0, -ROOT_DEPTH), (0, 0, h), r, top if top is not None else r * 0.55, seg, colour)


def branch(m, base, length, ang, tilt, r, colour, seg=4):
    d = Vector((math.cos(ang) * math.sin(tilt), math.sin(ang) * math.sin(tilt), math.cos(tilt))) * length
    m.cone(base, Vector(base) + d, r, r * 0.4, seg, colour)
    return Vector(base) + d


# ----------------------------------------------------------------------------- broadleaf
# name: height, trunk radius, crown centre (fraction of h), crown radii (x, z), blobs, bark, leaf colours, branches
BROADLEAF = {
    "Oak": (11.0, 0.38, 0.62, (4.2, 3.2), 6, "bark", ("leaf", "leaf_dark", "leaf"), 4),
    "Beech": (14.0, 0.32, 0.64, (3.6, 4.0), 6, "bark_grey", ("leaf", "leaf_light", "leaf"), 3),
    "Birch": (12.0, 0.17, 0.66, (2.2, 3.6), 5, "bark_birch", ("leaf_light", "leaf_yellow", "leaf_light"), 3),
    "Maple": (12.0, 0.30, 0.62, (3.8, 3.4), 6, "bark", ("leaf", "leaf_yellow", "leaf_light"), 4),
    "Willow": (9.0, 0.40, 0.66, (4.0, 2.6), 5, "bark_dark", ("leaf_willow", "leaf_silver", "leaf_willow"), 4),
    "Poplar": (18.0, 0.30, 0.58, (1.7, 7.0), 4, "bark_grey", ("leaf_dark", "leaf", "leaf_dark"), 2),
}


def broadleaf(name, slot):
    h, r, cf, (cr, cz), n, bark, leaves, nb = BROADLEAF[name]
    rng = random.Random(sum(map(ord, name)) + 7)
    cc = Vector((0, 0, h * cf))
    # LOD0: trunk, branches into the crown, a cluster of leaf blobs
    m = Mesh()
    trunk(m, h * 0.62, r, C[bark], 7)
    tips = []
    for k in range(nb):
        a = 2 * math.pi * k / nb + rng.uniform(-0.3, 0.3)
        tips.append(branch(m, (0, 0, h * rng.uniform(0.38, 0.5)), cr * 0.75, a, 0.85, r * 0.5, C[bark]))
    m.blob(cc, (cr * 0.72, cr * 0.72, cz * 0.62), C[leaves[0]], rng, 8, 6)
    for k in range(n - 1):
        a = 2 * math.pi * k / (n - 1) + rng.uniform(-0.4, 0.4)
        off = Vector((math.cos(a) * cr * 0.5, math.sin(a) * cr * 0.5, rng.uniform(-0.35, 0.4) * cz))
        rr = rng.uniform(0.45, 0.6)
        m.blob(cc + off, (cr * rr, cr * rr, cz * rr * 0.85), C[leaves[1 + k % 2]], rng, 7, 5, rot=a)
    if name == "Willow":   # hanging curtains of twigs
        for k in range(10):
            a = 2 * math.pi * k / 10
            p = cc + Vector((math.cos(a) * cr * 0.6, math.sin(a) * cr * 0.6, 0.0))   # rooted inside the crown
            m.cone(p, p - Vector((0, 0, h * 0.5)), 0.55, 0.15, 4, C["leaf_willow"], cap=False)
    emit(m, name, "0", slot, 0)
    # LOD1: the same silhouette in two blobs and a plain trunk
    m = Mesh()
    trunk(m, h * 0.6, r, C[bark], 5)
    m.blob(cc, (cr, cr, cz * 0.8), C[leaves[0]], rng, 6, 4, jitter=0.06)
    if name in ("Oak", "Maple", "Willow"):
        m.blob(cc + Vector((cr * 0.3, 0, cz * 0.35)), (cr * 0.6, cr * 0.6, cz * 0.45), C[leaves[1]], rng, 5, 3, jitter=0.05)
    emit(m, name, "1", slot, 1)
    # winter: no leaves, more branches
    m = Mesh()
    trunk(m, h * 0.7, r, C[bark], 7)
    for k in range(nb + 3):
        a = 2 * math.pi * k / (nb + 3) + rng.uniform(-0.3, 0.3)
        tip = branch(m, (0, 0, h * rng.uniform(0.35, 0.6)), cr * rng.uniform(0.7, 1.0), a, rng.uniform(0.6, 1.0), r * 0.45, C[bark])
        for t in range(2):
            branch(m, tip, cr * 0.45, a + rng.uniform(-0.9, 0.9), rng.uniform(0.3, 0.8), r * 0.18, C[bark], 3)
    emit(m, name, "bare", slot, 2)


# ----------------------------------------------------------------------------- conifers
def tiers(m, h, base, top, r0, n, colours, seg, rng):
    for k in range(n):
        t0 = base + (top - base) * k / n
        t1 = t0 + (top - base) / n * 1.9
        rr = r0 * (1 - k / (n + 0.6))
        m.cone((0, 0, t0), (0, 0, min(t1, h)), rr * rng.uniform(0.92, 1.06), 0.0, seg, C[colours[k % len(colours)]])


def conifer(name, slot):
    rng = random.Random(sum(map(ord, name)) + 3)
    m, m1 = Mesh(), Mesh()
    if name in ("Spruce", "Fir", "Larch"):
        h, r0, n, cols, base = {"Spruce": (16.0, 3.0, 7, ("pine_dark", "pine")), "Fir": (18.0, 3.2, 8, ("fir_blue", "pine_dark")),
                                "Larch": (15.0, 2.8, 5, ("larch", "pine_light"))}[name] + (0.0,)
        base = h * 0.12
        trunk(m, h * 0.9, 0.3, C["bark_dark" if name != "Larch" else "bark"], 6, 0.08)
        tiers(m, h, base, h * 0.86, r0, n, cols, 12, rng)
        for k in range(6):   # a few branch stubs under the lowest tier
            branch(m, (0, 0, base + 0.3), r0 * 0.6, 2 * math.pi * k / 6, 1.35, 0.06, C["bark_dark"], 3)
        trunk(m1, h * 0.5, 0.3, C["bark_dark"], 4)
        m1.cone((0, 0, base), (0, 0, h * 0.6), r0, r0 * 0.45, 6, C[cols[0]])
        m1.cone((0, 0, h * 0.55), (0, 0, h), r0 * 0.6, 0.0, 6, C[cols[1]])
    elif name == "ScotsPine":
        h = 15.0
        trunk(m, h * 0.82, 0.26, C["bark_pine"], 6, 0.12)
        cc = Vector((0, 0, h * 0.82))
        m.blob(cc, (2.6, 2.6, 1.5), C["pine"], rng, 8, 5)
        for k in range(4):
            a = 2 * math.pi * k / 4 + 0.4
            tip = branch(m, (0, 0, h * 0.68), 2.0, a, 1.0, 0.12, C["bark_pine"])
            m.blob(tip + Vector((0, 0, 0.4)), (1.5, 1.5, 0.9), C["pine_dark" if k % 2 else "pine_light"], rng, 7, 4, rot=a)
        trunk(m1, h * 0.8, 0.26, C["bark_pine"], 4)
        m1.blob(cc, (3.2, 3.2, 1.8), C["pine"], rng, 6, 4, jitter=0.05)
    else:   # DwarfPine: a low, spreading krummholz
        h = 2.5
        for k in range(5):
            a = 2 * math.pi * k / 5 + rng.uniform(-0.3, 0.3)
            p = Vector((math.cos(a) * 0.9, math.sin(a) * 0.9, 0.0))
            m.cone((p.x * 0.3, p.y * 0.3, -ROOT_DEPTH), (p.x, p.y, 0.6), 0.09, 0.05, 4, C["bark_dark"])
            m.blob(p + Vector((0, 0, 0.9)), (1.1, 1.1, 0.75), C["pine" if k % 2 else "pine_dark"], rng, 7, 4, rot=a)
        m.blob((0, 0, 1.5), (1.2, 1.2, 1.0), C["pine_light"], rng, 7, 5)
        m1.blob((0, 0, 0.95), (1.9, 1.9, 1.25), C["pine"], rng, 6, 4, jitter=0.05)
    emit(m, name, "0", slot, 0)
    emit(m1, name, "1", slot, 1)


# ----------------------------------------------------------------------------- bushes
def bush(name, slot):
    rng = random.Random(sum(map(ord, name)) + 11)
    m, m1 = Mesh(), Mesh()
    if name == "Juniper":
        m.cone((0, 0, -ROOT_DEPTH), (0, 0, 0.3), 0.12, 0.1, 5, C["bark_dark"])
        m.cone((0, 0, 0.1), (0, 0, 1.2), 0.6, 0.45, 7, C["juniper"])
        m.cone((0, 0, 1.1), (0, 0, 2.0), 0.48, 0.0, 7, C["juniper"])
        m.blob((0.25, 0.1, 0.8), (0.45, 0.45, 0.6), C["pine_dark"], rng, 6, 4)
        m1.cone((0, 0, -ROOT_DEPTH), (0, 0, 2.0), 0.6, 0.0, 5, C["juniper"])
    else:
        h, w, leaf, dots, ndots = {"Hazel": (2.6, 1.5, ("leaf", "leaf_light"), None, 0),
                                   "Rosehip": (1.5, 1.0, ("leaf_dark", "leaf"), "berry_red", 4),
                                   "Hawthorn": (2.1, 1.2, ("leaf_dark", "leaf"), "blossom", 6),
                                   "Blueberry": (0.5, 0.6, ("leaf", "leaf_dark"), "berry_blue", 5)}[name]
        for k in range(3 if name != "Blueberry" else 2):
            a = 2 * math.pi * k / 3 + rng.uniform(-0.3, 0.3)
            m.cone((math.cos(a) * 0.06 * h, math.sin(a) * 0.06 * h, -ROOT_DEPTH), (math.cos(a) * w * 0.3, math.sin(a) * w * 0.3, h * 0.45), 0.05 * h, 0.03 * h, 4, C["bark"],
                   cap=False)   # apart at the root and uncapped: else their faces lie on each other
        pts = [Vector((0, 0, h * 0.55))] + [Vector((math.cos(a) * w * 0.45, math.sin(a) * w * 0.45, h * rng.uniform(0.35, 0.5)))
                                             for a in (0.3, 2.4, 4.4)]
        for k, p in enumerate(pts):
            rr = w * (0.75 if k == 0 else 0.55)
            m.blob(p, (rr, rr, h * (0.45 if k == 0 else 0.35)), C[leaf[k % 2]], rng, 6, 5, rot=k)
        for k in range(ndots):
            a = k * 2.39996 + rng.uniform(-0.2, 0.2)   # golden angle: the berries never land on each other
            z = h * (0.4 + 0.45 * ((k * 0.618) % 1.0))
            rr = w * 0.66 * math.sqrt(max(0.0, 1 - ((z - h * 0.55) / (h * 0.5)) ** 2))   # half sunk in the leaves
            m.box((math.cos(a) * rr, math.sin(a) * rr, z), (0.09 * max(h, 0.8), 0.09 * max(h, 0.8), 0.09 * max(h, 0.8)), C[dots], rot=a)
        m1.blob((0, 0, h * 0.5), (w * 0.95, w * 0.95, h * 0.55), C[leaf[0]], rng, 6, 4, jitter=0.05)
        m1.cone((0, 0, -ROOT_DEPTH), (0, 0, h * 0.2), 0.05 * h + 0.03, 0.03, 3, C["bark"], cap=False)
    emit(m, name, "0", slot, 0)
    emit(m1, name, "1", slot, 1)


# ----------------------------------------------------------------------------- ground cover (LOD0 only)
def ground(name, slot):
    rng = random.Random(sum(map(ord, name)) + 5)
    m = Mesh()
    if name.startswith("Flowers"):
        head = {"FlowersYellow": "flower_yellow", "FlowersWhite": "flower_white", "FlowersPurple": "flower_purple"}[name]
        for k in range(5):   # the stems lean out of one tuft
            a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0.05, 0.35)
            x, y, h = math.cos(a) * d, math.sin(a) * d, rng.uniform(0.25, 0.45)
            m.cone((0, 0, -0.05), (x, y, h), 0.015, 0.01, 3, C["stem"], cap=False)
            m.box((x, y, h + 0.02), (0.11, 0.11, 0.04), C[head], rot=a)
        for k in range(3):
            a = rng.uniform(0, 2 * math.pi)
            m.cone((0, 0, -0.05), (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.22), 0.05, 0.0, 3, C["grass"], cap=False)
    elif name == "TallGrass":
        for k in range(7):
            a = 2 * math.pi * k / 7 + rng.uniform(-0.2, 0.2)
            m.cone((math.cos(a) * 0.06, math.sin(a) * 0.06, -0.05), (math.cos(a) * 0.3, math.sin(a) * 0.3, rng.uniform(0.6, 0.95)),
                   0.06, 0.0, 3, C["grass_light" if k % 2 else "grass"], cap=False)
    elif name == "Fern":
        for k in range(7):
            a = 2 * math.pi * k / 7 + rng.uniform(-0.2, 0.2)
            m.box((math.cos(a) * 0.32, math.sin(a) * 0.32, 0.28), (0.7, 0.16, 0.025), C["fern"], rot=a, tilt=(0.0, -0.6))
        m.cone((0, 0, -0.05), (0, 0, 0.15), 0.06, 0.03, 4, C["stem"])
    else:   # Moss: a low cushion, half in the ground
        m.blob((0, 0, -0.05), (0.6, 0.45, 0.16), C["moss"], rng, 6, 3, jitter=0.1)
    emit(m, name, "0", slot, 0)


# ----------------------------------------------------------------------------- rocks
ROCKS = {   # radii (x, y, z), sink (fraction of z under the ground), LOD1, moss
    "SmallA": ((0.30, 0.24, 0.20), 0.35, False, False), "SmallB": ((0.45, 0.30, 0.22), 0.35, False, False),
    "SmallC": ((0.22, 0.20, 0.25), 0.3, False, False),
    "BoulderA": ((1.3, 1.0, 0.95), 0.3, True, False), "BoulderB": ((1.9, 1.4, 1.2), 0.3, True, False),
    "FlatRock": ((1.6, 1.2, 0.45), 0.4, True, False), "MossyRock": ((1.2, 1.0, 0.8), 0.3, True, True),
}


def rock(name, slot):
    radii, sink, lod1, moss = ROCKS[name]
    rng = random.Random(sum(map(ord, name)) + 13)
    centre = (0, 0, radii[2] * (1 - 2 * sink))
    m = Mesh()
    colour = C["rock_dark" if name in ("BoulderB", "SmallB") else "rock"]
    if lod1:
        m.stone(centre, radii, colour, rng, 10, 7, moss=C["moss"] if moss else None)
        if name == "BoulderB":
            m.stone((radii[0] * 0.75, radii[1] * 0.4, radii[2] * 0.1), (0.8, 0.6, 0.55), C["rock"], rng, 7, 5)
    else:
        m.stone(centre, radii, colour, rng, 7, 5)
    emit(m, name, "0", slot, 0)
    if lod1:
        m = Mesh()
        m.stone(centre, radii, colour, rng, 6, 4, jitter=0.1, moss=C["moss"] if moss else None)
        emit(m, name, "1", slot, 1)


# ----------------------------------------------------------------------------- mountain rocks: blocks and pillars
# Blocks: angular, chamfered boulders (3–5 m); pillars: rock columns stacked from tilted drums (8–16 m), for the
# rocky mountain sides. The foot reaches 0.6 m under the ground (they stand on slopes).
BIG_ROCKS = {   # kind, size (x, y, z)
    "BlockA": ("block", (3.6, 2.8, 2.4)), "BlockB": ("block", (5.0, 3.6, 3.0)),
    "PillarA": ("pillar", (2.2, 2.0, 9.0)), "PillarB": ("pillar", (3.0, 2.6, 13.0)), "PillarC": ("pillar", (2.6, 2.2, 16.0)),
}


def jittered_box(m, centre, size, colour, rng, rot, j=0.14, bevel=0.0):
    before = set(m.bm.faces)
    mat = Matrix.Translation(centre) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Diagonal(Vector((*size, 1.0)))
    res = bmesh.ops.create_cube(m.bm, size=1.0, matrix=mat)
    for v in res["verts"]:
        v.co += Vector((rng.uniform(-1, 1) * size[0], rng.uniform(-1, 1) * size[1], rng.uniform(-0.5, 1) * size[2])) * j
    if bevel:
        edges = list({e for f in m.bm.faces if f not in before for e in f.edges})
        bmesh.ops.bevel(m.bm, geom=edges, offset=bevel, segments=1, affect="EDGES", profile=0.5)
    m.bm.normal_update()
    for f in m.bm.faces:
        if f in before:
            continue
        c = C["rock_light"] if f.normal.z > 0.6 else colour
        k = 1.0 + rng.uniform(-0.08, 0.08)
        for lp in f.loops:
            lp[m.col] = (c[0] * k, c[1] * k, c[2] * k, 1.0)


def big_rock(name, slot):
    kind, (sx, sy, sz) = BIG_ROCKS[name]
    rng = random.Random(sum(map(ord, name)) + 17)
    sink = 0.6
    m = Mesh()
    if kind == "block":
        jittered_box(m, (0, 0, sz / 2 - sink), (sx, sy, sz), C["rock"], rng, 0.0, bevel=0.18)
        jittered_box(m, (sx * 0.25, -sy * 0.15, sz - sink + sz * 0.15), (sx * 0.55, sy * 0.6, sz * 0.4), C["rock_dark"], rng, 0.5, bevel=0.12)
    else:   # a column of drums, each a little narrower and tilted, with a broken top
        z, r = -sink, (sx + sy) / 4
        drums = 4
        for k in range(drums):
            h = (sz + sink) / drums * rng.uniform(0.85, 1.15) if k < drums - 1 else max(1.0, sz - z)
            top = z + h
            off = Vector((rng.uniform(-0.12, 0.12) * r, rng.uniform(-0.12, 0.12) * r, 0))
            m.cone(Vector((0, 0, z)) + off * k, Vector((0, 0, top)) + off * (k + 1), r * (1.0 - 0.07 * k), r * (0.93 - 0.07 * k), 7,
                   C["rock_dark" if k % 2 else "rock"])
            z = top - 0.15   # the drums overlap a little
        m.cone((0, 0, z), (r * 0.2, 0, z + r * 0.9), r * 0.7, 0.0, 6, C["rock_light"])
        m.blob((r * 0.9, r * 0.5, 0.2), (r * 0.8, r * 0.7, 0.6), C["rock"], rng, 6, 4)   # scree at the foot
    emit(m, name, "0", slot, 0)
    m = Mesh()
    if kind == "block":
        jittered_box(m, (0, 0, sz / 2 - sink), (sx, sy, sz * 1.1), C["rock"], rng, 0.0, j=0.1)
    else:
        r = (sx + sy) / 4
        m.cone((0, 0, -sink), (0, 0, sz), r, r * 0.65, 5, C["rock"])
    emit(m, name, "1", slot, 1)


# ----------------------------------------------------------------------------- build the family
FAMILY = {
    "veg-broadleaf": (list(BROADLEAF), broadleaf, 10.0),
    "veg-conifer": (["Spruce", "ScotsPine", "Fir", "Larch", "DwarfPine"], conifer, 9.0),
    "veg-bush": (["Hazel", "Rosehip", "Hawthorn", "Juniper", "Blueberry"], bush, 4.0),
    "veg-ground": (["FlowersYellow", "FlowersWhite", "FlowersPurple", "TallGrass", "Fern", "Moss"], ground, 1.5),
    "veg-rock": (list(ROCKS) + list(BIG_ROCKS), lambda n, k: (rock if n in ROCKS else big_rock)(n, k), 9.0),
}
names, build, SPACING = FAMILY[SLUG]
for k, n in enumerate(names):
    build(n, k)

bpy.context.view_layer.update()
for name, tris in REPORT:
    ob = bpy.data.objects[name]
    print("OBJ", name, tuple(round(v, 2) for v in ob.dimensions), "TRIS", tris)

ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
kw = dict(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True, export_extras=True)
try:
    bpy.ops.export_scene.gltf(**kw, export_vertex_color="ACTIVE")
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("WROTE", ROOT)
