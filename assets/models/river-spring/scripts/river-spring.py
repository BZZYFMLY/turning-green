"""
river-spring: the source of a river (plans/done/map-generation-plan.md 4.2; the companion of the tunnel portal, M4): a low,
layered rock mound with an arched, dark cave mouth at its foot, out of which the river's water flows. The terrain study
(study/terrain-gen, view3d.js buildSprings) puts one at the first point of every river, facing downstream.

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/river-spring/scripts/river-spring.py
Outputs (model folder = parent of this script's folder):
    assets/models/river-spring/river-spring.blend
    assets/models/river-spring/river-spring.glb

Conventions: 1 BU = 1 m, Z up. The origin is on the river's water surface at the spring (the start of the study's
river ribbon); the water flows out along -Y (the model's front: -Z in three.js after the glTF Y-up export), the mound
lies behind it (+Y). The footprint is about 15 x 14 m (3 x 3 cells). Around a river's source the terrain is carved:
the water lies 1-2 m under the ground, so the mound reaches 2 m under the water level and its sides meet the ground
in the terrain colour (#7fa35a) at about +1 m. Inside the cave the water is 5 cm under the origin (the study's ribbon
lies on it without z-fighting) and widens at the mouth to the ribbon's width (the water's 7.5 m and 1.5 m on each
side, under the banks); a foam patch a few cm above it at the mouth.

The cave is cut by a boolean difference (EXACT): the cutter, an arched tunnel painted dark, leaves its colour on the
cavity's walls. Two objects: Spring_LOD0 and Spring_LOD1 (the far step: the same silhouette, fewer faces). One
material: face-corner colours (glTF COLOR_0), flat low-poly, as the terrain decor kit (shore-rocks.py). Seeded.
"""
import math
import random
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

SLUG = "river-spring"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green-bf/assets/models") / SLUG

WATER = -0.05      # the water inside the cave, just under the study's ribbon (origin)
GROUND = 1.0       # where the mound's sides meet the carved ground around a source
BOTTOM = -2.0      # the mound's flat underside, under the water and the ground
MOUTH_R = 2.3      # the cave's arch radius
MOUTH_Z = 0.5      # the arch's centre height (apex 2.8 m over the water)
CAVE_IN = 5.5      # how deep the cave goes into the mound (y)
RIBBON = 5.25      # the river ribbon's half width at the source (water 3.75 + 1.5)


def lin(r, g, b):
    f = lambda u: u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), 1.0)


C = {k: lin(*v) for k, v in {
    "terrain": (0x7f / 255, 0xa3 / 255, 0x5a / 255), "moss": (0.28, 0.40, 0.16), "grass_dark": (0.36, 0.48, 0.24),
    "strata_a": (0.58, 0.55, 0.50), "strata_b": (0.46, 0.44, 0.41), "strata_c": (0.66, 0.60, 0.52),
    "wet": (0.30, 0.29, 0.27), "cave": (0.06, 0.06, 0.07), "cave_water": (0.05, 0.10, 0.13),
    "water": (0.23, 0.47, 0.65), "foam": (0.86, 0.92, 0.95),
    "stone": (0.52, 0.50, 0.46), "stone_dark": (0.36, 0.35, 0.33),
    "pine": (0.14, 0.35, 0.18), "pine_dark": (0.09, 0.26, 0.14), "bark": (0.30, 0.20, 0.12),
    "fern": (0.24, 0.46, 0.18),
}.items()}


class Mesh:
    """One object's bmesh; every new face gets a colour (face-corner attribute "Col")."""

    def __init__(self, bm=None):
        self.bm = bm or bmesh.new()
        self.col = self.bm.loops.layers.float_color.get("Col") or self.bm.loops.layers.float_color.new("Col")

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

    def stone(self, centre, radii, colour, rng, u=7, v=5, jitter=0.16, moss=None):
        before = set(self.bm.faces)
        m = Matrix.Translation(centre) @ Matrix.Rotation(rng.uniform(0, math.pi), 4, "Z") @ Matrix.Diagonal(Vector((*radii, 1.0)))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1.0, matrix=m)
        for vert in res["verts"]:
            vert.co += Vector((rng.uniform(-1, 1) * radii[0], rng.uniform(-1, 1) * radii[1], rng.uniform(-0.5, 1) * radii[2])) * jitter

        def col(f):
            c = moss if (moss and f.normal.z > 0.8 and rng.random() < 0.6) else colour
            k = 1.0 + rng.uniform(-0.07, 0.07)
            return (c[0] * k, c[1] * k, c[2] * k, 1.0)
        self.paint_new(before, col)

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


def to_object(bm, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def mound(rng, lod):
    """The rock mound: a flattened, jittered ellipsoid, steep at the front, cut flat at BOTTOM, in rock bands with
    grass on its gentle top and the terrain colour where it meets the ground."""
    m = Mesh()
    u, v = (16, 9) if lod == 0 else (9, 6)
    before = set(m.bm.faces)
    res = bmesh.ops.create_uvsphere(m.bm, u_segments=u, v_segments=v, radius=1.0)
    for vt in res["verts"]:
        x, y, z = vt.co
        # 7.5 m half width, behind the mouth deep (6.5 m), at the front steep (3 m), 6.5 m high over its centre
        ry = 6.5 if y > 0 else 3.0
        vt.co = Vector((x * 7.5, 4.0 + y * ry, -1.0 + z * 6.8))
        if lod == 0 or abs(z) < 0.99:
            vt.co += Vector((rng.uniform(-0.45, 0.45), rng.uniform(-0.45, 0.45), rng.uniform(-0.35, 0.35)))
    bmesh.ops.bisect_plane(m.bm, geom=list(m.bm.verts) + list(m.bm.edges) + list(m.bm.faces), dist=1e-4,
                           plane_co=(0, 0, BOTTOM), plane_no=(0, 0, 1), clear_inner=True)
    bmesh.ops.holes_fill(m.bm, edges=list(m.bm.edges), sides=0)
    bmesh.ops.triangulate(m.bm, faces=list(m.bm.faces))
    bmesh.ops.recalc_face_normals(m.bm, faces=list(m.bm.faces))

    def colour(f):
        z = f.calc_center_median().z
        if f.normal.z < -0.5:
            return C["stone_dark"]
        if z < GROUND + 0.6:
            return C["terrain"]
        if f.normal.z > 0.72:
            return C["grass_dark" if rng.random() < 0.4 else "terrain"]
        band = int((z + 7.0) / 1.3) % 3   # the rock's layers, 1.3 m bands
        return C[("strata_a", "strata_b", "strata_c")[band]]
    m.paint_new(before, colour)
    return m.bm


def cutter(lod):
    """The cave: an arched tunnel (a cylinder along Y) from in front of the mound to CAVE_IN inside it, painted dark;
    the difference leaves that colour on the cavity's walls and its back."""
    m = Mesh()
    seg = 14 if lod == 0 else 8
    m.cone((0, -6.0, MOUTH_Z), (0, CAVE_IN, MOUTH_Z), MOUTH_R, MOUTH_R * 0.8, seg, C["cave"])
    return m.bm


def bool_difference(base, tool, name):
    """base - tool (EXACT), applied through the evaluated mesh (the data API, no operator); returns a bmesh."""
    a, b = to_object(base, name), to_object(tool, name + "_cut")
    mod = a.modifiers.new("Cave", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = b
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(a.evaluated_get(dg))
    bm = bmesh.new()
    bm.from_mesh(me)
    for o in (a, b):
        mesh = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(mesh)
    bpy.data.meshes.remove(me)
    return bm


def water(m, lod):
    """The water: from the cave's back out through the mouth, widening to the ribbon's width in front of it; dark in
    the cave, the river's blue outside. A foam patch on it at the mouth."""
    before = set(m.bm.faces)
    half_in = math.sqrt(MOUTH_R * MOUTH_R * 0.64 - (WATER - MOUTH_Z) ** 2) + 0.15   # into the walls at the back
    half_mouth = math.sqrt(MOUTH_R * MOUTH_R - (WATER - MOUTH_Z) ** 2) + 0.15
    rows = [(CAVE_IN - 0.2, half_in, C["cave_water"]), (1.2, half_mouth, C["cave_water"]),
            (-0.4, half_mouth + 0.6, C["water"]), (-1.6, RIBBON, C["water"])]
    vs = [(m.bm.verts.new((-h, y, WATER)), m.bm.verts.new((h, y, WATER))) for y, h, _ in rows]
    cols = []
    for k in range(len(rows) - 1):
        (a0, a1), (b0, b1) = vs[k], vs[k + 1]
        cols.append((m.bm.faces.new((a0, b0, b1, a1)), rows[k][2] if k < 1 else C["water"]))
    m.bm.normal_update()
    for f, c in cols:
        if f.normal.z < 0:
            f.normal_flip()
        for lp in f.loops:
            lp[m.col] = c
    # the foam: a ragged, flat patch at the mouth, 6 cm over the ribbon
    rng = random.Random(41)
    before = set(m.bm.faces)
    seg = 9 if lod == 0 else 6
    ring = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        r = rng.uniform(0.75, 1.1)
        ring.append(m.bm.verts.new((math.cos(a) * 2.2 * r, -0.4 + math.sin(a) * 0.9 * r, 0.06)))
    centre = m.bm.verts.new((0, -0.4, 0.06))
    for i in range(seg):
        m.bm.faces.new((centre, ring[i], ring[(i + 1) % seg]))
    m.paint_new(before, lambda f: C["foam"])


def stunted_pine(m, x, y, z, h, rng):
    m.cone((x, y, z - 0.6), (x, y, z + h * 0.5), 0.12, 0.06, 4, C["bark"])
    for k in range(3):
        t0 = z + h * (0.2 + 0.25 * k)
        m.cone((x + rng.uniform(-0.1, 0.1), y, t0), (x, y, t0 + h * 0.45), h * (0.32 - 0.07 * k), 0.0, 6, C["pine" if k % 2 else "pine_dark"])


def fern(m, x, y, z, rng):
    for k in range(5):
        a = 2 * math.pi * k / 5 + rng.uniform(-0.3, 0.3)
        m.cone((x, y, z - 0.2), (x + math.cos(a) * 0.6, y + math.sin(a) * 0.6, z + 0.55), 0.09, 0.0, 3, C["fern"], cap=False)


def surface_z(bm, x, y):
    """The mound's top over (x, y) (a ray down onto its faces), for putting things on it."""
    best = None
    for f in bm.faces:
        if f.normal.z <= 0.2:
            continue
        p = [v.co for v in f.verts]
        for t in range(1, len(p) - 1):
            a, b, c = p[0], p[t], p[t + 1]
            d = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y)
            if abs(d) < 1e-9:
                continue
            l1 = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / d
            l2 = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / d
            l3 = 1 - l1 - l2
            if min(l1, l2, l3) >= 0:
                z = l1 * a.z + l2 * b.z + l3 * c.z
                best = z if best is None else max(best, z)
    return best


def spring(lod):
    rng = random.Random(4242)
    bm = bool_difference(mound(random.Random(77), lod), cutter(lod), f"Spring_{lod}_tmp")
    m = Mesh(bm)
    water(m, lod)
    # the stones flanking the mouth, two half in the water, moss on their tops
    for k, (x, y, s) in enumerate([(-3.4, -0.6, 1.1), (3.3, -0.2, 1.3), (-2.4, -1.5, 0.55), (2.6, -1.8, 0.6),
                                   (-4.6, 1.2, 0.9), (4.8, 1.6, 1.0)]):
        r = random.Random(100 + k)
        radii = (s, s * 0.85, s * 0.6)
        # in front of the mound half in the water (they touch it), beside it on the ground and into the mound
        z = WATER + radii[2] * 0.3 if y < 0 else GROUND - 0.2
        if lod == 0:
            m.stone((x, y, z), radii, C["stone" if k % 2 else "stone_dark"], r, 7, 5, 0.15, moss=C["moss"])
        elif k < 2:
            m.stone((x, y, z), radii, C["stone"], r, 5, 3, 0.08)
    if lod == 0:
        # on the mound: two stunted pines and a few ferns by the mouth
        for (x, y, h) in [(-3.0, 6.5, 3.4), (2.2, 8.5, 2.8)]:
            z = surface_z(bm, x, y)
            if z is not None:
                stunted_pine(m, x, y, z, h, rng)
        for (x, y) in [(-2.9, 1.6), (3.0, 1.9), (0.0, 3.6)]:
            z = surface_z(bm, x, y)
            if z is not None:
                fern(m, x, y, z, rng)
    emit(m, "Spring", lod)


def emit(mesh, name, lod):
    bmesh.ops.triangulate(mesh.bm, faces=[f for f in mesh.bm.faces if len(f.verts) > 4])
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
    me.materials.clear()
    me.materials.append(MAT)
    for p in me.polygons:
        p.material_index = 0
    ob = bpy.data.objects.new(full, me)
    ob["decor"] = SLUG
    ob["lod"] = str(lod)
    col.objects.link(ob)
    REPORT.append((full, tris))


spring(0)
spring(1)
# the LOD1 object next to the LOD0 (object location only; the study uses the meshes at their origin)
bpy.data.objects["Spring_LOD1"].location.x = bpy.data.objects["Spring_LOD0"].dimensions.x + 4.0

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
