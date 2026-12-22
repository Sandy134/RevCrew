"""Models a generic ADV bike and rider and renders the intro's sprites.

    blender -b -P bike.py -- OUTPUT_DIR [samples] [body|leg|arm] [every nth frame]

Original design: no real manufacturer's shapes, logos or names.
"""

import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import bpy
import limbs
from common import (
    CAM_DISTANCE, FOCAL_PX, U, add, area, camera, capsules, disc, dusk_world, material, melt, p, plate, reset,
    shade_smooth, tube,
)

args = sys.argv[sys.argv.index("--") + 1:]
OUT = Path(args[0])
SAMPLES = int(args[1]) if len(args) > 1 else 256
random.seed(4)

scene = reset()
scene.render.film_transparent = True
scene.cycles.samples = SAMPLES

# --- Materials ---------------------------------------------------------------
orange = material("orange", (1.0, 0.33, 0.08), 0.28, coat=1.0)
white = material("white", (0.88, 0.9, 0.92), 0.3, coat=0.8)
graphite = material("graphite", (0.16, 0.17, 0.19), 0.38, coat=0.4)
plastic = material("plastic", (0.09, 0.095, 0.105), 0.55, bump=0.12, bump_scale=900)
rubber = material("rubber", (0.07, 0.07, 0.075), 0.82, bump=0.25, bump_scale=300)
seat = material("seat", (0.1, 0.1, 0.11), 0.75, bump=0.25, bump_scale=700)
alu = material("alu", (0.78, 0.8, 0.83), 0.33, metal=1.0, bump=0.04, bump_scale=400)
castalu = material("castalu", (0.42, 0.44, 0.47), 0.48, metal=1.0, bump=0.12, bump_scale=600)
darkmetal = material("darkmetal", (0.24, 0.25, 0.27), 0.42, metal=1.0, bump=0.08, bump_scale=500)
steel = material("steel", (0.75, 0.76, 0.78), 0.2, metal=1.0)
gold = material("gold", (0.86, 0.62, 0.24), 0.26, metal=1.0)
heat = material("heat", (0.62, 0.5, 0.4), 0.28, metal=1.0)
glass = material("glass", (0.2, 0.24, 0.3), 0.05, coat=1.0)
lamp = material("lamp", (1.0, 0.93, 0.8), 0.2, emit=14)
tail = material("tail", (1.0, 0.06, 0.03), 0.3, emit=5)
bag = material("bag", (0.72, 0.5, 0.2), 0.7, bump=0.5, bump_scale=60)
jacket = material("jacket", (0.62, 0.65, 0.69), 0.78, bump=0.55, bump_scale=26)
panel = material("panel", (0.2, 0.22, 0.25), 0.75, bump=0.5, bump_scale=40)
trousers = material("trousers", (0.27, 0.29, 0.33), 0.8, bump=0.6, bump_scale=26)
boot = material("boot", (0.1, 0.1, 0.11), 0.45, bump=0.2, bump_scale=80)
visor = material("visor", (0.25, 0.16, 0.1), 0.05, metal=1.0, coat=1.0)
screen = material("screen", (0.75, 0.82, 0.9), 0.04)
screen.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 0.9
screen.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.45

FRONT, REAR = (310, 223, 47), (100, 225, 45)


def text(body, x, y, d, size, mat, slant=0.25, angle=0.0):
    c = bpy.data.curves.new("text", "FONT")
    c.body, c.size, c.shear, c.extrude = body, size * U, slant, 0.15 * U
    c.offset = 0.18 * U
    o = add(bpy.data.objects.new("text", c), mat)
    o.location = p(x, y, d)
    o.rotation_euler = (math.pi / 2, -math.radians(angle), 0)
    return o


# --- Wheels ------------------------------------------------------------------
def wheel(cx, cy, r, half, brake):
    """Everything repeats every 20 degrees, so the app can spin it without the light moving."""
    n = 18
    tyre_mid = r - 8
    c = p(cx, cy)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=(tyre_mid - 1.0) * U, minor_radius=8 * U, major_segments=144, minor_segments=28,
        location=c, rotation=(math.pi / 2, 0, 0))
    tyre = bpy.context.object
    tyre.scale = (1, 1, half / 8)
    tyre.data.materials.append(rubber)
    shade_smooth(tyre, 180)
    # Knobbly tread: centre blocks, offset shoulder blocks.
    for i in range(n * 2):
        for depth, shift, w in ((-half * 0.33, 0, 4.4), (half * 0.33, 0.5, 4.4), (-half * 0.86, 0.5, 4.8), (half * 0.86, 0, 4.8)):
            a = 2 * math.pi * (i + shift) / (n * 2)
            shoulder = abs(depth) > half * 0.5
            rad = (r - (3.6 if shoulder else 1.4)) * U
            bpy.ops.mesh.primitive_cube_add(
                size=1, location=(c.x + rad * math.cos(a), depth * U, c.z + rad * math.sin(a)), rotation=(0, -a, 0))
            k = bpy.context.object
            k.scale = (3.2 * U, half * (0.5 if shoulder else 0.55) * U, w * U)
            k.data.materials.append(rubber)
            b = k.modifiers.new("b", "BEVEL")
            b.width = 0.4 * U
    disc(cx, cy, -half * 0.62, half * 0.62, r - 13, gold, inner=r - 16.2, bevel=1)
    disc(cx, cy, -half * 0.78, -half * 0.62, r - 12.2, gold, inner=r - 15, bevel=0.5)
    disc(cx, cy, -9, 9, 5, darkmetal)
    disc(cx, cy, -8, -6.4, 9, castalu)
    disc(cx, cy, 6.4, 8, 9, castalu)
    for i in range(n):
        for side in (-1, 1):
            for lean in (-1, 1):
                a = 2 * math.pi * (i + (0.25 if side > 0 else 0) + lean * 0.12) / n
                b = a + lean * 0.62
                hub = (cx + 8.2 * math.cos(b), cy - 8.2 * math.sin(b), side * 7)
                rim = (cx + (r - 15.5) * math.cos(a), cy - (r - 15.5) * math.sin(a), side * 1.6)
                tube([hub, rim], 0.34, steel)
    disc(cx, cy, -9.8, -8.9, brake, steel, inner=brake - 6, bevel=0.2, sides=108)
    for i in range(n):
        a = 2 * math.pi * i / n
        for dr, da in ((1.7, 0), (4.1, 0.17)):
            q = brake - dr
            disc(cx + q * math.cos(a + da), cy - q * math.sin(a + da), -10, -9.7, 0.7, plastic, sides=12)
    for i in range(6):
        a = 2 * math.pi * i / 6
        tube([(cx + 7 * math.cos(a), cy - 7 * math.sin(a), -9),
              (cx + (brake - 5) * math.cos(a + 0.35), cy - (brake - 5) * math.sin(a + 0.35), -9.3)], 1.0, darkmetal)


def collect(build):
    """Runs build() and returns the objects it created."""
    before = set(bpy.data.objects)
    build()
    return [o for o in bpy.data.objects if o not in before]


# --- Motorcycle --------------------------------------------------------------
def bike():
    both = (-1, 1)
    # Swingarm, chain side and axles
    for s in both:
        plate([(184, 206), (186, 219), (98, 230), (92, 226), (96, 220)], s * 12, s * 16, castalu, 1.6)
        disc(100, 225, s * 15, s * 18, 4.2, steel)
        disc(184, 212, s * 14, s * 19, 5, darkmetal)
    # Rear shock
    tube([(166, 172, 0), (152, 212, 0)], 3, steel)
    for i in range(9):
        f = i / 8
        x, y = 164.5 - 10.5 * f, 176 + 30 * f
        bpy.ops.mesh.primitive_torus_add(major_radius=5 * U, minor_radius=1.1 * U, location=p(x, y), rotation=(0, 0.34, 0))
        o = bpy.context.object
        o.data.materials.append(orange)
        shade_smooth(o, 180)
    # Frame rails, trellis and subframe
    for s in both:
        tube([(258, 134, s * 5), (226, 160, s * 15), (190, 176, s * 17), (180, 214, s * 16)], 2.7, graphite)
        tube([(258, 146, s * 5), (240, 186, s * 17), (232, 226, s * 14)], 2.5, graphite)
        tube([(196, 166, s * 14), (140, 156, s * 13), (86, 144, s * 11)], 2.2, graphite)
        tube([(182, 196, s * 15), (138, 162, s * 14), (94, 147, s * 11)], 1.9, graphite)
    # Engine: crankcase, two covers, cylinder block and head
    plate([(186, 192), (196, 184), (240, 184), (252, 198), (248, 220), (232, 230), (194, 230), (182, 216)], -18, 18, castalu, 3)
    plate([(212, 186), (218, 150), (246, 144), (254, 186)], -14, 14, darkmetal, 2)
    plate([(214, 160), (217, 146), (246, 139), (250, 152)], -16, 16, castalu, 2)
    for i in range(5):
        y = 163 + i * 4.4
        plate([(214, y + 1), (250, y - 3), (250, y - 1.6), (214, y + 2.4)], -15.6, 15.6, castalu, 0.4)
    disc(205, 209, -23, -16, 14.5, castalu, bevel=2)
    disc(205, 209, -24.2, -22.5, 10, darkmetal, bevel=1)
    disc(232, 212, -22, -16, 10.5, castalu, bevel=2)
    disc(232, 212, -23, -21.5, 6.5, darkmetal, bevel=1)
    for cx, cy, r, n in ((205, 209, 12.6, 9), (232, 212, 8.8, 7)):
        for i in range(n):
            a = 2 * math.pi * i / n + 0.3
            disc(cx + r * math.cos(a), cy - r * math.sin(a), -24, -22, 1.0, steel, sides=6, bevel=0.2)
    disc(192, 194, -20, -16, 4, steel)
    # Radiator and its guard
    plate([(252, 152), (262, 150), (270, 188), (260, 192)], -24, 24, plastic, 1.5)
    for i in range(7):
        tube([(255 + i * 1.3, 156 + i * 5, -25), (265 + i * 1.0, 153.5 + i * 5, -25)], 0.6, alu)
    # Skid plate
    plate([(178, 232), (184, 228), (244, 228), (262, 202), (268, 204), (249, 238), (240, 241), (186, 241)], -19, 19, alu, 1.4)
    for x in (196, 210, 224):
        plate([(x, 233), (x + 8, 233), (x + 6.5, 237), (x - 1.5, 237)], -19.6, -18.6, plastic, 0.2)
    # Crash bars
    for s in both:
        tube([(236, 156, s * 14), (262, 158, s * 27), (271, 182, s * 29), (258, 214, s * 27), (236, 232, s * 17)], 1.9, orange)
        tube([(268, 170, s * 29), (246, 176, s * 25), (234, 196, s * 18)], 1.6, orange)
    # Exhaust: header, link pipe and upswept silencer
    tube([(250, 160, -8), (264, 172, -14), (262, 206, -16), (240, 234, -14), (200, 236, -16), (176, 222, -19), (160, 206, -20)], 3.3, heat)
    tube([(164, 208, -20), (150, 200, -21)], 4.6, darkmetal)
    tube([(152, 201, -21), (84, 181, -21)], 7.4, darkmetal)
    tube([(150, 200.4, -21), (146, 199.2, -21)], 7.9, steel)
    tube([(90, 182.8, -21), (80, 179.8, -21)], 7.8, alu)
    tube([(80.6, 180, -21), (78.8, 179.5, -21)], 5, plastic)
    plate([(142, 189), (112, 180), (109, 188), (139, 197)], -30, -28, plastic, 0.6)
    # Fork: gold uppers, dark lowers, axle, caliper and disc-side guard
    axis = lambda f: (258 + 52 * f, 122 + 101 * f)
    for s in both:
        tube([(*axis(0), s * 13), (*axis(0.62), s * 13)], 4.1, gold)
        tube([(*axis(0.56), s * 13), (*axis(0.66), s * 13)], 4.8, plastic)
        tube([(*axis(0.6), s * 13), (*axis(1.0), s * 13)], 3.3, steel)
        plate([(292, 184), (299, 181), (317, 222), (313, 231), (304, 228)], s * 14.5, s * 17.5, plastic, 1.2)
        disc(310, 223, s * 12, s * 18.5, 4, steel)
    plate([(290, 206), (299, 203), (303, 215), (294, 219)], -17, -10, darkmetal, 1.5)
    for f in (0.02, 0.24):
        x, y = axis(f)
        plate([(x - 8, y - 2), (x + 6, y - 5), (x + 8, y + 1), (x - 6, y + 5)], -18, 18, castalu, 1)
    tube([(262, 128, -17), (284, 172, -18), (296, 206, -17)], 0.9, plastic)
    # Low front mudguard hugging the tyre
    arc = [(310 + r * math.cos(a), 223 - r * math.sin(a)) for r, rng in ((52, range(38, 141, 6)), (50, range(140, 37, -6))) for a in map(math.radians, rng)]
    plate(arc, -9, 9, plastic, 0.7)
    # Tank, side panels and shrouds
    plate([(192, 152), (198, 136), (214, 125), (236, 122), (256, 128), (262, 142), (246, 158), (214, 164), (196, 162)], -19, 19, orange, 6, soft=1.6, curved=True)
    plate([(214, 146), (238, 138), (266, 136), (282, 148), (272, 168), (258, 182), (246, 172), (232, 160)], -27, -17, orange, 2.2, soft=0.35)
    plate([(214, 146), (238, 138), (266, 136), (282, 148), (272, 168), (258, 182), (246, 172), (232, 160)], 17, 27, orange, 2.2)
    plate([(238, 150), (262, 143), (275, 150), (267, 166), (258, 175), (248, 165)], -28.6, -26, graphite, 0.8)
    plate([(217, 147.5), (239, 141), (257, 139.8), (240, 146.5), (224, 151.5)], -28, -25.5, white, 0.6)
    text("REVCREW", 243, 158, -28.8, 7, white, angle=9)
    plate([(168, 160), (196, 162), (214, 166), (204, 182), (190, 186), (176, 172)], -19, -13, graphite, 1.8, soft=0.3)
    disc(224, 122.5, -5, 5, 0.1, steel)
    # Seat in two steps
    plate([(196, 146), (200, 156), (150, 160), (146, 154), (154, 149), (176, 151)], -15, 15, seat, 4, soft=0.8)
    plate([(152, 150), (150, 159), (100, 151), (100, 144), (126, 143), (144, 144)], -14, 14, seat, 3.5, soft=0.8)
    # Beak
    plate([(268, 140), (292, 139), (318, 148), (338, 160), (318, 158), (292, 156), (276, 158)], -11, 11, orange, 3, soft=0.5)
    plate([(280, 156), (302, 157), (334, 161), (312, 163), (290, 163)], -9, 9, plastic, 1.5)
    # Headlight nacelle, lamp and screen
    plate([(256, 128), (264, 112), (282, 112), (296, 126), (298, 139), (272, 143)], -17, 17, graphite, 4, soft=0.7)
    plate([(283, 117), (289, 117), (299.5, 128), (300.5, 137), (292, 138), (285, 130)], -14, 14, lamp, 2)
    plate([(280, 118), (286, 115.5), (302, 128), (303, 139), (299, 139), (298, 129.5), (286, 119)], -18.5, -13.5, plastic, 0.8)
    plate([(262, 116), (266, 84), (272, 78), (275, 84), (284, 115)], -13, -11.6, screen, 0.5)
    tube([(263, 114, -13), (267, 84, -13), (272, 78, -12), (275, 84, -12), (284, 114, -14)], 0.7, plastic)
    # Bars, grips, levers, handguards, mirror
    tube([(250, 116, 0), (249, 110, -14), (241, 104, -30), (233, 107, -60)], 1.9, graphite)
    tube([(250, 116, 0), (249, 110, 14), (241, 104, 30), (233, 107, 60)], 1.9, graphite)
    for s in both:
        tube([(238.5, 105, s * 40), (233, 107, s * 60)], 3, rubber)
        plate([(240, 98), (252, 96), (258, 104), (256, 114), (246, 116), (243, 106)], s * 38, s * 62, plastic, 3, soft=0.4)
    plate([(246, 100), (254, 100), (256, 106), (250, 111)], -63, -60, orange, 0.8)
    tube([(243, 104, -34), (246, 88, -44)], 0.9, plastic)
    plate([(239, 78), (247, 76), (250, 84), (247, 90), (240, 89)], -58, -42, plastic, 2.5, soft=0.4)
    # Rally tower display
    plate([(256, 104), (261, 100), (266, 110), (260, 114)], -8, 8, plastic, 1)
    # Tail, rack, plate, lamp and hugger
    plate([(108, 152), (84, 142), (72, 141), (74, 148), (96, 156)], -9, 9, plastic, 2)
    plate([(74, 141.5), (70, 142), (71, 147), (75, 147.5)], -7, 7, tail, 0.8)
    plate([(76, 149), (60, 172), (57, 171), (71, 148)], -7, 7, plastic, 0.8)
    for s in both:
        tube([(138, 143, s * 11), (132, 138, s * 13), (78, 137, s * 13)], 1.6, graphite)
    for x in (84, 100, 116):
        tube([(x, 137, -13), (x, 137, 13)], 1.2, graphite)
    # Aluminium pannier with ribs, lid, latches and wordmark
    for near, far in ((-48, -23), (23, 48)):
        plate([(74, 150), (134, 150), (138, 158), (138, 186), (130, 194), (84, 194), (72, 180), (72, 154)], near, far, alu, 1.6)
        plate([(72, 148), (136, 148), (139, 152), (139, 158), (71, 158), (71, 152)], near - 0.8, far + 0.8, alu, 1.6)
    for x in (82, 126):
        plate([(x, 153), (x + 6, 153), (x + 6, 165), (x, 165)], -50.4, -48, plastic, 0.6)
    for y in (170, 187):
        plate([(77, y), (134, y), (134, y + 1.6), (79, y + 1.6)], -49.2, -47, alu, 0.4)
    for x, y in ((74, 150), (134, 150), (72, 180), (134, 186)):
        plate([(x, y), (x + 5, y), (x + 5, y + 6), (x, y + 6)], -50, -46, plastic, 1.2)
    text("REVCREW", 88, 182, -49.4, 8.5, plastic, slant=0.2)
    # Waterproof duffel strapped along the rack
    capsules([[((92, 126, -6), 9.6), ((128, 126, -6), 9.6)], [((92, 126, 6), 9.6), ((128, 126, 6), 9.6)]], bag, 1.2, 0.5, folds=1.2)
    for x in (98, 119):
        plate([(x, 116), (x + 4, 116), (x + 4, 137), (x, 137)], -16.6, 16.6, plastic, 3)
    # Footpegs, brake pedal, stand
    tube([(188, 222, -17), (188, 223, -34)], 1.9, darkmetal)
    tube([(190, 224, -20), (214, 226, -25)], 1.2, steel)
    # Loose cabling
    tube([(248, 112, -12), (262, 126, -20), (250, 142, -14)], 0.8, plastic)
    tube([(200, 178, -20), (212, 172, -20), (224, 178, -17)], 1.5, rubber)


# --- Rider -------------------------------------------------------------------
def rider():
    # Torso and arms
    capsules([
        [((164, 142, 0), 17), ((168, 118, 0), 18), ((180, 94, 0), 20), ((188, 82, 0), 17)],
        [((160, 140, -9), 12), ((166, 116, -9), 13), ((180, 92, -12), 14), ((188, 82, -14), 12)],
        [((160, 140, 9), 12), ((166, 116, 9), 13), ((180, 92, 12), 14), ((188, 82, 14), 12)],
        [((189, 72, 0), 9), ((194, 64, 0), 8.5)],
    ] + [
        [((186, 82, s * 22), 11), ((198, 100, s * 34), 9.4), ((206, 113, s * 40), 8.6), ((221, 111, s * 46), 7.6), ((232, 107, s * 48), 6)]
        for s in (1,)
    ] + [[((186, 82, -13), 11), ((186, 82, -18), 11)]], jacket, 1.3, 0.8, folds=2.2)
    # Shoulder and side panels. The near arm is separate, in limbs.py, because it works the throttle.
    capsules([[((184, 77, -26), 9), ((192, 84, -31), 8.4)]], panel, 1.2, 0.8)
    plate([(152, 112), (192, 108), (191, 112.5), (151.5, 116.5)], -23.6, -10, orange, 1.6, soft=0.4)
    capsules([[((160, 141, -10), 14.6), ((163, 134, -10), 14)], [((160, 141, 10), 14.6), ((163, 134, 10), 14)]], jacket, 1.3, 0.6, folds=1.8)
    # Far glove
    for s in (1,):
        capsules([[((229, 108, s * 48), 6.4), ((237, 105, s * 50), 6), ((240, 109, s * 51), 4.4)],
                  [((237, 104, s * 46), 4), ((236, 104, s * 56), 4)]], boot, 1.1, 0.5)
    # Hydration pack and straps
    capsules([[((154, 92, 0), 10), ((148, 112, 0), 12), ((150, 126, 0), 10)],
              [((154, 94, -10), 9), ((148, 112, -11), 11), ((150, 125, -10), 9)]], panel, 1.3, 0.8)
    plate([(140, 104), (156, 102), (157, 105), (140, 107)], -23, -8, orange, 1, soft=0.3)
    tube([(160, 86, -17), (176, 74, -20), (191, 80, -21), (189, 100, -23), (174, 122, -21)], 2, boot)
    # Collar and jacket hem
    capsules([[((186, 74, -3), 10.5), ((199, 71, 0), 9)]], panel, 1.2, 0.5)
    # Helmet: crown, jaw, eyeport, goggles, strap, peak
    capsules([[((197, 45, -2), 19), ((201, 44, -2), 18.4)], [((197, 45, 2), 19), ((201, 44, 2), 18.4)]], white, 1.1, 0.5)
    plate([(179, 48), (182, 42), (205, 44), (212, 52), (221, 50), (224.5, 55), (222.5, 63), (213, 69), (200, 70.5), (188, 68), (180.5, 60)],
          -18, 18, white, 7, soft=1.0)
    plate([(203, 36), (217, 34), (222, 40), (224, 52), (213, 54.5), (205, 50)], -18.4, 18.4, plastic, 3, soft=0.4)
    plate([(207, 39), (218, 38), (223.5, 43), (223, 50), (213, 51.5), (207.5, 47)], -17.6, 17.6, visor, 3.4, soft=0.5)
    plate([(178.5, 42), (205, 41), (205, 45.5), (178.5, 47)], -21.4, 21.4, orange, 0.8, soft=0.1)
    plate([(193, 26), (206, 26), (224, 29), (240, 36), (239, 38), (222, 34), (206, 33), (196, 33)], -13, 13, graphite, 1.4, soft=0.2)
    plate([(215, 58), (223, 56), (223, 60.5), (216, 62.5)], -8, 8, plastic, 0.8)
    plate([(203, 60), (212, 59), (210, 62), (202, 63)], -19, -15, plastic, 0.8)
    disc(199, 38, -21.6, -19, 2.8, darkmetal)


def leg(s, down):
    hip = (166, 145, s * 12)
    if down:
        knee, ankle, heel, ball = (197, 191, s * 32), (190, 247, s * 36), (188, 262, s * 36), (208, 264, s * 38)
    else:
        knee, ankle, heel, ball = (222, 163, s * 25), (192, 207, s * 27), (184, 217, s * 27), (207, 218, s * 30)
    mix = lambda a, b, f: tuple(q + (r - q) * f for q, r in zip(a, b))
    capsules([[(hip, 14.5), (mix(hip, knee, 0.5), 13), (knee, 10.6)], [(knee, 10.4), (mix(knee, ankle, 0.4), 10), (mix(knee, ankle, 0.75), 8.6)]], trousers, 1.3, 0.8, folds=1.7)
    armour = (knee[0] + 3, knee[1] - 1, knee[2] - 3)
    capsules([[(armour, 8.6), (mix(armour, ankle, 0.22), 8)]], panel, 1.2, 0.8)
    top = mix(knee, ankle, 0.5)
    capsules([[(top, 9.8), (ankle, 7.8), (heel, 6)], [(ankle, 7.4), (ball, 5.4)], [(heel, 5.6), (ball, 5)]], boot, 1.1, 0.5)
    base = heel[1] + 4.2
    plate([(heel[0] - 7, base - 2), (ball[0] + 6, base - 1), (ball[0] + 6, base + 2.4), (heel[0] - 7, base + 3.6)], s * 36 - 6 if down else s * 28 - 6, s * 36 + 6 if down else s * 28 + 6, rubber, 1)
    for f in (0.62, 0.78):
        x, y, d = mix(knee, ankle, f)
        plate([(x - 6, y - 1.6), (x + 9, y - 0.2), (x + 9, y + 2.6), (x - 6, y + 1.2)], d - 10, d - 7, darkmetal, 0.6)


wheels = {"wheel-front": collect(lambda: wheel(*FRONT, 6.6, 20)), "wheel-rear": collect(lambda: wheel(*REAR, 9.4, 16))}
body = collect(bike) + collect(rider) + collect(lambda: leg(1, False))
mats = dict(trousers=trousers, panel=panel, boot=boot, rubber=rubber, buckle=darkmetal, jacket=jacket)
near_leg, near_arm = limbs.make_leg(mats), limbs.make_arm(mats)

# --- Light: soft sky from the camera side, hard warm sun rim from behind ------
dusk_world(scene, 0.75)
area((-1.5, -5, 4.5), (0, 0, 0.8), 4, 150, (0.78, 0.87, 1.0))
area((3.4, 3.2, 2.2), (0.1, 0, 0.9), 1.2, 760, (1.0, 0.6, 0.34))
area((-3.6, 2.6, 2.4), (-0.1, 0, 0.9), 1.4, 460, (0.62, 0.78, 1.0))
bpy.ops.mesh.primitive_plane_add(size=40)
floor = bpy.context.object
floor.data.materials.append(material("snow", (0.72, 0.77, 0.85), 0.8))
floor.visible_camera = False

# --- Render ------------------------------------------------------------------
# The sprite frame covers drawing units 30..370 by 10..280, at FOCAL_PX scale.
cam = camera(scene, 1000, 1000, 0.5)
px = FOCAL_PX / CAM_DISTANCE * U  # sprite px per drawing unit


def shoot(name, x0, y0, x1, y1, visible, around=()):
    """Objects in `around` still shade and hide the subject, but are cut out of the picture."""
    around = set(around)
    for o in bpy.data.objects:
        if o.type in {"MESH", "CURVE", "FONT"} and o is not floor:
            o.hide_render = o not in visible and o not in around
            o.is_holdout = o in around
    w, h = round((x1 - x0) * px), round((y1 - y0) * px)
    side = max(w, h)
    cam.data.lens = FOCAL_PX / side * 36
    cam.data.shift_x = ((x0 + x1) / 2 - 200) * px / side
    eye = 270 - 1.2 / U
    cam.data.shift_y = (eye - (y0 + y1) / 2) * px / side
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.filepath = str(OUT / f"{name}.png")
    bpy.ops.render.render(write_still=True)


# Frame counts and crops must match LIMBS in src/components/intro/motion.ts.
FOOT_FRAMES, ARM_FRAMES = 18, 14
LEG_BOX, ARM_BOX = (142, 122, 242, 278), (170, 66, 254, 134)

part = args[2] if len(args) > 2 else "all"
every = int(args[3]) if len(args) > 3 else 1
OUT.mkdir(parents=True, exist_ok=True)

if part in ("all", "body"):
    shoot("bike", 30, 10, 370, 280, set(body))
    for name, (x, y, r) in (("wheel-front", FRONT), ("wheel-rear", REAR)):
        shoot(name, x - 50, y - 50, x + 50, y + 50, set(wheels[name]))
if part in ("all", "leg"):
    for i in range(0, FOOT_FRAMES * 2, every):
        rising, f = i >= FOOT_FRAMES, (i % FOOT_FRAMES) / (FOOT_FRAMES - 1)
        near_leg.pose(limbs.leg_bones(limbs.FOOT_UP if rising else limbs.FOOT_DOWN, f, 1 - f if rising else f)[0])
        shoot(f"leg-{i:02}", *LEG_BOX, set(near_leg.objects), body)
if part in ("all", "arm"):
    for i in range(0, ARM_FRAMES, every):
        near_arm.pose(limbs.arm_bones(i / (ARM_FRAMES - 1))[0])
        shoot(f"arm-{i:02}", *ARM_BOX, set(near_arm.objects), body)
