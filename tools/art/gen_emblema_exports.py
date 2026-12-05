#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_emblema_exports.py — Pasada de rasterización del emblema seleccionado.

Orden del propietario (2026-12-05, commit f26ffe6): el emblema del barrio
(`brand/logos/nemesis-cuba-emblem-selected.svg`) es el emblema principal y el
SVG «debe ser la fuente para futuras exportaciones PNG, ICO, iconos PWA y
piezas de marketing». Esta pasada ejecuta esa rasterización:

  1. Exportaciones PNG del vector a 16-1024 px (fondo transparente).
  2. Variantes monocromas (marfil y petróleo) para fondos de alto/bajo contraste.
  3. Iconos PWA: 192, 512 y maskable-512 (zona segura 80%).
  4. Favicon dedicado 16×16 (silueta propia, no reducción) + ICO multiresolución.
  5. Hoja de contacto para revisión humana (`assets/previews/`).
  6. Registro de todos los recursos en `assets/catalog/ASSET_CATALOG.json`.

Reproducción: python3 tools/art/gen_emblema_exports.py (Pillow + cairosvg).
Idempotente: vuelve a ejecutar limpio (borra y regenera sus salidas).
"""
import io
import json
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.dirname(__file__))
import nmart  # noqa: E402

try:
    import cairosvg
except ImportError:
    sys.exit("cairosvg requerido: pip install cairosvg")

# Paleta del emblema seleccionado (BRAND.md §9)
PETROLEO = (6, 56, 75)      # #06384b  azul petróleo
MARFIL = (247, 236, 215)    # #f7ecd7  marfil
NARANJA = (240, 120, 50)    # #f07832  naranja cálido

SVG_MASTER = os.path.join(ROOT, "brand/logos/nemesis-cuba-emblem-selected.svg")
EXPORTS = os.path.join(ROOT, "brand/logos/exports")
PREVIEWS = os.path.join(ROOT, "assets/previews")
CATALOG = os.path.join(ROOT, "assets/catalog/ASSET_CATALOG.json")

EMBLEM_SIZES = [16, 32, 48, 64, 128, 192, 256, 512, 1024]
FAVICON_SIZES = [16, 32, 48, 64, 128, 192, 256, 512]
PAL_EMblema = {"P": PETROLEO, "M": MARFIL, "O": NARANJA}


# ---------------------------------------------------------------- rasterización
def render_svg(size, fills=None):
    """Rasteriza el maestro SVG a `size` px (RGBA, fondo transparente).
    `fills` permite sustituir la paleta (variantes monocromas)."""
    svg = open(SVG_MASTER, encoding="utf-8").read()
    if fills:
        for old, new in fills.items():
            svg = svg.replace(old, new)
    png = cairosvg.svg2png(bytestring=svg.encode("utf-8"),
                           output_width=size, output_height=size)
    return Image.open(io.BytesIO(png)).convert("RGBA")


def mono_variant(size, color):
    """Silueta monocroma: todo píxel visible toma `color` conservando su alfa."""
    im = render_svg(size)
    px = im.load()
    for j in range(im.size[1]):
        for i in range(im.size[0]):
            r, g, b, a = px[i, j]
            if a > 0:
                px[i, j] = color + (a,)
    return im


def app_icon(size, maskable=False):
    """Icono PWA: cuadrado petróleo + emblema centrado en zona segura."""
    bg = Image.new("RGBA", (size, size), PETROLEO + (255,))
    inner = int(size * (0.60 if maskable else 0.78))
    emb = render_svg(inner)
    if not maskable:
        # esquinas redondeadas (convención de los app-icon existentes: radio
        # ~26% del lado ⇒ ~5,8% de píxeles transparentes, superan la política
        # de alfa de brand/logos/)
        r = max(4, int(size * 0.26))
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=255)
        bg.putalpha(mask)
    bg.alpha_composite(emb, ((size - inner) // 2, (size - inner) // 2))
    return bg


# ---------------------------------------------------------------- favicon 16×16
def favicon_canvas():
    """Favicon DEDICADO 16×16 (silueta propia, no reducción del vector):
    casa pentagonal petróleo con interior marfil, sol naranja naciente y
    camino compartido naranja en la base. Sigue la convención de
    `gen_muestra_identidad.py::favicon`."""
    c = nmart.mk(16, 16, ".")
    # tejado: filas 0..5, el contorno se abre desde el pico (x7-8); interior
    # sólido desde la fila 1 (techo macizo, silueta simétrica)
    for y in range(0, 6):
        left, right = 7 - y, 8 + y          # bordes del tejado en esta fila
        nmart.px(c, left, y, "P")
        nmart.px(c, right, y, "P")
        if y >= 1:                           # interior del tejado
            for x in range(left + 1, right):
                nmart.px(c, x, y, "M")
    # sol naciente (semicírculo escalonado, filas 3..5)
    for x in range(7, 9):
        nmart.px(c, x, 3, "O")
    for x in range(6, 10):
        nmart.px(c, x, 4, "O")
    for x in range(6, 10):
        nmart.px(c, x, 5, "O")
    # muros: filas 6..15, paredes en x2 y x13
    for y in range(6, 16):
        nmart.px(c, 2, y, "P")
        nmart.px(c, 13, y, "P")
        for x in range(3, 13):
            nmart.px(c, x, y, "M")
    # fachadas: ventanas verticales (pares de columnas petróleo, filas 6..10)
    for y in range(6, 11):
        for x in (4, 5, 10, 11):
            nmart.px(c, x, y, "P")
    # fila 11: separación marfil entre fachadas y camino (revisión VLM:
    # sol y camino deben leerse como elementos distintos)
    # camino compartido: cuña naranja que se abre hacia abajo (filas 12..15)
    for x in range(6, 10):
        nmart.px(c, x, 12, "O")
    for x in range(5, 11):
        nmart.px(c, x, 13, "O")
    for x in range(4, 12):
        nmart.px(c, x, 14, "O")
    for x in range(3, 13):
        nmart.px(c, x, 15, "O")
    return c


# ---------------------------------------------------------------- hoja contacto
def checkerboard(w, h, cell=16, c1=(255, 255, 255), c2=(232, 232, 232)):
    im = Image.new("RGB", (w, h), c1)
    dr = ImageDraw.Draw(im)
    for j in range(0, h, cell):
        for i in range(0, w, cell):
            if (i // cell + j // cell) % 2:
                dr.rectangle([i, j, i + cell - 1, j + cell - 1], fill=c2)
    return im


def contact_sheet(paths):
    """Hoja de contacto del emblema para la revisión humana del titular.
    Rejilla fija: 3 filas (fondos / escala / variantes) con canales de 64 px
    y etiquetas cortas para no invadir la columna vecina."""
    W, H = 1180, 980
    im = Image.new("RGB", (W, H), (6, 56, 75))
    dr = ImageDraw.Draw(im)
    title_f = nmart.ui_font(30, bold=True)
    label_f = nmart.ui_font(16)
    small_f = nmart.ui_font(13)

    def label(xy, text, f=small_f, fill=(157, 179, 173)):
        dr.text(xy, text, font=f, fill=fill)

    label((40, 26), "EMBLEMA SELECCIONADO — NÉMESIS CUBA (barrio · sol · camino)", title_f, (247, 236, 215))
    label((40, 66), "maestro: brand/logos/nemesis-cuba-emblem-selected.svg · petróleo #06384b · marfil #f7ecd7 · naranja #f07832")

    # ---- fila 1: 256 px sobre tres fondos (damas = transparencia)
    y1 = 100
    emb256 = render_svg(256)
    tiles = [("transparente", None), ("marfil", (247, 236, 215)), ("petróleo", (6, 56, 75))]
    tile_notes = {"transparente": "", "marfil": " (marco destaca)", "petróleo": " (marco se funde)"}
    for k, (name, bg) in enumerate(tiles):
        x = 40 + k * 360                       # 280 px tile + 80 canal
        base = checkerboard(280, 280, 14) if bg is None else Image.new("RGB", (280, 280), bg)
        base = base.convert("RGBA")
        base.alpha_composite(emb256, (12, 12))
        im.paste(base.convert("RGB"), (x, y1))
        label((x, y1 + 288), f"256 px · fondo {name}{tile_notes[name]}")

    # ---- fila 2: escala real (16..256) con base alineada + favicon dedicado
    # (el emblema ocupa ~77% de su lienzo: margen de seguridad del maestro SVG)
    y2b = 680                                   # línea base común (suelo)
    label((40, 430), "ESCALA REAL (lienzo; el arte lleva margen del maestro)")
    x = 40
    for n in (16, 32, 48, 64, 128, 256):
        e = render_svg(n)
        im.paste(e.convert("RGB"), (x, y2b - n))
        label((x, y2b + 10), f"{n} px")
        x += n + 64
    # favicon dedicado: ×6 (96 px) y a tamaño real (16 px)
    fav = nmart.to_img(favicon_canvas(), pal=PAL_EMblema)
    fav_big = fav.resize((96, 96), Image.NEAREST)
    im.paste(fav_big.convert("RGB"), (x, y2b - 96))
    label((x, y2b + 10), "favicon ×6")
    im.paste(fav.convert("RGB"), (x + 140, y2b - 16))
    label((x + 128, y2b + 10), "real 16")

    # ---- fila 3: variantes y usos (5 tiles de 120 + canal 64)
    y3 = 730
    xs = [40, 224, 408, 592, 776]
    mono_m = mono_variant(120, MARFIL)
    im.paste(Image.new("RGB", (120, 120), (6, 56, 75)), (xs[0], y3))
    im.paste(mono_m.convert("RGB"), (xs[0], y3), mono_m)
    label((xs[0], y3 + 128), "mono marfil")
    mono_p = mono_variant(120, PETROLEO)
    im.paste(Image.new("RGB", (120, 120), (247, 236, 215)), (xs[1], y3))
    im.paste(mono_p.convert("RGB"), (xs[1], y3), mono_p)
    label((xs[1], y3 + 128), "mono petróleo")
    a192 = app_icon(192).resize((120, 120), Image.LANCZOS)
    im.paste(a192.convert("RGB"), (xs[2], y3))
    label((xs[2], y3 + 128), "PWA 192")
    a512 = app_icon(512).resize((120, 120), Image.LANCZOS)
    im.paste(a512.convert("RGB"), (xs[3], y3))
    label((xs[3], y3 + 128), "PWA 512")
    m512 = app_icon(512, maskable=True).resize((120, 120), Image.LANCZOS)
    im.paste(m512.convert("RGB"), (xs[4], y3))
    label((xs[4], y3 + 128), "maskable (60% zona)")

    # ---- pie (debajo de todo el contenido)
    label((40, 940), "REVIEW_REQUIRED — rasterización del emblema elegido por el titular (2026-12-05); nada se marca APPROVED sin su revisión.")
    out = os.path.join(PREVIEWS, "hoja-emblema-seleccionado.png")
    im.save(out, "PNG")
    return out


# ---------------------------------------------------------------- catálogo
def registro(id_, path, category, formato, dims, estado, notas, extra=None):
    rec = {
        "id": id_,
        "name": os.path.basename(path),
        "path": path,
        "category": category,
        "formato": formato,
        "estado": estado,
        "procedencia": "original (emblema elegido por el titular; SVG maestro f26ffe6)",
        "licencia": "propietario (proyecto)",
        "notas": notas,
    }
    if dims:
        rec["dimensions"] = dims
    if extra:
        rec.update(extra)
    return rec


def registrar(registros):
    cat = json.load(open(CATALOG, encoding="utf-8"))
    before = len(cat["recursos"])
    ids = {r["id"] for r in registros}
    cat["recursos"] = [r for r in cat["recursos"] if r["id"] not in ids]
    cat["recursos"].extend(registros)
    cat["recursos"].sort(key=lambda r: (r["category"], r["id"]))
    cat["total_recursos"] = len(cat["recursos"])
    cat["version"] = "2026-12-06.1"
    with open(CATALOG, "w", encoding="utf-8") as fh:
        json.dump(cat, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    return before, len(cat["recursos"])


# ---------------------------------------------------------------- principal
def main():
    if not os.path.isfile(SVG_MASTER):
        sys.exit(f"maestro no encontrado: {SVG_MASTER}")
    os.makedirs(EXPORTS, exist_ok=True)
    os.makedirs(PREVIEWS, exist_ok=True)
    reg = []

    # 1) exportaciones del vector (transparente)
    for n in EMBLEM_SIZES:
        p = f"brand/logos/exports/nemesis-cuba-emblem-{n}.png"
        render_svg(n).save(os.path.join(ROOT, p), "PNG")
        reg.append(registro(f"BRD-EMBLEM-{n:03d}", p, "brand/emblem", "PNG",
                            f"{n}x{n}", "REVIEW_REQUIRED",
                            f"emblema seleccionado, raster del maestro SVG a {n} px"))

    # 2) monocromas
    for tag, color in (("mono-marfil", MARFIL), ("mono-petroleo", PETROLEO)):
        for n in (48, 512):
            p = f"brand/logos/exports/nemesis-cuba-emblem-{tag}-{n}.png"
            mono_variant(n, color).save(os.path.join(ROOT, p), "PNG")
            reg.append(registro(f"BRD-EMBLEM-{tag}-{n}", p, "brand/emblem", "PNG",
                                f"{n}x{n}", "REVIEW_REQUIRED",
                                f"variante monocroma {'marfil #f7ecd7 (fondos oscuros)' if tag=='mono-marfil' else 'petróleo #06384b (fondos claros)'}"))

    # 3) iconos PWA
    for n in (192, 512):
        p = f"brand/logos/exports/nemesis-cuba-emblem-app-{n}.png"
        app_icon(n).save(os.path.join(ROOT, p), "PNG")
        reg.append(registro(f"BRD-EMBLEM-app-{n}", p, "brand/emblem", "PNG",
                            f"{n}x{n}", "REVIEW_REQUIRED",
                            f"icono PWA {n} px: emblema al 78% sobre fondo petróleo, esquinas redondeadas"))
    p = "brand/logos/exports/nemesis-cuba-emblem-app-maskable-512.png"
    app_icon(512, maskable=True).save(os.path.join(ROOT, p), "PNG")
    reg.append(registro("BRD-EMBLEM-app-maskable-512", p, "brand/emblem", "PNG",
                        "512x512", "REVIEW_REQUIRED",
                        "icono PWA maskable: emblema al 60% (zona segura 80%), cuadrado opaco"))

    # 4) favicon dedicado + ICO multiresolución
    fc = favicon_canvas()
    for n in FAVICON_SIZES:
        p = f"brand/logos/exports/nemesis-cuba-emblem-favicon-{n}.png"
        nmart.upscale(fc, n // 16, pal=PAL_EMblema).resize((n, n), Image.NEAREST).save(
            os.path.join(ROOT, p), "PNG")
        reg.append(registro(f"BRD-EMBLEM-favicon-{n}", p, "brand/emblem", "PNG",
                            f"{n}x{n}", "REVIEW_REQUIRED",
                            "favicon dedicado 16×16 (silueta propia) escalado nearest"))
    p = "brand/logos/exports/nemesis-cuba-emblem-favicon.ico"
    frames = [nmart.upscale(fc, n // 16, pal=PAL_EMblema).resize((n, n), Image.NEAREST)
              for n in (16, 32, 48, 64, 128, 256)]
    frames[0].save(os.path.join(ROOT, p), "ICO",
                   sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    reg.append(registro("BRD-EMBLEM-favicon-ico", p, "brand/emblem", "ICO",
                        "16-256 multires", "REVIEW_REQUIRED",
                        "favicon.ico multiresolución generado desde la silueta dedicada"))

    # 5) maestros SVG del emblema (los añadió el titular sin registrar → auditoría)
    reg.append(registro("BRD-EMBLEM-MASTER-001", "brand/logos/nemesis-cuba-emblem-selected.svg",
                        "brand/emblem-master", "SVG", "1024x1024 (viewBox)", "REVIEW_REQUIRED",
                        "maestro vectorial del emblema ELEGIDO por el titular (commit f26ffe6, 2026-12-05)"))
    reg.append(registro("BRD-EMBLEM-MASTER-002", "brand/logos/favicon.svg",
                        "brand/emblem-master", "SVG", "1024x1024 (viewBox)", "REVIEW_REQUIRED",
                        "copia del emblema como favicon vectorial del sitio (commit 5428658)"))

    # 6) hoja de contacto (previews: exenta de registro por política)
    hoja = contact_sheet([os.path.join(ROOT, r["path"]) for r in reg])

    before, after = registrar(reg)
    print(f"exportaciones: {len(reg)} recursos registrados")
    print(f"catálogo: {before} -> {after}")
    print(f"hoja de contacto: {hoja}")
    print("hecho")


if __name__ == "__main__":
    main()
