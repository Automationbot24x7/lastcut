"""Procedural surface textures for LastCut.

  Assets/Textures/LastCutLinoSurface.jpg  1000 x 750: uncut lino, pale grey-green with a fine grain
  Assets/Textures/LastCutCuttingMat.png   1200 x 900: 60 x 45 cm cutting mat, dark with faint light grid

The mat is mostly dark on purpose: the glasses show black as see-through, so on device only
the faint grid lines read and the mat stays subtle.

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


def cutting_mat(w_cm: int = 60, h_cm: int = 45, px_per_cm: int = 20) -> Image.Image:
    ss = 3
    s = px_per_cm * ss
    W, H = w_cm * s, h_cm * s
    base = (18, 30, 28)
    im = Image.new("RGB", (W, H), base)
    d = ImageDraw.Draw(im)
    minor = (30, 47, 43)
    major = (46, 70, 64)
    edge = (62, 92, 84)
    for xc in range(1, w_cm):
        col, lw = (major, 2 * ss) if xc % 5 == 0 else (minor, ss)
        d.line([(xc * s, s), (xc * s, H - s)], fill=col, width=lw)
    for yc in range(1, h_cm):
        col, lw = (major, 2 * ss) if yc % 5 == 0 else (minor, ss)
        d.line([(s, yc * s), (W - s, yc * s)], fill=col, width=lw)
    # Frame 1 cm in from the edge, and the two 45 degree guide lines from the corners.
    d.rectangle([s, s, W - s, H - s], outline=edge, width=2 * ss)
    d.line([(s, s), (s + (H - 2 * s), H - s)], fill=minor, width=ss)
    d.line([(W - s, s), (W - s - (H - 2 * s), H - s)], fill=minor, width=ss)
    im = im.resize((w_cm * px_per_cm, h_cm * px_per_cm), Image.LANCZOS)
    # Subtle surface mottling.
    arr = np.asarray(im, np.float32)
    n = 1.0 + 0.05 * smooth_noise(im.width, im.height, 60) + 0.02 * smooth_noise(im.width, im.height, 8)
    return Image.fromarray(np.clip(arr * n[..., None], 0, 255).astype(np.uint8), "RGB")


def main() -> None:
    out = ROOT / "Assets/Textures"
    out.mkdir(parents=True, exist_ok=True)
    lino().save(out / "LastCutLinoSurface.jpg", quality=90)
    cutting_mat().save(out / "LastCutCuttingMat.png")
    print("wrote", out / "LastCutLinoSurface.jpg", out / "LastCutCuttingMat.png")


if __name__ == "__main__":
    main()
