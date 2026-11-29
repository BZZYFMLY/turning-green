"""Add the exhaust smoke emitter node to truck.glb (plain Python, no Blender needed).

Inputs : assets/models/truck/truck.glb  (there is no .blend for this older model; the GLB is patched in place)
Outputs: assets/models/truck/truck.glb  (same meshes/materials + one node "Smoke_Exhaust" with glTF extras)
Units  : metres, glTF Y-up. Truck front = +Z, right side (exhaust) = +X.
Node   : Smoke_Exhaust, child of the "Truck" root node, translation = top of the exhaust pipe behind the cab
         (measured from the mesh: pipe at x 1.32..1.42, z 1.52..1.69, top y 3.01).
Extras : emitter="smoke", rate (particles/s), radius (m), speed (m/s), life (s), grow (size factor), color (hex),
         read at runtime from node.userData after loading with three.js GLTFLoader.
Idempotent: an existing Smoke_* node is replaced, so the script can be re-run.
Run (from the repo root):
  python assets/models/truck/scripts/truck_smoke.py
"""
import json
import os
import struct

SLUG = "truck"
HERE = os.path.dirname(os.path.abspath(__file__))
GLB_PATH = os.path.abspath(os.path.join(HERE, "..", SLUG + ".glb"))

EMITTER = {
    "name": "Smoke_Exhaust",
    "translation": [1.37, 3.06, 1.605],
    "extras": {"emitter": "smoke", "rate": 9.0, "radius": 0.1, "speed": 1.5, "life": 2.8,
               "grow": 8.0, "color": "#8a8a90"},
}


def read_glb(path):
    data = open(path, "rb").read()
    magic, version, _length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2, "not a GLB 2.0 file"
    jlen, jtype = struct.unpack_from("<II", data, 12)
    assert jtype == 0x4E4F534A
    doc = json.loads(data[20:20 + jlen].decode("utf-8"))
    rest = data[20 + jlen:]                      # BIN chunk (header + payload) kept byte for byte
    return doc, rest


def write_glb(path, doc, rest):
    js = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + len(rest)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(rest)


def main():
    doc, rest = read_glb(GLB_PATH)
    nodes = doc["nodes"]
    root_idx = next(i for i, n in enumerate(nodes) if n.get("name") == "Truck")
    # drop previous emitters (and detach them from their parents) so the script is idempotent
    old = [i for i, n in enumerate(nodes) if n.get("name", "").startswith("Smoke_")]
    assert not old or len(old) == 1 and old[0] == len(nodes) - 1, "unexpected node layout"
    if old:
        nodes.pop()
        for n in nodes:
            if "children" in n:
                n["children"] = [c for c in n["children"] if c != old[0]]
    nodes.append({"name": EMITTER["name"], "translation": EMITTER["translation"], "extras": EMITTER["extras"]})
    nodes[root_idx].setdefault("children", []).append(len(nodes) - 1)
    write_glb(GLB_PATH, doc, rest)
    print(json.dumps({"glb": GLB_PATH, "bytes": os.path.getsize(GLB_PATH), "emitter": EMITTER["name"],
                      "root_node_transform": {k: nodes[root_idx].get(k) for k in ("translation", "rotation", "scale")}}))


if __name__ == "__main__":
    main()
