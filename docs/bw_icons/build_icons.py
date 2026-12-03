"""Draw the Breath & Word app icon and write every file both apps need from it.

    pip install fonttools pillow        (Microsoft Edge does the drawing)
    python docs/bw_icons/build_icons.py [monogram|ampersand|initial|book]

`monogram` is the owner's choice (2026-12-03). The others are kept to try later: run the script
with another name, then rebuild the apps. Letters come out as shapes, so no device needs the font.
Day uses the Selah/Parchment colours, night the Lamplight ones (packages/tokens/src/colors.ts).
"""

import math
import subprocess
import sys
import tempfile
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RES = ROOT / "apps/mobile/android/app/src/main/res"
ASSETS = ROOT / "apps/mobile/assets"
DESKTOP = ROOT / "apps/desktop/src-tauri/icons"
FONTS = ROOT / "node_modules/@expo-google-fonts"
EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"

DAY = {"bg": "#3E6B5E", "ink": "#F7F7F4", "accent": "#E8B96A", "breath": "#A9C7BC"}
NIGHT = {"bg": "#1F1B17", "ink": "#E0A458", "accent": "#F3D6A4", "breath": "#B5803F"}
# One tone with three strengths, for Android's themed icons and iOS's tinted ones.
STRENGTH = {"ink": 1.0, "accent": 0.75, "breath": 0.5}


class Font:
    def __init__(self, path):
        self.font = TTFont(FONTS / path)
        self.glyphs = self.font.getGlyphSet()
        self.cmap = self.font.getBestCmap()
        self.upm = self.font["head"].unitsPerEm

    def letter(self, char, centre, baseline, size, role):
        """One letter as a filled shape, centred on `centre` by its drawn width."""
        glyph = self.glyphs[self.cmap[ord(char)]]
        bounds = BoundsPen(self.glyphs)
        glyph.draw(bounds)
        x0, _, x1, _ = bounds.bounds
        k = size / self.upm
        pen = SVGPathPen(self.glyphs, ntos=lambda n: f"{n:.1f}")
        glyph.draw(TransformPen(pen, (k, 0, 0, -k, centre - (x0 + x1) / 2 * k, baseline)))
        return {"d": pen.getCommands(), "role": role}


def breath(curves, width, role):
    """The breath line: thin at both ends and full in the middle, like a pen stroke."""
    n = 40
    points = []
    for curve in curves:
        for i in range(n):
            t = i / (n - 1)
            u = 1 - t
            points.append([u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d for a, b, c, d in zip(*curve)])
    left, right = [], []
    last = len(points) - 1
    for i, (x, y) in enumerate(points):
        (ax, ay), (bx, by) = points[max(0, i - 2)], points[min(last, i + 2)]
        length = math.hypot(bx - ax, by - ay) or 1
        half = width / 2 * (0.22 + 0.78 * max(0, math.sin(math.pi * i / last)) ** 0.8)
        left.append((x - (by - ay) / length * half, y + (bx - ax) / length * half))
        right.append((x + (by - ay) / length * half, y - (bx - ax) / length * half))
    return {"d": "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in left + right[::-1]) + "Z", "role": role}


def monogram():
    f = Font("literata/600SemiBold/Literata_600SemiBold.ttf")
    return [
        breath([((162, 712), (342, 812), (442, 642), (504, 464)), ((504, 464), (566, 286), (672, 132), (842, 214))], 42, "breath"),
        f.letter("B", 252, 602, 400, "ink"),
        f.letter("W", 730, 602, 385, "ink"),
        f.letter("&", 471, 607, 270, "accent"),
    ]


def ampersand():
    f = Font("cormorant-garamond/600SemiBold/CormorantGaramond_600SemiBold.ttf")
    return [
        breath([((200, 700), (330, 860), (480, 800), (560, 600)), ((560, 600), (640, 400), (700, 190), (850, 270))], 44, "breath"),
        f.letter("&", 505, 748, 690, "ink"),
    ]


def initial():
    f = Font("literata/600SemiBold/Literata_600SemiBold.ttf")
    return [
        f.letter("B", 470, 735, 640, "ink"),
        breath([((170, 720), (330, 880), (500, 790), (590, 560)), ((590, 560), (660, 380), (740, 220), (870, 290))], 46, "accent"),
    ]


def book():
    """The owner's open book with a breath ring (options/book_breath_ring_*.svg), without the glow."""
    return [
        {"d": "M272 308L232 308L232 712L424 712C468 712 496 732 512 756C528 732 556 712 600 712", "role": "ink", "stroke": 32},
        {
            "d": "M272 268C368 268 462 302 512 370C562 318 626 300 684 316C772 340 822 426 812 518C802 606 728 672 600 672"
            "C556 672 528 692 512 716C496 692 468 672 424 672L272 672Z",
            "role": "ink",
            "stroke": 32,
        },
        {"d": "M624 386A110 110 0 1 0 624 606A110 110 0 1 0 624 386Z", "role": "breath", "stroke": 32},
    ]


MARKS = {"monogram": monogram, "ampersand": ampersand, "initial": initial, "book": book}


def svg(mark, colours, background=True, radius=0):
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">']
    if background:
        out.append(f'  <rect width="1024" height="1024" rx="{radius}" fill="{colours["bg"]}"/>')
    for shape in mark:
        colour = colours[shape["role"]]
        paint = (
            f'fill="none" stroke="{colour}" stroke-width="{shape["stroke"]}" stroke-linecap="round" stroke-linejoin="round"'
            if "stroke" in shape
            else f'fill="{colour}"'
        )
        out.append(f'  <path d="{shape["d"]}" {paint}/>')
    return "\n".join(out + ["</svg>", ""])


def vector(mark, one_tone=False):
    """An Android vector. The 1024 tile is the 72 dp a launcher shows of the 108 dp layer."""
    out = [
        "<!-- Written by docs/bw_icons/build_icons.py -->",
        '<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp"'
        ' android:viewportWidth="1536" android:viewportHeight="1536">',
        '  <group android:translateX="256" android:translateY="256">',
    ]
    for shape in mark:
        kind = "stroke" if "stroke" in shape else "fill"
        colour = "#FFFFFF" if one_tone else f'@color/icon_{shape["role"]}'
        paint = f'android:{kind}Color="{colour}"'
        if one_tone:
            paint += f' android:{kind}Alpha="{STRENGTH[shape["role"]]}"'
        if kind == "stroke":
            paint += f' android:strokeWidth="{shape["stroke"]}" android:strokeLineCap="round" android:strokeLineJoin="round"'
        out.append(f'    <path {paint} android:pathData="{shape["d"]}"/>')
    return "\n".join(out + ["  </group>", "</vector>", ""])


def raster(source):
    """Draw an SVG at 1024 px with Edge, keeping transparency."""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        page, shot = Path(tmp, "icon.html"), Path(tmp, "icon.png")
        page.write_text(f"<style>body{{margin:0}}svg{{display:block}}</style>{source}", encoding="utf8")
        subprocess.run(
            [EDGE, "--headless", "--disable-gpu", f"--user-data-dir={tmp}/edge", "--default-background-color=00000000",
             "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1024,1024", f"--screenshot={shot}", page.as_uri()],
            check=True, capture_output=True,
        )
        return Image.open(shot).convert("RGBA").copy()


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf8", newline="\n")


def colours_xml(colours):
    rows = "\n".join(f'  <color name="icon_{role}">{value}</color>' for role, value in colours.items())
    return f"<!-- Written by docs/bw_icons/build_icons.py -->\n<resources>\n{rows}\n</resources>\n"


def main():
    name = sys.argv[1] if len(sys.argv) > 1 else "monogram"
    mark = MARKS[name]()

    # Masters to look at or hand to a printer.
    write(Path(__file__).parent / "app_icon_day.svg", svg(mark, DAY, radius=224))
    write(Path(__file__).parent / "app_icon_night.svg", svg(mark, NIGHT, radius=224))

    # Android: one adaptive icon whose colours have a night set, so a launcher that draws it in
    # dark mode gets the night icon.
    write(RES / "values/icon_colors.xml", colours_xml(DAY))
    write(RES / "values-night/icon_colors.xml", colours_xml(NIGHT))
    write(RES / "drawable/ic_launcher_foreground.xml", vector(mark))
    write(RES / "drawable/ic_launcher_monochrome.xml", vector(mark, one_tone=True))
    adaptive = (
        "<!-- Written by docs/bw_icons/build_icons.py -->\n"
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '  <background android:drawable="@color/icon_bg"/>\n'
        '  <foreground android:drawable="@drawable/ic_launcher_foreground"/>\n'
        '  <monochrome android:drawable="@drawable/ic_launcher_monochrome"/>\n'
        "</adaptive-icon>\n"
    )
    for icon in ("ic_launcher", "ic_launcher_round"):
        write(RES / f"mipmap-anydpi-v26/{icon}.xml", adaptive)

    rounded, circle = raster(svg(mark, DAY, radius=224)), raster(svg(mark, DAY, radius=512))
    for density, px in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
        for icon, image in (("ic_launcher", rounded), ("ic_launcher_round", circle)):  # before Android 8
            image.resize((px, px), Image.LANCZOS).save(RES / f"mipmap-{density}/{icon}.webp", quality=95)

    # iOS: light, dark and tinted, and the layers Expo would use to regenerate Android.
    grey = {role: "#" + f"{round(255 * s):02X}" * 3 for role, s in STRENGTH.items()}
    raster(svg(mark, DAY)).convert("RGB").save(ASSETS / "icon.png")
    raster(svg(mark, NIGHT, background=False)).save(ASSETS / "icon-dark.png")
    raster(svg(mark, grey, background=False)).save(ASSETS / "icon-tinted.png")
    layer = Image.new("RGBA", (1536, 1536))
    layer.alpha_composite(raster(svg(mark, DAY, background=False)), (256, 256))
    layer.resize((1024, 1024), Image.LANCZOS).save(ASSETS / "icon-foreground.png")

    # Desktop: the program's own icon, and the two the open window switches between.
    night = raster(svg(mark, NIGHT, radius=224))
    rounded.save(DESKTOP / "icon.ico", sizes=[(s, s) for s in (16, 20, 24, 32, 40, 48, 64, 128, 256)])
    rounded.resize((128, 128), Image.LANCZOS).save(DESKTOP / "icon-day.png")
    night.resize((128, 128), Image.LANCZOS).save(DESKTOP / "icon-night.png")
    print(f"wrote the {name} icon")


if __name__ == "__main__":
    main()
