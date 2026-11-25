"""Draws the LastCut two-colour lino print design (a bird on a branch) as flat shapes.

Stand-in for a generated image: the image service was out of quota, so the design is drawn
here as bold vector shapes in the same three flat colours. art_to_masks.py turns this PNG
(or any three-colour replacement saved at the same path) into the masks.

Round 2 look: a hand-carved lino print. Chunky wedge sun rays, bold almond leaves with an
uncarved midrib, a few gouge flicks carved into the sky, a scalloped wing and bark lines on
the branch. Every outline wobbles a little, the way a hand-cut edge does. Shapes stay big
enough to carve with a mouse, and the beak keeps a clear gap from everything else.

Units: art cm, 16 x 12 (a common lino size), x right, y down (top left origin).
Output: 1600 x 1200 PNG (0.1 mm per pixel).
"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

W_CM, H_CM = 16.0, 12.0
SS = 4  # supersampling for clean edges
PX_PER_CM = 100
OUT_W, OUT_H = int(W_CM * PX_PER_CM), int(H_CM * PX_PER_CM)

VIOLET = (154, 92, 255)
ORANGE = (255, 138, 30)
PAPER = (20, 20, 32)

# Beak tip and the smallest gap it must keep from any other dark shape (cm).
BEAK = [(13.55, 3.85), (15.2, 4.55), (13.6, 5.2)]
BEAK_CLEARANCE_CM = 1.2


def P(x, y):
    s = PX_PER_CM * SS
    return (x * s, y * s)


def wobble(pts, amp=0.035, freq=2.3, seed=0.0, closed=True):
    """Pushes each point along its normal by a smooth, deterministic hand-cut wobble."""
    n = len(pts)
    out = []
    for k in range(n):
        a = pts[(k - 1) % n] if closed else pts[max(0, k - 1)]
        b = pts[(k + 1) % n] if closed else pts[min(n - 1, k + 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / ln, tx / ln
        x, y = pts[k]
        w = amp * (math.sin(freq * x + 1.7 * y + seed) * 0.6 + math.sin(0.7 * freq * y - 1.3 * x + 2.1 * seed) * 0.4)
        out.append((x + nx * w, y + ny * w))
    return out


def poly(d, pts, fill, amp=0.035, seed=0.0):
    pts = wobble(pts, amp=amp, seed=seed) if amp > 0 else pts
    d.polygon([P(x, y) for x, y in pts], fill=fill)


def circle_pts(cx, cy, r, n=120):
    return [(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)]


def ellipse_pts(cx, cy, rx, ry, rot_deg, n=140):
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


def stroke_outline(pts, width_at):
    """Closed outline of a variable-width stroke; width_at(t) gives the width at t in 0..1."""
    n = len(pts)
    left, right = [], []
    for k in range(n):
        a = pts[max(0, k - 1)]
        b = pts[min(n - 1, k + 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / ln, tx / ln
        w = width_at(k / (n - 1)) / 2
        left.append((pts[k][0] + nx * w, pts[k][1] + ny * w))
        right.append((pts[k][0] - nx * w, pts[k][1] - ny * w))
    return left + right[::-1]


def thick_curve(d, pts, w0, w1, fill, seed=0.0):
    """Variable-width stroke with round caps along a polyline."""
    poly(d, stroke_outline(pts, lambda t: w0 + (w1 - w0) * t), fill, seed=seed)
    poly(d, circle_pts(pts[0][0], pts[0][1], w0 / 2, 40), fill, amp=0)
    poly(d, circle_pts(pts[-1][0], pts[-1][1], w1 / 2, 40), fill, amp=0)


def flick(d, pts, width, fill, seed=0.0):
    """A gouge flick: a round head where the gouge went in, tapering to a fine tail."""
    def w(t):
        head = math.sqrt(max(0.0, 1.0 - ((t - 0.16) / 0.16) ** 2)) if t < 0.16 else 1.0
        return width * head * (1.0 - 0.88 * max(0.0, t - 0.16) / 0.84) + 0.015
    poly(d, stroke_outline(pts, w), fill, amp=0.0, seed=seed)


def leaf_pts(base, tip, width, bulge=0.0, n=70):
    """Almond leaf from base to tip; bulge bends the leaf sideways (cm)."""
    bx, by = base
    tx, ty = tip
    dx, dy = tx - bx, ty - by
    ln = math.hypot(dx, dy)
    ux, uy = dx / ln, dy / ln
    nx, ny = -uy, ux
    side_a, side_b = [], []
    for k in range(n + 1):
        t = k / n
        half = (width / 2) * math.sin(math.pi * t) ** 0.75
        bend = bulge * math.sin(math.pi * t)
        cx, cy = bx + dx * t + nx * bend, by + dy * t + ny * bend
        side_a.append((cx + nx * half, cy + ny * half))
        side_b.append((cx - nx * half, cy - ny * half))
    return side_a + side_b[::-1], (bx, by, dx, dy, nx, ny)


def leaf(d, base, tip, width, fill, rib_fill, bulge=0.0, seed=0.0):
    pts, (bx, by, dx, dy, nx, ny) = leaf_pts(base, tip, width, bulge)
    poly(d, pts, fill, seed=seed)
    # Uncarved midrib from the base to two thirds of the way: a lino leaf's signature line.
    rib = []
    for k in range(31):
        t = 0.12 + 0.56 * k / 30
        bend = bulge * math.sin(math.pi * t)
        rib.append((bx + dx * t + nx * bend, by + dy * t + ny * bend))
    poly(d, stroke_outline(rib, lambda t: 0.22 * (1 - 0.55 * t)), rib_fill, amp=0.0)


def bez_at(b, t):
    u = 1 - t
    return (u * u * u * b[0][0] + 3 * u * u * t * b[1][0] + 3 * u * t * t * b[2][0] + t * t * t * b[3][0],
            u * u * u * b[0][1] + 3 * u * u * t * b[1][1] + 3 * u * t * t * b[2][1] + t * t * t * b[3][1])


def bez_tan(b, t):
    u = 1 - t
    return (3 * u * u * (b[1][0] - b[0][0]) + 6 * u * t * (b[2][0] - b[1][0]) + 3 * t * t * (b[3][0] - b[2][0]),
            3 * u * u * (b[1][1] - b[0][1]) + 6 * u * t * (b[2][1] - b[1][1]) + 3 * t * t * (b[3][1] - b[2][1]))


def feather_pts(base, tip, width, n=60):
    """A feather: full width from the base, ending in a round tip."""
    bx, by = base
    dx, dy = tip[0] - bx, tip[1] - by
    ln = math.hypot(dx, dy)
    nx, ny = -dy / ln, dx / ln
    r = width / 2
    a, b = [], []
    for k in range(n + 1):
        t = k / n
        along = t * (ln - r)
        half = r * (0.8 + 0.2 * t)
        a.append((bx + dx / ln * along + nx * half, by + dy / ln * along + ny * half))
        b.append((bx + dx / ln * along - nx * half, by + dy / ln * along - ny * half))
    cap = []
    cx, cy = bx + dx / ln * (ln - r), by + dy / ln * (ln - r)
    base_ang = math.atan2(ny, nx)
    for k in range(1, 20):
        ang = base_ang - math.pi * k / 20
        cap.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return a + cap + b[::-1]


def wedge(cx, cy, ang, r0, r1, half0, half1):
    """A chunky sun ray: a wedge from radius r0 to r1, widths given as half angles (rad)."""
    pts = []
    n = 6
    for k in range(n + 1):  # inner arc
        a = ang - half0 + 2 * half0 * k / n
        pts.append((cx + r0 * math.cos(a), cy + r0 * math.sin(a)))
    for k in range(n + 1):  # rounded outer end
        a = ang + half1 - 2 * half1 * k / n
        pts.append((cx + r1 * math.cos(a), cy + r1 * math.sin(a)))
    return pts


def draw() -> Image.Image:
    img = Image.new("RGB", (OUT_W * SS, OUT_H * SS), VIOLET)
    d = ImageDraw.Draw(img)

    # --- Sun, upper left: a disc ringed by chunky wedge rays. ---
    scx, scy = 3.35, 3.3
    poly(d, circle_pts(scx, scy, 1.65), ORANGE, amp=0.04, seed=1.0)
    rays = 11
    for k in range(rays):
        a = -math.pi / 2 + 2 * math.pi * k / rays + 0.12
        r1 = 2.95 if k % 2 == 0 else 2.65
        poly(d, wedge(scx, scy, a, 2.08, r1, 0.2, 0.055), ORANGE, amp=0.025, seed=2.0 + k)

    # --- Gouge flicks carved into the sky (dark paper). ---
    flicks = [
        bezier((7.2, 1.25), (8.0, 0.85), (8.9, 0.75), (9.9, 0.95), 50),
        bezier((10.9, 1.75), (11.6, 1.35), (12.5, 1.25), (13.4, 1.4), 50),
        bezier((8.3, 2.55), (8.9, 2.2), (9.6, 2.1), (10.4, 2.2), 50),
        bezier((13.9, 0.95), (14.4, 0.7), (14.9, 0.62), (15.5, 0.68), 40),
        bezier((0.9, 11.2), (1.8, 10.85), (2.8, 10.8), (3.9, 10.95), 50),
        bezier((8.6, 11.35), (9.4, 11.0), (10.3, 10.95), (11.3, 11.1), 50),
    ]
    widths = [0.42, 0.4, 0.36, 0.32, 0.42, 0.38]
    for k, (f, w) in enumerate(zip(flicks, widths)):
        flick(d, f, w, PAPER, seed=10.0 + k)

    # --- Branch (dark paper) with a twig, across the lower part. ---
    branch = bezier((-0.4, 9.55), (4.6, 8.0), (9.6, 8.75), (16.4, 6.6))
    thick_curve(d, branch, 1.25, 0.8, PAPER, seed=20.0)
    twig = bezier((10.9, 8.05), (11.9, 8.55), (12.8, 9.2), (13.6, 10.05), 50)
    thick_curve(d, twig, 0.62, 0.45, PAPER, seed=21.0)

    # Bark: short uncarved orange lines along the branch.
    bp = ((-0.4, 9.55), (4.6, 8.0), (9.6, 8.75), (16.4, 6.6))
    for (t0, t1, off) in ((0.06, 0.19, -0.2), (0.27, 0.39, 0.2), (0.56, 0.65, -0.14), (0.78, 0.87, 0.13)):
        seg = []
        for k in range(25):
            t = t0 + (t1 - t0) * k / 24
            (x, y), (tx, ty) = bez_at(bp, t), bez_tan(bp, t)
            ln = math.hypot(tx, ty) or 1.0
            seg.append((x + (-ty / ln) * off, y + (tx / ln) * off))
        poly(d, stroke_outline(seg, lambda t: 0.24 * math.sin(math.pi * t) ** 0.6 + 0.02), ORANGE, amp=0.0)

    # Bold leaves (dark paper) with an uncarved violet midrib.
    leaf(d, (2.2, 9.05), (0.7, 6.8), 1.35, PAPER, VIOLET, bulge=-0.25, seed=30.0)
    leaf(d, (5.2, 8.6), (4.3, 6.45), 1.25, PAPER, VIOLET, bulge=0.25, seed=31.0)
    leaf(d, (6.3, 8.85), (7.4, 10.9), 1.3, PAPER, VIOLET, bulge=-0.25, seed=32.0)
    leaf(d, (13.5, 9.95), (15.4, 10.55), 1.15, PAPER, VIOLET, bulge=0.2, seed=33.0)
    leaf(d, (15.0, 7.0), (15.65, 9.0), 1.05, PAPER, VIOLET, bulge=-0.2, seed=34.0)

    # --- Bird (orange): body, head and a forked tail. ---
    poly(d, ellipse_pts(9.55, 5.95, 2.6, 1.85, -12), ORANGE, seed=40.0)
    poly(d, circle_pts(11.95, 4.25, 1.35), ORANGE, seed=41.0)
    tail = [(7.4, 5.35), (6.3, 5.3), (6.95, 6.15), (6.2, 7.0), (7.6, 7.2)]
    poly(d, tail, ORANGE, amp=0.025, seed=42.0)

    # Violet wing: a teardrop from a round shoulder back toward the tail, with two carved
    # feather lines (orange, cut in colour 2). The wing itself is never carved, so it
    # prints violet over the orange.
    front_c, front_r = (10.35, 5.55), 0.95
    wing = []
    for k in range(0, 61):
        a = math.radians(-100 + 200 * k / 60)
        wing.append((front_c[0] + front_r * math.cos(a), front_c[1] + front_r * math.sin(a)))
    tip = (7.55, 6.2)
    wing += bezier(wing[-1], (9.5, 6.75), (8.5, 6.65), tip, 30)[1:]
    wing += bezier(tip, (8.4, 5.3), (9.4, 4.5), wing[0], 30)[1:]
    poly(d, wing, VIOLET, amp=0.02, seed=43.0)
    for (a, b, c, e) in (((10.55, 5.75), (9.7, 6.15), (8.9, 6.15), (8.15, 6.0)),
                         ((10.45, 5.15), (9.65, 5.45), (9.0, 5.5), (8.55, 5.45))):
        line = bezier(a, b, c, e, 30)
        poly(d, stroke_outline(line, lambda t: 0.22 * (1 - 0.6 * t) + 0.02), ORANGE, amp=0.0)

    # Beak and eye (dark paper: carved in colour 1). The beak stands well clear of the branch.
    poly(d, BEAK, PAPER, amp=0.015, seed=50.0)
    poly(d, circle_pts(12.35, 3.95, 0.34), PAPER, amp=0, seed=51.0)

    # Feet: two chunky dark pegs down to the branch.
    thick_curve(d, [(8.95, 7.55), (9.05, 8.3)], 0.45, 0.45, PAPER)
    thick_curve(d, [(10.15, 7.35), (10.3, 8.1)], 0.45, 0.45, PAPER)

    return img.resize((OUT_W, OUT_H), Image.LANCZOS)


def check_beak(img: Image.Image) -> float:
    """Smallest distance (cm) from the beak tip region to any dark pixel not in the beak."""
    px = img.load()
    bx = sum(p[0] for p in BEAK) / 3
    by = sum(p[1] for p in BEAK) / 3
    best = 99.0
    r = int((BEAK_CLEARANCE_CM + 2.0) * PX_PER_CM)
    cx, cy = int(bx * PX_PER_CM), int(by * PX_PER_CM)
    for y in range(max(0, cy - r), min(OUT_H, cy + r)):
        for x in range(max(0, cx - r), min(OUT_W, cx + r), 2):
            c = px[x, y]
            if c[0] > 60 or c[2] > 80:
                continue
            xc, yc = x / PX_PER_CM, y / PX_PER_CM
            if in_triangle((xc, yc), BEAK, pad=0.1):
                continue
            if math.hypot(xc - 12.35, yc - 3.95) < 0.5:  # the eye
                continue
            best = min(best, min(math.hypot(xc - p[0], yc - p[1]) for p in BEAK))
    return best


def in_triangle(p, tri, pad=0.0):
    (x, y), (a, b, c) = p, tri
    def side(p1, p2):
        return (x - p2[0]) * (p1[1] - p2[1]) - (p1[0] - p2[0]) * (y - p2[1])
    d1, d2, d3 = side(a, b), side(b, c), side(c, a)
    neg = d1 < -pad or d2 < -pad or d3 < -pad
    pos = d1 > pad or d2 > pad or d3 > pad
    return not (neg and pos) or min(math.hypot(x - q[0], y - q[1]) for q in tri) < pad


if __name__ == "__main__":
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("Assets/Textures/gen/LinoArtBirdBranch.png")
    out.parent.mkdir(parents=True, exist_ok=True)
    art = draw()
    art.save(out)
    gap = check_beak(art)
    print(out, "beak clearance %.2f cm" % gap)
    if gap < BEAK_CLEARANCE_CM:
        raise SystemExit("beak is too close to another dark shape")
