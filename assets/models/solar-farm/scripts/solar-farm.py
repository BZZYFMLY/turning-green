"""Build a 10 x 15 m solar farm filled with many small tilted panels (same style as solar-farm).

Inputs : none (the scene is cleared and rebuilt from scratch).
Outputs: assets/models/solar-farm/solar-farm.blend
         assets/models/solar-farm/solar-farm.glb
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : plot centred on the origin, X -5..5 (10 m), Y -7.5..7.5 (15 m), gravel top at z=0.10.
         South (-Y) = gate side with a concrete walkway through the field (x -0.45..0.45).
         14 rows x 2 blocks x 5 small panels (0.66 x 0.44 m, tilted 30 deg towards the south).
         North strip: two inverter cabinets and a transformer box on concrete pads.
Style  : flat low-poly colours like the other models (green trafo paint, galvanised steel,
         yellow safety details, blue PV glass).
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py -- \
      assets/models/solar-farm/scripts/solar-farm.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

SLUG = "solar-farm"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

PX, PY = 10.0, 15.0
Z0 = 0.10                      # gravel top
PW, PL, PT = 0.66, 0.44, 0.04  # panel width (x), slope length, frame thickness
TILT = math.radians(30)
CL = 0.50                      # clearance of the lower panel edge above the gravel
PITCH_X, PITCH_Y = 0.70, 0.78
COLS, ROWS = 5, 14
AISLE = 0.45                   # half width of the walkway

MATS = {
    "gravel": ((0.42, 0.40, 0.36), 0.92, 0.0),
    "concrete": ((0.62, 0.61, 0.57), 0.82, 0.0),
    "frame": ((0.70, 0.72, 0.74), 0.40, 0.9),
    "pv": ((0.09, 0.17, 0.38), 0.15, 0.2),
    "cell": ((0.78, 0.80, 0.82), 0.35, 0.8),
    "steel": ((0.74, 0.75, 0.73), 0.38, 1.0),
    "dark": ((0.17, 0.18, 0.20), 0.50, 0.3),
    "paint": ((0.16, 0.34, 0.26), 0.48, 0.0),
    "cabinet": ((0.80, 0.81, 0.80), 0.45, 0.1),
    "yellow": ((0.90, 0.74, 0.16), 0.50, 0.0),
    "ceramic": ((0.78, 0.84, 0.88), 0.22, 0.0),
    "lamp": ((1.00, 0.85, 0.50), 0.30, 0.0),
}
MI = {n: i for i, n in enumerate(MATS)}


def srgb(r, g, b):
    def c(u):
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), 1.0)


def make_mat(name, rgb, rough, metal):
    mat = bpy.data.materials.new(name)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = srgb(*rgb)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    mat.diffuse_color = (*rgb, 1.0)
    return mat


def measure():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    cube = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts)
    bm.clear()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=1, radius2=1, depth=1)
    cone = max(v.co.z for v in bm.verts) - min(v.co.z for v in bm.verts)
    bm.free()
    return cube, cone


CUBE_SPAN, CONE_DEPTH = measure()


def box(bm, center, size, mat, quat=None):
    s = Vector((size[0] / CUBE_SPAN, size[1] / CUBE_SPAN, size[2] / CUBE_SPAN))
    rot = quat.to_matrix().to_4x4() if quat else Matrix.Identity(4)
    m = Matrix.Translation(center) @ rot @ Matrix.Diagonal(s.to_4d())
    before = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    for f in bm.faces:
        if f not in before:
            f.material_index = MI[mat]


def span(bm, x0, x1, y0, y1, z0, z1, mat):
    box(bm, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), mat)


def cyl(bm, p0, p1, radius, segments, mat):
    d = Vector(p1) - Vector(p0)
    q = d.to_track_quat("Z", "Y")
    m = Matrix.Translation((Vector(p0) + Vector(p1)) / 2) @ q.to_matrix().to_4x4()
    before = set(bm.faces)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=segments, radius1=radius,
                          radius2=radius, depth=d.length / CONE_DEPTH, matrix=m)
    for f in bm.faces:
        if f not in before:
            f.material_index = MI[mat]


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
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    used = sorted({f.material_index for f in bm.faces})     # keep only the slots in use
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


# ----------------------------------------------------------------- field geometry
def block_x0(block):
    """Left edge of the first panel of a block (-1 = west, +1 = east)."""
    return AISLE if block > 0 else -AISLE - COLS * PITCH_X


def row_y0(r):
    return -6.70 + r * PITCH_Y


def build_ground(mats, col):
    bm = bmesh.new()
    span(bm, -PX / 2, PX / 2, -PY / 2, PY / 2, 0.0, Z0, "gravel")
    span(bm, -AISLE, AISLE, -7.4, 4.95, 0.09, 0.12, "concrete")      # walkway through the field
    span(bm, -AISLE, AISLE, 5.3, 5.6, 0.09, 0.12, "concrete")        # walkway to the pads
    span(bm, -3.15, -0.65, 5.7, 7.05, 0.085, 0.13, "concrete")       # inverter pad
    span(bm, 1.55, 4.15, 5.5, 7.05, 0.085, 0.13, "concrete")         # transformer pad
    for sx in (-1, 1):                                               # light pole feet (front corners)
        span(bm, sx * 4.25 - 0.25, sx * 4.25 + 0.25, -7.0, -6.5, 0.085, 0.13, "concrete")
    return finish("SM_Solar_Ground", bm, mats, col)


def build_panels(mats, col):
    bm = bmesh.new()
    cosa, sina = math.cos(TILT), math.sin(TILT)
    q = Quaternion((1, 0, 0), TILT)
    n = Vector((0, -sina, cosa))
    for r in range(ROWS):
        y0 = row_y0(r)
        for block in (-1, 1):
            for c in range(COLS):
                xc = block_x0(block) + (c + 0.5) * PITCH_X
                center = Vector((xc, y0, Z0 + CL)) + Vector((0, PL / 2 * cosa, PL / 2 * sina))
                box(bm, center, (PW, PL, PT), "frame", q)
                box(bm, center + n * 0.005, (PW - 0.06, PL - 0.06, 0.056), "pv", q)
                box(bm, center + n * 0.005, (0.012, PL - 0.08, 0.070), "cell", q)   # long divider
                box(bm, center + n * 0.005, (PW - 0.08, 0.012, 0.064), "cell", q)   # cross divider
    return finish("SM_Solar_Panels", bm, mats, col)


def build_racks(mats, col):
    bm = bmesh.new()
    cosa, sina = math.cos(TILT), math.sin(TILT)
    q = Quaternion((1, 0, 0), TILT)
    n = Vector((0, -sina, cosa))
    for r in range(ROWS):
        y0 = row_y0(r)
        for block in (-1, 1):
            x0 = block_x0(block)
            x1 = x0 + COLS * PITCH_X
            for u in (0.2 * PL, 0.8 * PL):
                p = Vector((0, y0, Z0 + CL)) + Vector((0, u * cosa, u * sina)) + n * -0.04
                box(bm, ((x0 + x1) / 2, p.y, p.z), (x1 - x0 - 0.08, 0.06, 0.05), "steel", q)   # rail
                for k in (0.5, COLS - 0.5):                                                    # posts
                    span(bm, x0 + k * PITCH_X - 0.025, x0 + k * PITCH_X + 0.025, p.y - 0.025,
                         p.y + 0.025, Z0 - 0.01, p.z, "steel")
    for block in (-1, 1):                                    # cable tray behind the field
        x0 = block_x0(block)
        span(bm, x0, x0 + COLS * PITCH_X, 4.62, 4.82, 0.095, 0.16, "dark")
    for x in (-2.5, -1.2, 2.9):                              # conduits to the equipment
        cyl(bm, (x, 4.72, 0.14), (x, 5.7, 0.14), 0.04, 8, "dark")
    return finish("SM_Solar_Racks", bm, mats, col)


def inverter(bm, cx, cy):
    span(bm, cx - 0.5, cx + 0.5, cy - 0.25, cy + 0.25, 0.12, 1.62, "cabinet")
    span(bm, cx - 0.55, cx + 0.55, cy - 0.30, cy + 0.30, 1.62, 1.70, "steel")        # hood
    span(bm, cx - 0.42, cx + 0.42, cy - 0.28, cy - 0.20, 0.30, 1.40, "dark")         # front door
    span(bm, cx - 0.30, cx + 0.30, cy - 0.31, cy - 0.27, 1.05, 1.25, "yellow")       # warning label
    for k in range(4):                                                                # side vents
        z = 0.45 + k * 0.12
        span(bm, cx - 0.53, cx - 0.47, cy - 0.12, cy + 0.12, z, z + 0.04, "dark")
        span(bm, cx + 0.47, cx + 0.53, cy - 0.12, cy + 0.12, z, z + 0.04, "dark")


def transformer(bm, cx, cy):
    span(bm, cx - 0.85, cx + 0.85, cy - 0.55, cy + 0.55, 0.13, 1.33, "paint")
    span(bm, cx - 0.90, cx + 0.90, cy - 0.60, cy + 0.60, 1.33, 1.41, "steel")        # lid
    for k in range(6):                                                                # cooling fins
        y = cy - 0.45 + k * 0.18
        span(bm, cx - 0.99, cx - 0.80, y - 0.03, y + 0.03, 0.30, 1.20, "paint")
        span(bm, cx + 0.80, cx + 0.99, y - 0.03, y + 0.03, 0.30, 1.20, "paint")
    for x in (-0.45, 0.0, 0.45):                                                      # bushings
        cyl(bm, (cx + x, cy, 1.39), (cx + x, cy, 1.85), 0.045, 8, "ceramic")
        for i in range(4):
            z = 1.50 + i * 0.1
            cyl(bm, (cx + x, cy, z), (cx + x, cy, z + 0.04), 0.11, 8, "ceramic")
        cyl(bm, (cx + x, cy, 1.83), (cx + x, cy, 1.90), 0.06, 8, "steel")
    span(bm, cx - 0.30, cx + 0.30, cy - 0.64, cy - 0.59, 0.70, 0.95, "yellow")       # warning plate


def build_equipment(mats, col):
    bm = bmesh.new()
    inverter(bm, -2.5, 6.3)
    inverter(bm, -1.2, 6.3)
    transformer(bm, 2.9, 6.2)
    for sx in (-1, 1):                                                                # light poles
        px = sx * 4.25
        cyl(bm, (px, -6.75, 0.12), (px, -6.75, 3.4), 0.06, 8, "steel")
        span(bm, px, px - sx * 0.5, -6.80, -6.70, 3.30, 3.38, "steel")                # arm towards the field
        span(bm, px - sx * 0.6, px - sx * 0.4, -6.85, -6.65, 3.22, 3.34, "lamp")
    return finish("SM_Solar_Equipment", bm, mats, col)


def build_fence(mats, col):
    bm = bmesh.new()
    ex, ey, gate_hw = PX / 2 - 0.20, PY / 2 - 0.20, 0.85
    posts = set()

    def run(p0, p1):
        n = max(1, int(round((Vector(p1) - Vector(p0)).length / 1.6)))
        pts = [Vector(p0).lerp(Vector(p1), i / n) for i in range(n + 1)]
        for p in pts:
            key = (round(p.x, 3), round(p.y, 3))
            if key not in posts:
                posts.add(key)
                span(bm, p.x - 0.035, p.x + 0.035, p.y - 0.035, p.y + 0.035, 0.04, 1.24, "steel")
        a, b = pts[0], pts[-1]
        for z in (0.38, 0.78, 1.12):                         # one continuous rail per run
            z += 0.0 if a.y == b.y else 0.03                 # x- and y-runs differ so corners never share a plane
            span(bm, min(a.x, b.x) - 0.0125, max(a.x, b.x) + 0.0125, min(a.y, b.y) - 0.0125,
                 max(a.y, b.y) + 0.0125, z - 0.0125, z + 0.0125, "steel")

    run((-ex, -ey), (-gate_hw, -ey))
    run((gate_hw, -ey), (ex, -ey))
    run((-ex, ey), (ex, ey))
    run((-ex, -ey), (-ex, ey))
    run((ex, -ey), (ex, ey))
    span(bm, -gate_hw + 0.03, gate_hw - 0.03, -ey - 0.02, -ey + 0.02, 0.16, 1.16, "yellow")   # gate leaf
    return finish("SM_Solar_Fence", bm, mats, col)


def main():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.collections,
                  bpy.data.lights, bpy.data.cameras):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    col = bpy.data.collections.new("SolarFarm")
    sc.collection.children.link(col)
    mats = [make_mat("M_" + n.title().replace("_", ""), *v) for n, v in MATS.items()]

    ground = build_ground(mats, col)
    build_panels(mats, col)
    build_racks(mats, col)
    build_equipment(mats, col)
    build_fence(mats, col)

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
    print("@@JSON@@" + json.dumps({
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "ground_m": [round(v, 3) for v in ground.dimensions[:2]],
        "tris": {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes},
        "dimensions": {o.name: [round(v, 3) for v in o.dimensions] for o in meshes},
    }))
    assert abs(ground.dimensions.x - PX) < 1e-3 and abs(ground.dimensions.y - PY) < 1e-3


if __name__ == "__main__":
    main()
