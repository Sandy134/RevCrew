"""Shared helpers for the intro renders. Runs inside Blender, not normal Python."""

import math

import bpy
from mathutils import Vector, noise

U = 0.0074  # metres per drawing unit
GROUND = 270  # drawing y of the ground
CENTRE_X = 200  # drawing x that sits in the middle of the frame

# One camera for the bike and the landscape, so their perspective matches.
CAM_DISTANCE = 6.7
CAM_HEIGHT = 1.2
FOCAL_PX = 3000  # focal length in px of the 2340px-tall frame


def p(x, y, d=0.0):
    """Drawing units (x right, y down, d away from camera) to world metres."""
    return Vector(((x - CENTRE_X) * U, d * U, (GROUND - y) * U))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                break
        except TypeError:
            continue
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    return scene


def camera(scene, width, height, horizon):
    """Level camera at rider-chest height; horizon is its fraction down the frame."""
    cam = bpy.data.cameras.new("cam")
    obj = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(obj)
    obj.location = (0, -CAM_DISTANCE, CAM_HEIGHT)
    obj.rotation_euler = (math.pi / 2, 0, 0)
    side = max(width, height)
    cam.sensor_fit = "AUTO"
    cam.sensor_width = 36
    cam.lens = FOCAL_PX / side * 36
    cam.shift_y = -(0.5 - horizon) * height / side
    cam.clip_end = 100000
    scene.camera = obj
    scene.render.resolution_x, scene.render.resolution_y = width, height
    return obj


def material(name, color, rough=0.5, metal=0.0, coat=0.0, emit=0.0, bump=0.0, bump_scale=60.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, links = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]
    rgba = (*[c ** 2.2 for c in color], 1)
    b.inputs["Base Color"].default_value = rgba
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.06
    if emit:
        b.inputs["Emission Color"].default_value = rgba
        b.inputs["Emission Strength"].default_value = emit
    if bump:
        tex, node, coord = n.new("ShaderNodeTexNoise"), n.new("ShaderNodeBump"), n.new("ShaderNodeTexCoord")
        tex.inputs["Scale"].default_value = bump_scale
        tex.inputs["Detail"].default_value = 6
        node.inputs["Strength"].default_value = bump
        node.inputs["Distance"].default_value = 0.01
        links.new(coord.outputs["Object"], tex.inputs["Vector"])
        links.new(tex.outputs[0], node.inputs["Height"])
        links.new(node.outputs["Normal"], b.inputs["Normal"])
    return m


def add(obj, mat=None):
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def to_mesh(obj):
    """Applies curves and modifiers, returning a plain mesh object in place of obj."""
    deps = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
    out = bpy.data.objects.new(obj.name, mesh)
    out.matrix_world = obj.matrix_world.copy()
    bpy.context.scene.collection.objects.link(out)
    bpy.data.objects.remove(obj)
    return out


def shade_smooth(obj, angle=40):
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    obj.data.set_sharp_from_angle(angle=math.radians(angle))
    return obj


def plate(points, near, far, mat, bevel=2.0, soft=0.0, curved=False):
    """A side profile extruded between two depths. soft > 0 melts it into an organic panel."""
    curve = bpy.data.curves.new("plate", "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = max(abs(far - near) / 2 - bevel, 0.01) * U
    curve.bevel_depth = bevel * U
    curve.bevel_resolution = 5
    curve.offset = -bevel * U
    pts = [((x - CENTRE_X) * U, (GROUND - y) * U) for x, y in points]
    if curved:
        s = curve.splines.new("BEZIER")
        s.bezier_points.add(len(pts) - 1)
        for bp, (x, z) in zip(s.bezier_points, pts):
            bp.co = (x, z, 0)
            bp.handle_left_type = bp.handle_right_type = "AUTO"
    else:
        s = curve.splines.new("POLY")
        s.points.add(len(pts) - 1)
        for sp, (x, z) in zip(s.points, pts):
            sp.co = (x, z, 0, 1)
    s.use_cyclic_u = True
    obj = add(bpy.data.objects.new("plate", curve), mat)
    obj.rotation_euler = (math.pi / 2, 0, 0)
    obj.location = (0, (near + far) / 2 * U, 0)
    bpy.context.view_layer.update()
    obj = to_mesh(obj)
    if soft:
        obj = melt(obj, 1.6, soft)
    return shade_smooth(obj)


def melt(obj, voxel=1.6, amount=1.0):
    r = obj.modifiers.new("r", "REMESH")
    r.mode = "VOXEL"
    r.voxel_size = voxel * U
    s = obj.modifiers.new("s", "SMOOTH")
    s.factor = 0.5
    s.iterations = int(12 * amount)
    bpy.context.view_layer.update()
    return shade_smooth(to_mesh(obj), 180)


def tube(points, radius, mat, smooth=True):
    """points are (x, y, d) in drawing units."""
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius * U
    curve.bevel_resolution = 8
    curve.use_fill_caps = True
    if smooth and len(points) > 2:
        s = curve.splines.new("BEZIER")
        s.bezier_points.add(len(points) - 1)
        for bp, pt in zip(s.bezier_points, points):
            bp.co = p(*pt)
            bp.handle_left_type = bp.handle_right_type = "AUTO"
    else:
        s = curve.splines.new("POLY")
        s.points.add(len(points) - 1)
        for sp, pt in zip(s.points, points):
            sp.co = (*p(*pt), 1)
    return add(bpy.data.objects.new("tube", curve), mat)


def capsules(chain, mat, voxel=1.5, amount=1.0, folds=0.0):
    """Joins ((x, y, d), radius) chains into one fleshy surface: limbs, torso, boots."""
    import bmesh

    bm = bmesh.new()
    for part in chain:
        for (a, ra), (b, rb) in zip(part, part[1:]):
            steps = 14
            for i in range(steps + 1):
                f = i / steps
                centre = p(*a).lerp(p(*b), f)
                geom = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=(ra + (rb - ra) * f) * U)
                bmesh.ops.translate(bm, verts=geom["verts"], vec=centre)
    mesh = bpy.data.meshes.new("limb")
    bm.to_mesh(mesh)
    bm.free()
    obj = melt(add(bpy.data.objects.new("limb", mesh), mat), voxel, amount)
    return wrinkle(obj, folds) if folds else obj


def wrinkle(obj, amount):
    """Pushes the surface along long, soft creases so it reads as cloth with folds."""
    for v, n in [(v, v.normal.copy()) for v in obj.data.vertices]:
        q = v.co / U
        q = Vector((q.x * 0.030 + q.z * 0.022, q.y * 0.03, q.z * 0.075 - q.x * 0.04))
        warp = noise.noise(q * 0.7) * 0.9
        ridge = 1 - abs(noise.noise(q + Vector((warp, 0, warp))) * 2)
        fine = 1 - abs(noise.noise(q * 1.9 + Vector((7, warp, 3))) * 2)
        v.co += n * (ridge ** 2 + fine ** 2 * 0.35 - 0.6) * amount * U
    s = obj.modifiers.new("s", "SMOOTH")
    s.factor, s.iterations = 0.5, 5
    bpy.context.view_layer.update()
    return shade_smooth(to_mesh(obj), 180)


def disc(x, y, near, far, radius, mat, inner=0.0, bevel=0.6, sides=64):
    """A wheel-axis cylinder (or ring, with inner) between two depths."""
    pts = []
    r0, r1 = inner * U, radius * U
    b = min(bevel, abs(far - near) / 3) * U
    n, f = near * U, far * U
    profile = [(r1 - b, n), (r1, n + b), (r1, f - b), (r1 - b, f)]
    profile = ([(r0, n)] + profile + [(r0, f)]) if inner else ([(0, n)] + profile + [(0, f)])
    c = p(x, y)
    for i in range(sides):
        a = 2 * math.pi * i / sides
        pts += [(c.x + r * math.cos(a), d, c.z + r * math.sin(a)) for r, d in profile]
    k = len(profile)
    faces = []
    for i in range(sides):
        j = (i + 1) % sides
        for q in range(k if inner else k - 1):
            q2 = (q + 1) % k
            faces.append((i * k + q, i * k + q2, j * k + q2, j * k + q))
    mesh = bpy.data.meshes.new("disc")
    mesh.from_pydata(pts, [], faces)
    mesh.update()
    obj = add(bpy.data.objects.new("disc", mesh), mat)
    m = obj.modifiers.new("w", "WELD")
    m.merge_threshold = 1e-6
    bpy.context.view_layer.update()
    obj = to_mesh(obj)
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return shade_smooth(obj, 35)


def dusk_world(scene, strength=1.0):
    """Blue dusk sky with a warm band low on the horizon behind the subject."""
    w = bpy.data.worlds.new("dusk")
    scene.world = w
    w.use_nodes = True
    n, links = w.node_tree.nodes, w.node_tree.links
    coord, sep, ramp = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeValToRGB")
    links.new(coord.outputs["Generated"], sep.inputs[0])
    links.new(sep.outputs["Z"], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.55, 0.62, 0.8, 1)
    e[1].position, e[1].color = 1.0, (0.05, 0.09, 0.2, 1)
    mid = e.new(0.12)
    mid.color = (0.5, 0.42, 0.5, 1)
    mid = e.new(0.35)
    mid.color = (0.14, 0.22, 0.42, 1)
    links.new(ramp.outputs[0], n["Background"].inputs[0])
    n["Background"].inputs[1].default_value = strength


def area(location, target, size, energy, color, size_y=None):
    light = bpy.data.lights.new("area", "AREA")
    light.energy, light.color, light.size = energy, color, size
    if size_y:
        light.shape, light.size_y = "RECTANGLE", size_y
    obj = add(bpy.data.objects.new("area", light))
    obj.location = location
    obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    return obj
