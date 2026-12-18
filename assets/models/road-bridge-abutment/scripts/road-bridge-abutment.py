"""
Bridge kit for the road network (plans/done/map-generation-plan.md 6.1, M1-M3), in the style of the road kit
(assets/models/road-straight/scripts/road-straight.py). This one file builds every piece; only the SLUG line differs
between the copies in assets/models/<slug>/scripts/<slug>.py:
    road-bridge-span      M1: one 5 x 5 m deck cell, S-N; repeated it gives a continuous bridge
    road-bridge-pier      M2: a pier under the deck: PierFooting, PierShaft (1 m, repeated up to the deck), PierCap
    road-bridge-abutment  M3: the bridge head: the road arrives from S on the ground, the bridge starts N
Directions are Blender axes: N = +Y, E = +X, S = -Y, W = -X (glTF / three.js: N = -Z).

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py

Outputs (model folder = parent of this script's folder):
    assets/models/<slug>/<slug>.blend
    assets/models/<slug>/<slug>.glb

Conventions: 1 BU = 1 m, Z up, the cell x/y -2.5..2.5 with its origin at the cell centre. As in the road kit the asphalt
(4.4 m wide, |x| <= 2.2) has its top at z 0.3, with the same dashed centre line (1.25 m dashes, 2.5 m period, 0.625 m
from each cell edge), so road tiles, bridge heads and deck cells continue each other.
- span: a 0.8 m deep reinforced-concrete deck (z -0.5..0.3), 0.3 m high concrete kerbs (|x| 2.2..2.5, up to z 0.6)
  and a simple steel railing (posts every 1.25 m, two rails). No ground.
- pier: three objects with their own origins at their bottom centre (the game stacks them): PierFooting (4.2 x 1.8 m,
  0.6 m high, sits in the ground or the river bed), PierShaft (3.5 x 1.2 m with chamfered edges, z 0..1, repeated
  1-40 times) and PierCap (a hammerhead 4.8 x 1.6 x 0.6 m whose top carries the deck's underside, z -0.5 of the span).
  In the file they are stacked once: footing z 0..0.6, shaft 0.6..1.6, cap 1.6..2.2.
- abutment: a concrete block under the road reaching 3 m into the ground (z -3..0.3), the wall facing the valley (N),
  the kerbs and the railing starting on its N half.
"""
import math
from pathlib import Path

import bpy
import bmesh

SLUG = "road-bridge-abutment"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green-bf/assets/models") / SLUG

HALF = 2.5           # half cell
ROAD = 2.2           # half asphalt width
TOP = 0.3            # asphalt top
KERB = 0.6           # kerb top
BEAM = -0.5          # deck underside
RAIL_X = 2.35        # railing line
POST = 0.04          # half post side
DASH = (0.625, 1.875)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
col = bpy.data.collections.new(SLUG.replace("-", "_"))
scene.collection.children.link(col)

MATS = {}
for name, c, rough, metal in (("asphalt", (0.17, 0.17, 0.18), 0.85, 0.0), ("concrete", (0.56, 0.55, 0.52), 0.9, 0.0),
                              ("steel", (0.33, 0.36, 0.40), 0.5, 0.6), ("marking", (0.92, 0.92, 0.88), 0.6, 0.0)):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*c, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*c, 1.0)
    MATS[name] = m
ORDER = list(MATS)


class Part:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()

    def face(self, verts, mat):
        f = self.bm.faces.new([self.bm.verts.new(v) for v in verts])
        f.material_index = ORDER.index(mat)
        return f

    def closed(self, verts, faces, mats):
        vs = [self.bm.verts.new(v) for v in verts]
        fs = []
        for f, m in zip(faces, mats):
            face = self.bm.faces.new([vs[i] for i in f])
            face.material_index = ORDER.index(m)
            fs.append(face)
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)
        return fs

    def box(self, x0, y0, z0, x1, y1, z1, mat, top=None):
        v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        self.closed(v, f, [mat, top or mat, mat, mat, mat, mat])

    def extrude(self, profile, y0, y1, mat_of):
        """A closed prism of an (x, z) profile from y0 to y1; the end caps triangulated. mat_of(k): side k's material."""
        n = len(profile)
        a = [self.bm.verts.new((x, y0, z)) for x, z in profile]
        b = [self.bm.verts.new((x, y1, z)) for x, z in profile]
        fs = []
        for k in range(n):
            f = self.bm.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
            f.material_index = ORDER.index(mat_of(k))
            fs.append(f)
        caps = [self.bm.faces.new(list(reversed(a))), self.bm.faces.new(b)]
        for f in caps:
            f.material_index = ORDER.index("concrete")
        fs += caps
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)
        bmesh.ops.triangulate(self.bm, faces=caps)

    def ribbon(self, y0, y1, w=0.15, z0=TOP - 0.01, z1=TOP + 0.012):
        self.box(-w / 2, y0, z0, w / 2, y1, z1, "marking")

    def finish(self, location=(0.0, 0.0, 0.0), props=None):
        uv = self.bm.loops.layers.uv.new("UVMap")
        self.bm.normal_update()
        for f in self.bm.faces:
            ax = max(range(3), key=lambda i: abs(f.normal[i]))
            p, q = [(1, 2), (0, 2), (0, 1)][ax]
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co[p] / 5.0, lp.vert.co[q] / 5.0)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        used = sorted({p.material_index for p in me.polygons})
        remap = {old: new for new, old in enumerate(used)}
        for p in me.polygons:
            p.material_index = remap[p.material_index]
        for old in used:
            me.materials.append(MATS[ORDER[old]])
        ob = bpy.data.objects.new(self.name, me)
        ob.location = location
        for k, v in (props or {}).items():
            ob[k] = v
        col.objects.link(ob)
        return ob


def deck_profile(bottom):
    """The deck cross-section (x, z), counter-clockwise seen from +y: underside, outer faces, kerbs, asphalt."""
    return [(-HALF, bottom), (HALF, bottom), (HALF, KERB), (ROAD, KERB), (ROAD, TOP), (-ROAD, TOP), (-ROAD, KERB), (-HALF, KERB)]


def deck_mat(k):
    return "asphalt" if k == 4 else "concrete"   # side 4: (ROAD, TOP) -> (-ROAD, TOP), the road surface


def railing(part, y0, y1):
    """Steel posts every 1.25 m (on the 0.625 m rhythm of the dashes) and two rails, on both kerbs, from y0 to y1."""
    for sx in (-1, 1):
        x = sx * RAIL_X
        y = -HALF + 0.625
        while y < y1 - 1e-6:
            if y > y0 + 1e-6:
                part.box(x - POST, y - POST, KERB, x + POST, y + POST, 1.38, "steel")
            y += 1.25
        part.box(x - 0.05, y0, 1.38, x + 0.05, y1, 1.48, "steel")          # hand rail (posts end inside it)
        part.box(x - 0.03, y0, 0.92, x + 0.03, y1, 0.98, "steel")          # mid rail (posts run through it)


def dashes(part, y0, y1):
    for s in (-HALF + DASH[0], HALF - DASH[1]):
        if s >= y0 - 1e-6 and s + 1.25 <= y1 + 1e-6:
            part.ribbon(s, s + 1.25)


objs = []
if SLUG == "road-bridge-span":
    P = Part(SLUG)
    P.extrude(deck_profile(BEAM), -HALF, HALF, deck_mat)
    railing(P, -HALF, HALF)
    dashes(P, -HALF, HALF)
    objs.append(P.finish(props=dict(bridge="span")))
elif SLUG == "road-bridge-pier":
    F = Part("PierFooting")
    F.box(-2.1, -0.9, 0.0, 2.1, 0.9, 0.6, "concrete")
    objs.append(F.finish((0.0, 0.0, 0.0), dict(bridge="pier_footing", height=0.6)))
    S = Part("PierShaft")
    c, hx, hy = 0.15, 1.75, 0.6
    ring = [(-hx + c, -hy), (hx - c, -hy), (hx, -hy + c), (hx, hy - c), (hx - c, hy), (-hx + c, hy), (-hx, hy - c), (-hx, -hy + c)]
    n = len(ring)
    S.closed([(x, y, 0.0) for x, y in ring] + [(x, y, 1.0) for x, y in ring],
             [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)],
             ["concrete"] * (n + 2))
    objs.append(S.finish((0.0, 0.0, 0.6), dict(bridge="pier_shaft", height=1.0)))
    C = Part("PierCap")
    # hammerhead: a block, its ends sloping down towards the shaft
    C.closed([(-1.9, -0.8, 0.0), (1.9, -0.8, 0.0), (1.9, 0.8, 0.0), (-1.9, 0.8, 0.0),
              (-2.4, -0.8, 0.6), (2.4, -0.8, 0.6), (2.4, 0.8, 0.6), (-2.4, 0.8, 0.6)],
             [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], ["concrete"] * 6)
    objs.append(C.finish((0.0, 0.0, 1.6), dict(bridge="pier_cap", height=0.6)))
elif SLUG == "road-bridge-abutment":
    P = Part(SLUG)
    # the block: the road surface over its whole length, flat (no kerb) on the S half where the road arrives on the
    # ground, with kerbs and railing on the N half where the bridge starts; the N face is the wall to the valley
    P.extrude([(-HALF, -3.0), (HALF, -3.0), (HALF, TOP), (ROAD, TOP), (-ROAD, TOP), (-HALF, TOP)], -HALF, 0.0,
              lambda k: "asphalt" if k == 3 else "concrete")
    P.extrude(deck_profile(-3.0), 0.0, HALF, deck_mat)
    railing(P, 0.0, HALF)
    dashes(P, -HALF, HALF)
    objs.append(P.finish(props=dict(bridge="abutment")))

bpy.context.view_layer.update()
tris = 0
for ob in objs:
    tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print("OBJ", ob.name, tuple(round(v, 3) for v in ob.dimensions), "TRIS", sum(len(p.vertices) - 2 for p in ob.data.polygons))
print("TRIS", tris)

ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
bpy.ops.export_scene.gltf(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True,
                          export_extras=True)
print("WROTE", ROOT)
