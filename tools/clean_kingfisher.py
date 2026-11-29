"""Cleans the generated kingfisher master into a carvable three-colour design.

Input:  Assets/Textures/gen/LinoArtKingfisherDive.png (the chosen generated variant: a kingfisher
        in a steep dive, flat near-black paper, burnt orange and bright violet).
Output: Assets/Textures/gen/LinoArtKingfisher.png, 1600 x 1200 (0.1 mm per pixel over the
        16 x 12 cm block), exactly three colours. tools/art_to_masks.py turns it into the masks,
        guides and carve grid.

What the cleaning does, all in block millimetres:
  1. Classifies every pixel to the nearest of the three inks, scales the picture to the block's
     12 cm height and crops it to 16 cm wide around the bird.
  2. Rebuilds the background: flat night sky above one straight water line, flat violet water
     below. The bird is kept as drawn, airborne, with only the beak tip reaching the water.
  3. Cleans the bird: removes the hairline of dark paper between breast and head, trims the
     ragged orange tufts at the flank, sits the eye on a round head with violet all round it,
     and replaces the wing's four close-set slots with two broad, tapered feather cuts that
     fan out from the shoulder.
  4. Redraws the water: a dark splash where the beak tip breaks the surface, two broad ripple
     rings in front of it, and the breast's reflection broken into wavy orange bands.
  5. Enforces the carving rule: neighbouring details that are carved separately stay at least
     6 mm apart, for colour 1 (paper) and for colour 2 (paper plus orange), and reports the
     closest gap for both colours.

Usage: python tools/clean_kingfisher.py
"""
import math
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "Assets/Textures/gen/LinoArtKingfisherDive.png"
OUT = ROOT / "Assets/Textures/gen/LinoArtKingfisher.png"

PAPER, ORANGE, VIOLET = 0, 1, 2
# The generated picture's own flat colours (measured), used to classify it.
SRC_CENTRES = np.array([(18, 17, 26), (206, 94, 31), (152, 85, 250)])
# The master's colours (art_to_masks.py uses the same palette).
OUT_RGB = np.array([(20, 20, 32), (210, 96, 30), (154, 92, 255)], np.uint8)

GW, GH = 800, 600  # working grid, 0.2 mm per pixel
MM = 5.0  # pixels per mm on the working grid
MIN_GAP_MM = 6.0
CROP_X0_MM = 42.0  # where the block's left edge falls on the scaled picture

EYE_R_MM = 2.3
TIP_DEPTH_MM = 2.2  # the beak tip ends this far below the water line, inside the splash
SPLASH = dict(dy=0.6, rx=8.0, ry=3.8)  # centre below the water line, radii
# Ripple rings in front of the splash: lower arcs of ellipses centred on the beak tip at the
# water line. Mid-line radii, half thickness in x and y, angular span (90 = straight down).
RING1 = dict(rx=29.0, ry=12.6, hx=4.0, hy=1.9, t0=25.0, t1=155.0, taper=38.0)
RING2 = dict(rx=50.0, ry=22.6, hx=4.5, hy=1.8, t0=45.0, t1=135.0, taper=30.0)
# Reflection of the breast: wavy orange bands (depth of the centre line below the water line,
# x span), all with the same wave so the violet between rows stays even.
BANDS = [
    dict(depth=9.6, x0=6.0, x1=52.0),
    dict(depth=20.8, x0=11.0, x1=30.0),
    dict(depth=20.8, x0=37.0, x1=56.0),
]
BAND_HALF = 2.3
BAND_AMP = 1.2
BAND_WAVE = 15.0
# Wing: the back edge fills out a little, then two feather cuts (mm along and across the wing's
# long axis, measured from the middle of the room left for cuts; along points to the wing tip).
WING_GROW_MM = 3.0
CUTS = [
    dict(a0=-15.0, a1=5.0, b0=4.0, b1=5.0, w=3.5, bend=0.0),
    dict(a0=-13.0, a1=7.0, b0=-4.5, b1=-5.5, w=3.5, bend=0.0),
]


# ---------------------------------------------------------------------------- helpers

def mode_clean(lab: np.ndarray, k: int) -> np.ndarray:
    im = Image.fromarray((lab * 100).astype(np.uint8)).filter(ImageFilter.ModeFilter(k))
    return (np.asarray(im) // 100).astype(np.uint8)


def edt(mask: np.ndarray) -> np.ndarray:
    """Exact Euclidean distance (pixels) from every pixel to the nearest True pixel."""
    h, w = mask.shape
    big = float(h + w)
    f = np.where(mask, 0.0, big).astype(np.float32)
    for y in range(1, h):  # vertical distances, forward then backward
        f[y] = np.minimum(f[y], f[y - 1] + 1)
    for y in range(h - 2, -1, -1):
        f[y] = np.minimum(f[y], f[y + 1] + 1)
    xs = np.arange(w, dtype=np.float32)
    dx2 = (xs[:, None] - xs[None, :]) ** 2
    out = np.empty((h, w), np.float32)
    for y in range(h):
        out[y] = np.sqrt((dx2 + (f[y] ** 2)[None, :]).min(axis=1))
    return out


def opening(mask: np.ndarray, r_mm: float) -> np.ndarray:
    """Removes the parts of a shape narrower than 2 * r_mm (erode, then grow back)."""
    core = edt(~mask) > r_mm * MM
    return edt(core) <= r_mm * MM


def components(mask: np.ndarray):
    h, w = mask.shape
    lab = np.full(h * w, -1, np.int32)
    flat = mask.reshape(-1)
    sizes = []
    for start in np.flatnonzero(flat):
        if lab[start] != -1:
            continue
        n = len(sizes)
        q = deque([start])
        lab[start] = n
        cnt = 0
        while q:
            p = q.popleft()
            cnt += 1
            y, x = divmod(int(p), w)
            for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= ny < h and 0 <= nx < w:
                    q2 = ny * w + nx
                    if flat[q2] and lab[q2] == -1:
                        lab[q2] = n
                        q.append(q2)
        sizes.append(cnt)
    return lab.reshape(h, w), sizes


def wobble(t: np.ndarray, seed: int, amp: float) -> np.ndarray:
    """Slow, irregular wobble along a parameter (radians), like a hand-cut edge."""
    rng = np.random.default_rng(seed)
    out = np.zeros_like(t)
    for k, a in ((2, 1.0), (3, 0.6), (5, 0.35), (7, 0.2)):
        out += a * np.sin(k * t + rng.uniform(0, 2 * math.pi))
    return amp * out / 2.15


def fill_ink(g: np.ndarray, where: np.ndarray) -> None:
    """Turns pixels to whichever ink (orange or violet) is nearer: a carved detail gives way."""
    if not where.any():
        return
    d_or = edt((g == ORANGE) & ~where)
    d_vi = edt((g == VIOLET) & ~where)
    g[where & (d_or < d_vi)] = ORANGE
    g[where & ~(d_or < d_vi)] = VIOLET


def drop_specks(g: np.ndarray, min_mm2: float = 2.5) -> None:
    for cls in (PAPER, ORANGE, VIOLET):
        lab, sizes = components(g == cls)
        for i, s in enumerate(sizes):
            if s / (MM * MM) < min_mm2:
                m = lab == i
                ring = np.zeros_like(m)
                ring[1:, :] |= m[:-1, :]
                ring[:-1, :] |= m[1:, :]
                ring[:, 1:] |= m[:, :-1]
                ring[:, :-1] |= m[:, 1:]
                ring &= ~m
                vals = g[ring]
                if len(vals):
                    g[m] = np.bincount(vals, minlength=3).argmax()


def grid_mm():
    yy, xx = np.mgrid[0:GH, 0:GW]
    return xx / MM, yy / MM


# ---------------------------------------------------------------------------- steps

def load() -> np.ndarray:
    """Classifies the picture at the block's scale and crops the block out of it."""
    im = Image.open(SRC).convert("RGB")
    w0, h0 = im.size
    im = im.resize((round(w0 * GH / h0), GH), Image.LANCZOS)
    px = np.asarray(im).astype(np.int32)
    d = ((px[:, :, None, :] - SRC_CENTRES[None, None, :, :]) ** 2).sum(3)
    lab = mode_clean(d.argmin(2).astype(np.uint8), 3)
    x0 = int(round(CROP_X0_MM * MM))
    return lab[:, x0:x0 + GW].copy()


def find_horizon(g: np.ndarray) -> int:
    ys = [np.flatnonzero(g[:, x] == VIOLET)[0] for x in range(GW - 60, GW) if (g[:, x] == VIOLET).any()]
    return int(np.median(ys))


def bird_silhouette(g: np.ndarray, hy: int) -> np.ndarray:
    """The bird: the inked shape above the water line, with everything it encloses."""
    ink = g != PAPER
    ink[hy + int(6 * MM):, :] = False  # the bird never reaches deep water
    lab, sizes = components(ink)
    best = None
    for i, s in enumerate(sizes):
        ys, _ = np.nonzero(lab == i)
        if ys.min() < hy - 20 * MM and (best is None or s > sizes[best]):
            best = i
    bird = lab == best
    outside, osz = components(~bird)
    return bird | (outside != int(np.argmax(osz)))


def rebuild(g: np.ndarray, hy: int, sil: np.ndarray) -> np.ndarray:
    """Flat sky above the water line, flat water below, and the bird pasted back."""
    n = np.full_like(g, PAPER)
    n[hy:, :] = VIOLET
    n[sil] = g[sil]
    return n


def clean_bird(n: np.ndarray, sil: np.ndarray, hy: int):
    """Removes every carved island in the bird but the eye; trims the flank's tufts."""
    lab, sizes = components((n == PAPER) & sil)
    eye = None
    for i, s in enumerate(sizes):
        m = lab == i
        ys, xs = np.nonzero(m)
        area = s / (MM * MM)
        if 8 <= area <= 60 and (np.ptp(xs) / MM) < 9 and (np.ptp(ys) / MM) < 9:
            if eye is None or ys.mean() > eye[1]:
                eye = (xs.mean() / MM, ys.mean() / MM)
    fill_ink(n, (n == PAPER) & sil)
    # Ragged orange tufts at the flank: narrow orange spurs into the sky give way.
    keep = opening(sil, 1.3)
    n[sil & ~keep & (n == ORANGE)] = PAPER
    sil = sil & ~(~keep & (n == PAPER))
    # The beak tip ends inside the splash, just below the water line.
    X, Y = grid_mm()
    n[sil & (Y > hy / MM + TIP_DEPTH_MM)] = VIOLET  # water closes over it; the splash reopens
    sil = sil & (Y <= hy / MM + TIP_DEPTH_MM)
    return sil, eye


def place_eye(n: np.ndarray, sil: np.ndarray, eye_guess) -> np.ndarray:
    """Seats the eye where the head is roundest near the drawn eye, with violet all round."""
    X, Y = grid_mm()
    clear = edt(~sil | (n == ORANGE)) / MM  # distance to sky or breast
    near = ((X - eye_guess[0]) ** 2 + (Y - eye_guess[1]) ** 2) <= 3.0 ** 2
    k = np.argmax(np.where(near & sil, clear, -1).reshape(-1))
    ey, ex = divmod(int(k), GW)
    ex, ey = ex / MM, ey / MM
    eye = (X - ex) ** 2 + (Y - ey) ** 2 <= EYE_R_MM ** 2
    ring = (edt(eye) < MIN_GAP_MM * MM) & ~eye
    grown = ring & ~sil
    n[ring & (n == ORANGE)] = VIOLET  # the throat steps back (colour 2 carves the orange)
    n[grown] = VIOLET  # the head grows a little where the eye needs room
    n[eye] = PAPER
    print(f"eye at ({ex:.1f}, {ey:.1f}) mm, {2 * EYE_R_MM:.1f} mm across; "
          f"room round it was {clear[int(ey * MM), int(ex * MM)] - EYE_R_MM:.1f} mm, head grew {grown.sum() / MM ** 2:.0f} mm2")
    return sil | grown


def wing_room(n: np.ndarray, sil: np.ndarray) -> np.ndarray:
    """Where a wing cut may go: violet, at least 6 mm from sky, breast and eye."""
    room = sil & (n == VIOLET) & (edt(~sil | (n != VIOLET)) >= MIN_GAP_MM * MM)
    _, Y = grid_mm()
    return room & (Y < 55)  # the wing, not the head


def wing_frame(room: np.ndarray):
    """The wing's long axis (pointing from the shoulder to the wing tip) through its middle."""
    ys, xs = np.nonzero(room)
    p = np.stack([xs, ys], 1) / MM
    c = p.mean(0)
    w, v = np.linalg.eigh(np.cov(p.T))
    u = v[:, np.argmax(w)]
    if u[1] > 0:
        u = -u
    return c, u, np.array([-u[1], u[0]])  # third: across the wing, toward the leading edge


def fuller_wing(n: np.ndarray, sil: np.ndarray) -> np.ndarray:
    """Fills out the wing's back (trailing) edge by WING_GROW_MM into the sky, so two cuts fit
    with 6 mm of violet round each. The front edge, the dive line, stays as drawn."""
    X, Y = grid_mm()
    c, u, v = wing_frame(wing_room(n, sil))
    along = (X - c[0]) * u[0] + (Y - c[1]) * u[1]
    across = (X - c[0]) * v[0] + (Y - c[1]) * v[1]
    ramp = np.clip(np.minimum(along + 22, 26 - along) / 8, 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)
    wing = sil & (n == VIOLET)
    reach = edt(wing) <= WING_GROW_MM * MM * ramp
    grow = ~sil & (n == PAPER) & (across < 0) & reach
    recede = sil & (n == ORANGE) & (across < 0) & reach  # the breast's top edge steps down
    n[grow | recede] = VIOLET
    print(f"wing back edge filled out by up to {WING_GROW_MM} mm ({grow.sum() / MM ** 2:.0f} mm2 of sky, "
          f"{recede.sum() / MM ** 2:.0f} mm2 of breast)")
    return sil | grow


def feather_cuts(n: np.ndarray, sil: np.ndarray) -> np.ndarray:
    """Two tapered cuts pointing to the shoulder, 6 mm clear of every other carved area.
    Each runs from a point near the shoulder (a0, b0) to a rounded end (a1, b1), in mm along
    and across the wing's long axis."""
    X, Y = grid_mm()
    room = wing_room(n, sil)
    c, u, v = wing_frame(room)
    along = (X - c[0]) * u[0] + (Y - c[1]) * u[1]
    across = (X - c[0]) * v[0] + (Y - c[1]) * v[1]
    cuts = np.zeros_like(sil)
    for k in CUTS:
        cuts |= cut_shape(along, across, **k)
    outside = cuts & ~room
    cuts &= room
    n[cuts] = PAPER
    lab, sizes = components(cuts)
    print("wing cuts:", [round(s / MM ** 2) for s in sizes], f"mm2 ({outside.sum() / MM ** 2:.1f} mm2 trimmed)")
    return cuts


def cut_shape(along, across, a0, a1, b0, b1, w, bend):
    """A feather cut: a long point at the shoulder end, swelling, then a rounded end."""
    s = (along - a0) / (a1 - a0)
    sc = np.clip(s, 0, 1)
    mid = b0 + (b1 - b0) * sc + bend * sc * (1 - sc) * 4
    half = np.where(s < 0.72, sc / 0.72, np.sqrt(np.clip(1 - ((s - 0.72) / 0.28) ** 2, 0, 1)))
    return (s >= 0) & (s <= 1) & (np.abs(across - mid) <= 0.5 * w * half)


def arc_band(X, Y, cx, cy, p, seed):
    """A tapered band along the lower part of an ellipse (a ring seen in perspective)."""
    dx, dy = X - cx, Y - cy
    t = np.degrees(np.arctan2(dy / p["ry"], dx / p["rx"]))  # 90 = straight down
    taper = np.clip(np.minimum(t - p["t0"], p["t1"] - t) / p["taper"], 0, 1)
    taper = np.sin(taper * math.pi / 2)
    tr = np.radians(t)
    wob = 1 + wobble(tr, seed, 0.02)
    hx, hy = p["hx"] * taper, p["hy"] * taper
    r_in = np.sqrt((dx / (p["rx"] - hx)) ** 2 + (dy / (p["ry"] - hy)) ** 2) * wob
    r_out = np.sqrt((dx / (p["rx"] + hx)) ** 2 + (dy / (p["ry"] + hy)) ** 2) * wob
    return (t > p["t0"]) & (t < p["t1"]) & (r_in >= 1.0) & (r_out <= 1.0) & (taper > 0.02)


def redraw_water(n: np.ndarray, sil: np.ndarray, hy: int):
    """Splash where the beak breaks the surface, two ripple rings, the broken reflection."""
    X, Y = grid_mm()
    h = hy / MM
    ys, xs = np.nonzero(sil)
    k = np.argmax(ys + 0.3 * xs)
    tip = (xs[k] / MM, ys[k] / MM)
    cx = tip[0]
    water = Y >= h
    # Splash: a dark ellipse straddling the water line round the beak tip, open to the sky.
    ang = np.arctan2(Y - (h + SPLASH["dy"]), X - cx)
    splash = (((X - cx) / (SPLASH["rx"] * (1 + wobble(ang, 11, 0.05)))) ** 2
              + ((Y - h - SPLASH["dy"]) / (SPLASH["ry"] * (1 + wobble(ang, 12, 0.06)))) ** 2) <= 1.0
    n[splash & water & ~sil] = PAPER
    sky = (n == PAPER) & ~water | (splash & water & ~sil)
    clear_sky = edt(sky) >= MIN_GAP_MM * MM
    ring1 = arc_band(X, Y, cx, h, RING1, 21) & water & clear_sky
    ring2 = arc_band(X, Y, cx, h, RING2, 31) & water & clear_sky
    n[ring1 | ring2] = PAPER
    # Reflection bands: clear of every carved area by 6 mm (colour 2 carves paper and orange).
    clear_paper = edt(n == PAPER) >= MIN_GAP_MM * MM
    bands = np.zeros_like(sil)
    for i, b in enumerate(BANDS):
        u = np.clip((X - b["x0"]) / (b["x1"] - b["x0"]), 0, 1)
        within = (X >= b["x0"]) & (X <= b["x1"])
        centre = h + b["depth"] + BAND_AMP * np.sin(2 * math.pi * X / BAND_WAVE + 0.8)
        # Gouge-stroke ends: a quick swell from a point, a long tapered tail.
        half = BAND_HALF * np.minimum(np.clip(u / 0.18, 0, 1), np.clip((1 - u) / 0.35, 0, 1)) ** 0.7
        half = half * (1 + wobble(u * 2 * math.pi, 40 + i, 0.08))
        bands |= within & (np.abs(Y - centre) <= half)
    bands &= water & clear_paper
    n[bands] = ORANGE
    return tip, ring1


def enforce_gaps(g: np.ndarray, carved_classes, protect_masks) -> None:
    """Trims small carved details so each stays MIN_GAP_MM from every other carved detail."""
    for _ in range(3):
        carved = np.isin(g, carved_classes)
        lab, sizes = components(carved)
        order = sorted(range(len(sizes)), key=lambda i: sizes[i])
        changed = False
        for i in order[:-1]:  # the biggest (the sky) never gives way
            m = lab == i
            if any((m & p).any() for p in protect_masks):
                continue
            others = np.isin(g, carved_classes) & ~m
            d = edt(others)
            bad = m & (d < MIN_GAP_MM * MM)
            if bad.any():
                if ORANGE in carved_classes:
                    g[bad] = VIOLET  # colour 2 keeps only violet
                else:
                    fill_ink(g, bad)
                changed = True
        drop_specks(g)
        if not changed:
            break


def report(g: np.ndarray, carved_classes, label: str) -> float:
    carved = np.isin(g, carved_classes)
    lab, sizes = components(carved)
    worst = 1e9
    for i, s in enumerate(sizes):
        m = lab == i
        d = edt(carved & ~m)
        v = float(d[m].min()) / MM if (carved & ~m).any() else 1e9
        ys, xs = np.nonzero(m)
        k = np.argmin(np.where(m, d, 1e9).reshape(-1))
        ky, kx = divmod(int(k), GW)
        print(f"  area {s / (MM * MM):7.0f} mm2 at x {xs.min() / MM:.0f}-{xs.max() / MM:.0f}, y {ys.min() / MM:.0f}-{ys.max() / MM:.0f}: nearest {v:.1f} mm (at {kx / MM:.0f}, {ky / MM:.0f})")
        worst = min(worst, v)
    print(f"{label}: {len(sizes)} separate carved areas, closest neighbours {worst:.1f} mm apart")
    return worst


def report_pose(n: np.ndarray, sil: np.ndarray, hy: int, tip) -> None:
    """How the bird sits: gap above the water (beak aside), beak and body angles."""
    body = opening(sil & (n != PAPER) | (sil & (n == PAPER)), 2.6)  # thin beak removed
    ys, xs = np.nonzero(body)
    low = ys.max() / MM
    print(f"bird body lowest at y {low:.1f} mm, water line {hy / MM:.1f} mm: gap {hy / MM - low:.1f} mm (only the beak crosses it)")
    thin, _ = components(sil & ~body)
    beak = thin == thin[int(round(tip[1] * MM)), int(round(tip[0] * MM))]
    bys, bxs = np.nonzero(beak)
    pa = np.stack([bxs, bys]).astype(np.float64) / MM
    w_, v_ = np.linalg.eigh(np.cov(pa))
    bd = v_[:, np.argmax(w_)]
    ang = abs(math.degrees(math.atan2(bd[1], bd[0]))) % 180
    ang = min(ang, 180 - ang)
    print(f"beak: {beak.sum() / MM ** 2:.0f} mm2, tip at ({tip[0]:.1f}, {tip[1]:.1f}) mm, its centre line {ang:.0f} degrees below level")
    by, bx = np.nonzero(body)
    cov = np.cov(np.stack([bx, by]).astype(np.float64))
    w, v = np.linalg.eigh(cov)
    ax = v[:, np.argmax(w)]
    ba = abs(math.degrees(math.atan2(ax[1], ax[0]))) % 180
    print(f"body long axis {min(ba, 180 - ba):.0f} degrees from level")


def suggest_ridge(n: np.ndarray, ring1: np.ndarray, cells_wanted: int = 75) -> None:
    """Picks the demo's missed ridge for LastCutLeafHelpers.RIPPLE_RIDGE_MM: the inner ring's
    left arm, from its tip inward (print mm, 1 mm cells), holding only ring cells. The test
    carver loses about two columns where the box cuts across the ring, so aim a little high."""
    f = int(MM)
    cells = lambda m: m.reshape(GH // f, f, GW // f, f).mean(axis=(1, 3)) > 0.5
    ring_c = cells(ring1 & (n == PAPER))
    other_c = cells((n == PAPER) & ~ring1)
    ys, xs = np.nonzero(ring_c)
    x0, y0 = int(xs.min()) - 2, int(ys.min())
    y1 = y0 + 9
    x1 = x0 + 6
    while ring_c[y0:y1 + 1, x0:x1 + 1].sum() < cells_wanted and not other_c[y0:y1 + 1, x0:x1 + 2].any():
        x1 += 1
    cnt = int(ring_c[y0:y1 + 1, x0:x1 + 1].sum())
    print(f"demo ridge: RIPPLE_RIDGE_MM = {{x0: {x0}, x1: {x1}, y0: {y0}, y1: {y1}}} ({cnt} ring cells)")


def to_master(g: np.ndarray) -> Image.Image:
    """Upsamples to 1600 x 1200 with smooth, flat edges."""
    planes = []
    for cls in (PAPER, ORANGE, VIOLET):
        m = Image.fromarray(((g == cls) * 255).astype(np.uint8)).resize((GW * 2, GH * 2), Image.BILINEAR)
        planes.append(np.asarray(m.filter(ImageFilter.GaussianBlur(1.6)), np.float32))
    lab = np.stack(planes, 2).argmax(2)
    return Image.fromarray(OUT_RGB[lab])


def main() -> None:
    g = load()
    hy = find_horizon(g)
    sil = bird_silhouette(g, hy)
    n = rebuild(g, hy, sil)
    sil, eye_guess = clean_bird(n, sil, hy)
    sil = place_eye(n, sil, eye_guess)
    sil = fuller_wing(n, sil)
    feather_cuts(n, sil)
    tip, ring1 = redraw_water(n, sil, hy)
    drop_specks(n)
    report_pose(n, sil, hy, tip)
    # The sky (with the splash) is the biggest carved area and never gives way.
    enforce_gaps(n, [PAPER], [])
    enforce_gaps(n, [PAPER, ORANGE], [])
    w1 = report(n, [PAPER], "colour 1 (carve paper)")
    w2 = report(n, [PAPER, ORANGE], "colour 2 (carve paper and orange)")
    suggest_ridge(n, ring1)
    counts = [int((n == c).sum()) for c in (PAPER, ORANGE, VIOLET)]
    print("share paper/orange/violet:", [round(c / n.size, 3) for c in counts])
    to_master(n).save(OUT)
    print("wrote", OUT, "min gaps", round(w1, 1), round(w2, 1))


if __name__ == "__main__":
    main()
