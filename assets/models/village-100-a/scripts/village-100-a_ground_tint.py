"""
Ground tint for village-100-a: recolours the grass and moss materials of village-100-a.blend to the map ground of the game
(World.makeGround, sRGB #7fa35a, here in linear colour and a little darker for the grid lines), so the model melts
into the map instead of standing out with its own green. Trees, bushes and everything else keep their colours.

Run after village-100-a.py (it works on the saved .blend):
    blender -b assets/models/village-100-a/village-100-a.blend --factory-startup --python assets/models/village-100-a/scripts/village-100-a_ground_tint.py
Outputs: village-100-a.blend (saved in place) and village-100-a.glb (re-exported). 1 BU = 1 m; geometry is not touched.
Approved by the user on 2026-12-07 ("a domb és a hegy vizuálisan illeszkedjen a terep zöldjéhez ... és ez az erdőre és a
falvakra is igaz").
"""
import json
from pathlib import Path

import bpy

SLUG = "village-100-a"
try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green-bf/assets/models") / SLUG

GROUND = (0.208, 0.359, 0.100)
# material name (lower case, any prefix) -> brightness against the ground; first match wins
SHADES = [("moss", 0.72), ("grass_light", 1.08), ("grasslight", 1.08), ("grass_b", 1.08), ("tuft", 1.08),
          ("grass_dark", 0.84), ("grassdark", 0.84), ("grass", 1.0)]

changed = {}
for m in bpy.data.materials:
    name = m.name.lower()
    k = next((f for key, f in SHADES if key in name), None)
    if k is None:
        continue
    c = tuple(round(v * k, 4) for v in GROUND)
    b = next((n for n in (m.node_tree.nodes if m.node_tree else []) if n.type == "BSDF_PRINCIPLED"), None)
    if b is not None:
        b.inputs["Base Color"].default_value = (*c, 1.0)
    m.diffuse_color = (*c, 1.0)
    changed[m.name] = c

blend_path, glb_path = ROOT / f"{SLUG}.blend", ROOT / f"{SLUG}.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
for o in bpy.data.objects:
    o.select_set(o.type in {"MESH", "EMPTY", "ARMATURE"})
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", use_selection=True, export_apply=True,
                          export_yup=True, export_extras=True)
print("@@JSON@@" + json.dumps({"slug": SLUG, "changed": changed, "glb_bytes": glb_path.stat().st_size}))
