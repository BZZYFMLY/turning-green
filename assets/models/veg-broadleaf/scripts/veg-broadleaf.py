"""
Vegetation kit (plans/done/map-generation-plan.md 4.4, 6.4): single elements (trees, bushes, ground cover, rocks) that the
game scatters over the terrain, one family per model. This one file builds every family; only the SLUG line differs
between the copies in assets/models/<slug>/scripts/<slug>.py:
    veg-broadleaf  Oak, Beech, Birch, Maple, Willow, Poplar (LOD0, LOD1 and a leafless winter Bare_LOD0)
    veg-conifer    Spruce, ScotsPine, Fir, Larch, DwarfPine
    veg-bush       Hazel, Rosehip, Hawthorn, Juniper, Blueberry
    veg-ground     FlowersYellow, FlowersWhite, FlowersPurple, TallGrass, Fern, Moss (LOD0 only)
    veg-rock       SmallA, SmallB, SmallC (LOD0 only), BoulderA, BoulderB, FlatRock, MossyRock,
                   BlockA, BlockB (mountain blocks), PillarA, PillarB, PillarC (rock columns 9-16 m)
    veg-solitary   WildPear, Acacia, Mulberry (lone field trees; LOD0, LOD1, Bare_LOD0)
    veg-dead       Snag, FallenLog (LOD0, LOD1), StumpA, StumpB (LOD0 only)
    veg-steppe     ThornBush, Blackthorn (LOD0, LOD1), FeatherGrass, Wormwood (LOD0 only)
    veg-wetland    Reed, Cattail, WillowShrub (LOD0, LOD1), Sedge, WaterLily (LOD0 only; the lily pads lie on
                   the water surface, z 0)
    veg-alpine     DwarfPineShrub, RockShrub (LOD0, LOD1), AlpineGrass (LOD0 only)
    veg-shore      Driftwood (LOD0, LOD1), PebblePatch, DuneGrass (LOD0 only)
    veg-crops      CropWheat, CropCorn, CropLettuce, CropSunflower, CropRapeseed, CropPotato (LOD0, LOD1): a 4 × 4 m
                   patch of a farm field (study/terrain-gen fields.js), rows along X on soil ridges over a soil plate;
                   the patches tile without a seam (4 m is a whole number of rows)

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
    "dead": (0.52, 0.48, 0.42), "dead_dark": (0.38, 0.34, 0.29), "wood_cut": (0.72, 0.60, 0.42),
    "drift": (0.80, 0.76, 0.68), "sand": (0.78, 0.72, 0.56),
    "steppe_green": (0.46, 0.52, 0.30), "feather": (0.86, 0.84, 0.72), "wormwood": (0.62, 0.68, 0.58),
    "reed": (0.56, 0.60, 0.30), "reed_dark": (0.40, 0.48, 0.22), "plume": (0.50, 0.38, 0.24), "cattail": (0.36, 0.22, 0.12),
    "soil": (0.40, 0.29, 0.20), "soil_dark": (0.31, 0.22, 0.15),
    "wheat": (0.84, 0.70, 0.36), "wheat_dark": (0.70, 0.56, 0.26), "corn": (0.34, 0.52, 0.18), "corn_dark": (0.24, 0.40, 0.13),
    "tassel": (0.78, 0.66, 0.36), "lettuce": (0.52, 0.74, 0.30), "lettuce_dark": (0.36, 0.58, 0.20),
    "sunflower_leaf": (0.32, 0.48, 0.18), "sunflower": (0.95, 0.74, 0.10), "sunflower_disc": (0.28, 0.18, 0.08),
    "rape": (0.40, 0.56, 0.20), "rape_flower": (0.95, 0.86, 0.18), "potato": (0.30, 0.46, 0.18), "potato_flower": (0.88, 0.86, 0.94),
    "sedge": (0.30, 0.44, 0.18), "lily_pad": (0.22, 0.45, 0.20), "dune": (0.64, 0.66, 0.40), "acacia_leaf": (0.48, 0.62, 0.26),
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
    h, r, cf, (cr, cz), n, bark, leaves, nb = BROADLEAF[name] if name in BROADLEAF else SOLITARY[name]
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
                                   "Blueberry": (0.5, 0.6, ("leaf", "leaf_dark"), "berry_blue", 5),
                                   "Blackthorn": (2.2, 1.3, ("leaf_dark", "pine_dark"), "berry_blue", 6)}[name]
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


# ----------------------------------------------------------------------------- lone field trees
SOLITARY = {   # as BROADLEAF; the acacia's open crown is built on its own
    "WildPear": (8.0, 0.24, 0.64, (2.6, 3.2), 5, "bark_dark", ("leaf_dark", "leaf", "leaf_dark"), 3),
    "Mulberry": (7.0, 0.36, 0.6, (4.0, 2.4), 6, "bark", ("leaf_dark", "leaf", "leaf_light"), 4),
}


def acacia(name, slot):
    """Robinia: a crooked trunk forking into a few limbs, each ending in a loose, light leaf cluster."""
    h, r = 12.0, 0.3
    rng = random.Random(sum(map(ord, name)) + 7)
    m, m1, mb = Mesh(), Mesh(), Mesh()
    for mm, seg in ((m, 7), (m1, 5), (mb, 7)):
        trunk(mm, h * 0.45, r, C["bark_dark"], seg)
    tips = []
    for k in range(4):
        a = 2 * math.pi * k / 4 + rng.uniform(-0.4, 0.4)
        tip = branch(m, (0, 0, h * 0.42), h * 0.42, a, rng.uniform(0.45, 0.7), r * 0.55, C["bark_dark"], 5)
        tips.append((a, tip))
        m.blob(tip, (2.0, 2.0, 1.3), C["acacia_leaf" if k % 2 else "leaf_light"], rng, 7, 5, rot=a)
        m.blob(tip + Vector((math.cos(a) * 1.4, math.sin(a) * 1.4, -0.6)), (1.3, 1.3, 0.9), C["acacia_leaf"], rng, 6, 4, rot=a)
    emit(m, name, "0", slot, 0)
    for a, tip in tips:   # the limbs too, so the leaf masses hang on the tree
        m1.cone((0, 0, h * 0.42), tip, r * 0.55, r * 0.25, 3, C["bark_dark"], cap=False)
        m1.blob(tip + Vector((math.cos(a) * 0.5, math.sin(a) * 0.5, -0.2)), (2.5, 2.5, 1.5), C["acacia_leaf"], rng, 5, 3, jitter=0.05)
    emit(m1, name, "1", slot, 1)
    for a, tip in tips:
        b = branch(mb, (0, 0, h * 0.42), h * 0.42, a, 0.6, r * 0.55, C["bark_dark"], 5)
        for t in range(2):
            branch(mb, b, 2.2, a + rng.uniform(-0.9, 0.9), rng.uniform(0.4, 0.9), r * 0.2, C["bark_dark"], 3)
    emit(mb, name, "bare", slot, 2)


def solitary(name, slot):
    (acacia if name == "Acacia" else broadleaf)(name, slot)


# ----------------------------------------------------------------------------- dead wood
def log(m, length, r, colour, rng, sink=0.35, seg=7, stubs=2, plate=False):
    """A trunk lying along x through the origin, sunk `sink` of its radius into the ground."""
    z = r * (1 - 2 * sink)
    m.cone((-length / 2, 0, z), (length / 2, 0, z + rng.uniform(-0.05, 0.05)), r, r * 0.7, seg, colour)
    for k in range(stubs):
        x = rng.uniform(-0.2, 0.35) * length
        branch(m, (x, 0, z + r * 0.5), length * 0.15, rng.uniform(0, math.pi), 0.6, r * 0.3, colour, 3)
    if plate:   # the torn-out root plate at the thick end, half in the ground
        m.cone((-length / 2 + 0.15, 0, z), (-length / 2 - 0.2, 0, z), r * 3.0, r * 2.4, 8, C["dead_dark"])


def dead(name, slot):
    rng = random.Random(sum(map(ord, name)) + 19)
    m, m1 = Mesh(), Mesh()
    if name == "Snag":   # a standing dead tree: grey, the top broken off, bare limbs
        h, r = 9.0, 0.3
        trunk(m, h, r, C["dead"], 6, r * 0.5)
        for k in range(5):
            a = 2 * math.pi * k / 5 + rng.uniform(-0.3, 0.3)
            tip = branch(m, (0, 0, h * rng.uniform(0.45, 0.85)), rng.uniform(1.4, 2.4), a, rng.uniform(0.6, 1.1), r * 0.35, C["dead"], 4)
            branch(m, tip, 0.9, a + rng.uniform(-0.8, 0.8), 0.5, r * 0.12, C["dead_dark"], 3)
        trunk(m1, h, r, C["dead"], 4, r * 0.5)
        for k in range(3):
            branch(m1, (0, 0, h * 0.65), 2.0, 2 * math.pi * k / 3, 0.8, r * 0.35, C["dead"], 3)
    elif name == "FallenLog":
        log(m, 7.0, 0.35, C["dead"], rng, stubs=3, plate=True)
        log(m1, 7.0, 0.35, C["dead"], rng, seg=5, stubs=0)
    else:   # stumps: LOD0 only
        h, r = (0.5, 0.42) if name == "StumpA" else (1.0, 0.36)
        m.cone((0, 0, -ROOT_DEPTH), (0, 0, h), r * 1.1, r, 8, C["dead_dark"])
        if name == "StumpA":   # a sawn top
            m.cone((0, 0, h), (0, 0, h + 0.02), r * 0.98, r * 0.95, 8, C["wood_cut"])
        else:   # a broken, jagged top
            for k in range(4):
                a = 2 * math.pi * k / 4 + rng.uniform(-0.3, 0.3)
                m.cone((math.cos(a) * r * 0.5, math.sin(a) * r * 0.5, h - 0.1), (math.cos(a) * r * 0.55, math.sin(a) * r * 0.55, h + rng.uniform(0.15, 0.45)),
                       r * 0.4, 0.0, 3, C["dead"])
        for k in range(3):   # roots splaying into the ground
            a = 2 * math.pi * k / 3 + rng.uniform(-0.3, 0.3)
            m.cone((math.cos(a) * r * 0.6, math.sin(a) * r * 0.6, 0.15), (math.cos(a) * r * 1.9, math.sin(a) * r * 1.9, -0.15), r * 0.3, r * 0.12, 4, C["dead_dark"], cap=False)
        emit(m, name, "0", slot, 0)
        return
    emit(m, name, "0", slot, 0)
    emit(m1, name, "1", slot, 1)


# ----------------------------------------------------------------------------- tufts (shared by steppe, wetland, alpine, shore)
def tuft(m, n, height, spread, colours, rng, width=0.05, lean=1.0):
    for k in range(n):
        a = 2 * math.pi * k / n + rng.uniform(-0.25, 0.25)
        d = spread * rng.uniform(0.7, 1.1) * lean
        m.cone((math.cos(a) * 0.05, math.sin(a) * 0.05, -0.05), (math.cos(a) * d, math.sin(a) * d, height * rng.uniform(0.75, 1.05)),
               width, 0.0, 3, C[colours[k % len(colours)]], cap=False)


# ----------------------------------------------------------------------------- steppe
def steppe(name, slot):
    rng = random.Random(sum(map(ord, name)) + 23)
    m, m1 = Mesh(), Mesh()
    if name == "Blackthorn":
        bush(name, slot)
        return
    if name == "ThornBush":   # a sparse, grey-green, spiny shrub
        for k in range(5):
            a = 2 * math.pi * k / 5 + rng.uniform(-0.3, 0.3)
            tip = Vector((math.cos(a) * 0.55, math.sin(a) * 0.55, rng.uniform(0.9, 1.3)))
            m.cone((math.cos(a) * 0.05, math.sin(a) * 0.05, -ROOT_DEPTH), tip, 0.04, 0.015, 3, C["bark_dark"], cap=False)
            m.blob(tip * 0.85, (0.35, 0.35, 0.28), C["steppe_green"], rng, 5, 4, jitter=0.2, rot=a)
        m.blob((0, 0, 0.7), (0.5, 0.5, 0.4), C["steppe_green"], rng, 6, 4, jitter=0.2)
        m1.blob((0, 0, 0.65), (0.8, 0.8, 0.6), C["steppe_green"], rng, 6, 4, jitter=0.08)
        m1.cone((0, 0, -ROOT_DEPTH), (0, 0, 0.3), 0.06, 0.04, 3, C["bark_dark"], cap=False)
        emit(m, name, "0", slot, 0)
        emit(m1, name, "1", slot, 1)
        return
    if name == "FeatherGrass":   # árvalányhaj: thin blades and long, silvery, arching awns
        tuft(m, 8, 0.45, 0.2, ("steppe_green", "grass"), rng, 0.03)
        tuft(m, 7, 0.75, 0.55, ("feather",), rng, 0.02)
    else:   # Wormwood: a low, silver-grey patch
        for k in range(4):
            a = 2 * math.pi * k / 4 + rng.uniform(-0.4, 0.4)
            m.blob((math.cos(a) * 0.35, math.sin(a) * 0.35, 0.0), (0.4, 0.32, 0.26), C["wormwood"], rng, 5, 3, jitter=0.15, rot=a)
    emit(m, name, "0", slot, 0)


# ----------------------------------------------------------------------------- wetland
def wetland(name, slot):
    rng = random.Random(sum(map(ord, name)) + 29)
    m, m1 = Mesh(), Mesh()
    if name == "Reed":   # nád: a clump of tall stalks with brown plumes
        for k in range(12):
            a, d = 2 * math.pi * k / 12 + rng.uniform(-0.2, 0.2), rng.uniform(0.15, 0.5)
            x, y, h = math.cos(a) * d, math.sin(a) * d, rng.uniform(2.1, 2.8)
            # the stalks lean out of one rootstock (they meet there), the plume sleeves the stalk's top
            m.cone((math.cos(a) * 0.04, math.sin(a) * 0.04, -ROOT_DEPTH), (x, y, h), 0.035, 0.015, 3, C["reed" if k % 3 else "reed_dark"], cap=False)
            m.cone((x * 0.82, y * 0.82, h - 0.45), (x * 1.02, y * 1.02, h + 0.3), 0.08, 0.0, 3, C["plume"], cap=False)
        m1.cone((0, 0, -ROOT_DEPTH), (0, 0, 2.2), 0.45, 0.25, 4, C["reed"], cap=False)
        m1.cone((0, 0, 1.9), (0, 0, 2.8), 0.33, 0.0, 4, C["plume"], cap=False)
    elif name == "Cattail":   # gyékény: flat leaves and brown spikes
        tuft(m, 8, 1.6, 0.35, ("reed_dark", "sedge"), rng, 0.06)
        for k in range(3):
            a = 2 * math.pi * k / 3 + 0.5
            x, y = math.cos(a) * 0.12, math.sin(a) * 0.12
            m.cone((x * 0.5, y * 0.5, -ROOT_DEPTH), (x, y, 1.75), 0.02, 0.015, 3, C["reed"], cap=False)
            m.cone((x, y, 1.45), (x, y, 1.72), 0.055, 0.05, 6, C["cattail"])
        m1.cone((0, 0, -ROOT_DEPTH), (0, 0, 1.6), 0.4, 0.0, 4, C["reed_dark"], cap=False)
        m1.cone((0.05, 0, 1.4), (0.05, 0, 1.72), 0.07, 0.06, 4, C["cattail"])
    elif name == "WillowShrub":   # fűzbokor: many thin stems, narrow silvery leaf masses
        for k in range(5):
            a = 2 * math.pi * k / 5 + rng.uniform(-0.3, 0.3)
            tip = Vector((math.cos(a) * 0.9, math.sin(a) * 0.9, rng.uniform(2.2, 3.0)))
            m.cone((math.cos(a) * 0.08, math.sin(a) * 0.08, -ROOT_DEPTH), tip * 0.7, 0.05, 0.03, 4, C["bark"], cap=False)
            m.blob(tip * 0.82, (0.55, 0.55, 0.9), C["leaf_silver" if k % 2 else "leaf_willow"], rng, 6, 4, rot=a)
        m1.blob((0, 0, 1.6), (1.3, 1.3, 1.4), C["leaf_willow"], rng, 6, 4, jitter=0.06)
        m1.cone((0, 0, -ROOT_DEPTH), (0, 0, 0.5), 0.1, 0.06, 3, C["bark"], cap=False)
    elif name == "Sedge":   # sás: a dark tussock
        tuft(m, 11, 0.6, 0.3, ("sedge", "reed_dark"), rng, 0.04)
    else:   # WaterLily: pads on the water surface (z 0) and two flowers
        # the pads touch one another (one patch); each a little higher, so overlapping ones never fight
        pads = []
        for k in range(5):
            a, d = k * 2.39996, 0.12 + 0.3 * ((k * 0.618) % 1.0)
            rr = rng.uniform(0.24, 0.32)
            x, y = math.cos(a) * d, math.sin(a) * d
            m.cone((x, y, 0.004 * k), (x, y, 0.02 + 0.004 * k), rr, rr, 5, C["lily_pad"])
            pads.append((x, y, 0.02 + 0.004 * k))
        for x, y, z in pads[1::2]:   # two flowers, standing on pads
            m.cone((x, y, z - 0.01), (x, y, z + 0.12), 0.09, 0.05, 5, C["flower_white"], cap=False)
            m.box((x, y, z + 0.125), (0.09, 0.09, 0.04), C["flower_centre"])   # through the open top of the cup
        emit(m, name, "0", slot, 0)
        return
    emit(m, name, "0", slot, 0)
    if m1.bm.faces:
        emit(m1, name, "1", slot, 1)
    else:
        m1.bm.free()


# ----------------------------------------------------------------------------- alpine
def alpine(name, slot):
    rng = random.Random(sum(map(ord, name)) + 31)
    m, m1 = Mesh(), Mesh()
    if name == "AlpineGrass":   # a short tussock with a few tiny flowers
        tuft(m, 9, 0.3, 0.22, ("grass_light", "grass"), rng, 0.04)
        for k in range(3):
            a = 2 * math.pi * k / 3 + 0.4
            x, y = math.cos(a) * 0.15, math.sin(a) * 0.15
            m.cone((0, 0, -0.05), (x, y, 0.28), 0.01, 0.008, 3, C["stem"], cap=False)
            m.box((x, y, 0.29), (0.06, 0.06, 0.03), C["flower_purple" if k else "flower_white"], rot=a)
        emit(m, name, "0", slot, 0)
        return
    if name == "DwarfPineShrub":   # a small, low krummholz bush
        for k in range(4):
            a = 2 * math.pi * k / 4 + rng.uniform(-0.3, 0.3)
            p = Vector((math.cos(a) * 0.5, math.sin(a) * 0.5, 0.0))
            m.cone((p.x * 0.3, p.y * 0.3, -ROOT_DEPTH), (p.x, p.y, 0.35), 0.05, 0.03, 3, C["bark_dark"], cap=False)
            m.blob(p + Vector((0, 0, 0.5)), (0.6, 0.6, 0.42), C["pine" if k % 2 else "pine_dark"], rng, 6, 4, rot=a)
        m.blob((0, 0, 0.85), (0.6, 0.6, 0.45), C["pine_light"], rng, 6, 4)
        m1.blob((0, 0, 0.55), (1.05, 1.05, 0.65), C["pine"], rng, 6, 4, jitter=0.05)
    else:   # RockShrub: a twiggy cushion grown against a stone
        m.stone((0.35, 0.1, 0.05), (0.4, 0.3, 0.3), C["rock"], rng, 6, 4)
        for k in range(4):
            a = 2 * math.pi * k / 4 + 2.0
            tip = Vector((math.cos(a) * 0.35, math.sin(a) * 0.35, 0.6))
            m.cone((0, 0, -ROOT_DEPTH), tip, 0.03, 0.015, 3, C["bark"], cap=False)
            m.blob(tip, (0.3, 0.3, 0.22), C["leaf_dark" if k % 2 else "juniper"], rng, 5, 4, rot=a)
        m1.blob((-0.1, 0, 0.45), (0.6, 0.6, 0.4), C["leaf_dark"], rng, 5, 4, jitter=0.05)
        m1.stone((0.35, 0.1, 0.05), (0.4, 0.3, 0.3), C["rock"], rng, 4, 3, jitter=0.05)
    emit(m, name, "0", slot, 0)
    emit(m1, name, "1", slot, 1)


# ----------------------------------------------------------------------------- shore
def shore(name, slot):
    rng = random.Random(sum(map(ord, name)) + 37)
    m, m1 = Mesh(), Mesh()
    if name == "Driftwood":   # bleached, smooth, lying in the sand
        log(m, 4.0, 0.2, C["drift"], rng, sink=0.3, stubs=2)
        log(m1, 4.0, 0.2, C["drift"], rng, sink=0.3, seg=4, stubs=0)
        emit(m, name, "0", slot, 0)
        emit(m1, name, "1", slot, 1)
        return
    if name == "PebblePatch":   # kavicsfolt: a few flat pebbles, half in the sand
        for k in range(7):
            a, d = k * 2.39996, 0.04 + 0.2 * ((k * 0.618) % 1.0)   # a close cluster: the pebbles lean on each other
            rr = rng.uniform(0.12, 0.18)
            m.stone((math.cos(a) * d, math.sin(a) * d, 0.0), (rr * 1.3, rr, rr * 0.5), C[("rock_light", "rock", "sand")[k % 3]], rng, 4, 3, jitter=0.1)
    else:   # DuneGrass: long, arching, pale blades
        tuft(m, 10, 0.65, 0.4, ("dune", "grass_light"), rng, 0.035)
    emit(m, name, "0", slot, 0)


# ----------------------------------------------------------------------------- build the family
# ----------------------------------------------------------------------------- farm crops
# name: row spacing (m), plants a row in 4 m (0: a continuous hedge), LOD1 row height
CROPS = {"CropWheat": (0.5, 0, 0.8), "CropCorn": (0.8, 6, 2.0), "CropLettuce": (0.5, 6, 0.2),
         "CropSunflower": (0.8, 6, 1.7), "CropRapeseed": (0.5, 0, 1.0), "CropPotato": (0.8, 6, 0.45)}
ROW = 3.98   # the rows and ridges stop 1 cm short of the patch's edge (none on the plate's side)
PATCH = 4.0


def crops(name, slot):
    rng = random.Random(sum(map(ord, name)) + 41)
    sp, per, h1 = CROPS[name]
    rows = int(round(PATCH / sp))
    m, m1 = Mesh(), Mesh()
    for mm in (m, m1):   # the soil plate, deep under the field's ground mesh (also on a slope), holds every row together
        mm.box((0, 0, -0.27), (PATCH, PATCH, 0.1), C["soil_dark"])
    for r in range(rows):
        y = -PATCH / 2 + sp / 2 + r * sp
        ridge = 0.1 if name in ("CropPotato", "CropLettuce") else 0.05
        m.box((0, y, (ridge - 0.25) / 2), (ROW, sp * 0.45, ridge + 0.25), C["soil"])   # down into the plate
        if per == 0:   # wheat, rapeseed: a continuous hedge of stalks with a ragged top
            hh = 0.85 if name == "CropWheat" else 1.05
            body, top = (C["wheat_dark"], C["wheat"]) if name == "CropWheat" else (C["rape"], C["rape_flower"])
            m.box((0, y, hh * 0.4), (ROW - 0.02, sp * 0.62, hh * 0.8), body)
            teeth = 4
            for k in range(teeth):   # the ears / the flower heads: little ridges on top
                x = -PATCH / 2 + PATCH * (k + 0.5) / teeth
                z = hh * (0.78 + 0.1 * rng.random())
                m.box((x, y + rng.uniform(-0.05, 0.05), z), (PATCH / teeth * 0.9, sp * 0.5, hh * 0.22), top,
                      tilt=(rng.uniform(-0.15, 0.15), rng.uniform(-0.1, 0.1)))
            m1.box((0, y, (h1 - 0.25) / 2), (ROW, sp * 0.62, h1 + 0.25), top)
            continue
        for k in range(per):
            x = -PATCH / 2 + PATCH * (k + 0.5) / per + rng.uniform(-0.06, 0.06)
            yy = y + rng.uniform(-0.04, 0.04)
            if name == "CropCorn":   # a stalk, three blade leaves, the tassel, a cob
                hgt = rng.uniform(1.8, 2.2)
                m.cone((x, yy, -0.05), (x, yy, hgt), 0.035, 0.015, 3, C["corn_dark"], cap=False)
                for q in range(3):
                    a = rng.uniform(0, 2 * math.pi)
                    z0 = hgt * (0.3 + 0.2 * q)
                    tip = (x + math.cos(a) * 0.55, yy + math.sin(a) * 0.55, z0 + 0.15)
                    m.cone((x, yy, z0), tip, 0.06, 0.0, 3, C["corn"], cap=False)
                m.cone((x + 0.05, yy, hgt - 0.35), (x - 0.02, yy, hgt + 0.3), 0.03, 0.0, 3, C["tassel"], cap=False)   # through the stalk
            elif name == "CropSunflower":   # a stalk, two leaves, the head facing +Y (the sun)
                hgt = rng.uniform(1.5, 1.85)
                m.cone((x, yy, -0.05), (x, yy, hgt), 0.035, 0.025, 3, C["sunflower_leaf"], cap=False)
                for q in range(2):
                    a = q * math.pi + rng.uniform(-0.4, 0.4)
                    z0 = hgt * (0.45 + 0.2 * q)
                    m.cone((x, yy, z0), (x + math.cos(a) * 0.35, yy + math.sin(a) * 0.35, z0 - 0.05), 0.12, 0.0, 3, C["sunflower_leaf"], cap=False)
                m.cone((x, yy - 0.06, hgt - 0.03), (x, yy + 0.06, hgt + 0.05), 0.2, 0.17, 5, C["sunflower"])
                m.box((x, yy + 0.06, hgt + 0.05), (0.2, 0.04, 0.2), C["sunflower_disc"], tilt=(-0.55, 0.0))
            elif name == "CropLettuce":   # a low head
                r = rng.uniform(0.14, 0.18)
                m.cone((x, yy, 0.02), (x, yy, 0.24), r, r * 0.45, 4, C["lettuce" if k % 2 else "lettuce_dark"])
            else:   # potato: a leafy mound, a few white flowers
                m.blob((x, yy, 0.22), (0.26, 0.22, 0.2), C["potato"], rng, 5, 3, jitter=0.15, rot=rng.uniform(0, 3))
                if rng.random() < 0.3:
                    m.box((x, yy, 0.42), (0.08, 0.08, 0.06), C["potato_flower"])
        # LOD1: the row as one prism (a hedge of its height)
        colour = {"CropCorn": "corn", "CropSunflower": "sunflower_leaf", "CropLettuce": "lettuce", "CropPotato": "potato"}[name]
        thin = {"CropCorn": 0.28, "CropSunflower": 0.22}.get(name, 0.5)   # tall crops: a see-through row from afar
        m1.box((0, y, (h1 - 0.25) / 2), (ROW, sp * thin, h1 + 0.25), C[colour])
        if name == "CropSunflower":
            m1.box((0, y + sp * 0.12, h1 - 0.1), (ROW - 0.02, 0.04, 0.3), C["sunflower"])
    emit(m, name, "0", slot, 0)
    emit(m1, name, "1", slot, 1)


FAMILY = {
    "veg-broadleaf": (list(BROADLEAF), broadleaf, 10.0),
    "veg-conifer": (["Spruce", "ScotsPine", "Fir", "Larch", "DwarfPine"], conifer, 9.0),
    "veg-bush": (["Hazel", "Rosehip", "Hawthorn", "Juniper", "Blueberry"], bush, 4.0),
    "veg-ground": (["FlowersYellow", "FlowersWhite", "FlowersPurple", "TallGrass", "Fern", "Moss"], ground, 1.5),
    "veg-rock": (list(ROCKS) + list(BIG_ROCKS), lambda n, k: (rock if n in ROCKS else big_rock)(n, k), 9.0),
    "veg-solitary": (["WildPear", "Acacia", "Mulberry"], solitary, 12.0),
    "veg-dead": (["Snag", "FallenLog", "StumpA", "StumpB"], dead, 9.0),
    "veg-steppe": (["ThornBush", "Blackthorn", "FeatherGrass", "Wormwood"], steppe, 4.0),
    "veg-wetland": (["Reed", "Cattail", "WillowShrub", "Sedge", "WaterLily"], wetland, 4.0),
    "veg-alpine": (["DwarfPineShrub", "RockShrub", "AlpineGrass"], alpine, 3.0),
    "veg-shore": (["Driftwood", "PebblePatch", "DuneGrass"], shore, 6.0),
    "veg-crops": (list(CROPS), crops, 6.0),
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
