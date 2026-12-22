"""Builds Chip, the portfolio's assistant character, and exports it for the web.

    blender --background --python build_chip.py -- <out.glb> [preview.png]

Front of the model faces -Y in Blender, which becomes +Z in three.js.
Every part the site animates is its own named node with its origin at the joint:
Head, Screen, Glow* (status lights), Keyboard, Key_<A-Z|SPACE|ENTER>.
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
OUT = args[0]
PREVIEW = args[1] if len(args) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def srgb(hex_):
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(lin(int(hex_[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1,)


def material(name, color, rough=0.45, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


SHELL = material("Shell", "#F4F6F9", 0.28)
SHELL.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value = 0.5
SHELL.node_tree.nodes["Principled BSDF"].inputs["Coat Roughness"].default_value = 0.12
INK = material("Graphite", "#262C38", 0.42, 0.55)
BLUE = material("Blue", "#1F4FD0", 0.32)
GLASS = material("Screen", "#05070D", 0.08)
STEEL = material("Steel", "#AEB6C4", 0.3, 0.9)
GLOW = material("Glow", "#3D7BFF", 0.4)


def link(obj, mat=None, parent=None):
    scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def empty(name, loc, parent=None, rot=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    o.location, o.rotation_euler = loc, rot
    return link(o, None, parent)


def apply_mods(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    obj.modifiers.clear()
    obj.data = mesh
    return obj


def smooth(obj, angle=40):
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    obj.data.set_sharp_from_angle(angle=math.radians(angle))
    return obj


def hull(name, verts, mat, parent=None, loc=(0, 0, 0), bevel=0.1, seg=5, cutter=None):
    """Rounded solid from eight corners: bottom ring then top ring."""
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), mat, parent)
    o.location = loc
    b = o.modifiers.new("round", "BEVEL")
    b.width, b.segments, b.limit_method = bevel, seg, "NONE"
    if cutter:
        c = o.modifiers.new("cut", "BOOLEAN")
        c.object, c.operation, c.solver = cutter, "DIFFERENCE", "EXACT"
    apply_mods(o)
    return smooth(o)


def box(name, size, mat, parent=None, loc=(0, 0, 0), bevel=0.1, seg=5, cutter=None, back=1.0, top=1.0):
    x, y, z = (s / 2 for s in size)
    b, t = back, top
    verts = [(-x, -y, -z), (x, -y, -z), (x * b, y, -z * b), (-x * b, y, -z * b),
             (-x * t, -y * t, z), (x * t, -y * t, z), (x * b * t, y * t, z * b), (-x * b * t, y * t, z * b)]
    return hull(name, verts, mat, parent, loc, bevel, seg, cutter)


def lathe(name, profile, mat, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), seg=28):
    """Revolve (radius, z) points around Z."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z))
                          for i in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            face = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            face = list(dict.fromkeys(face))
            if len(face) > 2:
                bm.faces.new(face)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), mat, parent)
    o.location, o.rotation_euler = loc, rot
    return smooth(o, 35)


def ball(name, r, mat, parent=None, loc=(0, 0, 0), scale=(1, 1, 1), seg=24):
    n = seg // 2
    o = lathe(name, [(r * math.sin(math.pi * i / n), -r * math.cos(math.pi * i / n)) for i in range(n + 1)],
              mat, parent, loc, seg=seg)
    o.data.transform(Matrix.Diagonal((*scale, 1)))
    return o


def capsule(name, r, length, mat, parent=None, loc=(0, 0, 0), r2=None):
    """Hangs down from its origin along -Z."""
    r2 = r2 or r
    top = [(r * math.sin(math.pi / 2 * i / 6), r * math.cos(math.pi / 2 * i / 6)) for i in range(7)]
    top += [(r + (r2 - r) * i / 7, -length * i / 7) for i in range(1, 7)]
    bot = [(r2 * math.cos(math.pi / 2 * i / 6), -length - r2 * math.sin(math.pi / 2 * i / 6)) for i in range(7)]
    return lathe(name, top + bot, mat, parent, loc, seg=24)


def merge(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


chip = empty("Chip", (0, 0, 0))


# ── Curved surfaces and the panels that sit on them ──────────────────────────
def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def grid(name, fn, us, vs, mat, parent, loc=(0, 0, 0)):
    """Closed-in-u surface sampled from fn(u, v)."""
    bm = bmesh.new()
    rows = [[bm.verts.new(fn(u, v)) for u in us] for v in vs]
    for a, b in zip(rows, rows[1:]):
        for i in range(len(us)):
            j = (i + 1) % len(us)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    for row in (rows[0], rows[-1]):
        bm.faces.new(row)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), mat, parent)
    o.location = loc
    return smooth(o, 50)


def panel(name, fn, uc, vc, hu, hv, corner, lift, mat, parent, loc=(0, 0, 0), rings=22, per=12, edge=0.1, waist=0.0):
    """Rounded-rectangle panel laid over fn's surface, raised by `lift`, with rolled edges and 0-1 UVs."""
    out = []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(per):
            a = math.radians(a0 + 90 * i / (per - 1))
            out.append((cx * (1 - corner * hv / hu) + corner * hv / hu * math.cos(a), cy * (1 - corner) + corner * math.sin(a)))
    # Subdivide the long straight runs so the panel follows the curve underneath.
    dense = []
    for p, q in zip(out, out[1:] + out[:1]):
        n = max(1, int(math.hypot(q[0] - p[0], q[1] - p[1]) / 0.12))
        dense += [(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n)]

    def at(x, y, t):
        u, v = uc + x * hu * (1 - waist * (0.5 - y / 2)), vc + y * hv
        p, e = Vector(fn(u, v)), 1e-3
        n = (Vector(fn(u + e, v)) - p).cross(Vector(fn(u, v + e)) - p).normalized()
        k = max(0, (t - (1 - edge)) / edge)
        return p + n * (lift * math.sqrt(max(0, 1 - k * k)) - 0.02 * (k > 0.999))

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    ts = [i / 12 * (1 - edge) for i in range(1, 13)] + [1 - edge + edge * math.sin(math.pi / 2 * i / 8) for i in range(1, 9)]
    centre = bm.verts.new(at(0, 0, 0))
    coords = {centre: (0, 0)}
    loops = []
    for t in ts:
        ring = []
        for x, y in dense:
            w = bm.verts.new(at(x * t, y * t, t))
            coords[w] = (x * t, y * t)
            ring.append(w)
        loops.append(ring)
    n = len(dense)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((centre, loops[0][i], loops[0][j]))
        for a, b in zip(loops, loops[1:]):
            bm.faces.new((a[i], b[i], b[j], a[j]))
    for f in bm.faces:
        for lp in f.loops:
            x, y = coords[lp.vert]
            lp[uv].uv = (x / 2 + 0.5, y / 2 + 0.5)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), mat, parent)
    o.location = loc
    return smooth(o, 180)


def limb(name, a, b, r1, r2, mat, parent):
    a, b = Vector(a), Vector(b)
    o = capsule(name, r1, (b - a).length, mat, parent, a, r2)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = (a - b).to_track_quat("Z", "Y")
    return o


TAU = [2 * math.pi * i / 96 for i in range(72)]

# ── Torso: graphite frame under white plates ─────────────────────────────────
SECTIONS = [  # height, half width, half depth
    (0.0, 0.56, 0.44), (0.35, 0.58, 0.45), (0.75, 0.67, 0.49), (1.15, 0.82, 0.56), (1.45, 0.9, 0.58),
    (1.68, 0.83, 0.53), (1.84, 0.64, 0.44), (1.94, 0.44, 0.36), (1.98, 0.34, 0.32)]


def section(z):
    for (z0, w0, d0), (z1, w1, d1) in zip(SECTIONS, SECTIONS[1:]):
        if z <= z1:
            t = (z - z0) / (z1 - z0)
            return w0 + (w1 - w0) * t, d0 + (d1 - d0) * t
    return SECTIONS[-1][1:]


def soft_section(z):
    pts = [section(min(1.98, max(0, z + d))) for d in (-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12)]
    return sum(p[0] for p in pts) / 7, sum(p[1] for p in pts) / 7


def torso(u, z):
    w, d = soft_section(z)
    s, c = math.sin(u), -math.cos(u)
    r = (abs(s) ** 2.5 + abs(c) ** 2.5) ** (-1 / 2.5)
    return (w * r * s, d * r * c, z)


grid("Frame", torso, TAU, [1.98 * i / 44 for i in range(45)], INK, chip)
panel("ChestPlate", torso, 0, 1.33, 1.12, 0.47, 0.34, 0.055, SHELL, chip, waist=0.16)
panel("BackPlate", torso, math.pi, 1.3, 1.1, 0.5, 0.34, 0.055, SHELL, chip)
panel("Abdomen", torso, 0, 0.45, 0.8, 0.27, 0.3, 0.04, SHELL, chip)
lathe("Foot", [(0, 0), (0.76, 0), (0.8, 0.03), (0.8, 0.07), (0.76, 0.1), (0, 0.1)], INK, chip, (0, 0, 0), seg=64)

# ── Arms, posed to hold the keyboard ─────────────────────────────────────────
for side, s in (("L", 1), ("R", -1)):
    shoulder, elbow, wrist = (1.0 * s, 0, 1.5), (1.24 * s, 0.12, 0.8), (1.12 * s, -0.84, 0.62)
    ball(f"Joint{side}", 0.22, INK, chip, (0.94 * s, 0, 1.5), seg=32)
    ball(f"Shoulder{side}", 0.27, SHELL, chip, (1.09 * s, 0, 1.52), (0.86, 1.0, 1.02), seg=40)
    limb(f"Upper{side}", (1.13 * s, 0.02, 1.36), (1.22 * s, 0.1, 0.94), 0.145, 0.12, SHELL, chip)
    ball(f"Elbow{side}", 0.13, INK, chip, elbow, seg=28)
    a, b = Vector(elbow), Vector(wrist)
    limb(f"Fore{side}", a.lerp(b, 0.2), a.lerp(b, 0.84), 0.135, 0.1, SHELL, chip)
    limb(f"Wrist{side}", a.lerp(b, 0.8), a.lerp(b, 1.08), 0.078, 0.072, INK, chip)

# ── Keyboard: a slim slab, tilted so visitors can read it ────────────────────
TILT = math.radians(56)
kb = empty("Keyboard", (0, -1.12, 0.66), chip, (TILT, 0, 0))
kb.scale = (0.82, 0.82, 0.82)
box("Slab", (2.5, 1.06, 0.1), STEEL, kb, (0, 0, -0.03), bevel=0.048, seg=5)
box("Deck", (2.36, 0.92, 0.04), INK, kb, (0, 0, 0.012), bevel=0.018, seg=3)
P, GAP = 0.216, 0.028


def key(name, label, x, y, w=P - GAP, mat=SHELL, h=P - GAP):
    k = box(f"Key_{name}", (w, h, 0.075), mat, kb, (0, 0, 0), bevel=0.024, seg=4)
    if label:
        c = bpy.data.curves.new("t", "FONT")
        c.body, c.size, c.align_x, c.align_y, c.resolution_u = label, 0.092, "CENTER", "CENTER", 2
        t = link(bpy.data.objects.new("t", c))
        t.data.materials.append(INK)
        bpy.context.view_layer.update()
        flat = link(bpy.data.objects.new("tm", bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get()))), None, kb)
        flat.location = (0, 0, 0.0385)
        bpy.data.objects.remove(t)
        k = merge([k, flat], f"Key_{name}")
    k.location = (x, y, 0.068)
    return k


for r, row in enumerate(("QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM")):
    y = 0.325 - r * P
    x0 = -(len(row) - 1) / 2 * P - (0.11 if r == 2 else 0)
    for i, ch in enumerate(row):
        key(ch, ch, x0 + i * P, y)
key("ENTER", "", 0.862, 0.325 - 2 * P, w=0.404, mat=BLUE)
key("SPACE", "", 0, 0.325 - 3 * P, w=1.27)

# Hands grip the slab from the sides: palm outside, thumb on top, fingers behind.
for side, s in (("L", 1), ("R", -1)):
    box(f"Palm{side}", (0.15, 0.48, 0.25), SHELL, kb, (1.335 * s, 0.02, -0.07), bevel=0.07, seg=6)
    limb(f"Thumb{side}", (1.33 * s, 0.1, 0.045), (1.205 * s, 0.13, 0.05), 0.056, 0.048, INK, kb)
    for i in range(4):
        y = 0.19 - i * 0.115
        limb(f"Finger{side}{i}", (1.33 * s, y, -0.14), (1.08 * s, y, -0.15), 0.052, 0.046, INK, kb)

# ── Neck ─────────────────────────────────────────────────────────────────────
lathe("Collar", [(0.3, 0), (0.42, 0.0), (0.45, 0.03), (0.43, 0.075), (0.34, 0.09), (0.26, 0.09)], SHELL, chip, (0, 0, 1.93), seg=56)
rings = []
for i in range(6):
    z = i * 0.075
    rings += [(0.235, z), (0.262, z + 0.016), (0.262, z + 0.044), (0.235, z + 0.06)]
lathe("Neck", rings, INK, chip, (0, 0.03, 1.98), seg=48)
for s in (1, -1):
    limb("Rod", (0.31 * s, -0.12, 1.98), (0.27 * s, -0.1, 2.42), 0.026, 0.026, STEEL, chip)

# ── Head: one continuous shell with a wraparound glass visor ─────────────────
head = empty("Head", (0, 0.02, 2.36), chip)
CENTRE = (0, 0, 0.86)
A, B, C = 0.86, 0.95, 1.02


def skull(u, v):
    x, y, z = math.sin(u) * math.cos(v), -math.cos(u) * math.cos(v), math.sin(v)
    n = 2.4
    r = (abs(x / A) ** n + abs(y / B) ** n + abs(z / C) ** n) ** (-1 / n)
    x, y, z = x * r, y * r, z * r
    low = max(0, -z / C)
    return (x * (1 - 0.3 * low ** 1.5), y * (1 - 0.16 * low ** 1.4) - 0.05 * low, z)


grid("Skull", skull, TAU, [math.radians(-88 + 176 * i / 56) for i in range(57)], SHELL, head, CENTRE)
VU, VV = math.radians(64), math.radians(31)
VC = math.radians(5)
panel("VisorSeat", skull, 0, VC, VU * 1.05, VV * 1.09, 0.62, 0.012, INK, head, CENTRE, edge=0.05)
panel("Screen", skull, 0, VC, VU, VV, 0.62, 0.03, GLASS, head, CENTRE, edge=0.07)
# Chin vent and crown strip keep the white shell from reading as an egg.
panel("Chin", skull, 0, math.radians(-47), math.radians(17), math.radians(2.4), 0.98, 0.008, INK, head, CENTRE, edge=0.4)
panel("Crown", skull, 0, math.radians(62), math.radians(13), math.radians(11), 0.5, 0.012, INK, head, CENTRE, edge=0.2)
for s in (1, -1):
    rot, at = (0, math.radians(90) * s, 0), (0.79 * s, 0.1, 0.9)
    lathe("Hub", [(0.3, 0), (0.3, 0.1), (0.275, 0.125), (0.235, 0.125)], INK, head, at, rot, 56)
    lathe("GlowRing", [(0.236, 0.112), (0.236, 0.128), (0.205, 0.128), (0.205, 0.112)], GLOW, head, at, rot, 56)
    lathe("HubCap", [(0.206, 0.1), (0.2, 0.13), (0.17, 0.145), (0, 0.15)], SHELL, head, at, rot, 56)

# Status light on the chest.
panel("GlowChest", lambda u, v: tuple(Vector(torso(u, v)) * 1), 0, 1.62, 0.13, 0.014, 0.95, 0.066, GLOW, chip, edge=0.4)


# ── Ambient occlusion baked to vertex colours, for grounded contact shading ──
def bake_ao(samples=40, reach=0.75):
    import random
    from mathutils.bvhtree import BVHTree
    random.seed(4)
    bpy.context.view_layer.update()
    meshes = [o for o in scene.objects if o.type == "MESH"]
    verts, faces = [], []
    for o in meshes:
        base = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        faces += [[base + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, faces)
    dirs = []
    while len(dirs) < samples:
        d = Vector([random.uniform(-1, 1) for _ in range(3)])
        if 0.1 < d.length < 1:
            dirs.append(d.normalized())
    for o in meshes:
        rot = o.matrix_world.to_3x3().normalized()
        layer = o.data.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
        skip = o.name in ("Screen",) or o.name.startswith("Glow")
        values = []
        for v in o.data.vertices:
            occ = 0.0
            if not skip:
                n = (rot @ v.normal).normalized()
                p = o.matrix_world @ v.co + n * 0.012
                for d in dirs:
                    d = d if d.dot(n) > 0 else -d
                    hit = tree.ray_cast(p, (d + n * 0.35).normalized(), reach)
                    if hit[0]:
                        occ += (1 - hit[3] / reach) / samples
            k = max(0.3, 1 - occ * 1.15)
            values.append(k)
        # Average over neighbours a few times to hide sampling noise.
        for _ in range(3):
            total, count = list(values), [1] * len(values)
            for e in o.data.edges:
                i, j = e.vertices
                total[i] += values[j]
                total[j] += values[i]
                count[i] += 1
                count[j] += 1
            values = [t / c for t, c in zip(total, count)]
        for i, k in enumerate(values):
            layer.data[i].color = (k, k, k, 1)
        o.data.color_attributes.active_color = layer


bake_ao()

bpy.context.view_layer.update()
tris = sum(len(p.vertices) - 2 for o in scene.objects if o.type == "MESH" for p in o.data.polygons)
print("CHIP objects", len(scene.objects), "tris", tris)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_animations=False, export_vertex_color="ACTIVE")

if PREVIEW:
    bpy.ops.wm.save_as_mainfile(filepath=OUT.replace(".glb", ".blend"))
    cam = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam")))
    cam.data.lens = 70
    cam.location = (3.2, -13, 3.6)
    cam.rotation_euler = (Vector((0, 0, 2.25)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    for loc, e, size in (((-5, -6, 8), 900, 4), ((6, -4, 4), 260, 5), ((2, 6, 7), 500, 3)):
        l = bpy.data.lights.new("l", "AREA")
        l.energy, l.size = e, size
        lo = link(bpy.data.objects.new("l", l))
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 2)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    floor = bpy.data.meshes.new("floor")
    floor.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [], [(0, 1, 2, 3)])
    link(bpy.data.objects.new("floor", floor), material("Floor", "#AED5F7", 0.9))
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = srgb("#AED5F7")
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = 800, 900
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
