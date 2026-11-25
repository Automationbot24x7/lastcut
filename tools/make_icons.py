"""Draws LastCut's craft icons as SVG and renders each one to a 512 x 512 PNG.

  lc_brayer        "Print this colour": an ink roller (brayer) leaving an inked track
  lc_peel_sheet    "Test print": a printed sheet with its corner peeling up
  lc_finished_eye  "Show finished picture": an eye
  lc_glasses       "Glasses view": a pair of glasses

Each icon is a short list of shapes on a 24 x 24 grid, drawn white where it is solid and cut
out where it is a hole, like the Material icons the controls used before. The same list is
written to tools/icons/<name>.svg (the source) and rendered to Assets/Icons/<name>.png (what
the Lens loads), so the two always match.

Usage: python tools/make_icons.py
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SIZE = 512
SS = 4
UNIT = SIZE * SS / 24.0

# Shapes: ("rrect", x0, y0, x1, y1, r) | ("circle", cx, cy, r) | ("poly", [(x, y), ...])
#         ("line", [(x, y), ...], width)  (round caps and joins)
# Each op is (mode, shape) with mode "fill" or "hole"; later ops draw over earlier ones.
ICONS = {
    "lc_brayer": [
        ("fill", ("line", [(2.6, 21.0), (14.6, 21.0)], 1.5)),
        ("fill", ("rrect", 2.2, 12.2, 14.8, 18.2, 3.0)),
        ("hole", ("line", [(5.0, 14.2), (12.0, 14.2)], 0.9)),
        ("fill", ("line", [(14.6, 15.2), (17.3, 15.2), (17.3, 10.6)], 1.7)),
        ("fill", ("line", [(17.3, 10.4), (21.2, 4.4)], 3.4)),
    ],
    "lc_peel_sheet": [
        ("fill", ("poly", [(3.5, 2.5), (19.5, 2.5), (19.5, 13.8), (12.8, 20.5), (3.5, 20.5)])),
        ("hole", ("circle", 8.6, 7.6, 2.3)),
        ("hole", ("poly", [(5.4 + 6.6 * k / 24, 17.2 - 3.6 * math.sin(math.pi * k / 24)) for k in range(25)])),
        ("hole", ("line", [(19.5, 13.8), (12.8, 13.8), (12.8, 20.5)], 1.5)),
        ("fill", ("poly", [(18.4, 14.6), (13.6, 19.4), (13.6, 14.6)])),
    ],
    "lc_finished_eye": [
        ("fill", ("poly", [(1.4 + 21.2 * k / 40, 12.0 - 7.4 * math.sin(math.pi * k / 40)) for k in range(41)]
                  + [(22.6 - 21.2 * k / 40, 12.0 + 7.4 * math.sin(math.pi * k / 40)) for k in range(1, 40)])),
        ("hole", ("circle", 12.0, 12.0, 4.6)),
        ("fill", ("circle", 12.0, 12.0, 2.6)),
    ],
    "lc_glasses": [
        ("fill", ("rrect", 1.6, 8.6, 10.6, 16.4, 2.6)),
        ("hole", ("rrect", 3.4, 10.4, 8.8, 14.6, 1.2)),
        ("fill", ("rrect", 13.4, 8.6, 22.4, 16.4, 2.6)),
        ("hole", ("rrect", 15.2, 10.4, 20.6, 14.6, 1.2)),
        ("fill", ("line", [(10.4, 11.2), (12.0, 10.0), (13.6, 11.2)], 1.5)),
        ("fill", ("line", [(1.9, 10.0), (0.9, 7.2)], 1.3)),
        ("fill", ("line", [(22.1, 10.0), (23.1, 7.2)], 1.3)),
    ],
}


def P(x, y):
    return (x * UNIT, y * UNIT)


def draw_shape(d: ImageDraw.ImageDraw, shape, value: int) -> None:
    kind = shape[0]
    if kind == "rrect":
        _, x0, y0, x1, y1, r = shape
        d.rounded_rectangle([P(x0, y0), P(x1, y1)], radius=r * UNIT, fill=value)
    elif kind == "circle":
        _, cx, cy, r = shape
        d.ellipse([P(cx - r, cy - r), P(cx + r, cy + r)], fill=value)
    elif kind == "poly":
        d.polygon([P(x, y) for x, y in shape[1]], fill=value)
    elif kind == "line":
        _, pts, w = shape
        d.line([P(x, y) for x, y in pts], fill=value, width=int(round(w * UNIT)), joint="curve")
        for x, y in (pts[0], pts[-1]):
            r = w / 2
            d.ellipse([P(x - r, y - r), P(x + r, y + r)], fill=value)
    else:
        raise ValueError(kind)


def svg_shape(shape, colour: str) -> str:
    kind = shape[0]
    if kind == "rrect":
        _, x0, y0, x1, y1, r = shape
        return f'<rect x="{x0:g}" y="{y0:g}" width="{x1 - x0:g}" height="{y1 - y0:g}" rx="{r:g}" fill="{colour}"/>'
    if kind == "circle":
        _, cx, cy, r = shape
        return f'<circle cx="{cx:g}" cy="{cy:g}" r="{r:g}" fill="{colour}"/>'
    if kind == "poly":
        pts = " ".join(f"{x:.2f},{y:.2f}" for x, y in shape[1])
        return f'<polygon points="{pts}" fill="{colour}"/>'
    if kind == "line":
        _, pts, w = shape
        p = " ".join(f"{x:g},{y:g}" for x, y in pts)
        return (f'<polyline points="{p}" fill="none" stroke="{colour}" stroke-width="{w:g}" '
                f'stroke-linecap="round" stroke-linejoin="round"/>')
    raise ValueError(kind)


def render(name: str, ops) -> None:
    mask = Image.new("L", (SIZE * SS, SIZE * SS), 0)
    d = ImageDraw.Draw(mask)
    for mode, shape in ops:
        draw_shape(d, shape, 255 if mode == "fill" else 0)
    mask = mask.resize((SIZE, SIZE), Image.LANCZOS)
    out = Image.new("RGBA", (SIZE, SIZE), (255, 255, 255, 0))
    out.putalpha(mask)
    png = ROOT / "Assets/Icons" / f"{name}.png"
    out.save(png)

    body = "\n    ".join(svg_shape(s, "white" if m == "fill" else "black") for m, s in ops)
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="512" height="512">\n'
        f'  <!-- LastCut craft icon: {name}. White is solid, black cuts a hole (see make_icons.py). -->\n'
        f'  <mask id="m">\n    {body}\n  </mask>\n'
        '  <rect width="24" height="24" fill="white" mask="url(#m)"/>\n'
        '</svg>\n'
    )
    svg_dir = ROOT / "tools/icons"
    svg_dir.mkdir(parents=True, exist_ok=True)
    (svg_dir / f"{name}.svg").write_text(svg, encoding="utf-8")
    print(png.relative_to(ROOT), "and", (svg_dir / f"{name}.svg").relative_to(ROOT))


if __name__ == "__main__":
    for icon_name, icon_ops in ICONS.items():
        render(icon_name, icon_ops)
