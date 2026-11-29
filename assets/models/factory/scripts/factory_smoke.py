"""Add chimney-smoke emitter empties to the finished factory model and re-export the GLB.

Inputs : assets/models/factory/factory.blend   (the v2 model built by factory.py; mesh "SM_Factory")
Outputs: assets/models/factory/factory.blend   (same file + two Smoke_* empties)
         assets/models/factory/factory.glb     (mesh + empties; empty custom properties become glTF extras)
Units  : 1 Blender unit = 1 m, Z-up (glTF export converts to Y-up).
Idempotent: existing Smoke_* empties are deleted and re-created, so the script can be re-run.
Order  : run factory.py first (it rebuilds factory.blend from factory_base.blend and drops the empties),
         then this script. The emitter height is measured from the mesh (crown of each chimney, the thin
         lightning rod is ignored), so it follows the model if the chimneys change.
Game   : at runtime, traverse the instantiated GLB for nodes whose name starts with "Smoke_" and read
         node.userData: emitter="smoke", rate (particles/s), radius (m), speed (m/s rise), life (s),
         grow (final scale factor), color (hex).
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/factory/scripts/factory_smoke.py
"""
import json
import math
import os

import bpy

SLUG = "factory"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

# chimney axis (x, y) in model metres + smoke look; the height comes from the mesh
CHIMNEYS = (
    {"name": "Smoke_ChimneyA", "xy": (3.2, 3.2), "side": 1, "rate": 7.0, "radius": 0.45, "speed": 1.3,
     "life": 6.0, "grow": 3.2, "color": "#3b3b3f"},
    {"name": "Smoke_ChimneyB", "xy": (2.0, 3.2), "side": -1, "rate": 5.0, "radius": 0.38, "speed": 1.1,
     "life": 5.5, "grow": 2.8, "color": "#4a4a4e"},
)
ROD_RADIUS = 0.15     # vertices closer to the axis than this are the lightning rod
CHIMNEY_RADIUS = 0.9  # farther than this from the axis: not part of the chimney


def crown_top(mesh_ob, cx, cy, side):
    """Highest rim point of the chimney on axis (cx, cy). The two chimneys overlap in plan, so only the
    half on the free side (side = +1: +X half, -1: -X half) is sampled; the rod (< ROD_RADIUS) is skipped."""
    zs = [v.co.z for v in mesh_ob.data.vertices
          if v.co.z > 5.0 and (v.co.x - cx) * side >= 0.0
          and ROD_RADIUS < math.hypot(v.co.x - cx, v.co.y - cy) < CHIMNEY_RADIUS]
    return max(zs)


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
    ob = bpy.data.objects["SM_Factory"]
    for o in [o for o in bpy.data.objects if o.name.startswith("Smoke_")]:
        bpy.data.objects.remove(o, do_unlink=True)

    made = []
    for c in CHIMNEYS:
        top = crown_top(ob, *c["xy"], c["side"])
        e = bpy.data.objects.new(c["name"], None)
        e.empty_display_type = "SINGLE_ARROW"
        e.empty_display_size = 0.6
        e.location = (c["xy"][0], c["xy"][1], top + 0.05)
        e["emitter"] = "smoke"
        for k in ("rate", "radius", "speed", "life", "grow", "color"):
            e[k] = c[k]
        bpy.context.scene.collection.objects.link(e)
        made.append(e)

    keep = {ob, *made}
    for o in bpy.data.objects:
        o.select_set(o in keep)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True, export_extras=True)
    print("@@JSON@@" + json.dumps({
        "blend": BLEND_PATH, "glb": GLB_PATH, "glb_bytes": os.path.getsize(GLB_PATH),
        "emitters": {e.name: [round(v, 3) for v in e.location] for e in made},
    }))


if __name__ == "__main__":
    main()
