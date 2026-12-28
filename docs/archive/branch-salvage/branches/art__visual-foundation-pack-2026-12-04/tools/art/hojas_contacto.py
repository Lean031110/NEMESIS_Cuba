#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
hojas_contacto.py — Hoja maestra de revisión de las MUESTRAS MAESTRAS
(orden §15). Punto de entrada único para la revisión humana del propietario:
todas las muestras sobre fondos de comprobación (ajedrez, claro, oscuro)
para verificar la transparencia real. Etiquetas legibles en sans-serif
del sistema (doc 47 §2.3, nunca la pixelada).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
from nmart import ui_font

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "assets", "samples", "hojas-contacto")
SRC = os.path.join(ROOT, "assets", "samples")


def checker(w, h, s=8, c1=(246, 246, 246), c2=(214, 214, 214)):
    im = Image.new("RGB", (w, h), c1)
    dr = ImageDraw.Draw(im)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if (x // s + y // s) % 2:
                dr.rectangle([x, y, x + s - 1, y + s - 1], fill=c2)
    return im


def panel(img, x, y, w, h, title, dr):
    """coloca una imagen escalada en el panel con fondo ajedrez.
    Sprites pixel art: escala ENTERA (1x, 2x, 3x) con NEAREST — nunca
    fraccionaria (1.83x fragmenta el pixel art); solo los mockups de UI,
    que no son sprites, se ajustan al panel si son más grandes."""
    box = checker(w, h)
    ratio = min((w - 8) / img.width, (h - 26) / img.height)
    if ratio >= 1:
        s = int(ratio)
        sc = (img.width * s, img.height * s)
    else:
        sc = (max(int(img.width * ratio), 8), max(int(img.height * ratio), 8))
    im2 = img.resize(sc, Image.NEAREST)
    box.paste(im2, ((w - sc[0]) // 2, 22 + (h - 26 - sc[1]) // 2), im2.convert("RGBA"))
    dr2 = ImageDraw.Draw(box)
    dr2.text((6, 4), title, font=ui_font(14), fill=(30, 30, 34))
    return box


def main():
    os.makedirs(OUT, exist_ok=True)
    # hoja maestra: 4 columnas × 4 filas de paneles (14 muestras)
    PW, PH = 360, 300
    sheet = Image.new("RGB", (PW * 4 + 50, PH * 4 + 40), (242, 238, 230))
    dr = ImageDraw.Draw(sheet)
    dr.text((16, 8), "NÉMESIS CUBA — muestras maestras de la reconstrucción (REVIEW_REQUIRED)", font=ui_font(18, True), fill=(20, 20, 24))
    P = []

    def load(p):
        fp = os.path.join(SRC, p)
        return Image.open(fp).convert("RGBA") if os.path.exists(fp) else None

    items = [
        ("1a. Identidad: concepto A «ventanita» + favicon", load("identidad/concepto-a-ventanita-isotipo-128.png")),
        ("1b. Identidad: concepto B «tocororo» + favicon", load("identidad/concepto-b-tocororo-isotipo-128.png")),
        ("1c. Identidad: concepto C «malecón» + favicon", load("identidad/concepto-c-malecon-isotipo-128.png")),
        ("2. Jugador: capas, 4 direcciones, idle+andar", load("personajes/player-muestra-sheet.png")),
        ("3a. NPC vendedor (delantal, gorra, canas)", load("personajes/npc-vendedor-muestra-sheet.png")),
        ("3b. NPC estudiante (uniforme, cola, mochila)", load("personajes/npc-estudiante-muestra-sheet.png")),
        ("3c. NPC médico (bata blanca, gafas)", load("personajes/npc-medico-muestra-sheet.png")),
        ("3d. NPC chofer (guayabera, gorra con insignia)", load("personajes/npc-chofer-muestra-sheet.png")),
        ("4. Almendrón y Lada (top-down 3/4)", load("vehiculos/almendron-3q-x4.png")),
        ("5. Fachadas modulares: 3 épocas", load("arquitectura/comp-test-fachadas-diversas.png")),
        ("6. Calle cubana compuesta", load("escenas/calle-cubana-200x196.png")),
        ("7. Interior de vivienda cubana", load("escenas/interior-vivienda-176x144.png")),
        ("8. Interfaz: teléfono + app Trabajo", load("ui/mockup-app-trabajo-360x800.png")),
        ("9. Clima: noche + lluvia + relámpago", load("clima/prueba-noche-lluvia-relampago-360x640.png")),
    ]
    x0, y0 = 10, 34
    for i, (title, img) in enumerate(items):
        r, c = divmod(i, 4)
        if img is not None:
            p = panel(img, 0, 0, PW - 10, PH - 10, title, dr)
            sheet.paste(p, (x0 + c * PW, y0 + r * PH))
    sheet.save(f"{OUT}/hoja-maestra-muestras.png", "PNG")
    print("OK hojas ->", OUT)


if __name__ == "__main__":
    main()
