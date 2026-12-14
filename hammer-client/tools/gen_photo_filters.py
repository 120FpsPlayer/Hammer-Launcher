#!/usr/bin/env python3
"""
Writes the post effects of photo mode's colour filters (versions/src/main/resources/assets/hammerclient/post_effect/
photo_<name>.json). Each one runs the picture through a 3×3 colour matrix in shaders/post/photo.fsh.

The numbers are the ones of core/PhotoMode.look – keep the two the same (PhotoModeTest compares them).
Usage: python3 tools/gen_photo_filters.py
"""
import json
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'versions', 'src', 'main', 'resources', 'assets', 'hammerclient', 'post_effect')
GRAY = (0.3, 0.59, 0.11)


def saturation(s):
    return [[(s if r == c else 0.0) + (1.0 - s) * GRAY[c] for c in range(3)] for r in range(3)]


def times(a, b):
    return [[sum(a[r][k] * b[k][c] for k in range(3)) for c in range(3)] for r in range(3)]


def tint(r, g, b, s):
    return times([[r, 0, 0], [0, g, 0], [0, 0, b]], saturation(s))


SEPIA = [[0.393, 0.769, 0.189], [0.349, 0.686, 0.168], [0.272, 0.534, 0.131]]
LOOKS = {
    'photo_vivid': saturation(1.4),
    'photo_warm': tint(1.10, 1.01, 0.84, 1.12),
    'photo_cool': tint(0.86, 1.0, 1.14, 1.06),
    'photo_sepia': [[0.86 * SEPIA[r][c] + (0.10 if r == c else 0.0) for c in range(3)] for r in range(3)],
    'photo_mono': saturation(0.0),
}


def blit(source, output):
    return {
        'vertex_shader': '${vertex}', 'fragment_shader': 'minecraft:post/blit',
        'inputs': [{'sampler_name': 'In', 'target': source}],
        'uniforms': {'BlitConfig': [{'name': 'ColorModulate', 'type': 'vec4', 'value': [1.0, 1.0, 1.0, 1.0]}]},
        'output': output,
    }


for name, rows in LOOKS.items():
    row = lambda i: [round(v, 5) for v in rows[i]]
    effect = {
        'targets': {'swap': {}},
        'passes': [
            {
                'vertex_shader': '${vertex}', 'fragment_shader': 'hammerclient:post/photo',
                'inputs': [{'sampler_name': 'In', 'target': 'minecraft:main'}],
                'output': 'swap',
                'uniforms': {'PhotoConfig': [
                    {'name': 'Red', 'type': 'vec3', 'value': row(0)},
                    {'name': 'Green', 'type': 'vec3', 'value': row(1)},
                    {'name': 'Blue', 'type': 'vec3', 'value': row(2)},
                ]},
            },
            blit('swap', 'minecraft:main'),
        ],
    }
    with open(os.path.join(OUT, name + '.json'), 'w', encoding='utf-8') as f:
        json.dump(effect, f, indent=2)
        f.write('\n')
    print(name, [row(i) for i in range(3)])
