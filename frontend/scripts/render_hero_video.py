"""Renders the homepage scroll video: a 3D walkthrough of one AutoFlow workflow.

The homepage does not play a video file. It draws these frames on a canvas and picks the
frame from the scroll position, which scrubs far more smoothly than seeking an MP4.

    python render_hero_video.py                      # all frames, desktop and mobile
    python render_hero_video.py --preview out.mp4    # also encode an MP4 (needs ffmpeg)
    python render_hero_video.py --stills 0.1 0.5     # a few moments only, for checking

Needs numpy, opencv-python and Pillow. Pass --font to use a specific TTF (the site uses
Space Grotesk); otherwise Segoe UI or DejaVu Sans is used.

Keep FRAME_COUNT and the timings below in step with components/HeroScrollVideo.jsx.
"""

import argparse
import math
import os
import shutil
import subprocess
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FRAME_COUNT = 240
SIZES = {"desktop": (1920, 1080), "mobile": (1080, 1920)}
SUPERSAMPLE = 1.5     # frames are drawn this much larger, then shrunk, for crisp edges
TEXTURE_SCALE = 2     # card artwork is drawn at twice its layout size
QUALITY = 86          # WebP quality
HERE = os.path.dirname(os.path.abspath(__file__))
OUTPUT = os.path.join(HERE, "..", "public", "hero")

# Brand colours (RGB)
CREAM = (246, 241, 234)
CORAL = (235, 94, 61)
TEAL = (46, 163, 141)
OCHRE = (221, 164, 73)
BLURPLE = (110, 122, 245)
MUTED = (190, 175, 163)
WIRE = (214, 226, 240)

PROMPT = "When a new lead fills out our form, score it, log it to Google Sheets, email sales and post on Discord."


def vec(*values):
    return np.array(values, dtype=np.float64)


def clamp(x, low=0.0, high=1.0):
    return min(high, max(low, x))


def ramp(u, start, end):
    return clamp((u - start) / (end - start))


def smooth(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def window(u, start, end, fade=0.018):
    """1 inside [start, end], easing in and out at the edges."""
    return smooth(ramp(u, start, start + fade)) * (1 - smooth(ramp(u, end - fade, end)))


# ── The scene ────────────────────────────────────────────────────────────────

NODES = [
    # id, title, app, icon, colour, position, yaw, (run start, run end)
    ("webhook", "Lead Form Webhook", "Webhook", "link", TEAL, vec(-7.8, 1.3, 0.0), 0.14, (0.47, 0.525)),
    ("ai", "Lead Scoring AI", "AI model", "chip", CORAL, vec(-3.9, 1.3, 2.3), 0.05, (0.575, 0.645)),
    ("sheets", "Log Lead", "Google Sheets", "table", TEAL, vec(0.0, 1.3, 0.0), 0.0, (0.69, 0.725)),
    ("email", "Email Sales", "Email", "mail", OCHRE, vec(3.9, 1.3, 2.3), -0.05, (0.76, 0.79)),
    ("discord", "Sales Channel Alert", "Discord", "chat", BLURPLE, vec(7.8, 1.3, 0.0), -0.14, (0.822, 0.855)),
]
FLOWS = [(0.535, 0.575), (0.655, 0.69), (0.732, 0.76), (0.797, 0.822)]
NODE_W, NODE_H = 2.6, 1.7
PROMPT_CENTRE = vec(0.0, 2.2, -4.8)


def wire_start(i):
    return 0.268 + i * 0.022


def solidity(u, i):
    return smooth(ramp(u, wire_start(i) + 0.035, wire_start(i) + 0.075))


# ── Camera ───────────────────────────────────────────────────────────────────

# u, position, target, dawn (strength of the warm sky)
DESKTOP_KEYS = [
    (0.00, (0.0, 3.3, -19.5), (0.0, 3.0, -4.8), 1.00),
    (0.11, (0.0, 3.1, -16.5), (0.0, 2.8, -4.8), 0.90),
    (0.20, (-1.6, 2.9, -13.6), (0.0, 2.2, -4.8), 0.50),
    (0.25, (-1.2, 3.1, -13.4), (0.0, 2.1, -4.8), 0.35),
    (0.40, (-2.4, 7.8, -17.6), (0.9, 1.0, 1.0), 0.12),
    (0.47, (-10.6, 3.8, -9.0), (-7.6, 2.3, 0.2), 0.12),
    (0.535, (-9.6, 3.6, -8.8), (-7.4, 2.3, 0.3), 0.12),
    (0.60, (-4.5, 3.7, -6.7), (-3.8, 2.3, 2.3), 0.12),
    (0.65, (-3.3, 3.6, -6.5), (-3.7, 2.3, 2.3), 0.12),
    (0.71, (-1.8, 3.7, -9.0), (0.1, 2.3, 0.0), 0.12),
    (0.775, (3.3, 3.7, -6.7), (4.0, 2.3, 2.3), 0.12),
    (0.84, (5.8, 3.7, -9.0), (7.7, 2.3, 0.0), 0.15),
    (0.93, (2.4, 8.6, -18.2), (0.0, 1.5, 1.0), 0.35),
    (1.00, (0.0, 8.8, -19.5), (0.0, 2.3, 1.0), 0.55),
]

# Portrait screens cannot fit the row of nodes from the front, so wide shots look along it
MOBILE_WIDE = {
    0.40: ((-15.5, 13.0, -21.0), (0.2, 0.4, 1.0)),
    0.93: ((-14.0, 14.0, -22.0), (0.0, 0.8, 1.0)),
    1.00: ((-13.5, 15.0, -23.0), (0.0, 1.6, 1.0)),
}


def camera_keys(mode):
    keys = []
    for u, position, target, dawn in DESKTOP_KEYS:
        position, target = vec(*position), vec(*target)
        if mode == "mobile":
            if u in MOBILE_WIDE:
                position, target = (vec(*v) for v in MOBILE_WIDE[u])
            else:
                # Step back a little at first so the prompt card fits the narrower frame
                factor = 1.05 if u < 0.3 else 1.0
                position = target + (position - target) * factor
        keys.append((u, position, target, dawn))
    return keys


def framing(mode, u, width, height):
    """Where the camera's target lands on screen, leaving room for the page's text."""
    if mode == "mobile":
        return width * 0.5, height * (0.68 if u < 0.28 else 0.62)
    # Centred under the headline, then pushed right for the captions, then centred again
    side = smooth(ramp(u, 0.09, 0.16)) * (1 - smooth(ramp(u, 0.875, 0.93)))
    intro = 1 - smooth(ramp(u, 0.09, 0.16))
    outro = smooth(ramp(u, 0.875, 0.93))
    return width * (0.5 + 0.15 * side), height * (0.54 + 0.2 * intro + 0.12 * outro)


def spline(us, values, u):
    """Monotone cubic interpolation: smooth through every key, without overshooting."""
    h = np.diff(us)[:, None]
    slopes = np.diff(values, axis=0) / h
    tangents = np.zeros_like(values)
    for k in range(1, len(us) - 1):
        before, after = slopes[k - 1], slopes[k]
        same = before * after > 0
        w1, w2 = 2 * h[k] + h[k - 1], h[k] + 2 * h[k - 1]
        safe_before, safe_after = np.where(same, before, 1), np.where(same, after, 1)
        tangents[k] = np.where(same, (w1 + w2) / (w1 / safe_before + w2 / safe_after), 0)
    u = clamp(u, us[0], us[-1])
    i = int(np.clip(np.searchsorted(us, u, side="right") - 1, 0, len(us) - 2))
    step = us[i + 1] - us[i]
    t = (u - us[i]) / step
    t2, t3 = t * t, t * t * t
    return ((2 * t3 - 3 * t2 + 1) * values[i] + (t3 - 2 * t2 + t) * step * tangents[i]
            + (-2 * t3 + 3 * t2) * values[i + 1] + (t3 - t2) * step * tangents[i + 1])


class Camera:
    def __init__(self, mode, u, width, height):
        keys = camera_keys(mode)
        us = np.array([k[0] for k in keys])
        values = np.array([[*k[1], *k[2], k[3]] for k in keys])
        state = spline(us, values, u)
        drift = smooth(ramp(u, 0.05, 0.15))
        # A slight handheld float keeps the picture alive while the camera lingers
        self.position = state[0:3] + vec(math.sin(u * 23) * 0.16, math.sin(u * 17 + 1) * 0.09, 0) * drift
        target = state[3:6]
        self.dawn = state[6]
        forward = target - self.position
        self.forward = forward / np.linalg.norm(forward)
        right = np.cross(vec(0, 1, 0), self.forward)
        self.right = right / np.linalg.norm(right)
        self.up = np.cross(self.forward, self.right)
        self.focal = width * 1.4 if mode == "mobile" else height * 1.35
        # Pixel sizes (line widths, blurs) are written for a 720 wide or 900 tall frame
        self.scale = width / 720 if mode == "mobile" else height / 900
        self.cx, self.cy = framing(mode, u, width, height)
        self.width, self.height = width, height
        self.keep_in_frame(mode, u)

    def keep_in_frame(self, mode, u):
        """Pans so the step being shown sits where there is room for it and its result card."""
        wanted = self.width * (0.52 if mode == "mobile" else 0.63)
        weights = [window(u, start - 0.02, end + 0.02, 0.04) for start, end in FOCUS]
        total = sum(weights)
        if total <= 0:
            return
        offsets = [wanted - self.project(node[5])[0][0][0] for node in NODES]
        pan = sum(w * offset for w, offset in zip(weights, offsets)) / total
        self.cx += pan * min(1.0, total)

    def to_view(self, points):
        d = np.atleast_2d(points) - self.position
        return np.stack([d @ self.right, d @ self.up, d @ self.forward], axis=1)

    def screen(self, view):
        z = np.maximum(view[:, 2], 1e-3)
        return np.stack([self.cx + self.focal * view[:, 0] / z, self.cy - self.focal * view[:, 1] / z], axis=1)

    def project(self, points):
        view = self.to_view(points)
        return self.screen(view), view[:, 2]


NEAR = 0.4


def draw_line(layer, camera, a, b, colour, alpha, thickness=1, fade=60.0):
    """Anti-aliased 3D line, clipped at the near plane and dimmed with distance."""
    view = camera.to_view(np.stack([a, b]))
    za, zb = view[:, 2]
    if za < NEAR and zb < NEAR:
        return
    if za < NEAR or zb < NEAR:
        t = (NEAR - za) / (zb - za)
        cut = view[0] + (view[1] - view[0]) * t
        view[0 if za < NEAR else 1] = cut
    depth = view[:, 2].mean()
    strength = alpha * clamp(1 - depth / fade)
    if strength <= 0.01:
        return
    p = camera.screen(view)
    if np.abs(p).max() > 20000:
        return
    shade = tuple(c * strength for c in colour)
    cv2.line(layer, (int(p[0][0] * 16), int(p[0][1] * 16)), (int(p[1][0] * 16), int(p[1][1] * 16)),
             shade, max(1, round(thickness * camera.scale)), cv2.LINE_AA, 4)


def draw_dots(layer, camera, points, colours, alphas, size=0.03, fade=55.0):
    screen, depth = camera.project(points)
    for (x, y), z, colour, alpha in zip(screen, depth, colours, alphas):
        if z < NEAR or not (-20 < x < camera.width + 20 and -20 < y < camera.height + 20):
            continue
        strength = alpha * clamp(1 - z / fade)
        if strength <= 0.02:
            continue
        radius = clamp(size * camera.focal / z, 0.5 * camera.scale, 7 * camera.scale)
        cv2.circle(layer, (int(x * 16), int(y * 16)), int(radius * 16),
                   tuple(c * strength for c in colour), -1, cv2.LINE_AA, 4)


# ── Card textures ────────────────────────────────────────────────────────────

FONT_PATH = None


@lru_cache(maxsize=None)
def font(size, weight=400):
    size *= TEXTURE_SCALE
    candidates = [FONT_PATH] if FONT_PATH else []
    candidates += [
        "C:/Windows/Fonts/segoeuib.ttf" if weight >= 600 else "C:/Windows/Fonts/segoeui.ttf",
        "DejaVuSans-Bold.ttf" if weight >= 600 else "DejaVuSans.ttf",
    ]
    for path in candidates:
        try:
            face = ImageFont.truetype(path, size)
        except OSError:
            continue
        try:
            face.set_variation_by_axes([weight])
        except Exception:
            pass  # not a variable font
        return face
    return ImageFont.load_default(size)


def rgba(colour, alpha=255):
    return (*colour, alpha)


PANEL = (34, 24, 20)


def tint(colour, amount):
    """A colour washed over the panel. Pillow replaces pixels rather than blending them,
    so a translucent fill would punch a see-through hole in the card."""
    return tuple(int(p + (c - p) * amount / 255) for c, p in zip(colour, PANEL)) + (244,)


def wrap(draw, text, face, width):
    lines, line = [], ""
    for word in text.split(" "):
        trial = f"{line} {word}".strip()
        if draw.textlength(trial, font=face) > width and line:
            lines.append(line)
            line = word
        else:
            line = trial
    return lines + [line]


class ScaledDraw:
    """ImageDraw that takes layout coordinates and paints them at TEXTURE_SCALE."""

    def __init__(self, image):
        self.draw = ImageDraw.Draw(image)

    @staticmethod
    def _scaled(xy):
        if isinstance(xy[0], (tuple, list)):
            return [tuple(v * TEXTURE_SCALE for v in point) for point in xy]
        return tuple(v * TEXTURE_SCALE for v in xy)

    def _options(self, options):
        if "width" in options:
            options["width"] = options["width"] * TEXTURE_SCALE
        return options

    def rounded_rectangle(self, xy, radius, **options):
        self.draw.rounded_rectangle(self._scaled(xy), radius * TEXTURE_SCALE, **self._options(options))

    def rectangle(self, xy, **options):
        self.draw.rectangle(self._scaled(xy), **self._options(options))

    def ellipse(self, xy, **options):
        self.draw.ellipse(self._scaled(xy), **self._options(options))

    def arc(self, xy, start, end, **options):
        self.draw.arc(self._scaled(xy), start, end, **self._options(options))

    def line(self, xy, **options):
        self.draw.line(self._scaled(xy), **self._options(options))

    def text(self, xy, text, **options):
        self.draw.text(self._scaled(xy), text, **options)

    def textlength(self, text, font):
        return self.draw.textlength(text, font=font) / TEXTURE_SCALE


def panel(width, height, border, border_width=4):
    image = Image.new("RGBA", (width * TEXTURE_SCALE, height * TEXTURE_SCALE), (0, 0, 0, 0))
    draw = ScaledDraw(image)
    draw.rounded_rectangle((3, 3, width - 4, height - 4), 46, fill=(*PANEL, 244), outline=border, width=border_width)
    draw.rounded_rectangle((14, 14, width - 15, 24), 5, fill=tint((255, 255, 255), 10))
    return image, draw


def draw_icon(draw, kind, x, y, s, colour):
    c, w = rgba(colour), max(4, s // 14)
    if kind == "link":
        draw.rounded_rectangle((x, y + s * 0.34, x + s * 0.6, y + s * 0.66), s * 0.16, outline=c, width=w)
        draw.rounded_rectangle((x + s * 0.4, y + s * 0.34, x + s, y + s * 0.66), s * 0.16, outline=c, width=w)
    elif kind == "chip":
        draw.rounded_rectangle((x + s * 0.18, y + s * 0.18, x + s * 0.82, y + s * 0.82), s * 0.1, outline=c, width=w)
        draw.rounded_rectangle((x + s * 0.37, y + s * 0.37, x + s * 0.63, y + s * 0.63), s * 0.04, fill=c)
        for k in (0.35, 0.5, 0.65):
            draw.line((x + s * k, y, x + s * k, y + s * 0.18), fill=c, width=w)
            draw.line((x + s * k, y + s * 0.82, x + s * k, y + s), fill=c, width=w)
            draw.line((x, y + s * k, x + s * 0.18, y + s * k), fill=c, width=w)
            draw.line((x + s * 0.82, y + s * k, x + s, y + s * k), fill=c, width=w)
    elif kind == "table":
        draw.rounded_rectangle((x + s * 0.06, y + s * 0.12, x + s * 0.94, y + s * 0.88), s * 0.08, outline=c, width=w)
        for k in (0.37, 0.62):
            draw.line((x + s * 0.06, y + s * k, x + s * 0.94, y + s * k), fill=c, width=w)
        draw.line((x + s * 0.38, y + s * 0.37, x + s * 0.38, y + s * 0.88), fill=c, width=w)
    elif kind == "mail":
        draw.rounded_rectangle((x + s * 0.04, y + s * 0.18, x + s * 0.96, y + s * 0.82), s * 0.08, outline=c, width=w)
        draw.line((x + s * 0.08, y + s * 0.24, x + s * 0.5, y + s * 0.56, x + s * 0.92, y + s * 0.24), fill=c, width=w, joint="curve")
    else:
        draw.rounded_rectangle((x + s * 0.06, y + s * 0.12, x + s * 0.94, y + s * 0.72), s * 0.18, outline=c, width=w)
        draw.line((x + s * 0.28, y + s * 0.72, x + s * 0.22, y + s * 0.94, x + s * 0.5, y + s * 0.72), fill=c, width=w, joint="curve")
        for k in (0.34, 0.5, 0.66):
            draw.ellipse((x + s * k - w, y + s * 0.42 - w, x + s * k + w, y + s * 0.42 + w), fill=c)


def draw_logo(draw, x, y, size):
    """The AutoFlow mark in its light form, as in components/Logo.jsx."""
    k = size / 48

    def dot(cx, cy, r, colour):
        draw.ellipse((x + (cx - r) * k, y + (cy - r) * k, x + (cx + r) * k, y + (cy + r) * k), fill=rgba(colour))

    draw.rounded_rectangle((x, y, x + size, y + size), 13 * k, fill=rgba(CREAM))
    for step in range(121):
        t = step / 120
        u = 1 - t
        px = u ** 3 * 14 + 3 * u * u * t * 27 + 3 * u * t * t * 21 + t ** 3 * 34
        py = u ** 3 * 34 + 3 * u * u * t * 34 + 3 * u * t * t * 14 + t ** 3 * 14
        dot(px, py, 2.3, PANEL)
    dot(13.5, 34, 5.4, PANEL)
    dot(34.5, 14, 5.4, CORAL)


@lru_cache(maxsize=None)
def node_texture(index, state):
    _, title, app, icon, colour, *_ = NODES[index]
    border = {"waiting": tint((120, 100, 88), 200), "running": rgba(CORAL), "done": rgba(TEAL)}[state]
    image, draw = panel(780, 510, border, 8 if state != "waiting" else 4)
    draw.rounded_rectangle((56, 60, 206, 210), 38, fill=tint(colour, 46))
    draw_icon(draw, icon, 86, 90, 90, colour)
    size = 70
    while draw.textlength(title, font=font(size, 700)) > 668:
        size -= 2
    draw.text((56, 262), title, font=font(size, 700), fill=rgba(CREAM))
    draw.text((56, 356), app, font=font(44), fill=rgba(MUTED))
    label, tone = {"waiting": ("Waiting", MUTED), "running": ("Running", CORAL), "done": ("Done", TEAL)}[state]
    face = font(36, 700)
    text_width = draw.textlength(label, font=face)
    right = 724
    draw.rounded_rectangle((right - text_width - 92, 100, right, 170), 35, fill=tint(tone, 40))
    if state == "done":
        draw.line((right - text_width - 66, 136, right - text_width - 54, 148, right - text_width - 32, 122),
                  fill=rgba(tone), width=8, joint="curve")
    else:
        draw.ellipse((right - text_width - 62, 125, right - text_width - 42, 145), fill=rgba(tone))
    draw.text((right - 26 - text_width, 112), label, font=face, fill=rgba(tone))
    return np.asarray(image)


@lru_cache(maxsize=12)
def prompt_texture(characters, cursor):
    image, draw = panel(1500, 520, tint(CORAL, 190), 5)
    draw_icon(draw, "chat", 66, 58, 62, CORAL)
    draw.text((152, 62), "Describe your workflow", font=font(46, 700), fill=rgba(CORAL))
    face = font(62, 500)
    full_lines = wrap(draw, PROMPT, face, 1360)
    if characters == 0:
        draw.text((100, 168), "What do you want to automate?", font=face, fill=tint(MUTED, 150))
    shown = 0
    for row, line in enumerate(full_lines):
        part = line[: max(0, characters - shown)]
        draw.text((70, 168 + row * 92), part, font=face, fill=rgba(CREAM))
        if cursor and shown <= characters <= shown + len(line):
            x = 74 + draw.textlength(part, font=face)
            draw.rectangle((x, 178 + row * 92, x + 7, 244 + row * 92), fill=rgba(CORAL))
        shown += len(line) + 1
    return np.asarray(image)


@lru_cache(maxsize=12)
def result_texture(kind, value=0):
    image, draw = panel(1020, 540, tint(CREAM, 90), 4)

    def label(text, colour=MUTED):
        draw.text((58, 50), text.upper(), font=font(36, 700), fill=rgba(colour))

    if kind == "lead":
        label("Webhook received", TEAL)
        for row, (key, text) in enumerate([
            ("name", "Priya Sharma"), ("company", "Northwind Labs"), ("team", "40 people"),
            ("message", "Automate onboarding"),
        ]):
            y = 142 + row * 88
            draw.text((58, y), key, font=font(44), fill=rgba(MUTED))
            draw.text((322, y), text, font=font(50, 600), fill=rgba(CREAM))
    elif kind == "score":
        label("AI result", CORAL)
        score = value
        draw.ellipse((66, 150, 366, 450), outline=tint((255, 255, 255), 28), width=30)
        draw.arc((66, 150, 366, 450), -90, -90 + 3.6 * score, fill=rgba(TEAL), width=30)
        face = font(118, 700)
        text = str(score)
        draw.text((216 - draw.textlength(text, font=face) / 2, 226), text, font=face, fill=rgba(CREAM))
        done = score >= 87
        draw.text((430, 178), "Qualified" if done else "Scoring…", font=font(72, 700), fill=rgba(TEAL if done else CREAM))
        for row, line in enumerate(["Clear need, good size", "and a near-term timeline."] if done else ["Reading the message"]):
            draw.text((432, 292 + row * 62), line, font=font(44), fill=rgba(MUTED))
    elif kind == "sheet":
        label("New row in Leads", TEAL)
        for row, (key, text) in enumerate([("Name", "Priya Sharma"), ("Company", "Northwind Labs"),
                                           ("Score", "87"), ("Status", "Qualified")]):
            y = 130 + row * 92
            draw.rectangle((54, y, 966, y + 90), outline=tint((255, 255, 255), 34), width=2)
            draw.rectangle((56, y + 2, 360, y + 88), fill=tint(TEAL, 34))
            draw.text((86, y + 16), key, font=font(44, 600), fill=rgba(MUTED))
            draw.text((396, y + 14), text, font=font(48, 600), fill=rgba(CREAM))
    elif kind == "email":
        label("Email to sales", OCHRE)
        draw.text((58, 140), "New Qualified Lead", font=font(72, 700), fill=rgba(CREAM))
        draw.line((58, 258, 962, 258), fill=tint((255, 255, 255), 40), width=3)
        for row, line in enumerate(["Priya Sharma from Northwind Labs", "scored 87 and wants to automate",
                                    "onboarding this quarter."]):
            draw.text((58, 288 + row * 68), line, font=font(48), fill=rgba(MUTED))
    else:
        label("Posted to Discord", BLURPLE)
        draw_logo(draw, 58, 160, 150)
        draw.text((244, 170), "AutoFlow Bot", font=font(60, 700), fill=rgba(CREAM))
        for row, line in enumerate(["New lead processed", "and logged."]):
            draw.text((244, 262 + row * 68), line, font=font(50), fill=rgba(MUTED))
    return np.asarray(image)


# ── Compositing ──────────────────────────────────────────────────────────────

def card_corners(centre, width, height, yaw, offset=0.0):
    """Top-left, top-right, bottom-right, bottom-left. `offset` moves along the facing axis."""
    right = vec(math.cos(yaw), 0, math.sin(yaw))
    normal = vec(-math.sin(yaw), 0, math.cos(yaw))
    up = vec(0, 1, 0)
    c = centre + normal * offset
    return np.stack([c - right * width / 2 + up * height / 2, c + right * width / 2 + up * height / 2,
                     c + right * width / 2 - up * height / 2, c - right * width / 2 - up * height / 2])


def composite_texture(canvas, texture, quad, alpha=1.0, shade=1.0):
    """Perspective-warps an RGBA texture onto a screen quad and blends it over the canvas."""
    height, width = canvas.shape[:2]
    x0, y0 = np.floor(quad.min(axis=0)).astype(int)
    x1, y1 = np.ceil(quad.max(axis=0)).astype(int)
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, width), min(y1, height)
    if x1 - x0 < 2 or y1 - y0 < 2 or alpha <= 0.01:
        return
    # Shrink large textures first, otherwise small distant cards shimmer
    on_screen = max(np.linalg.norm(quad[1] - quad[0]), np.linalg.norm(quad[2] - quad[3]), 8)
    scale = min(1.0, on_screen * 1.25 / texture.shape[1])
    if scale < 0.98:
        texture = cv2.resize(texture, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    th, tw = texture.shape[:2]
    source = np.float32([[0, 0], [tw, 0], [tw, th], [0, th]])
    matrix = cv2.getPerspectiveTransform(source, np.float32(quad - [x0, y0]))
    premultiplied = texture.astype(np.float32)
    premultiplied[..., :3] *= premultiplied[..., 3:] / 255.0
    warped = cv2.warpPerspective(premultiplied, matrix, (x1 - x0, y1 - y0), flags=cv2.INTER_CUBIC)
    np.clip(warped, 0, 255, out=warped)
    region = canvas[y0:y1, x0:x1]
    cover = warped[..., 3:] / 255.0 * alpha
    region *= 1 - cover
    region += warped[..., :3] * (alpha * shade)


def draw_wireframe(layer, camera, centre, width, height, yaw, spread, alpha, flicker):
    """Stacked outlines that collapse into the card as `spread` goes to zero."""
    slices = 5
    frames = []
    for k in range(slices):
        offset = (k - (slices - 1) / 2) * 0.55 * spread
        grow = 1 + 0.06 * math.sin(k * 2.1 + flicker) * spread
        frames.append(card_corners(centre, width * grow, height * grow, yaw, offset))
    for k, corners in enumerate(frames):
        strength = alpha * (0.95 if k in (0, slices - 1) else 0.45)
        for a in range(4):
            draw_line(layer, camera, corners[a], corners[(a + 1) % 4], WIRE, strength)
        inner = corners[0] + (corners[3] - corners[0]) * 0.62
        inner_end = corners[1] + (corners[2] - corners[1]) * 0.62
        draw_line(layer, camera, inner, inner_end, WIRE, strength * 0.5)
    for a in range(4):
        draw_line(layer, camera, frames[0][a], frames[-1][a], WIRE, alpha * 0.8)
    draw_dots(layer, camera, np.concatenate(frames), [CREAM] * (slices * 4), [alpha] * (slices * 4), 0.025)


def connection_points(i, count=70):
    a, b = NODES[i][5], NODES[i + 1][5]
    s = np.linspace(0, 1, count)[:, None]
    start = a + vec(NODE_W * 0.5, -0.15, 0)
    end = b - vec(NODE_W * 0.5, 0.15, 0)
    ease = s * s * (3 - 2 * s)
    points = start + (end - start) * s
    points[:, 2] = start[2] + (end[2] - start[2]) * ease[:, 0]
    points[:, 1] += np.sin(np.pi * s[:, 0]) * 0.35
    return points


# When the camera is close on each node, the others dim so the eye goes to the right place
FOCUS = [(0.45, 0.555), (0.567, 0.672), (0.69, 0.745), (0.755, 0.808), (0.815, 0.885)]


def focus_shade(u, i):
    closeup = smooth(ramp(u, 0.43, 0.47)) * (1 - smooth(ramp(u, 0.87, 0.91)))
    weight = window(u, FOCUS[i][0] - 0.015, FOCUS[i][1] + 0.015, 0.03)
    return 1 - 0.42 * closeup * (1 - weight)


def draw_ring(layer, camera, centre, radius, colour, alpha, thickness=1, start=0.0, sweep=1.0, segments=64):
    angles = start + np.linspace(0, math.tau * sweep, max(2, int(segments * sweep) + 1))
    points = centre + np.stack([np.cos(angles) * radius, np.zeros_like(angles), np.sin(angles) * radius], axis=1)
    for a, b in zip(points[:-1], points[1:]):
        draw_line(layer, camera, a, b, colour, alpha, thickness)


def floor_effects(layer, camera, u):
    """Landing pads under the nodes, completion shockwaves and the build scan line."""
    scan = ramp(u, 0.258, 0.43)
    if 0 < scan < 1:
        x = -13 + 28 * scan
        for k, strength in enumerate((1.0, 0.45, 0.2)):
            draw_line(layer, camera, vec(x - k * 0.35, 0.03, -9), vec(x - k * 0.35, 0.03, 11),
                      CORAL, strength * math.sin(math.pi * scan), 3 - k)

    for i, node in enumerate(NODES):
        appear = smooth(ramp(u, wire_start(i), wire_start(i) + 0.04))
        if appear <= 0:
            continue
        centre = vec(node[5][0], 0.02, node[5][2])
        run_start, run_end = node[7]
        if u >= run_end:
            draw_ring(layer, camera, centre, 1.5, TEAL, 0.75, 2)
            draw_ring(layer, camera, centre, 1.15, TEAL, 0.3)
        elif u >= run_start:
            draw_ring(layer, camera, centre, 1.5, CORAL, 1.0, 3)
            for k in range(3):
                draw_ring(layer, camera, centre, 1.85, CORAL, 0.8, 2, u * 70 + k * math.tau / 3, 0.18)
            for k in range(46):
                angle = k * 2.399
                height = (u * 22 + k * 0.137) % 1.0
                spark = centre + vec(math.cos(angle) * 1.5, height * 2.6, math.sin(angle) * 1.5)
                draw_dots(layer, camera, spark[None, :], [CORAL], [(1 - height) * 0.9], 0.026)
        else:
            draw_ring(layer, camera, centre, 1.5, (150, 112, 94), 0.5 * appear)

        # A ripple when the step completes, and again for the finale
        for begin, reach in ((run_end, 4.6), (0.884 + i * 0.011, 3.6)):
            wave = ramp(u, begin, begin + 0.05)
            if 0 < wave < 1:
                draw_ring(layer, camera, centre, 1.5 + reach * smooth(wave), TEAL, (1 - wave) * 0.95, 2)


def orbits(back, front, camera, u):
    """Light circling the node that is working, passing in front of it and behind it."""
    for i, node in enumerate(NODES):
        run_start, run_end = node[7]
        strength = window(u, run_start - 0.004, run_end + 0.006, 0.012)
        if strength <= 0.02:
            continue
        centre = node[5]
        # Steep enough that the near side passes above and below the card, not across its text
        for tilt, direction in ((0.7, 1.0), (-0.68, -1.0)):
            angles = np.linspace(0, math.tau, 80)
            ellipse = np.stack([np.cos(angles) * 1.9, np.sin(angles) * tilt * 1.6, np.sin(angles) * 0.95], axis=1) + centre
            for a, b in zip(ellipse[:-1], ellipse[1:]):
                layer = front if (a[2] + b[2]) / 2 < centre[2] - 0.15 else back
                draw_line(layer, camera, a, b, CORAL, 0.28 * strength)
            for k in range(2):
                head = u * 95 * direction + k * math.pi
                for tail in range(14):
                    angle = head - direction * tail * 0.055
                    point = centre + vec(math.cos(angle) * 1.9, math.sin(angle) * tilt * 1.6, math.sin(angle) * 0.95)
                    layer = front if point[2] < centre[2] - 0.15 else back
                    fade = (1 - tail / 14) * strength
                    draw_dots(layer, camera, point[None, :], [(255, 190, 150)], [fade], 0.045 * (1 - tail / 20))


def celebration(layer, camera, u):
    """Sparks rising across the finished workflow."""
    if u < 0.878:
        return
    random = np.random.default_rng(23)
    values = random.uniform(size=(520, 6))
    life = np.clip((u - 0.878 - values[:, 0] * 0.06) / 0.13, 0, 1)
    points = np.stack([
        -10.5 + values[:, 1] * 21 + np.sin(life * 6 + values[:, 4] * 6) * 0.35,
        life * (1.5 + values[:, 2] * 8.5),
        -1.5 + values[:, 3] * 5.5,
    ], axis=1)
    colours = [(TEAL, CORAL, CREAM, OCHRE)[int(v * 4) % 4] for v in values[:, 5]]
    alphas = np.where(life > 0, np.sin(np.pi * np.clip(life * 0.82 + 0.06, 0, 1)), 0)
    draw_dots(layer, camera, points, colours, alphas, 0.032)


def background(camera):
    height, width = camera.height, camera.width
    level = vec(camera.forward[0], 0, camera.forward[2])
    level = level / np.linalg.norm(level)
    horizon = camera.project(camera.position + level * 1e5)[0][0][1]
    y = np.arange(height, dtype=np.float32)
    dawn = camera.dawn

    sky_top = np.float32((13, 9, 9)) + np.float32((30, 20, 26)) * dawn
    glow = np.float32((60, 30, 20)) + np.float32((185, 100, 40)) * dawn
    nearness = np.exp(-np.maximum(horizon - y, 0) / (height * (0.14 + 0.26 * dawn)))
    sky = sky_top + (glow - sky_top) * (nearness * (0.25 + 0.75 * dawn))[:, None]
    below = np.maximum(y - horizon, 0)
    floor = np.float32((11, 8, 7)) + (glow * 0.32 * dawn) * np.exp(-below / (height * 0.05))[:, None]
    blend = np.clip((y - horizon + 1.5) / 3, 0, 1)[:, None]
    column = sky * (1 - blend) + floor * blend
    image = np.repeat(column[:, None, :], width, axis=1)

    if dawn > 0.4:
        sun = np.zeros((height // 8, width // 8), np.float32)
        cv2.ellipse(sun, (int(camera.cx / 8), int(horizon / 8)), (width // 40, height // 90), 0, 180, 360, 1.0, -1)
        sun = cv2.GaussianBlur(sun, (0, 0), height / 90)
        sun = cv2.resize(sun, (width, height))
        image += sun[..., None] * np.float32((255, 150, 70)) * (dawn - 0.4) * 1.5
    return image


@lru_cache(maxsize=1)
def particle_field():
    random = np.random.default_rng(7)
    points = random.uniform((-34, 0.1, -22), (34, 17, 34), size=(1500, 3))
    return points, random.uniform(0, 6.28, 1500), random.uniform(0.25, 1.0, 1500)


def build_stream(layer, camera, u):
    """Sparks that leave the prompt card and settle where each node will appear."""
    random = np.random.default_rng(11)
    for i, node in enumerate(NODES):
        start_u = wire_start(i) - 0.045
        progress = ramp(u, start_u, start_u + 0.085)
        if progress <= 0 or progress >= 1:
            random.uniform(size=(220, 9))
            continue
        values = random.uniform(size=(220, 9))
        source = PROMPT_CENTRE + (values[:, 0:3] - 0.5) * vec(5.6, 1.9, 0.4)
        goal = node[5] + (values[:, 3:6] - 0.5) * vec(NODE_W, NODE_H, 1.2)
        local = np.clip(progress * 1.5 - values[:, 6] * 0.5, 0, 1)[:, None]
        eased = local * local * (3 - 2 * local)
        points = source + (goal - source) * eased
        swirl = np.sin(np.pi * eased[:, 0])
        points[:, 1] += swirl * (values[:, 7] * 2.4)
        points[:, 2] += swirl * (values[:, 8] - 0.5) * 3.0
        colours = [CREAM if v > 0.35 else CORAL for v in values[:, 7]]
        alphas = np.sin(np.pi * np.clip(local[:, 0], 0.02, 0.98)) * 0.95
        draw_dots(layer, camera, points, colours, alphas, 0.028)


def bloom(light, camera):
    height, width = light.shape[:2]
    small = cv2.resize(light, (width // 4, height // 4), interpolation=cv2.INTER_AREA).astype(np.float32)
    s = camera.scale
    glow = cv2.GaussianBlur(small, (0, 0), 1.6 * s) * 0.8 + cv2.GaussianBlur(small, (0, 0), 7 * s) * 0.7
    return cv2.resize(glow, (width, height))


def render(mode, u):
    out_width, out_height = SIZES[mode]
    width, height = int(out_width * SUPERSAMPLE), int(out_height * SUPERSAMPLE)
    camera = Camera(mode, u, width, height)
    canvas = background(camera)
    back = np.zeros((height, width, 3), np.uint8)   # light behind the cards
    front = np.zeros((height, width, 3), np.uint8)  # light in front of them

    # Floor grid, revealed outwards as the sky darkens
    grid_alpha = 0.10 + 0.30 * smooth(ramp(u, 0.16, 0.34))
    for x in range(-34, 35, 2):
        for z in range(-24, 34, 4):
            draw_line(back, camera, vec(x, 0, z), vec(x, 0, z + 4), (150, 112, 94), grid_alpha, 1, 52)
    for z in range(-24, 35, 2):
        for x in range(-34, 34, 4):
            draw_line(back, camera, vec(x, 0, z), vec(x + 4, 0, z), (150, 112, 94), grid_alpha, 1, 52)

    points, phase, brightness = particle_field()
    drift = points + np.stack([np.sin(phase + u * 5) * 0.4, (u * 3 + phase * 0.1) % 1.0, np.cos(phase) * 0.2], axis=1)
    sparkle = brightness * (0.55 + 0.45 * np.sin(phase + u * 40)) * (0.35 + 0.65 * (1 - camera.dawn))
    draw_dots(back, camera, drift, [CREAM] * len(drift), sparkle * 0.75, 0.016)

    floor_effects(back, camera, u)
    orbits(back, front, camera, u)

    # Connections, with the data pulse travelling along them
    for i, (flow_start, flow_end) in enumerate(FLOWS):
        built = smooth(ramp(u, wire_start(i + 1) + 0.03, wire_start(i + 1) + 0.065))
        if built <= 0:
            continue
        line = connection_points(i)
        flow = ramp(u, flow_start, flow_end)
        drawn = int(built * (len(line) - 1))
        lit = int(flow * (len(line) - 1))
        for k in range(drawn):
            colour, alpha, thick = (TEAL, 1.0, 3) if k < lit else ((170, 136, 118), 0.7, 2)
            draw_line(back, camera, line[k], line[k + 1], colour, alpha, thick, 70)
        if flow >= 1:
            # Data keeps moving along finished connections
            for k in range(4):
                s = (u * 11 + k / 4 + i * 0.13) % 1.0
                at = int(s * (len(line) - 5))
                draw_dots(back, camera, line[at:at + 5], [(190, 255, 232)] * 5, np.linspace(0.15, 0.95, 5), 0.05)
        if 0 < flow < 1:
            trail = line[max(0, lit - 14): lit + 1]
            draw_dots(back, camera, trail, [CORAL] * len(trail), np.linspace(0.1, 1, len(trail)), 0.085)
            draw_dots(back, camera, line[lit:lit + 1], [(255, 226, 200)], [1.0], 0.13)

    # The first lead flying in to the webhook
    arrive = ramp(u, 0.438, 0.47)
    if 0 < arrive < 1:
        start, end = vec(-15.0, 4.2, -3.0), NODES[0][5] - vec(NODE_W * 0.5, 0, 0)
        s = np.clip(arrive - np.linspace(0.22, 0, 26), 0, 1)[:, None]
        comet = start + (end - start) * s
        comet[:, 1] += np.sin(np.pi * s[:, 0]) * 1.2
        draw_dots(back, camera, comet, [CORAL] * len(comet), np.linspace(0.05, 1, len(comet)), 0.11)

    canvas += back
    canvas += bloom(back, camera)    # before the cards, so their faces stay clean

    # Cards, furthest first
    cards = []
    for i, node in enumerate(NODES):
        appear = smooth(ramp(u, wire_start(i), wire_start(i) + 0.03))
        if appear <= 0:
            continue
        run_start, run_end = node[7]
        state = "done" if u >= run_end else "running" if u >= run_start else "waiting"
        lift = math.sin(u * 26 + i * 1.7) * 0.05
        # Each card swings round into place as it turns solid
        swing = (1 - solidity(u, i)) * 1.15
        cards.append(dict(centre=node[5] + vec(0, lift, 0), w=NODE_W, h=NODE_H, yaw=node[6] + swing, index=i,
                          shade=focus_shade(u, i),
                          texture=node_texture(i, state), alpha=solidity(u, i), state=state,
                          wire=appear * (1 - solidity(u, i)), spread=1 - solidity(u, i)))

    prompt_alpha = 1 - smooth(ramp(u, 0.245, 0.285))
    if prompt_alpha > 0.01:
        typed = int(round(len(PROMPT) * ramp(u, 0.075, 0.215)))
        cards.append(dict(centre=PROMPT_CENTRE + vec(0, math.sin(u * 30) * 0.07, 0), w=5.6, h=5.6 * 520 / 1500,
                          yaw=0.0, texture=prompt_texture(typed, int(u * 90) % 2 == 0 or 0.075 < u < 0.215),
                          alpha=prompt_alpha, state="prompt", wire=(1 - prompt_alpha) * prompt_alpha * 3,
                          spread=1 - prompt_alpha))

    for kind, node_index, start, end in (("lead", 0, 0.468, 0.552), ("score", 1, 0.578, 0.668),
                                         ("sheet", 2, 0.696, 0.748), ("email", 3, 0.762, 0.812),
                                         ("discord", 4, 0.824, 0.884)):
        show = window(u, start, end)
        if show <= 0.01:
            continue
        value = int(round(87 * smooth(ramp(u, 0.58, 0.635)))) if kind == "score" else 0
        node = NODES[node_index]
        size = 0.86 + 0.14 * show
        # Nearer the camera than the node, so it reads clearly above it
        centre = node[5] + vec(0, 2.2 - (1 - show) * 0.35, -0.5)
        leaving = smooth(ramp(u, end - 0.018, end))
        arriving = 1 - smooth(ramp(u, start, start + 0.022))
        cards.append(dict(centre=centre, w=3.5 * size, h=3.5 * 540 / 1020 * size,
                          yaw=node[6] * 0.5 + arriving * 0.75 - leaving * 0.5,
                          texture=result_texture(kind, value), alpha=show, state="result", wire=0, spread=0))

    reflections = np.zeros_like(canvas)
    for card in cards:
        corners = card_corners(card["centre"], card["w"], card["h"], card["yaw"])
        mirrored = corners * vec(1, -1, 1)
        screen, depth = camera.project(mirrored)
        if depth.min() > NEAR and card["state"] != "result":
            composite_texture(reflections, card["texture"], screen, card["alpha"])
    canvas += cv2.GaussianBlur(reflections, (0, 0), 6 * camera.scale) * 0.17

    def distance(card):
        return float((card["centre"] - camera.position) @ camera.forward)

    for card in sorted(cards, key=distance, reverse=True):
        centre, w, h, yaw = card["centre"], card["w"], card["h"], card["yaw"]
        corners = card_corners(centre, w, h, yaw)
        screen, depth = camera.project(corners)
        if depth.min() <= NEAR:
            continue
        if card["state"] in ("running", "done"):
            halo = np.zeros((height // 4, width // 4, 3), np.float32)
            tone = CORAL if card["state"] == "running" else TEAL
            cv2.fillConvexPoly(halo, np.int32(screen / 4), tone, cv2.LINE_AA)
            halo = cv2.GaussianBlur(halo, (0, 0), (7 if card["state"] == "running" else 4.5) * camera.scale)
            pulse = 0.85 + 0.25 * math.sin(u * 260) if card["state"] == "running" else 0.4
            canvas += cv2.resize(halo, (width, height)) * (pulse * card.get("shade", 1.0))
        if card["alpha"] > 0.01 and "index" in card:
            # Side faces give the card some thickness
            back_screen, _ = camera.project(card_corners(centre, w * 0.985, h * 0.975, yaw, 0.2))
            side = canvas.copy()
            for a in range(4):
                quad = np.int32([screen[a], screen[(a + 1) % 4], back_screen[(a + 1) % 4], back_screen[a]])
                edge = np.float32((66, 46, 38) if a != 0 else (104, 76, 62)) * card.get("shade", 1.0)
                cv2.fillConvexPoly(side, quad, tuple(float(c) for c in edge), cv2.LINE_AA)
            canvas = canvas + (side - canvas) * card["alpha"]
        composite_texture(canvas, card["texture"], screen, card["alpha"], card.get("shade", 1.0))
        if card["wire"] > 0.01:
            wire = np.zeros_like(front)
            draw_wireframe(wire, camera, centre, w, h, yaw, card["spread"], min(1.0, card["wire"] * 1.25), u * 60)
            front = cv2.max(front, wire)

    build_stream(front, camera, u)
    celebration(front, camera, u)
    canvas += front
    canvas += bloom(front, camera) * 0.8

    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    radius = ((xx / width - 0.5) ** 2 + (yy / height - 0.5) ** 2) * 2
    canvas *= (1 - 0.42 * np.clip(radius - 0.12, 0, 1))[..., None]
    np.clip(canvas, 0, 255, out=canvas)
    canvas = cv2.resize(canvas, (out_width, out_height), interpolation=cv2.INTER_AREA)
    # Fine noise hides the banding that smooth dark gradients otherwise show
    canvas += np.random.default_rng(5).uniform(-0.6, 0.6, (out_height, out_width, 1)).astype(np.float32)
    return np.clip(canvas + 0.5, 0, 255).astype(np.uint8)


# ── Command line ─────────────────────────────────────────────────────────────

def _initialise(font_path):
    global FONT_PATH
    FONT_PATH = font_path
    cv2.setNumThreads(1)


def _write_frame(job):
    mode, index, path = job
    Image.fromarray(render(mode, index / (FRAME_COUNT - 1))).save(path, "WEBP", quality=QUALITY, method=4)
    return os.path.getsize(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--font", help="TTF file to use for card text")
    parser.add_argument("--out", default=OUTPUT)
    parser.add_argument("--modes", nargs="+", default=list(SIZES), choices=list(SIZES))
    parser.add_argument("--stills", nargs="+", type=float, help="render only these moments (0 to 1) as PNG")
    parser.add_argument("--preview", help="also encode the desktop frames to this MP4 with ffmpeg")
    args = parser.parse_args()
    _initialise(args.font)

    if args.stills:
        os.makedirs(args.out, exist_ok=True)
        for mode in args.modes:
            for u in args.stills:
                Image.fromarray(render(mode, u)).save(os.path.join(args.out, f"{mode}_{u:.3f}.png"))
        return

    for mode in args.modes:
        folder = os.path.join(args.out, mode)
        os.makedirs(folder, exist_ok=True)
        jobs = [(mode, i, os.path.join(folder, f"{i:03d}.webp")) for i in range(FRAME_COUNT)]
        # Each worker holds several large buffers, so memory limits their number
        workers = min(6, os.cpu_count() or 1)
        with ProcessPoolExecutor(workers, initializer=_initialise, initargs=(args.font,)) as pool:
            sizes = list(pool.map(_write_frame, jobs, chunksize=4))
        print(f"{mode}: {len(sizes)} frames, {sum(sizes) / 1e6:.1f} MB")

    if args.preview:
        if not shutil.which("ffmpeg"):
            raise SystemExit("ffmpeg is needed for --preview")
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24",
             "-i", os.path.join(args.out, "desktop", "%03d.webp"),
             "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-movflags", "+faststart", args.preview],
            check=True,
        )
        print(f"preview: {args.preview}")


if __name__ == "__main__":
    main()
