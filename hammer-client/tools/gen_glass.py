#!/usr/bin/env python3
"""The blur behind the glass of Hammer Client („Styl szkła”) for Minecraft 1.21.6 and newer: one post effect per strength.

    python3 tools/gen_glass.py

Each writes the frame into a small picture, halves it `levels` times and doubles it again; what is left is the target
"hammerclient:glass", which the game keeps and GlassBlur.java hands to the plates. Older games do the same steps with OpenGL –
STEPS here and in GlassBlur.java have to be equal (GlassTest compares them).
"""
import json
import pathlib

STEPS = [(1, 0.65), (1, 1.1), (1, 1.55), (2, 0.9), (2, 1.1), (2, 1.3), (2, 1.5), (3, 0.92), (3, 1.16), (3, 1.5)]
W, H = 480, 270
OUT = pathlib.Path(__file__).resolve().parent.parent / "versions/src/main/resources/assets/hammerclient/post_effect"


def level(i):
    return f"hammerclient:glass_{i}"


def one(source, target, mode, reach):
    return {
        "vertex_shader": "${quad}",
        "fragment_shader": "hammerclient:post/glass",
        "inputs": [{"sampler_name": "In", "target": source, "bilinear": True}],
        "output": target,
        "uniforms": {"GlassConfig": [{"name": "Mode", "type": "float", "value": float(mode)}, {"name": "Reach", "type": "float", "value": reach}]},
    }


def effect(levels, reach):
    targets = {level(i): {"width": W >> i, "height": H >> i} for i in range(levels + 1)}
    targets["hammerclient:glass"] = {"width": W, "height": H, "persistent": True}
    passes = [one("minecraft:main", level(0), 0, 0.0)]
    for i in range(levels):
        passes.append(one(level(i), level(i + 1), 1, reach))
    for i in range(levels, 1, -1):
        # (a target may not be read and written in one pass, and a drawn-over level is needed no more)
        passes.append(one(level(i), level(i - 1), 2, reach))
    passes.append(one(level(1), "hammerclient:glass", 3, reach))
    return {"targets": targets, "passes": passes}


if __name__ == "__main__":
    for n, (levels, reach) in enumerate(STEPS, 1):
        (OUT / f"glass_{n}.json").write_text(json.dumps(effect(levels, reach), indent=2) + "\n", encoding="utf-8")
    print(len(STEPS), "effects")
