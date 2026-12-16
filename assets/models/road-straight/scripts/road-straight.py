"""
Road kit tile: one flat 5 x 5 m road cell (= one game grid cell) for joining settlements in the game.

This one file builds every road piece; only the SLUG line differs between the copies in
assets/models/<slug>/scripts/<slug>.py:
    road-straight  connects S-N   (the game turns it 90 deg for an east-west road)
    road-curve     connects S-E   (the game turns it in 90 deg steps: every left and right turn)
    road-t         connects W-E-S (T junction)
    road-cross     connects N-E-S-W (crossroads)
    road-end       connects S     (dead end, square end with a gravel slope)
Directions are Blender axes: N = +Y, E = +X, S = -Y, W = -X (glTF / three.js: N = -Z).

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py

Outputs (model folder = parent of this script's folder):
    assets/models/<slug>/<slug>.blend
    assets/models/<slug>/<slug>.glb

Conventions: 1 BU = 1 m, Z up, tile x/y -2.5..2.5, origin at the tile centre, bottom at z 0. The asphalt (4.4 m wide)
lies on a 0.3 m high embankment, so its top (z 0.3) is flush with the settlement tiles' ground (0.3 m skirt) and the
road continues their edge roads. The cross-section is identical on every connected edge (asphalt |x| <= 2.2,
gravel slope to |x| = 2.5), so any two pieces join seamlessly. Grass-coloured verge (2 cm) where no road runs. Axis-aligned pieces are an exact 4 x 4 heightfield (breakpoints
+-2.2 / +-2.5); the curve is a polar mesh around its inner corner (12 segments) and ends at its outer slope foot
(no grass verge in the outer corner, decision 2026-12-14: the terrain shows there).
Dashed centre line: 1.25 m dashes, 2.5 m period, continuous across straight tiles.
The tile is one closed heightfield mesh (top + side skirts + bottom) plus the closed marking strips.
"""
import math
from pathlib import Path

import bpy
import bmesh

SLUG = "road-straight"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green/assets/models") / SLUG

PIECES = {
    "road-straight": dict(arms="NS"),
    "road-curve": dict(arms="SE", curve=True),
    "road-t": dict(arms="WES"),
    "road-cross": dict(arms="NESW"),
    "road-end": dict(arms="S"),
}
P = PIECES[SLUG]
HALF = 2.5          # half cell
ROAD = 2.2          # half asphalt width
SLOPE = 0.3         # gravel slope width
TOP = 0.3           # asphalt height
VERGE = 0.02        # grass verge height off the road
EDGE = {"N": (0.0, HALF), "S": (0.0, -HALF), "E": (HALF, 0.0), "W": (-HALF, 0.0)}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
col = bpy.data.collections.new(SLUG.replace("-", "_"))
scene.collection.children.link(col)

MATS = {}
for name, c, rough in (("asphalt", (0.17, 0.17, 0.18), 0.85), ("gravel", (0.46, 0.43, 0.38), 0.95),
                       ("verge", (0.42, 0.58, 0.29), 0.95), ("marking", (0.92, 0.92, 0.88), 0.6)):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*c, 1.0)
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*c, 1.0)
    MATS[name] = m


def arm_dist(x, y, a):
    """Chebyshev distance to the arm from the tile centre to edge a (square ends: axis-aligned breakpoints only)."""
    ex, ey = EDGE[a]
    if ex == 0:   # N/S arm: along y
        along = y / ey * HALF  # 0 at the centre, HALF at the edge
        return max(abs(x), -along if along < 0 else 0.0)
    along = x / ex * HALF
    return max(abs(y), -along if along < 0 else 0.0)


def height_from(d):
    if d <= ROAD + 1e-6:
        return TOP
    return max(VERGE, TOP * (1.0 - (d - ROAD) / SLOPE))


bm = bmesh.new()
mi = {k: i for i, k in enumerate(MATS)}


def paint(f):
    zs = [v.co.z for v in f.verts]
    f.material_index = mi["asphalt"] if min(zs) >= TOP - 1e-6 else mi["verge"] if max(zs) <= VERGE + 1e-6 else mi["gravel"]


if not P.get("curve"):
    # axis-aligned pieces: the height only breaks at +-2.2 and +-2.5, so a 4 x 4 grid is exact
    xs = ys = [-HALF, -ROAD, 0.0, ROAD, HALF]
    grid = [[bm.verts.new((x, y, height_from(min(arm_dist(x, y, a) for a in P["arms"])))) for y in ys] for x in xs]
    n = len(xs) - 1
    for i in range(n):
        for j in range(n):
            paint(bm.faces.new([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]))
    rim = [grid[i][0] for i in range(n + 1)] + [grid[n][j] for j in range(1, n + 1)] +           [grid[i][n] for i in reversed(range(n))] + [grid[0][j] for j in reversed(range(1, n))]
else:
    # curve S-E: polar mesh around the S-E tile corner; (u, v) = corner coordinates, u towards W, v towards N
    SEG = 12
    def at(r, t, h):
        u, v = r * math.cos(t), r * math.sin(t)
        return bm.verts.new((HALF - u, -HALF + v, h))
    rings = {}
    for r, h in ((SLOPE, TOP), (HALF + ROAD, TOP), (2 * HALF, VERGE)):  # inner slope top, outer asphalt edge, outer slope foot
        rings[r] = [at(r, math.pi / 2 * k / SEG, h) for k in range(SEG + 1)]
    corner = bm.verts.new((HALF, -HALF, VERGE))
    r0, r1, r2 = sorted(rings)
    for k in range(SEG):
        paint(bm.faces.new([corner, rings[r0][k], rings[r0][k + 1]]))
        for ra, rb in ((r0, r1), (r1, r2)):
            paint(bm.faces.new([rings[ra][k], rings[rb][k], rings[rb][k + 1], rings[ra][k + 1]]))
    # no grass in the outer corner (beyond the outer slope foot): the terrain shows there, whatever its colour
    # boundary: corner -> S edge (angle 0) outwards -> along the outer slope foot -> E edge (angle 90) inwards
    rim = [corner, rings[r0][0], rings[r1][0]] + rings[r2] + [rings[r1][SEG], rings[r0][SEG]]
low = [bm.verts.new((v.co.x, v.co.y, 0.0)) for v in rim]
for k in range(len(rim)):
    a, b = rim[k], rim[(k + 1) % len(rim)]
    bm.faces.new([a, low[k], low[(k + 1) % len(rim)], b]).material_index = mi["gravel"]
bm.faces.new(list(reversed(low))).material_index = mi["gravel"]
bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))


# ----------------------------------------------------------------------------- markings (closed ribbons)
def ribbon(pts, w=0.15, z0=TOP - 0.01, z1=TOP + 0.012):
    """Closed thin strip following a 2D polyline."""
    m = len(pts)
    left, right = [], []
    for k, (x, y) in enumerate(pts):
        ax, ay = pts[max(k - 1, 0)]
        bx, by = pts[min(k + 1, m - 1)]
        tx, ty = bx - ax, by - ay
        ln = math.hypot(tx, ty)
        nx, ny = -ty / ln * w / 2, tx / ln * w / 2
        left.append((x + nx, y + ny))
        right.append((x - nx, y - ny))
    ring = left + right[::-1]
    vb = [bm.verts.new((x, y, z0)) for x, y in ring]
    vt = [bm.verts.new((x, y, z1)) for x, y in ring]
    L = len(ring)
    fs = []
    for k in range(m - 1):  # top / bottom as quads between the two sides
        a, b2, c, d = k, k + 1, L - 2 - k, L - 1 - k
        fs.append(bm.faces.new([vt[a], vt[b2], vt[c], vt[d]]))
        fs.append(bm.faces.new([vb[d], vb[c], vb[b2], vb[a]]))
    for k in range(L):
        fs.append(bm.faces.new([vb[k], vb[(k + 1) % L], vt[(k + 1) % L], vt[k]]))
    for f in fs:
        f.material_index = mi["marking"]
    bmesh.ops.recalc_face_normals(bm, faces=fs)


DASH = (0.625, 1.875)   # distance from the tile edge: same on every piece, so the 2.5 m rhythm continues
if P.get("curve"):
    L = math.pi / 2 * HALF
    for s0, s1 in ((0.625, 1.625), (L - 1.625, L - 0.625)):
        pts = []
        for k in range(7):
            a = math.pi - (s0 + (s1 - s0) * k / 6) / HALF  # from the S edge (angle pi, seen from the corner) to E
            pts.append((HALF + HALF * math.cos(a), -HALF + HALF * math.sin(a)))
        ribbon(pts)
else:
    for a in P["arms"]:
        ex, ey = EDGE[a]
        ux, uy = -ex / HALF, -ey / HALF          # from the edge towards the centre
        ribbon([(ex + ux * DASH[0], ey + uy * DASH[0]), (ex + ux * DASH[1], ey + uy * DASH[1])])

me = bpy.data.meshes.new(SLUG)
uv = bm.loops.layers.uv.new("UVMap")
for f in bm.faces:
    ax = max(range(3), key=lambda i: abs(f.normal[i]))
    a, b = [(1, 2), (0, 2), (0, 1)][ax]
    for lp in f.loops:
        lp[uv].uv = (lp.vert.co[a] / 5.0, lp.vert.co[b] / 5.0)
bm.to_mesh(me)
bm.free()
used = sorted({p.material_index for p in me.polygons})
remap = {old: new for new, old in enumerate(used)}
for p in me.polygons:
    p.material_index = remap[p.material_index]
for old in used:
    me.materials.append(list(MATS.values())[old])
ob = bpy.data.objects.new(SLUG, me)
ob["road_arms"] = P["arms"]
col.objects.link(ob)

bpy.context.view_layer.update()
dims = tuple(round(v, 3) for v in ob.dimensions)
print("DIMS", dims, "TRIS", sum(len(p.vertices) - 2 for p in me.polygons), "ARMS", P["arms"])

ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
bpy.ops.export_scene.gltf(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True,
                          export_extras=True)
print("WROTE", ROOT)
