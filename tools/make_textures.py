"""Procedural surface textures for LastCut.

  Assets/Textures/LastCutLinoSurface.jpg  1000 x 750: uncut lino, pale grey-green with a fine grain
  Assets/Textures/LastCutCuttingMat.png   1080 x 768: 45 x 32 cm (A3) self-healing mat, deep green,
                                          faint grid, border band with ruler ticks, corner marks

The mat is mostly dark on purpose: the glasses show black as see-through, so on device only
the light ticks and marks read and the mat stays subtle.

Usage: python tools/make_textures.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
rng = np.random.default_rng(7)


def smooth_noise(w: int, h: int, cell: int) -> np.ndarray:
    small = rng.random((max(2, h // cell), max(2, w // cell))).astype(np.float32)
    im = Image.fromarray((small * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im, np.float32) / 255.0 - 0.5


def lino(w: int = 1000, h: int = 750) -> Image.Image:
    base = np.array([186, 198, 181], np.float32)
    n = 0.045 * smooth_noise(w, h, 120) + 0.03 * smooth_noise(w, h, 30) + 0.02 * smooth_noise(w, h, 6)
    grain = (rng.random((h, w)).astype(np.float32) - 0.5) * 0.035
    # Faint cork-like flecks pressed into the lino.
    fleck = (rng.random((h, w)) > 0.9975).astype(np.float32)
    fleck = np.asarray(Image.fromarray((fleck * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255.0
    shade = 1.0 + n + grain - fleck * 0.25
    rgb = np.clip(base[None, None, :] * shade[..., None], 0, 255).astype(np.uint8)
    return Image.fromarray(rgb, "RGB")


def cutting_mat(w_cm: int = 45, h_cm: int = 32, px_per_cm: int = 24) -> Image.Image:
    """An A3 self-healing cutting mat: deep green, a very faint 1 cm grid with slightly
    stronger 5 cm lines, a border band with ruler ticks, and light L-shaped registration marks
    near the corners. Low contrast on purpose, so it reads as a mat on a table and not as a
    wireframe grid; on the glasses the dark green adds almost no light."""
    ss = 3
    s = px_per_cm * ss
    W, H = w_cm * s, h_cm * s
    base = (20, 44, 36)
    im = Image.new("RGB", (W, H), base)
    d = ImageDraw.Draw(im)
    band = int(1.6 * s)  # border band width
    minor = (25, 52, 43)
    major = (31, 62, 51)
    # Faint grid inside the border band only.
    for xc in range(2, w_cm - 1):
        col, lw = (major, 2 * ss) if xc % 5 == 0 else (minor, ss)
        d.line([(xc * s, band), (xc * s, H - band)], fill=col, width=lw)
    for yc in range(2, h_cm - 1):
        col, lw = (major, 2 * ss) if yc % 5 == 0 else (minor, ss)
        d.line([(band, yc * s), (W - band, yc * s)], fill=col, width=lw)
    # Border band, a touch lighter, with a thin line on its inner edge.
    band_col = (25, 53, 44)
    d.rectangle([0, 0, W, band], fill=band_col)
    d.rectangle([0, H - band, W, H], fill=band_col)
    d.rectangle([0, 0, band, H], fill=band_col)
    d.rectangle([W - band, 0, W, H], fill=band_col)
    d.rectangle([band, band, W - band, H - band], outline=(58, 96, 80), width=ss)
    # Ruler ticks on the band, pointing out from the inner line: 1, 5 and 10 cm.
    tick = (104, 146, 126)
    for xc in range(2, w_cm - 1):
        ln = 0.95 if xc % 10 == 0 else 0.65 if xc % 5 == 0 else 0.35
        for y0, sgn in ((band, -1), (H - band, 1)):
            d.line([(xc * s, y0), (xc * s, y0 + sgn * int(ln * s))], fill=tick, width=ss)
    for yc in range(2, h_cm - 1):
        ln = 0.95 if yc % 10 == 0 else 0.65 if yc % 5 == 0 else 0.35
        for x0, sgn in ((band, -1), (W - band, 1)):
            d.line([(x0, yc * s), (x0 + sgn * int(ln * s), yc * s)], fill=tick, width=ss)
    # Registration marks: light L ticks just inside each corner of the field.
    reg = (196, 220, 206)
    inset, arm, lw = int(2.4 * s), int(2.0 * s), int(0.12 * s)
    for cx, sx in ((inset, 1), (W - inset, -1)):
        for cy, sy in ((inset, 1), (H - inset, -1)):
            d.rectangle(sorted_box(cx, cy, cx + sx * arm, cy + sy * lw), fill=reg)
            d.rectangle(sorted_box(cx, cy, cx + sx * lw, cy + sy * arm), fill=reg)
    # The mat's cut edge catches a little light.
    d.rectangle([0, 0, W - 1, H - 1], outline=(52, 86, 72), width=int(0.08 * s))
    im = im.resize((w_cm * px_per_cm, h_cm * px_per_cm), Image.LANCZOS)
    # Subtle surface mottling.
    arr = np.asarray(im, np.float32)
    n = 1.0 + 0.05 * smooth_noise(im.width, im.height, 60) + 0.02 * smooth_noise(im.width, im.height, 8)
    return Image.fromarray(np.clip(arr * n[..., None], 0, 255).astype(np.uint8), "RGB")


def sorted_box(x0: int, y0: int, x1: int, y1: int) -> list:
    return [min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)]


def main() -> None:
    out = ROOT / "Assets/Textures"
    out.mkdir(parents=True, exist_ok=True)
    lino().save(out / "LastCutLinoSurface.jpg", quality=90)
    cutting_mat().save(out / "LastCutCuttingMat.png")
    print("wrote", out / "LastCutLinoSurface.jpg", out / "LastCutCuttingMat.png")


if __name__ == "__main__":
    main()
