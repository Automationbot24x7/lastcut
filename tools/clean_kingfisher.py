"""Cleans the generated kingfisher master into a carvable three-colour design.

Input:  Assets/Textures/gen/LinoArtKingfisherB.png (the chosen generated variant, 16:9, flat
        near-black paper, burnt orange and bright violet).
Output: Assets/Textures/gen/LinoArtKingfisher.png, 1600 x 1200 (0.1 mm per pixel over the
        16 x 12 cm block), exactly three colours. tools/art_to_masks.py turns it into the masks,
        guides and carve grid.

What the cleaning does, all in block millimetres:
  1. Classifies every pixel to the nearest of the three inks and removes specks.
  2. Pads the 16:9 picture to the block's 4:3 with more night sky above and water below, so
     no feather tip or ripple is cropped.
  3. Straightens the horizon where the generator left bumps.
  4. Redraws the ripple as one broad hand-cut ripple: a splash under the beak tip, one ring
     broken around the beak, and a near-side arc, with tapered, slightly wobbly edges.
  5. Enforces the carving rule: neighbouring details that are carved separately stay at least
     6 mm apart, for colour 1 (paper) and for colour 2 (paper plus orange). Small details give
     way to big ones: a feather cut is trimmed back from the sky, the head grows a little
     round the eye, the beak root steps back from the eye, a reflection band thins where it
     crowds the next one.
  6. Reports the closest gap between neighbouring details for both colours.

Usage: python tools/clean_kingfisher.py
"""
import math
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "Assets/Textures/gen/LinoArtKingfisherB.png"
OUT = ROOT / "Assets/Textures/gen/LinoArtKingfisher.png"

PAPER, ORANGE, VIOLET = 0, 1, 2
# The generated picture's own flat colours (measured), used to classify it.
SRC_CENTRES = np.array([(18, 17, 26), (206, 94, 31), (152, 85, 250)])
# The master's colours (art_to_masks.py uses the same palette).
OUT_RGB = np.array([(20, 20, 32), (210, 96, 30), (154, 92, 255)], np.uint8)

GW, GH = 800, 600  # working grid, 0.2 mm per pixel
EYE_SHIFT_MM = (-5.2, -4.3)  # the eye moves back and up the head, clear of the beak root
EYE_R_MM = 2.3
BAND_SHIFT_MM = 4.6
BAND_BASE_SHIFT_MM = 2.4  # the whole reflection drops a little, clear of the breast
MM = 5.0  # pixels per mm on the working grid
MIN_GAP_MM = 6.0
TOP_PAD_FRAC = 120 / 313  # share of the 4:3 padding that goes to the sky (rest is water)


# ---------------------------------------------------------------------------- helpers

def classify(path: Path) -> np.ndarray:
    px = np.asarray(Image.open(path).convert("RGB")).astype(np.int32)
    d = ((px[:, :, None, :] - SRC_CENTRES[None, None, :, :]) ** 2).sum(3)
    return d.argmin(2).astype(np.uint8)


def mode_clean(lab: np.ndarray, k: int) -> np.ndarray:
    im = Image.fromarray((lab * 100).astype(np.uint8)).filter(ImageFilter.ModeFilter(k))
    return (np.asarray(im) // 100).astype(np.uint8)


def resize_lab(lab: np.ndarray, w: int, h: int) -> np.ndarray:
    im = Image.fromarray((lab * 100).astype(np.uint8)).resize((w, h), Image.NEAREST)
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
    d_or = edt(g == ORANGE)
    d_vi = edt(g == VIOLET)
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


# ---------------------------------------------------------------------------- steps

def load_padded() -> np.ndarray:
    lab = mode_clean(classify(SRC), 5)
    h, w = lab.shape
    total = int(round(w * 3 / 4))
    top = int(round((total - h) * TOP_PAD_FRAC))
    bot = total - h - top
    lab = np.concatenate([np.full((top, w), PAPER, np.uint8), lab, np.full((bot, w), VIOLET, np.uint8)])
    return resize_lab(lab, GW, GH)


def straighten_horizon(g: np.ndarray) -> float:
    """Flat horizon right of the bird: sky above, water below."""
    cols = [x for x in range(GW) if x > 128 * MM]
    ys = []
    for x in cols:
        col = g[:, x]
        water = np.flatnonzero(col == VIOLET)
        if len(water):
            ys.append(water[0])
    hy = int(np.median(ys))
    for x in cols:
        g[:hy, x] = PAPER
        g[hy:, x] = np.where(g[hy:, x] == PAPER, VIOLET, g[hy:, x])
    for x in range(int(12 * MM)):  # left of the breast: only the water side is cleaned
        g[hy:, x] = np.where(g[hy:, x] == PAPER, VIOLET, g[hy:, x])
    return hy / MM


def beak_tip(g: np.ndarray, horizon_mm: float):
    """The beak: the big paper shape that grows out of the orange breast, below the sky."""
    paper = g == PAPER
    lab, sizes = components(paper)
    orange = g == ORANGE
    near_orange = orange.copy()
    for _ in range(3):
        near_orange[1:, :] |= near_orange[:-1, :]
        near_orange[:-1, :] |= near_orange[1:, :]
        near_orange[:, 1:] |= near_orange[:, :-1]
        near_orange[:, :-1] |= near_orange[:, 1:]
    best = None
    for i, s in enumerate(sizes):
        if s < 40 * MM * MM:
            continue
        m = lab == i
        if not (m & near_orange).any():
            continue
        ys, xs = np.nonzero(m)
        if ys.min() < horizon_mm * MM - 15 * MM:  # the sky also touches the breast
            continue
        if best is None or s > best[1]:
            best = (i, s)
    return lab, best[0] if best else None


def redraw_ripple(g: np.ndarray, horizon_mm: float):
    lab, beak = beak_tip(g, horizon_mm)
    # Erase every paper shape in the water except the beak (the old, tightly spaced rings).
    for i in np.unique(lab[lab >= 0]):
        if i == beak:
            continue
        ys, xs = np.nonzero(lab == i)
        if ys.min() > horizon_mm * MM + 1 * MM:
            g[lab == i] = VIOLET
    beak_mask = lab == beak
    ys, xs = np.nonzero(beak_mask)
    k = np.argmax(ys + 0.6 * xs)  # lowest-right point of the beak
    tip = (xs[k] / MM, ys[k] / MM)

    yy, xx = np.mgrid[0:GH, 0:GW]
    X = xx / MM
    Y = yy / MM
    cx, cy = tip[0] + 0.5, tip[1] + 1.6
    ang = np.arctan2((Y - cy) * 3.0, X - cx)  # angle on the ellipse

    def ellipse_r(rx, ry):
        return np.sqrt(((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2)

    ripple = np.zeros_like(beak_mask)
    # Splash: a small filled ellipse the beak tip pokes into.
    e = ellipse_r(9.0 * (1 + wobble(ang, 1, 0.04)), 2.9 * (1 + wobble(ang, 2, 0.05)))
    ripple |= e <= 1.0
    # Ring: thicker at the sides (seen in perspective), wobbling a little, like a gouge cut.
    inner = ellipse_r(26.0 * (1 + wobble(ang, 3, 0.03)), 8.9 * (1 + wobble(ang, 4, 0.03)))
    outer = ellipse_r(34.5 * (1 + wobble(ang, 5, 0.03)), 12.2 * (1 + wobble(ang, 6, 0.03)))
    ring = (inner >= 1.0) & (outer <= 1.0)
    ring &= edt(beak_mask) >= MIN_GAP_MM * MM  # the ring breaks round the plunging beak
    ripple |= ring
    # Near-side arc of a second ring, tapering to a point at both ends like a gouge stroke.
    deg = np.degrees(np.arctan2(Y - cy, X - cx))  # 90 = straight down
    span = (deg > 62) & (deg < 150)
    taper = np.clip(np.minimum(deg - 62, 150 - deg) / 24.0, 0, 1)
    shrink = (1 - taper) * 0.5  # 0 in the middle, half the band at the ends
    a_in = ellipse_r(47.0 + 2.0 * shrink * 2, (18.6 + 3.0 * shrink) * (1 + wobble(ang, 7, 0.02)))
    a_out = ellipse_r(51.0 - 2.0 * shrink * 2, (21.6 - 3.0 * shrink) * (1 + wobble(ang, 8, 0.02)))
    ripple |= span & (a_in >= 1.0) & (a_out <= 1.0)
    # Keep the ripple in the water, inside the block, and only on violet.
    ripple &= (Y > horizon_mm + 1.0) & (X > 2) & (X < 158) & (Y < 118)
    ripple &= g == VIOLET
    g[ripple] = PAPER
    return beak_mask, tip


def enforce_gaps(g: np.ndarray, carved_classes, protect_masks, label: str) -> None:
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


def find_eye(g: np.ndarray):
    lab, sizes = components(g == PAPER)
    for i, s_ in enumerate(sizes):
        area = s_ / (MM * MM)
        ys, xs = np.nonzero(lab == i)
        if 8 <= area <= 60 and (xs.max() - xs.min()) / MM < 9 and (ys.max() - ys.min()) / MM < 9:
            return lab == i
    return None


def place_eye(g: np.ndarray, beak_mask: np.ndarray) -> None:
    """The eye sits a little further back on a rounder head, with 6 mm of violet all round."""
    old = find_eye(g)
    if old is None:
        print("eye not found")
        return
    ys, xs = np.nonzero(old)
    ex, ey = xs.mean() / MM + EYE_SHIFT_MM[0], ys.mean() / MM + EYE_SHIFT_MM[1]
    g[old] = VIOLET
    yy, xx = np.mgrid[0:GH, 0:GW]
    eye = (xx / MM - ex) ** 2 + (yy / MM - ey) ** 2 <= EYE_R_MM ** 2
    near = (edt(eye) < MIN_GAP_MM * MM) & ~eye
    g[near & (g == PAPER) & ~beak_mask] = VIOLET  # the head grows round the eye
    g[near & (g == ORANGE)] = VIOLET  # and the orange throat steps back (colour 2 carves it)
    g[near & beak_mask & (g == PAPER)] = VIOLET  # the beak root steps back from the eye (into the head)
    g[eye] = PAPER
    print(f"eye at ({ex:.1f}, {ey:.1f}) mm, {2 * EYE_R_MM:.1f} mm across")


def space_reflection(g: np.ndarray, horizon_mm: float) -> None:
    """The breast's reflection: broad wavy bands, moved apart so each stays 6 mm from the next."""
    lab, sizes = components(g == ORANGE)
    bands = []
    for i, s_ in enumerate(sizes):
        ys, xs = np.nonzero(lab == i)
        if ys.min() > horizon_mm * MM + 3 * MM:
            bands.append((ys.mean(), i))
    bands.sort()
    moved = np.zeros_like(g == ORANGE)
    for k, (_, i) in enumerate(bands):
        m = lab == i
        g[m] = VIOLET
        dy = int(round((BAND_BASE_SHIFT_MM + k * BAND_SHIFT_MM) * MM))
        moved[dy:, :] |= m[: GH - dy, :] if dy > 0 else m
    g[moved & (g == VIOLET)] = ORANGE
    print(f"reflection: {len(bands)} bands, moved {BAND_SHIFT_MM} mm further apart each")


def throat_clears_beak(g: np.ndarray, beak_mask: np.ndarray) -> None:
    """The orange throat ends 6 mm short of the beak root, so in colour 2 they are two clean
    cuts with violet head between them, not a hairline of violet."""
    lab, sizes = components(g == ORANGE)
    breast = lab == int(np.argmax(sizes))
    beak = beak_mask & (g == PAPER)
    g[breast & (edt(beak) < MIN_GAP_MM * MM)] = VIOLET


def beak_clears_sky(g: np.ndarray, beak_mask: np.ndarray) -> None:
    """Where the top of the beak root comes within 6 mm of the night sky, the root narrows a
    little (the head takes that corner), so the two stay separate cuts."""
    beak = beak_mask & (g == PAPER)
    lab, sizes = components(g == PAPER)
    sky = lab == int(np.argmax(sizes))
    g[beak & (edt(sky) < MIN_GAP_MM * MM)] = VIOLET


def to_master(g: np.ndarray) -> Image.Image:
    """Upsamples to 1600 x 1200 with smooth, flat edges."""
    planes = []
    for cls in (PAPER, ORANGE, VIOLET):
        m = Image.fromarray(((g == cls) * 255).astype(np.uint8)).resize((GW * 2, GH * 2), Image.BILINEAR)
        planes.append(np.asarray(m.filter(ImageFilter.GaussianBlur(1.6)), np.float32))
    lab = np.stack(planes, 2).argmax(2)
    return Image.fromarray(OUT_RGB[lab])


def main() -> None:
    g = load_padded()
    horizon = straighten_horizon(g)
    drop_specks(g)
    space_reflection(g, horizon)
    beak_mask, tip = redraw_ripple(g, horizon)
    print(f"horizon {horizon:.1f} mm, beak tip at ({tip[0]:.1f}, {tip[1]:.1f}) mm")
    place_eye(g, beak_mask)
    beak_clears_sky(g, beak_mask)
    throat_clears_beak(g, beak_mask)
    drop_specks(g)
    # The beak and its splash are one shape; the sky is the biggest. Everything else gives way.
    beak_now = components(g == PAPER)[0]
    bl = beak_now[int(tip[1] * MM), int(tip[0] * MM)]
    protect = [beak_now == bl] if bl >= 0 else []
    enforce_gaps(g, [PAPER], protect, "colour 1")
    enforce_gaps(g, [PAPER, ORANGE], protect, "colour 2")
    w1 = report(g, [PAPER], "colour 1 (carve paper)")
    w2 = report(g, [PAPER, ORANGE], "colour 2 (carve paper and orange)")
    counts = [int((g == c).sum()) for c in (PAPER, ORANGE, VIOLET)]
    print("share paper/orange/violet:", [round(c / g.size, 3) for c in counts])
    to_master(g).save(OUT)
    print("wrote", OUT, "min gaps", round(w1, 1), round(w2, 1))


if __name__ == "__main__":
    main()
