"""
Landform generator: hills (hill-500-a/b, 500 x 500 m, about 40 m high) and mountains (mountain-1000-a/b,
1000 x 1000 m, about 200 m high) for the nature decorations of the map.

This one file builds all four; only the SLUG line differs between the copies in assets/models/<slug>/scripts/<slug>.py.
Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py
Outputs (model folder = parent of this script's folder): <slug>.blend, <slug>.glb and <slug>.terrain.json (which cells
are flat and free for the map's small decorations, read by game/scripts/footprints.js).

Conventions: 1 BU = 1 m, Z up, footprint x/y -S/2..S/2, origin at the tile centre. Like the big forests, the ground
rim lies at z 0.3 (the level of the settlements and road tiles) with a soil skirt down to z 0, so the landform starts
flush with the map at its square edge. Static, no animation. Style: chunky flat-colour low poly like `forest-200`:
a faceted height grid coloured per face by height and slope (meadow, grass, dark grass, rock, scree, snow on the
mountain tops), with seeded clumps of pines and broadleaf trees on the gentle slopes. Every tree base starts below the
ground and every crown is turned randomly, so no two faces are coplanar.
Shapes (seeded): hill-500-a one round dome with a shoulder, wooded all over (with clearings); hill-500-b a long double-humped ridge;
mountain-1000-a one main peak with ridges; mountain-1000-b two peaks joined by a saddle. hill-500-a and the mountains
also have dense thickets (trees and undergrowth) here and there at the foot of their slopes.
"""
import math
import random
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector, noise

SLUG = "mountain-1000-a"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green-bf/assets/models") / SLUG

RIM = 0.3   # ground level of the map's settlements and roads
# size m, peak m, grid step m, seed, bumps (x, y, radius, height share), ridge sharpness, trees, snow line (m or None);
# optional: forest = trees covering the whole hill (with clearings), foot = (thickets, trees each, radius m) of dense
# growth here and there at the foot of the slopes, boulders = (groups, stones each, size m) at the foot, creeks = how
# many streams run from the lower slopes onto the plain and end in a small pond. All use their own random streams.
PRESETS = {
    "hill-500-a": dict(size=500, peak=40.0, step=10.0, seed=501, ridged=0.0, trees=170, snow=None,
                       bumps=[(-20, 15, 150, 1.0), (90, -60, 90, 0.45)], forest=3200, foot=(9, 30, 12.0),
                       boulders=(4, 4, 1.6)),
    "hill-500-b": dict(size=500, peak=38.0, step=10.0, seed=502, ridged=0.0, trees=190, snow=None,
                       bumps=[(-80, -40, 110, 0.9), (70, 50, 115, 1.0), (0, 5, 90, 0.6)]),
    "mountain-1000-a": dict(size=1000, peak=200.0, step=16.0, seed=1001, ridged=0.45, trees=320, snow=135.0,
                            bumps=[(20, -10, 330, 1.0), (-220, 180, 160, 0.35), (230, 140, 150, 0.3)], foot=(14, 55, 22.0),
                            boulders=(10, 5, 2.6), creeks=2),
    "mountain-1000-b": dict(size=1000, peak=195.0, step=16.0, seed=1002, ridged=0.45, trees=340, snow=135.0,
                            bumps=[(-170, -120, 250, 1.0), (180, 150, 240, 0.9), (0, 10, 200, 0.55)], foot=(14, 55, 22.0),
                            boulders=(10, 5, 2.6), creeks=2),
}
P = PRESETS[SLUG]
S = P["size"]
H = S / 2
rng = random.Random(P["seed"])
OFF = Vector((P["seed"] * 7.31, P["seed"] * 3.17, P["seed"] * 0.71))   # noise offset per variant

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

# The map ground of the game (World.makeGround, sRGB #7fa35a) in linear colour, a little darker for its grid lines:
# the meadow and grass faces use it, so the landform melts into the map.
GROUND = (0.208, 0.359, 0.100)
MATS = {}
for name, c, rough in (
    ("soil", (0.30, 0.22, 0.14), 0.95), ("meadow", tuple(c * 1.06 for c in GROUND), 0.95), ("grass", GROUND, 0.95),
    ("grass_dark", tuple(c * 0.84 for c in GROUND), 0.95),
    ("meadow_light", tuple(c * 1.14 for c in GROUND), 0.95), ("meadow_dark", tuple(c * 0.92 for c in GROUND), 0.95), ("scree", (0.52, 0.49, 0.44), 0.9), ("rock", (0.46, 0.44, 0.41), 0.9),
    ("rock_dark", (0.32, 0.31, 0.30), 0.9), ("snow", (0.93, 0.95, 0.97), 0.7),
    ("water", (0.16, 0.34, 0.46), 0.25), ("bark", (0.33, 0.22, 0.13), 0.95), ("pine", (0.18, 0.36, 0.20), 0.9), ("pine_light", (0.25, 0.45, 0.24), 0.9),
    ("leaf", (0.30, 0.50, 0.20), 0.9), ("leaf_autumn", (0.80, 0.52, 0.20), 0.9),
):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*c, 1.0)
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*c, 1.0)
    MATS[name] = m


class Part:
    """One mesh object built with bmesh; faces get a material by name."""

    def __init__(self, name):
        self.name, self.bm, self.names = name, bmesh.new(), []

    def mi(self, mat):
        if mat not in self.names:
            self.names.append(mat)
        return self.names.index(mat)

    def finish(self):
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for n in self.names:
            me.materials.append(MATS[n])
        for p in me.polygons:
            p.use_smooth = False
        ob = bpy.data.objects.new(self.name, me)
        scene.collection.objects.link(ob)
        return ob


# ----------------------------------------------------------------------------- height field
def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def raw_height(x, y):
    h = 0.0
    for bx, by, r, share in P["bumps"]:
        d = math.hypot(x - bx, y - by) / r
        h += share * math.exp(-d * d * 1.6)
    p = Vector((x / (S * 0.18), y / (S * 0.18), 0)) + OFF
    rolling = noise.fractal(p, 0.6, 2.1, 4, noise_basis="PERLIN_ORIGINAL")
    h *= 1.0 + 0.28 * rolling
    if P["ridged"]:
        q = Vector((x / (S * 0.17), y / (S * 0.17), 0.5)) + OFF
        ridges = 1.0 - abs(noise.noise(q, noise_basis="PERLIN_ORIGINAL"))
        h *= (1.0 - P["ridged"]) + P["ridged"] * ridges * ridges * 1.35
    # falls to the rim over the outer 12% of the square, so the edge meets the map flat at RIM
    edge = min(H - abs(x), H - abs(y)) / (S * 0.12)
    return h * smooth(edge)


n = round(S / P["step"])
P["step"] = S / n   # exact: the grid ends on the square edge
grid = [[raw_height(-H + i * P["step"], -H + j * P["step"]) for j in range(n + 1)] for i in range(n + 1)]
top = max(max(r) for r in grid)
grid = [[RIM + (P["peak"] - RIM) * v / top if v > 0 else RIM for v in r] for r in grid]
for i in range(n + 1):   # the outer ring exactly on the rim
    for j in (0, n):
        grid[i][j] = grid[j][i] = RIM


def height_at(x, y):
    """Height of the faceted ground (same split as the faces: diagonal from (i, j) to (i+1, j+1))."""
    fx, fy = (x + H) / P["step"], (y + H) / P["step"]
    i, j = min(n - 1, max(0, int(fx))), min(n - 1, max(0, int(fy)))
    u, v = fx - i, fy - j
    a, b, c, d = grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]
    return a + (b - a) * u + (c - b) * v if u >= v else a + (c - d) * u + (d - a) * v


# ----------------------------------------------------------------------------- ground
G = Part(SLUG.replace("-", "_") + "_ground")
verts = [[G.bm.verts.new((-H + i * P["step"], -H + j * P["step"], grid[i][j])) for j in range(n + 1)] for i in range(n + 1)]


def paint(tri):
    zs = [v.co.z for v in tri]
    z = sum(zs) / 3
    nrm = (tri[1].co - tri[0].co).cross(tri[2].co - tri[0].co).normalized()
    slope = math.degrees(math.acos(max(-1.0, min(1.0, nrm.z))))
    wob = noise.noise(Vector((tri[0].co.x / 37.0, tri[0].co.y / 37.0, 1.7)) + OFF) * 6.0
    snow = P["snow"]
    if snow and z + wob * 3 > snow and slope < 56:
        return "snow"
    if slope > 38:
        return "rock_dark" if slope > 50 else "rock"
    if snow and z + wob * 2 > snow * 0.72:
        return "scree" if slope > 22 else "rock"
    if slope > 24:
        return "grass_dark"
    if z < RIM + P["peak"] * 0.12 + wob:   # meadow, with faint lighter and darker patches so it is not one flat tone
        c = (tri[0].co + tri[1].co + tri[2].co) / 3
        patch = noise.noise(Vector((c.x / 42.0, c.y / 42.0, 7.3)) + OFF)
        return "meadow_light" if patch > 0.28 else ("meadow_dark" if patch < -0.3 else "meadow")
    return "grass" if wob > -1.5 else "grass_dark"


for i in range(n):
    for j in range(n):
        a, b, c, d = verts[i][j], verts[i + 1][j], verts[i + 1][j + 1], verts[i][j + 1]
        for tri in ((a, b, c), (a, c, d)):
            G.bm.faces.new(tri).material_index = G.mi(paint(tri))
# soil skirt from the rim down to z 0, all round
ring = [verts[i][0] for i in range(n)] + [verts[n][j] for j in range(n)] + \
       [verts[i][n] for i in range(n, 0, -1)] + [verts[0][j] for j in range(n, 0, -1)]
low = [G.bm.verts.new((v.co.x, v.co.y, 0.0)) for v in ring]
soil = G.mi("soil")
for k in range(len(ring)):
    G.bm.faces.new([ring[k], low[k], low[(k + 1) % len(ring)], ring[(k + 1) % len(ring)]]).material_index = soil
bmesh.ops.recalc_face_normals(G.bm, faces=G.bm.faces)
ground = G.finish()

# ----------------------------------------------------------------------------- trees
T = Part(SLUG.replace("-", "_") + "_trees")


def cone(part, x, y, z0, r, h, sides, rot, mat, cap=False):
    base = [part.bm.verts.new((x + r * math.cos(rot + k * 2 * math.pi / sides),
                               y + r * math.sin(rot + k * 2 * math.pi / sides), z0)) for k in range(sides)]
    tip = part.bm.verts.new((x, y, z0 + h))
    mi = part.mi(mat)
    for k in range(sides):
        part.bm.faces.new((base[k], base[(k + 1) % sides], tip)).material_index = mi
    if cap:   # trunks stand in the ground: no bottom; the crown cones of a pine need theirs (a triangle fan)
        # in dense stands the bottom is a shallow cone, so two neighbouring crowns never share a flat plane
        mid = part.bm.verts.new((x, y, z0 + (0.2 * r if (P.get("forest") or P.get("foot")) else 0.0)))
        for k in range(sides):
            part.bm.faces.new((base[(k + 1) % sides], base[k], mid)).material_index = mi


def bipyramid(part, x, y, z, r, up, down, sides, rot, mat):
    mid = [part.bm.verts.new((x + r * math.cos(rot + k * 2 * math.pi / sides),
                              y + r * math.sin(rot + k * 2 * math.pi / sides), z)) for k in range(sides)]
    t, b = part.bm.verts.new((x, y, z + up)), part.bm.verts.new((x, y, z - down))
    mi = part.mi(mat)
    for k in range(sides):
        part.bm.faces.new((mid[k], mid[(k + 1) % sides], t)).material_index = mi
        part.bm.faces.new((mid[(k + 1) % sides], mid[k], b)).material_index = mi


def slope_at(x, y):
    e = 3.0
    dx = (height_at(x + e, y) - height_at(x - e, y)) / (2 * e)
    dy = (height_at(x, y + e) - height_at(x, y - e)) / (2 * e)
    return math.degrees(math.atan(math.hypot(dx, dy)))


TAKEN = set()   # 1.6 m grid cells already holding a tree or bush of the forest / thickets (no two on one spot)


def free(x, y):
    k = (round(x / 1.6), round(y / 1.6))
    if any((k[0] + a, k[1] + b) in TAKEN for a in (-1, 0, 1) for b in (-1, 0, 1)):
        return False
    TAKEN.add(k)
    return True


DETAIL = []   # (x, y, radius) of everything standing on the ground: the map keeps its decorations off these cells


def plant(r_, x, y, z, big=1.0):
    """One tree standing at ground height z: a pine (trunk and two stacked cones) or a broadleaf."""
    sink = r_.uniform(0.6, 1.4)   # the trunk starts below the ground, deeper on slopes
    zb = max(0.0, z - sink)   # never below the model's floor (z 0)
    s = r_.uniform(0.8, 1.35) * (1.6 if S > 600 else 1.0) * big
    DETAIL.append((x, y, 3.0 * s))
    rot = r_.uniform(0, 6.3)
    if r_.random() < (0.75 if P["snow"] else 0.5):   # pine: trunk and two stacked cones
        cone(T, x, y, zb, 0.35 * s, 2.5 * s + sink, 5, rot, "bark")
        cone(T, x, y, z + 1.4 * s, 2.6 * s, 5.0 * s, 6, rot, r_.choice(("pine", "pine_light")), cap=True)
        cone(T, x, y, z + 4.2 * s, 1.8 * s, 4.0 * s, 6, rot + 0.5, r_.choice(("pine", "pine_light")), cap=True)
    else:   # broadleaf: trunk and a squashed double pyramid, some in autumn colours
        cone(T, x, y, zb, 0.4 * s, 3.0 * s + sink, 5, rot, "bark")
        bipyramid(T, x, y, z + 4.2 * s, 2.9 * s, 2.6 * s, 1.6 * s, 6, rot,
                  "leaf_autumn" if r_.random() < 0.18 else "leaf")


# ----------------------------------------------------------------------------- creeks and boulders (before the trees)
WATER = set()   # 2 m cells of the creeks, ponds and boulders: no tree or other boulder stands there


def near_water(x, y):
    return (round(x / 2), round(y / 2)) in WATER


def wet(x, y, r):
    for a in range(-math.ceil(r / 2), math.ceil(r / 2) + 1):
        for b in range(-math.ceil(r / 2), math.ceil(r / 2) + 1):
            WATER.add((round(x / 2) + a, round(y / 2) + b))
    DETAIL.append((x, y, r))


water_obj = None
if P.get("creeks"):
    W = Part(SLUG.replace("-", "_") + "_water")

    def up_face(vs):   # every water face looks up
        n = (vs[1].co - vs[0].co).cross(vs[2].co - vs[0].co)
        W.bm.faces.new(vs if n.z >= 0 else list(reversed(vs))).material_index = wm

    crng = random.Random(P["seed"] * 17 + 11)
    wm = W.mi("water")
    for c in range(P["creeks"]):
        for _ in range(2000):   # a spring on the lower slopes
            x, y = crng.uniform(-H * 0.6, H * 0.6), crng.uniform(-H * 0.6, H * 0.6)
            z = height_at(x, y)
            if P["peak"] * 0.16 < z - RIM < P["peak"] * 0.3 and slope_at(x, y) < 30 and not near_water(x, y):
                break
        pts, hx, hy, flat = [(x, y)], 0.0, 0.0, 0
        for k in range(600):   # downhill along the slope, meandering a little; then a stretch across the plain
            e = 3.0
            gx = (height_at(x + e, y) - height_at(x - e, y)) / (2 * e)
            gy = (height_at(x, y + e) - height_at(x, y - e)) / (2 * e)
            g = math.hypot(gx, gy)
            m = noise.noise(Vector((x / 30.0, y / 30.0, 2.9 + c)) + OFF) * 0.9
            if g > 0.004 and flat == 0:
                dx, dy = -gx / g, -gy / g
                hx, hy = (hx * 0.5 + dx, hy * 0.5 + dy) if k else (dx, dy)
            else:
                flat += 1
            ln = math.hypot(hx, hy) or 1.0
            ca, sa = math.cos(m), math.sin(m)
            dx, dy = (hx * ca - hy * sa) / ln, (hx * sa + hy * ca) / ln
            x, y = x + dx * 4.0, y + dy * 4.0
            if abs(x) > H - 25 or abs(y) > H - 25 or flat > 14:
                break
            pts.append((x, y))
            if height_at(x, y) < RIM + 0.2 and flat == 0:
                flat = 1
        # ribbon: a strip of water quads following the ground, 0.07 m above it, wider on the plain
        left, right = [], []
        for k, (px, py) in enumerate(pts):
            qx, qy = pts[min(k + 1, len(pts) - 1)]
            ox, oy = pts[max(k - 1, 0)]
            tx, ty = qx - ox, qy - oy
            tl = math.hypot(tx, ty) or 1.0
            nx, ny = -ty / tl, tx / tl
            half = 0.8 + 0.6 * min(1.0, k / max(1, len(pts) - 1)) * 1.0
            for side, out in ((1, left), (-1, right)):
                vx, vy = px + nx * half * side, py + ny * half * side
                out.append(W.bm.verts.new((vx, vy, height_at(vx, vy) + 0.07)))
            wet(px, py, 3.0)
        for k in range(len(pts) - 1):
            up_face((left[k], right[k], right[k + 1], left[k + 1]))
        # the pond at the end, joined to the creek: its rim starts and ends at the creek's last two corners
        ex, ey = pts[-1]
        ox, oy = pts[-2] if len(pts) > 1 else (ex - 1.0, ey)
        dl = math.hypot(ex - ox, ey - oy) or 1.0
        pr = crng.uniform(6.0, 8.5)
        px, py = ex + (ex - ox) / dl * pr * 0.9, ey + (ey - oy) / dl * pr * 0.9
        back = math.atan2(oy - py, ox - px)   # direction from the pond centre back to the creek
        ring = [(px + pr * math.cos(back + a * math.pi / 6) * (1 + 0.15 * math.sin(a * 1.7)),
                 py + pr * math.sin(back + a * math.pi / 6) * (1 + 0.15 * math.cos(a * 2.3))) for a in range(1, 12)]
        pz = max(height_at(a, b) for a, b in ring + [(px, py)]) + 0.07
        cv = W.bm.verts.new((px, py, pz))
        rv = [W.bm.verts.new((a, b, pz)) for a, b in ring]
        # rim order around the centre: left corner? pick the creek corner on the side of the first ring point
        l, r_ = left[-1], right[-1]
        a0 = math.atan2(l.co.y - py, l.co.x - px) - back
        a0 = (a0 + math.pi) % (2 * math.pi) - math.pi
        rim = ([l] + rv + [r_]) if a0 < 0 else ([r_] + rv + [l])
        for a in range(len(rim)):
            up_face((cv, rim[a], rim[(a + 1) % len(rim)]))
        wet(px, py, pr + 2.0)
    bmesh.ops.recalc_face_normals(W.bm, faces=W.bm.faces)   # one consistent winding, then all of it facing up
    W.bm.normal_update()
    if sum(f.normal.z * f.calc_area() for f in W.bm.faces) < 0:
        bmesh.ops.reverse_faces(W.bm, faces=W.bm.faces)
    water_obj = W.finish()

if P.get("boulders"):   # groups of boulders sunk into the ground where the slope meets the plain
    groups, each, size = P["boulders"]
    brng = random.Random(P["seed"] * 19 + 13)
    done, tries = 0, 0
    while done < groups and tries < 4000:
        tries += 1
        cx, cy = brng.uniform(-H * 0.85, H * 0.85), brng.uniform(-H * 0.85, H * 0.85)
        cz = height_at(cx, cy)
        if not (RIM + 0.4 < cz < RIM + P["peak"] * 0.12) or near_water(cx, cy):
            continue
        done += 1
        for k in range(each):
            x, y = cx + brng.gauss(0, size * 2.2), cy + brng.gauss(0, size * 2.2)
            if abs(x) > H - 12 or abs(y) > H - 12 or near_water(x, y):
                continue
            z = height_at(x, y)
            r = size * brng.uniform(0.5, 1.2)
            bipyramid(T, x, y, max(z + r * 0.15, r * 0.5 + 0.01), r, r * brng.uniform(0.6, 1.0), r * 0.5, brng.choice((5, 6, 7)),
                      brng.uniform(0, 6.3), brng.choice(("rock", "rock_dark", "scree")))
            wet(x, y, r + 1.0)   # keeps trees and the next boulders off it (and the map's decorations)
            TAKEN.add((round(x / 1.6), round(y / 1.6)))

placed, tries = 0, 0
tree_top = (P["snow"] * 0.65) if P["snow"] else 1e9
clumps = [(rng.uniform(-H * 0.75, H * 0.75), rng.uniform(-H * 0.75, H * 0.75)) for _ in range(max(6, P["trees"] // 14))]
while placed < P["trees"] and tries < P["trees"] * 30:
    tries += 1
    cx, cy = rng.choice(clumps)
    x, y = cx + rng.gauss(0, S * 0.035), cy + rng.gauss(0, S * 0.035)
    if abs(x) > H - 12 or abs(y) > H - 12 or near_water(x, y):
        continue
    z = height_at(x, y)
    if z > tree_top or z < RIM + 0.5 or slope_at(x, y) > 26:
        continue
    # marks the spot (the forest and the thickets keep off it); with boulders the clump trees keep apart too
    # (without them, as on hill-500-b, the clumps stay exactly as they were first built)
    if not free(x, y) and P.get("boulders"):
        continue
    plant(rng, x, y, z)
    placed += 1


def bush(r_, x, y, z):
    """A low squashed double pyramid sitting in the ground (undergrowth of the thickets)."""
    r = r_.uniform(0.9, 1.8) * (1.4 if S > 600 else 1.0)
    DETAIL.append((x, y, r))
    bipyramid(T, x, y, max(z + r * 0.25, r * 0.5 + 0.01), r, r * 0.75, r * 0.5, 5, r_.uniform(0, 6.3),
              r_.choice(("leaf", "pine_light", "pine")))


def ok_spot(x, y, z_min, slope_max):
    if abs(x) > H - 12 or abs(y) > H - 12 or near_water(x, y):
        return None
    z = height_at(x, y)
    if z > tree_top or z < z_min or slope_at(x, y) > slope_max:
        return None
    return z


extra = 0
if P.get("forest"):   # the whole hill under forest, with a few round clearings (noise) and the meadow rim left open
    frng = random.Random(P["seed"] * 7 + 3)
    n_ok, tries = 0, 0
    while n_ok < P["forest"] and tries < P["forest"] * 20:
        tries += 1
        x, y = frng.uniform(-H, H), frng.uniform(-H, H)
        if noise.noise(Vector((x / 55.0, y / 55.0, 4.2)) + OFF) > 0.38:
            continue
        z = ok_spot(x, y, RIM + 1.2, 32)
        if z is None or not free(x, y):
            continue
        plant(frng, x, y, z, 1.3)
        n_ok += 1
    extra += n_ok
if P.get("foot"):   # dense thickets here and there where the slope meets the plain
    count, each, rad = P["foot"]
    trng = random.Random(P["seed"] * 13 + 5)
    band = (RIM + 0.3, RIM + P["peak"] * 0.14)
    centres, tries = [], 0
    while len(centres) < count and tries < 5000:
        tries += 1
        x, y = trng.uniform(-H * 0.9, H * 0.9), trng.uniform(-H * 0.9, H * 0.9)
        z = ok_spot(x, y, band[0], 22)
        if z is None or z > band[1] or any(math.hypot(x - a, y - b) < rad * 4 for a, b in centres):
            continue
        centres.append((x, y))
    for cx, cy in centres:
        for k in range(each):
            x, y = cx + trng.gauss(0, rad * 0.6), cy + trng.gauss(0, rad * 0.6)
            z = ok_spot(x, y, RIM, 28)
            if z is None or not free(x, y):
                continue
            plant(trng, x, y, z)
            extra += 1
        for k in range(each // 2):
            x, y = cx + trng.gauss(0, rad * 0.8), cy + trng.gauss(0, rad * 0.8)
            z = ok_spot(x, y, RIM, 30)
            if z is not None and free(x, y):
                bush(trng, x, y, z)
placed += extra
trees = T.finish()

# ----------------------------------------------------------------------------- terrain of the cells (for the game)
# Per 5 m cell, rows along three.js +z (Blender -y), columns along x: '#' where the ground rises more than 0.25 m above
# the rim or anything stands (trees, bushes, boulders, water); else a letter a..z = the highest ground of the cell in cm
# above the rim. Run-length coded ("a12#30..."). The map puts its small decorations on the free cells, lifted by that.
CELLM = 5.0
nc = round(S / CELLM)
DET = set()
for x, y, r in DETAIL:
    for col in range(math.floor((x - r + H) / CELLM), math.floor((x + r + H) / CELLM) + 1):
        for row in range(math.floor((H - y - r) / CELLM), math.floor((H - y + r) / CELLM) + 1):
            DET.add((col, row))
rows = []
for row in range(nc):
    line = []
    for col in range(nc):
        x0, y1 = -H + col * CELLM, H - row * CELLM
        top = max(height_at(min(H, x0 + a * CELLM / 2), max(-H, y1 - b * CELLM / 2)) for a in range(3) for b in range(3))
        cm = round((top - RIM) * 100)
        line.append("#" if (col, row) in DET or cm > 25 else chr(97 + max(0, cm)))
    rle, k = [], 0
    while k < nc:
        m = k
        while m < nc and line[m] == line[k]:
            m += 1
        rle.append(f"{line[k]}{m - k}")
        k = m
    rows.append("".join(rle))
terrain_path = ROOT / f"{SLUG}.terrain.json"
ROOT.mkdir(parents=True, exist_ok=True)
terrain_path.write_text(__import__("json").dumps({"cell": CELLM, "w": nc, "d": nc, "rim": RIM, "rows": rows}), encoding="utf-8")
free_cells = sum(1 for row in rows for _ in [0]) and sum(int(n) for row in rows for ch, n in __import__("re").findall(r"([a-z#])(\d+)", row) if ch != "#")

# ----------------------------------------------------------------------------- save and export
bpy.context.view_layer.update()
obs = [ground, trees] + ([water_obj] if water_obj else [])
lo = Vector((min((o.matrix_world @ Vector(c)).x for o in obs for c in o.bound_box),
             min((o.matrix_world @ Vector(c)).y for o in obs for c in o.bound_box), 0))
hi = Vector((max((o.matrix_world @ Vector(c)).x for o in obs for c in o.bound_box),
             max((o.matrix_world @ Vector(c)).y for o in obs for c in o.bound_box),
             max((o.matrix_world @ Vector(c)).z for o in obs for c in o.bound_box)))
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs}
ROOT.mkdir(parents=True, exist_ok=True)
blend_path, glb_path = ROOT / f"{SLUG}.blend", ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
for o in bpy.data.objects:
    o.select_set(o in obs)
bpy.context.view_layer.objects.active = ground
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", use_selection=True, export_apply=True,
                          export_yup=True)
print("@@JSON@@" + __import__("json").dumps({
    "slug": SLUG, "blend": str(blend_path), "glb": str(glb_path), "glb_bytes": glb_path.stat().st_size,
    "dims": [round(hi.x - lo.x, 2), round(hi.y - lo.y, 2), round(hi.z, 2)], "tris": tris, "trees": placed,
    "free_cells": free_cells, "cells": nc * nc,
}))
