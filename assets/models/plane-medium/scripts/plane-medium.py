"""
Aircraft generator: low-poly aeroplanes in three sizes (sky decoration, flying 100 m above the ground in the game).

This one file builds every aircraft; only the SLUG line differs between the copies in
assets/models/<slug>/scripts/<slug>.py:
    plane-small   single-engine high-wing propeller plane (8.3 m long, 11 m span)
    plane-medium  twin turboprop regional airliner (27 m long, 27 m span)
    plane-large   twin-jet airliner (56 m long, 52 m span)

Run headless (Blender 5.2+):
    blender -b --factory-startup --python assets/models/<slug>/scripts/<slug>.py
Outputs (model folder = parent of this script's folder): <slug>.blend and <slug>.glb.

Conventions: 1 BU = 1 m, Z up, nose = +Y (three.js -Z: the game's heading convention), span along X, origin at the
centre of the bounding box in x/y with the lowest point on z = 0 (the game lifts it to its flight level).
Build: the fuselage is one lofted solid of 8-sided rings (nose to tail cone); wings, tailplanes and fin are closed
tapered slabs pushed into the fuselage; engines are 8-sided nacelles. A dark window band and cockpit glass are thin
closed boxes standing 1-2 cm proud of the fuselage sides. Static, no animation.
"""
import math
from pathlib import Path

import bpy
import bmesh

SLUG = "plane-medium"

try:
    ROOT = Path(__file__).resolve().parents[1]
except NameError:
    ROOT = Path(r"C:/Projects/turning-green/assets/models") / SLUG

# fuselage: (y, radius, z of the ring centre) from tail to nose; wing: (root y, root chord, tip chord, span,
# z, sweep of the leading edge at the tip, dihedral rise at the tip); engines: (x, y, radius, length, z) per side
PRESETS = {
    "plane-small": dict(
        body=(0.92, 0.92, 0.90), trim=(0.75, 0.12, 0.10), tail=(0.75, 0.12, 0.10),
        fuselage=[(-4.2, 0.05, 1.45), (-3.6, 0.22, 1.42), (-1.5, 0.52, 1.28), (0.5, 0.62, 1.2), (2.4, 0.6, 1.15),
                  (3.6, 0.42, 1.1), (4.05, 0.12, 1.1)],
        wing=(0.95, 1.55, 1.05, 11.0, 2.05, 0.15, 0.12), wing_t=0.14,
        tailplane=(-3.55, 1.05, 0.6, 3.6, 1.45, 0.25, 0.0), fin=(-3.6, 1.35, 0.6, 1.45, 1.5, 0.35),
        struts=True, gear="fixed", prop=dict(y=4.1, z=1.1, r=0.95), windows=(0.2, 1.9, 1.35, 1.72), engines=[]),
    "plane-medium": dict(
        body=(0.94, 0.94, 0.93), trim=(0.12, 0.33, 0.62), tail=(0.12, 0.33, 0.62),
        fuselage=[(-13.5, 0.15, 3.4), (-11.5, 0.75, 2.9), (-8.0, 1.35, 2.55), (7.5, 1.35, 2.5), (10.8, 1.15, 2.45),
                  (12.6, 0.7, 2.35), (13.4, 0.15, 2.3)],
        wing=(1.0, 3.0, 1.6, 27.0, 3.55, 0.5, 0.3), wing_t=0.35,
        tailplane=(-12.4, 2.0, 1.0, 8.5, 6.55, 0.8, 0.0), fin=(-11.6, 4.2, 2.0, 3.6, 3.1, 2.2),
        gear="pods", engines=[(4.2, 0.9, 0.62, 5.4, 3.45)], props=True, windows=(-9.5, 9.8, 2.65, 3.05)),
    "plane-large": dict(
        body=(0.95, 0.95, 0.94), trim=(0.10, 0.45, 0.42), tail=(0.10, 0.45, 0.42),
        fuselage=[(-28.0, 0.3, 5.3), (-24.0, 1.4, 4.6), (-18.0, 2.75, 4.0), (16.0, 2.8, 3.9), (22.5, 2.5, 3.75),
                  (26.2, 1.5, 3.5), (27.8, 0.35, 3.35)],
        wing=(1.5, 9.0, 2.4, 52.0, 2.8, 9.0, 1.9), wing_t=0.75,
        tailplane=(-24.5, 4.6, 1.7, 19.0, 5.2, 4.0, 0.6), fin=(-23.0, 7.5, 2.8, 5.6, 9.0, 5.5),
        gear="belly", engines=[(9.2, -0.6, 1.25, 5.6, 1.75)], windows=(-20.0, 20.0, 4.3, 4.85)),
}
P = PRESETS[SLUG]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
col = bpy.data.collections.new(SLUG.replace("-", "_"))
scene.collection.children.link(col)

MATS = {}


def make_mat(name, color, metal=0.0, rough=0.5, glow=0.0):
    m = bpy.data.materials.new(f"{SLUG}_{name}")
    if m.node_tree is None:
        m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if glow:   # self-lit (navigation lights): the glTF exports it as emissive, the game keeps it
        b.inputs["Emission Color"].default_value = (*color, 1.0)
        b.inputs["Emission Strength"].default_value = glow
    m.diffuse_color = (*color, 1.0)
    MATS[name] = m


make_mat("body", P["body"], 0.1, 0.4)
make_mat("trim", P["trim"], 0.0, 0.45)
make_mat("tail", P["tail"], 0.0, 0.45)
make_mat("glass", (0.08, 0.12, 0.18), 0.0, 0.15)
make_mat("metal", (0.55, 0.57, 0.60), 0.6, 0.35)
make_mat("dark", (0.08, 0.08, 0.09), 0.0, 0.8)
make_mat("door", (0.72, 0.73, 0.75), 0.1, 0.45)
make_mat("nav_red", (1.0, 0.06, 0.04), 0.0, 0.3, glow=1.0)
make_mat("nav_green", (0.08, 1.0, 0.2), 0.0, 0.3, glow=1.0)
make_mat("nav_white", (1.0, 1.0, 0.96), 0.0, 0.3, glow=1.0)

bm = bmesh.new()
MI = {}
PROPS = []   # (bmesh, hub centre) of the separately animated propellers (plane-small, plane-medium)


def mi(name):
    if name not in MI:
        MI[name] = len(MI)
    return MI[name]


def solid(verts, faces, mat):
    vs = [bm.verts.new(v) for v in verts]
    fs = [bm.faces.new([vs[i] for i in f]) for f in faces]
    for f in fs:
        f.material_index = mi(mat)
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    big = [f for f in fs if len(f.verts) > 4]
    if big:
        bmesh.ops.triangulate(bm, faces=big)


def box(x0, y0, z0, x1, y1, z1, mat):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    solid(v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat)


SEG = 8
ROT = math.pi / SEG   # flat faces on the sides, top and bottom


def loft_y(rings, mat, cx=0.0):
    """Closed solid through rings (y, r, z) along +Y, 8-sided, capped at both ends."""
    verts = []
    for y, r, z in rings:
        for k in range(SEG):
            a = ROT + 2 * math.pi * k / SEG
            verts.append((cx + r * math.cos(a), y, z + r * math.sin(a)))
    faces = [tuple(reversed(range(SEG))), tuple(range((len(rings) - 1) * SEG, len(rings) * SEG))]
    for q in range(len(rings) - 1):
        for k in range(SEG):
            a, b = q * SEG + k, q * SEG + (k + 1) % SEG
            faces.append((a, b, b + SEG, a + SEG))
    solid(verts, faces, mat)


def slab(root_y, c_root, c_tip, half_span, z, sweep, rise, t, mat, x_start=0.0, side=(-1, 1)):
    """Tapered wing-like slab from x_start to half_span on each side: leading edge at root_y (+sweep back at the tip)."""
    for s in side:
        xr, xt = s * x_start, s * half_span
        le_r, le_t = root_y, root_y - sweep
        v = [(xr, le_r, z - t / 2), (xr, le_r - c_root, z - t / 2), (xt, le_t - c_tip, z + rise - t * 0.3), (xt, le_t, z + rise - t * 0.3),
             (xr, le_r, z + t / 2), (xr, le_r - c_root, z + t / 2), (xt, le_t - c_tip, z + rise + t * 0.3), (xt, le_t, z + rise + t * 0.3)]
        solid(v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat)


F = P["fuselage"]
loft_y(F, "body")

# wings, tailplanes, fin
wy, wc, wt, span, wz, sweep, rise = P["wing"]
slab(wy, wc, wt, span / 2, wz, sweep, rise, P["wing_t"], "body")
ty, tc, tt, tspan, tz, tsweep, trise = P["tailplane"]
slab(ty, tc, tt, tspan / 2, tz, tsweep, trise, max(0.08, P["wing_t"] * 0.6), "body")
fy, fc_root, fc_tip, fz, fh, fsweep = P["fin"]
ft = max(0.1, P["wing_t"] * 0.5)
v = [(-ft / 2, fy, fz), (-ft / 2, fy - fc_root, fz), (-ft * 0.3, fy - fsweep - fc_tip, fz + fh), (-ft * 0.3, fy - fsweep, fz + fh),
     (ft / 2, fy, fz), (ft / 2, fy - fc_root, fz), (ft * 0.3, fy - fsweep - fc_tip, fz + fh), (ft * 0.3, fy - fsweep, fz + fh)]
solid(v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "tail")

# window band and cockpit glass on the fuselage sides (flat faces at x = +-r cos(pi/8))
y0, y1, z0, z1 = P["windows"]
r_mid = max(r for _, r, _ in F)
# the straight (full-width) part of the fuselage: window band and stripe stay on it
full = [y for y, r, _ in F if r >= 0.93 * r_mid]
y0, y1 = max(y0, min(full) + 0.2), min(y1, max(full) - 0.2)
xs = r_mid * math.cos(ROT)
for s in (-1, 1):
    a, b = sorted((s * (xs - 0.03), s * (xs + 0.015)))
    box(a, y0, z0, b, y1, z1, "glass")
nose_y, nose_r, nose_z = F[-2]
for s in (-1, 1):   # cockpit side windows on the nose taper (as wide as the fuselage where they start)
    yb = nose_y - nose_r * 1.1
    k = max(q for q in range(len(F) - 1) if F[q][0] <= yb)
    (ya, ra, za), (yc, rc, zc) = F[k], F[k + 1]
    rb = ra + (rc - ra) * (yb - ya) / (yc - ya)
    x = rb * math.cos(ROT)
    a, b = sorted((s * (x - 0.08), s * (x + 0.012)))
    box(a, yb, nose_z + nose_r * 0.05, b, nose_y - nose_r * 0.3, nose_z + nose_r * 0.38, "glass")
# cheat line: a coloured stripe under the windows
for s in (-1, 1):
    a, b = sorted((s * (xs - 0.03), s * (xs + 0.012)))
    box(a, min(full) + 0.1, z0 - (z1 - z0) * 0.55, b, max(full) - 0.1, z0 - (z1 - z0) * 0.2, "trim")

# ----------------------------------------------------------------------------- details
def quad_solid(v0, v1, mat):
    """Closed solid between two 4-vertex rings (v0 at the back, v1 at the front)."""
    solid(list(v0) + list(v1), [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat)


# windscreen: a thin slab 1.2 cm proud of the flat top face of the nose taper (lofted faces are linear between rings)
nose_y, nose_r, nose_z = F[-2]
yb_ = nose_y - nose_r * 1.1
k_ = max(q for q in range(len(F) - 1) if F[q][0] <= yb_)
(ya_, ra_, za_), (yc_, rc_, zc_) = F[k_], F[k_ + 1]


def top_at(y):
    t = (y - ya_) / (yc_ - ya_)
    r, z = ra_ + (rc_ - ra_) * t, za_ + (zc_ - za_) * t
    return z + r * math.cos(ROT), r * math.sin(ROT) * 0.92


ring = []
for y in (yb_, nose_y - nose_r * 0.3):
    zt, hw = top_at(y)
    ring.append([(-hw, y, zt - 0.05), (hw, y, zt - 0.05), (hw, y, zt + 0.012), (-hw, y, zt + 0.012)])
quad_solid(ring[0], ring[1], "glass")

# doors: light panels 2.5 cm proud of the flat fuselage sides, on the full-width part
zc_mid = [z for y, r, z in F if r >= 0.93 * r_mid][0]
dw = min(1.2, max(0.7, r_mid * 0.7))
dz0, dz1 = zc_mid - 0.36 * r_mid, min(z1 + 0.12 * r_mid, zc_mid + 0.36 * r_mid)
door_ys = [max(full) - 0.6 - dw] + ([min(full) + 0.6] if max(full) - min(full) > 6 else [])
for s in (-1, 1):
    for dy in door_ys:
        a, b = sorted((s * (xs - 0.05), s * (xs + 0.025)))
        box(a, dy, dz0, b, dy + dw, dz1, "door")

# navigation lights: red on the left (-x) wing tip, green on the right, white at the tail
k_nav = max(0.3, span / 40)
tip_le = wy - sweep
for s, m in ((-1, "nav_red"), (1, "nav_green")):
    a, b = sorted((s * (span / 2 - 0.4 * k_nav), s * (span / 2 - 0.04)))
    box(a, tip_le - 0.25 * k_nav, wz + rise - 0.1 * k_nav, b, tip_le + 0.1 * k_nav, wz + rise + 0.1 * k_nav, m)
ty0, tr0, tz0 = F[0]
box(-0.08 * k_nav - 0.07, ty0 - 0.15 * k_nav, tz0 - 0.08 * k_nav - 0.03, 0.08 * k_nav + 0.07, ty0 + 0.1, tz0 + 0.08 * k_nav + 0.03, "nav_white")

if SLUG == "plane-large":
    # winglets: upturned fins on the wing tips
    for s in (-1, 1):
        xa, xb = s * (span / 2 - 0.5), s * (span / 2 - 0.05)
        zt = wz + rise
        v0 = [(xa, tip_le - wt, zt - 0.1), (xb, tip_le - wt, zt - 0.1), (xb + s * 0.35, tip_le - wt - 1.2, zt + 3.2), (xa + s * 0.55, tip_le - wt - 1.2, zt + 3.2)]
        v1 = [(xa, tip_le - 0.3, zt - 0.1), (xb, tip_le - 0.3, zt - 0.1), (xb + s * 0.35, tip_le - wt - 0.3, zt + 3.2), (xa + s * 0.55, tip_le - wt - 0.3, zt + 3.2)]
        quad_solid(v0, v1, "tail")
    # flap-track fairings: slim pods under the trailing edge
    for s in (-1, 1):
        for fx in (6.5, 12.5, 18.0):
            t = fx / (span / 2)
            le = wy - sweep * t
            ch = wc + (wt - wc) * t
            zw = wz + rise * t - P["wing_t"] * 0.3
            loft_y([(le - ch - 1.6, 0.06, zw - 0.15), (le - ch - 0.6, 0.28, zw - 0.1), (le - ch * 0.55, 0.3, zw), (le - ch * 0.35, 0.08, zw + 0.1)],
                   "body", cx=s * fx)

# engines
for (ex, ey, er, el, ez) in P["engines"]:
    for s in (-1, 1):
        loft_y([(ey - el * 0.55, er * 0.55, ez), (ey - el * 0.25, er, ez), (ey + el * 0.4, er, ez), (ey + el * 0.45, er * 0.8, ez)],
               "metal" if not P.get("props") else "body", cx=s * ex)
        # pylon into the wing
        box(s * ex - 0.08, ey - el * 0.3, ez, s * ex + 0.08, ey + el * 0.1, wz + rise * ex / (span / 2) + 0.01, "body")
        box(s * ex - er * 0.75, ey + el * 0.43, ez - er * 0.75, s * ex + er * 0.75, ey + el * 0.46, ez + er * 0.75, "dark")
        if not P.get("props"):   # jet: exhaust cone behind the nacelle
            loft_y([(ey - el * 0.8, 0.08, ez), (ey - el * 0.6, er * 0.38, ez), (ey - el * 0.5, er * 0.4, ez)], "dark", cx=s * ex)
        if P.get("props"):
            # the propeller (spinner + blades) is its own mesh and object, so the Prop_Spin clip can turn it
            hub_y = ey + el * 0.5
            bm_body, bm = bm, bmesh.new()
            PROPS.append((bm, (s * ex, hub_y, ez)))
            loft_y([(hub_y - 0.05, er * 0.4, ez), (hub_y + 0.35, er * 0.25, ez), (hub_y + 0.6, 0.04, ez)], "dark", cx=s * ex)
            for k in range(2):
                a = math.radians(30 + 90 * k)
                c, sn = math.cos(a), math.sin(a)
                L, W = 1.9, 0.16
                pts = [(-W, -L), (W, -L), (W, L), (-W, L)]
                vv = []
                for dy in (hub_y + 0.12, hub_y + 0.2):
                    for (px, pz) in pts:
                        vv.append((s * ex + px * c - pz * sn, dy, ez + px * sn + pz * c))
                solid(vv, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "dark")
            bm = bm_body

# small plane: wing struts, nose propeller, fixed gear
if P.get("struts"):
    for s in (-1, 1):
        for yy in (wy - 0.3, wy - 1.1):
            v = [(s * 0.25, yy, 0.95), (s * 0.25, yy - 0.08, 0.95), (s * 2.6, yy - 0.08, wz + 0.02), (s * 2.6, yy, wz + 0.02)]
            v = v + [(x + s * 0.05, y, z) for (x, y, z) in v]
            solid(v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "metal")
if P.get("prop"):
    pr = P["prop"]
    bm_body, bm = bm, bmesh.new()   # the nose propeller is its own object too (Prop_Spin)
    PROPS.append((bm, (0.0, pr["y"], pr["z"])))
    loft_y([(pr["y"] - 0.2, 0.2, pr["z"]), (pr["y"] + 0.15, 0.16, pr["z"]), (pr["y"] + 0.35, 0.03, pr["z"])], "dark")
    for k in range(2):
        a = math.radians(70 + 90 * k)
        c, sn = math.cos(a), math.sin(a)
        L, W = pr["r"], 0.08
        vv = []
        for dy in (pr["y"] + 0.02, pr["y"] + 0.09):
            for (px, pz) in [(-W, -L), (W, -L), (W, L), (-W, L)]:
                vv.append((px * c - pz * sn, dy, pr["z"] + px * sn + pz * c))
        solid(vv, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "dark")
    bm = bm_body
if P["gear"] == "fixed":
    for (gx, gy) in ((-1.0, -0.2), (1.0, -0.2), (0.0, 2.9)):
        box(gx - 0.04, gy - 0.04, 0.3, gx + 0.04, gy + 0.04, 0.95, "metal")
        v = []
        for xo in (gx - 0.07, gx + 0.07):
            for k in range(8):
                a = 2 * math.pi * (k + 0.5) / 8
                v.append((xo, gy + 0.3 * math.cos(a), 0.3 * math.cos(math.pi / 8) + 0.3 * math.sin(a)))
        solid(v, [tuple(range(8)), tuple(range(8, 16))] + [(k, (k + 1) % 8, 8 + (k + 1) % 8, 8 + k) for k in range(8)], "dark")
        # wheel spat (fairing) over the upper part of the wheel
        loft_y([(gy - 0.5, 0.06, 0.45), (gy - 0.25, 0.24, 0.42), (gy + 0.2, 0.24, 0.4), (gy + 0.45, 0.05, 0.4)], "body", cx=gx)
elif P["gear"] == "pods":
    for s in (-1, 1):
        box(s * 1.35 - 0.5, -1.5, 1.0, s * 1.35 + 0.5, 3.0, 1.9, "body")   # sponson fairings, wheels up
elif P["gear"] == "belly":
    box(-1.6, -3.5, 1.15, 1.6, 6.0, 1.6, "body")   # wing-to-body fairing

# ----------------------------------------------------------------------------- finish
def add_uv(b):
    uv = b.loops.layers.uv.new("UVMap")
    for f in b.faces:
        ax = max(range(3), key=lambda i: abs(f.normal[i]))
        a, c = [(1, 2), (0, 2), (0, 1)][ax]
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co[a] / 4.0, lp.vert.co[c] / 4.0)


def to_mesh(b, name):
    """Mesh from a bmesh with only the material slots its faces use."""
    used = sorted({f.material_index for f in b.faces})
    remap = {old: new for new, old in enumerate(used)}
    for f in b.faces:
        f.material_index = remap[f.material_index]
    me_ = bpy.data.meshes.new(name)
    b.to_mesh(me_)
    b.free()
    names = sorted(MI, key=MI.get)
    for old in used:
        me_.materials.append(MATS[names[old]])
    return me_


# origin: x/y centre of the whole aeroplane, lowest point on z = 0 (propellers included)
every = list(bm.verts) + [v for b, _ in PROPS for v in b.verts]
zmin = min(v.co.z for v in every)
ymid = (min(v.co.y for v in every) + max(v.co.y for v in every)) / 2
for v in every:
    v.co.z -= zmin
    v.co.y -= ymid
add_uv(bm)
me = to_mesh(bm, SLUG)
ob = bpy.data.objects.new(SLUG, me)
col.objects.link(ob)
tris = sum(len(p.vertices) - 2 for p in me.polygons)

# propellers: mesh around their own hub (object origin on the spin axis), parented to the aeroplane;
# Prop_Spin: one shared action turning around the local Y axis (the nacelle axis, nose = +Y), 1 turn in 12 frames
# (0.4 s at 30 fps), keys every quarter turn with LINEAR interpolation so the speed is even and it loops seamlessly
if PROPS:
    scene.render.fps = 30
    scene.frame_start, scene.frame_end = 1, 12
    act = None
    for k, (b, (hx, hy, hz)) in enumerate(PROPS):
        hub = (hx, hy - ymid, hz - zmin)
        for v in b.verts:
            v.co.x -= hub[0]
            v.co.y -= hub[1]
            v.co.z -= hub[2]
        add_uv(b)
        pname = "Prop" if len(PROPS) == 1 else f"Prop_{'LR'[k]}"
        pm = to_mesh(b, pname)
        po = bpy.data.objects.new(pname, pm)
        col.objects.link(po)
        po.parent = ob
        po.location = hub
        po.rotation_mode = "XYZ"
        tris += sum(len(p.vertices) - 2 for p in pm.polygons)
        if act is None:
            for q in range(5):
                po.rotation_euler = (0.0, q * math.pi / 2, 0.0)
                po.keyframe_insert("rotation_euler", index=1, frame=1 + q * 3)
            act = po.animation_data.action
            act.name = "Prop_Spin"
            from bpy_extras import anim_utils
            cb = anim_utils.action_get_channelbag_for_slot(act, po.animation_data.action_slot)
            for fc in cb.fcurves:
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
        else:
            po.animation_data_create()
            po.animation_data.action = act
            po.animation_data.action_slot = PROPS_SLOT
        PROPS_SLOT = po.animation_data.action_slot
bpy.context.view_layer.update()
print("DIMS", tuple(round(v, 2) for v in ob.dimensions), "TRIS", tris)
ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f"{SLUG}.blend"))
bpy.ops.export_scene.gltf(filepath=str(ROOT / f"{SLUG}.glb"), export_format="GLB", export_apply=True, export_yup=True,
                          export_animations=bool(PROPS), export_animation_mode="ACTIONS", export_frame_range=True)
print("WROTE", ROOT)
