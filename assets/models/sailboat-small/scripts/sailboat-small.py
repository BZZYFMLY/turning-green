"""
Waterside decor kit (plans/done/map-water-decor-plan.md M7-M11): the jetty, the boats and the lighthouse. This one file
builds every model; only the SLUG line differs between the copies in assets/models/<slug>/scripts/<slug>.py:
    jetty        M7  a 15 m long, 2 m wide timber jetty from the shore (-Y) into the water: the first 3 m on the
                     ground, the rest on piles, the deck 0.6 m above the water (z 0.22); a 4 m rowboat moored at its
                     end. Footprint 15 x 5 m.
    boat-small   M8  a 6 m motor fishing boat: cabin, mast, net. Waterline z 0, bow +Y.
    sailboat     M9  a 10 m sailboat: white hull, one mast, mainsail and jib up. Waterline z 0, bow +Y.
    sailboat-small   a 4.6 m sailing dinghy: open hull, centreboard, tiller, mainsail and jib. Waterline z 0, bow +Y.
    passenger-ship   a 50 m passenger ship: three decks of saloons with windows all round, promenades with rails, a
                     sun deck with benches, the wheelhouse forward, a funnel (smoke marker Smoke_Funnel_1), life
                     rafts and lifeboats. Waterline z 0, bow +Y.
    river-boat       a 26 m river passenger boat: a saloon with big windows, an open upper deck under an awning,
                     the wheelhouse forward, a small exhaust stack (smoke marker Smoke_Exhaust). Waterline z 0, bow +Y.
    fishing-barge    a 12 m fishing barge (a small trawler): wheelhouse forward, outrigger booms, an A-frame and a
                     net drum aft, crates and buoys. Waterline z 0, bow +Y.
    cargo-ship   M10 a 90 m container ship: hull, bridge house and funnel aft, coloured container rows; the funnel
                     has a smoke marker Smoke_Funnel_1 (spec/environment.md). Waterline z 0, bow +Y.
    lighthouse   M11 a 25 m red-and-white lighthouse on a rocky base (10 x 10 m, the rim in the terrain colour), with
                     a glazed lamp room, a gallery and a keeper's hut; the light is its own object, Beacon_Light.

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py
Outputs (model folder = parent of this script's folder):
    assets/models/<slug>/<slug>.blend
    assets/models/<slug>/<slug>.glb

Conventions (6.1 K1-K5, K6 for the jetty and the lighthouse): 1 BU = 1 m, Z up, centre on the origin. The jetty and
the lighthouse stand on ground at z 0.3 (the rim of the map elements); the water of the jetty is at z 0.22. The boats
float with their waterline at z 0. One material, double sided (open hulls, sails): face-corner colours (glTF
COLOR_0), flat low-poly. Seeded: reproducible.
"""
import math
import random
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

SLUG = "sailboat-small"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green-bf/assets/models") / SLUG

GROUND = 0.3
WATER = 0.22


def lin(r, g, b):
    f = lambda u: u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), 1.0)


C = {k: lin(*v) for k, v in {
    "terrain": (0x7f / 255, 0xa3 / 255, 0x5a / 255),
    "plank": (0.56, 0.42, 0.28), "plank_dark": (0.46, 0.34, 0.22), "pile": (0.30, 0.23, 0.16), "rope": (0.75, 0.68, 0.50),
    "hull_blue": (0.18, 0.32, 0.52), "hull_red": (0.62, 0.16, 0.12), "hull_white": (0.92, 0.92, 0.90),
    "hull_dark": (0.16, 0.17, 0.19), "antifoul": (0.48, 0.14, 0.12), "deck": (0.66, 0.56, 0.40),
    "cabin": (0.90, 0.88, 0.82), "window": (0.16, 0.24, 0.30), "mast": (0.80, 0.80, 0.78), "net": (0.30, 0.42, 0.30),
    "sail": (0.97, 0.96, 0.92), "metal": (0.45, 0.46, 0.48),
    "funnel": (0.85, 0.65, 0.12), "funnel_top": (0.12, 0.12, 0.13), "ship_deck": (0.42, 0.40, 0.36),
    "c_red": (0.70, 0.18, 0.14), "c_blue": (0.16, 0.34, 0.62), "c_green": (0.20, 0.48, 0.30), "c_orange": (0.88, 0.48, 0.12),
    "c_grey": (0.60, 0.62, 0.64), "c_yellow": (0.88, 0.74, 0.18),
    "tower_white": (0.94, 0.94, 0.92), "tower_red": (0.74, 0.14, 0.12), "glass": (0.55, 0.72, 0.80),
    "rock": (0.48, 0.46, 0.43), "rock_dark": (0.36, 0.35, 0.33), "roof": (0.42, 0.20, 0.16), "beacon": (1.0, 0.86, 0.40),
}.items()}


class Mesh:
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

    def box(self, centre, size, colour, rot=0.0):
        before = set(self.bm.faces)
        m = Matrix.Translation(centre) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Diagonal(Vector((*size, 1.0)))
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        self.paint_new(before, lambda f: colour)

    def cone(self, p0, p1, r0, r1, seg, colour, cap=True):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        m = Matrix.Translation((p0 + p1) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=cap, cap_tris=True, segments=seg, radius1=r0, radius2=r1, depth=d.length, matrix=m)
        self.paint_new(before, lambda f: colour)

    def stone(self, centre, radii, colour, rng, u=7, v=5, jitter=0.15):
        before = set(self.bm.faces)
        m = Matrix.Translation(centre) @ Matrix.Rotation(rng.uniform(0, math.pi), 4, "Z") @ Matrix.Diagonal(Vector((*radii, 1.0)))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1.0, matrix=m)
        for vert in res["verts"]:
            vert.co += Vector((rng.uniform(-1, 1) * radii[0], rng.uniform(-1, 1) * radii[1], rng.uniform(-0.5, 1) * radii[2])) * jitter
        self.paint_new(before, lambda f: colour)

    def tri(self, a, b, c, colour):
        before = set(self.bm.faces)
        self.bm.faces.new([self.bm.verts.new(p) for p in (a, b, c)])
        self.paint_new(before, lambda f: colour)

    def hull(self, length, beam, draft, freeboard, colour, bottom, deck=None, n=9, y0=0.0, z0=0.0, sheer=0.25,
             transom=0.7, stripe=None, boot=0.12, bulwark=0.0, bulwark_colour=None, full=0.8):
        """A boat hull from cross-sections along Y (stern -Y to bow +Y). Each side has rows at the gunwale, the top of
        the boot stripe (z0 + boot), the waterline (z0), the chine and the keel, so the colours follow the rows: the
        topsides, the stripe (if given), the bottom under the water. The deck closes the top at the sheer line; a
        bulwark (a thin wall of the given height) may stand on its rim. full: the bow's fullness (1 blunt, 0.5 fine).
        Returns the sections (lists of verts) and the deck outline (points, stern to bow on port, then back)."""
        before = set(self.bm.faces)
        secs = []
        for k in range(n + 1):
            t = k / n
            y = y0 - length / 2 + length * t
            w = beam / 2 * (transom + (1 - transom) * math.sin(math.pi * min(1.0, t / 0.55) / 2)) if t <= 0.55 \
                else beam / 2 * math.cos(math.pi / 2 * (t - 0.55) / 0.45) ** full
            w = max(w, 0.03)
            zg = z0 + freeboard + sheer * t * t
            zk = z0 - draft * (0.6 + 0.4 * math.sin(math.pi * min(1.0, t * 1.2)))
            if t > 0.9:
                zk = zk + (z0 - zk) * (t - 0.9) / 0.1 * 0.8   # the stem rises at the bow
            zc = z0 - draft * 0.4
            side = [(w, zg), (w * 0.98, z0 + boot), (w * 0.95, z0), (w * 0.78, zc)]
            pts = [(-x, y, z) for x, z in side] + [(0, y, zk)] + [(x, y, z) for x, z in side[::-1]]
            secs.append([self.bm.verts.new(p) for p in pts])
        rows = len(secs[0]) - 1
        band = {}
        for a, b in zip(secs, secs[1:]):
            for i in range(rows):
                f = self.bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
                band[f] = min(i, rows - 1 - i)          # 0 topsides, 1 stripe, 2+ under the water
        tr = self.bm.faces.new(secs[0][::-1])           # the transom
        top = [s_[0] for s_ in secs] + [s_[-1] for s_ in secs][::-1]
        deckf = self.bm.faces.new(top)                  # the deck at the sheer line
        res = bmesh.ops.triangulate(self.bm, faces=[tr, deckf], quad_method="BEAUTY", ngon_method="BEAUTY")
        decks = set(f for f in res["faces"] if all(v in top for v in f.verts))
        def paint(f):
            if f in decks:
                return deck or colour
            k = band.get(f)
            if k is None:                               # the transom: like the side at its height
                return bottom if f.calc_center_median().z < z0 else colour
            return colour if k == 0 else (stripe or colour) if k == 1 else bottom
        self.paint_new(before, paint)
        outline = [tuple(v.co) for v in top]
        if bulwark > 0:   # one wall a side, stern to bow (they meet at the stem)
            half = len(secs)
            self.wall(outline[:half], bulwark, 0.07, bulwark_colour or colour, closed=False)
            self.wall(outline[half:], bulwark, 0.07, bulwark_colour or colour, closed=False)
        return secs, outline

    def wall(self, pts, h, t, colour, closed=True):
        """A thin wall h high on a line of points (x, y, z), t thick, leaning in towards the middle (x 0)."""
        before = set(self.bm.faces)
        ring = []
        for x, y, z in pts:
            ix = -math.copysign(t, x) if abs(x) > t else -x * 0.5   # (at the stem: half way to the middle)
            ring.append([self.bm.verts.new(p) for p in ((x, y, z - 0.02), (x, y, z + h), (x + ix, y, z + h), (x + ix, y, z - 0.02))])
        m = len(ring) if closed else len(ring) - 1
        for k in range(m):
            a, b = ring[k], ring[(k + 1) % len(ring)]
            for i in range(4):
                try:
                    self.bm.faces.new((a[i], b[i], b[(i + 1) % 4], a[(i + 1) % 4]))
                except ValueError:
                    pass
        self.paint_new(before, lambda f: colour)

    def rail(self, pts, h, colour, every=1, r=0.025):
        """A railing on a line of points: posts every `every`-th point and a top rail."""
        seen = set()
        for k, (x, y, z) in enumerate(pts):
            key = (round(x, 2), round(y, 2), round(z, 2))
            if k % every == 0 and key not in seen:   # (a closed loop: the first post once)
                seen.add(key)
                self.cone((x, y, z - 0.02), (x, y, z + h), r, r, 4, colour)
        for (x0, y0, z0), (x1, y1, z1) in zip(pts, pts[1:]):
            self.cone((x0, y0, z0 + h - 0.03), (x1, y1, z1 + h - 0.03), r, r, 4, colour, cap=False)

    def windows(self, centre, size, n, colour, frame, axis="x", gap=0.12):
        """A row of n windows on a wall: dark panes just proud of it, along x (a wall facing ±Y) or y (facing ±X)."""
        cx, cy, cz = centre
        w, d, h = size
        for k in range(n):
            off = (k - (n - 1) / 2) * (w / n if axis == "x" else d / n)
            if axis == "x":
                self.box((cx + off, cy, cz), (w / n - gap, d, h), colour)
            else:
                self.box((cx, cy + off, cz), (w, d / n - gap, h), colour)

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
_bsdf.inputs["Roughness"].default_value = 0.85
MAT.use_backface_culling = False   # glTF doubleSided: sails, open hull sides
MAT.diffuse_color = (0.6, 0.6, 0.6, 1.0)

REPORT = []
OBJS = []


def emit(mesh, name, parent=None):
    bmesh.ops.triangulate(mesh.bm, faces=[f for f in mesh.bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(mesh.bm, faces=list(mesh.bm.faces))
    uv = mesh.bm.loops.layers.uv.new("UVMap")
    mesh.bm.normal_update()
    for f in mesh.bm.faces:
        ax = max(range(3), key=lambda i: abs(f.normal[i]))
        a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co[a] / 8.0, lp.vert.co[b] / 8.0)
    me = bpy.data.meshes.new(name)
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
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    ob["decor"] = SLUG
    OBJS.append(ob)
    REPORT.append((name, tris))
    return ob


# ----------------------------------------------------------------------------- M7 jetty
def jetty():
    rng = random.Random(707)
    m = Mesh()
    X0, X1 = -2.2, -0.2              # the deck: 2 m wide, on the -X side of the 5 m footprint (the boat on the +X side)
    DECK = WATER + 0.6               # over the water
    LAND_END = -7.5 + 3.0            # the first 3 m on the ground
    # planks across the deck, every 0.5 m; on the land they step down to the ground level
    y = -7.5
    k = 0
    while y < 7.5 - 0.01:
        yc = y + 0.25
        z = DECK if yc > LAND_END else GROUND + 0.12 + (DECK - GROUND - 0.12) * max(0.0, (yc + 7.5) / 3.0)
        m.box(((X0 + X1) / 2, yc, z - 0.04), (2.0, 0.46, 0.08), C["plank" if k % 2 else "plank_dark"])
        y += 0.5
        k += 1
    # two stringers under the planks, from the ground up to the deck and along it
    for xs in (X0 + 0.25, X1 - 0.25):
        m.cone((xs, -7.5, GROUND), (xs, LAND_END, DECK - 0.14), 0.1, 0.1, 4, C["pile"])
        m.box((xs, (LAND_END + 7.5) / 2, DECK - 0.14), (0.16, 7.5 - LAND_END + 0.2, 0.16), C["pile"])
    # piles in pairs, down under the water to the bed; a cross brace
    for yp in (LAND_END + 0.5, -1.0, 2.0, 5.0, 7.2):
        for xs in (X0 + 0.1, X1 - 0.1):
            m.cone((xs, yp, WATER - 1.4), (xs, yp, DECK + 0.25), 0.11, 0.1, 6, C["pile"])
        m.cone((X0 + 0.1, yp, WATER + 0.05), (X1 - 0.1, yp, DECK - 0.2), 0.05, 0.05, 4, C["pile"])
    # bollards and the mooring line to the boat
    m.cone((X1 - 0.15, 6.0, DECK), (X1 - 0.15, 6.0, DECK + 0.35), 0.09, 0.08, 6, C["pile"])
    m.cone((X1 - 0.15, 6.0, DECK + 0.25), (1.0, 5.4, WATER + 0.45), 0.02, 0.02, 3, C["rope"], cap=False)
    # the rowboat alongside, its waterline on the water
    b = Mesh()
    b.hull(4.0, 1.4, 0.22, 0.45, C["hull_blue"], C["hull_dark"], deck=C["plank_dark"], n=6, y0=4.6, z0=WATER, sheer=0.12, transom=0.6)
    for ty in (-0.6, 0.6):
        b.box((0, 4.6 + ty, WATER + 0.32), (1.2, 0.22, 0.05), C["plank"])
    for s in (-1, 1):
        b.cone((s * 0.5, 4.2, WATER + 0.47), (s * 0.45, 5.8, WATER + 0.42), 0.03, 0.03, 4, C["plank_dark"])
    bmesh.ops.translate(b.bm, verts=b.bm.verts, vec=Vector((1.1, 0, 0)))
    # one object: append the boat's faces
    tmp = bpy.data.meshes.new("tmp")
    b.bm.to_mesh(tmp)
    b.bm.free()
    m.bm.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)
    emit(m, "Jetty_LOD0")


def jetty_lod1():
    """The far step: the deck as two slabs (the ramp on the land and the deck on piles), four piles, the boat."""
    m = Mesh()
    DECK, LAND_END = WATER + 0.6, -7.5 + 3.0
    m.box((-1.2, (LAND_END - 7.5) / 2, (GROUND + DECK) / 2 - 0.05), (1.94, 3.1, DECK - GROUND + 0.1), C["plank_dark"])
    m.box((-1.2, (LAND_END + 7.5) / 2, DECK - 0.05), (2.0, 7.5 - LAND_END, 0.14), C["plank"])
    for yp in (-1.0, 7.2):
        for xs in (-2.1, -0.3):
            m.cone((xs, yp, WATER - 1.4), (xs, yp, DECK - 0.03), 0.12, 0.12, 4, C["pile"])
    old = set(m.bm.verts)
    m.hull(4.0, 1.4, 0.22, 0.45, C["hull_blue"], C["hull_dark"], deck=C["plank_dark"], n=3, y0=4.6, z0=WATER, sheer=0.12, transom=0.6)
    bmesh.ops.translate(m.bm, verts=[v for v in m.bm.verts if v not in old], vec=Vector((1.1, 0, 0)))
    m.cone((-0.3, 6.0, DECK - 0.05), (1.0, 5.4, WATER + 0.45), 0.03, 0.03, 3, C["rope"], cap=False)   # the mooring line
    emit(m, "Jetty_LOD1")


# ----------------------------------------------------------------------------- boat parts
def sail(m, tack, head, clew, camber, colour, nu=4, nv=4):
    """A cambered sail: rows from the luff (tack -> head) to the leech (clew -> head), bellied out along +X by camber
    (most in the middle of the foot, none at the luff and the leech); the top row closes in a fan at the head."""
    tack, head, clew = Vector(tack), Vector(head), Vector(clew)
    before = set(m.bm.faces)
    grid = []
    for r in range(nv):
        t = r / nv
        L, R = tack.lerp(head, t), clew.lerp(head, t)
        row = []
        for c in range(nu + 1):
            u = c / nu
            p = L.lerp(R, u) + Vector((camber * math.sin(math.pi * u) * (1 - t) ** 0.7, 0, 0))
            row.append(m.bm.verts.new(p))
        grid.append(row)
    apex = m.bm.verts.new(head)
    for a_, b_ in zip(grid, grid[1:]):
        for c in range(nu):
            m.bm.faces.new((a_[c], a_[c + 1], b_[c + 1], b_[c]))
    for c in range(nu):
        m.bm.faces.new((grid[-1][c], grid[-1][c + 1], apex))
    m.paint_new(before, lambda f: colour)


def ring(m, centre, axis, r, w, colour, seg=10):
    """A ring (a wheel, a life ring) as an open band, its axis along "x" or "y"."""
    cx, cy, cz = centre
    d = Vector((w / 2, 0, 0)) if axis == "x" else Vector((0, w / 2, 0))
    m.cone(Vector(centre) - d, Vector(centre) + d, r, r, seg, colour, cap=False)
    m.cone(Vector(centre) - d, Vector(centre) + d, r * 0.62, r * 0.62, seg, colour, cap=False)


def ball(m, centre, r, colour, seg=6):
    """A buoy / a float: a low-poly bicone."""
    x, y, z = centre
    m.cone((x, y, z - r), (x, y, z), 0.0, r, seg, colour, cap=False)
    m.cone((x, y, z), (x, y, z + r), r, 0.0, seg, colour, cap=False)


def outline_pts(outline, every):
    """Every n-th point of a deck outline, the bow tip always in."""
    pts = outline[::every]
    return pts


# ----------------------------------------------------------------------------- M8 small fishing boat
def boat_small():
    m = Mesh()
    D = 0.9
    secs, outline = m.hull(6.0, 2.2, 0.6, D, C["hull_red"], C["antifoul"], deck=C["deck"], n=10, sheer=0.3,
                           stripe=C["hull_white"], boot=0.14, bulwark=0.3, bulwark_colour=C["hull_red"])
    # the wheelhouse: walls, windows on every side, a roof with an overhang, a door at the back
    m.box((0, -1.0, D + 0.75), (1.5, 1.6, 1.5), C["cabin"])
    m.windows((0, -0.19, D + 1.15), (1.3, 0.04, 0.45), 3, C["window"], None, axis="x")          # front
    for sx in (-1, 1):
        m.windows((sx * 0.76, -1.0, D + 1.15), (0.04, 1.3, 0.45), 2, C["window"], None, axis="y")
        m.box((sx * 0.8, -0.45, D + 1.35), (0.06, 0.1, 0.1), C["c_green" if sx > 0 else "c_red"])   # nav lights
    m.box((0.35, -1.81, D + 0.6), (0.6, 0.04, 1.1), C["plank_dark"])                            # the door
    m.box((0, -0.95, D + 1.56), (1.75, 1.95, 0.12), C["hull_red"])                               # the roof
    ring(m, (-0.4, -1.83, D + 0.9), "y", 0.22, 0.06, C["c_orange"])                              # a life ring
    m.cone((-0.55, -1.7, D + 1.0), (-0.55, -1.7, D + 2.1), 0.06, 0.05, 6, C["funnel_top"])      # the exhaust
    # the mast: a crossbar with a lamp, a radar, an aerial; the derrick and its line
    m.cone((0, 0.9, D), (0, 0.9, D + 4.2), 0.07, 0.05, 6, C["mast"])
    m.cone((-0.5, 0.9, D + 3.3), (0.5, 0.9, D + 3.3), 0.03, 0.03, 4, C["mast"])
    m.box((0, 0.9, D + 4.25), (0.12, 0.12, 0.14), C["beacon"])
    m.box((0, -0.95, D + 1.75), (0.7, 0.12, 0.08), C["hull_white"])                               # the radar bar
    m.cone((0, -0.95, D + 1.62), (0, -0.95, D + 1.75), 0.05, 0.05, 4, C["metal"])
    m.cone((0.6, -1.5, D + 1.6), (0.6, -1.5, D + 2.8), 0.015, 0.008, 3, C["metal"])
    m.cone((0, 0.9, D + 2.6), (0, 2.6, D + 0.9), 0.04, 0.03, 4, C["mast"])
    m.cone((0, 2.6, D + 0.9), (0, 2.3, D + 0.4), 0.02, 0.02, 3, C["rope"], cap=False)
    # the catch: the heaped net with its floats, fish crates, buoys
    m.box((0, 1.6, D + 0.25), (1.2, 1.0, 0.5), C["net"])
    for k in range(4):
        ball(m, (-0.45 + 0.3 * k, 1.6 + (0.3 if k % 2 else -0.3), D + 0.5), 0.09, C["c_yellow"], seg=5)
    for k in range(3):
        m.box((0.55, -2.25, D + 0.13 + 0.25 * k), (0.5, 0.35, 0.27), C["c_blue"])   # (stacked, a little overlap)
    for sx in (-1, 1):
        ball(m, (sx * 0.6, -2.4, D + 0.2), 0.17, C["c_orange"])
    # fenders on the side, the anchor at the bow
    for sx in (-1, 1):
        for y in (-1.2, 0.4):
            m.cone((sx * 1.08, y, D + 0.1), (sx * 1.1, y, D - 0.45), 0.1, 0.1, 6, C["hull_white"])
    m.box((0.2, 2.75, D + 0.3), (0.12, 0.25, 0.3), C["metal"])
    emit(m, "BoatSmall")


# ----------------------------------------------------------------------------- M9 sailboat
def sailboat():
    m = Mesh()
    D = 1.0
    secs, outline = m.hull(10.0, 3.2, 0.7, D, C["hull_white"], C["hull_blue"], deck=C["deck"], n=12, sheer=0.3,
                           transom=0.75, stripe=C["hull_blue"], boot=0.1, full=0.7)
    # the cabin top with portholes and a hatch; the cockpit seats and the wheel
    m.box((0, -0.6, D + 0.35), (2.0, 3.2, 0.7), C["hull_white"])
    for sx in (-1, 1):
        m.windows((sx * 1.01, -0.6, D + 0.45), (0.04, 2.6, 0.16), 4, C["window"], None, axis="y", gap=0.35)
    m.box((0, 0.6, D + 0.72), (0.7, 0.6, 0.08), C["deck"])
    for sx in (-1, 1):
        m.box((sx * 0.85, -3.2, D + 0.2), (0.45, 2.0, 0.4), C["deck"])
    m.cone((0, -4.12, D), (0, -4.12, D + 0.9), 0.05, 0.05, 4, C["metal"])
    ring(m, (0, -4.12, D + 0.9), "y", 0.45, 0.04, C["metal"], seg=10)
    m.cone((-0.47, -4.12, D + 0.9), (0.47, -4.12, D + 0.9), 0.02, 0.02, 3, C["metal"])   # the spokes
    m.cone((0, -4.12, D + 0.43), (0, -4.12, D + 1.37), 0.02, 0.02, 3, C["metal"])
    # the rig: mast with spreaders, shrouds, forestay and backstay, the boom
    MAST = (0, 0.8)
    m.cone((0, 0.8, D - 0.1), (0, 0.8, D + 12.5), 0.09, 0.06, 6, C["mast"])   # (stepped through the cabin top)
    m.cone((-0.9, 0.8, D + 7.0), (0.9, 0.8, D + 7.0), 0.03, 0.03, 4, C["mast"])
    for sx in (-1, 1):
        m.cone((sx * 1.45, 0.6, D + 0.15), (sx * 0.88, 0.8, D + 7.0), 0.012, 0.012, 3, C["metal"], cap=False)
        m.cone((sx * 0.88, 0.8, D + 7.0), (sx * 0.05, 0.8, D + 12.0), 0.012, 0.012, 3, C["metal"], cap=False)
    m.cone((0, 4.9, D + 0.3), (0, 0.8, D + 12.4), 0.015, 0.015, 3, C["metal"], cap=False)
    m.cone((0, -4.95, D + 0.2), (0, 0.8, D + 12.4), 0.012, 0.012, 3, C["metal"], cap=False)
    m.cone((0, 0.8, D + 1.4), (0, -3.6, D + 1.4), 0.05, 0.05, 4, C["mast"])
    # the sails, bellied out to leeward
    sail(m, (0.02, 0.75, D + 1.5), (0.02, 0.75, D + 12.2), (0.02, -3.5, D + 1.5), 0.45, C["sail"])
    sail(m, (0.0, 4.5, D + 0.25), (0.0, 0.82, D + 11.0), (0.0, 0.0, D + 1.2), 0.4, C["sail"], nu=3, nv=4)
    # the guard rails: stanchions and a lifeline round the deck, the bow pulpit
    m.rail(outline_pts(outline[1:-1], 2), 0.6, C["metal"], every=1, r=0.018)
    # under the water: the keel fin with its bulb, the rudder
    m.box((0, 0.3, -1.4), (0.18, 1.6, 1.6), C["hull_blue"])
    m.cone((0, -0.4, -2.2), (0, 1.3, -2.2), 0.18, 0.12, 6, C["hull_dark"])
    m.box((0, -4.4, -0.7), (0.1, 0.6, 0.9), C["hull_blue"])
    emit(m, "Sailboat")


# ----------------------------------------------------------------------------- small sailboat (a dinghy)
def sailboat_small():
    m = Mesh()
    D = 0.55
    secs, outline = m.hull(4.6, 1.7, 0.25, D, C["c_red"], C["hull_white"], deck=C["plank"], n=8, sheer=0.12,
                           transom=0.72, stripe=C["hull_white"], boot=0.06, bulwark=0.18, bulwark_colour=C["c_red"], full=0.75)
    # thwarts, the centreboard case, the tiller and rudder
    for y in (-0.3, 0.6):
        m.box((0, y, D + 0.12), (1.5, 0.25, 0.05), C["plank"])
    m.box((0, 0.2, D + 0.1), (0.08, 0.9, 0.25), C["plank_dark"])
    m.box((0, 0.2, -0.55), (0.04, 0.7, 1.1), C["hull_white"])                          # the centreboard
    m.box((0, -2.35, 0.15), (0.04, 0.3, 1.4), C["hull_white"])                         # the rudder, up to the tiller
    m.cone((0, -2.35, D + 0.25), (0, -1.4, D + 0.3), 0.025, 0.02, 4, C["plank_dark"])  # the tiller
    # the mast, the boom, the forestay; a mainsail and a jib
    m.cone((0, 0.9, D), (0, 0.9, D + 6.0), 0.05, 0.035, 6, C["mast"])
    m.cone((0, 0.9, D + 0.9), (0, -1.6, D + 0.9), 0.03, 0.03, 4, C["mast"])
    m.cone((0, 2.25, D + 0.05), (0, 0.9, D + 5.6), 0.008, 0.008, 3, C["metal"], cap=False)
    for sx in (-1, 1):
        m.cone((sx * 0.72, 0.8, D + 0.1), (0, 0.9, D + 5.0), 0.008, 0.008, 3, C["metal"], cap=False)
    sail(m, (0.01, 0.87, D + 0.95), (0.01, 0.87, D + 5.9), (0.01, -1.55, D + 0.95), 0.3, C["sail"])
    sail(m, (0.0, 2.1, D + 0.2), (0.0, 0.92, D + 4.6), (0.0, 0.6, D + 0.7), 0.2, C["sail"], nu=3, nv=3)
    emit(m, "SailboatSmall")


# ----------------------------------------------------------------------------- fishing barge (a small trawler)
def fishing_barge():
    m = Mesh()
    D = 1.3
    secs, outline = m.hull(12.0, 4.0, 1.3, D, C["hull_blue"], C["antifoul"], deck=C["plank"], n=12, sheer=0.6,
                           transom=0.8, stripe=C["hull_white"], boot=0.18, bulwark=0.55, bulwark_colour=C["hull_blue"], full=0.9)
    # the wheelhouse forward, on a deckhouse: windows round, a roof with its mast, the lights
    m.box((0, 2.0, D + 0.6), (2.6, 2.6, 1.2), C["cabin"])
    m.box((0, 2.2, D + 1.75), (2.0, 1.8, 1.1), C["cabin"])
    m.windows((0, 3.11, D + 1.95), (1.8, 0.04, 0.5), 4, C["window"], None, axis="x")
    for sx in (-1, 1):
        m.windows((sx * 1.01, 2.2, D + 1.95), (0.04, 1.6, 0.5), 2, C["window"], None, axis="y")
        m.windows((sx * 1.31, 2.0, D + 0.75), (0.04, 2.2, 0.3), 3, C["window"], None, axis="y", gap=0.4)
    m.box((0, 2.2, D + 2.36), (2.3, 2.1, 0.12), C["hull_blue"])
    m.box((0.5, 0.69, D + 0.55), (0.6, 0.04, 1.05), C["plank_dark"])                    # the door aft
    ring(m, (-0.6, 0.67, D + 0.8), "y", 0.25, 0.07, C["c_orange"])
    m.cone((0, 2.4, D + 2.4), (0, 2.4, D + 6.5), 0.09, 0.06, 6, C["mast"])              # the mast
    m.cone((-0.6, 2.4, D + 5.5), (0.6, 2.4, D + 5.5), 0.03, 0.03, 4, C["mast"])
    m.box((0, 2.4, D + 6.55), (0.14, 0.14, 0.16), C["beacon"])
    m.box((0, 2.2, D + 2.6), (0.9, 0.14, 0.1), C["hull_white"])                           # the radar
    m.cone((0, 2.2, D + 2.42), (0, 2.2, D + 2.6), 0.06, 0.06, 4, C["metal"])
    m.cone((0.8, 1.6, D + 1.05), (0.8, 1.6, D + 3.6), 0.11, 0.1, 6, C["funnel_top"])    # the exhaust stack
    # the outrigger booms from the mast, out to both sides, with their lines
    for sx in (-1, 1):
        tip = (sx * 4.2, 1.6, D + 3.2)
        m.cone((0, 2.4, D + 2.8), tip, 0.07, 0.04, 4, C["mast"])
        m.cone(tip, (sx * 4.0, 1.2, 0.3), 0.015, 0.015, 3, C["rope"], cap=False)
    # aft: the A-frame gantry over the stern, the net drum, the trawl doors on the bulwark
    for sx in (-1, 1):
        m.cone((sx * 1.5, -5.4, D + 0.0), (sx * 0.5, -5.6, D + 3.4), 0.09, 0.08, 4, C["c_orange"])
    m.cone((-0.6, -5.6, D + 3.35), (0.6, -5.6, D + 3.35), 0.1, 0.1, 4, C["c_orange"])
    m.cone((-1.1, -3.6, D + 0.75), (1.1, -3.6, D + 0.75), 0.55, 0.55, 10, C["net"])     # the net drum
    for sx in (-1, 1):
        m.box((sx * 1.15, -3.6, D + 0.4), (0.1, 0.4, 0.8), C["metal"])
        m.box((sx * 1.65, -4.4, D + 0.5), (0.12, 0.9, 1.3), C["metal"])                    # the trawl doors, on the bulwark
    m.cone((0, -5.6, D + 3.3), (0, -6.4, 0.2), 0.04, 0.04, 3, C["rope"], cap=False)       # the warp into the water
    # on deck: fish crates, buoys, a winch, the heaped net amidships
    for k in range(4):
        m.box((-1.0 + 0.55 * (k % 2), -1.4 - 0.45 * (k // 2), D + 0.13), (0.5, 0.4, 0.26), C["c_blue" if k % 3 else "c_red"])
    m.box((0.9, -1.6, D + 0.2), (0.9, 1.4, 0.4), C["net"])
    for k in range(5):
        ball(m, (0.6 + 0.15 * k, -1.2 - 0.18 * (k % 2), D + 0.45), 0.1, C["c_orange" if k % 2 else "c_yellow"], seg=5)
    m.cone((-0.5, -0.4, D + 0.35), (0.5, -0.4, D + 0.35), 0.25, 0.25, 8, C["metal"])     # the winch
    m.box((0, -0.4, D + 0.15), (1.2, 0.4, 0.3), C["metal"])
    # fenders, the anchor
    for sx in (-1, 1):
        for y in (-2.0, 0.0, 2.0):
            m.cone((sx * 1.98, y, D + 0.35), (sx * 2.0, y, D - 0.4), 0.13, 0.13, 6, C["hull_dark"])
    m.box((0.35, 5.55, D + 0.55), (0.16, 0.3, 0.4), C["metal"])
    emit(m, "FishingBarge")


# ----------------------------------------------------------------------------- passenger ship
def passenger_ship():
    m = Mesh()
    L, B, DRAFT, FB = 50.0, 9.0, 1.8, 2.2
    secs, outline = m.hull(L, B, DRAFT, FB, C["hull_white"], C["hull_blue"], deck=C["ship_deck"], n=14, sheer=0.6,
                           transom=0.85, stripe=C["c_blue"], boot=0.5, full=0.7)
    # three decks of saloons, each a little shorter and set back: window bands all round, a door aft
    decks = [(L * 0.78, B - 0.6, 2.6, -1.0), (L * 0.62, B - 1.2, 2.5, -2.5), (L * 0.36, B - 2.0, 2.4, -3.0)]
    z = FB
    for k, (l, w, h, y0) in enumerate(decks):
        m.box((0, y0, z + h / 2), (w, l, h), C["cabin"] if k % 2 == 0 else C["hull_white"])
        for sx in (-1, 1):
            m.windows((sx * (w / 2 + 0.01), y0, z + h * 0.58), (0.05, l * 0.92, h * 0.42), max(4, int(l / 2.4)), C["window"], None,
                      axis="y", gap=0.35)
        m.windows((0, y0 + l / 2 + 0.01, z + h * 0.58), (w * 0.85, 0.05, h * 0.42), max(2, int(w / 1.6)), C["window"], None, axis="x")
        m.box((0, y0 - l / 2 - 0.01, z + 1.0), (1.2, 0.05, 1.9), C["plank_dark"])
        # the promenade around the deck's roof: a band, then the rail on top
        m.box((0, y0, z + h + 0.06), (w + 0.5, l + 0.5, 0.12), C["hull_white"])
        rl, rw = l / 2 + 0.2, w / 2 + 0.2
        corners = [(-rw, y0 - rl), (-rw, y0 + rl), (rw, y0 + rl), (rw, y0 - rl), (-rw, y0 - rl)]
        pts = []
        for (x0, y0_), (x1, y1_) in zip(corners, corners[1:]):
            n = max(1, int(math.hypot(x1 - x0, y1_ - y0_) / 3.0))
            pts += [(x0 + (x1 - x0) * q / n, y0_ + (y1_ - y0_) * q / n, z + h + 0.12) for q in range(n)]
        pts.append(pts[0])
        m.rail(pts, 1.0, C["hull_white"], every=1, r=0.035)
        z += h + 0.12   # the next deck stands on the promenade's band
    zt = z
    # the wheelhouse forward on the sun deck, its windows; the sun deck's benches; the funnel with its smoke
    yw = decks[2][3] + decks[2][0] / 2 - 2.2
    m.box((0, yw, zt + 1.2), (B - 3.0, 3.4, 2.4), C["hull_white"])
    m.windows((0, yw + 1.71, zt + 1.5), (B - 3.4, 0.05, 0.9), 5, C["window"], None, axis="x")
    for sx in (-1, 1):
        m.windows((sx * ((B - 3.0) / 2 + 0.01), yw, zt + 1.5), (0.05, 3.0, 0.9), 2, C["window"], None, axis="y")
        m.box((sx * ((B - 3.0) / 2 + 0.9), yw + 1.2, zt + 2.0), (1.8, 0.8, 0.12), C["hull_white"])   # bridge wings
    m.box((0, yw, zt + 2.46), (B - 2.6, 3.8, 0.14), C["c_blue"])
    m.cone((0, yw - 0.6, zt + 2.5), (0, yw - 0.6, zt + 5.5), 0.08, 0.05, 6, C["mast"])
    m.box((0, yw - 0.6, zt + 4.2), (1.6, 0.12, 0.1), C["hull_white"])
    m.box((0, yw - 0.6, zt + 5.55), (0.14, 0.14, 0.16), C["beacon"])
    for k in range(4):
        for sx in (-1, 1):
            m.box((sx * 1.6, decks[2][3] - 4.0 + 2.6 * k, zt + 0.25), (0.5, 1.8, 0.5), C["plank"])
    yf = decks[2][3] - decks[2][0] / 2 + 2.5
    m.cone((0, yf, zt - 0.1), (0, yf, zt + 3.4), 1.0, 0.85, 8, C["c_blue"])
    m.cone((0, yf, zt + 3.4), (0, yf, zt + 3.9), 0.85, 0.85, 8, C["funnel_top"])
    # life-raft canisters along the rails of the second deck, two lifeboats on the first deck's roof
    z2 = FB + decks[0][2] + 0.12
    for sx in (-1, 1):
        for k in range(5):
            y = decks[1][3] - 8.0 + 4.0 * k
            m.cone((sx * (decks[1][1] / 2 + 0.25), y - 0.6, z2 + 0.55), (sx * (decks[1][1] / 2 + 0.25), y + 0.6, z2 + 0.55), 0.3, 0.3, 6, C["hull_white"])
        lb = Mesh()
        lb.hull(5.0, 1.8, 0.4, 0.8, C["c_orange"], C["c_orange"], deck=C["c_orange"], n=5, sheer=0.1)
        bmesh.ops.translate(lb.bm, verts=lb.bm.verts, vec=Vector((sx * (decks[0][1] / 2 - 0.4), decks[0][3] - decks[0][0] / 2 + 4.5, z2 + 0.45)))
        tmp = bpy.data.meshes.new("tmp")
        lb.bm.to_mesh(tmp)
        lb.bm.free()
        m.bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    # the foredeck: a rail at the bow, the windlass, a flagstaff; a flagstaff at the stern; fenders
    bow = [p_ for p_ in outline if p_[1] > decks[0][3] + decks[0][0] / 2]
    port = [p_ for p_ in bow if p_[0] <= 0]
    star = [p_ for p_ in bow if p_[0] > 0]   # (stem first: outline runs back along starboard)
    m.rail(port + star[1:], 1.0, C["hull_white"], every=1, r=0.04)   # (one post at the stem)
    m.cone((-0.6, L / 2 - 4.0, FB + 0.4), (0.6, L / 2 - 4.0, FB + 0.4), 0.35, 0.35, 8, C["metal"])
    m.cone((0, L / 2 - 1.2, FB + 0.5), (0, L / 2 - 1.2, FB + 3.0), 0.04, 0.03, 4, C["mast"])
    m.box((0, L / 2 - 1.6, FB + 2.7), (0.04, 0.8, 0.5), C["c_red"])
    m.cone((0, -L / 2 + 0.8, FB), (0, -L / 2 + 0.8, FB + 3.0), 0.04, 0.03, 4, C["mast"])
    m.box((0, -L / 2 + 0.4, FB + 2.7), (0.04, 0.8, 0.5), C["c_red"])
    emit(m, "PassengerShip")
    e = bpy.data.objects.new("Smoke_Funnel_1", None)
    e.empty_display_type = "SPHERE"
    e.empty_display_size = 0.6
    e.location = (0.0, yf, zt + 3.9 + 0.2)
    e["emitter"] = "smoke"
    e["rate"] = 5.0
    e["radius"] = 0.7
    e["speed"] = 1.3
    e["life"] = 6.0
    e["grow"] = 3.0
    e["color"] = "#55555a"
    col.objects.link(e)
    OBJS.append(e)


# ----------------------------------------------------------------------------- river boat (a small passenger boat)
def river_boat():
    m = Mesh()
    L, B, DRAFT, FB = 26.0, 6.0, 0.9, 1.2
    secs, outline = m.hull(L, B, DRAFT, FB, C["hull_white"], C["hull_blue"], deck=C["plank"], n=12, sheer=0.35,
                           transom=0.9, stripe=C["c_green"], boot=0.3, full=0.75)
    # the saloon: big windows all round, doors aft, a white band, its roof is the open upper deck
    l, w, h, y0 = 17.0, B - 0.8, 2.3, -1.5
    m.box((0, y0, FB + h / 2), (w, l, h), C["cabin"])
    for sx in (-1, 1):
        m.windows((sx * (w / 2 + 0.01), y0, FB + h * 0.6), (0.05, l * 0.9, h * 0.5), 7, C["window"], None, axis="y", gap=0.25)
    m.windows((0, y0 + l / 2 + 0.01, FB + h * 0.6), (w * 0.8, 0.05, h * 0.5), 3, C["window"], None, axis="x")
    m.box((0, y0 - l / 2 - 0.01, FB + 1.0), (1.4, 0.05, 1.9), C["plank_dark"])
    zt = FB + h
    m.box((0, y0, zt + 0.06), (w + 0.3, l + 0.3, 0.12), C["c_green"])
    zt += 0.12
    # the upper deck: an awning on posts over its aft part, benches, the rail round it
    rl, rw = l / 2 + 0.1, w / 2 + 0.1
    corners = [(-rw, y0 - rl), (-rw, y0 + rl), (rw, y0 + rl), (rw, y0 - rl), (-rw, y0 - rl)]
    pts = []
    for (x0, y0_), (x1, y1_) in zip(corners, corners[1:]):
        n = max(1, int(math.hypot(x1 - x0, y1_ - y0_) / 2.5))
        pts += [(x0 + (x1 - x0) * q / n, y0_ + (y1_ - y0_) * q / n, zt) for q in range(n)]
    pts.append(pts[0])
    m.rail(pts, 1.0, C["hull_white"], every=1, r=0.03)
    ya0, ya1 = y0 - l / 2 + 0.6, y0 + 2.0
    for y in (ya0, (ya0 + ya1) / 2, ya1):
        for sx in (-1, 1):
            m.cone((sx * (w / 2 - 0.3), y, zt - 0.02), (sx * (w / 2 - 0.3), y, zt + 2.2), 0.05, 0.05, 4, C["metal"])
    m.box((0, (ya0 + ya1) / 2, zt + 2.25), (w, ya1 - ya0 + 0.6, 0.1), C["c_green"])
    for k in range(4):
        for sx in (-1, 1):
            m.box((sx * 1.1, ya0 + 1.2 + 2.4 * k, zt + 0.22), (0.45, 1.6, 0.44), C["plank"])
    # the wheelhouse forward on the upper deck, a mast and a flag; the exhaust stack aft with its smoke
    yw = y0 + l / 2 - 1.6
    m.box((0, yw, zt + 1.0), (2.6, 2.4, 2.0), C["hull_white"])
    m.windows((0, yw + 1.21, zt + 1.3), (2.2, 0.05, 0.7), 3, C["window"], None, axis="x")
    for sx in (-1, 1):
        m.windows((sx * 1.31, yw, zt + 1.3), (0.05, 2.0, 0.7), 2, C["window"], None, axis="y")
    m.box((0, yw, zt + 2.06), (2.9, 2.7, 0.12), C["c_green"])
    m.cone((0, yw, zt + 2.1), (0, yw, zt + 3.8), 0.05, 0.035, 6, C["mast"])
    m.box((0, yw - 0.3, zt + 3.5), (0.03, 0.6, 0.4), C["c_red"])   # (from the mast)
    ys = y0 - l / 2 + 0.6
    m.cone((1.6, ys, zt - 0.1), (1.6, ys, zt + 1.6), 0.16, 0.14, 6, C["funnel_top"])
    # the foredeck: a rail, a bollard each side, fenders; a gangway gate on the side
    bow = [p_ for p_ in outline if p_[1] > y0 + l / 2]
    port = [p_ for p_ in bow if p_[0] <= 0]
    star = [p_ for p_ in bow if p_[0] > 0]
    m.rail(port + star[1:], 0.9, C["hull_white"], every=1, r=0.03)
    for sx in (-1, 1):
        m.cone((sx * 0.8, L / 2 - 2.5, FB + 0.25), (sx * 0.8, L / 2 - 2.5, FB + 0.75), 0.12, 0.1, 6, C["metal"])
        for y in (-8.0, -2.0, 4.0):
            m.cone((sx * 2.96, y, FB + 0.0), (sx * 2.98, y, FB - 0.7), 0.15, 0.15, 6, C["hull_dark"])
    emit(m, "RiverBoat")
    e = bpy.data.objects.new("Smoke_Exhaust", None)
    e.empty_display_type = "SPHERE"
    e.empty_display_size = 0.3
    e.location = (1.6, ys, zt + 1.6 + 0.15)
    e["emitter"] = "smoke"
    e["rate"] = 4.0
    e["radius"] = 0.14
    e["speed"] = 1.2
    e["life"] = 3.5
    e["grow"] = 2.6
    e["color"] = "#55555a"
    col.objects.link(e)
    OBJS.append(e)


# ----------------------------------------------------------------------------- M10 cargo ship
def cargo_ship():
    rng = random.Random(1010)
    m = Mesh()
    L, B, DRAFT, FB = 90.0, 14.0, 5.0, 7.0
    secs, outline = m.hull(L, B, DRAFT, FB, C["hull_dark"], C["antifoul"], deck=C["ship_deck"], n=16, sheer=1.2,
                           transom=0.92, stripe=C["antifoul"], boot=0.8, full=0.6)
    # the bulbous bow under the water
    m.cone((0, L / 2 - 6.0, -3.2), (0, L / 2 + 1.0, -3.0), 1.6, 0.6, 8, C["antifoul"])
    # the bridge house aft: stacked decks with window bands all round, the bridge wings, the radar mast
    yb = -L / 2 + 9.0
    for k, (w, d, h) in enumerate([(12.0, 10.0, 3.0), (11.0, 9.0, 3.0), (10.0, 8.0, 3.0), (11.0, 6.0, 2.6)]):
        z = FB + 3.0 * k
        m.box((0, yb, z + h / 2), (w, d, h), C["cabin"])
        m.box((0, yb + d / 2 + 0.01, z + h * 0.6), (w * 0.9, 0.05, h * 0.35), C["window"])
        for sx in (-1, 1):
            m.box((sx * (w / 2 + 0.01), yb, z + h * 0.6), (0.05, d * 0.85, h * 0.35), C["window"])
    zb = FB + 9.0
    m.box((0, yb + 1.5, zb + 2.0), (16.0, 2.0, 0.3), C["cabin"])                      # the bridge wings
    m.box((0, yb, zb + 2.8), (11.4, 6.4, 0.25), C["cabin"])                            # the top deck
    m.cone((0, yb, zb + 2.9), (0, yb, zb + 7.5), 0.2, 0.15, 6, C["mast"])
    for z_, w_ in ((zb + 5.0, 3.0), (zb + 6.6, 2.2)):
        m.box((0, yb, z_), (w_, 0.3, 0.2), C["hull_white"])
    # lifeboats on their davits, one each side behind the house
    for sx in (-1, 1):
        lb = Mesh()
        lb.hull(6.5, 2.2, 0.4, 0.9, C["c_orange"], C["c_orange"], deck=C["c_orange"], n=6, sheer=0.1, y0=0.0, z0=0.0)
        bmesh.ops.translate(lb.bm, verts=lb.bm.verts, vec=Vector((sx * 6.6, yb - 2.0, FB + 4.5)))
        tmp = bpy.data.meshes.new("tmp")
        lb.bm.to_mesh(tmp)
        lb.bm.free()
        m.bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        for y in (yb - 4.0, yb):
            m.cone((sx * 5.6, y, FB + 3.0), (sx * 6.8, y, FB + 6.5), 0.15, 0.12, 4, C["metal"])
    # the funnel behind the bridge, with a company band
    yf = yb - 6.5
    # the engine casing from the deck up to the funnel, built against the back of the house
    m.box((0, yf + 0.6, FB + 3.0), (5.0, 5.4, 6.2), C["cabin"])
    m.cone((0, yf, FB + 5.9), (0, yf, FB + 15.5), 2.0, 1.8, 8, C["funnel"])
    m.cone((0, yf, FB + 12.0), (0, yf, FB + 13.4), 1.84, 1.82, 12, C["c_blue"], cap=False)   # (12 sides: through the 8)
    m.cone((0, yf, FB + 15.5), (0, yf, FB + 16.5), 1.8, 1.8, 8, C["funnel_top"])
    # the hatch coamings, the containers (bays of 12 m, 5 across, 2-3 tiers), the lashing bridges between the bays
    colours = ["c_red", "c_blue", "c_green", "c_orange", "c_grey", "c_yellow"]
    y = yb + 8.0
    while y + 12.5 < L / 2 - 8.0:
        m.box((0, y + 6.1, FB + 0.1), (12.6, 12.2, 1.0), C["ship_deck"])
        for cx in range(5):
            tiers = rng.choice((2, 2, 3))
            for t in range(tiers):
                m.box(((cx - 2) * 2.5, y + 6.1, FB - 0.5 + t * 2.5 + 1.3), (2.4, 12.0, 2.6), C[rng.choice(colours)])
        m.box((0, y + 12.3, FB + 2.6), (13.0, 0.6, 4.2), C["c_grey"])   # (into the bays on both sides)
        y += 12.5
    # the forecastle: its deck, the windlass, the mast with its light, the anchors in their hawses
    m.box((0, L / 2 - 6.0, FB + 1.2), (8.0, 4.0, 2.4), C["hull_dark"])
    for sx in (-1, 1):
        m.cone((sx * 1.6, L / 2 - 5.0, FB + 2.6), (sx * 0.6, L / 2 - 5.0, FB + 2.6), 0.5, 0.5, 8, C["metal"])
        m.box((sx * 2.55, L / 2 - 5.0, FB - 1.5), (0.4, 1.4, 1.6), C["metal"])   # (on the bow's flare)
    m.cone((0, L / 2 - 8.0, FB + 2.4), (0, L / 2 - 8.0, FB + 10.0), 0.25, 0.2, 6, C["mast"])
    m.box((0, L / 2 - 8.0, FB + 10.1), (0.4, 0.4, 0.3), C["beacon"])
    # the rail round the deck
    m.rail(outline_pts(outline[1:-1], 2), 1.1, C["metal"], every=1, r=0.05)
    emit(m, "CargoShip")
    # the smoke marker above the funnel's rim (spec/environment.md)
    e = bpy.data.objects.new("Smoke_Funnel_1", None)
    e.empty_display_type = "SPHERE"
    e.empty_display_size = 1.0
    e.location = (0.0, yf, FB + 16.5 + 0.3)
    e["emitter"] = "smoke"
    e["rate"] = 7.0
    e["radius"] = 1.4
    e["speed"] = 1.4
    e["life"] = 7.0
    e["grow"] = 3.2
    e["color"] = "#4a4a4e"
    col.objects.link(e)
    OBJS.append(e)


# ----------------------------------------------------------------------------- M11 lighthouse
def lighthouse():
    rng = random.Random(1111)
    m = Mesh()
    # the rocky base: a ragged ground patch (rim in the terrain colour, at the ground level), rocks piled under the tower
    seg = 14
    before = set(m.bm.faces)
    rad = [4.6 + rng.uniform(-0.3, 0.3) for _ in range(seg)]
    centre = m.bm.verts.new((0, 0, GROUND + 0.4))
    inner = [m.bm.verts.new((rad[i] * 0.7 * math.cos(2 * math.pi * i / seg), rad[i] * 0.7 * math.sin(2 * math.pi * i / seg), GROUND + 0.25)) for i in range(seg)]
    outer = [m.bm.verts.new((rad[i] * math.cos(2 * math.pi * i / seg), rad[i] * math.sin(2 * math.pi * i / seg), GROUND - 0.02)) for i in range(seg)]
    rim = set()
    for i in range(seg):
        m.bm.faces.new((centre, inner[i], inner[(i + 1) % seg]))
        rim.add(m.bm.faces.new((inner[i], outer[i], outer[(i + 1) % seg], inner[(i + 1) % seg])))
    m.paint_new(before, lambda f: C["terrain"] if f in rim else C["rock_dark"])
    for k in range(9):
        a, d = k * 2.39996, 1.6 + 1.6 * ((k * 0.618) % 1.0)
        s = rng.uniform(0.6, 1.2)
        m.stone((math.cos(a) * d, math.sin(a) * d, GROUND + 0.2), (s, s * 0.8, s * 0.6), C["rock" if k % 2 else "rock_dark"], rng)
    # the tower: a tapered, banded cylinder (white and red), 25 m to the top of the dome
    z, r = GROUND, 2.0
    bands = 6
    H = 19.7
    for k in range(bands):
        z1 = GROUND + H * (k + 1) / bands
        r1 = 2.0 - 0.7 * (k + 1) / bands
        m.cone((0, 0, z if k else z - 0.6), (0, 0, z1), r, r1, 16, C["tower_white" if k % 2 == 0 else "tower_red"], cap=False)
        z, r = z1, r1
    # the gallery: a platform and a railing; the lamp room (glazed) and the dome
    zg = GROUND + H
    m.cone((0, 0, zg - 0.3), (0, 0, zg), 2.0, 2.0, 16, C["tower_red"])
    for k in range(12):
        a = 2 * math.pi * k / 12
        m.cone((1.85 * math.cos(a), 1.85 * math.sin(a), zg - 0.15), (1.85 * math.cos(a), 1.85 * math.sin(a), zg + 1.0), 0.04, 0.04, 3, C["metal"])
    m.cone((0, 0, zg + 0.95), (0, 0, zg + 1.05), 1.9, 1.9, 16, C["metal"], cap=False)
    m.cone((0, 0, zg - 0.05), (0, 0, zg + 2.6), 1.2, 1.2, 8, C["glass"])
    for k in range(8):   # the glazing bars
        a = 2 * math.pi * (k + 0.5) / 8
        m.cone((1.19 * math.cos(a), 1.19 * math.sin(a), zg - 0.12), (1.19 * math.cos(a), 1.19 * math.sin(a), zg + 2.62), 0.06, 0.06, 3, C["tower_red"])
    m.cone((0, 0, zg + 2.55), (0, 0, zg + 4.2), 1.45, 0.0, 12, C["tower_red"])
    m.cone((0, 0, zg + 4.0), (0, 0, zg + 5.0), 0.06, 0.02, 4, C["metal"])
    # the keeper's hut next to it
    hx, hy = 2.6, -1.6
    m.box((hx, hy, GROUND + 1.05), (2.6, 3.2, 3.1), C["tower_white"])   # 0.5 m into the ground (the base slopes)
    roof = Mesh()
    roof.cone((hx, hy, GROUND + 2.55), (hx, hy, GROUND + 4.0), 2.6, 0.0, 4, C["roof"])
    tmp = bpy.data.meshes.new("tmp")
    roof.bm.to_mesh(tmp)
    roof.bm.free()
    m.bm.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)
    m.box((hx + 1.31, hy, GROUND + 0.95), (0.04, 0.9, 1.8), C["plank_dark"])   # the door
    tower = emit(m, "Lighthouse_LOD0")
    # the light: its own object, so the game can turn it and light it at night (M11-a)
    b = Mesh()
    b.cone((0, 0, zg + 0.9), (0, 0, zg + 1.9), 0.45, 0.45, 8, C["beacon"])
    beacon = emit(b, "Beacon_Light")
    beacon["beacon"] = True


def lighthouse_lod1():
    """The far step: the base, the banded tower (8 sides), the lamp room and the dome; the hut as a box."""
    m = Mesh()
    before = set(m.bm.faces)
    m.cone((0, 0, GROUND - 0.4), (0, 0, GROUND + 0.3), 4.6, 3.0, 8, C["rock_dark"])
    H, zg = 19.7, GROUND + 19.7
    z, r = GROUND, 2.0
    for k in range(6):
        z1, r1 = GROUND + H * (k + 1) / 6, 2.0 - 0.7 * (k + 1) / 6
        m.cone((0, 0, z if k else z - 0.6), (0, 0, z1), r, r1, 8, C["tower_white" if k % 2 == 0 else "tower_red"], cap=False)
        z, r = z1, r1
    m.cone((0, 0, zg - 0.3), (0, 0, zg), 2.0, 2.0, 8, C["tower_red"])
    m.cone((0, 0, zg - 0.05), (0, 0, zg + 2.6), 1.2, 1.2, 6, C["glass"])
    m.cone((0, 0, zg + 2.55), (0, 0, zg + 4.2), 1.45, 0.0, 6, C["tower_red"])
    m.box((2.6, -1.6, GROUND + 1.05), (2.6, 3.2, 3.1), C["tower_white"])
    emit(m, "Lighthouse_LOD1")


BUILD = {"jetty": (jetty, jetty_lod1), "boat-small": (boat_small,), "sailboat": (sailboat,), "cargo-ship": (cargo_ship,),
         "sailboat-small": (sailboat_small,), "fishing-barge": (fishing_barge,), "passenger-ship": (passenger_ship,),
         "river-boat": (river_boat,),
         "lighthouse": (lighthouse, lighthouse_lod1)}
for fn in BUILD[SLUG]:
    fn()

bpy.context.view_layer.update()
for name, tris in REPORT:
    ob = bpy.data.objects[name]
    bb = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    print("OBJ", name, tuple(round(v, 2) for v in ob.dimensions), "TRIS", tris,
          "Z", round(min(p.z for p in bb), 2), round(max(p.z for p in bb), 2))
for o in OBJS:
    if o.type == "EMPTY":
        print("EMPTY", o.name, tuple(round(v, 2) for v in o.location), dict((k, o[k]) for k in o.keys() if k != "decor"))

ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
for o in OBJS:
    o.select_set(True)
kw = dict(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True, export_extras=True)
try:
    bpy.ops.export_scene.gltf(**kw, export_vertex_color="ACTIVE")
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("WROTE", ROOT)
