"""Draws the LastCut two-colour lino print design (a bird on a branch) as flat shapes.

Stand-in for a generated image: the image service was out of quota for round 1, so the
design is drawn here as bold vector shapes in the same three flat colours. art_to_masks.py
turns this PNG (or any three-colour replacement saved at the same path) into the masks.

Units: art cm, 20 x 15, x right, y down (top left origin). Output: 2000 x 1500 PNG.
"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

W_CM, H_CM = 20.0, 15.0
SS = 4  # supersampling for clean edges
PX_PER_CM = 100
OUT_W, OUT_H = int(W_CM * PX_PER_CM), int(H_CM * PX_PER_CM)

VIOLET = (154, 92, 255)
ORANGE = (255, 138, 30)
PAPER = (20, 20, 32)


def P(x, y):
    s = PX_PER_CM * SS
    return (x * s, y * s)


def circle(d, cx, cy, r, fill):
    a = P(cx - r, cy - r)
    b = P(cx + r, cy + r)
    d.ellipse([a, b], fill=fill)


def poly(d, pts, fill):
    d.polygon([P(x, y) for x, y in pts], fill=fill)


def ellipse_pts(cx, cy, rx, ry, rot_deg, n=96):
    a = math.radians(rot_deg)
    c, s = math.cos(a), math.sin(a)
    out = []
    for k in range(n):
        t = 2 * math.pi * k / n
        ex, ey = rx * math.cos(t), ry * math.sin(t)
        out.append((cx + ex * c - ey * s, cy + ex * s + ey * c))
    return out


def bezier(p0, p1, p2, p3, n=80):
    out = []
    for k in range(n + 1):
        t = k / n
        u = 1 - t
        x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0]
        y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
        out.append((x, y))
    return out


def thick_curve(d, pts, w0, w1, fill):
    """Variable-width stroke with round caps along a polyline."""
    n = len(pts)
    left, right = [], []
    for k in range(n):
        a = pts[max(0, k - 1)]
        b = pts[min(n - 1, k + 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / ln, tx / ln
        w = (w0 + (w1 - w0) * k / (n - 1)) / 2
        left.append((pts[k][0] + nx * w, pts[k][1] + ny * w))
        right.append((pts[k][0] - nx * w, pts[k][1] - ny * w))
    poly(d, left + right[::-1], fill)
    circle(d, pts[0][0], pts[0][1], w0 / 2, fill)
    circle(d, pts[-1][0], pts[-1][1], w1 / 2, fill)


def leaf(d, base, tip, width, fill, n=60):
    """Almond leaf from base to tip."""
    bx, by = base
    tx, ty = tip
    dx, dy = tx - bx, ty - by
    ln = math.hypot(dx, dy)
    ux, uy = dx / ln, dy / ln
    nx, ny = -uy, ux
    side_a, side_b = [], []
    for k in range(n + 1):
        t = k / n
        half = (width / 2) * math.sin(math.pi * t) ** 0.8
        cx, cy = bx + dx * t, by + dy * t
        side_a.append((cx + nx * half, cy + ny * half))
        side_b.append((cx - nx * half, cy - ny * half))
    poly(d, side_a + side_b[::-1], fill)


def draw() -> Image.Image:
    img = Image.new("RGB", (OUT_W * SS, OUT_H * SS), VIOLET)
    d = ImageDraw.Draw(img)

    # Sun, upper left.
    circle(d, 4.0, 3.85, 2.7, ORANGE)

    # Branch: one thick curve across the lower part, plus a short twig.
    branch = bezier((0.9, 12.6), (6.0, 10.6), (12.5, 11.6), (19.2, 9.3))
    thick_curve(d, branch, 1.7, 1.05, PAPER)
    twig = bezier((14.6, 10.7), (15.6, 11.6), (16.4, 12.3), (17.0, 13.3))
    thick_curve(d, twig, 0.95, 0.75, PAPER)

    # Leaves.
    leaf(d, (3.3, 11.75), (1.4, 9.4), 1.55, PAPER)
    leaf(d, (7.2, 11.15), (6.0, 13.7), 1.5, PAPER)
    leaf(d, (17.0, 13.1), (19.2, 14.1), 1.3, PAPER)

    # Bird (orange): body, head, tail.
    poly(d, ellipse_pts(11.75, 7.8, 3.5, 2.55, -14), ORANGE)
    circle(d, 14.55, 5.55, 1.85, ORANGE)
    top = bezier((9.6, 6.85), (8.6, 7.05), (7.6, 7.25), (6.7, 7.45), 40)
    bottom = bezier((6.6, 8.95), (7.6, 9.2), (8.6, 9.5), (9.8, 9.85), 40)
    poly(d, top + bottom, ORANGE)
    circle(d, 6.75, 8.2, 0.76, ORANGE)

    # Violet wing on the body: a teardrop with its round end at the shoulder and
    # its tip toward the tail. Never carved, so it prints violet over the orange.
    front_c, front_r = (12.55, 7.45), 1.0
    tip = (9.15, 8.05)
    wing = []
    for k in range(0, 61):
        a = math.radians(-100 + 200 * k / 60)  # front half circle, facing right
        wing.append((front_c[0] + front_r * math.cos(a), front_c[1] + front_r * math.sin(a)))
    wing += bezier(wing[-1], (11.4, 8.75), (10.1, 8.55), tip, 30)[1:]
    wing += bezier(tip, (10.2, 7.35), (11.3, 6.35), wing[0], 30)[1:]
    poly(d, wing, VIOLET)

    # Beak and eye (paper: carved in colour 1).
    poly(d, [(16.05, 4.95), (17.95, 5.75), (16.1, 6.55)], PAPER)
    circle(d, 15.0, 5.05, 0.55, PAPER)

    # Feet: two chunky paper pegs down to the branch.
    thick_curve(d, [(11.3, 9.9), (11.45, 10.75)], 0.6, 0.6, PAPER)
    thick_curve(d, [(12.7, 9.65), (12.85, 10.55)], 0.6, 0.6, PAPER)

    return img.resize((OUT_W, OUT_H), Image.LANCZOS)


if __name__ == "__main__":
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("Assets/Textures/gen/LinoArtBirdBranch.png")
    out.parent.mkdir(parents=True, exist_ok=True)
    draw().save(out)
    print(out)
