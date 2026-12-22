"""Renders the intro's snowy mountain landscape in two layers.

    blender -b -P landscape.py -- OUTPUT_DIR [samples] [scale]

The terrain is generated from noise; it is not a real place.
"""

import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import bpy
import numpy as np
from common import CAM_HEIGHT, add, camera, reset

args = sys.argv[sys.argv.index("--") + 1:]
OUT = Path(args[0])
SAMPLES = int(args[1]) if len(args) > 1 else 200
SCALE = float(args[2]) if len(args) > 2 else 1.0
WIDTH, HEIGHT, HORIZON = 1500, 2340, 0.44

rng = np.random.default_rng(21)
random.seed(21)
scene = reset()
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 5

SUN = np.array([0.93, -0.26, 0.24])  # low, from the right
SUN = SUN / np.linalg.norm(SUN)

# --- Noise -------------------------------------------------------------------
GRID = rng.uniform(0, 2 * np.pi, (256, 256))


def gradient_noise(x, y):
    """Perlin noise with its derivatives."""
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - xi, y - yi
    u, v = fx**3 * (fx * (fx * 6 - 15) + 10), fy**3 * (fy * (fy * 6 - 15) + 10)
    du, dv = 30 * fx**2 * (fx * (fx - 2) + 1), 30 * fy**2 * (fy * (fy - 2) + 1)

    def corner(i, j):
        a = GRID[(xi + i) & 255, (yi + j) & 255]
        gx, gy = np.cos(a), np.sin(a)
        return gx * (fx - i) + gy * (fy - j), gx, gy

    (a, ax, ay), (b, bx, by), (c, cx, cy), (d, dx, dy) = corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)
    k = a - b - c + d
    n = a + u * (b - a) + v * (c - a) + u * v * k
    gx = ax + u * (bx - ax) + v * (cx - ax) + u * v * (ax - bx - cx + dx) + du * (b - a + v * k)
    gy = ay + u * (by - ay) + v * (cy - ay) + u * v * (ay - by - cy + dy) + dv * (c - a + u * k)
    return n, gx, gy


def eroded(x, y, octaves=11, ridge=True):
    """Ridged fractal noise that loses detail on steep ground, which mimics erosion."""
    total, amp, sx, sy = np.zeros_like(x), 1.0, np.zeros_like(x), np.zeros_like(x)
    weight = np.ones_like(x)
    for i in range(octaves):
        n, gx, gy = gradient_noise(x, y)
        if ridge and i < 7:
            s = np.sign(n)
            n, gx, gy = 1 - np.abs(n) * 2, -2 * s * gx, -2 * s * gy
            n, gx, gy = n * n, 2 * n * gx, 2 * n * gy
        sx, sy = sx + gx * amp * 0.5, sy + gy * amp * 0.5
        total += amp * n * weight / (1 + 0.35 * (sx * sx + sy * sy))
        weight = np.clip(n * 1.5, 0.15, 1) if ridge else weight
        amp *= 0.48
        x, y = 1.62 * x + 1.18 * y + 3.1, -1.18 * x + 1.62 * y + 7.7
    return total


def bump(x, centre, width):
    return np.exp(-(((x - centre) / width) ** 2))


# --- Mountains: a fan-shaped grid, denser near the camera ---------------------
def terrain(near, far, rows, cols, spread, height, name):
    r = near * (far / near) ** np.linspace(0, 1, rows)
    a = np.linspace(-spread, spread, cols)
    y = np.repeat(r[:, None], cols, 1)
    x = y * a[None, :]
    z = height(x, y)
    verts = np.stack([x, y, z], -1).reshape(-1, 3)
    i = np.arange(rows * cols).reshape(rows, cols)
    faces = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set("co", verts.astype("f4").ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", faces.astype("i4").ravel())
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, dtype="i4"))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    mesh.update(calc_edges=True)
    return add(bpy.data.objects.new(name, mesh))


def range_height(x, y):
    # Screen position of a point is x / y, so peaks are placed by angle.
    a = x / y
    peaks = 1.12 * bump(a, 0.035, 0.075) + 0.7 * bump(a, -0.15, 0.06) + 0.72 * bump(a, 0.17, 0.05)
    depth = np.clip((y - 7600) / 5200, 0, 1) ** 1.25 * np.clip((19000 - y) / 6000, 0, 1) ** 0.5
    detail = eroded(x / 5200 + 3.3, y / 5200 + 1.7)
    rolling = eroded(x / 2600, y / 2600 + 9, 7, ridge=False)
    return (depth * (0.36 + peaks * 0.95) * (0.42 + 0.62 * np.tanh(detail))) * 3400 + rolling * 60 * np.clip((y - 1500) / 3000, 0, 1) - 20


def hill_height(x, y):
    a = x / y
    n = eroded(x / 900 + 5, y / 900, 8, ridge=False)
    rise = np.clip((y - 260) / 1700, 0, 1) ** 1.3
    return rise * (95 + 120 * bump(a, -0.3, 0.17) + 105 * bump(a, 0.31, 0.15)) + n * 26 * rise - 0.4


# --- Materials ---------------------------------------------------------------
def terrain_material(name, haze_far, rock_from, rock_to, rock_scale):
    """Snow on gentle slopes, rock on steep ones, fading into dusk haze with distance."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, link = m.node_tree.nodes, m.node_tree.links.new
    bsdf, out = n["Principled BSDF"], n["Material Output"]

    def math_node(op, a, b=None, clamp=False):
        node = n.new("ShaderNodeMath")
        node.operation, node.use_clamp = op, clamp
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                node.inputs[i].default_value = v
            else:
                link(v, node.inputs[i])
        return node.outputs[0]

    geo, sep = n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeSeparateXYZ")
    link(geo.outputs["Normal"], sep.inputs[0])
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = rock_scale, 12
    link(geo.outputs["Position"], noise.inputs["Vector"])
    slope = math_node("ADD", sep.outputs["Z"], math_node("MULTIPLY", math_node("SUBTRACT", noise.outputs[0], 0.5), 0.55))
    snow = math_node("DIVIDE", math_node("SUBTRACT", slope, rock_from), rock_to - rock_from, clamp=True)
    mix = n.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    link(snow, mix.inputs["Factor"])
    mix.inputs[6].default_value = (0.055, 0.06, 0.075, 1)
    mix.inputs[7].default_value = (0.86, 0.89, 0.95, 1)
    link(mix.outputs[2], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.75
    bump_node = n.new("ShaderNodeBump")
    bump_node.inputs["Strength"].default_value = 0.6
    bump_node.inputs["Distance"].default_value = 0.12 / rock_scale
    link(noise.outputs[0], bump_node.inputs["Height"])
    link(bump_node.outputs[0], bsdf.inputs["Normal"])

    # Haze is thickest far away and low down.
    cam, pos = n.new("ShaderNodeCameraData"), n.new("ShaderNodeSeparateXYZ")
    link(geo.outputs["Position"], pos.inputs[0])
    low = math_node("POWER", 2.718, math_node("MULTIPLY", pos.outputs["Z"], -1 / 620))
    amount = math_node("MULTIPLY", math_node("DIVIDE", cam.outputs["View Distance"], haze_far), math_node("ADD", math_node("MULTIPLY", low, 0.85), 0.18))
    haze = math_node("SUBTRACT", 1, math_node("POWER", 2.718, math_node("MULTIPLY", amount, -1)))
    glow, blend = n.new("ShaderNodeEmission"), n.new("ShaderNodeMixShader")
    tint = n.new("ShaderNodeMix")
    tint.data_type = "RGBA"
    side = math_node("ADD", math_node("MULTIPLY", math_node("DIVIDE", pos.outputs["X"], cam.outputs["View Distance"]), 1.6), 0.45, clamp=True)
    link(side, tint.inputs["Factor"])
    tint.inputs[6].default_value = (0.075, 0.12, 0.235, 1)
    tint.inputs[7].default_value = (0.22, 0.17, 0.24, 1)
    link(tint.outputs[2], glow.inputs[0])
    link(haze, blend.inputs[0])
    link(bsdf.outputs[0], blend.inputs[1])
    link(glow.outputs[0], blend.inputs[2])
    link(blend.outputs[0], out.inputs[0])
    return m


# --- Pines: real branch geometry, dusted with snow -----------------------------
def pine(seed):
    r = random.Random(seed)
    verts, faces = [], []
    h = r.uniform(11, 17)
    whorls = 34
    for w in range(whorls):
        f = w / whorls
        z = h * (0.08 + 0.92 * f) + r.uniform(-0.12, 0.12)
        reach = h * 0.21 * (1 - f) ** 0.85 + 0.12
        for b in range(9):
            a = 2 * math.pi * (b + r.random()) / 9
            length = reach * r.uniform(0.45, 1.2)
            dx, dy = math.cos(a), math.sin(a)
            for s in range(5):
                q = (s + 0.6) / 5
                droop = -length * (0.22 * q + 0.32 * q * q)
                cx, cy, cz = dx * length * q, dy * length * q, z + droop
                half = length * 0.24 * (1.15 - q) + 0.06
                step = length / 5 * 0.95
                i = len(verts)
                lift = r.uniform(-0.1, 0.1)
                verts += [(cx - dx * step, cy - dy * step, cz + 0.08), (cx - dy * half, cy + dx * half, cz - half * 0.5 + lift),
                          (cx + dx * step, cy + dy * step, cz - step * 0.4), (cx + dy * half, cy - dx * half, cz - half * 0.5 - lift)]
                faces += [(i, i + 1, i + 2), (i, i + 2, i + 3)]
    i = len(verts)
    for k in range(6):
        a = 2 * math.pi * k / 6
        verts.append((0.02 * h * math.cos(a), 0.02 * h * math.sin(a), -1))
    verts.append((0, 0, h))
    faces += [(i + k, i + (k + 1) % 6, i + 6) for k in range(6)]
    mesh = bpy.data.meshes.new("pine")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(needles)
    return mesh


def forest(count, near, far, spread, height, gap=0.0):
    placed = 0
    while placed < count:
        y = near * (far / near) ** random.random()
        a = random.uniform(-spread, spread)
        clump = gradient_noise(np.array([a * 9 + 40.5]), np.array([math.log(y) * 5]))[0][0]
        if abs(a) < gap or clump < random.uniform(-0.35, 0.12):
            continue
        x = a * y
        o = add(bpy.data.objects.new("tree", random.choice(PINES)))
        o.location = (x, y, float(height(np.array([x]), np.array([y]))[0]) - 0.3)
        o.rotation_euler = (random.uniform(-0.03, 0.03), random.uniform(-0.03, 0.03), random.uniform(0, 6.28))
        s = random.uniform(0.6, 1.25)
        o.scale = (s, s, s * random.uniform(0.9, 1.15))
        placed += 1


mountain = terrain(2500, 20000, 1500, 1500, 0.42, range_height, "mountains")
mountain.data.materials.append(terrain_material("mountain", 17000, 0.43, 0.58, 0.004))
hills = terrain(200, 4200, 700, 900, 0.5, hill_height, "hills")
hills.data.materials.append(terrain_material("hill", 7000, 0.3, 0.5, 0.05))
needles = terrain_material("needles", 5200, 0.62, 0.95, 1.2)
needles.node_tree.nodes["Mix"].inputs[6].default_value = (0.018, 0.032, 0.03, 1)
PINES = [pine(s) for s in range(6)]
forest(2600, 420, 3400, 0.36, hill_height)
background = set(bpy.data.objects)


# --- Foreground: roadside snow, icy road, near bank ----------------------------
def ground_height(x, y):
    n = eroded(x / 5 + 11, y / 5, 7, ridge=False)
    fine = eroded(x / 0.7, y / 0.7 + 5, 5, ridge=False)
    # Road runs across the frame between 1.2m in front of the bike and 3.4m behind it.
    far_bank = np.clip((y - 3.1) / 1.6, 0, 1) ** 0.8 * (0.34 + 0.30 * n)
    near_bank = np.clip((-1.25 - y) / 1.3, 0, 1) ** 0.9 * (0.12 + 0.16 * n)
    shoulder = np.clip((y - 3.0) / 0.4, 0, 1) + np.clip((-1.1 - y) / 0.3, 0, 1)
    rise = np.clip((y - 10) / 200, 0, 1) * 2.0
    ruts = sum(-0.022 * bump(y, c + 0.05 * np.sin(x * 0.8), 0.13) for c in (0.05, 1.5, 2.3))
    return far_bank + near_bank + shoulder.clip(0, 1) * fine * 0.05 + rise + ruts + fine * 0.006


def ground_mesh():
    d = np.concatenate([np.linspace(2.0, 11, 900), 11 * (260 / 11) ** np.linspace(0.002, 1, 500)])
    a = np.linspace(-0.42, 0.42, 1100)
    y = np.repeat(d[:, None], len(a), 1)
    x = y * a[None, :]
    y = y - 6.7
    z = ground_height(x, y)
    obj = terrain(2, 3, *x.shape, 0.4, lambda *_: z, "ground")
    obj.data.vertices.foreach_set("co", np.stack([x, y, z], -1).astype("f4").ravel())
    obj.data.update()
    return obj


def ground_material():
    m = terrain_material("ground", 5200, 0.2, 0.4, 6.0)
    n, link = m.node_tree.nodes, m.node_tree.links.new
    bsdf, snow_mix = n["Principled BSDF"], n["Mix"]
    geo, sep, noise = n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeTexNoise")
    stretch = n.new("ShaderNodeMapping")
    stretch.inputs["Scale"].default_value = (0.55, 2.2, 1)
    link(geo.outputs["Position"], sep.inputs[0])
    link(geo.outputs["Position"], stretch.inputs[0])
    link(stretch.outputs[0], noise.inputs["Vector"])
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 1.6, 10
    # Bare wet asphalt shows through the snow in the wheel tracks.
    lane = n.new("ShaderNodeValToRGB")
    e = lane.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0, 0, 0, 1)
    e[1].position, e[1].color = 1.0, (0, 0, 0, 1)
    for pos, v in ((0.12, 0.0), (0.22, 0.95), (0.42, 0.85), (0.58, 0.95), (0.78, 0.8), (0.9, 0.0)):
        e.new(pos).color = (v, v, v, 1)
    span = n.new("ShaderNodeMapRange")
    link(sep.outputs["Y"], span.inputs[0])
    span.inputs[1].default_value, span.inputs[2].default_value = -1.5, 3.4
    link(span.outputs[0], lane.inputs[0])
    patch = n.new("ShaderNodeMapRange")
    add_node = n.new("ShaderNodeMath")
    link(noise.outputs[0], add_node.inputs[0])
    link(lane.outputs[0], add_node.inputs[1])
    link(add_node.outputs[0], patch.inputs[0])
    patch.inputs[1].default_value, patch.inputs[2].default_value = 1.12, 1.36
    mix = n.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    link(patch.outputs[0], mix.inputs["Factor"])
    link(snow_mix.outputs[2], mix.inputs[6])
    mix.inputs[7].default_value = (0.022, 0.025, 0.032, 1)
    link(mix.outputs[2], bsdf.inputs["Base Color"])
    rough = n.new("ShaderNodeMapRange")
    link(patch.outputs[0], rough.inputs[0])
    rough.inputs[3].default_value, rough.inputs[4].default_value = 0.7, 0.22
    link(rough.outputs[0], bsdf.inputs["Roughness"])
    return m


ground = ground_mesh()
ground.data.materials.append(ground_material())
before = set(bpy.data.objects)
forest(16, 34, 150, 0.40, lambda x, y: ground_height(x, y), gap=0.13)
near_trees = set(bpy.data.objects) - before
foreground = {ground} | near_trees

# --- Light -------------------------------------------------------------------
sun = bpy.data.lights.new("sun", "SUN")
sun.energy, sun.color, sun.angle = 5.5, (1.0, 0.47, 0.22), 0.012
sun_obj = add(bpy.data.objects.new("sun", sun))
from mathutils import Vector

sun_obj.rotation_euler = Vector(-SUN).to_track_quat("-Z", "Y").to_euler()

# The sun has left the valley: only the high range still catches it.
lit = bpy.data.collections.new("sunlit")
lit.objects.link(mountain)
sun_obj.light_linking.receiver_collection = lit

# Cold skylight rakes across the valley snow and picks out its texture.
rake = bpy.data.lights.new("rake", "SUN")
rake.energy, rake.color, rake.angle = 1.15, (0.55, 0.74, 1.0), 0.06
rake_obj = add(bpy.data.objects.new("rake", rake))
rake_obj.rotation_euler = Vector((0.8, -0.65, -0.3)).to_track_quat("-Z", "Y").to_euler()
valley = bpy.data.collections.new("valley")
for o in background | foreground:
    if o is not mountain:
        valley.objects.link(o)
rake_obj.light_linking.receiver_collection = valley

world = bpy.data.worlds.new("sky")
scene.world = world
world.use_nodes = True
n, link = world.node_tree.nodes, world.node_tree.links.new
coord, sep, ramp = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeValToRGB")
link(coord.outputs["Generated"], sep.inputs[0])
link(sep.outputs["Z"], ramp.inputs[0])
e = ramp.color_ramp.elements
e[0].position, e[0].color = 0.0, (0.50, 0.33, 0.34, 1)
e[1].position, e[1].color = 1.0, (0.012, 0.022, 0.06, 1)
for pos, c in ((0.10, (0.36, 0.27, 0.36)), (0.20, (0.13, 0.16, 0.31)), (0.31, (0.04, 0.066, 0.155)), (0.42, (0.013, 0.023, 0.058))):
    e.new(pos).color = (*c, 1)
# Thin streaky cloud catching the last light.
stretch, cloud, band = n.new("ShaderNodeMapping"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeMapRange")
stretch.inputs["Scale"].default_value = (2.2, 2.2, 15)
stretch.inputs["Rotation"].default_value = (0, 0.12, 0)
link(coord.outputs["Generated"], stretch.inputs[0])
link(stretch.outputs[0], cloud.inputs["Vector"])
cloud.inputs["Scale"].default_value, cloud.inputs["Detail"].default_value = 1.5, 9
link(cloud.outputs[0], band.inputs[0])
band.inputs[1].default_value, band.inputs[2].default_value, band.inputs[4].default_value = 0.5, 0.8, 0.5
sky = n.new("ShaderNodeMix")
sky.data_type = "RGBA"
link(band.outputs[0], sky.inputs["Factor"])
link(ramp.outputs[0], sky.inputs[6])
sky.inputs[7].default_value = (0.50, 0.27, 0.29, 1)
link(sky.outputs[2], n["Background"].inputs[0])
n["Background"].inputs[1].default_value = 0.62

# --- Render ------------------------------------------------------------------
camera(scene, WIDTH, HEIGHT, HORIZON)
scene.render.resolution_percentage = round(SCALE * 100)
OUT.mkdir(parents=True, exist_ok=True)


def shoot(name, visible, transparent, sky_light):
    n["Background"].inputs[1].default_value = sky_light
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.visible_camera = o in visible
    scene.render.film_transparent = transparent
    scene.render.filepath = str(OUT / f"{name}.png")
    bpy.ops.render.render(write_still=True)


shoot("scene-back", background, False, 0.62)
shoot("scene-front", foreground, True, 1.0)
