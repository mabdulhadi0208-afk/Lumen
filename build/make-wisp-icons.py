#!/usr/bin/env python3
"""Wisp app icons from the 24 masters (1024 x 1024, square, full bleed, no rounded corners):
<colour>-light.png and <colour>-dark.png for the 12 colours below.

  pip install pillow numpy icnsutil
  python3 build/make-wisp-icons.py /path/to/wisp-icons      (the masters; default: assets/wisp-icons, 512 copies)

Writes
  build/icon.png                    1024, violet-light in the macOS shape (824 px squircle, 100 px margin, soft shadow)
  build/icon.icns                   every iconset size, 16 to 1024 (@1x and @2x)
  build/icon.ico, build/nsis/installerIcon.ico, build/nsis/uninstallerIcon.ico   16 to 256, the rounded tile
  assets/wisp-icons/<id>.png        512 copies of the masters, shipped in the app (main reads them)
  assets/wisp-icons/dock/<id>.png   512, the macOS shape, what the Dock and window icons show (app.dock.setIcon)
  pages/icons/<id>.png              128, the squircle tile without margin, for the Settings picker and brand marks
The Finder, Launchpad and Spotlight icon is always violet: the bundle icon is part of the code signature.
"""
import os, sys, math
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COLOURS = ['violet', 'sunset', 'teal', 'emerald', 'rose', 'gold', 'ocean', 'candy', 'berry', 'lime', 'glacier', 'graphite']
MODES = ['light', 'dark']
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'assets', 'wisp-icons')


def squircle_mask(size, tile, k=4):
    """Apple's continuous-corner rounded square: corner radius 0.225 of the side, each corner a superellipse quadrant
    (exponent 2.7) spread over 1.28 times that radius, so the curve eases into the straight edges with no visible join."""
    W = size * k; off = (W - tile * k) / 2; T = tile * k; R = min(T / 2, 0.225 * T * 1.28); n = 2.7; pts = []
    corners = ((off + T - R, off + R, 0), (off + T - R, off + T - R, 1), (off + R, off + T - R, 2), (off + R, off + R, 3))
    for cx, cy, q in corners:
        for i in range(181):
            t = (q - 1) * math.pi / 2 + (math.pi / 2) * i / 180
            ct, st = math.cos(t), math.sin(t)
            pts.append((cx + R * math.copysign(abs(ct) ** (2 / n), ct), cy + R * math.copysign(abs(st) ** (2 / n), st)))
    m = Image.new('L', (W, W), 0); ImageDraw.Draw(m).polygon(pts, fill=255)
    return m.resize((size, size), Image.LANCZOS)


def mac_shape(master, size=1024):
    """Big Sur and later: an 824/1024 squircle tile, a soft shadow (black 30 %, blur 20, 10 px down), transparent outside."""
    s = size / 1024; tile = round(824 * s); off = (size - tile) // 2
    art = master.convert('RGB').resize((tile, tile), Image.LANCZOS)
    mask = squircle_mask(tile, tile)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    sh = Image.new('L', (size, size), 0); sh.paste(mask, (off, off + round(10 * s)))
    sh = sh.filter(ImageFilter.GaussianBlur(20 * s)).point(lambda v: int(v * 0.30))
    out.paste(Image.new('RGBA', (size, size), (0, 0, 0, 255)), (0, 0), sh)
    tile_img = art.convert('RGBA'); tile_img.putalpha(mask)
    out.alpha_composite(tile_img, (off, off))
    return out


def tile_shape(master, size):
    """The squircle tile edge to edge (no margin, no shadow): pickers, brand marks, Windows icons."""
    art = master.convert('RGBA').resize((size, size), Image.LANCZOS)
    art.putalpha(squircle_mask(size, size))
    return art


def main():
    masters = {}
    for c in COLOURS:
        for m in MODES:
            p = os.path.join(SRC, f'{c}-{m}.png')
            if not os.path.exists(p): sys.exit(f'missing master {p}')
            masters[f'{c}-{m}'] = Image.open(p).convert('RGB')
    os.makedirs(os.path.join(ROOT, 'assets', 'wisp-icons', 'dock'), exist_ok=True)
    os.makedirs(os.path.join(ROOT, 'pages', 'icons'), exist_ok=True)
    for k, im in masters.items():
        if os.path.abspath(SRC) != os.path.abspath(os.path.join(ROOT, 'assets', 'wisp-icons')):
            im.resize((512, 512), Image.LANCZOS).save(os.path.join(ROOT, 'assets', 'wisp-icons', k + '.png'), optimize=True)
        mac_shape(im, 512).save(os.path.join(ROOT, 'assets', 'wisp-icons', 'dock', k + '.png'), optimize=True)
        tile_shape(im, 128).save(os.path.join(ROOT, 'pages', 'icons', k + '.png'), optimize=True)
    v = masters['violet-light']
    big = mac_shape(v, 1024); big.save(os.path.join(ROOT, 'build', 'icon.png'), optimize=True)
    # the .icns: every iconset size (16, 32, 64, 128, 256, 512, 1024 pixels), each drawn at its own size
    try:
        from icnsutil import IcnsFile
        icns = IcnsFile()
        tmp = os.path.join(ROOT, 'build', '.iconset'); os.makedirs(tmp, exist_ok=True)
        for key, px in (('ic04', 16), ('ic05', 32), ('ic11', 32), ('ic12', 64), ('ic07', 128), ('ic13', 256),
                        ('ic08', 256), ('ic14', 512), ('ic09', 512), ('ic10', 1024)):
            f = os.path.join(tmp, f'{key}.png')
            (big if px == 1024 else mac_shape(v, px) if px >= 64 else big.resize((px, px), Image.LANCZOS)).save(f)
            icns.add_media(key, file=f)
        icns.write(os.path.join(ROOT, 'build', 'icon.icns'))
        for f in os.listdir(tmp): os.remove(os.path.join(tmp, f))
        os.rmdir(tmp)
    except ImportError:
        print('icnsutil is not installed (pip install icnsutil): build/icon.icns not written')
    # Windows: the rounded tile, 16 to 256
    win = tile_shape(v, 256)
    for p in ('build/icon.ico', 'build/nsis/installerIcon.ico', 'build/nsis/uninstallerIcon.ico'):
        win.save(os.path.join(ROOT, p), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print('wrote', len(masters), 'icons')


if __name__ == '__main__':
    main()
