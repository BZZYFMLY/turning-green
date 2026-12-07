"""Road port of the uranium-enrichment-plant model: where the industrial road network joins the building.

Inputs : assets/models/uranium-enrichment-plant/uranium-enrichment-plant.blend and assets/models/uranium-enrichment-plant/uranium-enrichment-plant.glb (the finished model, as its
         build script left them)
Outputs: assets/models/uranium-enrichment-plant/uranium-enrichment-plant.blend   (same file + the RoadPort_* empties)
         assets/models/uranium-enrichment-plant/uranium-enrichment-plant.glb     (same meshes, materials and animations + RoadPort_* nodes with extras)
Units  : 1 Blender unit = 1 m, Z-up; glTF Y-up (Blender (x, y, z) -> glTF (x, z, -y)).
Idempotent: existing RoadPort_* empties (blend) and nodes (GLB) are removed and re-created.
Order  : run the model's build script first (it rebuilds the .blend and the .glb and drops these empties),
         then this script.

Why the GLB is patched instead of re-exported: the build scripts export with model-specific settings (selection,
animations, skins, extras). Re-exporting here could change the runtime model; adding nodes to the glTF JSON keeps
every mesh, material and animation byte-identical and only adds the empties, exactly as the exporter would write them
(an Empty with custom properties = a node with extras).

Port (spec/buildings-and-tech-tree.md#ipari-utak): one RoadPort_1 on the front (-Y, glTF/three.js +z, "S") edge of
the model's footprint (5 m cells, measured like game/scripts/footprints.js), at the entrance road to the hall door (x -1.4..0.6).
Its x is snapped to the centre of the nearest footprint cell, so the road starts in the cell just outside the
building. Custom properties: road_port=1, dir="S", width=5.0 (the same as the settlement models' RoadPort_*).
game/scripts/footprints.js reads them into footprints.ports.

Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/uranium-enrichment-plant/scripts/uranium-enrichment-plant_road_ports.py
"""
import json
import math
import os
import struct

import bpy

SLUG = "uranium-enrichment-plant"
ENTRANCE_X = -0.4   # Blender x of the entrance on the front (-Y) side
CELL = 5.0          # game grid cell (m)
TOLERANCE = 0.5     # a model may overhang its cells by this much (as in game/scripts/footprints.js)
PORT_PROPS = {"road_port": 1, "dir": "S", "width": 5.0}

try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")


# ---------- GLB read / write ----------
def read_glb(path):
    data = open(path, "rb").read()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2, "not a glTF 2.0 binary"
    off, chunks = 12, []
    while off < len(data):
        length, ctype = struct.unpack_from("<II", data, off)
        chunks.append((ctype, data[off + 8:off + 8 + length]))
        off += 8 + length
    assert chunks[0][0] == 0x4E4F534A, "first chunk must be JSON"
    return json.loads(chunks[0][1].decode("utf-8")), chunks[1:]


def write_glb(path, gltf, rest):
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    js += b" " * (-len(js) % 4)
    body = struct.pack("<II", len(js), 0x4E4F534A) + js
    for ctype, payload in rest:
        body += struct.pack("<II", len(payload), ctype) + payload
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body)


# ---------- 4x4 matrices (column-major, as glTF) ----------
def mat_mul(a, b):
    return [sum(a[k * 4 + r] * b[c * 4 + k] for k in range(4)) for c in range(4) for r in range(4)]


def node_matrix(n):
    if "matrix" in n:
        return list(n["matrix"])
    tx, ty, tz = n.get("translation", (0, 0, 0))
    qx, qy, qz, qw = n.get("rotation", (0, 0, 0, 1))
    sx, sy, sz = n.get("scale", (1, 1, 1))
    r = [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy + qz * qw), 2 * (qx * qz - qy * qw),
         2 * (qx * qy - qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qx * qw),
         2 * (qx * qz + qy * qw), 2 * (qy * qz - qx * qw), 1 - 2 * (qx * qx + qy * qy)]
    return [r[0] * sx, r[1] * sx, r[2] * sx, 0, r[3] * sy, r[4] * sy, r[5] * sy, 0,
            r[6] * sz, r[7] * sz, r[8] * sz, 0, tx, ty, tz, 1]


def scene_bounds(gltf):
    """World-space box of every mesh primitive (accessor min/max corners), like three.js Box3.setFromObject."""
    lo, hi = [math.inf] * 3, [-math.inf] * 3
    nodes = gltf["nodes"]

    def visit(i, parent):
        n = nodes[i]
        m = mat_mul(parent, node_matrix(n))
        if "mesh" in n:
            for prim in gltf["meshes"][n["mesh"]]["primitives"]:
                acc = gltf["accessors"][prim["attributes"]["POSITION"]]
                a, b = acc["min"], acc["max"]
                for cx in (a[0], b[0]):
                    for cy in (a[1], b[1]):
                        for cz in (a[2], b[2]):
                            p = [m[r] * cx + m[4 + r] * cy + m[8 + r] * cz + m[12 + r] for r in range(3)]
                            for k in range(3):
                                lo[k], hi[k] = min(lo[k], p[k]), max(hi[k], p[k])
        for c in n.get("children", []):
            visit(c, m)

    ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    for i in gltf["scenes"][gltf.get("scene", 0)]["nodes"]:
        visit(i, ident)
    return lo, hi


def drop_ports(gltf):
    """Removes earlier RoadPort_* nodes (always leaves without children) and renumbers the node references."""
    nodes = gltf["nodes"]
    gone = {i for i, n in enumerate(nodes) if n.get("name", "").startswith("RoadPort_")}
    if not gone:
        return
    remap, keep = {}, []
    for i, n in enumerate(nodes):
        if i not in gone:
            remap[i] = len(keep)
            keep.append(n)
    for n in keep:
        if "children" in n:
            n["children"] = [remap[c] for c in n["children"] if c not in gone]
    for s in gltf["scenes"]:
        s["nodes"] = [remap[c] for c in s["nodes"] if c not in gone]
    for skin in gltf.get("skins", []):
        skin["joints"] = [remap[j] for j in skin["joints"]]
        if "skeleton" in skin:
            skin["skeleton"] = remap[skin["skeleton"]]
    for anim in gltf.get("animations", []):
        for ch in anim["channels"]:
            if "node" in ch["target"]:
                ch["target"]["node"] = remap[ch["target"]["node"]]
    gltf["nodes"] = keep


def main():
    gltf, rest = read_glb(GLB_PATH)
    drop_ports(gltf)
    lo, hi = scene_bounds(gltf)
    size = [hi[k] - lo[k] for k in range(3)]
    centre = [(hi[k] + lo[k]) / 2 for k in range(3)]
    cells = lambda m: max(1, math.ceil((m - TOLERANCE) / CELL))
    w, d = cells(size[0]), cells(size[2])
    # nearest footprint cell centre to the entrance, relative to the footprint (= box) centre
    centres = [(k + 0.5) * CELL - w * CELL / 2 for k in range(w)]
    off_x = min(centres, key=lambda c: (abs(c - (ENTRANCE_X - centre[0])), c))
    port = [centre[0] + off_x, 0.0, centre[2] + d * CELL / 2]   # glTF / three.js: front edge, +z

    # GLB: a leaf node per port, in the scene root
    gltf["nodes"].append({"name": "RoadPort_1", "translation": port, "extras": dict(PORT_PROPS)})
    gltf["scenes"][gltf.get("scene", 0)]["nodes"].append(len(gltf["nodes"]) - 1)
    write_glb(GLB_PATH, gltf, rest)

    # blend: the same empty (Blender y = -glTF z)
    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
    for o in [o for o in bpy.data.objects if o.name.startswith("RoadPort_")]:
        bpy.data.objects.remove(o, do_unlink=True)
    e = bpy.data.objects.new("RoadPort_1", None)
    e.empty_display_type = "SINGLE_ARROW"
    e.empty_display_size = 2.0
    e.location = (port[0], -port[2], port[1])
    e.rotation_euler = (math.pi / 2, 0.0, 0.0)   # the arrow points outward (-Y)
    for k, v in PORT_PROPS.items():
        e[k] = v
    bpy.context.scene.collection.objects.link(e)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    print("@@JSON@@" + json.dumps({
        "slug": SLUG, "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "footprint_cells": [w, d], "box_size_m": [round(v, 2) for v in size],
        "port_gltf": [round(v, 3) for v in port],
        "port_rel_centre": [round(off_x, 2), round(d * CELL / 2, 2)],
    }))


if __name__ == "__main__":
    main()
