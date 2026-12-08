"""
Rx Voice logo: the "sound capsule" (teal half with Rx, white half with three sound lines).
Writes the logo SVGs and every Android icon / splash PNG from one definition.

    python3 mvp/brand/make-icons.py        (needs: fonttools, playwright with chromium)

"Rx" is converted to outlines (Liberation Serif Bold Italic) so it looks the same everywhere.
"""
import asyncio, base64, os, pathlib
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = pathlib.Path(__file__).resolve().parent
MVP = ROOT.parent
RES = MVP / 'android/app/src/main/res'
FONT = '/usr/share/fonts/truetype/liberation/LiberationSerif-BoldItalic.ttf'
TEAL, LINE = '#0F766E', '#DCE4E3'


def rx_path(cx, baseline, size):
    """'Rx' as one SVG path, centred on cx, sitting on baseline, at font size `size` (design units)."""
    f = TTFont(FONT)
    gs, cmap, hmtx = f.getGlyphSet(), f.getBestCmap(), f['hmtx']
    s = size / f['head'].unitsPerEm
    names = [cmap[ord(c)] for c in 'Rx']
    width = sum(hmtx[n][0] for n in names) * s
    pen = SVGPathPen(gs)
    x = cx - width / 2
    for n in names:
        gs[n].draw(TransformPen(pen, (s, 0, 0, -s, x, baseline)))
        x += hmtx[n][0] * s
    return pen.getCommands()


RX = rx_path(35.5, 55.5, 15)

# The capsule, in a 100 x 100 design box, centred on (50, 50). Reaches 36.5 units from the centre.
MARK = f'''<g transform="rotate(-35 50 50)">
<rect x="16" y="35" width="68" height="30" rx="15" fill="#FFFFFF" stroke="{TEAL}" stroke-width="5"/>
<path d="M31 35h19v30H31a15 15 0 0 1 0-30z" fill="{TEAL}"/>
<path d="{RX}" fill="#FFFFFF"/>
<rect x="57.2" y="45.5" width="3.6" height="9" rx="1.8" fill="{TEAL}"/>
<rect x="63.7" y="42" width="3.6" height="16" rx="1.8" fill="{TEAL}"/>
<rect x="70.2" y="44.5" width="3.6" height="11" rx="1.8" fill="{TEAL}"/>
</g>'''


def svg(w, h, body, bg=None):
    back = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{back}{body}</svg>'


def placed(cx, cy, radius):
    """The mark centred at (cx, cy), scaled so its farthest point is `radius` from the centre."""
    k = radius / 36.5
    return f'<g transform="translate({cx} {cy}) scale({k}) translate(-50 -50)">{MARK}</g>'


ICON = svg(100, 100, f'<rect x="0.75" y="0.75" width="98.5" height="98.5" rx="24" fill="#FFFFFF" stroke="{LINE}" stroke-width="1.5"/>' + MARK)
ROUND = svg(100, 100, f'<circle cx="50" cy="50" r="49.25" fill="#FFFFFF" stroke="{LINE}" stroke-width="1.5"/>' + placed(50, 50, 33))
SQUARE = svg(100, 100, f'<rect width="100" height="100" rx="22" fill="#FFFFFF"/>' + placed(50, 50, 36.5))
# Adaptive icon foreground: 108 x 108, the launcher may crop to a 66-wide safe circle, so radius 31.
FOREGROUND = svg(108, 108, placed(54, 54, 31))


async def main():
    from playwright.async_api import async_playwright
    (ROOT / 'rx-voice-icon.svg').write_text(ICON)
    (ROOT / 'rx-voice-mark.svg').write_text(svg(100, 100, MARK))
    (MVP / 'www/icon.svg').write_text(ICON)
    jobs = []
    for d, n in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
        jobs += [(SQUARE, 48 * n, 48 * n, f'mipmap-{d}/ic_launcher.png'),
                 (ROUND, 48 * n, 48 * n, f'mipmap-{d}/ic_launcher_round.png'),
                 (FOREGROUND, 108 * n, 108 * n, f'mipmap-{d}/ic_launcher_foreground.png')]
    for f in sorted(RES.glob('drawable*/splash.png')):
        from PIL import Image
        w, h = Image.open(f).size
        r = min(w, h) * 0.22
        jobs.append((svg(w, h, placed(w / 2, h / 2, r), bg='#FFFFFF'), w, h, str(f.relative_to(RES))))
    jobs.append((ICON, 512, 512, None))  # a large PNG of the logo for sharing
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page()
        for src, w, h, out in jobs:
            w, h = int(round(w)), int(round(h))
            await pg.set_viewport_size({'width': w, 'height': h})
            body = src.replace('<svg ', f'<svg style="display:block;width:{w}px;height:{h}px" ', 1)
            await pg.set_content(f'<html><body style="margin:0;background:transparent">{body}</body></html>')
            png = await pg.screenshot(omit_background=True, clip={'x': 0, 'y': 0, 'width': w, 'height': h})
            (RES / out if out else ROOT / 'rx-voice-icon-512.png').write_bytes(png)
        await b.close()
    print('wrote', len(jobs), 'images')

asyncio.run(main())
