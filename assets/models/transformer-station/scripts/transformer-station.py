"""Build the 10 x 10 m transformer station: 2 buildings + 1 large lattice pylon.

Inputs : none (the scene is cleared and rebuilt from scratch).
Outputs: assets/models/transformer-station/transformer-station.blend
         assets/models/transformer-station/transformer-station.glb
Units  : 1 Blender unit = 1 m, Z-up in Blender (glTF export converts to Y-up).
Layout : plot centred on the origin, X -5..5, Y -5..5 (south = -Y = gate side).
         Ground top z=0.10; buildings and tower stand on concrete slabs.
         Hall A (transformer hall, NW), Hall B (control house, SW), pylon (NE);
         everything, including the pylon crossarms, stays inside the 10 x 10 m plot.
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py -- \
      assets/models/transformer-station/scripts/transformer-station.py
(run_in_blender executes this file with __name__ == "__main__".)
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

SLUG = "transformer-station"
PLOT = 10.0
GROUND_TOP = 0.10
PAD_TOP = 0.18

try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:  # executed through exec() without __file__
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")


# ----------------------------------------------------------------- helpers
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


def _measure():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    cube = max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts)
    bm.clear()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4,
                          radius1=1, radius2=1, depth=1)
    cone = max(v.co.z for v in bm.verts) - min(v.co.z for v in bm.verts)
    bm.free()
    return cube, cone


CUBE_SPAN, CONE_DEPTH = _measure()


def _tag(bm, before, mat):
    for f in bm.faces:
        if f not in before:
            f.material_index = mat


def add_box(bm, center, size, mat, quat=None):
    scale = Vector((size[0] / CUBE_SPAN, size[1] / CUBE_SPAN, size[2] / CUBE_SPAN))
    rot = quat.to_matrix().to_4x4() if quat else Matrix.Identity(4)
    matrix = Matrix.Translation(center) @ rot @ Matrix.Diagonal(scale.to_4d())
    before = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0, matrix=matrix)
    _tag(bm, before, mat)


def add_beam(bm, p0, p1, sx, sy, mat):
    d = Vector(p1) - Vector(p0)
    if d.length < 1e-4:
        return
    quat = d.to_track_quat("Z", "Y")
    add_box(bm, (Vector(p0) + Vector(p1)) / 2, (sx, sy, d.length), mat, quat)


def add_cyl(bm, p0, p1, radius, segments, mat):
    d = Vector(p1) - Vector(p0)
    if d.length < 1e-4:
        return
    quat = d.to_track_quat("Z", "Y")
    matrix = Matrix.Translation((Vector(p0) + Vector(p1)) / 2) @ quat.to_matrix().to_4x4()
    before = set(bm.faces)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=segments,
                          radius1=radius, radius2=radius,
                          depth=d.length / CONE_DEPTH, matrix=matrix)
    _tag(bm, before, mat)


def add_uv(me):
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        u_i, v_i = [i for i in range(3) if i != ax]
        coords = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
        us, vs = [c[u_i] for c in coords], [c[v_i] for c in coords]
        du, dv = max(max(us) - min(us), 1e-6), max(max(vs) - min(vs), 1e-6)
        for li, c in zip(poly.loop_indices, coords):
            uv.data[li].uv = ((c[u_i] - min(us)) / du, (c[v_i] - min(vs)) / dv)


def finish(name, bm, materials, collection):
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    add_uv(me)
    me.validate(clean_customdata=False)
    ob = bpy.data.objects.new(name, me)
    for m in materials:
        ob.data.materials.append(m)
    collection.objects.link(ob)
    return ob


def add_tube(bm, pts, radius, segments, mat):
    rings = []
    for i, p in enumerate(pts):
        if i == 0:
            d = Vector(pts[1]) - Vector(pts[0])
        elif i == len(pts) - 1:
            d = Vector(pts[-1]) - Vector(pts[-2])
        else:
            d = Vector(pts[i + 1]) - Vector(pts[i - 1])
        d.normalize()
        quat = d.to_track_quat("Z", "Y")
        x, y = quat @ Vector((1, 0, 0)), quat @ Vector((0, 1, 0))
        rings.append([bm.verts.new(Vector(p) + (x * math.cos(math.tau * s / segments)
                                                + y * math.sin(math.tau * s / segments)) * radius)
                      for s in range(segments)])
    for i in range(len(rings) - 1):
        for s in range(segments):
            s2 = (s + 1) % segments
            f = bm.faces.new((rings[i][s], rings[i][s2], rings[i + 1][s2], rings[i + 1][s]))
            f.material_index = mat
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        hub = bm.verts.new(sum((v.co for v in ring), Vector()) / len(ring))
        order = list(reversed(ring)) if flip else ring
        for s in range(segments):
            f = bm.faces.new((hub, order[s], order[(s + 1) % segments]))
            f.material_index = mat


def catenary(a, b, sag, n=8):
    a, b = Vector(a), Vector(b)
    pts = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        p.z -= sag * 4 * t * (1 - t)
        pts.append(p)
    return pts


def add_bushing(bm, base, height, cer, cap):
    base = Vector(base)
    top = base + Vector((0, 0, height))
    add_cyl(bm, base + Vector((0, 0, -0.01)), top, 0.045, 8, cer)
    for i in range(5):
        z = 0.06 + i * (height - 0.14) / 4
        add_cyl(bm, base + Vector((0, 0, z - 0.02)), base + Vector((0, 0, z + 0.025)),
                0.13 - i * 0.012, 8, cer)
    add_cyl(bm, top + Vector((0, 0, -0.02)), top + Vector((0, 0, 0.06)), 0.055, 8, cap)
    return top + Vector((0, 0, 0.02))


# ----------------------------------------------------------------- parts
def build_ground(mats, col):
    bm = bmesh.new()
    add_box(bm, (0, 0, GROUND_TOP / 2), (PLOT, PLOT, GROUND_TOP), 0)
    # slabs under the two halls and the pylon foot (poured 8 cm above the gravel)
    add_box(bm, (-2.2, 2.0, 0.12), (4.4, 3.0, 0.12), 1)    # hall A apron
    add_box(bm, (-2.2, -2.7, 0.12), (3.9, 2.7, 0.12), 1)   # hall B apron
    add_box(bm, (2.7, 2.6, 0.13), (3.2, 3.2, 0.16), 1)     # pylon foundation
    add_box(bm, (2.9, -2.9, 0.09), (1.8, 4.1, 0.08), 2)    # asphalt drive from the gate
    return finish("SM_Station_Ground", bm,
                  [mats["gravel"], mats["concrete"], mats["asphalt"]], col)


def build_tower(mats, col):
    """Large lattice pylon. Origin at the centre of its foot, crossarms along X."""
    bm = bmesh.new()
    steel, cer, cap = 0, 1, 2
    top_z = 17.0
    base_half, top_half = 1.30, 0.32
    levels = [0.15, 1.8, 3.8, 6.0, 8.4, 11.0, 13.8, 17.0 - 0.0]

    def half(z):
        return base_half + (top_half - base_half) * (z / top_z)

    def corner(z, sx, sy):
        h = half(z)
        return Vector((sx * h, sy * h, z))

    signs = ((1, 1), (1, -1), (-1, -1), (-1, 1))
    for sx, sy in signs:
        add_beam(bm, corner(0, sx, sy), corner(top_z, sx, sy), 0.13, 0.13, steel)
        add_box(bm, corner(0.05, sx, sy), (0.40, 0.40, 0.10), steel)       # foot plate
    for z0, z1 in zip(levels, levels[1:]):
        for i in range(4):
            j = (i + 1) % 4
            a0, a1 = corner(z0, *signs[i]), corner(z0, *signs[j])
            b0, b1 = corner(z1, *signs[i]), corner(z1, *signs[j])
            add_beam(bm, a0, a1, 0.07, 0.07, steel)       # horizontal ring
            add_beam(bm, a0, b1, 0.055, 0.055, steel)     # X bracing
            add_beam(bm, a1, b0, 0.055, 0.055, steel)
    for i in range(4):  # closing ring at the top
        j = (i + 1) % 4
        add_beam(bm, corner(top_z, *signs[i]), corner(top_z, *signs[j]), 0.08, 0.08, steel)

    # three crossarms (lower = longer), each with an insulator string at both tips
    anchors = {"west": [], "east": []}
    for z, reach in ((12.4, 2.2), (14.8, 1.9), (17.0 - 0.4, 1.6)):
        for side, s in (("west", -1), ("east", 1)):
            root = half(z)
            tip = s * reach
            add_beam(bm, (s * root, 0, z), (tip, 0, z), 0.12, 0.12, steel)                 # lower chord
            add_beam(bm, (s * half(z + 0.9), 0, z + 0.9), (tip, 0, z + 0.14), 0.09, 0.09, steel)  # upper chord
            add_beam(bm, (tip, 0, z), (tip, 0, z + 0.14), 0.10, 0.10, steel)
            mid = s * (root + (reach - root) * 0.5)
            add_beam(bm, (mid, 0, z), (s * (root + 0.15), 0, z + 0.85), 0.06, 0.06, steel)  # diagonals
            add_beam(bm, (mid, 0, z), (s * (root + (reach - root) * 0.8), 0, z + 0.4), 0.06, 0.06, steel)
            # insulator string
            drop = 1.5
            add_cyl(bm, (tip, 0, z), (tip, 0, z - drop), 0.04, 8, cer)
            for k in range(7):
                zz = z - 0.12 - k * 0.2
                add_cyl(bm, (tip, 0, zz), (tip, 0, zz - 0.06), 0.15, 10, cer)
            add_cyl(bm, (tip, 0, z - drop), (tip, 0, z - drop - 0.12), 0.07, 8, cap)
            anchors[side].append(Vector((tip, 0, z - drop - 0.1)))
    # earth-wire peak
    add_beam(bm, corner(top_z, 1, 1).lerp(corner(top_z, -1, -1), 0.5), (0, 0, top_z + 1.4), 0.12, 0.12, steel)
    add_beam(bm, (-0.9, 0, top_z + 0.25), (0.9, 0, top_z + 0.25), 0.10, 0.10, steel)
    ob = finish("SM_Pylon", bm, [mats["galvanized"], mats["ceramic"], mats["copper"]], col)
    ob["anchors_west"] = [list(a) for a in anchors["west"]]
    ob["anchors_east"] = [list(a) for a in anchors["east"]]
    return ob


def build_building(name, spec, mats, col):
    bm = bmesh.new()
    paint, concrete, door, glass, cer, cap, steel, warn = range(8)
    sx, sy, sz = spec["size"]
    hx, hy = sx / 2, sy / 2
    add_box(bm, (0, 0, sz / 2), (sx, sy, sz), paint)
    add_box(bm, (0, 0, sz + 0.04), (sx + 0.08, sy + 0.08, 0.12), concrete)   # roof slab
    pt, ph = 0.07, 0.16                                                        # parapet
    zp = sz + 0.10 + ph / 2 - 0.02
    add_box(bm, (0, hy, zp), (sx + 0.12, pt, ph), concrete)
    add_box(bm, (0, -hy, zp), (sx + 0.12, pt, ph), concrete)
    add_box(bm, (hx, 0, zp), (pt, sy - 0.10, ph), concrete)
    add_box(bm, (-hx, 0, zp), (pt, sy - 0.10, ph), concrete)
    dw, dh = spec["door"]
    add_box(bm, (spec.get("door_x", 0), -hy + 0.01, 0.03 + (dh - 0.03) / 2), (dw, 0.12, dh - 0.03), door)
    for i, rz in enumerate((0.35, 0.7, 1.05, 1.4)):
        if rz < dh - 0.12:
            add_box(bm, (spec.get("door_x", 0), -hy - 0.05, rz), (dw * 0.86, 0.03, 0.05),
                    steel if i % 2 == 0 else warn)
    for side in (1, -1):                                                       # windows
        for wx in spec["windows"]:
            add_box(bm, (wx, side * (hy - 0.01), sz * 0.55), (0.55, 0.10, 0.42), glass)
    if spec.get("radiators"):                                                  # radiator bank
        rx = spec["radiators"]
        add_cyl(bm, (rx, -0.7, 0.7), (rx, 0.7, 0.7), 0.06, 8, steel)
        add_cyl(bm, (rx, -0.7, 1.7), (rx, 0.7, 1.7), 0.06, 8, steel)
        for y in (-0.55, -0.28, 0.0, 0.28, 0.55):
            add_box(bm, (rx, y, 1.2), (0.08, 0.16, 1.15), steel)
            add_beam(bm, (math.copysign(hx, rx), y, 1.2), (rx, y, 1.2), 0.04, 0.04, steel)
    for lz in spec.get("louvers", []):
        add_box(bm, (spec["louver_x"], 0, lz), (0.08, 1.1, 0.08), steel)
    if spec.get("tank"):                                                       # conservator
        add_cyl(bm, (-0.6, 0, sz + 0.28), (0.9, 0, sz + 0.28), 0.22, 10, steel)
        add_cyl(bm, (0.15, 0, sz + 0.1), (0.15, 0, sz + 0.28), 0.05, 6, steel)
    add_cyl(bm, (hx - 0.25, hy - 0.25, sz), (hx - 0.25, hy - 0.25, sz + 0.85), 0.03, 6, steel)
    anchors = [add_bushing(bm, Vector(p), spec["bushing_h"], cer, cap) for p in spec["bushings"]]
    order = ("paint", "concrete", "door", "glass", "ceramic", "copper", "galvanized", "warning")
    ob = finish(name, bm, [mats[k] for k in order], col)
    ob["anchors"] = [list(a) for a in anchors]
    return ob


def build_fence(mats, col):
    bm = bmesh.new()
    steel, warn = 0, 1
    e = PLOT / 2 - 0.20
    gate_x, gate_hw = 2.9, 0.85

    posts = set()

    def run(p0, p1):
        n = max(1, int(round((Vector(p1) - Vector(p0)).length / 1.6)))
        pts = [Vector(p0).lerp(Vector(p1), i / n) for i in range(n + 1)]
        for p in pts:
            if (round(p.x, 3), round(p.y, 3)) not in posts:   # shared corner/gate posts once
                posts.add((round(p.x, 3), round(p.y, 3)))
                add_box(bm, (p.x, p.y, 0.64), (0.07, 0.07, 1.20), steel)  # sunk 6 cm into the gravel
        for z in (0.38, 0.78, 1.12):   # one continuous rail per run, passing through the posts
            add_beam(bm, (pts[0].x, pts[0].y, z), (pts[-1].x, pts[-1].y, z), 0.025, 0.025, steel)

    run((-e, -e), (gate_x - gate_hw, -e))
    run((gate_x + gate_hw, -e), (e, -e))
    run((-e, e), (e, e))
    run((-e, -e), (-e, e))
    run((e, -e), (e, e))
    add_box(bm, (gate_x, -e, 0.62), (2 * gate_hw - 0.10, 0.04, 1.05), warn)    # gate leaf
    return finish("SM_Station_Fence", bm, [mats["galvanized"], mats["warning"]], col)


def build_wires(tower, hall_a, hall_b, mats, col):
    bm = bmesh.new()
    bpy.context.view_layer.update()

    def world(ob, key):
        return [ob.matrix_world @ Vector(p) for p in ob[key]]

    west = sorted(world(tower, "anchors_west"), key=lambda p: -p.z)   # high arm first
    a_all = world(hall_a, "anchors")
    a_in, a_out = a_all[:3], a_all[3:]
    b_in = world(hall_b, "anchors")
    pairs = [(w, a, 0.30) for w, a in zip(west, a_in)]
    pairs += [(a, b, 0.20) for a, b in zip(a_out, b_in)]
    for a, b, sag in pairs:
        d = (b - a).normalized()
        add_tube(bm, catenary(a - d * 0.05, b + d * 0.05, sag), 0.022, 5, 0)
    return finish("SM_Station_Conductors", bm, [mats["conductor"]], col)


# ----------------------------------------------------------------- scene
def scene_setup():
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials,
                  bpy.data.collections, bpy.data.lights):
        for item in list(block):
            block.remove(item)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    sc.unit_settings.length_unit = "METERS"
    root = bpy.data.collections.new("TransformerStation")
    sc.collection.children.link(root)
    cols = {}
    for n in ("Yard", "Buildings", "Pylon", "Electrical"):
        cols[n] = bpy.data.collections.new("TransformerStation_" + n)
        root.children.link(cols[n])
    return cols


def main():
    cols = scene_setup()
    mats = {
        "gravel": make_mat("M_Gravel", (0.42, 0.40, 0.36), 0.92, 0.0),
        "concrete": make_mat("M_Concrete", (0.62, 0.61, 0.57), 0.82, 0.0),
        "asphalt": make_mat("M_Asphalt", (0.16, 0.16, 0.17), 0.88, 0.0),
        "paint": make_mat("M_TrafoPaint", (0.16, 0.34, 0.26), 0.48, 0.0),
        "door": make_mat("M_Door", (0.18, 0.20, 0.22), 0.55, 0.0),
        "glass": make_mat("M_Glass", (0.16, 0.24, 0.30), 0.08, 0.0),
        "ceramic": make_mat("M_Ceramic", (0.78, 0.84, 0.88), 0.22, 0.0),
        "copper": make_mat("M_Copper", (0.72, 0.38, 0.22), 0.32, 1.0),
        "galvanized": make_mat("M_Galvanized", (0.74, 0.75, 0.73), 0.38, 1.0),
        "warning": make_mat("M_Warning", (0.86, 0.62, 0.10), 0.46, 0.0),
        "conductor": make_mat("M_Conductor", (0.62, 0.61, 0.58), 0.42, 1.0),
    }
    ground = build_ground(mats, cols["Yard"])
    hall_a = build_building("SM_TrafoHall_A", {
        "size": (4.0, 2.8, 3.2), "door": (1.6, 2.1), "windows": (-1.0, 1.0),
        "radiators": -2.18, "tank": True, "bushing_h": 0.60,
        # first row: incoming from the pylon, second row: outgoing to the control house
        "bushings": [(0.2, 0.75, 3.2), (0.9, 0.75, 3.2), (1.6, 0.75, 3.2),
                     (0.2, -0.75, 3.2), (0.9, -0.75, 3.2), (1.6, -0.75, 3.2)],
    }, mats, cols["Buildings"])
    hall_a.location = (-2.2, 2.0, PAD_TOP - 0.02)
    hall_b = build_building("SM_ControlHouse_B", {
        "size": (3.5, 2.5, 2.9), "door": (1.05, 1.9), "door_x": 0.8, "windows": (-1.0, 0.4),
        "louver_x": -1.78, "louvers": (1.15, 1.45, 1.75), "bushing_h": 0.55,
        "bushings": [(0.3, 0.5, 2.9), (0.95, 0.5, 2.9), (1.6, 0.5, 2.9)],
    }, mats, cols["Buildings"])
    hall_b.location = (-2.2, -2.7, PAD_TOP - 0.02)
    pylon = build_tower(mats, cols["Pylon"])
    pylon.location = (2.7, 2.6, 0.20)
    fence = build_fence(mats, cols["Yard"])
    wires = build_wires(pylon, hall_a, hall_b, mats, cols["Electrical"])

    sun_data = bpy.data.lights.new("Sun", "SUN")
    sun_data.energy = 3.0
    sun = bpy.data.objects.new("Sun", sun_data)
    sun.rotation_euler = (math.radians(48), 0, math.radians(35))
    cols["Yard"].objects.link(sun)

    bpy.context.view_layer.update()
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    os.makedirs(ROOT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    # export only the meshes (no light) as a binary glTF
    for o in bpy.data.objects:
        o.select_set(False)
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB",
                              use_selection=True, export_apply=True, export_yup=True)

    info = {
        "blend": BLEND_PATH, "glb": GLB_PATH,
        "glb_bytes": os.path.getsize(GLB_PATH),
        "ground_m": [round(v, 3) for v in ground.dimensions[:2]],
        "objects": len(meshes),
        "tris": {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes},
        "dimensions": {o.name: [round(v, 3) for v in o.dimensions] for o in meshes},
    }
    print("@@JSON@@" + json.dumps(info))
    assert abs(ground.dimensions.x - PLOT) < 1e-3 and abs(ground.dimensions.y - PLOT) < 1e-3


if __name__ == "__main__":
    main()
