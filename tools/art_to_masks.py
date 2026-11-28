"""Turns the three-colour print artwork into everything the Lens reads.

Input: a PNG of the design in three flat colours (dark paper, burnt orange, bright violet).
The current design is the diving kingfisher, cleaned by tools/clean_kingfisher.py. Any
image works as long as each pixel is closest to one of the three palette colours; it is
cropped to 4:3 and cleaned (small specks removed) first.

Outputs (paths relative to the project root):
  Assets/Textures/masks/LastCutMaskPaper.png    800 x 600, white = dark paper (carved in colour 1)
  Assets/Textures/masks/LastCutMaskOrange.png   800 x 600, white = orange ink areas
  Assets/Textures/masks/LastCutMaskViolet.png   800 x 600, white = violet ink areas
  Assets/Textures/LastCutGuide1.png             glowing carve guide for colour 1, block space (mirrored)
  Assets/Textures/LastCutGuide2.png             glowing carve guide for colour 2, block space (mirrored)
  Assets/Scripts/LastCutArtData.ts              160 x 120 class grid (1 mm cells), run-length encoded

The block carries the picture flipped top to bottom: the proof is pulled up over the
block's far edge on a top hinge, and turning a sheet over that edge flips it top to bottom,
so the print reads the right way round.

Usage: python tools/art_to_masks.py [Assets/Textures/gen/LinoArtKingfisher.png]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "Assets/Textures/gen/LinoArtKingfisher.png"

GRID_W, GRID_H = 160, 120  # 1 mm cells over 16 x 12 cm
WORK_W, WORK_H = 1600, 1200  # 0.1 mm per pixel for clean edges
OUT_W, OUT_H = 800, 600

# Class ids (must match ArtClass in LastCutArtwork.ts).
PAPER, ORANGE, VIOLET = 0, 1, 2
PALETTE = {
    PAPER: (20, 20, 32),
    ORANGE: (210, 96, 30),  # burnt orange
    VIOLET: (154, 92, 255),
}
GUIDE_RGB = (40, 235, 255)  # cyan glow


def load_classes(path: Path) -> np.ndarray:
    im = Image.open(path).convert("RGB")
    w, h = im.size
    target = 4 / 3
    if abs(w / h - target) > 1e-3:  # centre crop to 4:3
        if w / h > target:
            nw = int(round(h * target))
            im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
        else:
            nh = int(round(w / target))
            im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    im = im.resize((WORK_W, WORK_H), Image.LANCZOS)
    px = np.asarray(im).astype(np.int32)
    best = np.zeros(px.shape[:2], np.int32)
    best_d = np.full(px.shape[:2], 1 << 30, np.int64)
    for cls, rgb in PALETTE.items():
        d = ((px - np.array(rgb)) ** 2).sum(axis=2)
        m = d < best_d
        best[m] = cls
        best_d[m] = d[m]
    # Remove specks and jaggies: mode filter on the label map at a lower working size.
    lab = Image.fromarray((best * 100).astype(np.uint8))
    small = lab.resize((WORK_W // 2, WORK_H // 2), Image.NEAREST).filter(ImageFilter.ModeFilter(9))
    lab = small.resize((WORK_W, WORK_H), Image.NEAREST)
    return (np.asarray(lab) // 100).astype(np.uint8)


def to_png_mask(binary: np.ndarray, size) -> Image.Image:
    im = Image.fromarray((binary * 255).astype(np.uint8))
    return im.resize(size, Image.BOX)


def cell_grid(classes: np.ndarray) -> np.ndarray:
    """Majority class per 1 mm cell (10 x 10 working pixels)."""
    f = WORK_W // GRID_W
    blocks = classes.reshape(GRID_H, f, GRID_W, f).transpose(0, 2, 1, 3).reshape(GRID_H, GRID_W, f * f)
    counts = np.stack([(blocks == c).sum(axis=2) for c in (PAPER, ORANGE, VIOLET)], axis=2)
    return counts.argmax(axis=2).astype(np.uint8)


def rle(grid: np.ndarray) -> str:
    flat = grid.reshape(-1)
    runs = []
    cur, n = int(flat[0]), 0
    for v in flat:
        v = int(v)
        if v == cur:
            n += 1
        else:
            runs.append(f"{cur}{n}")
            cur, n = v, 1
    runs.append(f"{cur}{n}")
    return ",".join(runs)


def guide_texture(target: np.ndarray) -> Image.Image:
    """Glowing outline + soft fill of a target region, mirrored into block space."""
    t = Image.fromarray((target * 255).astype(np.uint8))
    blur = np.asarray(t.filter(ImageFilter.GaussianBlur(9)), dtype=np.float32) / 255.0
    # Line: a band around the 0.5 iso-line of the blurred mask (about 1.2 mm wide).
    band = np.clip(1.0 - np.abs(blur - 0.5) / 0.4, 0.0, 1.0)
    line = np.clip(band * 1.7, 0.0, 1.0)
    glow_src = Image.fromarray((line * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(22))
    glow = np.asarray(glow_src, dtype=np.float32) / 255.0
    # Fill: a light tint plus diagonal hatching (the printmaker's mark for "cut away").
    yy, xx = np.mgrid[0:WORK_H, 0:WORK_W]
    stripe = ((xx + yy) % 34) < 9  # 0.9 mm stripes every 3.4 mm
    hatch = np.asarray(Image.fromarray((stripe * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255.0
    fill = target.astype(np.float32) * (0.16 + 0.22 * hatch)
    alpha = np.maximum.reduce([line * 0.98, np.clip(glow * 1.3, 0, 1) * 0.5, fill])
    rgba = np.zeros((WORK_H, WORK_W, 4), np.float32)
    rgba[..., 0] = GUIDE_RGB[0]
    rgba[..., 1] = GUIDE_RGB[1]
    rgba[..., 2] = GUIDE_RGB[2]
    rgba[..., 3] = alpha * 255
    im = Image.fromarray(rgba.astype(np.uint8), "RGBA").resize((OUT_W, OUT_H), Image.BOX)
    return im.transpose(Image.FLIP_TOP_BOTTOM)  # the block carries the mirror image (top hinge)


def main() -> None:
    classes = load_classes(SRC)
    masks_dir = ROOT / "Assets/Textures/masks"
    masks_dir.mkdir(parents=True, exist_ok=True)
    for cls, name in ((PAPER, "Paper"), (ORANGE, "Orange"), (VIOLET, "Violet")):
        to_png_mask(classes == cls, (OUT_W, OUT_H)).save(masks_dir / f"LastCutMask{name}.png")

    guide_texture(classes == PAPER).save(ROOT / "Assets/Textures/LastCutGuide1.png")
    guide_texture((classes == PAPER) | (classes == ORANGE)).save(ROOT / "Assets/Textures/LastCutGuide2.png")

    grid = cell_grid(classes)
    data = rle(grid)
    counts = [int((grid == c).sum()) for c in (PAPER, ORANGE, VIOLET)]
    ts = (
        "// Generated by tools/art_to_masks.py from " + SRC.name + ". Do not edit by hand.\n"
        "// The print artwork as a " + str(GRID_W) + " x " + str(GRID_H) + " grid of 1 mm cells, print space (row 0 = top of the\n"
        "// picture), run-length encoded: comma separated runs of <class><count>, class 0 = paper,\n"
        "// 1 = orange, 2 = violet. Cell counts: paper " + str(counts[0]) + ", orange " + str(counts[1])
        + ", violet " + str(counts[2]) + ".\n\n"
        "export const ART_DATA_W = " + str(GRID_W) + "\n"
        "export const ART_DATA_H = " + str(GRID_H) + "\n"
        'export const ART_DATA_RLE = "' + data + '"\n'
    )
    (ROOT / "Assets/Scripts/LastCutArtData.ts").write_text(ts, encoding="utf-8")
    print("cells paper/orange/violet:", counts, "runs:", data.count(",") + 1, "bytes:", len(data))


if __name__ == "__main__":
    main()
