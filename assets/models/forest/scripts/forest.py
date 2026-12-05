"""Forest meadow (mezo erdovel): 15 x 15 m field with a pine / broadleaf forest on its back and left sides.

Inputs : none (the scene is cleared and rebuilt from scratch).
Outputs: assets/models/forest/forest.blend
         assets/models/forest/forest.glb
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : soil slab + 1 m grass cells, footprint x -7.5..7.5, y -7.5..7.5 (exactly 15 x 15 m), grass top ~0.3 m.
         Forest (L-shaped): the back band (y > 1) and the left band (x < -3.5) with a clearing at (3.6, 4.7).
         Meadow (front right): flowers, tall-grass tufts, bushes and boulders; the forest is sparse (about 25
         trees) so the meadow floor stays visible. No path, no pond. Clearing: fallen log, stumps, mushrooms.
Style  : chunky low-poly flat colours like the other models (coal-mine, factory, loading-warehouse).
Seed   : fixed (random.Random), so the build is reproducible.
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py \
      assets/models/forest/scripts/forest.py
"""
import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

SLUG = "forest"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

HALF = 7.5
SLAB = 0.2                 # soil slab top
GZ = 0.25                  # contact level for props (below every grass cell top, so they sink in)
CLEARING = Vector((3.6, 4.7, 0.0))
CLEAR_R = 2.0


# ----------------------------------------------------------------- helpers
def srgb(r, g, b):
    def c(u):
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)


def make_mat(name, rgb, rough, metal=0.0):
    mat = bpy.data.materials.new(name)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = srgb(*rgb)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    mat.diffuse_color = (*rgb, 1.0)
    return mat


MATS = {  # name -> (rgb, roughness, metallic); order = material slot order
    "soil": ((0.30, 0.22, 0.14), 0.95, 0.0),
    "grass": ((0.32, 0.46, 0.18), 0.95, 0.0),
    "grass_light": ((0.45, 0.58, 0.22), 0.95, 0.0),
    "grass_dark": ((0.22, 0.34, 0.14), 0.95, 0.0),
    "moss": ((0.16, 0.26, 0.12), 0.95, 0.0),
    "rock": ((0.46, 0.44, 0.41), 0.90, 0.0),
    "rock_dark": ((0.32, 0.31, 0.30), 0.90, 0.0),
    "trunk": ((0.33, 0.22, 0.13), 0.90, 0.0),
    "trunk_light": ((0.62, 0.50, 0.34), 0.85, 0.0),
    "birch": ((0.82, 0.80, 0.74), 0.85, 0.0),
    "pine_dark": ((0.09, 0.26, 0.14), 0.90, 0.0),
    "pine": ((0.14, 0.35, 0.18), 0.90, 0.0),
    "pine_light": ((0.24, 0.45, 0.20), 0.90, 0.0),
    "leaf": ((0.30, 0.50, 0.16), 0.90, 0.0),
    "leaf_light": ((0.45, 0.62, 0.20), 0.90, 0.0),
    "leaf_autumn": ((0.78, 0.46, 0.12), 0.90, 0.0),
        "flower_yellow": ((0.95, 0.80, 0.15), 0.60, 0.0),
    "flower_white": ((0.95, 0.95, 0.90), 0.60, 0.0),
    "flower_purple": ((0.55, 0.30, 0.75), 0.60, 0.0),
    "flower_red": ((0.85, 0.20, 0.18), 0.60, 0.0),
    "stem": ((0.20, 0.40, 0.14), 0.90, 0.0),
    "mush_red": ((0.80, 0.15, 0.12), 0.60, 0.0),
    "mush_stem": ((0.90, 0.86, 0.75), 0.80, 0.0),
}
MI = {n: i for i, n in enumerate(MATS)}


def measure():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    cube = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts)
    bm.clear()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4,
                          radius1=1, radius2=1, depth=1)
    cone = max(v.co.z for v in bm.verts) - min(v.co.z for v in bm.verts)
    bm.free()
    return cube, cone


CUBE_SPAN, CONE_DEPTH = measure()


def tag(bm, before, mat):
    for f in bm.faces:
        if f not in before:
            f.material_index = MI[mat]


def box(bm, center, size, mat, quat=None):
    s = Vector((size[0] / CUBE_SPAN, size[1] / CUBE_SPAN, size[2] / CUBE_SPAN))
    rot = quat.to_matrix().to_4x4() if quat else Matrix.Identity(4)
    m = Matrix.Translation(center) @ rot @ Matrix.Diagonal(s.to_4d())
    before = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    tag(bm, before, mat)


def span(bm, x0, x1, y0, y1, z0, z1, mat):
    box(bm, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), mat)


def cone(bm, p0, p1, r0, r1, seg, mat):
    """Frustum from p0 (radius r0) to p1 (radius r1); r0 == r1 gives a cylinder."""
    d = Vector(p1) - Vector(p0)
    q = d.to_track_quat("Z", "Y")
    m = Matrix.Translation((Vector(p0) + Vector(p1)) / 2) @ q.to_matrix().to_4x4()
    before = set(bm.faces)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=seg,
                          radius1=r0, radius2=r1, depth=d.length / CONE_DEPTH, matrix=m)
    tag(bm, before, mat)


def cyl(bm, p0, p1, r, seg, mat):
    cone(bm, p0, p1, r, r, seg, mat)


def blob(bm, center, radii, mat, rot=0.0, u=8, v=5):
    """Low-poly ellipsoid."""
    before = set(bm.faces)
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0,
                              matrix=Matrix.Translation(center) @ Matrix.Rotation(rot, 4, "Z")
                              @ Matrix.Diagonal(Vector((radii[0], radii[1], radii[2], 1.0))))
    tag(bm, before, mat)


def add_uv(me):
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        u_i, v_i = [i for i in range(3) if i != ax]
        co = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
        us, vs = [c[u_i] for c in co], [c[v_i] for c in co]
        du, dv = max(max(us) - min(us), 1e-6), max(max(vs) - min(vs), 1e-6)
        for li, c in zip(poly.loop_indices, co):
            uv.data[li].uv = ((c[u_i] - min(us)) / du, (c[v_i] - min(vs)) / dv)


def finish(name, bm, mats, col):
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    used = sorted({f.material_index for f in bm.faces})
    for f in bm.faces:
        f.material_index = used.index(f.material_index)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    add_uv(me)
    me.validate(clean_customdata=False)
    ob = bpy.data.objects.new(name, me)
    for i in used:
        ob.data.materials.append(mats[i])
    col.objects.link(ob)
    return ob


# ----------------------------------------------------------------- layout rules
def in_forest(x, y):
    return y > 1.0 or x < -3.5


def blocked(x, y, margin=0.0):
    """True where trees/props must not stand: the clearing."""
    return math.hypot(x - CLEARING.x, y - CLEARING.y) < CLEAR_R + margin


def noise(x, y):
    return (math.sin(1.7 * x + 0.4) * math.cos(1.3 * y - 0.2) + 0.6 * math.sin(0.55 * x - 0.8 * y + 1.0))


# ----------------------------------------------------------------- parts
def build_ground(mats, col):
    bm = bmesh.new()
    span(bm, -HALF, HALF, -HALF, HALF, 0.0, SLAB, "soil")
    for i in range(15):
        for j in range(15):
            x0, y0 = -HALF + i, -HALF + j
            cx, cy = x0 + 0.5, y0 + 0.5
            n = noise(cx, cy)
            top = SLAB + 0.06 + (0.0, 0.03, 0.06)[int((n + 2.0) * 1.5) % 3]
            if in_forest(cx, cy):
                m = "moss" if n > 0.7 else ("grass_dark" if n > -0.4 else "grass")
            else:
                m = "grass_light" if n > 0.5 else ("grass" if n > -0.6 else "grass_dark")
            span(bm, x0, x0 + 1.0, y0, y0 + 1.0, SLAB, top, m)
    return finish("SM_Forest_Ground", bm, mats, col)


def pine(bm, x, y, s, tone):
    cyl(bm, (x, y, GZ - 0.02), (x, y, GZ + 1.3 * s), 0.13 * s, 6, "trunk")
    tiers = ((1.45, 0.8, 2.6), (1.15, 1.8, 3.6), (0.82, 2.7, 4.5), (0.5, 3.5, 5.2))
    mats_ = ("pine_dark", "pine", "pine_light")
    for k, (r, a0, a1) in enumerate(tiers):
        cone(bm, (x, y, GZ + a0 * s), (x, y, GZ + a1 * s), r * s, 0.0, 8, mats_[(tone + k) % 3 if k % 2 else tone % 2])


def broadleaf(bm, x, y, s, tone, birch):
    trunk = "birch" if birch else "trunk"
    cyl(bm, (x, y, GZ - 0.02), (x, y, GZ + 2.0 * s), 0.14 * s, 6, trunk)
    mats_ = ("leaf", "leaf_light", "leaf_autumn") if tone == 2 else ("leaf", "leaf_light", "leaf")
    blob(bm, (x, y, GZ + 2.9 * s), (1.35 * s, 1.35 * s, 1.1 * s), mats_[tone % 3], rot=x, u=8, v=5)
    blob(bm, (x + 0.55 * s, y + 0.2 * s, GZ + 2.4 * s), (0.9 * s, 0.9 * s, 0.75 * s), mats_[(tone + 1) % 3], rot=y, u=7, v=4)
    blob(bm, (x - 0.5 * s, y - 0.3 * s, GZ + 3.3 * s), (0.85 * s, 0.85 * s, 0.7 * s), mats_[(tone + 2) % 3], rot=x + y, u=7, v=4)


def build_trees(mats, col):
    pines, broads = bmesh.new(), bmesh.new()
    rng = random.Random(42)
    placed = []
    for _ in range(8000):
        if len(placed) >= 26:
            break
        x, y = rng.uniform(-HALF + 0.6, HALF - 0.6), rng.uniform(-HALF + 0.6, HALF - 0.6)
        if min((x + HALF) % 1.0, 1.0 - (x + HALF) % 1.0) < 0.2:      # keep trunks off the grass-cell seams
            x += 0.25
        if min((y + HALF) % 1.0, 1.0 - (y + HALF) % 1.0) < 0.2:
            y += 0.25
        meadow_ok = (not in_forest(x, y)) and rng.random() < 0.012          # a few lone trees in the meadow
        if not (in_forest(x, y) or meadow_ok) or blocked(x, y, 0.3):
            continue
        is_pine = rng.random() < 0.62
        unit = 1.5 if is_pine else 1.75            # canopy radius per unit scale (keeps the crown inside 15 x 15 m)
        s = min(rng.uniform(0.8, 1.35), (HALF - max(abs(x), abs(y))) / unit)
        if s < 0.6:
            continue
        r = 0.95 * s
        if any(math.hypot(x - px, y - py) < (r + pr) * 1.3 for px, py, pr in placed):
            continue
        placed.append((x, y, r))
        if is_pine:
            pine(pines, x, y, s, rng.randint(0, 2))
        else:
            broadleaf(broads, x, y, s * 0.95, rng.randint(0, 2), rng.random() < 0.3)
    return [finish("SM_Forest_Pines", pines, mats, col), finish("SM_Forest_Broadleaf", broads, mats, col)], len(placed)


def build_props(mats, col):
    bm = bmesh.new()
    rng = random.Random(8)
    # boulders: along the meadow edge and in the forest
    for (x, y, s) in ((-2.2, -5.6, 0.9), (-2.0, -2.2, 0.6), (5.8, -5.6, 1.0), (6.3, 0.2, 0.7), (-5.2, -3.2, 0.8),
                      (-6.0, 3.4, 1.0), (1.2, 6.2, 0.7), (5.5, 6.2, 0.9), (0.3, -0.3, 0.45)):
        if blocked(x, y, -0.4) and (x, y) != (0.3, -0.3):
            continue
        q = Quaternion((0, 0, 1), rng.uniform(0, math.pi)) @ Quaternion((1, 0, 0), rng.uniform(-0.15, 0.15))
        box(bm, (x, y, GZ + s * 0.28), (s * 1.3, s, s * 0.85), "rock_dark" if s > 0.85 else "rock", quat=q)
        if s > 0.7:
            box(bm, (x + s * 0.55, y + s * 0.3, GZ + s * 0.12), (s * 0.6, s * 0.5, s * 0.4), "rock", quat=q)
    # clearing: fallen log, stumps, mushrooms
    cx, cy = CLEARING.x, CLEARING.y
    cyl(bm, (cx - 1.3, cy - 0.2, GZ + 0.28), (cx + 0.7, cy + 0.55, GZ + 0.3), 0.28, 8, "trunk")
    cyl(bm, (cx - 1.29, cy - 0.2, GZ + 0.28), (cx - 1.25, cy - 0.2, GZ + 0.29), 0.2, 8, "trunk_light")
    for (dx, dy, r, h) in ((0.9, -0.9, 0.3, 0.45), (-0.2, 0.9, 0.24, 0.3)):
        cyl(bm, (cx + dx, cy + dy, GZ - 0.02), (cx + dx, cy + dy, GZ + h), r, 8, "trunk")
        cyl(bm, (cx + dx, cy + dy, GZ + h), (cx + dx, cy + dy, GZ + h + 0.03), r * 0.8, 8, "trunk_light")
    for (x, y, s) in ((cx - 0.4, cy - 1.0, 1.0), (cx - 0.1, cy - 1.15, 0.7), (cx + 1.3, cy + 0.6, 0.9), (-3.0, 4.2, 0.8),
                      (-5.2, -0.4, 1.0), (-4.8, -0.7, 0.7)):
        cyl(bm, (x, y, GZ - 0.02), (x, y, GZ + 0.22 * s), 0.05 * s, 6, "mush_stem")
        cone(bm, (x, y, GZ + 0.18 * s), (x, y, GZ + 0.34 * s), 0.17 * s, 0.03 * s, 7, "mush_red")
    # bushes
    placed = []
    for _ in range(3000):
        if len(placed) >= 16:
            break
        x, y = rng.uniform(-HALF + 0.6, HALF - 0.6), rng.uniform(-HALF + 0.6, HALF - 0.6)
        if blocked(x, y, 0.2) or any(math.hypot(x - a, y - b) < 1.3 for a, b in placed):
            continue
        placed.append((x, y))
        r = rng.uniform(0.35, 0.6)
        blob(bm, (x, y, GZ + r * 0.45), (r, r, r * 0.7), ("leaf", "leaf_light", "pine")[rng.randint(0, 2)],
             rot=rng.uniform(0, 3), u=7, v=4)
    return finish("SM_Forest_Props", bm, mats, col)


def build_plants(mats, col):
    bm = bmesh.new()
    rng = random.Random(19)
    heads = ("flower_yellow", "flower_white", "flower_purple", "flower_red")
    n = 0
    for _ in range(4000):
        if n >= 60:
            break
        x, y = rng.uniform(-HALF + 0.4, HALF - 0.4), rng.uniform(-HALF + 0.4, HALF - 0.4)
        if in_forest(x, y) and rng.random() > 0.15:
            continue
        if blocked(x, y, 0.1):
            continue
        n += 1
        h = rng.uniform(0.22, 0.42)
        cyl(bm, (x, y, GZ - 0.035), (x, y, GZ + h), 0.012, 4, "stem")
        hm = heads[rng.randint(0, 3)]
        box(bm, (x, y, GZ + h + 0.025), (0.1, 0.1, 0.06), hm, quat=Quaternion((0, 0, 1), rng.uniform(0, 1.5)))
        box(bm, (x, y, GZ + h + 0.04), (0.04, 0.04, 0.06), "flower_yellow" if hm != "flower_yellow" else "flower_red")
    for _ in range(2000):
        if n >= 110:
            break
        x, y = rng.uniform(-HALF + 0.3, HALF - 0.3), rng.uniform(-HALF + 0.3, HALF - 0.3)
        if blocked(x, y, 0.0):
            continue
        n += 1
        for k, (dx, dy, hh) in enumerate(((0, 0, 0.30), (0.09, 0.03, 0.22), (-0.07, 0.07, 0.25))):
            cone(bm, (x + dx, y + dy, GZ - 0.035 - 0.004 * k), (x + dx, y + dy, GZ + hh), 0.06, 0.0, 4, "grass_light" if in_forest(x, y) is False else "grass")
    return finish("SM_Forest_Plants", bm, mats, col)


def main():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.collections, bpy.data.lights,
                  bpy.data.cameras):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    col = bpy.data.collections.new("Forest")
    sc.collection.children.link(col)
    mats = [make_mat("M_" + n.title().replace("_", ""), *v) for n, v in MATS.items()]

    objs = [build_ground(mats, col)]
    tree_objs, n_trees = build_trees(mats, col)
    objs += tree_objs
    objs += [build_props(mats, col), build_plants(mats, col)]
    bpy.context.view_layer.update()

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    os.makedirs(ROOT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    for o in bpy.data.objects:
        o.select_set(False)
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True)
    lo = Vector((min((o.matrix_world @ Vector(c))[i] for o in meshes for c in o.bound_box) for i in range(3)))
    hi = Vector((max((o.matrix_world @ Vector(c))[i] for o in meshes for c in o.bound_box) for i in range(3)))
    print("@@JSON@@" + json.dumps({
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH), "trees": n_trees,
        "tris": {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes},
        "size": [round(h - l, 3) for h, l in zip(hi, lo)], "min": [round(v, 3) for v in lo],
        "max": [round(v, 3) for v in hi],
    }))


if __name__ == "__main__":
    main()
