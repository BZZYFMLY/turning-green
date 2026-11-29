"""Add the exhaust smoke emitter empty to the finished tanker truck and re-export the GLB.

Inputs : assets/models/tanker-truck/tanker-truck.blend  (built by tanker-truck.py; root empty "TankerTruck")
Outputs: assets/models/tanker-truck/tanker-truck.blend  (same file + one Smoke_Exhaust empty under the root)
         assets/models/tanker-truck/tanker-truck.glb    (empty custom properties become glTF extras)
Units  : 1 Blender unit = 1 m, Z-up (glTF export converts to Y-up).
Idempotent: an existing Smoke_* empty is deleted and re-created, so the script can be re-run.
Order  : run tanker-truck.py first (it rebuilds the .blend and drops the empty), then this script.
         The emitter height is measured from the mesh (top of the vertical chrome exhaust stack behind
         the cab at x=1.02, y=-1.34), so it follows the model if the stack changes.
Game   : at runtime traverse the instantiated GLB for nodes whose name starts with "Smoke_" and read
         node.userData (emitter="smoke", rate, radius, speed, life, grow, color).
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/tanker-truck/scripts/tanker-truck_smoke.py
"""
import json
import math
import os

import bpy

SLUG = "tanker-truck"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

STACK_XY = (1.02, -1.34)   # exhaust stack axis in root space (x, y)
STACK_RADIUS = 0.2         # vertices farther than this from the axis are not the stack
EXTRAS = {"emitter": "smoke", "rate": 9.0, "radius": 0.1, "speed": 1.5, "life": 2.8, "grow": 8.0,
          "color": "#8a8a90"}


def stack_top(root):
    """Highest world-space point of any mesh within STACK_RADIUS of the stack axis."""
    zs = []
    for ob in bpy.data.objects:
        if ob.type != "MESH":
            continue
        mw = ob.matrix_world
        for v in ob.data.vertices:
            w = mw @ v.co
            if math.hypot(w.x - STACK_XY[0], w.y - STACK_XY[1]) < STACK_RADIUS and w.z > 2.0:
                zs.append(w.z)
    return max(zs)


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
    bpy.context.view_layer.update()
    root = bpy.data.objects["TankerTruck"]
    for o in [o for o in bpy.data.objects if o.name.startswith("Smoke_")]:
        bpy.data.objects.remove(o, do_unlink=True)

    top = stack_top(root)
    e = bpy.data.objects.new("Smoke_Exhaust", None)
    e.empty_display_type = "SINGLE_ARROW"
    e.empty_display_size = 0.3
    for c in root.users_collection:
        c.objects.link(e)
    e.parent = root
    e.location = (STACK_XY[0], STACK_XY[1], top + 0.05)     # root has an identity transform
    for k, v in EXTRAS.items():
        e[k] = v
    bpy.context.view_layer.update()

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", export_apply=True, export_yup=True,
                              export_extras=True)
    print("@@JSON@@" + json.dumps({"blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
                                   "emitter": [round(v, 3) for v in e.matrix_world.translation]}))


if __name__ == "__main__":
    main()
