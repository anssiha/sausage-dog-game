#!/usr/bin/env python3
"""Draws the app icon (a dachshund with a rotor backpack) as PNG files.

No third-party libraries: shapes are rasterised with 2x2 supersampling and
written with zlib. Run from the project root:

    python3 scripts/make-icons.py

Smaller sizes are made with macOS `sips`.
"""
import math
import struct
import subprocess
import zlib
from pathlib import Path

SIZE = 512
SS = 2  # supersampling factor
OUT = Path("public/icons")

# Design coordinates are for a 512x512 canvas. Everything is shrunk towards
# the centre so the dog stays inside the maskable-icon safe zone.
SHRINK = 0.8


def tx(v):
    return (256 + (v - 256) * SHRINK) * SS


def ts(v):
    return v * SHRINK * SS


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


class Canvas:
    def __init__(self, bg):
        n = SIZE * SS
        self.n = n
        self.px = bytearray(bytes(hex_rgb(bg)) * (n * n))

    def paint(self, x0, y0, x1, y1, inside, color):
        n = self.n
        r, g, b = hex_rgb(color)
        for y in range(max(0, int(y0)), min(n, int(y1) + 1)):
            row = y * n * 3
            for x in range(max(0, int(x0)), min(n, int(x1) + 1)):
                if inside(x + 0.5, y + 0.5):
                    i = row + x * 3
                    self.px[i : i + 3] = bytes((r, g, b))

    def circle(self, cx, cy, r, color):
        cx, cy, r = tx(cx), tx_y(cy), ts(r)
        self.paint(cx - r, cy - r, cx + r, cy + r,
                   lambda x, y: (x - cx) ** 2 + (y - cy) ** 2 <= r * r, color)

    def ellipse(self, cx, cy, rx, ry, color):
        cx, cy, rx, ry = tx(cx), tx_y(cy), ts(rx), ts(ry)
        self.paint(cx - rx, cy - ry, cx + rx, cy + ry,
                   lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, color)

    def rrect(self, x0, y0, x1, y1, radius, color):
        x0, y0, x1, y1, rad = tx(x0), tx_y(y0), tx(x1), tx_y(y1), ts(radius)

        def inside(x, y):
            qx = min(max(x, x0 + rad), x1 - rad)
            qy = min(max(y, y0 + rad), y1 - rad)
            return (x - qx) ** 2 + (y - qy) ** 2 <= rad * rad

        self.paint(x0, y0, x1, y1, inside, color)

    def rect(self, x0, y0, x1, y1, color):
        self.rrect(x0, y0, x1, y1, 0, color)

    def background_rect(self, x0, y0, x1, y1, color):
        """Rectangle in canvas pixels, not shrunk: for full-bleed backgrounds."""
        self.paint(x0 * SS, y0 * SS, x1 * SS, y1 * SS, lambda x, y: True, color)

    def downsample(self):
        n, s = SIZE, SS
        out = bytearray()
        for y in range(n):
            for x in range(n):
                acc = [0, 0, 0]
                for dy in range(s):
                    for dx in range(s):
                        i = ((y * s + dy) * self.n + x * s + dx) * 3
                        acc[0] += self.px[i]
                        acc[1] += self.px[i + 1]
                        acc[2] += self.px[i + 2]
                out += bytes(c // (s * s) for c in acc)
        return bytes(out)


def tx_y(v):
    return tx(v)


def write_png(path, rgb, size):
    raw = b"".join(b"\x00" + rgb[y * size * 3 : (y + 1) * size * 3] for y in range(size))

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)


def draw():
    c = Canvas("#8fd3f4")
    c.background_rect(0, 430, 512, 512, "#4caf50")  # grass, full width
    c.ellipse(120, 110, 70, 22, "#ffffff")  # a cloud
    c.ellipse(390, 80, 55, 18, "#ffffff")

    c.rrect(40, 285, 215, 375, 45, "#8a5529")  # long body
    c.rrect(60, 350, 190, 375, 12, "#a86f3a")  # belly
    c.rect(75, 372, 92, 410, "#4e2e14")  # legs
    c.rect(150, 372, 167, 410, "#4e2e14")

    c.circle(230, 290, 80, "#7b4a24")  # head
    c.rrect(270, 268, 405, 332, 30, "#7b4a24")  # snout
    c.circle(398, 288, 18, "#111111")  # nose
    c.circle(255, 262, 19, "#ffffff")  # eye
    c.circle(263, 262, 10, "#111111")
    c.rrect(150, 275, 210, 395, 28, "#4e2e14")  # ear

    c.rrect(90, 232, 170, 296, 12, "#c0392b")  # backpack
    c.rect(124, 150, 138, 236, "#333333")  # mast
    c.ellipse(131, 148, 190, 22, "#ffffff")  # rotor blur disc
    c.ellipse(131, 148, 150, 12, "#3a3a3a")  # rotor blade
    return c


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    write_png(OUT / "icon-512.png", draw().downsample(), SIZE)
    for name, size in (("icon-192.png", 192), ("apple-touch-icon.png", 180), ("favicon-32.png", 32)):
        subprocess.run(
            ["sips", "-z", str(size), str(size), str(OUT / "icon-512.png"), "--out", str(OUT / name)],
            check=True,
            stdout=subprocess.DEVNULL,
        )
    print("wrote", ", ".join(sorted(p.name for p in OUT.glob("*.png"))))


if __name__ == "__main__":
    main()
