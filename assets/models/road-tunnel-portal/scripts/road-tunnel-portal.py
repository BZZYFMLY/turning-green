"""
road-tunnel-portal (plans/done/map-generation-plan.md 6.1 M4, 4.6): the portal of a road tunnel, in the style of the road
and bridge kits (assets/models/road-bridge-abutment/scripts/road-bridge-abutment.py). The terrain study
(study/terrain-gen, settlementLayer.js) puts one at each end of every tunnel, on the boundary between the last road cell
on the ground and the first tunnel cell, facing out of the tunnel.
Directions are Blender axes: the tunnel runs into the hill along +Y (N); the road arrives from -Y (S) on the ground.

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/road-tunnel-portal/scripts/road-tunnel-portal.py
Outputs (model folder = parent of this script's folder):
    assets/models/road-tunnel-portal/road-tunnel-portal.blend
    assets/models/road-tunnel-portal/road-tunnel-portal.glb

Conventions: 1 BU = 1 m, Z up; as in the road kit the asphalt (4.4 m, |x| <= 2.2) has its top at z 0.3. Two objects,
each with its own origin (the study takes them apart as 'road-tunnel-portal#TunnelPortal' / '#TunnelTube'):
- TunnelPortal, its origin on the cell boundary at the middle of the road, on the road cell's level:
  - the head wall: 12 m wide, 8 m high, 1 m thick (y -0.05..0.95), reaching 1 m into the ground, with a cornice; its
    opening 5.2 m wide, an arch (radius 2.6 m) on 3.4 m high sides: 6 m clear in the middle, 3.1 m at the kerbs;
  - a dark plane 0.3 m deep in the opening (the tunnel's darkness);
  - a stone ring around the arch, standing 0.15 m out of the wall;
  - two wing walls along the cut in front of it (y -4.5..0), sloping from 6.5 m at the wall to 1 m, which hold the
    cut's slopes beside the road.
- TunnelTube, its origin at the middle of a tunnel cell (5 m long, y -2.5..2.5), on the road's level: the head wall's
  rectangular block extruded on into the hill (5 cm narrower and lower than the wall, so their faces are not in one
  plane; inside the opening's arch, dark) on its asphalt floor. The study lays one on the first tunnel cell behind
  each portal and on every tunnel cell the ground does not cover (on a gentle slope the portal's block then runs on
  into the hill, not a wall with a hole). In the file it stands on the first tunnel cell behind the portal (location
  y 2.5).
The study's terrain is a height field (it cannot have a hole): the portal and the tubes stand in front of and in the
hillside. Materials concrete, stone, asphalt, dark. Under 400 triangles together (M4-b: under 3000).
"""
import math
from pathlib import Path

import bpy
import bmesh

SLUG = "road-tunnel-portal"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green-bf/assets/models") / SLUG

ROAD = 2.2           # half asphalt width
TOP = 0.3            # asphalt top
OPEN = 2.6           # half opening width = the arch radius
SPRING = 3.4         # the arch springs at this height
WALL_W = 6.0         # half head wall width
WALL_H = 8.0         # head wall top
WALL_D = 1.0         # head wall thickness (y WALL_Y..WALL_Y + WALL_D)
WALL_Y = -0.05       # (its face 5 cm in front of the boundary: the tube's end there is not in its plane)
TUBE_W = WALL_W - 0.05   # the tube's half width and its top: the head wall's block, 5 cm inside it
TUBE_H = WALL_H - 0.05
CELL = 5.0
FOOT = -1.0          # the walls reach this deep into the ground
NICHE = 0.3          # the dark niche's depth
ARCH_SEG = 12

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
col = bpy.data.collections.new(SLUG.replace("-", "_"))
scene.collection.children.link(col)

MATS = {}
for name, c, rough in (("concrete", (0.56, 0.55, 0.52), 0.9), ("stone", (0.40, 0.39, 0.37), 0.95),
                       ("asphalt", (0.17, 0.17, 0.18), 0.85), ("dark", (0.02, 0.02, 0.025), 1.0)):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*c, 1.0)
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*c, 1.0)
    MATS[name] = m
ORDER = list(MATS)


def arch(r, x_side, z0, outward=True):
    """The opening's outline from (x_side, z0) up its side, over the arch, down to (-x_side, z0)."""
    pts = [(x_side, z0), (x_side, SPRING)]
    for k in range(1, ARCH_SEG):
        a = math.pi * k / ARCH_SEG
        pts.append((r * math.cos(a), SPRING + r * math.sin(a)))
    pts += [(-x_side, SPRING), (-x_side, z0)]
    return pts


class Part:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()

    def prism(self, profile, y0, y1, side_mat, cap_mat=None, cap0=True, cap1=True):
        """A prism of an (x, z) outline from y0 to y1; the caps triangulated (concave outlines are fine)."""
        n = len(profile)
        a = [self.bm.verts.new((x, y0, z)) for x, z in profile]
        b = [self.bm.verts.new((x, y1, z)) for x, z in profile]
        fs = []
        for k in range(n):
            f = self.bm.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
            f.material_index = ORDER.index(side_mat(k) if callable(side_mat) else side_mat)
            fs.append(f)
        caps = ([self.bm.faces.new(list(reversed(a)))] if cap0 else []) + ([self.bm.faces.new(b)] if cap1 else [])
        for f in caps:
            f.material_index = ORDER.index(cap_mat or (side_mat if not callable(side_mat) else "concrete"))
        bmesh.ops.recalc_face_normals(self.bm, faces=fs + caps)
        bmesh.ops.triangulate(self.bm, faces=caps)
        return fs + caps

    def hexa(self, v, mat):
        """A closed 8-corner block: v = bottom 4 then top 4, each counter-clockwise seen from above."""
        vs = [self.bm.verts.new(p) for p in v]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        fs = [self.bm.faces.new([vs[i] for i in f]) for f in faces]
        for f in fs:
            f.material_index = ORDER.index(mat)
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)

    def finish(self, location=(0.0, 0.0, 0.0), role="tunnel_portal"):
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
        ob["road"] = role
        col.objects.link(ob)
        return ob


P = Part("TunnelPortal")
# the head wall: an upside-down U (the opening reaches down to the road), from its face (y 0) into the hill
opening = arch(OPEN, OPEN, FOOT)
outline = [(OPEN, FOOT), (WALL_W, FOOT), (WALL_W, WALL_H), (-WALL_W, WALL_H), (-WALL_W, FOOT)] + list(reversed(opening))[:-1]
P.prism(outline, WALL_Y, WALL_Y + WALL_D, "concrete")
# the cornice on top
P.prism([(-WALL_W - 0.3, WALL_H - 0.05), (WALL_W + 0.3, WALL_H - 0.05), (WALL_W + 0.3, WALL_H + 0.4), (-WALL_W - 0.3, WALL_H + 0.4)],
        WALL_Y - 0.25, WALL_Y + WALL_D + 0.2, "concrete")
# the stone ring round the arch, 0.15 m out of the face and 5 cm into it; its inside 5 cm inside the opening
ring = arch(OPEN + 0.5, OPEN + 0.5, TOP) + list(reversed(arch(OPEN - 0.05, OPEN - 0.05, TOP)))
P.prism(ring, WALL_Y - 0.15, WALL_Y + 0.05, "stone")
# the dark back of the opening, NICHE deep (inside the tube behind it); in front of the boundary the asphalt floor's lip
# (behind it the tube's floor)
inner = arch(OPEN - 0.06, OPEN - 0.06, TOP + 0.002)
back = P.bm.faces.new([P.bm.verts.new((x, NICHE, z)) for x, z in inner])
back.material_index = ORDER.index("dark")
bmesh.ops.triangulate(P.bm, faces=[back])
P.prism([(-OPEN + 0.05, FOOT), (OPEN - 0.05, FOOT), (OPEN - 0.05, TOP), (-OPEN + 0.05, TOP)], WALL_Y - 0.2, -0.01,
        lambda k: "asphalt" if k == 2 else "concrete")
# the wing walls along the cut: from inside the head wall out to y -4.5, sloping from 6.5 m to 1 m, leaning back
for s in (-1, 1):
    x0, x1 = s * (OPEN + 0.6), s * (OPEN + 2.6)   # their foot line runs from beside the opening outwards
    t = 0.5
    f = FOOT - 0.2   # (under the head wall's foot, not in its plane)
    bottom = [(x0, 0.3, f), (x1, -4.5, f), (x1 + s * t, -4.5, f), (x0 + s * t, 0.3, f)]
    top = [(x0 + s * 0.4, 0.3, 6.5), (x1 + s * 0.15, -4.5, 1.0), (x1 + s * (t + 0.15), -4.5, 1.0), (x0 + s * (t + 0.4), 0.3, 6.5)]
    if s < 0:
        bottom, top = bottom[::-1], top[::-1]
    P.hexa(bottom + top, "concrete")
objs = [P.finish()]

# the tube: one tunnel cell of the head wall's block (the rectangle with the opening, the opening's faces dark) and its
# floor
Q = Part("TunnelTube")
TFOOT = FOOT + 0.1   # (its underside not in the plane of the head wall's)
inner = list(reversed(arch(OPEN - 0.05, OPEN - 0.05, TFOOT)))   # (5 cm inside the head wall's opening)
block = [(OPEN - 0.05, TFOOT), (TUBE_W, TFOOT), (TUBE_W, TUBE_H), (-TUBE_W, TUBE_H), (-TUBE_W, TFOOT)] + inner[:-1]
Q.prism(block, -CELL / 2, CELL / 2, lambda k: "dark" if k >= 5 else "concrete")
Q.prism([(-OPEN + 0.01, TFOOT), (OPEN - 0.01, TFOOT), (OPEN - 0.01, TOP), (-OPEN + 0.01, TOP)], -CELL / 2, CELL / 2,
        lambda k: "asphalt" if k == 2 else "concrete")
objs.append(Q.finish((0.0, CELL / 2, 0.0), "tunnel_tube"))

bpy.context.view_layer.update()
for ob in objs:
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print("OBJ", ob.name, tuple(round(v, 3) for v in ob.dimensions), "TRIS", tris)

ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
bpy.ops.export_scene.gltf(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True,
                          export_extras=True)
print("WROTE", ROOT)
