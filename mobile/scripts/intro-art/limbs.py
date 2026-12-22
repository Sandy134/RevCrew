"""Jointed leg and throttle arm. Each is modelled once, then bent like a real limb.

Points are (x, y, d) in drawing units, as in common.py.
"""

import math

import bpy
import numpy as np
from common import U, capsules, plate

V = lambda *a: np.array(a, float)
unit = lambda v: v / np.linalg.norm(v)
TO_WORLD = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)  # drawing axes to world axes
ORIGIN = V(200, 270, 0)

# --- Choreography ---------------------------------------------------------------
# (progress, ankle x, y, d, toe-down degrees)
FOOT_DOWN = [  # unweight the peg, swing out wide, reach with the toe, roll onto the heel
    (0.00, 192, 207, -27, 0), (0.20, 196, 203, -32, -4), (0.48, 205, 219, -41, 6),
    (0.80, 195, 241.8, -39, 19), (1.00, 190, 247, -36, 0),
]
FOOT_UP = [  # heel peels off, toe trails behind the moving bike, foot folds up and settles on the peg
    (0.00, 190, 247, -36, 0), (0.18, 187, 242, -36, 18), (0.42, 178, 230, -38, 34),
    (0.68, 179, 212, -36, 22), (0.87, 188, 203, -30, 4), (1.00, 192, 207, -27, 0),
]
HIP, THIGH, SHIN = V(166, 145, -12), 60, 57
KNEE_ON_PEG, KNEE_STANDING = V(222, 163, -25), V(197, 191, -32)

SHOULDER, ELBOW, WRIST, GRIP = V(186, 82, -22), V(206, 113, -40), V(226.5, 110, -47), V(235.5, 106, -50)
TWIST = 44  # degrees the wrist rolls from closed to wide open


def along(keys, f):
    """Smooth curve through the keyframes."""
    k = np.array(keys, float)
    t, v = k[:, 0], k[:, 1:]
    slope = np.gradient(v, t, axis=0)
    i = int(np.clip(np.searchsorted(t, f) - 1, 0, len(t) - 2))
    h = t[i + 1] - t[i]
    s = (f - t[i]) / h
    return ((2 * s**3 - 3 * s**2 + 1) * v[i] + (s**3 - 2 * s**2 + s) * h * slope[i]
            + (3 * s**2 - 2 * s**3) * v[i + 1] + (s**3 - s**2) * h * slope[i + 1])


def bend(a, c, upper, lower, pole):
    """Where the middle joint goes so both bones keep their length."""
    gap = np.linalg.norm(c - a)
    reach = min(gap, upper + lower - 0.2)
    u = (c - a) / gap
    along_u = (upper**2 - lower**2 + reach**2) / (2 * reach)
    side = pole - a
    side = unit(side - u * side.dot(u))
    return a + u * along_u + side * math.sqrt(max(upper**2 - along_u**2, 0))


def frame(start, towards, normal):
    x = unit(towards)
    z = unit(normal - x * normal.dot(x))
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, np.cross(z, x), z, start
    return m


def turn(degrees):
    """Rotation in the picture plane, clockwise as seen by the camera."""
    a = math.radians(degrees)
    return np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])


def leg_bones(keys, f, standing):
    x, y, d, toe = along(keys, f)
    ankle = V(x, y, d)
    knee = bend(HIP, ankle, THIGH, SHIN, KNEE_ON_PEG + (KNEE_STANDING - KNEE_ON_PEG) * standing)
    n = np.cross(knee - HIP, ankle - knee)
    return [frame(HIP, knee - HIP, n), frame(knee, ankle - knee, n), frame(ankle, turn(toe) @ V(1, 0, -0.1), V(0, 0, 1))], knee, ankle


def arm_bones(gas):
    roll = turn(-TWIST * gas)
    wrist = GRIP + roll @ (WRIST - GRIP)
    shoulder = SHOULDER + V(-0.6, 1.4, 0) * gas
    elbow = bend(shoulder, wrist, np.linalg.norm(ELBOW - SHOULDER), np.linalg.norm(WRIST - ELBOW), ELBOW + V(-3, 5, -5) * gas)
    n = np.cross(ELBOW - SHOULDER, WRIST - ELBOW)
    hand = np.eye(4)
    hand[:3, :3], hand[:3, 3] = roll, GRIP
    return [frame(shoulder, elbow - shoulder, n), frame(elbow, wrist - elbow, n), hand], elbow, wrist


# --- Skinning -------------------------------------------------------------------
def step(x, lo, hi):
    f = np.clip((x - lo) / (hi - lo), 0, 1)
    return f * f * (3 - 2 * f)


class Limb:
    def __init__(self, rest_bones):
        self.inverse = [np.linalg.inv(m) for m in rest_bones]
        self.parts = []

    def add(self, obj, weights):
        """weights(points) gives one column per bone."""
        mesh = obj.data
        world = np.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get("co", world)
        m = np.array(obj.matrix_world)
        world = world.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        obj.matrix_world.identity()
        rest = world / U @ TO_WORLD + ORIGIN
        # Cloth texture sticks to the resting shape, so it doesn't swim as the limb moves.
        mesh.attributes.new("rest", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", world.astype("f4").ravel())
        for slot in obj.material_slots:
            slot.material = pinned(slot.material)
        self.parts.append((obj, np.c_[rest, np.ones(len(rest))], weights(rest)))

    def pose(self, bones):
        moves = [b @ i for b, i in zip(bones, self.inverse)]
        for obj, rest, weights in self.parts:
            pts = sum(weights[:, i, None] * (rest @ m.T)[:, :3] for i, m in enumerate(moves))
            obj.data.vertices.foreach_set("co", (((pts - ORIGIN) @ TO_WORLD.T) * U).astype("f4").ravel())
            obj.data.update()

    @property
    def objects(self):
        return [o for o, *_ in self.parts]


def pinned(mat):
    name = mat.name + "-pinned"
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = mat.copy()
    m.name = name
    n = m.node_tree.nodes
    for node in list(n):
        if node.type == "TEX_COORD":
            attr = n.new("ShaderNodeAttribute")
            attr.attribute_name = "rest"
            for link in list(node.outputs["Object"].links):
                m.node_tree.links.new(attr.outputs["Vector"], link.to_socket)
    return m


def joint(at, before, after, width):
    """Blend factor across a joint: 0 on the near bone, 1 on the far one."""
    axis = unit(unit(before) + unit(after))
    return lambda q: step((q - at) @ axis, -width, width)


def make_leg(mats):
    bones, knee, ankle = leg_bones([(0, 200, 226, -36, 0), (1, 200, 226, -36, 0)], 0.5, 0.5)
    limb = Limb(bones)
    shin = ankle - knee
    at_knee, at_ankle = joint(knee, knee - HIP, shin, 13), joint(ankle, shin, shin, 7)

    def cloth(q):
        k = at_knee(q)
        return np.c_[1 - k, k, 0 * k]

    def boot(q):
        a = at_ankle(q)
        return np.c_[0 * a, 1 - a, a]

    rigid = lambda i: lambda q: np.eye(3)[np.full(len(q), i)]
    mix = lambda a, b, f: a + (b - a) * f
    heel, ball = ankle + V(-2, 15, 0), ankle + V(18, 17, -2)
    limb.add(capsules([[(HIP, 14.5), (mix(HIP, knee, 0.5), 13), (knee, 10.6)],
                       [(knee, 10.4), (mix(knee, ankle, 0.4), 10), (mix(knee, ankle, 0.75), 8.6)]],
                      mats["trousers"], 1.3, 0.8, folds=1.7), cloth)
    front = unit(np.cross(V(0, 0, 1), shin)) * -1
    front = front if front[0] > 0 else -front
    pad = knee + front * 3 + V(0, 0, -3)
    limb.add(capsules([[(pad, 8.6), (mix(pad, ankle, 0.22), 8)]], mats["panel"], 1.2, 0.8), rigid(1))
    limb.add(capsules([[(mix(knee, ankle, 0.5), 9.8), (ankle, 7.8), (heel, 6)], [(ankle, 7.4), (ball, 5.4)], [(heel, 5.6), (ball, 5)]],
                      mats["boot"], 1.1, 0.5), boot)
    base = heel[1] + 4.2
    limb.add(plate([(heel[0] - 7, base - 2), (ball[0] + 6, base - 1), (ball[0] + 6, base + 2.4), (heel[0] - 7, base + 3.6)],
                   ankle[2] - 7, ankle[2] + 6, mats["rubber"], 1), rigid(2))
    for f in (0.62, 0.78):
        x, y, d = mix(knee, ankle, f)
        limb.add(plate([(x - 6, y - 1.6), (x + 9, y - 0.2), (x + 9, y + 2.6), (x - 6, y + 1.2)], d - 10, d - 7, mats["buckle"], 0.6), rigid(1))
    return limb


def make_arm(mats):
    bones, elbow, wrist = arm_bones(0)
    limb = Limb(bones)
    at_elbow, at_wrist = joint(elbow, elbow - SHOULDER, wrist - elbow, 8), joint(wrist, wrist - elbow, wrist - elbow, 5)

    def sleeve(q):
        e, w = at_elbow(q), at_wrist(q)
        return np.c_[(1 - e) * (1 - w), e * (1 - w), w]

    limb.add(capsules([[(SHOULDER, 11), ((198, 100, -34), 9.4), ((206, 113, -40), 8.6), ((221, 111, -46), 7.6), ((230, 108, -48), 6.2)]],
                      mats["jacket"], 1.2, 0.7, folds=1.9), sleeve)
    limb.add(capsules([[((203, 110, -44), 7.2), ((210, 114, -47), 6.8)]], mats["panel"], 1.2, 0.8), sleeve)
    # Glove: cuff, back of the hand, knuckles over the grip, fingers and thumb
    limb.add(capsules([[((226, 110, -48), 6.6), ((231, 106.5, -49), 6.2), ((236, 102.5, -50), 5)],
                       *[[((235, 102, -44 - i * 4), 2.7), ((240, 103.5, -44 - i * 4), 2.6), ((240.5, 108, -44 - i * 4), 2.4)] for i in range(4)],
                       [((231, 108, -44), 3), ((235, 111, -41), 2.6)]],
                      mats["boot"], 0.8, 0.4), lambda q: np.eye(3)[np.full(len(q), 2)])
    return limb
