"""Road port, lot and driveway of the uranium-enrichment-plant model: how the model meets the industrial road network.

Inputs : assets/models/uranium-enrichment-plant/uranium-enrichment-plant.blend (the finished model, as its build script left it)
Outputs: assets/models/uranium-enrichment-plant/uranium-enrichment-plant.blend and assets/models/uranium-enrichment-plant/uranium-enrichment-plant.glb (re-exported from the .blend)
Units  : 1 Blender unit = 1 m, Z-up; glTF Y-up (Blender (x, y, z) -> glTF (x, z, -y)). Front = -Y (three.js +z, "S").
Idempotent: the SM_Lot / SM_Driveway / SM_RoadGate objects and the RoadPort_* empty are removed and re-created.
Order  : the model's build script, then this script.

The game centres a model on its footprint (5 m cells, game/scripts/footprints.js) and the industrial road ends at the
footprint edge, in the cell in front of RoadPort_1 (spec/buildings-and-tech-tree.md#ipari-utak). So that the road
meets the model with no strip of grass and no wall in the way:
- SM_Lot: a flat lot (concrete, 5 cm) over every part of the footprint the model does not cover, so the model's box
  is exactly its footprint. FRONT_EXTENSION adds a forecourt in front of the model (one more cell row) where the model
  itself reaches the edge with a wall, fence or plinth and no entrance.
- SM_Driveway: the road's own cross-section (4.4 m asphalt at 0.3 m, 0.3 m gravel slopes, the colours of road-straight)
  from the footprint edge to the model, at the port, so the road tile continues straight up to the entrance.
- SM_RoadGate (only if GATE is set): where the driveway ends, a roller gate in the front wall ("roller") or a closed
  sliding gate with two posts just in front of the fence ("fence").
- RoadPort_1: an empty on the footprint edge at the cell centre nearest ENTRANCE_X; custom properties road_port=1,
  dir="S", width=5.0 (read by game/scripts/footprints.js into footprints.ports).
Entrance here: a 5 m forecourt in front of the fence, at the guard house.

Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/uranium-enrichment-plant/scripts/uranium-enrichment-plant_road_ports.py
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Vector

SLUG = "uranium-enrichment-plant"
FRONT_EXTENSION = 5.0   # m added in front of the model (0 or one 5 m cell)
ENTRANCE_X = -2.5         # Blender x of the entrance on the front (-Y) side
LOT_COLOUR = 'concrete'
GATE = None             # ("roller", width, height) in the front wall, ("fence", width, height) in front of the fence, or None
CELL = 5.0
TOLERANCE = 0.5             # a model may overhang its cells by this much (as in game/scripts/footprints.js)
LOT_TOP = 0.05
RAMP = 0.8                  # m of the driveway that slopes down to the model's floor
ROAD, SLOPE, TOP = 2.2, 0.3, 0.3   # half asphalt width, gravel slope, asphalt height: as road-straight
PORT_PROPS = {"road_port": 1, "dir": "S", "width": 5.0}
OWN = ("SM_Lot", "SM_Driveway", "SM_RoadGate")

try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")


def material(name, rgb, rough):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*rgb, 1.0)
    return m


def mesh_object(name, build, mats):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def box(bm, x0, y0, z0, x1, y1, z1, mi=0, bottom=False):
    """Axis-aligned box faces (no bottom unless asked: it lies on the ground)."""
    v = [bm.verts.new(p) for p in ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
                                    (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))]
    faces = [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)] + ([(3, 2, 1, 0)] if bottom else [])
    for f in faces:
        bm.faces.new([v[i] for i in f]).material_index = mi


def bounds(obs):
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in obs for c in o.bound_box]
    return (Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))),
            Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts))))


def clear_depth(meshes, x, y_front, half):
    """How far a lane |x' - x| <= half runs in from y_front before a face stands above 0.35 m."""
    best = math.inf
    for o in meshes:
        mw = o.matrix_world
        for poly in o.data.polygons:
            vs = [mw @ o.data.vertices[i].co for i in poly.vertices]
            if max(v.z for v in vs) < 0.35:
                continue
            if max(v.x for v in vs) < x - half or min(v.x for v in vs) > x + half:
                continue
            best = min(best, min(v.y for v in vs) - y_front)
    return max(0.0, best)


def floor_height(meshes, x, y):
    """Top of the model's ground at (x, y): ray straight down from above, the highest hit below 1 m."""
    dg = bpy.context.evaluated_depsgraph_get()
    best = 0.0
    for o in meshes:
        inv = o.matrix_world.inverted()
        ok, loc, _n, _i = o.evaluated_get(dg).ray_cast(inv @ Vector((x, y, 1.0)), (inv.to_3x3() @ Vector((0, 0, -1))).normalized())
        if ok:
            z = (o.matrix_world @ loc).z
            if z < 1.0:
                best = max(best, z)
    return best


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
    for o in [o for o in bpy.data.objects if o.name.startswith(OWN) or o.name.startswith("RoadPort_")]:
        bpy.data.objects.remove(o, do_unlink=True)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    lo, hi = bounds(meshes)
    cells = lambda m: max(1, math.ceil((m - TOLERANCE) / CELL))
    w, d = cells(hi.x - lo.x), cells(hi.y - lo.y)
    cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
    left, right = cx - w * CELL / 2, cx + w * CELL / 2
    back, front = cy + d * CELL / 2, cy - d * CELL / 2 - FRONT_EXTENSION
    centres = [left + (k + 0.5) * CELL for k in range(w)]
    ex = min(centres, key=lambda c: (abs(c - ENTRANCE_X), c))

    lot_rgb = {"concrete": ((0.56, 0.56, 0.54), 0.9), "gravel": ((0.46, 0.43, 0.38), 0.95)}[LOT_COLOUR]
    m_lot = material("M_Lot_" + LOT_COLOUR.title(), *lot_rgb)
    m_asphalt = material("asphalt", (0.17, 0.17, 0.18), 0.85)
    m_gravel = material("gravel", (0.46, 0.43, 0.38), 0.95)

    depth = lo.y - front   # the driveway runs from the footprint edge up to the model's box
    lane = (ex - ROAD - SLOPE, ex + ROAD + SLOPE)

    # lot: the footprint minus the model's own box (strips around it) and minus the driveway's lane
    fronts = [(left, front, lane[0], lo.y), (lane[1], front, right, lo.y)] if depth > 0.05 else [(left, front, right, lo.y)]
    strips = [(x0, y0, x1, y1) for x0, y0, x1, y1 in
              fronts + [(left, hi.y, right, back), (left, lo.y, lo.x, hi.y), (hi.x, lo.y, right, hi.y)]
              if x1 - x0 > 0.02 and y1 - y0 > 0.02]

    def lot(bm):
        for x0, y0, x1, y1 in strips:
            box(bm, x0, y0, 0.0, x1, y1, LOT_TOP)
    made = []
    if strips:   # none where the driveway takes the whole width of the forecourt
        made.append(mesh_object("SM_Lot", lot, [m_lot]))

    # driveway: from the footprint edge up to the model's box; its last RAMP m slope down to the model's floor there
    floor = floor_height(meshes, ex, lo.y + 0.3)
    ramp = min(RAMP, depth / 2) if depth > 0.05 and floor < TOP - 0.02 else 0.0

    def driveway(bm):
        ys = [(front, TOP)] + ([(lo.y - ramp, TOP)] if ramp else []) + [(lo.y, floor if ramp else TOP)]
        rows = []
        for y, top in ys:
            prof = [(-ROAD - SLOPE, 0.0), (-ROAD, top), (ROAD, top), (ROAD + SLOPE, 0.0)]
            rows.append([bm.verts.new((ex + x, y, z)) for x, z in prof])
        for a, b in zip(rows, rows[1:]):
            for k in range(3):
                bm.faces.new((a[k], a[k + 1], b[k + 1], b[k])).material_index = 0 if k == 1 else 1
        # the outer end meets the road tile (same section) and is never seen; the inner end is closed if it stands up
        row = rows[-1]
        if row[1].co.z > 0.01:
            base = [bm.verts.new((v.co.x, v.co.y, 0.0)) for v in (row[1], row[2])]
            bm.faces.new((row[1], row[2], base[1], base[0])).material_index = 1
    if depth > 0.05:
        made.append(mesh_object("SM_Driveway", driveway, [m_asphalt, m_gravel]))

    if GATE and GATE[0] == "fence":
        _kind, gw, gh = GATE
        y = lo.y - 0.06   # just in front of the fence line on the model's edge
        m_frame = material("M_Gate_Frame", (0.85, 0.7, 0.12), 0.6)
        m_door = material("M_Gate_Door", (0.32, 0.34, 0.36), 0.7)

        def gate(bm):
            for sx in (-1, 1):                                                               # posts
                x = ex + sx * (gw / 2 + 0.1)
                box(bm, x - 0.12, y - 0.12, 0.0, x + 0.12, y + 0.12, gh + 0.4, 0)
            for z in (TOP + 0.1, gh - 0.05):                                                 # rails
                box(bm, ex - gw / 2, y - 0.04, z - 0.05, ex + gw / 2, y + 0.04, z + 0.05, 1)
            n = int(gw / 0.25)
            for k in range(1, n):                                                            # bars, ends in the rails
                x = ex - gw / 2 + k * gw / n
                box(bm, x - 0.025, y - 0.025, TOP + 0.1, x + 0.025, y + 0.025, gh - 0.05, 1)
            box(bm, ex - gw / 2, y - 0.035, gh * 0.55 - 0.15, ex + gw / 2, y + 0.035, gh * 0.55 + 0.15, 0)   # yellow band
        made.append(mesh_object("SM_RoadGate", gate, [m_frame, m_door]))
    elif GATE:
        _kind, gw, gh = GATE
        y = lo.y + clear_depth(meshes, ex, lo.y, gw / 2 + 0.25)   # the wall the driveway runs into
        m_frame = material("M_Gate_Frame", (0.85, 0.7, 0.12), 0.6)
        m_door = material("M_Gate_Door", (0.32, 0.34, 0.36), 0.7)

        def gate(bm):
            box(bm, ex - gw / 2 - 0.25, y - 0.08, 0.0, ex - gw / 2, y, gh + 0.25, 0)       # jambs and lintel
            box(bm, ex + gw / 2, y - 0.08, 0.0, ex + gw / 2 + 0.25, y, gh + 0.25, 0)
            box(bm, ex - gw / 2, y - 0.08, gh, ex + gw / 2, y, gh + 0.25, 0)
            box(bm, ex - gw / 2, y - 0.04, TOP, ex + gw / 2, y - 0.005, gh, 1)               # closed roller door
            for k in range(1, int((gh - TOP) / 0.35)):                                       # slats, set into the door
                z = TOP + k * 0.35
                box(bm, ex - gw / 2 + 0.05, y - 0.065, z - 0.02, ex + gw / 2 - 0.05, y - 0.02, z + 0.02, 1)
        made.append(mesh_object("SM_RoadGate", gate, [m_frame, m_door]))

    e = bpy.data.objects.new("RoadPort_1", None)
    e.empty_display_type = "SINGLE_ARROW"
    e.empty_display_size = 2.0
    e.location = (ex, front, 0.0)
    e.rotation_euler = (math.pi / 2, 0.0, 0.0)   # the arrow points outward (-Y)
    for k, v in PORT_PROPS.items():
        e[k] = v
    bpy.context.scene.collection.objects.link(e)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    export = [o for o in bpy.data.objects if o.type in ("MESH", "EMPTY", "ARMATURE")]
    for o in bpy.data.objects:
        o.select_set(o in export)
    rigs = [o for o in export if o.type == "ARMATURE"]
    bpy.context.view_layer.objects.active = rigs[0] if rigs else made[0] if made else export[0]
    # a rigged model keeps its build script's settings: skin and actions exported, modifiers not applied
    kw = dict(export_apply=False, export_animations=True, export_animation_mode="ACTIONS", export_skins=True) if rigs         else dict(export_apply=True)
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True, export_yup=True,
                              export_extras=True, **kw)
    nlo, nhi = bounds([o for o in bpy.data.objects if o.type == "MESH"])
    print("@@JSON@@" + json.dumps({
        "slug": SLUG, "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "footprint_cells": [w, d + int(FRONT_EXTENSION / CELL)],
        "box_m": [round(nhi.x - nlo.x, 2), round(nhi.y - nlo.y, 2), round(nhi.z, 2)],
        "port_blender": [round(ex, 2), round(front, 2)], "driveway_m": round(depth, 2),
        "added": [o.name for o in made],
    }))


if __name__ == "__main__":
    main()
