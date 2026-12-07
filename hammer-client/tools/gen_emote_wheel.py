#!/usr/bin/env python3
"""Generates the emote wheel's pictures: the ring (a dark warm donut with gold rims, lines between the eight slices and a
glow along its edge) at two sizes, and the eight slice highlights (white, tinted with the accent colour when drawn).

  emote_wheel.png   the ring, outer radius 512 px (at 0, 0) and 256 px (at 1024, 0)
  emote_slices.png  slice k (k = 0 at the top, then clockwise) cut out of a 256 px ring, one cell each
  emote_wheel.json  where everything is: {inner, ring: [{r, u, v}], slices: {r, width, height, cells: [{u, v, w, h, x, y}]}}
                    x, y: the cell's top-left corner relative to the wheel's centre, in pixels of that ring

Smooth edges come from coverage worked out from the distance to each edge, so the pictures stay crisp when drawn at
about their own size. Run from hammer-client/: python3 tools/gen_emote_wheel.py
"""
import json
import math
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient')
TEX = os.path.join(ASSETS, 'textures')

INNER = 0.44  # inner radius / outer radius
SLOTS = 8
GOLD = np.array([255, 196, 140], dtype=np.float64) / 255
EMBER = np.array([255, 160, 80], dtype=np.float64) / 255


def clip01(a):
    return np.clip(a, 0.0, 1.0)


def field(size, r, ox=0.0, oy=0.0):
    """Distance from the centre and angle (radians, 0 = right, clockwise on screen) of every pixel's middle."""
    ys, xs = np.mgrid[0:size[1], 0:size[0]].astype(np.float64)
    x = xs + 0.5 + ox
    y = ys + 0.5 + oy
    return np.hypot(x, y), np.arctan2(y, x), x, y


def annulus(d, r):
    ri = r * INNER
    return clip01(r - d + 0.5) * clip01(d - ri + 0.5)


def over(dst_rgb, dst_a, rgb, a):
    """Paints colour rgb with alpha a over (dst_rgb, dst_a) – straight (not premultiplied) colours."""
    out_a = a + dst_a * (1 - a)
    safe = np.where(out_a > 0, out_a, 1)
    out_rgb = (rgb * a[..., None] + dst_rgb * (dst_a * (1 - a))[..., None]) / safe[..., None]
    return out_rgb, out_a


def boundaries():
    """Angles of the lines between the slices: slot k is centred at -90° + k·45°."""
    return [math.radians(-90 + 45 * k - 22.5) for k in range(SLOTS)]


def ring(r):
    size = 2 * r
    d, ang, x, y = field((size, size), r, -r, -r)
    ri = r * INNER
    s = r / 512  # strokes and glows are drawn for the big ring and scaled down for the small one
    t = clip01((d - ri) / (r - ri))
    inner_col = np.array([40, 27, 16]) / 255
    outer_col = np.array([17, 11, 7]) / 255
    rgb = inner_col * (1 - t[..., None]) + outer_col * t[..., None]
    a = np.full(d.shape, 0.86)
    # a warm glow along the outer edge, a fainter one along the inner edge
    rgb, a = over(rgb, a, EMBER, 0.13 * np.exp(-np.maximum(0, r - d) / (26 * s)))
    rgb, a = over(rgb, a, EMBER, 0.07 * np.exp(-np.maximum(0, d - ri) / (18 * s)))
    # the lines between the slices, fading out towards both rims, with a small gold dot near the outer end
    for b in boundaries():
        along = x * math.cos(b) + y * math.sin(b)
        across = np.abs(-x * math.sin(b) + y * math.cos(b))
        line = clip01(1.0 * s + 0.5 - across) * (along > 0)
        fade = clip01((d - ri - 14 * s) / (40 * s)) * clip01((r - d - 26 * s) / (40 * s))
        rgb, a = over(rgb, a, GOLD, 0.16 * line * fade)
        dx = x - math.cos(b) * (r - 16 * s)
        dy = y - math.sin(b) * (r - 16 * s)
        dot = clip01(3.2 * s + 0.5 - np.hypot(dx, dy))
        rgb, a = over(rgb, a, GOLD, 0.55 * dot)
    # gold rims just inside both edges
    rim_w = max(1.0, 2.2 * s)
    outer_rim = clip01(rim_w / 2 + 0.5 - np.abs(d - (r - 1.6 * s - rim_w / 2)))
    inner_rim = clip01(rim_w / 2 + 0.5 - np.abs(d - (ri + 1.6 * s + rim_w / 2)))
    rgb, a = over(rgb, a, GOLD, 0.42 * outer_rim)
    rgb, a = over(rgb, a, GOLD, 0.32 * inner_rim)
    a = a * annulus(d, r)
    return to_image(rgb, a)


def slice_mask(x, y, d, k):
    """Coverage of slot k's slice (between its two boundary lines), smooth at the edges."""
    c = math.radians(-90 + 45 * k)
    b0 = c - math.radians(22.5)
    b1 = c + math.radians(22.5)
    # signed distance to each boundary line, positive on the slice's side
    s0 = -x * math.sin(b0) + y * math.cos(b0)
    s1 = x * math.sin(b1) - y * math.cos(b1)
    front = (x * math.cos(c) + y * math.sin(c)) > 0
    return clip01(s0 + 0.5) * clip01(s1 + 0.5) * front, np.minimum(s0, s1)


def slice_cell(r, k):
    """The highlight of slot k: brighter towards the outer edge, a bright arc on it, a soft line along both sides."""
    c = math.radians(-90 + 45 * k)
    pts = []
    for a in np.linspace(c - math.radians(22.5), c + math.radians(22.5), 64):
        for rr in (r, r * INNER):
            pts.append((rr * math.cos(a), rr * math.sin(a)))
    x0 = math.floor(min(p[0] for p in pts)) - 1
    y0 = math.floor(min(p[1] for p in pts)) - 1
    x1 = math.ceil(max(p[0] for p in pts)) + 1
    y1 = math.ceil(max(p[1] for p in pts)) + 1
    w, h = x1 - x0, y1 - y0
    d, ang, x, y = field((w, h), r, x0, y0)
    ri = r * INNER
    s = r / 256
    t = clip01((d - ri) / (r - ri))
    a = 0.12 + 0.26 * t ** 1.6
    mask, side = slice_mask(x, y, d, k)
    a = np.maximum(a, 0.34 * np.exp(-np.maximum(0, side) / (3.0 * s)))  # the two sides
    a = np.maximum(a, 0.45 * np.exp(-np.maximum(0, r - d) / (9 * s)))  # glow under the arc
    arc = clip01(1.6 * s + 0.5 - np.abs(d - (r - 2.2 * s)))
    a = np.maximum(a, 0.95 * arc)
    a = a * mask * annulus(d, r)
    rgb = np.ones(d.shape + (3,))
    return to_image(rgb, a), (x0, y0, w, h)


def to_image(rgb, a):
    out = np.zeros(a.shape + (4,), dtype=np.uint8)
    out[..., :3] = np.round(clip01(rgb) * 255)
    out[..., 3] = np.round(clip01(a) * 255)
    # fully see-through pixels get the colour of their neighbourhood's average, so filtering never darkens edges
    out[out[..., 3] == 0, :3] = (np.round(clip01(rgb.mean(axis=(0, 1))) * 255)).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def write_mcmeta(png):
    with open(png + '.mcmeta', 'w') as f:
        f.write('{"texture":{"blur":true,"clamp":true}}\n')


def main():
    big = ring(512)
    small = ring(256)
    sheet = Image.new('RGBA', (1536, 1024), (0, 0, 0, 0))
    sheet.paste(big, (0, 0))
    sheet.paste(small, (1024, 0))
    path = os.path.join(TEX, 'emote_wheel.png')
    sheet.save(path, optimize=True)
    write_mcmeta(path)

    r = 256
    cells = [slice_cell(r, k) for k in range(SLOTS)]
    pad = 2
    col_w = max(c[1][2] for c in cells) + pad
    row_h = max(c[1][3] for c in cells) + pad
    cols = 4
    width = col_w * cols
    height = row_h * ((SLOTS + cols - 1) // cols)
    slices = Image.new('RGBA', (width, height), (255, 255, 255, 0))
    meta = []
    for k, (img, (x0, y0, w, h)) in enumerate(cells):
        u = (k % cols) * col_w
        v = (k // cols) * row_h
        slices.paste(img, (u, v))
        meta.append({'u': u, 'v': v, 'w': w, 'h': h, 'x': x0, 'y': y0})
    path = os.path.join(TEX, 'emote_slices.png')
    slices.save(path, optimize=True)
    write_mcmeta(path)

    info = {'inner': INNER, 'width': 1536, 'height': 1024,
            'ring': [{'r': 256, 'u': 1024, 'v': 0}, {'r': 512, 'u': 0, 'v': 0}],
            'slices': {'r': r, 'width': width, 'height': height, 'cells': meta}}
    with open(os.path.join(ASSETS, 'emote_wheel.json'), 'w') as f:
        json.dump(info, f, separators=(',', ':'))
        f.write('\n')
    print('emote_wheel.png', sheet.size, 'emote_slices.png', slices.size)


if __name__ == '__main__':
    main()
