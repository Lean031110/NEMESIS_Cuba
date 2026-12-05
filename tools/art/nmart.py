#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
nmart.py — Librería de pixel art de NÉMESIS CUBA.
Fuente editable de todos los recursos generados por código.
Canvas = lista de listas de caracteres (mapa de píxeles).

Principios (orden del propietario 2026-12-04):
  - píxeles definidos, contornos limpios, paletas controladas;
  - alfa 0 real fuera de la silueta de objetos independientes;
  - escalado nearest-neighbor, jamás interpolado;
  - sin blur, sin antialiasing, sin degradados fotográficos.
"""
import os
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------- paleta base
# Brand (brand/palettes/palette-tokens.json) + juego (doc 24 §3)
PAL = {
    # brand
    "D": (13, 47, 56),    # deep
    "T": (18, 96, 107),   # teal
    "E": (31, 127, 138),  # sea
    "G": (227, 176, 75),  # gold
    "U": (242, 193, 78),  # sun
    "C": (246, 234, 210), # cream
    "R": (209, 96, 63),   # coral
    "I": (8, 24, 29),     # ink
    # juego
    "g": (78, 156, 85),   # verde palma
    "b": (47, 125, 85),   # verde botella
    "l": (168, 198, 106), # verde lima
    "o": (217, 160, 102), # ocre
    "a": (63, 93, 140),   # añil
    "t": (185, 92, 63),   # terracota
    "p": (232, 160, 168), # rosa colonial
    "P": (23, 65, 75),    # petróleo
    "n": (27, 42, 74),    # noche índigo
    "N": (17, 26, 44),    # noche profunda
    "q": (72, 167, 173),  # agua clara
    "m": (207, 227, 216), # espuma
    # neutros de dibujo
    "k": (34, 32, 38),    # casi negro (contorno/pelo)
    "w": (240, 240, 240), # blanco
    "f": (126, 122, 118), # gris cálido medio
    "F": (170, 166, 160), # gris claro
    "x": (86, 84, 84),    # gris oscuro
    "e": (215, 197, 164), # beige sombra de crema (guayabera)
    # pieles
    "1": (244, 199, 158), # clara
    "2": (198, 137, 88),  # media
    "3": (142, 92, 54),   # morena
    "4": (96, 62, 38),    # oscura
    "5": (60, 40, 27),    # muy oscura
}


def mk(w, h, ch="."):
    return [[ch] * w for _ in range(h)]


def dims(c):
    return (len(c[0]), len(c)) if c else (0, 0)


def px(c, x, y, ch):
    if 0 <= y < len(c) and 0 <= x < len(c[0]):
        c[y][x] = ch


def rect(c, x, y, w, h, ch):
    for j in range(y, y + h):
        for i in range(x, x + w):
            px(c, i, j, ch)


def line(c, x0, y0, x1, y1, ch):
    dx, dy = abs(x1 - x0), abs(y1 - y0)
    sx = 1 if x0 < x1 else -1
    sy = 1 if y0 < y1 else -1
    err = dx - dy
    while True:
        px(c, x0, y0, ch)
        if (x0, y0) == (x1, y1):
            break
        e2 = 2 * err
        if e2 > -dy:
            err -= dy; x0 += sx
        if e2 < dx:
            err += dx; y0 += sy


def ellipse_fill(c, cx, cy, rx, ry, ch):
    for j in range(cy - ry, cy + ry + 1):
        for i in range(cx - rx, cx + rx + 1):
            if ((i - cx) / max(rx, 0.001)) ** 2 + ((j - cy) / max(ry, 0.001)) ** 2 <= 1.05:
                px(c, i, j, ch)


def from_map(rows, pal=None):
    """rows: lista de strings; '.' (u ' ') = transparente."""
    pal = pal or PAL
    h, w = len(rows), max(len(r) for r in rows)
    c = mk(w, h)
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            if ch in (".", " "):
                c[j][i] = "."
            else:
                c[j][i] = ch if ch in pal else "."
    return c


def to_img(c, pal=None, bg=None):
    pal = pal or PAL
    w, h = dims(c)
    mode = "RGBA" if bg is None else "RGB"
    im = Image.new(mode, (w, h), bg if bg is not None else (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    for j in range(h):
        for i in range(w):
            ch = c[j][i]
            if ch == ".":
                continue
            col = pal.get(ch)
            if col is None:
                continue
            if bg is None:
                col = tuple(col) + (255,)
            dr.point((i, j), col)
    return im


def save(c, path, pal=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im = to_img(c, pal=pal)
    im.save(path, "PNG")
    return path


def upscale(c, n, pal=None):
    """nearest-neighbor: 1 píxel de mapa -> n×n reales."""
    pal = pal or PAL
    w, h = dims(c)
    im = Image.new("RGBA", (w * n, h * n), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    for j in range(h):
        for i in range(w):
            ch = c[j][i]
            if ch == ".":
                continue
            col = tuple(pal.get(ch, (255, 0, 255))) + (255,)
            dr.rectangle([i * n, j * n, i * n + n - 1, j * n + n - 1], fill=col)
    return im


def compose(base, top, x, y):
    """copia 'top' sobre 'base' (listas de chars) en (x, y)."""
    bh, bw = len(base), len(base[0])
    tw, th = dims(top)
    for j in range(th):
        for i in range(tw):
            if 0 <= y + j < bh and 0 <= x + i < bw:
                if top[j][i] != ".":
                    base[y + j][x + i] = top[j][i]
    return base


def shadow_ellipse(w=16, h=4, alpha=70):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    for j in range(h):
        for i in range(w):
            dx = (i - (w - 1) / 2) / max(w / 2 - 0.5, 0.001)
            dy = (j - (h - 1) / 2) / max(h / 2 - 0.5, 0.001)
            if dx * dx + dy * dy <= 1.02:
                dr.point((i, j), (20, 26, 32, alpha))
    return im


def to_gif(frames, path, ms=120, loop=0):
    """frames: imágenes PIL RGBA (mismo tamaño)."""
    ims = [f.convert("RGBA") for f in frames]
    base = ims[0]
    base.save(path, "GIF", save_all=True, append_images=ims[1:], duration=ms, loop=loop, disposal=2)
    return path


# ------------------------------------------------------------- fuente pixel 5×7
# matriz 5×7 por letra (solo las necesarias) — tipografía de MARCA, no de UI.
FONT57 = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
    "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "I": ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    " ": ["00000"] * 7,
    "É": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
}


def draw_text57(c, text, x, y, ch, spacing=1):
    """dibuja texto en pixel font 5×7 sobre canvas; devuelve ancho usado."""
    cx = x
    for lt in text.upper():
        g = FONT57.get(lt)
        if g is None:
            g = FONT57[" "]
        for j, row in enumerate(g):
            for i, v in enumerate(row):
                if v == "1":
                    px(c, cx + i, y + j, ch)
        cx += 5 + spacing
    return cx - x - spacing


def text57_width(text, spacing=1):
    return sum(5 + spacing for _ in text) - spacing


# ---------------------------------------------------------------- SVG master
def map_to_svg(rows, pal, path, pxsize=8, title=""):
    """SVG editable: 1 rect por píxel. Fuente maestra del arte."""
    pal = pal or PAL
    h, w = len(rows), max(len(r) for r in rows)
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w * pxsize}" height="{h * pxsize}" '
           f'viewBox="0 0 {w} {h}" shape-rendering="crispEdges">']
    if title:
        out.append(f"<title>{title}</title>")
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            if ch in (".", " "):
                continue
            col = pal.get(ch)
            if col is None:
                continue
            rgb = "#%02x%02x%02x" % col
            out.append(f'<rect x="{i}" y="{j}" width="1" height="1" fill="{rgb}"/>')
    out.append("</svg>")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf-8").write("\n".join(out))
    return path


# ------------------------------------------------------------- texto UI (doc 47)
_FONT_CACHE = {}


def ui_font(size=16, bold=False):
    """Tipografía de interfaz: sans-serif legible del sistema (doc 47 §2.3)."""
    key = (size, bold)
    if key not in _FONT_CACHE:
        if bold:
            paths = ("/usr/share/fonts/truetype/chinese/NotoSansSC-Bold.ttf",
                      "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
        else:
            paths = ("/usr/share/fonts/truetype/chinese/NotoSansSC-Regular.ttf",
                      "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
        for p in paths:
            if os.path.exists(p):
                _FONT_CACHE[key] = ImageFont.truetype(p, size)
                break
        else:
            _FONT_CACHE[key] = ImageFont.load_default()
    return _FONT_CACHE[key]


def wrap_text(text, font, max_w):
    """Divide texto en líneas que caben en max_w píxeles."""
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if font.getlength(t) <= max_w:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def draw_text_ui(dr, xy, text, size=16, fill=(246, 234, 210), anchor=None, bold=False):
    f = ui_font(size, bold)
    dr.text(xy, text, font=f, fill=fill, anchor=anchor)
    return f
