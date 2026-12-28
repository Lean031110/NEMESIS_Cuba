#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_muestra_identidad.py — Muestras maestras de identidad (orden §7 y §15.1).
Tres conceptos ORIGINALES y distintos + favicon dedicado 16×16 por concepto
(no una reducción del logo). Nada se marca APPROVED: quedan REVIEW_REQUIRED
para que el propietario compare con el legado.

Concepto A — «La Ventanita»: ventana colonial con reja y luz de hogar.
Concepto B — «Tocororo en el Arco»: ave nacional sobre arcada colonial.
Concepto C — «Malecón»: sol sobre el rompeolas al atardecer.

El logotipo horizontal usa la tipografía pixelada de marca (Némesis Pixel
5×7); el resto de la interfaz NO la usa (doc 47 §2.3).
Salida: assets/samples/identidad/
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nmart import (mk, px, save, upscale, map_to_svg, draw_text57,
                   text57_width, compose as cc, PAL)
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "samples", "identidad")
S = 48  # maestro 48×48


# ------------------------------------------------------------------ concepto A
def concepto_ventanita():
    """48×48: muro crema, ventana colonial con reja y luz cálida, maceta."""
    p = {"W": (246, 234, 210), "w": (219, 205, 178), "M": (217, 160, 102),
         "m": (176, 120, 74), "D": (52, 36, 24), "B": (8, 24, 29),
         "U": (242, 193, 78), "G": (227, 176, 75), "g": (47, 125, 85),
         "k": (34, 32, 38)}
    c = mk(S, S)
    # muro con esquinas redondeadas (rombo suave 2 px)
    for j in range(S):
        for i in range(S):
            if (i in (0, 1) or i in (S - 2, S - 1)) and (j in (0, 1) or j in (S - 2, S - 1)):
                continue
            px(c, i, j, "W")
    # sombreado inferior del muro
    for i in range(S):
        px(c, i, S - 3, "w"); px(c, i, S - 2, "w")
    for j in range(S):
        px(c, S - 2, j, "w")
    # ventana con marco de madera y dintel
    for j in range(10, 38):
        for i in range(14, 34):
            px(c, i, j, "M")
    for j in range(12, 36):
        for i in range(16, 32):
            px(c, i, j, "D" if not (20 <= i <= 28 and 15 <= j <= 30) else "D")
    # luz cálida interior (la vida dentro de la casa)
    for j in range(15, 31):
        for i in range(20, 29):
            px(c, i, j, "U")
    for j in range(18, 28):
        for i in range(23, 27):
            px(c, i, j, "G")
    # barrotes de reja (5 verticales + 2 horizontales)
    for bx in (17, 21, 25, 29, 31 - 1):
        for j in range(13, 35):
            px(c, bx, j, "B")
    for i in range(16, 32):
        px(c, i, 22, "B"); px(c, i, 30, "B")
    # alféizar con maceta
    for i in range(13, 35):
        px(c, i, 38, "M"); px(c, i, 39, "m")
    for i in range(20, 27):
        px(c, i, 40, "m")
    # matas de la maceta
    for (i, j) in ((21, 38), (22, 37), (24, 37), (26, 38), (23, 36), (25, 36)):
        px(c, i, j, "g")
    return c, p


# ------------------------------------------------------------------ concepto B
def concepto_tocororo():
    """48×48: tocororo grande (copete azul, pecho coral, vientre crema) posado
    sobre la clave de un arco colonial."""
    p = {"D": (13, 47, 56), "T": (18, 96, 107), "M": (214, 197, 164),
         "m": (176, 158, 128), "R": (209, 96, 63), "E": (31, 127, 138),
         "C": (246, 234, 210), "k": (8, 24, 29), "U": (242, 193, 78), "G": (227, 176, 75)}
    c = mk(S, S)
    # fondo profundo
    for j in range(S):
        for i in range(S):
            px(c, i, j, "D")
    # --- arco colonial ancho: jambas de piedra y curva central
    for j in range(24, 44):
        for i in list(range(6, 12)) + list(range(36, 42)):
            px(c, i, j, "M")
        px(c, 6, j, "m"); px(c, 41, j, "m")
    # curva del arco (de la jamba izquierda a la derecha, clave en y18)
    import math
    for j in range(17, 25):
        for i in range(6, 42):
            t = (i - 24) / 19.0
            y_arc = 24 - 19 * math.sqrt(max(1 - t * t, 0))
            if abs(j - y_arc) <= 1.6:
                px(c, i, j, "M")
    # interior del arco (teal)
    for j in range(18, 44):
        for i in range(12, 36):
            px(c, i, j, "T")
    # base del arco
    for i in range(4, 44):
        px(c, i, 44, "M"); px(c, i, 45, "m")
    # --- TOCORORO posado sobre la clave del arco
    # copete azul en abanico (3 puntas)
    for (i, j) in ((22, 1), (23, 0), (24, 0), (25, 1), (23, 1), (24, 1)):
        px(c, i, j, "E")
    # cabeza crema compacta (5 px de alto)
    for j in range(2, 7):
        for i in range(21, 27):
            px(c, i, j, "C")
    # ojo y pico
    px(c, 25, 4, "k")
    px(c, 26, 5, "k")
    # cuello coral
    for j in range(7, 9):
        for i in range(20, 26):
            px(c, i, j, "R")
    # pecho coral redondeado (con ala oscura INTEGRADA al borde izquierdo)
    for j in range(9, 14):
        for i in range(18, 28):
            px(c, i, j, "R")
    for j in range(9, 14):
        for i in range(18, 20):
            px(c, i, j, "k")            # ala plegada = borde izquierdo del cuerpo
    # vientre crema
    for j in range(14, 19):
        for i in range(19, 27):
            px(c, i, j, "C")
    # cola coral: cuña de 2-3 px unida al costado inferior del cuerpo
    for j, i0 in ((13, 16), (14, 15), (15, 14), (16, 13), (17, 12), (18, 11)):
        for i in range(i0, i0 + 3):
            px(c, i, j, "R")
    # patas doradas: 2 patas de 2 px apoyadas en la clave del arco
    px(c, 21, 19, "U"); px(c, 22, 19, "U"); px(c, 21, 18, "U"); px(c, 22, 18, "U")
    px(c, 24, 19, "U"); px(c, 25, 19, "U"); px(c, 24, 18, "U"); px(c, 25, 18, "U")

    # sol pequeño de fondo (equilibrio)
    for (i, j) in ((40, 6), (41, 6), (40, 7), (41, 7), (39, 7), (41, 5)):
        px(c, i, j, "G")
    return c, p


# ------------------------------------------------------------------ concepto C
def concepto_malecon():
    """48×48: sol dorado sobre rompeolas y ola al atardecer."""
    p = {"A": (120, 62, 74), "Bc": (190, 96, 70), "S": (232, 144, 92),
         "U": (242, 193, 78), "G": (227, 176, 75), "D": (13, 47, 56),
         "T": (18, 96, 107), "E": (31, 127, 138), "q": (72, 167, 173),
         "m": (207, 227, 216), "k": (8, 24, 29), "M": (214, 197, 164)}
    c = mk(S, S)
    # cielo del atardecer (3 bandas SUAVES con entrelazado de 2 px, sin dureza)
    for j in range(0, 14):
        for i in range(S):
            px(c, i, j, "A")
    for j in range(14, 26):
        for i in range(S):
            px(c, i, j, "A" if j % 4 == 14 % 4 else "Bc") if j in (14, 15) else px(c, i, j, "Bc")
    for j in range(20, 24):
        for i in range(S):
            px(c, i, j, "Bc" if (i + j) % 2 else "S")
    for j in range(24, 32):
        for i in range(S):
            px(c, i, j, "S")
    # sol dorado grande (16 px) cayendo sobre el horizonte
    for j in range(8, 26):
        for i in range(14, 34):
            di, dj = i - 24, j - 17
            if di * di + dj * dj <= 81:
                px(c, i, j, "U")
    # brillo del sol en el mar
    for j in range(26, 33):
        for i in range(18, 31):
            if (i + j) % 3:
                px(c, i, j, "G")
    # rompeolas (malecón) de bloques
    for i in range(S):
        px(c, i, 33, "M"); px(c, i, 34, "M"); px(c, i, 35, "m")
    for i in range(0, S, 6):
        for j in range(33, 36):
            px(c, i, j, "m")
    # ola del mar con espuma
    for j in range(36, 44):
        for i in range(S):
            px(c, i, j, "E" if j % 3 else "q")
    # cresta de espuma
    for i in range(2, 46, 3):
        px(c, i, 37, "m"); px(c, i + 1, 37, "m")
    # base profunda
    for j in range(44, 48):
        for i in range(S):
            px(c, i, j, "D")
    return c, p


# --------------------------------------------------------------- exportaciones
def exports(name, canvas, pal):
    os.makedirs(OUT, exist_ok=True)
    save(canvas, f"{OUT}/{name}-isotipo-48.png", pal=pal)
    map_to_svg(["".join(r) for r in canvas], pal, f"{OUT}/{name}-isotipo-48.svg", pxsize=8,
               title=f"{name} — maestro editable")
    for n in (16, 32, 64, 128, 256, 512):
        upscale(canvas, n // 48 * 48 if n >= 48 else 1, pal=pal).resize((n, n), Image.NEAREST).save(
            f"{OUT}/{name}-isotipo-{n}.png", "PNG")
    # monocromo (tinta sobre transparente) y claro (crema)
    mono = dict(pal); claro = dict(pal)
    for k in pal:
        if pal[k] != (246, 234, 210):
            mono[k] = (8, 24, 29)
        claro[k] = (246, 234, 210) if pal[k] != (8, 24, 29) else (246, 234, 210)
    save(canvas, f"{OUT}/{name}-isotipo-mono-48.png", pal=mono)
    save(canvas, f"{OUT}/{name}-isotipo-claro-48.png", pal=claro)
    return canvas


def favicon(name, kind):
    """Favicon DEDICADO 16×16 (silueta propia, no reducción)."""
    c = mk(16, 16)
    if kind == "A":   # ventanita: ventana + 3 barrotes
        for j in range(16):
            for i in range(16):
                px(c, i, j, "C")
        for j in range(3, 13):
            for i in range(4, 12):
                px(c, i, j, "k")
        for bx in (5, 7, 9):
            for j in range(3, 13):
                px(c, bx, j, "C")
        for i in range(4, 12):
            px(c, i, 13, "o")
    elif kind == "B":  # tocororo frontal: copete azul, pecho coral, vientre crema
        for j in range(2, 6):
            for i in range(5, 11):
                px(c, i, j, "E")
        for j in range(6, 11):
            for i in range(4, 12):
                px(c, i, j, "R")
        for j in range(11, 15):
            for i in range(5, 11):
                px(c, i, j, "C")
        px(c, 7, 4, "k"); px(c, 8, 4, "k")
    else:               # malecón: sol sobre ola
        for j in range(16):
            for i in range(16):
                px(c, i, j, "D" if j > 9 else "A")
        for j in range(3, 9):
            for i in range(5, 11):
                di, dj = i - 8, j - 6
                if di * di + dj * dj <= 9:
                    px(c, i, j, "U")
        for i in range(16):
            px(c, i, 10, "M")
        for i in range(1, 15, 3):
            px(c, i, 11, "q")
    fp = {"C": (246, 234, 210), "k": (8, 24, 29), "E": (31, 127, 138), "R": (209, 96, 63),
          "o": (217, 160, 102), "A": (190, 96, 70), "D": (13, 47, 56), "U": (242, 193, 78),
          "M": (214, 197, 164), "q": (72, 167, 173)}
    save(c, f"{OUT}/{name}-favicon-16.png", pal=fp)
    for n in (32, 48, 64, 128, 192, 256, 512):
        upscale(c, n // 16, pal=fp).resize((n, n), Image.NEAREST).save(f"{OUT}/{name}-favicon-{n}.png", "PNG")
    # favicon.ico multiresolución
    frames = [upscale(c, n // 16, pal=fp).resize((n, n), Image.NEAREST) for n in (16, 32, 48, 64)]
    frames[0].save(f"{OUT}/{name}-favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    return c


def lockup(name, canvas, pal):
    """Logotipo horizontal: isotipo + NÉMESIS CUBA en tipografía pixelada de marca."""
    text = "NÉMESIS CUBA"
    tw = text57_width(text)
    total_w = 48 + 8 + tw
    c = mk(total_w, 48)
    cc(c, canvas, 0, 0)
    draw_text57(c, text, 56, 22, "G" if name != "concepto-c" else "U")
    save(c, f"{OUT}/{name}-logo-horizontal.png", pal=pal)
    return c


def main():
    os.makedirs(OUT, exist_ok=True)
    a, pa = concepto_ventanita()
    b, pb = concepto_tocororo()
    c_, pc = concepto_malecon()
    exports("concepto-a-ventanita", a, pa)
    exports("concepto-b-tocororo", b, pb)
    exports("concepto-c-malecon", c_, pc)
    favicon("concepto-a-ventanita", "A")
    favicon("concepto-b-tocororo", "B")
    favicon("concepto-c-malecon", "C")
    lockup("concepto-a-ventanita", a, pa)
    lockup("concepto-b-tocororo", b, pb)
    lockup("concepto-c-malecon", c_, pc)
    # hoja de contacto: 3 conceptos × tamaños 16→512, fondos claro/oscuro/ajedrez
    from PIL import Image, ImageDraw
    sheet = Image.new("RGB", (620, 420), (242, 238, 230))
    dr = ImageDraw.Draw(sheet)
    names = ["concepto-a-ventanita", "concepto-b-tocororo", "concepto-c-malecon"]
    y = 16
    for n in names:
        dr.text((12, y + 2), n, fill=(40, 40, 40))
        x = 170
        for s in (16, 32, 64, 128, 256):
            im = Image.open(f"{OUT}/{n}-isotipo-{s}.png").convert("RGBA")
            sheet.paste(im, (x, y + (128 - s) // 2 if s <= 128 else y), im)
            x += s + 18
        y += 148
    sheet.save(f"{OUT}/hoja-contacto-identidad.png", "PNG")
    print("OK identidad ->", OUT)


if __name__ == "__main__":
    main()
