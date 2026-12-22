"""Turns the Blender renders into the app's intro images. Normal Python: numpy + Pillow.

    python pack.py RENDER_DIR ../../assets/intro
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)


def save(img, name, quality=88):
    img.save(OUT / f"{name}.webp", quality=quality, alpha_quality=95, method=6)
    print(f"{name}.webp {img.size} {(OUT / f'{name}.webp').stat().st_size // 1024} KB")


save(Image.open(SRC / "scene-back.png").convert("RGB"), "scene-back", 86)
front = Image.open(SRC / "scene-front.png").convert("RGBA")
save(front, "scene-front", 82)
save(Image.open(SRC / "bike.png").convert("RGBA"), "bike", 90)

# Movement frames, laid out in a grid. Counts and columns must match LIMBS in motion.ts.
for name, count, columns in (("leg", 36, 6), ("arm", 14, 5)):
    frames = [Image.open(SRC / f"{name}-{i:02}.png").convert("RGBA") for i in range(count)]
    w, h = frames[0].size
    sheet = Image.new("RGBA", (w * columns, h * -(-count // columns)))
    for i, frame in enumerate(frames):
        sheet.paste(frame, (i % columns * w, i // columns * h))
    save(sheet, name, 86)

# Wheels, plus a motion-blurred copy that is faded in with speed.
for name in ("wheel-front", "wheel-rear"):
    wheel = Image.open(SRC / f"{name}.png").convert("RGBA")
    save(wheel, name, 88)
    pre = np.asarray(wheel, float)
    pre[..., :3] *= pre[..., 3:] / 255
    base = [Image.fromarray(pre[..., c].astype("f4")) for c in range(4)]
    acc = sum(np.stack([np.asarray(b.rotate(a, Image.BICUBIC)) for b in base], -1) for a in np.arange(-10, 10, 1.0)) / 20
    acc[..., :3] /= np.maximum(acc[..., 3:], 1) / 255
    save(Image.fromarray(acc.clip(0, 255).astype("u1"), "RGBA"), f"{name}-blur", 85)

# Tileable mist: noise built from whole-number frequencies wraps around seamlessly.
rng = np.random.default_rng(3)
h, w = 256, 1024
fy, fx = np.fft.fftfreq(h) * h, np.fft.rfftfreq(w) * w
size = np.sqrt((fx[None] / 2.2) ** 2 + (fy[:, None] * 1.1) ** 2)
size[0, 0] = 1
spectrum = (rng.standard_normal((h, len(fx))) + 1j * rng.standard_normal((h, len(fx)))) / size**1.75
spectrum[0, 0] = 0
mist = np.fft.irfft2(spectrum, (h, w))
mist = np.clip(mist / mist.std() * 0.27 + 0.36, 0, 1) ** 1.3
mist *= np.sin(np.linspace(0, np.pi, h))[:, None] ** 1.2
rgba = np.zeros((h, w, 4), "u1")
rgba[..., :3] = (190, 206, 232)
rgba[..., 3] = (mist * 255).astype("u1")
save(Image.fromarray(rgba, "RGBA"), "mist", 70)

# Snowflake sprites in a row: crisp clumps, then two soft blurs.
cell = 64
sheet = np.zeros((cell, cell * 6))
yy, xx = (np.mgrid[0:cell, 0:cell] - (cell - 1) / 2) / (cell / 2)
for i in range(4):
    a = np.zeros((cell, cell))
    for _ in range(9):
        cx, cy = rng.normal(0, 0.17, 2)
        r = rng.uniform(0.14, 0.3)
        a = np.maximum(a, np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / r**2) * 1.6) * rng.uniform(0.6, 1))
    a = np.maximum(a, 0.35 * np.exp(-(xx**2 + yy**2) * 7))
    sheet[:, i * cell:(i + 1) * cell] = a * np.clip((1 - np.hypot(xx, yy)) * 5, 0, 1)
for i, squash in ((4, 1.0), (5, 0.8)):
    d = np.hypot(xx / squash, yy) + 0.12 * xx * yy
    sheet[:, i * cell:(i + 1) * cell] = np.clip(1 - d, 0, 1) ** 1.35 * 1.15
rgba = np.full((cell, cell * 6, 4), 255, "u1")
rgba[..., 3] = (sheet.clip(0, 1) * 255).astype("u1")
Image.fromarray(rgba, "RGBA").save(OUT / "flakes.png", optimize=True)
