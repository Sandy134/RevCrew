"""Synthesises assets/sounds/intro-engine.wav, the intro's engine track.

Built from maths, not samples, so there is no recording to license.
Needs numpy. Run from /mobile:  python scripts/make_engine_sound.py

The times below must match TIMELINE in src/components/intro/timeline.ts.
"""

import wave
from pathlib import Path

import numpy as np

RATE = 32_000
ARRIVE, BLIPS, DEPART, END = 2.4, (2.8, 3.45), 5.6, 7.8
IDLE_RPM, RIDE_RPM, BLIP_RPM = 1350, 3900, 5600
OUT = Path(__file__).parent.parent / "assets" / "sounds" / "intro-engine.wav"

rng = np.random.default_rng(7)
t = np.arange(int(END * RATE)) / RATE


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


# "Riding" is 1 at the screen edges and 0 while parked. The ride-off mirrors the
# ride-in, so the bike leaves with the same sound it arrived with.
away = np.maximum(1 - t / ARRIVE, (t - DEPART) / (END - DEPART)).clip(0, 1)
riding = smooth(away * 1.5)

blip = np.zeros_like(t)
for start in BLIPS:
    dt = t - start
    blip = np.maximum(blip, smooth(dt / 0.13) * np.exp(-np.maximum(dt - 0.16, 0) / 0.13))

rpm = IDLE_RPM + (RIDE_RPM - IDLE_RPM) * riding + (BLIP_RPM - IDLE_RPM) * blip
rpm *= 1 + 0.012 * np.sin(2 * np.pi * 3.1 * t)
load = np.clip(0.22 + 0.5 * riding + 0.85 * blip, 0, 1)

# Four-stroke parallel twin with a 270-degree crank: each cylinder fires once per
# two turns, unevenly spaced. That uneven beat is the typical ADV-twin rumble.
cycles = np.cumsum(rpm / 60 / 2) / RATE
fires = np.concatenate([
    np.interp(np.arange(0, cycles[-1] - 1) + offset, cycles, t) for offset in (0.0, 0.375)
])

tail = np.arange(int(0.11 * RATE)) / RATE
# (frequency, decay rate, level, extra level under load) of the exhaust resonances.
# Weighted towards 300-1500 Hz because phone speakers play almost nothing below 300.
MODES = [(92, 26, 0.45, 0.1), (184, 34, 0.6, 0.3), (360, 50, 0.8, 0.8), (720, 80, 0.45, 0.9), (1450, 140, 0.15, 0.6)]

dry = np.zeros(len(t) + len(tail))
for fire in fires:
    i = int(fire * RATE)
    power = load[min(i, len(load) - 1)]
    pulse = sum(
        (level + extra * power) * np.exp(-decay * tail) * np.sin(2 * np.pi * freq * rng.uniform(0.985, 1.015) * tail)
        for freq, decay, level, extra in MODES
    )
    pulse += 0.5 * power * rng.standard_normal(len(tail)) * np.exp(-130 * tail)
    dry[i:i + len(tail)] += pulse * (0.45 + 0.55 * power) * rng.uniform(0.88, 1.12)
dry = dry[:len(t)]

# One short echo gives it some outdoor space.
delay = int(0.047 * RATE)
wet = dry.copy()
wet[delay:] += 0.18 * dry[:-delay]
sound = np.tanh(wet * 0.6)

# Takes off the harsh top end.
spectrum = np.fft.rfft(sound)
freqs = np.fft.rfftfreq(len(sound), 1 / RATE)
sound = np.fft.irfft(spectrum / np.sqrt(1 + (freqs / 4200) ** 4) * (freqs > 35), len(sound))

# Distance fade: quiet at the screen edges, full when the bike is centred.
sound *= 1 - 0.85 * smooth(away) ** 0.8
sound *= np.clip(t / 0.08, 0, 1) * np.clip((END - t) / 0.35, 0, 1)
sound *= 0.9 / np.abs(sound).max()

OUT.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(OUT), "wb") as f:
    f.setnchannels(1)
    f.setsampwidth(2)
    f.setframerate(RATE)
    f.writeframes((sound * 32767).astype("<i2").tobytes())

print(f"{OUT.name}: {END}s, {OUT.stat().st_size // 1024} KB")
