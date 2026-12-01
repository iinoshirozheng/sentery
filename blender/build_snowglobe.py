"""Procedural source of truth for the lottery stage: a snow globe on a
wooden Christmas table, with a fireplace, a starlit window and a toy train.

Run headless:  blender -b -P blender/build_snowglobe.py   (npm run build:assets)

Outputs
  public/models/snowglobe.glb   runtime asset loaded by three.js (committed)
  blender/snowglobe.blend       inspection copy for artists (git-ignored)

Contract with the three.js runtime (src/stage3d/SnowglobeScene.ts):
  * Blender units are metres, Z-up; the exporter converts to glTF Y-up.
  * Node names are API: "Glass", "AnchorVortex", "AnchorReveal", "AnchorFire"
    (where the firelight sits), "AnchorHearth" (where the flames burn; the
    runtime draws them), "DrawButton" (the key cap on the pedestal plaque, which the
    runtime pushes in when pressed) and "AnchorPlaque" (its face, which the runtime
    labels and hit-tests). No dots: GLTFLoader strips them. Renaming a node
    requires changing the runtime too.
  * Material "Glass" is replaced at runtime (real-time glass needs
    renderer-specific settings); every other material is used as exported.
  * Actions "SleighOrbit", "TreeStarSpin" and "TrainOrbit" are seamless loops.
  * The globe stands on the table at the origin; the table top is z = 0.
"""

import math
import random
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
GLB_PATH = ROOT / "public" / "models" / "snowglobe.glb"
BLEND_PATH = ROOT / "blender" / "snowglobe.blend"

GLOBE_Z = 1.4
GLOBE_R = 1.0
GROUND_Z = 0.8
GROUND_R = 0.79
GROUND_H = 0.14
FPS = 24

TABLE_W, TABLE_Y0, TABLE_Y1, TABLE_T = 11.5, -2.5, 2.5, 0.2
PLANKS = 7
WOOD_BANDS = 8
WALL_Y = 4.6
FLOOR_Z = -2.6
TRACK_R = 1.78
GAUGE = 0.15
GOLDEN = math.pi * (3 - math.sqrt(5))
rng = random.Random(3)


# ---------------------------------------------------------------- helpers

def srgb(hex_color):
    """'#RRGGBB' -> linear RGBA tuple (Blender shader inputs are linear)."""
    h = hex_color.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def ease(edge0, edge1, x):
    t = min(1.0, max(0.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3 - 2 * t)


def principled(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def make_material(name, color, rough=0.55, metal=0.0, emit=None, strength=0.0, coat=0.0, sheen=0.0):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = principled(mat)
    bsdf.inputs["Base Color"].default_value = srgb(color)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.12
    if sheen:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        bsdf.inputs["Sheen Roughness"].default_value = 0.45
    if emit:
        bsdf.inputs["Emission Color"].default_value = srgb(emit)
        bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def new_object(name, data, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    return obj


def empty(name, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), role=None):
    obj = new_object(name, None, parent, loc, rot)
    obj.empty_display_size = 0.1
    if role:
        obj["role"] = role
    return obj


def finish(obj, mat, bevel=0.0, segments=2, crease=35):
    """Smooth-shade with crisp creases; a bevel rounds every hard edge so it
    catches a highlight, and weighted normals keep the flat faces flat."""
    mesh = obj.data
    if mat is not None:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    if bevel:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(crease)
        normals = obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
        normals.keep_sharp = False
        normals.weight = 80
    else:
        mesh.set_sharp_from_angle(angle=math.radians(crease))
    return obj


def bmesh_object(name, build, parent, loc, rot):
    bm = bmesh.new()
    build(bm)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return new_object(name, mesh, parent, loc, rot)


def pydata_object(name, verts, faces, parent, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    return new_object(name, mesh, parent, loc, rot, scale)


def box(name, mat, parent, size, loc, rot=(0, 0, 0), bevel=0.008, segments=2):
    """Real dimensions live in the mesh (not object scale) so bevels stay even."""
    obj = bmesh_object(
        name, lambda bm: bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1))),
        parent, loc, rot)
    return finish(obj, mat, min(bevel, 0.45 * min(size)), segments)


def sphere(name, mat, parent, radius, loc, scale=(1, 1, 1), segments=24):
    obj = bmesh_object(
        name, lambda bm: bmesh.ops.create_uvsphere(
            bm, u_segments=segments, v_segments=max(4, segments // 2), radius=radius,
            matrix=Matrix.Diagonal((*scale, 1))),
        parent, loc, (0, 0, 0))
    return finish(obj, mat, crease=180)


def cone(name, mat, parent, r1, r2, depth, loc, rot=(0, 0, 0), vertices=24, bevel=0.0):
    obj = bmesh_object(
        name, lambda bm: bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=vertices,
            radius1=r1, radius2=r2, depth=depth),
        parent, loc, rot)
    return finish(obj, mat, bevel)


def cylinder(name, mat, parent, radius, depth, loc, rot=(0, 0, 0), vertices=32, bevel=0.0):
    return cone(name, mat, parent, radius, radius, depth, loc, rot, vertices, bevel)


def lathe(name, mat, parent, profile, loc=(0, 0, 0), rot=(0, 0, 0), segments=48,
          bevel=0.0, closed=False, scale=(1, 1, 1)):
    """Revolve an (r, z) profile about Z. Run the profile upward along the
    outside (and back down the inside of a hollow) so faces point outward."""
    verts, rings, faces = [], [], []
    for r, z in profile:
        if r < 1e-6:
            rings.append([len(verts)])
            verts.append((0, 0, z))
            continue
        rings.append(list(range(len(verts), len(verts) + segments)))
        verts.extend((r * math.cos(s * math.tau / segments), r * math.sin(s * math.tau / segments), z)
                     for s in range(segments))
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for a, b in pairs:
        for s in range(segments):
            t = (s + 1) % segments
            if len(a) > 1 and len(b) > 1:
                faces.append((a[s], a[t], b[t], b[s]))
            elif len(b) > 1:
                faces.append((a[0], b[t], b[s]))
            elif len(a) > 1:
                faces.append((a[s], a[t], b[0]))
    return finish(pydata_object(name, verts, faces, parent, loc, rot, scale), mat, bevel)


def torus(name, mat, parent, major, minor, loc, rot=(0, 0, 0), segments=48, sides=10,
          scale=(1, 1, 1)):
    profile = [(major + minor * math.cos(i * math.tau / sides), minor * math.sin(i * math.tau / sides))
               for i in range(sides)]
    obj = lathe(name, mat, parent, profile, loc, rot, segments, closed=True, scale=scale)
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    obj.data.set_sharp_from_angle(angle=math.pi)
    return obj


def tube(name, mat, parent, points, radius, loc=(0, 0, 0), rot=(0, 0, 0), cyclic=False, sides=2):
    """A round wire through the points (NURBS): handles, hooks, garlands, cables."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = sides
    curve.use_fill_caps = True
    curve.resolution_u = 5
    spline = curve.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for point, co in zip(spline.points, points):
        point.co = (*co, 1)
    spline.use_cyclic_u = cyclic
    spline.use_endpoint_u = not cyclic
    spline.order_u = min(4, len(points))
    curve.materials.append(mat)
    return new_object(name, curve, parent, loc, rot)


def star(name, mat, parent, radius, loc, depth=0.35):
    """Faceted five-point star standing in the XZ plane, facing -Y."""
    verts = [(0, -radius * depth, 0), (0, radius * depth, 0)]
    for i in range(10):
        r = radius if i % 2 == 0 else radius * 0.45
        a = math.pi / 2 + i * math.pi / 5
        verts.append((r * math.cos(a), 0, r * math.sin(a)))
    faces = []
    for i in range(10):
        a, b = 2 + i, 2 + (i + 1) % 10
        faces.append((0, b, a))
        faces.append((1, a, b))
    obj = pydata_object(name, verts, faces, parent, loc)
    obj.data.materials.append(mat)
    return obj


def project_uv(obj, mapping):
    """Planar UVs from a function of each vertex position in the parent's space."""
    mesh = obj.data
    layer = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    basis = obj.matrix_basis
    for loop in mesh.loops:
        layer.data[loop.index].uv = mapping(basis @ mesh.vertices[loop.vertex_index].co)
    return obj


def ground_z(x, y):
    """Height of the snow mound surface at (x, y)."""
    t = max(0.0, 1 - (x * x + y * y) / (GROUND_R * GROUND_R))
    return GROUND_Z + GROUND_H * math.sqrt(t)


def loop_spin(obj, action_name, seconds, axis=2):
    """One full turn about a local axis as a seamless looping action."""
    frames = round(seconds * FPS)
    obj.rotation_euler[axis] = 0
    obj.keyframe_insert("rotation_euler", index=axis, frame=0)
    obj.rotation_euler[axis] = math.tau
    obj.keyframe_insert("rotation_euler", index=axis, frame=frames)
    obj.animation_data.action.name = action_name


# --------------------------------------------------------------- textures

def image_from(name, rgb, data=False):
    height, width, _ = rgb.shape
    rgba = np.concatenate([np.clip(rgb, 0, 1), np.ones((height, width, 1))], axis=2)
    image = bpy.data.images.new(name, width, height)
    if data:
        image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(rgba.astype(np.float32).ravel())
    image.pack()
    return image


def normal_from_height(height_map, strength):
    du = np.roll(height_map, -1, axis=1) - np.roll(height_map, 1, axis=1)
    dv = np.roll(height_map, -1, axis=0) - np.roll(height_map, 1, axis=0)
    normal = np.stack([-du * strength, -dv * strength, np.ones_like(height_map)], axis=2)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    return normal * 0.5 + 0.5


def wood_maps(width=2048, height=1024):
    """Tileable boards: WOOD_BANDS rows, each its own tone, with grain relief
    and a groove between neighbours. Returns (tone, normal) arrays."""
    noise = np.random.default_rng(7)
    u = np.linspace(0, 1, width, endpoint=False)[None, :]
    rows = np.arange(height)[:, None]
    band = rows * WOOD_BANDS // height
    fine = np.convolve(noise.random(height * 4), np.ones(5) / 5, mode="same")
    phase = noise.random(WOOD_BANDS)[band] * math.tau
    warp = 9 * np.sin(math.tau * 2 * u + phase) + 4 * np.sin(math.tau * 5 * u + phase * 1.7)
    grain = fine[(rows * 4 + (warp * 4).astype(int) + band * 97) % fine.size]
    tone = (0.74 + 0.4 * noise.random(WOOD_BANDS))[band] * (0.7 + 0.6 * grain)
    edge = np.abs((rows * WOOD_BANDS / height) % 1 - 0.5) * 2
    groove = np.clip((edge - 0.93) / 0.07, 0, 1)
    tone = tone * (1 - 0.55 * groove)
    return tone, normal_from_height(grain - 3.0 * groove, 2.2)


def wallpaper_image(size=512):
    """Damask-like lattice: tone-on-tone diamonds with a small gilt dot."""
    v, u = np.mgrid[0:size, 0:size] / size
    def lattice(du, dv):
        return np.abs((u + du) % 1 - 0.5) + np.abs((v + dv) % 1 - 0.5)
    diamond = np.clip((0.3 - lattice(0, 0)) / 0.04, 0, 1) * np.clip((lattice(0, 0) - 0.16) / 0.04, 0, 1)
    dot = np.clip((0.07 - lattice(0.5, 0.5)) / 0.02, 0, 1)
    stripe = 0.5 + 0.5 * np.sin(u * math.tau * 16)
    base = np.array([0.07, 0.2, 0.15]) * (0.92 + 0.08 * stripe[..., None])
    rgb = base * (1 + 0.5 * diamond[..., None]) + np.array([0.5, 0.36, 0.12]) * dot[..., None]
    return image_from("Wallpaper", rgb)


def textured_material(name, image, rough, coat=0.0, normal=None, sheen=0.0):
    mat = make_material(name, "#FFFFFF", rough=rough, coat=coat, sheen=sheen)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    links.new(tex.outputs["Color"], principled(mat).inputs["Base Color"])
    if normal is not None:
        normal_tex = nodes.new("ShaderNodeTexImage")
        normal_tex.image = normal
        bump = nodes.new("ShaderNodeNormalMap")
        bump.inputs["Strength"].default_value = 1.0
        links.new(normal_tex.outputs["Color"], bump.inputs["Color"])
        links.new(bump.outputs["Normal"], principled(mat).inputs["Normal"])
    return mat


# ------------------------------------------------------------- components

DROOP = 0.32


def bough_mesh(name, mat, sides, rings):
    """A fir bough: a plump lobe along +X that droops toward its tip."""
    verts, faces = [], []
    for j in range(rings):
        t = j / rings
        w = 0.24 * math.sin(math.pi * (0.1 + 0.9 * t)) ** 0.8
        for s in range(sides):
            a = s * math.tau / sides
            verts.append((t, w * math.cos(a), -DROOP * t * t + 0.5 * w * math.sin(a)))
    verts.append((1, 0, -DROOP))
    for j in range(rings):
        for s in range(sides):
            a, b = j * sides + s, j * sides + (s + 1) % sides
            faces.append((a, b, b + sides, a + sides) if j < rings - 1 else (a, b, len(verts) - 1))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.materials.append(mat)
    return mesh


def fir(prefix, parent, loc, height, radius, levels, count, boughs, snow=None):
    """A fir built bough by bough over a dark core. Returns the bough tips
    (in the tree's space) so ornaments can hang from them."""
    tree = empty(prefix, parent, loc)
    cylinder(f"{prefix}Trunk", M["bark"], tree, height * 0.035, height * 0.3, (0, 0, height * 0.14),
             vertices=12)
    cone(f"{prefix}Core", M["pine_dark"], tree, radius * 0.5, 0, height * 0.8,
         (0, 0, height * 0.58), vertices=16)
    tips = []
    for level in range(levels):
        f = level / (levels - 1)
        z = height * (0.2 + 0.72 * f)
        r = radius * (0.1 + 0.9 * (1 - f) ** 0.9)
        n = max(5, round(count * r / radius))
        pitch = math.radians(-18 + 60 * f ** 1.5)
        for k in range(n):
            a = (k + 0.5 * (level % 2)) * math.tau / n + rng.uniform(-0.1, 0.1)
            length = r * rng.uniform(0.9, 1.08)
            w = max(1.5 * (math.tau * r * 0.6 / n) / 0.48, 0.35 * length)
            rot = (rng.uniform(-0.2, 0.2), -pitch + rng.uniform(-0.08, 0.08), a)
            new_object(f"{prefix}Bough", rng.choice(boughs), tree, (0, 0, z), rot, (length, w, w))
            if snow and (k + level) % 2 == 0:
                new_object(f"{prefix}Snow", snow, tree, (0, 0, z + 0.035 * height), rot,
                           (length * 0.78, w * 0.8, w * 0.8))
            tips.append(Euler(rot).to_matrix() @ Vector((length, 0, -DROOP * w)) + Vector((0, 0, z)))
    new_object(f"{prefix}Top", boughs[0], tree, (0, 0, height * 0.9), (0, -math.pi / 2, 0),
               (height * 0.13, height * 0.1, height * 0.1))
    return tree, tips


def gable_roof(prefix, mat, parent, width, depth, rise, z, thick, over, bevel):
    """Two slabs meeting at a ridge along Y, plus the gable walls beneath.
    Returns point(side, t, y, lift): t runs ridge (0) to eave (1)."""
    theta = math.atan2(rise, width / 2)
    half = width / 2 + over

    def point(side, t, y, lift=0.0):
        return (side * (t * half + lift * math.sin(theta)), y,
                z + rise - t * half * math.tan(theta) + lift * math.cos(theta))

    for side in (-1, 1):
        box(f"{prefix}Slab{side}", mat, parent, (half / math.cos(theta) + thick, depth + 2 * over, thick),
            point(side, 0.5, 0, thick / 2), rot=(0, side * theta, 0), bevel=bevel)
    return point


def gable_wall(name, mat, parent, width, depth, rise, z, bevel):
    verts = [(sx * width / 2, sy * depth / 2, z) for sy in (-1, 1) for sx in (-1, 1)]
    verts += [(0, -depth / 2, z + rise), (0, depth / 2, z + rise)]
    faces = [(0, 1, 4), (3, 2, 5), (1, 3, 5, 4), (2, 0, 4, 5), (0, 2, 3, 1)]
    return finish(pydata_object(name, verts, faces, parent), mat, bevel)


def gift(prefix, parent, loc, turn, gs, body, ribbon):
    root_ = empty(prefix, parent, loc, (0, 0, turn))
    h = gs * 0.8
    box(f"{prefix}Box", M[body], root_, (gs, gs, h * 0.82), (0, 0, h * 0.41), bevel=gs * 0.03)
    box(f"{prefix}Lid", M[body], root_, (gs * 1.07, gs * 1.07, h * 0.2), (0, 0, h * 0.9), bevel=gs * 0.025)
    box(f"{prefix}RibbonX", M[ribbon], root_, (gs * 1.09, gs * 0.16, h * 1.015), (0, 0, h * 0.5), bevel=gs * 0.012)
    box(f"{prefix}RibbonY", M[ribbon], root_, (gs * 0.16, gs * 1.09, h * 1.015), (0, 0, h * 0.5), bevel=gs * 0.012)
    for side in (-1, 1):
        torus(f"{prefix}Loop{side}", M[ribbon], root_, gs * 0.1, gs * 0.03,
              (side * gs * 0.14, 0, h + gs * 0.085), rot=(math.pi / 2, side * -0.5, 0),
              segments=18, sides=6, scale=(1.5, 0.85, 1.6))
    sphere(f"{prefix}Knot", M[ribbon], root_, gs * 0.06, (0, 0, h + gs * 0.05), segments=10)


def candle(prefix, parent, loc, height, r=0.07):
    """A wax pillar on a brass stick; the wax glows a little, as if lit within."""
    c = empty(prefix, parent, loc)
    lathe(f"{prefix}Stick", M["gold"], c, [
        (r * 2.2, 0), (r * 2.35, 0.012), (r * 2.1, 0.032), (r * 1.1, 0.045), (r * 0.9, 0.075),
        (r * 1.4, 0.09), (r * 1.55, 0.105), (r * 1.5, 0.115), (r * 1.05, 0.118)], segments=28, bevel=0.004)
    base = 0.115
    lathe(f"{prefix}Wax", M["wax"], c, [
        (r, base), (r, base + height - 0.015), (r * 0.94, base + height), (r * 0.8, base + height - 0.004),
        (r * 0.6, base + height - 0.02), (0, base + height - 0.024)], segments=24)
    cylinder(f"{prefix}Wick", M["coal"], c, 0.006, 0.05, (0, 0, base + height), vertices=6)
    z0, k = base + height + 0.012, r / 0.07
    lathe(f"{prefix}Flame", M["flame_y"], c, [
        (0, z0), (0.02 * k, z0 + 0.012 * k), (0.03 * k, z0 + 0.04 * k), (0.022 * k, z0 + 0.08 * k),
        (0.008 * k, z0 + 0.115 * k), (0, z0 + 0.135 * k)], segments=12)


def bauble(prefix, parent, loc, r, mat):
    sphere(prefix, M[mat], parent, r, loc, segments=28)
    lathe(f"{prefix}Cap", M["gold"], parent, [(r * 0.3, 0), (r * 0.32, r * 0.2), (r * 0.2, r * 0.26), (0, r * 0.27)],
          (loc[0], loc[1], loc[2] + r * 0.93), segments=12)
    torus(f"{prefix}Ring", M["gold"], parent, r * 0.13, r * 0.03, (loc[0], loc[1], loc[2] + r * 1.3),
          rot=(math.pi / 2, 0, 0.6), segments=12, sides=5)


BRICK_L, BRICK_H, BRICK_D, MORTAR = 0.4, 0.155, 0.2, 0.024


def brick_run(length, offset):
    """Spans of the bricks along one course of running bond."""
    pitch = BRICK_L + MORTAR
    joints = [k * pitch - offset for k in range(1, int(length / pitch) + 3)]
    edges = [0.0] + [j for j in joints if 0.1 < j < length - 0.1] + [length]
    return [(a + MORTAR / 2, b - MORTAR / 2) for a, b in zip(edges, edges[1:])]


def brick_box(prefix, parent, x0, x1, y0, y1, z0, z1):
    """Masonry on the front (-Y) and both side faces of a block, laid brick by brick."""
    box(f"{prefix}Mortar", M["mortar"], parent, (x1 - x0 - 0.03, y1 - y0 - 0.015, z1 - z0),
        ((x0 + x1) / 2, (y0 + y1) / 2 + 0.0075, (z0 + z1) / 2), bevel=0)
    courses = round((z1 - z0) / (BRICK_H + MORTAR))
    step = (z1 - z0) / courses
    tones = (M["brick"], M["brick"], M["brick_dark"], M["brick_light"])
    for course in range(courses):
        z = z0 + (course + 0.5) * step
        offset = (course % 2) * (BRICK_L + MORTAR) / 2
        for a, b in brick_run(x1 - x0, offset):
            box(f"{prefix}Brick", rng.choice(tones), parent, (b - a, BRICK_D, step - MORTAR),
                (x0 + (a + b) / 2, y0 + BRICK_D / 2, z), bevel=0.014, segments=1)
        for x in (x0 + BRICK_D / 2, x1 - BRICK_D / 2):
            for a, b in brick_run(y1 - y0 - BRICK_D - MORTAR, offset + 0.1):
                box(f"{prefix}Brick", rng.choice(tones), parent, (BRICK_D, b - a, step - MORTAR),
                    (x, y0 + BRICK_D + MORTAR + (a + b) / 2, z), bevel=0.014, segments=1)


def curtain(name, mat, parent, x_out, x_in, z_top, z_bot, y):
    """A drawn-back drape: full width at the rod, gathered at the tieback."""
    cols, rows = 44, 14
    verts, faces = [], []
    for j in range(rows + 1):
        t = j / rows
        gather = 1 - 0.58 * ease(0.0, 0.6, t) + 0.12 * ease(0.6, 1.0, t)
        for i in range(cols + 1):
            s = i / cols
            fold = math.sin(s * math.pi * 11) * 0.085 * (1.25 - 0.6 * gather)
            verts.append((x_out + (x_in - x_out) * s * gather, y + fold, z_top + (z_bot - z_top) * t))
    for j in range(rows):
        for i in range(cols):
            a = j * (cols + 1) + i
            faces.append((a, a + 1, a + cols + 2, a + cols + 1))
    return finish(pydata_object(name, verts, faces, parent), mat, crease=180)


def wheel(prefix, parent, loc, r=0.05):
    torus(f"{prefix}Rim", M["gold"], parent, r * 0.84, r * 0.17, loc, rot=(math.pi / 2, 0, 0),
          segments=20, sides=6)
    cylinder(f"{prefix}Hub", M["gold"], parent, r * 0.3, 0.028, loc, rot=(math.pi / 2, 0, 0), vertices=10)
    for k in range(3):
        box(f"{prefix}Spoke{k}", M["gold"], parent, (r * 1.6, 0.01, r * 0.16), loc,
            rot=(0, k * math.pi / 3, 0), bevel=0)


# ------------------------------------------------------------------ scene

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
# Constant angular speed so the exported loops have no ease in/out seam.
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"

M = {
    "lacquer": make_material("Lacquer", "#7E0F1E", rough=0.3, coat=1.0),
    "gold": make_material("Gold", "#E2B24C", rough=0.26, metal=1.0),
    "glass": make_material("Glass", "#EAF6FF", rough=0.02),
    "snow": make_material("Snow", "#F4F8FF", rough=0.9, sheen=0.5),
    "pine": make_material("Pine", "#17603A", rough=0.75, sheen=0.15),
    "pine_dark": make_material("PineDark", "#0D3F25", rough=0.8, sheen=0.15),
    "pine_light": make_material("PineLight", "#217546", rough=0.72, sheen=0.15),
    "wood": make_material("Wood", "#6B4226", rough=0.7),
    "bark": make_material("Bark", "#3B2618", rough=0.9),
    "log_end": make_material("LogEnd", "#B98A55", rough=0.8),
    "ginger": make_material("Gingerbread", "#A85F2A", rough=0.82),
    "candy": make_material("CandyRed", "#D21F38", rough=0.25, coat=0.8),
    "green": make_material("RibbonGreen", "#178A4C", rough=0.35, coat=0.5),
    "cream": make_material("Cream", "#F7EBCF", rough=0.5, coat=0.2),
    "coal": make_material("Coal", "#17171C", rough=0.55),
    "iron": make_material("Iron", "#22242B", rough=0.45, metal=0.9),
    "carrot": make_material("Carrot", "#F27F1B", rough=0.6),
    "fur": make_material("ReindeerFur", "#8A5A33", rough=0.85, sheen=0.4),
    "skin": make_material("Skin", "#F2C29B", rough=0.7),
    "window": make_material("WindowGlow", "#FFD46B", emit="#FFC44D", strength=3.5),
    "star": make_material("StarGlow", "#FFE27D", emit="#FFD24A", strength=6.0),
    "nose": make_material("NoseGlow", "#FF3B30", emit="#FF2A1F", strength=8.0),
    "bulb_r": make_material("BulbRed", "#FF5A5A", emit="#FF3344", strength=5.0),
    "bulb_g": make_material("BulbGreen", "#5AFF9C", emit="#2BE07A", strength=5.0),
    "bulb_b": make_material("BulbBlue", "#7DC8FF", emit="#4AA8FF", strength=5.0),
    "bauble": make_material("Bauble", "#DDE6F2", rough=0.18, metal=1.0),
    "icing": make_material("Icing", "#FFF8EE", rough=0.35, coat=0.6),
    "felt": make_material("Felt", "#4A0B16", rough=0.95, sheen=0.25),
    "velvet": make_material("Velvet", "#6E0D1C", rough=0.85, sheen=1.0),
    "rail": make_material("Rail", "#4A4F5C", rough=0.3, metal=1.0),
    "brick": make_material("Brick", "#7C3A2B", rough=0.92),
    "brick_dark": make_material("BrickDark", "#5E2A20", rough=0.92),
    "brick_light": make_material("BrickLight", "#94503A", rough=0.9),
    "mortar": make_material("Mortar", "#8C8377", rough=0.95),
    "soot": make_material("Soot", "#100B09", rough=0.95),
    "ember": make_material("Ember", "#3A0A00", emit="#FF4A0A", strength=5.0),
    "mantel": make_material("Mantel", "#3A2114", rough=0.45, coat=0.5),
    "night": make_material("NightSky", "#081633", emit="#0C2050", strength=0.5),
    "hill": make_material("SnowHill", "#8FA6CC", rough=0.9, emit="#1C3260", strength=0.5),
    "moon": make_material("Moon", "#FFF6DC", emit="#FFF0C2", strength=2.2),
    "flame_y": make_material("FlameInner", "#000000", emit="#FFC23D", strength=3.2),
    "wax": make_material("Wax", "#F6E7C4", rough=0.45, emit="#FFB25A", strength=0.35),
    "cocoa": make_material("Cocoa", "#3B1D10", rough=0.25, coat=0.5),
}
wood_tone, wood_normal = wood_maps()
WOOD_NORMAL = image_from("WoodNormal", wood_normal, data=True)
M["table"] = textured_material(
    "TableWood", image_from("WoodPlanks", wood_tone[..., None] * np.array([0.52, 0.3, 0.15])),
    rough=0.42, coat=0.45, normal=WOOD_NORMAL)
M["panel"] = textured_material(
    "PanelWood", image_from("WoodPanels", wood_tone[..., None] * np.array([0.27, 0.14, 0.075])),
    rough=0.5, coat=0.3, normal=WOOD_NORMAL)
M["wall"] = textured_material("Wallpaper", wallpaper_image(), rough=0.9, sheen=0.3)

GREENS = ("pine", "pine", "pine_dark", "pine_light")
BOUGHS = [bough_mesh(f"Bough{k}", M[k], sides=7, rings=6) for k in GREENS]
TWIGS = [bough_mesh(f"Twig{k}", M[k], sides=5, rings=4) for k in GREENS]
SNOW_TWIG = bough_mesh("SnowTwig", M["snow"], sides=5, rings=4)
bulbs = (M["bulb_r"], M["bulb_g"], M["bulb_b"], M["window"])

root = empty("Snowglobe")

# --- pedestal: a turned, lacquered plinth with gilt mouldings
lathe("BaseFoot", M["gold"], root, [(1.08, 0), (1.105, 0.035), (1.09, 0.075), (1.035, 0.1), (0.99, 0.11)],
      segments=96, bevel=0.006)
lathe("BaseBody", M["lacquer"], root, [
    (0.99, 0.1), (1.0, 0.135), (0.985, 0.2), (0.955, 0.3), (0.935, 0.4), (0.94, 0.5), (0.955, 0.56)],
    segments=96)
lathe("BaseCollar", M["gold"], root, [
    (0.96, 0.55), (0.99, 0.575), (0.99, 0.605), (0.945, 0.635), (0.905, 0.7), (0.89, 0.76),
    (0.865, 0.778), (0.78, 0.78)], segments=96, bevel=0.005)
torus("BaseTrim", M["gold"], root, 1.0, 0.016, (0, 0, 0.15), segments=96, sides=8)
bead = sphere("BaseBead0", M["gold"], root, 0.021, (0.972, 0, 0.59), segments=10)
for i in range(1, 72):
    a = i * math.tau / 72
    new_object(f"BaseBead{i}", bead.data, root, (0.972 * math.cos(a), 0.972 * math.sin(a), 0.59))
# The draw button: a gold bezel fixed to the pedestal and a key cap standing
# proud of it. Only the cap moves, and at full travel it is still a hair above
# the bezel, so it never sinks into the pedestal.
box("BasePlaque", M["gold"], root, (0.56, 0.09, 0.17), (0, -0.94, 0.34), bevel=0.014, segments=3)
button = empty("DrawButtonRig", root)
box("DrawButtonCap", M["lacquer"], button, (0.49, 0.06, 0.1), (0, -0.977, 0.34), bevel=0.012, segments=3)

# --- glass dome and snow mound
finish(bmesh_object("Glass", lambda bm: bmesh.ops.create_uvsphere(
    bm, u_segments=96, v_segments=48, radius=GLOBE_R), root, (0, 0, GLOBE_Z), (0, 0, 0)), M["glass"], crease=180)
sphere("SnowGround", M["snow"], root, GROUND_R, (0, 0, GROUND_Z),
       scale=(1, 1, GROUND_H / GROUND_R), segments=64)
for i in range(9):  # soft drifts break up the mound's perfect dome
    a, r = i * GOLDEN, 0.25 + 0.05 * (i % 5)
    dx, dy = r * math.cos(a), r * math.sin(a)
    sphere(f"SnowDrift{i}", M["snow"], root, 0.12, (dx, dy, ground_z(dx, dy) - 0.035),
           scale=(1.5, 1.1, 0.42), segments=16)

# --- gingerbread cottage
hx, hy = -0.12, 0.12
house = empty("House", root, (hx, hy, ground_z(hx, hy) - 0.02), (0, 0, math.radians(-12)))
box("HouseBody", M["ginger"], house, (0.42, 0.32, 0.24), (0, 0, 0.12), bevel=0.012)
gable_wall("HouseGable", M["ginger"], house, 0.42, 0.32, 0.17, 0.24, 0.008)
house_roof = gable_roof("HouseRoof", M["snow"], house, 0.42, 0.32, 0.17, 0.24, 0.035, 0.05, 0.016)
cylinder("HouseRidge", M["snow"], house, 0.03, 0.43, (0, 0, 0.445), rot=(math.pi / 2, 0, 0), vertices=12)
box("HouseChimney", M["candy"], house, (0.07, 0.07, 0.17), (0.12, 0.05, 0.4), bevel=0.006)
box("HouseChimneySnow", M["snow"], house, (0.095, 0.095, 0.03), (0.12, 0.05, 0.495), bevel=0.012)
box("HouseDoor", M["candy"], house, (0.08, 0.02, 0.15), (0, -0.165, 0.075), bevel=0.006)
torus("HouseDoorWreath", M["pine"], house, 0.022, 0.009, (0, -0.18, 0.105), rot=(math.pi / 2, 0, 0),
      segments=14, sides=6)
sphere("HouseDoorKnob", M["gold"], house, 0.008, (0.026, -0.178, 0.06), segments=8)
for i, wx in enumerate((-0.13, 0.13)):
    box(f"HouseWindow{i}", M["window"], house, (0.08, 0.02, 0.08), (wx, -0.162, 0.14), bevel=0.004)
    box(f"HouseMullionV{i}", M["cream"], house, (0.01, 0.026, 0.08), (wx, -0.163, 0.14), bevel=0)
    box(f"HouseMullionH{i}", M["cream"], house, (0.08, 0.026, 0.01), (wx, -0.163, 0.14), bevel=0)
    box(f"HouseSill{i}", M["snow"], house, (0.1, 0.035, 0.018), (wx, -0.168, 0.095), bevel=0.006)
box("HouseSideWindow", M["window"], house, (0.02, 0.1, 0.08), (0.213, 0, 0.14), bevel=0.004)
for i in range(9):
    sphere(f"HouseBulb{i}", bulbs[i % 4], house, 0.013, (-0.24 + i * 0.06, -0.215, 0.228), segments=8)
for i in range(8):  # icicle drips along the front eave
    for side in (-1, 1):
        px, py, pz = house_roof(side, 0.25 + i * 0.1, -0.21)
        sphere(f"HouseDrip{side}{i}", M["snow"], house, 0.014, (px, py, pz - 0.012),
               scale=(1, 1, 1.4 + (i % 3) * 0.5), segments=8)

# --- fir trees (x, y, height); the first one carries the animated star
TREES = [(0.34, 0.2, 0.62), (-0.5, -0.05, 0.42), (0.52, -0.18, 0.36),
         (-0.3, 0.45, 0.46), (0.1, 0.52, 0.4)]
for i, (tx, ty, th) in enumerate(TREES):
    tree, tips = fir(f"Tree{i}", root, (tx, ty, ground_z(tx, ty) - 0.02), th, th * 0.3,
                     levels=7, count=11, boughs=TWIGS, snow=SNOW_TWIG)
    if i == 0:
        tree_star = star("TreeStar", M["star"], tree, 0.075, (0, 0, th * 1.1))
        loop_spin(tree_star, "TreeStarSpin", seconds=6)
        for b, tip in enumerate(tips[::3]):
            sphere(f"Tree{i}Bulb{b}", bulbs[b % 4], tree, 0.015, tip, segments=8)

# --- snowman
sx, sy = 0.2, -0.42
snowman = empty("Snowman", root, (sx, sy, ground_z(sx, sy) - 0.02), (0, 0, math.radians(15)))
sphere("SnowmanBottom", M["snow"], snowman, 0.1, (0, 0, 0.09), scale=(1, 1, 0.92))
sphere("SnowmanMiddle", M["snow"], snowman, 0.075, (0, 0, 0.215), scale=(1, 1, 0.94))
sphere("SnowmanHead", M["snow"], snowman, 0.055, (0, 0, 0.32))
cone("SnowmanNose", M["carrot"], snowman, 0.012, 0, 0.06, (0, -0.075, 0.32),
     rot=(math.radians(90), 0, 0), vertices=10)
for i, ex in enumerate((-0.02, 0.02)):
    sphere(f"SnowmanEye{i}", M["coal"], snowman, 0.008, (ex, -0.048, 0.338), segments=8)
for i in range(5):
    a = math.radians(-50 + i * 25)
    sphere(f"SnowmanSmile{i}", M["coal"], snowman, 0.005,
           (0.028 * math.sin(a), -0.05, 0.312 - 0.014 * math.cos(a)), segments=6)
for i in range(3):
    sphere(f"SnowmanButton{i}", M["coal"], snowman, 0.008, (0, -0.073, 0.19 + i * 0.03), segments=8)
for side in (-1, 1):
    tube(f"SnowmanArm{side}", M["bark"], snowman,
         [(side * 0.06, 0, 0.23), (side * 0.12, -0.01, 0.27), (side * 0.17, -0.02, 0.33)], 0.006, sides=1)
torus("SnowmanScarf", M["candy"], snowman, 0.05, 0.017, (0, 0, 0.275), segments=24, sides=8)
box("SnowmanScarfTail", M["candy"], snowman, (0.03, 0.012, 0.075), (0.035, -0.052, 0.24),
    rot=(0.15, 0.25, 0), bevel=0.005)
cylinder("SnowmanHatBrim", M["coal"], snowman, 0.062, 0.01, (0, 0, 0.365), vertices=24, bevel=0.003)
cylinder("SnowmanHat", M["coal"], snowman, 0.04, 0.075, (0, 0, 0.405), vertices=24, bevel=0.006)
cylinder("SnowmanHatBand", M["candy"], snowman, 0.0415, 0.016, (0, 0, 0.382), vertices=24)

# --- gifts (x, y, size, box material, ribbon material)
GIFTS = [(-0.28, -0.4, 0.11, "candy", "gold"), (-0.42, -0.3, 0.08, "green", "candy"),
         (-0.18, -0.52, 0.07, "cream", "green"), (0.46, 0.02, 0.09, "candy", "cream")]
for i, (gx, gy, gs, body, ribbon) in enumerate(GIFTS):
    gift(f"Gift{i}", root, (gx, gy, ground_z(gx, gy) - 0.01), i * 0.7, gs, body, ribbon)

# --- lamp posts
for i, (lx, ly) in enumerate(((-0.02, -0.3), (0.58, 0.3), (-0.6, 0.25))):
    lamp = empty(f"Lamp{i}", root, (lx, ly, ground_z(lx, ly) - 0.01))
    lathe(f"Lamp{i}Post", M["iron"], lamp, [
        (0.022, 0), (0.024, 0.012), (0.012, 0.03), (0.008, 0.06), (0.008, 0.235), (0.016, 0.245),
        (0.02, 0.255)], segments=10)
    sphere(f"Lamp{i}Light", M["window"], lamp, 0.027, (0, 0, 0.28), scale=(1, 1, 1.15), segments=14)
    cone(f"Lamp{i}Cap", M["iron"], lamp, 0.04, 0.004, 0.03, (0, 0, 0.322), vertices=12)
    sphere(f"Lamp{i}Snow", M["snow"], lamp, 0.03, (0, 0, 0.332), scale=(1, 1, 0.4), segments=10)

# --- sleigh flight: a pivot at the globe axis spins; the rig rides its rim
orbit = empty("SleighOrbit", root, (0, 0, GLOBE_Z + 0.42))
loop_spin(orbit, "SleighOrbit", seconds=10)
# The rig is built facing +X; at (0, -R) on a counter-clockwise orbit +X is the heading.
sleigh = empty("Sleigh", orbit, (0, -0.56, 0), (math.radians(8), 0, 0))
box("SleighBody", M["candy"], sleigh, (0.2, 0.11, 0.07), (-0.12, 0, 0.02), bevel=0.022, segments=3)
box("SleighBack", M["candy"], sleigh, (0.03, 0.11, 0.11), (-0.215, 0, 0.06), bevel=0.012)
box("SleighTrim", M["gold"], sleigh, (0.21, 0.116, 0.012), (-0.12, 0, 0.056), bevel=0.004)
for i, ry in enumerate((-0.045, 0.045)):
    tube(f"SleighRunner{i}", M["gold"], sleigh,
         [(-0.25, ry, -0.04), (-0.05, ry, -0.042), (0.03, ry, -0.04), (0.06, ry, -0.015), (0.045, ry, 0.012)],
         0.005, sides=1)
    for j, sxo in enumerate((-0.19, -0.05)):
        box(f"SleighStrut{i}{j}", M["gold"], sleigh, (0.008, 0.008, 0.035), (sxo, ry, -0.022), bevel=0)
sphere("SantaBody", M["candy"], sleigh, 0.045, (-0.13, 0, 0.085), scale=(1, 1, 1.15), segments=16)
sphere("SantaHead", M["skin"], sleigh, 0.028, (-0.125, 0, 0.158), segments=14)
sphere("SantaBeard", M["snow"], sleigh, 0.024, (-0.108, 0, 0.142), scale=(0.8, 1, 1.1), segments=12)
cone("SantaHat", M["candy"], sleigh, 0.028, 0, 0.06, (-0.135, 0, 0.2),
     rot=(0, math.radians(-20), 0), vertices=14)
torus("SantaHatBrim", M["snow"], sleigh, 0.026, 0.008, (-0.128, 0, 0.176), segments=14, sides=6)
sphere("SantaHatPom", M["snow"], sleigh, 0.011, (-0.148, 0, 0.232), segments=8)
sphere("SleighSack", M["green"], sleigh, 0.04, (-0.185, 0, 0.09), scale=(0.9, 1, 1.1), segments=12)
tube("SleighReins", M["gold"], sleigh, [(-0.1, 0, 0.1), (0.1, 0, 0.06), (0.3, 0, 0.075)], 0.002, sides=0)
for i, dx in enumerate((0.12, 0.3)):
    deer = empty(f"Reindeer{i}", sleigh, (dx, 0, 0.01 + i * 0.02))
    sphere(f"Reindeer{i}Body", M["fur"], deer, 0.035, (0, 0, 0.02), scale=(1.7, 0.9, 0.9), segments=14)
    cone(f"Reindeer{i}Neck", M["fur"], deer, 0.016, 0.011, 0.055, (0.048, 0, 0.05),
         rot=(0, math.radians(35), 0), vertices=10)
    sphere(f"Reindeer{i}Head", M["fur"], deer, 0.02, (0.068, 0, 0.078), scale=(1.3, 0.9, 0.9), segments=12)
    nose = M["nose"] if i == 1 else M["coal"]
    sphere(f"Reindeer{i}Nose", nose, deer, 0.008, (0.096, 0, 0.076), segments=8)
    sphere(f"Reindeer{i}Tail", M["cream"], deer, 0.009, (-0.06, 0, 0.032), segments=6)
    for j, (lx, ly) in enumerate(((0.035, 0.015), (0.035, -0.015), (-0.035, 0.015), (-0.035, -0.015))):
        swing = math.radians(28 if j < 2 else -28)
        cone(f"Reindeer{i}Leg{j}", M["fur"], deer, 0.004, 0.007, 0.05,
             (lx + math.sin(swing) * 0.02, ly, -0.025), rot=(0, swing, 0), vertices=6)
    for j, side in enumerate((-1, 1)):
        tube(f"Reindeer{i}Antler{j}", M["cream"], deer,
             [(0.062, side * 0.01, 0.092), (0.058, side * 0.02, 0.112), (0.066, side * 0.03, 0.132)],
             0.003, sides=0)
        tube(f"Reindeer{i}Tine{j}", M["cream"], deer,
             [(0.058, side * 0.02, 0.112), (0.072, side * 0.024, 0.118)], 0.0025, sides=0)

# ======================================================================
# The room: a wooden table set for Christmas Eve, in front of a fireplace,
# a starlit window and the big tree. Globe-relative, table top at z = 0.
# ======================================================================

room = empty("RoomRoot")

# --- wooden table: planks run along X, each sampling its own grain band
plank_w = (TABLE_Y1 - TABLE_Y0) / PLANKS
for i in range(PLANKS):
    y_lo = TABLE_Y0 + i * plank_w
    plank = box(f"Plank{i}", M["table"], room, (TABLE_W, plank_w - 0.01, TABLE_T),
                (0, y_lo + plank_w / 2, -TABLE_T / 2), bevel=0.014, segments=3)
    project_uv(plank, lambda co, band=i, y_lo=y_lo: (
        co.x * 0.2 + band * 0.37, (band % WOOD_BANDS + 0.12 + 0.76 * (co.y - y_lo) / plank_w) / WOOD_BANDS))
box("TableApron", M["mantel"], room, (TABLE_W - 0.6, 0.12, 0.5), (0, TABLE_Y0 + 0.35, -TABLE_T - 0.25))

# --- felt mat and the toy railway circling the globe
lathe("FeltMat", M["felt"], room, [(2.2, 0), (2.212, 0.009), (2.195, 0.018), (0, 0.018)], segments=96)
torus("FeltTrim", M["gold"], room, 2.2, 0.016, (0, 0, 0.014), segments=96, sides=8)
torus("FeltStitch", M["gold"], room, 2.08, 0.006, (0, 0, 0.018), segments=96, sides=5)
for i, r in enumerate((TRACK_R - GAUGE / 2, TRACK_R + GAUGE / 2)):
    lathe(f"Rail{i}", M["rail"], room, [(r - 0.009, 0.04), (r + 0.009, 0.04), (r + 0.004, 0.052),
                                        (r + 0.008, 0.064), (r - 0.008, 0.064), (r - 0.004, 0.052)],
          segments=128, closed=True)
for i in range(56):
    a = i * math.tau / 56
    box(f"Tie{i}", M["bark"], room, (0.27, 0.055, 0.024),
        (TRACK_R * math.cos(a), TRACK_R * math.sin(a), 0.03), rot=(0, 0, a), bevel=0.005, segments=1)

# --- candy house (front faces -Y, turned toward the globe)
candy = empty("CandyHouse", room, (3.3, 0.5, 0), (0, 0, math.radians(-20)))
lathe("CandyYard", M["icing"], candy, [(1.2, 0), (1.21, 0.012), (1.12, 0.035), (0.6, 0.05), (0, 0.05)],
      (0, -0.1, 0), segments=48, scale=(1, 0.9, 1))
box("CandyBody", M["ginger"], candy, (1.3, 1.0, 0.8), (0, 0, 0.4), bevel=0.035, segments=3)
gable_wall("CandyGable", M["ginger"], candy, 1.3, 1.0, 0.62, 0.8, 0.02)
gable_roof("CandyRoof", M["ginger"], candy, 1.3, 1.0, 0.62, 0.8, 0.07, 0.2, 0.025)
candy_roof = gable_roof("CandyRoofIcing", M["icing"], candy, 1.3, 1.0, 0.62, 0.87, 0.05, 0.215, 0.025)
cylinder("CandyRidge", M["icing"], candy, 0.075, 1.46, (0, 0, 1.53), rot=(math.pi / 2, 0, 0),
         vertices=16, bevel=0.03)
gumdrop = [(0.07, 0), (0.074, 0.012), (0.066, 0.05), (0.04, 0.085), (0, 0.098)]
gum_mats = (M["candy"], M["green"], M["gold"], M["bulb_b"])
theta = math.atan2(0.62, 0.65)
for side in (-1, 1):
    for row, t in enumerate((0.26, 0.5, 0.74)):
        for col in range(4):
            gy = -0.45 + col * 0.3 + (row % 2) * 0.08
            lathe(f"Gumdrop{side}{row}{col}", gum_mats[(row + col + side) % 4], candy, gumdrop,
                  candy_roof(side, t, gy, 0.045), rot=(0, side * theta, 0), segments=14)
    for i in range(11):  # icing drips along each eave, and down the front rake
        py = -0.68 + i * 0.136
        px, _, pz = candy_roof(side, 1.0, py, 0.02)
        sphere(f"CandyDrip{side}{i}", M["icing"], candy, 0.05, (px - side * 0.02, py, pz - 0.03),
               scale=(1, 1, 1.3 + (i * 7 % 4) * 0.35), segments=10)
    for i in range(7):
        px, py, pz = candy_roof(side, 0.12 + i * 0.13, -0.7, 0.02)
        sphere(f"CandyRake{side}{i}", M["icing"], candy, 0.05, (px, py, pz - 0.04),
               scale=(1, 0.9, 1.2 + (i * 5 % 3) * 0.4), segments=10)
box("CandyChimney", M["candy"], candy, (0.2, 0.2, 0.5), (0.42, 0.15, 1.36), bevel=0.02)
box("CandyChimneyIcing", M["icing"], candy, (0.28, 0.28, 0.08), (0.42, 0.15, 1.63), bevel=0.035, segments=3)
box("CandyDoor", M["candy"], candy, (0.26, 0.04, 0.44), (0, -0.505, 0.22), bevel=0.018)
tube("CandyDoorPiping", M["icing"], candy,
     [(-0.15, -0.52, 0.0), (-0.15, -0.52, 0.36), (-0.1, -0.52, 0.46), (0, -0.52, 0.49),
      (0.1, -0.52, 0.46), (0.15, -0.52, 0.36), (0.15, -0.52, 0.0)], 0.02)
sphere("CandyDoorKnob", M["gold"], candy, 0.024, (0.08, -0.535, 0.2), segments=12)
torus("CandyDoorWreath", M["pine"], candy, 0.06, 0.022, (0, -0.535, 0.33), rot=(math.pi / 2, 0, 0),
      segments=18, sides=7)
cylinder("CandyRose", M["window"], candy, 0.11, 0.04, (0, -0.51, 1.02), rot=(math.pi / 2, 0, 0), vertices=24)
torus("CandyRoseFrame", M["icing"], candy, 0.115, 0.024, (0, -0.52, 1.02), rot=(math.pi / 2, 0, 0),
      segments=24, sides=8)
for i, wx in enumerate((-0.42, 0.42)):
    box(f"CandyWindow{i}", M["window"], candy, (0.24, 0.04, 0.26), (wx, -0.5, 0.47), bevel=0.01)
    box(f"CandyMullionV{i}", M["icing"], candy, (0.022, 0.05, 0.26), (wx, -0.505, 0.47), bevel=0.006)
    box(f"CandyMullionH{i}", M["icing"], candy, (0.24, 0.05, 0.022), (wx, -0.505, 0.47), bevel=0.006)
    tube(f"CandyPiping{i}", M["icing"], candy,
         [(wx - 0.13, -0.522, 0.33), (wx - 0.13, -0.522, 0.61), (wx + 0.13, -0.522, 0.61),
          (wx + 0.13, -0.522, 0.33)], 0.018, cyclic=True)
    box(f"CandySill{i}", M["icing"], candy, (0.32, 0.09, 0.045), (wx, -0.525, 0.31), bevel=0.018, segments=3)
    cylinder(f"CandyMint{i}", M["cream"], candy, 0.07, 0.03, (wx, -0.51, 0.74),
             rot=(math.pi / 2, 0, 0), vertices=20, bevel=0.01)
    for k in range(4):
        box(f"CandyMintStripe{i}{k}", M["candy"], candy, (0.13, 0.012, 0.022), (wx, -0.524, 0.74),
            rot=(0, k * math.pi / 4, 0), bevel=0.004, segments=1)
box("CandySideWindow", M["window"], candy, (0.04, 0.3, 0.26), (0.65, 0, 0.47), bevel=0.01)
for i, px in enumerate((-0.68, 0.68)):  # candy-cane posts with a crook
    tube(f"Cane{i}", M["cream"], candy,
         [(px, -0.56, 0.04), (px, -0.56, 0.7), (px, -0.56, 0.84), (px - 0.07 * (1 if px < 0 else -1), -0.56, 0.93),
          (px - 0.16 * (1 if px < 0 else -1), -0.56, 0.84)], 0.04, sides=3)
    for j in range(6):
        torus(f"CaneStripe{i}{j}", M["candy"], candy, 0.041, 0.012, (px, -0.56, 0.1 + j * 0.115),
              rot=(0.5, 0, 0), segments=14, sides=6)
for i, (lx, ly, lh, mat) in enumerate(((-0.95, -0.85, 0.5, "candy"), (0.9, -0.9, 0.42, "green"),
                                       (-0.5, -0.98, 0.32, "gold"))):
    cylinder(f"LollyStick{i}", M["cream"], candy, 0.014, lh, (lx, ly, lh / 2), vertices=8)
    cylinder(f"Lolly{i}", M[mat], candy, 0.12, 0.045, (lx, ly, lh + 0.08),
             rot=(math.pi / 2, 0, 0), vertices=28, bevel=0.018)
    swirl = [(0.1 * (k / 28) * math.cos(k * 0.7), 0, 0.1 * (k / 28) * math.sin(k * 0.7)) for k in range(29)]
    tube(f"LollySwirl{i}", M["cream"], candy, swirl, 0.011, (lx, ly - 0.022, lh + 0.08), sides=1)
for i in range(7):  # stepping stones: flat mints leading to the door
    lathe(f"CandyStone{i}", (M["cream"], M["candy"])[i % 2], candy,
          [(0.075, 0), (0.08, 0.012), (0.07, 0.024), (0, 0.026)],
          (0.06 * math.sin(i * 1.9), -0.62 - i * 0.085, 0.045 - i * 0.004), segments=14)

# --- gifts, candles, cocoa, cookies and stray baubles on the table
for i, (gx, gy, gs, body, ribbon) in enumerate((
        (-3.3, 0.5, 0.62, "candy", "gold"), (-4.05, -0.3, 0.46, "green", "candy"),
        (-2.8, -0.45, 0.36, "cream", "green"), (-3.6, -1.0, 0.3, "gold", "candy"))):
    gift(f"TableGift{i}", room, (gx, gy, 0), i * 0.55 + 0.2, gs, body, ribbon)
for i, (cx, cy, ch) in enumerate(((-2.2, -1.75, 0.55), (-2.55, -1.5, 0.38), (2.15, 1.75, 0.5))):
    candle(f"Candle{i}", room, (cx, cy, 0), ch)
mug = empty("Cocoa", room, (2.35, -1.7, 0))
lathe("CocoaSaucer", M["cream"], mug, [(0.13, 0), (0.27, 0.012), (0.31, 0.038), (0.3, 0.048),
                                       (0.25, 0.028), (0.12, 0.018), (0, 0.018)], segments=40)
lathe("CocoaMug", M["candy"], mug, [(0.13, 0.018), (0.165, 0.035), (0.172, 0.1), (0.172, 0.3), (0.166, 0.318),
                                    (0.154, 0.312), (0.152, 0.12)], segments=40)
tube("CocoaHandle", M["candy"], mug, [(0.165, 0, 0.26), (0.26, 0, 0.27), (0.3, 0, 0.18), (0.26, 0, 0.09),
                                      (0.165, 0, 0.09)], 0.022, sides=3)
cylinder("CocoaDrink", M["cocoa"], mug, 0.153, 0.01, (0, 0, 0.285), vertices=32)
for i, (mx, my) in enumerate(((-0.04, 0.03), (0.05, -0.04), (0.03, 0.07))):
    cylinder(f"Marshmallow{i}", M["icing"], mug, 0.034, 0.05, (mx, my, 0.3), rot=(0.4 * i, 0.3, i),
             vertices=14, bevel=0.01)
cylinder("CocoaStick", M["wood"], mug, 0.012, 0.3, (-0.07, -0.05, 0.36), rot=(0.35, -0.3, 0), vertices=8)
plate = empty("Cookies", room, (3.55, -1.8, 0))
lathe("CookiePlate", M["cream"], plate, [(0.2, 0), (0.36, 0.014), (0.42, 0.04), (0.41, 0.05),
                                         (0.35, 0.03), (0.2, 0.018), (0, 0.018)], segments=48)
for i in range(5):
    a = i * math.tau / 5
    spot = (0.17 * math.cos(a), 0.17 * math.sin(a), 0.04 + (i % 2) * 0.022)
    cylinder(f"Cookie{i}", M["ginger"], plate, 0.1, 0.028, spot, rot=(0.12, 0.1 * (i - 2), a),
             vertices=20, bevel=0.01)
    torus(f"CookieIcing{i}", M["icing"], plate, 0.065, 0.009, (spot[0], spot[1], spot[2] + 0.016),
          rot=(0.12, 0.1 * (i - 2), a), segments=18, sides=5)
    sphere(f"CookieDot{i}", (M["candy"], M["green"])[i % 2], plate, 0.018,
           (spot[0], spot[1], spot[2] + 0.018), scale=(1, 1, 0.6), segments=8)
for i, (bx, by, br, mat) in enumerate(((-1.6, -2.05, 0.11, "gold"), (-1.3, -2.2, 0.085, "candy"),
                                       (1.55, -2.1, 0.1, "green"), (1.85, -2.25, 0.08, "bauble"),
                                       (4.5, -1.7, 0.1, "candy"))):
    bauble(f"TableBauble{i}", room, (bx, by, br), br, mat)
for i in range(16):  # gilt confetti stars scattered on the wood
    a, r = i * GOLDEN, 2.5 + (i * 0.37) % 2.4
    cx, cy = r * math.cos(a) * 1.25, max(TABLE_Y0 + 0.2, min(2.2, r * math.sin(a) * 0.72))
    confetti = star(f"Confetti{i}", M["gold"], room, 0.045, (cx, cy, 0.004), depth=0.12)
    confetti.rotation_euler = (math.pi / 2, 0, i * 1.3)

# --- back wall: wallpaper over panelled wainscot
wall = box("WallBack", M["wall"], room, (22, 0.2, 10), (0, WALL_Y + 0.1, 2.0), bevel=0)
project_uv(wall, lambda co: (co.x / 0.62, co.z / 0.62))
RAIL_Z = FLOOR_Z + 3.2
wainscot = box("Wainscot", M["panel"], room, (22, 0.06, 3.2), (0, WALL_Y - 0.03, FLOOR_Z + 1.6), bevel=0)
project_uv(wainscot, lambda co: (co.z * 0.22, co.x / (0.42 * WOOD_BANDS)))
for i in range(15):  # raised stiles frame each panel
    stile = box(f"WainscotStile{i}", M["panel"], room, (0.2, 0.05, 2.5), (-9.8 + i * 1.4, WALL_Y - 0.08, RAIL_Z - 1.45),
                bevel=0.015)
    project_uv(stile, lambda co: (co.z * 0.22, co.x / (0.42 * WOOD_BANDS) + 0.31))
for i, (rz, rh) in enumerate(((RAIL_Z - 0.22, 0.26), (RAIL_Z - 2.6, 0.3))):
    rail = box(f"WainscotRail{i}", M["panel"], room, (22, 0.06, rh), (0, WALL_Y - 0.085, rz), bevel=0.015)
    project_uv(rail, lambda co: (co.x * 0.22, co.z / (0.42 * WOOD_BANDS) + 0.55))
box("WainscotCap", M["mantel"], room, (22, 0.16, 0.07), (0, WALL_Y - 0.08, RAIL_Z + 0.035), bevel=0.02, segments=3)

# --- the starlit window
WIN_X, WIN_Z0, WIN_Z1 = 1.55, 0.95, 4.35
win_mid = (WIN_Z0 + WIN_Z1) / 2
box("WindowNight", M["night"], room, (WIN_X * 2, 0.06, WIN_Z1 - WIN_Z0), (0, WALL_Y - 0.03, win_mid), bevel=0)
for i, (lift, phase) in enumerate(((0.75, 0.4), (0.5, 2.6))):  # snowy hills far outside
    xs = [-WIN_X + k * WIN_X / 16 for k in range(33)]
    crest = [WIN_Z0 + lift + 0.2 * math.sin(x * 1.5 + phase) + 0.07 * math.sin(x * 4.1 + phase) for x in xs]
    verts = [(x, 0, WIN_Z0) for x in xs] + [(x, 0, z) for x, z in zip(xs, crest)]
    finish(pydata_object(f"WindowHill{i}", verts, [(k, k + 1, k + 34, k + 33) for k in range(32)],
                         room, (0, WALL_Y - 0.064 - i * 0.003, 0)), M["hill"])
for i, fx in enumerate((-WIN_X, 0, WIN_X)):
    box(f"WindowPost{i}", M["cream"], room, (0.16 if fx else 0.09, 0.16, WIN_Z1 - WIN_Z0 + 0.16),
        (fx, WALL_Y - 0.08, win_mid), bevel=0.02, segments=3)
for i, fz in enumerate((WIN_Z0, WIN_Z1)):
    box(f"WindowBar{i}", M["cream"], room, (WIN_X * 2 + 0.16, 0.16, 0.16), (0, WALL_Y - 0.08, fz),
        bevel=0.02, segments=3)
for i, fx in enumerate((-WIN_X / 2, WIN_X / 2)):
    box(f"WindowMuntinV{i}", M["cream"], room, (0.045, 0.1, WIN_Z1 - WIN_Z0), (fx, WALL_Y - 0.06, win_mid), bevel=0.01)
for i in range(1, 4):
    fz = WIN_Z0 + i * (WIN_Z1 - WIN_Z0) / 4
    box(f"WindowMuntinH{i}", M["cream"], room, (WIN_X * 2, 0.1, 0.045), (0, WALL_Y - 0.06, fz), bevel=0.01)
    for j in range(4):  # snow settled on every glazing bar
        sphere(f"WindowSnow{i}{j}", M["snow"], room, 0.2, (-WIN_X * 0.75 + j * WIN_X * 0.5, WALL_Y - 0.07, fz + 0.02),
               scale=(1.5, 0.3, 0.16 + 0.05 * ((i + j) % 3)), segments=12)
box("WindowHead", M["cream"], room, (WIN_X * 2 + 0.5, 0.22, 0.12), (0, WALL_Y - 0.11, WIN_Z1 + 0.14),
    bevel=0.03, segments=3)
box("WindowSill", M["cream"], room, (WIN_X * 2 + 0.36, 0.3, 0.1), (0, WALL_Y - 0.15, WIN_Z0 - 0.1), bevel=0.03, segments=3)
sphere("WindowSnowdrift", M["snow"], room, 1.0, (0, WALL_Y - 0.12, WIN_Z0 + 0.02), scale=(1.5, 0.1, 0.13), segments=32)
sphere("Moon", M["moon"], room, 0.3, (0.82, WALL_Y - 0.05, 3.7), scale=(1, 0.1, 1), segments=40)
for i in range(60):
    sphere(f"NightStar{i}", M["star"], room, rng.uniform(0.01, 0.028),
           (rng.uniform(-WIN_X + 0.15, WIN_X - 0.15), WALL_Y - 0.055,
            rng.uniform(WIN_Z0 + 0.9, WIN_Z1 - 0.15)), segments=6)
ROD_Z = WIN_Z1 + 0.42
for i, side in enumerate((-1, 1)):
    curtain(f"Curtain{i}", M["velvet"], room, side * (WIN_X + 0.95), side * 0.7, ROD_Z, WIN_Z0 - 0.55, WALL_Y - 0.34)
    tie_x = side * (WIN_X + 0.95)
    tube(f"CurtainTie{i}", M["gold"], room,
         [(tie_x, WALL_Y - 0.2, 2.25), (tie_x - side * 0.2, WALL_Y - 0.5, 2.14), (tie_x - side * 0.5, WALL_Y - 0.52, 2.08),
          (tie_x - side * 0.82, WALL_Y - 0.48, 2.14), (tie_x - side * 0.95, WALL_Y - 0.22, 2.25)], 0.03)
    sphere(f"CurtainFinial{i}", M["gold"], room, 0.085, (side * (WIN_X + 1.2), WALL_Y - 0.34, ROD_Z), segments=16)
cylinder("CurtainRod", M["gold"], room, 0.04, WIN_X * 2 + 2.3, (0, WALL_Y - 0.34, ROD_Z),
         rot=(0, math.pi / 2, 0), vertices=16)

# --- a string of fairy lights swagged along the wall
HOOKS = [-2.5 + i * 1.75 for i in range(7)]
wire = []
for i, hook in enumerate(HOOKS[:-1]):
    for k in range(6):
        t = k / 6
        wire.append((hook + 1.75 * t, WALL_Y - 0.05, 5.55 - 0.42 * math.sin(math.pi * t)))
        if k % 2 == 1:
            sphere(f"WallBulb{i}{k}", bulbs[(i + k // 2) % 4], room, 0.055,
                   (wire[-1][0], WALL_Y - 0.09, wire[-1][2] - 0.06), scale=(1, 1, 1.3), segments=10)
wire.append((HOOKS[-1], WALL_Y - 0.05, 5.55))
tube("WallWire", M["coal"], room, wire, 0.008, sides=0)

# --- fireplace: brick piers and breast, a moulded mantel and a lit grate
FX, FY = -4.15, WALL_Y - 0.4
HEARTH_Z = -0.2
for i, side in enumerate((-1, 1)):
    brick_box(f"Pier{i}", room, FX + side * 1.4 - 0.3, FX + side * 1.4 + 0.3, WALL_Y - 0.8, WALL_Y, FLOOR_Z, 1.6)
brick_box("Lintel", room, FX - 1.7, FX + 1.7, WALL_Y - 0.8, WALL_Y, 1.6, 2.13)
brick_box("Breast", room, FX - 1.5, FX + 1.5, WALL_Y - 0.5, WALL_Y, 2.32, 6.4)
box("HearthBack", M["soot"], room, (2.3, 0.1, 4.2), (FX, WALL_Y - 0.06, FLOOR_Z + 2.1), bevel=0)
box("HearthFloor", M["soot"], room, (2.3, 0.8, HEARTH_Z - FLOOR_Z), (FX, FY, (FLOOR_Z + HEARTH_Z) / 2), bevel=0)
box("HearthStone", M["mortar"], room, (3.6, 0.5, 0.12), (FX, WALL_Y - 1.0, HEARTH_Z - 0.06), bevel=0.03)
for i, (mw, md, mz, mh) in enumerate(((3.7, 0.92, 2.16, 0.07), (3.9, 1.0, 2.215, 0.05), (4.1, 1.1, 2.275, 0.08))):
    step = box(f"Mantel{i}", M["panel"], room, (mw, md, mh), (FX, WALL_Y - md / 2, mz), bevel=0.022, segments=3)
    project_uv(step, lambda co: (co.x * 0.22, (2.3 + co.y * 0.4) / WOOD_BANDS))
for i, side in enumerate((-1, 1)):  # corbels under the shelf
    box(f"Corbel{i}", M["mantel"], room, (0.24, 0.3, 0.3), (FX + side * 1.4, WALL_Y - 0.93, 1.96), bevel=0.06, segments=3)
for i in range(7):  # iron grate
    gx = FX - 0.6 + i * 0.2
    tube(f"Grate{i}", M["iron"], room,
         [(gx, FY - 0.32, HEARTH_Z + 0.34), (gx, FY - 0.3, HEARTH_Z + 0.1), (gx, FY + 0.25, HEARTH_Z + 0.1)], 0.018, sides=1)
for i, gy in enumerate((FY - 0.3, FY + 0.22)):
    cylinder(f"GrateBar{i}", M["iron"], room, 0.022, 1.36, (FX, gy, HEARTH_Z + 0.1), rot=(0, math.pi / 2, 0), vertices=8)
for i, (lx, ly, lz, lr, turn) in enumerate(((-0.05, -0.12, 0.24, 0.12, 0.12), (0.08, 0.1, 0.23, 0.11, -0.1),
                                            (0.0, 0.0, 0.43, 0.1, 0.32))):
    cylinder(f"Log{i}", M["bark"], room, lr, 1.15, (FX + lx, FY + ly, HEARTH_Z + lz),
             rot=(0, math.pi / 2, turn), vertices=14, bevel=0.012)
    for end in (-1, 1):
        cylinder(f"LogEnd{i}{end}", M["log_end"], room, lr * 0.86, 0.01,
                 (FX + lx + end * 0.577 * math.cos(turn), FY + ly + end * 0.577 * math.sin(turn), HEARTH_Z + lz),
                 rot=(0, math.pi / 2, turn), vertices=14)
for i in range(22):
    sphere(f"Ember{i}", M["ember"], room, rng.uniform(0.035, 0.07),
           (FX + rng.uniform(-0.55, 0.55), FY + rng.uniform(-0.25, 0.2), HEARTH_Z + rng.uniform(0.02, 0.14)),
           scale=(1.2, 1, 0.7), segments=8)
for i in range(3):
    sx = FX - 1.1 + i * 1.1
    mat = (M["candy"], M["green"], M["cream"])[i]
    box(f"Stocking{i}", mat, room, (0.26, 0.12, 0.5), (sx, WALL_Y - 1.02, 1.74), rot=(0, 0.08, 0), bevel=0.055, segments=4)
    sphere(f"StockingFoot{i}", mat, room, 0.15, (sx + 0.11, WALL_Y - 1.02, 1.5), scale=(1.55, 0.42, 0.85), segments=18)
    box(f"StockingCuff{i}", M["snow"], room, (0.31, 0.16, 0.14), (sx - 0.02, WALL_Y - 1.02, 2.02), bevel=0.05, segments=4)
    sphere(f"StockingPom{i}", M["snow"], room, 0.05, (sx + 0.27, WALL_Y - 1.02, 1.5), segments=10)
for i in range(110):  # fir garland swagged along the mantel edge
    t = i / 109
    gx = FX - 1.95 + t * 3.9
    gz = 2.36 - 0.12 * math.sin(math.pi * t * 3) ** 2
    new_object("Garland", rng.choice(BOUGHS), room, (gx, WALL_Y - 1.08, gz),
               (rng.uniform(0, math.tau), rng.uniform(-0.9, 0.9), rng.uniform(0, math.tau)),
               (0.36, 0.3, 0.3))
    if i % 6 == 3:
        sphere(f"GarlandBulb{i}", bulbs[(i // 6) % 4], room, 0.04, (gx, WALL_Y - 1.22, gz - 0.02), segments=10)
    if i % 9 == 0:
        sphere(f"GarlandBerry{i}", M["candy"], room, 0.035, (gx + 0.05, WALL_Y - 1.2, gz + 0.06), segments=10)
for i, cx in enumerate((-1.55, 1.55)):
    candle(f"MantelCandle{i}", room, (FX + cx, WALL_Y - 0.45, 2.315), 0.45, r=0.06)
WREATH_Y, WREATH_Z = WALL_Y - 0.66, 3.75
torus("WreathCore", M["pine_dark"], room, 0.55, 0.1, (FX, WREATH_Y, WREATH_Z), rot=(math.pi / 2, 0, 0),
      segments=32, sides=8)
for i in range(96):
    a = i * math.tau / 96
    new_object("WreathBough", rng.choice(BOUGHS), room,
               (FX + 0.55 * math.cos(a), WREATH_Y - 0.04, WREATH_Z + 0.55 * math.sin(a)),
               (rng.uniform(0, math.tau), -(a + math.pi / 2) + rng.uniform(-0.7, 0.7), rng.uniform(-0.5, 0.5)),
               (0.34, 0.3, 0.3))
for side in (-1, 1):
    torus(f"WreathBow{side}", M["candy"], room, 0.11, 0.035, (FX + side * 0.15, WREATH_Y - 0.2, WREATH_Z - 0.55),
          rot=(math.pi / 2, side * -0.4, 0), segments=18, sides=6, scale=(1.5, 0.8, 1.5))
    box(f"WreathTail{side}", M["candy"], room, (0.09, 0.03, 0.34), (FX + side * 0.1, WREATH_Y - 0.2, WREATH_Z - 0.76),
        rot=(0, side * 0.3, 0), bevel=0.012)
sphere("WreathKnot", M["candy"], room, 0.07, (FX, WREATH_Y - 0.2, WREATH_Z - 0.57), segments=12)
for i in range(12):
    a = i * math.tau / 12 + 0.3
    sphere(f"WreathBulb{i}", bulbs[i % 4], room, 0.045,
           (FX + 0.57 * math.cos(a), WREATH_Y - 0.22, WREATH_Z + 0.57 * math.sin(a)), segments=10)

# The runtime draws the flames at AnchorHearth and hangs the firelight at AnchorFire.
empty("AnchorHearth", None, (FX, FY - 0.02, HEARTH_Z + 0.3), role="anchor")
empty("AnchorFire", None, (FX, FY - 0.55, 0.6), role="anchor")

# --- the big tree, standing on the floor behind the table
TREE_H, TREE_R = 7.2, 1.85
tree, tips = fir("BigTree", room, (4.35, 3.05, FLOOR_Z), TREE_H, TREE_R, levels=20, count=26, boughs=BOUGHS)
tree_mats = ("gold", "candy", "bauble", "gold", "lacquer")
for b, tip in enumerate(tips):
    if b % 5 == 0:
        bauble(f"BigTreeBauble{b}", tree, (tip.x, tip.y, tip.z - 0.14), 0.1, tree_mats[(b // 5) % 5])
    elif b % 5 in (2, 4):
        sphere(f"BigTreeBulb{b}", bulbs[b % 4], tree, 0.05, (tip.x, tip.y, tip.z + 0.02), segments=8)
tinsel = []
for k in range(120):  # a gilt garland wound up the tree
    f = k / 119
    a = f * math.tau * 6.5
    r = TREE_R * (0.1 + 0.9 * (1 - f) ** 0.9) * 0.97
    tinsel.append((r * math.cos(a), r * math.sin(a),
                   TREE_H * (0.14 + 0.72 * f) - 0.1 * math.sin(a * 5) ** 2))
tube("BigTreeTinsel", M["gold"], tree, tinsel, 0.028, sides=1)
star("BigTreeStar", M["star"], tree, 0.36, (0, -0.02, TREE_H * 1.04))

# --- toy train: every car rides the rim of one spinning pivot
train_orbit = empty("TrainOrbit")
loop_spin(train_orbit, "TrainOrbit", seconds=16)


def train_car(index):
    """An empty on the track facing +X (the heading at (0, -R) on a CCW loop)."""
    pivot = empty(f"TrainPivot{index}", train_orbit, rot=(0, 0, -index * 0.275))
    car = empty(f"TrainCar{index}", pivot, (0, -TRACK_R, 0.07))
    box(f"Car{index}Chassis", M["iron"], car, (0.42, 0.13, 0.035), (0, 0, 0.075), bevel=0.008)
    box(f"Car{index}Coupler", M["iron"], car, (0.1, 0.02, 0.016), (-0.24, 0, 0.07), bevel=0)
    for j, (wx, wy) in enumerate(((0.12, GAUGE / 2), (0.12, -GAUGE / 2), (-0.12, GAUGE / 2), (-0.12, -GAUGE / 2))):
        wheel(f"Car{index}Wheel{j}", car, (wx, wy, 0.05))
    return car


engine = train_car(0)
lathe("EngineBoiler", M["green"], engine, [
    (0.086, -0.135), (0.086, 0.09), (0.092, 0.095), (0.092, 0.135), (0.08, 0.15), (0.045, 0.162), (0, 0.166)],
    (0.05, 0, 0.19), rot=(0, math.pi / 2, 0), segments=28)
for i, bx in enumerate((-0.04, 0.04, 0.12)):
    torus(f"EngineBand{i}", M["gold"], engine, 0.087, 0.006, (bx, 0, 0.19), rot=(0, math.pi / 2, 0),
          segments=28, sides=6)
box("EngineCab", M["candy"], engine, (0.14, 0.17, 0.2), (-0.13, 0, 0.21), bevel=0.018, segments=3)
box("EngineCabWindow", M["window"], engine, (0.075, 0.176, 0.07), (-0.13, 0, 0.25), bevel=0.012)
box("EngineRoof", M["gold"], engine, (0.2, 0.21, 0.03), (-0.13, 0, 0.322), bevel=0.014, segments=3)
lathe("EngineStack", M["iron"], engine, [(0.024, 0), (0.024, 0.06), (0.044, 0.1), (0.048, 0.115), (0.04, 0.118),
                                         (0.022, 0.085)], (0.13, 0, 0.27), segments=16)
lathe("EngineDome", M["gold"], engine, [(0.034, 0), (0.036, 0.02), (0.03, 0.045), (0.014, 0.058), (0, 0.06)],
      (0.03, 0, 0.27), segments=16)
sphere("EngineLamp", M["window"], engine, 0.028, (0.215, 0, 0.21), segments=12)
torus("EngineLampRim", M["gold"], engine, 0.028, 0.007, (0.21, 0, 0.21), rot=(0, math.pi / 2, 0), segments=14, sides=6)
cone("EngineCowcatcher", M["candy"], engine, 0.085, 0.01, 0.1, (0.25, 0, 0.085), rot=(0, math.pi / 2, 0), vertices=4)
for side in (-1, 1):
    cylinder(f"EnginePiston{side}", M["gold"], engine, 0.022, 0.09, (0.15, side * 0.09, 0.075),
             rot=(0, math.pi / 2, 0), vertices=12, bevel=0.004)
    box(f"EngineRod{side}", M["rail"], engine, (0.27, 0.008, 0.014), (0, side * 0.092, 0.05), bevel=0)
    box(f"EngineBoard{side}", M["iron"], engine, (0.3, 0.03, 0.01), (0.03, side * 0.085, 0.108), bevel=0)

for index, (body, cargo) in enumerate((("candy", "gifts"), ("gold", "baubles"), ("green", "gifts")), start=1):
    car = train_car(index)
    box(f"Car{index}Body", M[body], car, (0.36, 0.17, 0.1), (0, 0, 0.145), bevel=0.014, segments=3)
    box(f"Car{index}Trim", M["cream"], car, (0.368, 0.178, 0.016), (0, 0, 0.192), bevel=0.005)
    for j, cx in enumerate((-0.1, 0.0, 0.1)):
        if cargo == "gifts":
            gift(f"Car{index}Gift{j}", car, (cx, 0.01 * (j - 1), 0.19), j * 0.6, 0.085,
                 ("green", "cream", "candy")[(j + index) % 3], "gold")
        else:
            sphere(f"Car{index}Bauble{j}", bulbs[j], car, 0.045, (cx, 0, 0.235), segments=14)
caboose = train_car(4)
box("CabooseBody", M["candy"], caboose, (0.34, 0.17, 0.2), (0, 0, 0.195), bevel=0.016, segments=3)
box("CabooseWindow", M["window"], caboose, (0.2, 0.176, 0.07), (0, 0, 0.225), bevel=0.01)
box("CabooseBand", M["cream"], caboose, (0.345, 0.175, 0.014), (0, 0, 0.165), bevel=0.004)
box("CabooseRoof", M["snow"], caboose, (0.4, 0.21, 0.035), (0, 0, 0.312), bevel=0.016, segments=3)
box("CabooseCupola", M["candy"], caboose, (0.12, 0.11, 0.06), (0, 0, 0.355), bevel=0.012)
box("CabooseCupolaRoof", M["snow"], caboose, (0.15, 0.14, 0.02), (0, 0, 0.392), bevel=0.009)
sphere("CabooseLamp", M["nose"], caboose, 0.014, (-0.175, 0, 0.2), segments=8)

# --- runtime contract nodes
empty("AnchorVortex", root, (0, 0, GLOBE_Z + 0.08), role="anchor")
empty("AnchorReveal", root, (0, -1.25, GLOBE_Z + 0.1), role="anchor")
empty("AnchorPlaque", root, (0, -1.009, 0.34), role="anchor")


def descendants(obj):
    for child in obj.children:
        yield child
        yield from descendants(child)


def merge(name, keep, top, skip=()):
    """Bake modifiers and curves, then join into `keep`: one draw call per material."""
    bpy.ops.object.select_all(action="DESELECT")
    for obj in descendants(top):
        if obj.type in {"MESH", "CURVE"} and obj.name not in skip:
            obj.select_set(True)
    bpy.context.view_layer.objects.active = keep
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    keep.name = name
    keep.data.name = name
    print(f"[snowglobe] {name}: {sum(len(p.vertices) - 2 for p in keep.data.polygons)} triangles")


# Thousands of authoring objects collapse to a handful of meshes, one draw call
# per material each; only what moves at runtime stays a separate node.
merge("SleighRig", bpy.data.objects["SleighBody"], sleigh)
merge("DrawButton", bpy.data.objects["DrawButtonCap"], button)
merge("Diorama", bpy.data.objects["BaseBody"], root, skip={"Glass", "TreeStar", "SleighRig", "DrawButton"})
merge("Room", bpy.data.objects["WallBack"], room)
merge("TrainRig", bpy.data.objects["EngineBoiler"], train_orbit)

while True:
    spare = [o for o in bpy.data.objects
             if o.type == "EMPTY" and not o.children and o.get("role") != "anchor"]
    if not spare:
        break
    for obj in spare:
        bpy.data.objects.remove(obj)

scene.frame_start = 0
scene.frame_end = 16 * FPS

# ----------------------------------------------------------------- output

GLB_PATH.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
bpy.ops.export_scene.gltf(
    filepath=str(GLB_PATH),
    export_format="GLB",
    export_apply=True,
    export_yup=True,
    export_extras=True,
    export_cameras=False,
    export_lights=False,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_image_format="JPEG",
    export_jpeg_quality=85,
    export_frame_range=False,
)
print(f"[snowglobe] wrote {GLB_PATH} ({GLB_PATH.stat().st_size / 1024:.0f} KB)")
