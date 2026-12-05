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
Idempotente: re-ejecutar regenera sus salidas sin cambiar versión del
catálogo ni crear registros (el catálogo se escribe SOLO si el contenido
cambia, vía tools/art/catalog_io.py).
"""
import io
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.dirname(__file__))
import nmart  # noqa: E402
import catalog_io  # noqa: E402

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
CATALOG_RELPATH = "assets/catalog/ASSET_CATALOG.json"
CATALOG = os.path.join(ROOT, CATALOG_RELPATH)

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


def tile_damero(rgba, margen=8, celda=8):
    """Recurso con transparencia compuesto sobre DAMERO: los píxeles
    transparentes se ven como tablero, nunca como fondo opaco/negro."""
    lado = max(rgba.width, rgba.height) + margen * 2
    t = checkerboard(lado, lado, celda).convert("RGBA")
    t.alpha_composite(rgba, ((lado - rgba.width) // 2, (lado - rgba.height) // 2))
    return t.convert("RGB")


def tile_mixto(rgba, fondo_solido, lado=120, celda=8):
    """Mitad izquierda fondo sólido (contraste) + mitad derecha damero
    (transparencia real visible), para variantes que se usan sobre fondos
    distintos. El recurso se reduce a lado-28 para que el damero quede
    visible ALREDEDOR del icono y no quede tapado."""
    t = Image.new("RGB", (lado, lado), fondo_solido)
    t.paste(checkerboard(lado // 2, lado, celda), (lado // 2, 0))
    t = t.convert("RGBA")
    r = rgba.resize((lado - 28, lado - 28), Image.LANCZOS)
    t.alpha_composite(r, ((lado - r.width) // 2, (lado - r.height) // 2))
    return t.convert("RGB")


def contact_sheet():
    """Hoja de contacto del emblema para la revisión humana del titular.
    Rejilla fija: 3 filas (fondos / escala / variantes) con canales de 64 px.
    Regla de la revisión del 2026-12-05: TODO recurso con transparencia se
    compone sobre DAMERO (o mitad damero + mitad sólida para contraste);
    los iconos transparentes nunca deben parecer fondos opacos/negros."""
    W, H = 1180, 980
    im = Image.new("RGB", (W, H), (6, 56, 75))
    dr = ImageDraw.Draw(im)
    title_f = nmart.ui_font(30, bold=True)
    label_f = nmart.ui_font(16)
    small_f = nmart.ui_font(13)

    def label(xy, text, f=small_f, fill=(214, 226, 222)):
        dr.text(xy, text, font=f, fill=fill)

    label((40, 26), "EMBLEMA SELECCIONADO — NÉMESIS CUBA (barrio · sol · camino)", title_f, (247, 236, 215))
    label((40, 66), "maestro: brand/logos/nemesis-cuba-emblem-selected.svg · petróleo #06384b · marfil #f7ecd7 · naranja #f07832")
    label((40, 84), "damero = transparencia real · fondo sólido = contraste · variantes inferiores mostradas a 120 px")

    # ---- fila 1: 256 px sobre tres fondos (damero = transparencia)
    y1 = 108
    emb256 = render_svg(256)
    tiles = [("damero (transparencia)", None), ("marfil", (247, 236, 215)), ("petróleo", (6, 56, 75))]
    tile_notes = {"damero (transparencia)": "", "marfil": " · marco destaca", "petróleo": " · marco se funde"}
    for k, (name, bg) in enumerate(tiles):
        x = 40 + k * 360
        base = checkerboard(280, 280, 14) if bg is None else Image.new("RGB", (280, 280), bg)
        base = base.convert("RGBA")
        base.alpha_composite(emb256, (12, 12))
        im.paste(base.convert("RGB"), (x, y1))
        label((x, y1 + 288), f"256 px · {name}{tile_notes[name]}")

    # ---- fila 2: escala real (16..256) sobre damero + favicon dedicado
    y2b = 700                                   # línea base común (suelo); separada de las
                                                # etiquetas de la fila 1 (sin solapes, ronda VLM 3)
    label((40, 430), "ESCALA REAL sobre damero (lienzo; el arte lleva margen del maestro)")
    x = 40
    for n in (16, 32, 48, 64, 128, 256):
        e = render_svg(n)
        t = tile_damero(e, margen=8, celda=8)
        im.paste(t, (x, y2b - t.height))
        label((x, y2b + 10), f"{n} px")
        x += t.width + 20
    # favicon dedicado: ×6 (96 px) y a tamaño real (16 px), ambos sobre damero
    fav = nmart.to_img(favicon_canvas(), pal=PAL_EMblema)
    fav_big = fav.resize((96, 96), Image.NEAREST)
    im.paste(tile_damero(fav_big, margen=8), (x, y2b - 112))
    label((x, y2b + 10), "favicon ×6")
    im.paste(tile_damero(fav, margen=8), (x + 130, y2b - 32))
    label((x + 122, y2b + 10), "real 16")

    # ---- fila 3: variantes y usos (mitad sólida = contraste / mitad damero)
    y3 = 730
    xs = [40, 224, 408, 592, 776]
    mono_m = mono_variant(120, MARFIL)
    im.paste(tile_mixto(mono_m, (6, 56, 75)), (xs[0], y3))
    label((xs[0], y3 + 128), "mono marfil")
    mono_p = mono_variant(120, PETROLEO)
    im.paste(tile_mixto(mono_p, (247, 236, 215)), (xs[1], y3))
    label((xs[1], y3 + 128), "mono petróleo")
    a192 = app_icon(192).resize((120, 120), Image.LANCZOS)
    im.paste(tile_mixto(a192, (6, 56, 75)), (xs[2], y3))
    label((xs[2], y3 + 128), "PWA 192 · a 120 px")
    a512 = app_icon(512).resize((120, 120), Image.LANCZOS)
    im.paste(tile_mixto(a512, (6, 56, 75)), (xs[3], y3))
    label((xs[3], y3 + 128), "PWA 512 · a 120 px")
    m512 = app_icon(512, maskable=True).resize((120, 120), Image.LANCZOS)
    # maskable: opaco por diseño (zona segura PWA) — fondo sólido completo
    im.paste(Image.new("RGB", (120, 120), (247, 236, 215)), (xs[4], y3))
    im.paste(m512.convert("RGB"), (xs[4], y3))
    label((xs[4], y3 + 128), "maskable (opaco por diseño)")

    # ---- pie (debajo de todo el contenido)
    label((40, 940), "REVIEW_REQUIRED — rasterización del emblema elegido por el titular (2026-12-05, America/Havana); nada se marca APPROVED sin su revisión.")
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
    """Registra en el catálogo a través de catalog_io (punto único de
    escritura): reemplaza los registros con los mismos ids, reordena y NO
    degrada la versión global (la versión se deriva del contenido)."""
    cat = catalog_io.cargar()
    before = len(cat["recursos"])
    ids = {r["id"] for r in registros}
    cat["recursos"] = [r for r in cat["recursos"] if r["id"] not in ids]
    cat["recursos"].extend(registros)
    cambio, version = catalog_io.guardar(cat)
    return before, len(cat["recursos"]), version, cambio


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
                        "favicon vectorial del sitio: copia exacta del maestro como alias "
                        "intencional (commit 5428658); excepción declarada en "
                        "tools/art/audit_exceptions.json",
                        extra={"alias_de": "brand/logos/nemesis-cuba-emblem-selected.svg"}))

    # 6) hoja de contacto (previews: exenta de registro por política)
    hoja = contact_sheet()

    before, after, version, cambio = registrar(reg)
    print(f"exportaciones: {len(reg)} recursos registrados")
    print(f"catálogo: {before} -> {after} · versión {version} · "
          f"{'contenido actualizado' if cambio else 'sin cambios (contenido idéntico)'}")
    print(f"hoja de contacto: {hoja}")
    print("hecho")


if __name__ == "__main__":
    main()
