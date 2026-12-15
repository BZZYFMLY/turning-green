"""
Long-bridge kit for the road network, built onto the bridge kit (assets/models/road-bridge-span/scripts/road-bridge-span.py:
the same 5 x 5 m deck cell, its asphalt top at z 0.3, its underside at z -0.5, its outer faces at |x| 2.5). The deck
stays road-bridge-span; these pieces are added on and around it, and the game picks the structure by the bridge's
length (short: the concrete beam bridge on piers, medium: a steel truss, long: a suspension bridge). This one file
builds every piece; only the SLUG line differs between the copies in assets/models/<slug>/scripts/<slug>.py:
    road-bridge-truss       a Warren through truss on both sides of the deck, one cell a piece:
                            TrussPanel (a V of diagonals, a vertical, top chord, top bracing) and TrussEnd (the end
                            panel: the inclined end post from the deck at -Y up to the top chord, a portal beam)
    road-bridge-suspension  a suspension bridge with high towers and cables, from parts the game stacks and stretches:
                            TowerFooting, TowerLeg (1 m of both legs, repeated), TowerDeckBeam (under the deck),
                            TowerStrut (between the legs above the traffic), TowerTop (top beam, saddles, leg caps),
                            DeckGirder (the stiffening girders along one deck cell), CableUnit and Hanger (1 m
                            cylinders, stretched along the cable and down to the girders), Anchorage (the cable ends
                            beside the bridge head)
Directions are Blender axes: the bridge runs along Y (glTF / three.js: -Z), X is across it.

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py

Outputs (model folder = parent of this script's folder):
    assets/models/<slug>/<slug>.blend
    assets/models/<slug>/<slug>.glb

Conventions: 1 BU = 1 m, Z up. Every part is one object with one material, its own origin as the game's reference
point (the game reads each part's geometry by its object name and ignores where it stands in the file, as the pier's):
- TrussPanel, TrussEnd, DeckGirder, TowerDeckBeam: deck coordinates (origin = the cell centre at the deck's level, as
  road-bridge-span), so they bend with the deck's corner levels like the road tiles.
  Truss planes at |x| 2.5..2.9 (bottom chord against the deck's outer face, z -0.6..0), top chord z 6.0..6.4, top
  bracing at z 6.1 (5.8 m clear above the road). TrussEnd's -Y half has no top chord: its end post rises from the
  deck at y -2.5 to the top chord at y 0, so a row TrussEnd, TrussPanel..., TrussEnd (turned) is a closed truss.
- TowerFooting, TowerLeg, TowerStrut, TowerTop, Anchorage: origin at their bottom centre. The legs stand at
  |x| 3.4..4.3, outside the girders (|x| 2.5..3.3, z -1.0..0.1). The cables run in the planes |x| 3.0: over the
  saddles of TowerTop (cable axis 2.1 m above its origin) and into the Anchorage blocks (2.0 m above their origin).
- CableUnit (r 0.22 m) and Hanger (r 0.05 m): unit cylinders from z 0 to z 1, stretched and turned by the game.
In the file the parts stand in a row along +X (and the truss as one assembled piece) so they can be seen apart.
"""
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

SLUG = "road-bridge-suspension"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green-bf/assets/models") / SLUG

HALF = 2.5           # half cell
BEAM = -0.5          # deck underside (road-bridge-span)
TX = 2.7             # truss plane (centre of the chords)
TTOP = 6.2           # top chord axis
CABLE_X = 3.0        # cable planes
LEG = (3.4, 4.3)     # tower legs, |x|

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
col = bpy.data.collections.new(SLUG.replace("-", "_"))
scene.collection.children.link(col)

MATS = {}
for name, c, rough, metal in (("truss_steel", (0.22, 0.34, 0.30), 0.55, 0.5), ("concrete", (0.56, 0.55, 0.52), 0.9, 0.0),
                              ("cable_steel", (0.20, 0.21, 0.23), 0.4, 0.8), ("girder_steel", (0.40, 0.42, 0.44), 0.5, 0.6)):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*c, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*c, 1.0)
    MATS[name] = m


class Part:
    """One object of one material, built as closed boxes, prisms and cylinders."""

    def __init__(self, name, mat):
        self.name, self.mat = name, mat
        self.bm = bmesh.new()

    def closed(self, verts, faces):
        vs = [self.bm.verts.new(v) for v in verts]
        fs = [self.bm.faces.new([vs[i] for i in f]) for f in faces]
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)
        return fs

    def hexa(self, v):
        """A closed hexahedron from 8 corners: 0-3 the bottom ring, 4-7 the top ring above them."""
        self.closed(v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])

    def box(self, x0, y0, z0, x1, y1, z1):
        self.hexa([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])

    def mirror_box(self, x0, y0, z0, x1, y1, z1):
        """The box and its copy on the other side of the bridge (x -> -x)."""
        self.box(x0, y0, z0, x1, y1, z1)
        self.box(-x1, y0, z0, -x0, y1, z1)

    def beam(self, p0, p1, w, h, ref=(1.0, 0.0, 0.0)):
        """A straight member of w x h section from p0 to p1; its h side lies along ref (projected)."""
        a, b = Vector(p0), Vector(p1)
        d = (b - a).normalized()
        s = d.cross(Vector(ref)).normalized() * (w / 2)
        t = s.cross(d).normalized() * (h / 2)
        ring = [-s - t, s - t, s + t, -s + t]
        self.hexa([a + r for r in ring] + [b + r for r in ring])

    def cylinder(self, r, z0, z1, n=8):
        ring = [(r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n)) for k in range(n)]
        fs = self.closed([(x, y, z0) for x, y in ring] + [(x, y, z1) for x, y in ring],
                         [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)])
        bmesh.ops.triangulate(self.bm, faces=fs[:2])   # the caps

    def finish(self, location=(0.0, 0.0, 0.0), props=None):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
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
        me.materials.append(MATS[self.mat])
        ob = bpy.data.objects.new(self.name, me)
        ob.location = location
        for k, v in (props or {}).items():
            ob[k] = v
        col.objects.link(ob)
        return ob


def truss_side(P, sx, end):
    """One truss plane (x = sx * TX): bottom chord, top chord, the V of diagonals, the vertical at y 0."""
    x = sx * TX
    x0, x1 = sorted((sx * 2.5, sx * 2.9))
    P.box(x0, -HALF, -0.6, x1, HALF, 0.0)                                          # bottom chord
    xa, xb = sorted((sx * 2.55, sx * 2.85))
    P.box(xa, 0.0 if end else -HALF, TTOP - 0.2, xb, HALF, TTOP + 0.2)              # top chord
    P.beam((x, -HALF, -0.3), (x, 0.0, TTOP), 0.36 if end else 0.26, 0.3)           # end post / first diagonal
    P.beam((x, 0.0, TTOP), (x, HALF, -0.3), 0.26, 0.3)                             # second diagonal
    P.box(x - 0.1, -0.08, 0.0, x + 0.1, 0.08, TTOP - 0.2)                          # vertical


def truss(name, end):
    P = Part(name, "truss_steel")
    for sx in (-1, 1):
        truss_side(P, sx, end)
    P.box(-TX, -0.1, TTOP - 0.25, TX, 0.1, TTOP - 0.05)                           # top cross beam (5.8 m clear)
    if end:
        # the portal: a cross beam between the two end posts below the top, at 5.4 m on the posts
        yp = -HALF + HALF * (5.6 / TTOP)
        P.box(-TX, yp - 0.15, 5.5, TX, yp + 0.15, 5.8)
    else:
        # top lateral bracing: an X between the cross beams of this panel and the next ones' (at the cell edges)
        P.beam((-TX, -HALF, TTOP + 0.05), (TX, HALF, TTOP + 0.05), 0.12, 0.12, ref=(0.0, 0.0, 1.0))
        P.beam((TX, -HALF, TTOP + 0.05), (-TX, HALF, TTOP + 0.05), 0.12, 0.12, ref=(0.0, 0.0, 1.0))
    return P


objs = []
if SLUG == "road-bridge-truss":
    objs.append(truss("TrussPanel", False).finish((0.0, 0.0, 0.0), dict(bridge="truss_panel")))
    objs.append(truss("TrussEnd", True).finish((0.0, -5.0, 0.0), dict(bridge="truss_end")))
elif SLUG == "road-bridge-suspension":
    x = 0.0

    def place(P, props, gap=11.0):
        global x
        ob = P.finish((x, 0.0, 0.0), props)
        x += gap
        return ob

    P = Part("TowerFooting", "concrete")
    P.box(-4.8, -1.6, 0.0, 4.8, 1.6, 1.0)
    objs.append(place(P, dict(bridge="tower_footing", height=1.0)))
    P = Part("TowerLeg", "concrete")
    P.mirror_box(LEG[0], -0.6, 0.0, LEG[1], 0.6, 1.0)
    objs.append(place(P, dict(bridge="tower_leg", height=1.0)))
    P = Part("TowerDeckBeam", "concrete")
    P.box(-LEG[1], -0.8, -1.9, LEG[1], 0.8, BEAM)                                  # carries the deck and the girders
    objs.append(place(P, dict(bridge="tower_deck_beam")))
    P = Part("TowerStrut", "concrete")
    P.box(-LEG[0], -0.45, 0.0, LEG[0], 0.45, 1.0)
    objs.append(place(P, dict(bridge="tower_strut", height=1.0)))
    P = Part("TowerTop", "concrete")
    P.box(-LEG[1], -0.7, 0.0, LEG[1], 0.7, 1.5)                                    # top beam
    for sx in (-1, 1):
        a, b = sorted((sx * LEG[0], sx * LEG[1]))
        # the leg cap: a low pyramid over the leg
        P.hexa([(a, -0.6, 1.5), (b, -0.6, 1.5), (b, 0.6, 1.5), (a, 0.6, 1.5),
                ((a + b) / 2 - 0.1, -0.1, 2.6), ((a + b) / 2 + 0.1, -0.1, 2.6), ((a + b) / 2 + 0.1, 0.1, 2.6), ((a + b) / 2 - 0.1, 0.1, 2.6)])
    objs.append(place(P, dict(bridge="tower_top", height=1.5, cable=2.1)))
    S = Part("TowerSaddles", "cable_steel")
    for sx in (-1, 1):
        S.box(sx * CABLE_X - 0.35, -1.0, 1.5, sx * CABLE_X + 0.35, 1.0, 1.9)
    objs.append(S.finish((x - 11.0, 0.0, 0.0), dict(bridge="tower_saddles")))
    P = Part("DeckGirder", "girder_steel")
    P.mirror_box(2.5, -HALF, -1.0, 3.3, HALF, 0.1)
    objs.append(place(P, dict(bridge="deck_girder")))
    P = Part("CableUnit", "cable_steel")
    P.cylinder(0.22, 0.0, 1.0, 10)
    objs.append(place(P, dict(bridge="cable_unit", height=1.0), gap=3.0))
    P = Part("Hanger", "cable_steel")
    P.cylinder(0.05, 0.0, 1.0, 6)
    objs.append(place(P, dict(bridge="hanger", height=1.0), gap=7.0))
    P = Part("Anchorage", "concrete")
    for sx in (-1, 1):
        a, b = sorted((sx * 2.6, sx * 4.4))
        P.hexa([(a, -2.2, 0.0), (b, -2.2, 0.0), (b, 2.2, 0.0), (a, 2.2, 0.0),
                (a + 0.2, -1.8, 2.4), (b - 0.2, -1.8, 2.4), (b - 0.2, 1.8, 2.4), (a + 0.2, 1.8, 2.4)])
    objs.append(place(P, dict(bridge="anchorage", cable=2.0)))

bpy.context.view_layer.update()
tris = 0
for ob in objs:
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    tris += n
    print("OBJ", ob.name, tuple(round(v, 3) for v in ob.dimensions), "TRIS", n)
print("TRIS", tris)

ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
bpy.ops.export_scene.gltf(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True,
                          export_extras=True)
print("WROTE", ROOT)
