"""Add smoke / steam emitter empties to the finished power plant model and re-export the GLB.

Inputs : assets/models/powerplant/powerplant.blend  (the v2 model built by powerplant.py; mesh "SM_PowerPlant")
Outputs: assets/models/powerplant/powerplant.blend  (same file + two Smoke_* empties)
         assets/models/powerplant/powerplant.glb    (mesh + empties; empty custom properties become glTF extras)
Units  : 1 Blender unit = 1 m, Z-up (glTF export converts to Y-up).
Idempotent: existing Smoke_* empties are deleted and re-created, so the script can be re-run.
Order  : run powerplant.py first (it rebuilds powerplant.blend from powerplant_base.blend and drops the
         empties), then this script. The emitter heights are measured from the mesh: the top of the faces
         that use the Stack_Concrete / Cooling_Concrete materials (railings, beacon and rod are ignored).
Game   : at runtime, traverse the instantiated GLB for nodes whose name starts with "Smoke_" and read
         node.userData: emitter="smoke", rate (particles/s), radius (m), speed (m/s rise), life (s),
         grow (final scale factor), color (hex).
Run (headless, from the repo root):
  python .github/skills/blender-core/scripts/run_in_blender.py assets/models/powerplant/scripts/powerplant_smoke.py
"""
import json
import math
import os

import bpy

SLUG = "powerplant"
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath(os.path.join("assets", "models", SLUG, "scripts"))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
BLEND_PATH = os.path.join(ROOT, SLUG + ".blend")
GLB_PATH = os.path.join(ROOT, SLUG + ".glb")

# axis (x, y) in model metres, the material whose top defines the outlet, and the smoke look
EMITTERS = (
    {"name": "Smoke_Stack", "xy": (-2.5, 2.4), "material": "Stack_Concrete", "rate": 9.0, "speed": 1.6,
     "life": 7.0, "grow": 3.5, "color": "#3b3b3f", "radius_scale": 0.5},
    {"name": "Smoke_CoolingTower", "xy": (2.75, 2.6), "material": "Cooling_Concrete", "rate": 12.0, "speed": 1.2,
     "life": 7.5, "grow": 3.0, "color": "#e8eaec", "radius_scale": 0.6},
)


def outlet(mesh_ob, cx, cy, material):
    """(top z, rim radius) of the faces that use `material` around the axis (cx, cy)."""
    me = mesh_ob.data
    idx = next(i for i, m in enumerate(me.materials) if m and m.name == material)
    zs, pts = [], []
    for p in me.polygons:
        if p.material_index != idx:
            continue
        for vi in p.vertices:
            co = me.vertices[vi].co
            zs.append(co.z)
            pts.append(co)
    top = max(zs)
    rim = [math.hypot(c.x - cx, c.y - cy) for c in pts if c.z > top - 0.05]
    return top, max(rim)


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
    ob = bpy.data.objects["SM_PowerPlant"]
    for o in [o for o in bpy.data.objects if o.name.startswith("Smoke_")]:
        bpy.data.objects.remove(o, do_unlink=True)

    made = []
    for c in EMITTERS:
        top, rim_r = outlet(ob, *c["xy"], c["material"])
        e = bpy.data.objects.new(c["name"], None)
        e.empty_display_type = "SINGLE_ARROW"
        e.empty_display_size = 0.8
        e.location = (c["xy"][0], c["xy"][1], top + 0.05)
        e["emitter"] = "smoke"
        e["radius"] = round(rim_r * c["radius_scale"], 3)
        for k in ("rate", "speed", "life", "grow", "color"):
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
        "emitters": {e.name: {"pos": [round(v, 3) for v in e.location], "radius": e["radius"]} for e in made},
    }))


if __name__ == "__main__":
    main()
