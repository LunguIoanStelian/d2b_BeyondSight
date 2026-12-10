#!/usr/bin/env python3
"""Genereaza iconitele PWA (B pe teal BeyondSight, paleta pitch deck) - d2b BeyondSight."""
import os

from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.dirname(
    os.path.abspath(__file__))), "static", "icons")
os.makedirs(OUT, exist_ok=True)


def make(size, path):
    img = Image.new("RGB", (size, size))
    d = ImageDraw.Draw(img)
    # gradient vertical teal inchis (culorile din pitch deck)
    top = (24, 58, 66)
    bottom = (16, 41, 47)
    for y in range(size):
        t = y / max(size - 1, 1)
        col = tuple(int(top[i] + (bottom[i] - top[i]) * t)
                    for i in range(3))
        d.line([(0, y), (size, y)], fill=col)
    # cerc accent
    r = int(size * 0.36)
    cx = cy = size // 2
    d.ellipse([cx - r, cy - r, cx + r, cy + r],
              fill=(46, 127, 134), outline=(142, 209, 198),
              width=max(2, size // 48))
    # litera B
    font = None
    for fp in ("C:/Windows/Fonts/segoeuib.ttf",
               "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
               "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf"):
        if os.path.exists(fp):
            font = ImageFont.truetype(fp, int(size * 0.40))
            break
    if font is None:
        font = ImageFont.load_default()
    bb = d.textbbox((0, 0), "B", font=font)
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    d.text((cx - w / 2 - bb[0], cy - h / 2 - bb[1]), "B",
           fill=(245, 242, 238), font=font)
    img.save(path, "PNG")
    print("OK", path, img.size)


make(192, os.path.join(OUT, "icon-192.png"))
make(512, os.path.join(OUT, "icon-512.png"))
