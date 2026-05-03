"""
Procgen 9000 — Landscape Generator Node
Generates procedural 2D landscape images using the Midpoint Displacement algorithm.
Based on: https://bitesofcode.wordpress.com/2016/12/23/landscape-generation-using-midpoint-displacement/
"""

import bisect
import random as _random

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageFilter

# ---------------------------------------------------------------------------
# Color palettes
# Each palette is a dict with keys:
#   "sky"   : (R, G, B) background / sky color
#   "sun"   : (R, G, B) sun color
#   "layers": list of 4 (R, G, B) tuples, back → front
# ---------------------------------------------------------------------------
PALETTES = {
    "Twilight": {
        "sky": (34, 13, 64),
        "sun": (255, 180, 60),
        "layers": [
            (85, 40, 120),
            (55, 20, 90),
            (35, 10, 65),
            (18, 5, 40),
        ],
    },
    "Desert Dusk": {
        "sky": (255, 140, 60),
        "sun": (255, 230, 100),
        "layers": [
            (200, 100, 50),
            (160, 70, 30),
            (120, 50, 20),
            (80, 30, 10),
        ],
    },
    "Arctic": {
        "sky": (190, 220, 255),
        "sun": (255, 255, 240),
        "layers": [
            (210, 235, 255),
            (180, 210, 240),
            (150, 185, 220),
            (100, 140, 190),
        ],
    },
    "Forest": {
        "sky": (80, 140, 200),
        "sun": (255, 245, 180),
        "layers": [
            (60, 120, 55),
            (45, 95, 40),
            (30, 70, 25),
            (15, 45, 12),
        ],
    },
    "Volcanic": {
        "sky": (20, 10, 10),
        "sun": (255, 80, 20),
        "layers": [
            (100, 30, 10),
            (70, 18, 5),
            (45, 10, 3),
            (20, 4, 1),
        ],
    },
    "Ocean": {
        "sky": (10, 60, 120),
        "sun": (180, 230, 255),
        "layers": [
            (20, 90, 160),
            (15, 70, 130),
            (10, 50, 100),
            (5, 30, 70),
        ],
    },
}

PALETTE_NAMES = list(PALETTES.keys())
STYLE_OPTIONS = PALETTE_NAMES + ["Random", "Custom"]


# ---------------------------------------------------------------------------
# Algorithm helpers
# ---------------------------------------------------------------------------

def midpoint_displacement(start, end, roughness, vertical_displacement=None, num_of_iterations=16):
    """
    Iterative midpoint vertical displacement.
    Returns a list of [x, y] points sorted by x.
    """
    if vertical_displacement is None:
        vertical_displacement = (start[1] + end[1]) / 2.0

    points = [list(start), list(end)]
    iteration = 1
    while iteration <= num_of_iterations:
        points_tup = tuple(tuple(p) for p in points)
        for i in range(len(points_tup) - 1):
            midpoint = [
                (points_tup[i][0] + points_tup[i + 1][0]) / 2.0,
                (points_tup[i][1] + points_tup[i + 1][1]) / 2.0,
            ]
            midpoint[1] += _random.choice([-vertical_displacement, vertical_displacement])
            bisect.insort(points, midpoint)
        vertical_displacement *= 2 ** (-roughness)
        iteration += 1
    return points


def draw_landscape(layers, width, height, sky_color, sun_color, layer_colors, show_sun=True):
    """
    Draw the landscape onto a PIL Image and return it.
    layers: list of point lists [back-most … front-most]
    """
    landscape = Image.new("RGBA", (width, height), sky_color + (255,))
    draw = ImageDraw.Draw(landscape)

    # Draw sun (optional)
    if show_sun:
        sun_r = int(min(width, height) * 0.06)
        sun_x = int(width * 0.75)
        sun_y = int(height * 0.18)
        # Soft glow
        glow_r = sun_r + 8
        for gr in range(glow_r, sun_r - 1, -1):
            alpha = int(80 * (glow_r - gr) / (glow_r - sun_r + 1)) if glow_r > sun_r else 200
            draw.ellipse(
                (sun_x - gr, sun_y - gr, sun_x + gr, sun_y + gr),
                fill=sun_color + (alpha,),
            )
        draw.ellipse(
            (sun_x - sun_r, sun_y - sun_r, sun_x + sun_r, sun_y + sun_r),
            fill=sun_color + (230,),
        )

    # Sample and draw each layer
    for layer_idx, layer in enumerate(layers):
        color = layer_colors[layer_idx] + (255,)
        # Sample y for every x in [0, width)
        sampled = []
        for i in range(len(layer) - 1):
            sampled.append(layer[i])
            x0, x1 = int(layer[i][0]), int(layer[i + 1][0])
            if x1 - x0 > 1:
                m = (layer[i + 1][1] - layer[i][1]) / (layer[i + 1][0] - layer[i][0])
                n = layer[i][1] - m * layer[i][0]
                for xj in range(x0 + 1, x1):
                    sampled.append([xj, m * xj + n])
        sampled.append(layer[-1])

        for pt in sampled:
            px = int(pt[0])
            # Convert from "y=0 at bottom" coords to PIL top-left coords
            py = int(height - pt[1])
            if 0 <= px < width:
                draw.line((px, py, px, height), fill=color)

    return landscape


def generate_layers(width, height, rng):
    """Generate 4 terrain layers using the midpoint displacement algorithm."""
    # Parameters tuned to match the blog's example aesthetics,
    # scaled to image dimensions.
    h = height
    w = width

    layer_4 = midpoint_displacement(
        [0, h * 0.70], [w, h * 0.64], 0.9, h * 0.50, 8
    )
    layer_3 = midpoint_displacement(
        [0, h * 0.54], [w, h * 0.38], 1.0, h * 0.24, 9
    )
    layer_2 = midpoint_displacement(
        [0, h * 0.36], [w, h * 0.16], 1.2, h * 0.06, 12
    )
    layer_1 = midpoint_displacement(
        [w * 0.25, 0], [w, h * 0.40], 1.4, h * 0.04, 12
    )
    return [layer_4, layer_3, layer_2, layer_1]


def random_palette(seed):
    """Generate a random palette from the given seed."""
    rng = _random.Random(seed)

    def rand_color():
        return (rng.randint(0, 255), rng.randint(0, 255), rng.randint(0, 255))

    return {
        "sky": rand_color(),
        "sun": rand_color(),
        "layers": [rand_color() for _ in range(4)],
    }


# ---------------------------------------------------------------------------
# ComfyUI node
# ---------------------------------------------------------------------------

class LandscapeGeneratorNode:
    """
    Generates a procedural 2D landscape image using the Midpoint Displacement algorithm.
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "seed": ("INT", {
                    "default": 42,
                    "min": 0,
                    "max": 0xFFFFFFFF,
                    "display": "number",
                    "tooltip": "Controls reproducibility. Same seed → same landscape.",
                }),
                "width": ("INT", {
                    "default": 1024,
                    "min": 64,
                    "max": 8192,
                    "step": 8,
                    "display": "number",
                }),
                "height": ("INT", {
                    "default": 512,
                    "min": 64,
                    "max": 8192,
                    "step": 8,
                    "display": "number",
                }),
                "style": (STYLE_OPTIONS, {
                    "default": "Twilight",
                    "tooltip": "Color palette. Choose a named style, Random (seeded), or Custom.",
                }),
                "show_sun": ("BOOLEAN", {
                    "default": True,
                    "tooltip": "Toggle the sun on or off.",
                }),
            },
            "optional": {
                # Custom / Random-preview color inputs
                "sky_r": ("INT", {"default": 34, "min": 0, "max": 255}),
                "sky_g": ("INT", {"default": 13, "min": 0, "max": 255}),
                "sky_b": ("INT", {"default": 64, "min": 0, "max": 255}),
                "sun_r": ("INT", {"default": 255, "min": 0, "max": 255}),
                "sun_g": ("INT", {"default": 180, "min": 0, "max": 255}),
                "sun_b": ("INT", {"default": 60, "min": 0, "max": 255}),
                "layer1_r": ("INT", {"default": 85, "min": 0, "max": 255}),
                "layer1_g": ("INT", {"default": 40, "min": 0, "max": 255}),
                "layer1_b": ("INT", {"default": 120, "min": 0, "max": 255}),
                "layer2_r": ("INT", {"default": 55, "min": 0, "max": 255}),
                "layer2_g": ("INT", {"default": 20, "min": 0, "max": 255}),
                "layer2_b": ("INT", {"default": 90, "min": 0, "max": 255}),
                "layer3_r": ("INT", {"default": 35, "min": 0, "max": 255}),
                "layer3_g": ("INT", {"default": 10, "min": 0, "max": 255}),
                "layer3_b": ("INT", {"default": 65, "min": 0, "max": 255}),
                "layer4_r": ("INT", {"default": 18, "min": 0, "max": 255}),
                "layer4_g": ("INT", {"default": 5, "min": 0, "max": 255}),
                "layer4_b": ("INT", {"default": 40, "min": 0, "max": 255}),
            },
        }

    RETURN_TYPES = ("IMAGE",)
    RETURN_NAMES = ("image",)
    FUNCTION = "generate"
    CATEGORY = "Procgen 9000"
    DESCRIPTION = "Generates a procedural 2D landscape using the Midpoint Displacement algorithm."

    # Tell ComfyUI to always re-run when seed or style changes
    @classmethod
    def IS_CHANGED(cls, seed, width, height, style, show_sun, **kwargs):
        return f"{seed}:{width}:{height}:{style}:{show_sun}:{hash(str(sorted(kwargs.items())))}"

    def generate(
        self,
        seed,
        width,
        height,
        style,
        show_sun,
        sky_r=34, sky_g=13, sky_b=64,
        sun_r=255, sun_g=180, sun_b=60,
        layer1_r=85, layer1_g=40, layer1_b=120,
        layer2_r=55, layer2_g=20, layer2_b=90,
        layer3_r=35, layer3_g=10, layer3_b=65,
        layer4_r=18, layer4_g=5, layer4_b=40,
    ):
        # Seed Python's built-in random for the algorithm
        _random.seed(seed)

        # Resolve palette
        if style == "Custom":
            palette = {
                "sky": (sky_r, sky_g, sky_b),
                "sun": (sun_r, sun_g, sun_b),
                "layers": [
                    (layer1_r, layer1_g, layer1_b),
                    (layer2_r, layer2_g, layer2_b),
                    (layer3_r, layer3_g, layer3_b),
                    (layer4_r, layer4_g, layer4_b),
                ],
            }
        elif style == "Random":
            palette = random_palette(seed)
        else:
            palette = PALETTES[style]

        # Generate terrain layers
        layers = generate_layers(width, height, _random)

        # Render to PIL Image
        pil_img = draw_landscape(
            layers,
            width,
            height,
            sky_color=palette["sky"],
            sun_color=palette["sun"],
            layer_colors=palette["layers"],
            show_sun=show_sun,
        )

        # Convert to ComfyUI tensor format: [B, H, W, C] float32 in [0,1]
        np_img = np.array(pil_img.convert("RGB"), dtype=np.float32) / 255.0
        tensor = torch.from_numpy(np_img).unsqueeze(0)  # [1, H, W, 3]

        return (tensor,)


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

NODE_CLASS_MAPPINGS = {
    "LandscapeGenerator": LandscapeGeneratorNode,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "LandscapeGenerator": "Landscape Generator",
}
