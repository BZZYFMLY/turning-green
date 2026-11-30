"""5 x 5 m meadow with a few sparsely scattered bushes.

Inputs : none (the scene is cleared and rebuilt from scratch; the scatter is seeded, so it is reproducible).
Outputs: assets/models/bush-field/bush-field.blend
         assets/models/bush-field/bush-field.glb
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : plot centred on the origin, X -2.5..2.5, Y -2.5..2.5, grass top at z = 0.10.
         7 bushes (each a clump of 4-7 flattened low-poly blobs in two greens, some with red berries),
         at least 1.1 m apart; a bush never reaches over the edge of the plot, plus a few grass tufts and pebbles.
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/bush-field/scripts/bush-field.py
"""
import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

SLUG = "bush-field"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

SIZE = 5.0
GZ = 0.10                     # grass top
N_BUSHES, MIN_DIST, EDGE = 7, 1.1, 0.80
SEED = 1

MATS = {
    "grass": ((0.30, 0.46, 0.17), 0.95, 0.0),
    "soil": ((0.30, 0.22, 0.14), 0.95, 0.0),
    "leaf_dark": ((0.12, 0.34, 0.12), 0.85, 0.0),
    "leaf_light": ((0.24, 0.48, 0.16), 0.85, 0.0),
    "berry": ((0.75, 0.10, 0.12), 0.45, 0.0),
    "tuft": ((0.42, 0.58, 0.22), 0.90, 0.0),
    "stone": ((0.52, 0.51, 0.48), 0.90, 0.0),
}
MI = {n: i for i, n in enumerate(MATS)}


def srgb(r, g, b):
    def c(u):
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)


def make_mat(name, rgb, rough, metal):
    mat = bpy.data.materials.new("M_" + name.title().replace("_", ""))
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = srgb(*rgb)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    mat.diffuse_color = (*rgb, 1.0)
    return mat


def _cube_span():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    s = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts)
    bm.free()
    return s


CUBE_SPAN = _cube_span()


def tag(bm, before, mat):
    for f in [f for f in bm.faces if f not in before]:
        f.material_index = MI[mat]


def box(bm, x0, x1, y0, y1, z0, z1, mat):
    s = Matrix.Diagonal(Vector(((x1 - x0) / CUBE_SPAN, (y1 - y0) / CUBE_SPAN, (z1 - z0) / CUBE_SPAN, 1.0)))
    before = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ s)
    tag(bm, before, mat)


def blob(bm, center, radii, mat, rot=0.0, subdiv=2, tilt=(0.0, 0.0)):
    """Flattened ico-sphere with a little random vertex noise (the caller passes an RNG-driven jitter)."""
    before = set(bm.faces)
    m = Matrix.Translation(center) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Rotation(tilt[0], 4, "X")         @ Matrix.Rotation(tilt[1], 4, "Y") @ Matrix.Diagonal(Vector((*radii, 1.0)))
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0, matrix=m)
    tag(bm, before, mat)


def scatter(rng):
    pts, tries = [], 0
    lim = SIZE / 2 - EDGE
    while len(pts) < N_BUSHES and tries < 5000:
        tries += 1
        p = (rng.uniform(-lim, lim), rng.uniform(-lim, lim))
        if all(math.hypot(p[0] - q[0], p[1] - q[1]) >= MIN_DIST for q in pts):
            pts.append(p)
    return pts


def bush(bm, rng, cx, cy, scale, berries):
    n = rng.randint(4, 7)
    spots = []
    for i in range(n):
        a = rng.uniform(0, 2 * math.pi)
        d = rng.uniform(0.0, 0.25) * scale if i else 0.0
        r = rng.uniform(0.30, 0.46) * scale
        spots.append((cx + d * math.cos(a), cy + d * math.sin(a), r))
    blobs = []
    for i, (x, y, r) in enumerate(spots):
        zr = r * rng.uniform(0.78, 0.92)
        z = GZ - rng.uniform(0.02, 0.14) * r + zr   # blob bottom sits just under the grass top (varied)
        mat = "leaf_dark" if i % 2 == 0 else "leaf_light"
        blob(bm, (x, y, z), (r, r, zr), mat, rng.uniform(0, math.pi),
             tilt=(rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3)))
        blobs.append((x, y, z, r, zr))
    if berries:                                      # berries sit on the surface, never inside another blob
        want, tries = rng.randint(3, 6), 0
        while want and tries < 80:
            tries += 1
            own = rng.randrange(len(blobs))
            x, y, z, r, zr = blobs[own]
            a, e = rng.uniform(0, 2 * math.pi), rng.uniform(0.2, 1.2)
            px = x + (r + 0.005) * math.cos(e) * math.cos(a)
            py = y + (r + 0.005) * math.cos(e) * math.sin(a)
            pz = z + (zr + 0.005) * math.sin(e)
            if any(((px - bx) / (br + 0.01)) ** 2 + ((py - by) / (br + 0.01)) ** 2 + ((pz - bz) / (bzr + 0.01)) ** 2 < 1.0
                   for k, (bx, by, bz, br, bzr) in enumerate(blobs) if k != own):
                continue
            blob(bm, (px, py, pz), (0.035,) * 3, "berry", subdiv=1)
            want -= 1


def tuft(bm, rng, x, y):
    for k in range(rng.randint(4, 6)):
        a = rng.uniform(0, 2 * math.pi)
        h = rng.uniform(0.10, 0.20)
        before = set(bm.faces)
        d = rng.uniform(0.0, 0.05)
        m = Matrix.Translation((x + d * math.cos(a), y + d * math.sin(a), GZ + h / 2 - 0.01)) \
            @ Matrix.Rotation(rng.uniform(-0.3, 0.3), 4, rng.choice("XY")) @ Matrix.Rotation(rng.uniform(0, 1.5), 4, "Z")
        bmesh.ops.create_cone(bm, cap_ends=False, cap_tris=False, segments=4, radius1=0.022, radius2=0.0,
                              depth=h, matrix=m)
        tag(bm, before, "tuft")


def separate_coplanar(bm, shift=0.004, passes=3):
    """Push the later island of every coplanar, same-facing, overlapping face pair out by `shift` m
    along the face normal, so nothing z-fights. Returns the number of islands moved."""
    import numpy as np
    moved = 0
    for _ in range(passes):
        bm.faces.ensure_lookup_table()
        faces = list(bm.faces)
        island = {}
        n_isl = 0
        for f in faces:
            if f.index in island:
                continue
            stack = [f]
            island[f.index] = n_isl
            while stack:
                c = stack.pop()
                for e in c.edges:
                    for g in e.link_faces:
                        if g.index not in island:
                            island[g.index] = n_isl
                            stack.append(g)
            n_isl += 1
        isl = np.array([island[f.index] for f in faces])
        nrm = np.array([f.normal[:] for f in faces])
        cen = np.array([f.calc_center_median()[:] for f in faces])
        lo = np.array([np.min([v.co[:] for v in f.verts], axis=0) for f in faces])
        hi = np.array([np.max([v.co[:] for v in f.verts], axis=0) for f in faces])
        push = {}
        for i in range(len(faces)):
            d = nrm[i + 1:] @ nrm[i]
            cand = np.where((d > 0.999) & (isl[i + 1:] != isl[i]))[0] + i + 1
            for j in cand:
                if abs(nrm[i] @ (cen[i] - cen[j])) > 1.5e-3:
                    continue
                ov = np.minimum(hi[i], hi[j]) - np.maximum(lo[i], lo[j])
                ax = int(np.argmax(np.abs(nrm[i])))
                if (np.delete(ov, ax) > 1e-3).all():
                    later = isl[j]
                    vec = push.setdefault(later, np.zeros(3))
                    if abs(vec @ nrm[i]) < shift * 0.5:          # not already pushed along this normal
                        push[later] = vec + nrm[i] * shift
        if not push:
            break
        bm.verts.index_update()
        done = set()
        for f in faces:
            vec = push.get(island[f.index])
            if vec is None:
                continue
            for v in f.verts:
                if v.index not in done:
                    done.add(v.index)
                    v.co += Vector(vec.tolist())
        moved += len(push)
    return moved


def add_uv(me):
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        u_i, v_i = [i for i in range(3) if i != ax]
        co = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
        us, vs = [c[u_i] for c in co], [c[v_i] for c in co]
        du, dv = max(max(us) - min(us), 1e-6), max(max(vs) - min(vs), 1e-6)
        for li, c in zip(poly.loop_indices, co):
            uv.data[li].uv = ((c[u_i] - min(us)) / du, (c[v_i] - min(vs)) / dv)


def main():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.collections):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    col = bpy.data.collections.new("BushField")
    sc.collection.children.link(col)
    mats = [make_mat(n, *v) for n, v in MATS.items()]

    rng = random.Random(SEED)
    bm = bmesh.new()
    box(bm, -SIZE / 2, SIZE / 2, -SIZE / 2, SIZE / 2, 0.0, 0.06, "soil")                 # soil layer
    box(bm, -SIZE / 2, SIZE / 2, -SIZE / 2, SIZE / 2, 0.06, GZ, "grass")                # grass layer
    spots = scatter(rng)
    for i, (x, y) in enumerate(spots):
        bush(bm, rng, x, y, rng.uniform(0.7, 1.05), berries=(i % 2 == 0))
    placed = list(spots)
    for _ in range(14):                                                                 # grass tufts
        for _ in range(50):
            p = (rng.uniform(-2.3, 2.3), rng.uniform(-2.3, 2.3))
            if all(math.hypot(p[0] - q[0], p[1] - q[1]) > 0.55 for q in placed):
                placed.append(p)
                tuft(bm, rng, *p)
                break
    for _ in range(5):                                                                  # pebbles
        p = (rng.uniform(-2.3, 2.3), rng.uniform(-2.3, 2.3))
        if all(math.hypot(p[0] - q[0], p[1] - q[1]) > 0.7 for q in spots):
            r = rng.uniform(0.05, 0.10)
            blob(bm, (p[0], p[1], GZ + r * 0.25), (r, r * 0.8, r * 0.55), "stone", rng.uniform(0, 3), subdiv=1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    moved = separate_coplanar(bm, shift=0.006, passes=6)   # nudge accidental coplanar blob facets apart (4 mm)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if e.is_manifold and e.calc_face_angle(0.0) > math.radians(50):
            e.smooth = False
    me = bpy.data.meshes.new("SM_BushField")
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    add_uv(me)
    me.update()
    ob = bpy.data.objects.new("SM_BushField", me)
    col.objects.link(ob)

    os.makedirs(ROOT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    for o in bpy.data.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True, export_apply=True,
                              export_yup=True)
    print("@@JSON@@" + json.dumps({
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "dimensions_m": [round(v, 3) for v in ob.dimensions],
        "tris": sum(len(p.vertices) - 2 for p in me.polygons), "bushes": len(spots), "islands_separated": moved,
        "bush_xy": [[round(a, 2), round(b, 2)] for a, b in spots]}))
    assert abs(ob.dimensions.x - SIZE) < 1e-3 and abs(ob.dimensions.y - SIZE) < 1e-3, ob.dimensions


if __name__ == "__main__":
    main()
