#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_muestra_arquitectura.py — Muestra maestra de arquitectura (orden §15.6).
Kit modular de fachada cubana: portales con arcos y columnas, ventanas con
reja, persianas, balcones con baranda, cornisas, tejados de tejas, portones
de reja y muros envejecidos. Tres edificios de épocas distintas.

Referencias investigadas (docs/art/CUBAN_VISUAL_REFERENCES.md):
  - portales con arcadas y columnas (arquitectura colonial cubana, EcuRed);
  - rejas y balcones volados (repositorio OHC);
  - fachadas estratificadas: patios, portales, balcones, rejas, persianas
    (casasoasis.com); muros con pintura descascarada.
Salida: assets/samples/arquitectura/
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nmart import mk, px, dims, save, upscale, map_to_svg, compose as cc
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "samples", "arquitectura")

# Paleta por edificio (chars genéricos -> color real)
BASE = {
    "W": None, "w": None, "s": None,          # muro / sombra / mancha
    "M": (214, 197, 164), "m": (176, 158, 128),   # piedra clara (marcos, cornisas)
    "D": (21, 33, 38),                        # interior oscuro
    "B": (8, 24, 29),                         # barrotes de reja
    "O": (176, 120, 72), "o": (140, 92, 56),  # madera
    "U": (227, 176, 75),                      # pomo dorado
    "T": (185, 92, 63), "r": (148, 68, 46),   # tejas
    "G": (47, 125, 85),                        # baranda verde botella
    "k": (34, 32, 38),                        # casi negro
    "q": (72, 167, 173), "h": (120, 152, 160),  # cristal/reflejo
    "f": (126, 122, 118),                    # gris medio (grava)
}

def pal(building):
    p = {k: v for k, v in BASE.items() if v}
    if building == "colonial":    # ocre envejecido
        p["W"] = (222, 168, 110); p["w"] = (196, 143, 90); p["s"] = (170, 120, 74)
    elif building == "cincuentas":  # rosa colonial
        p["W"] = (232, 160, 168); p["w"] = (203, 136, 146); p["s"] = (178, 116, 126)
    elif building == "contemporanea":  # crema
        p["W"] = (246, 234, 210); p["w"] = (219, 205, 178); p["s"] = (196, 180, 152)
    return p


# ------------------------------------------------------------------- módulos
def modulo_pared(building, h=32, w=16):
    c = mk(w, h)
    for j in range(h):
        for i in range(w):
            px(c, i, j, "W")
    # sombreado lateral + manchas de humedad (pintura envejecida)
    for j in range(h):
        px(c, w - 1, j, "w")
        if j % 7 == 3:
            px(c, w - 2, j, "w")
    for (i, j) in ((2, 5), (3, 6), (2, 7), (11, 19), (12, 20)):
        px(c, i, j, "s")
    px(c, 5, 25, "s"); px(c, 6, 26, "s")
    return c


def modulo_ventana_reja(building, h=32, w=16, persiana=False):
    """Módulo 16×32: muro + ventana con reja (o persiana cerrada)."""
    c = modulo_pared(building, h, w)
    # marco de piedra
    for i in range(3, 13):
        px(c, i, 6, "M"); px(c, i, 7, "m")
        px(c, i, 20, "m")
    for j in range(7, 21):
        px(c, 3, j, "M"); px(c, 12, j, "M")
        px(c, 4, j, "m"); px(c, 11, j, "m")
    # antepecho / cornisilla superior
    for i in range(2, 14):
        px(c, i, 5, "M")
        if i < 13:
            px(c, i, 4, "m")
    # interior + reja (barrotes x6, x8, x10)
    for j in range(8, 20):
        for i in range(5, 12):
            px(c, i, j, "D")
        if not persiana:
            for bx in (6, 8, 10):
                px(c, bx, j, "B")
    if persiana:
        # persiana de madera cerrada: listones horizontales
        for j in range(8, 20):
            for i in range(5, 12):
                px(c, i, j, "O" if j % 3 else "o")
    else:
        # travesaño de reja + dintel sombreado
        for i in range(5, 12):
            px(c, i, 13, "D")
        for bx in (6, 8, 10):
            px(c, bx, 13, "B")
    # alféizar
    for i in range(2, 14):
        px(c, i, 21, "M"); px(c, i, 22, "m")
    return c


def modulo_puerta(building, h=32, w=16):
    """Módulo 16×32: muro + puerta de madera con paneles."""
    c = modulo_pared(building, h, w)
    for j in range(9, 30):
        px(c, 3, j, "M"); px(c, 12, j, "M")
        px(c, 4, j, "m"); px(c, 11, j, "m")
    for i in range(3, 13):
        px(c, i, 8, "M"); px(c, i, 9, "m")
    # hoja de madera con dos paneles
    for j in range(10, 29):
        for i in range(5, 11):
            px(c, i, j, "O")
        px(c, 5, j, "o"); px(c, 10, j, "o")
    for j in range(13, 17):
        for i in range(6, 10):
            px(c, i, j, "o")
    for j in range(21, 25):
        for i in range(6, 10):
            px(c, i, j, "o")
    px(c, 9, 20, "U")                       # pomo
    for i in range(2, 14):
        px(c, i, 30, "m")                    # umbral
    return c


def modulo_arco(building, h=32, w=16):
    """Módulo 16×32: arco de portal colonial (medio punto) abierto."""
    c = mk(w, h)
    # arco: curva superior (y2-8) y jambas hasta la base
    curve = {2: (5, 11), 3: (4, 12), 4: (4, 12), 5: (3, 13), 6: (3, 13), 7: (3, 13), 8: (3, 13)}
    for j, (a, b) in curve.items():
        for i in range(a, b + 1):
            px(c, i, j, "D" if a < i < b else "M")
        px(c, a, j, "M"); px(c, b, j, "M")
    # dovelas de la curva
    px(c, 5, 2, "M"); px(c, 8, 2, "M"); px(c, 11, 2, "M")
    px(c, 4, 3, "M"); px(c, 12, 3, "M")
    # jambas
    for j in range(8, 30):
        px(c, 3, j, "M"); px(c, 4, j, "m")
        px(c, 12, j, "M"); px(c, 11, j, "m")
        for i in range(5, 11):
            px(c, i, j, "D")
    # base de columna
    for i in range(2, 14):
        px(c, i, 30, "M"); px(c, i, 31, "m")
    # enjuta (muro entre arcos, arriba)
    for j in range(0, 2):
        for i in range(w):
            px(c, i, j, "W")
    for (i, j) in ((0, 1), (1, 2), (2, 3), (15, 1), (14, 2), (13, 3)):
        px(c, i, j, "W")
    return c


def modulo_columna(building, h=32, w=16):
    """Módulo 16×32: columna colonial (fuste estriado, capitel y base)."""
    c = modulo_pared(building, h, w)
    # capitel
    for i in range(4, 12):
        px(c, i, 3, "M"); px(c, i, 4, "m")
    for i in range(3, 13):
        px(c, i, 5, "M"); px(c, i, 6, "m")
    # fuste estriado
    for j in range(7, 26):
        for i in range(5, 11):
            px(c, i, j, "M")
        px(c, 5, j, "m"); px(c, 7, j, "m"); px(c, 9, j, "m")
        px(c, 10, j, "m")
    # base
    for i in range(3, 13):
        px(c, i, 26, "M"); px(c, i, 27, "m")
    for i in range(4, 12):
        px(c, i, 28, "M"); px(c, i, 29, "m")
    for i in range(2, 14):
        px(c, i, 30, "M"); px(c, i, 31, "m")
    return c


def modulo_balcon(building, h=32, w=16):
    """Módulo 16×32: ventana con persiana + balcón volado con baranda."""
    c = modulo_ventana_reja(building, h, w, persiana=True)
    # losa del balcón (a la altura del alféizar de la ventana)
    for i in range(0, w):
        px(c, i, 21, "m"); px(c, i, 22, "M")
    # baranda verde botella directamente ante la ventana
    for i in range(0, w):
        px(c, i, 23, "G")
    for j in range(24, 30):
        for bxp in (0, 3, 6, 9, 12, 15):
            px(c, bxp, j, "G")
    # zócalo de la baranda
    for i in range(0, w):
        px(c, i, 30, "G")
    return c


def modulo_porton_reja(building, h=32, w=16):
    """Módulo 16×32: portón de reja moderna (barrotes horizontales)."""
    c = modulo_pared(building, h, w)
    for j in range(8, 30):
        for i in range(3, 13):
            px(c, i, j, "D")
        px(c, 3, j, "M"); px(c, 12, j, "M")
    # barrotes verticales
    for j in range(9, 29):
        for bx in (5, 7, 9, 11):
            px(c, bx, j, "B")
    # riel horizontal
    for i in range(3, 13):
        px(c, i, 18, "B"); px(c, i, 19, "B")
    for i in range(3, 13):
        px(c, i, 8, "M"); px(c, i, 29, "M")
    return c


def modulo_ventana_moderna(building, h=32, w=16):
    """Módulo 16×32: ventana moderna de cristal (rejilla 2×2)."""
    c = modulo_pared(building, h, w)
    for j in range(8, 21):
        for i in range(3, 13):
            px(c, i, j, "D")
    # cristales con reflejo
    for (x0, y0) in ((4, 9), (9, 9), (4, 15), (9, 15)):
        for j in range(y0, y0 + 4):
            for i in range(x0, x0 + 3):
                px(c, i, j, "q" if (i + j) % 3 else "h")
    # marco metálico
    for j in range(8, 21):
        px(c, 3, j, "m"); px(c, 12, j, "m")
    for i in range(3, 13):
        px(c, i, 8, "m"); px(c, i, 14, "m"); px(c, i, 20, "m")
    return c


# ------------------------------------------------------- piezas horizontales
def tejado(w=64, h=16):
    """Tejado de tejas criollas (2 cursos, nervaduras desfasadas)."""
    c = mk(w, h)
    for j in range(h):
        for i in range(w):
            course = j // 4
            px(c, i, j, "T" if j % 4 < 2 else "r")
    # nervaduras verticales desfasadas por curso
    for j in range(h):
        course = j // 4
        off = 0 if course % 2 == 0 else 2
        for i in range(off, w, 4):
            px(c, i, j, "r" if j % 4 < 2 else "k")
    # cumbre destacada
    for i in range(w):
        px(c, i, 0, "T")
    return c


def cornisa(w=64, h=8, dentiles=True):
    c = mk(w, h)
    for j in range(h):
        for i in range(w):
            if j < 2:
                px(c, i, j, "M")
            elif j < 3:
                px(c, i, j, "m")
            elif j == 3:
                px(c, i, j, "M" if (dentiles and i % 4 < 2) else "m")
            elif j == 4:
                px(c, i, j, "m")
            else:
                px(c, i, j, "W" if j > 5 else "m")
    return c


def parapeto(w=64, h=8):
    """Azotea moderna: pretil sencillo con grava."""
    c = mk(w, h)
    for j in range(h):
        for i in range(w):
            if j < 1:
                px(c, i, j, "M")
            elif j < 3:
                px(c, i, j, "m")
            else:
                px(c, i, j, "f" if (i + j) % 5 == 0 else "w")
    return c


def base(w=64, h=8):
    """Zócalo de piedra."""
    c = mk(w, h)
    for j in range(h):
        for i in range(w):
            px(c, i, j, "M" if j % 3 == 0 else "m")
    for i in range(0, w, 8):
        for j in range(h):
            px(c, i, j, "m")
    return c


# ------------------------------------------------------------------ edificios
def edificio_colonial():
    """4 bahías: portal de arcos y columnas + piso alto con rejas."""
    w = 64
    c = mk(w, 96)
    cc(c, tejado(w, 16), 0, 0)
    cc(c, cornisa(w, 8), 0, 16)
    # piso alto: 2 rejas + 2 rejas con variación de persiana
    for k, mname in enumerate([modulo_ventana_reja("colonial"), modulo_ventana_reja("colonial"),
                               modulo_ventana_reja("colonial", persiana=True), modulo_ventana_reja("colonial")]):
        cc(c, mname, k * 16, 24)
    # portal: arco, arco, arco, arco (columnas integradas en el módulo)
    for k in range(4):
        if k == 0:
            cc(c, modulo_arco("colonial"), 0, 56)
        elif k == 3:
            cc(c, modulo_columna("colonial"), 48, 56)
        else:
            cc(c, modulo_arco("colonial"), k * 16, 56)
    cc(c, base(w, 8), 0, 88)
    return c


def edificio_cincuentas():
    """4 bahías años 50: balcón corrido arriba, comercio abajo."""
    w = 64
    c = mk(w, 88)
    cc(c, parapeto(w, 8), 0, 0)
    for k in range(4):
        cc(c, modulo_balcon("cincuentas"), k * 16, 8)
    for k, m in enumerate([modulo_puerta("cincuentas"), modulo_ventana_reja("cincuentas"),
                           modulo_ventana_reja("cincuentas", persiana=True), modulo_puerta("cincuentas")]):
        cc(c, m, k * 16, 40)
    cc(c, base(w, 8), 0, 80)
    return c


def edificio_contemporanea():
    """4 bahías contemporáneas: cristal y portón de reja."""
    w = 64
    c = mk(w, 88)
    cc(c, parapeto(w, 8), 0, 0)
    for k in range(4):
        cc(c, modulo_ventana_moderna("contemporanea"), k * 16, 8)
    for k, m in enumerate([modulo_porton_reja("contemporanea"), modulo_ventana_moderna("contemporanea"),
                           modulo_ventana_moderna("contemporanea"), modulo_porton_reja("contemporanea")]):
        cc(c, m, k * 16, 40)
    cc(c, base(w, 8), 0, 80)
    return c


def main():
    os.makedirs(OUT, exist_ok=True)
    # piezas sueltas (kit)
    pieces = {
        "pieza-tejado-tejas-16x16": (tejado(16, 16), "tejas"),
        "pieza-cornisa-16x8": (cornisa(16, 8), None),
        "pieza-parapeto-16x8": (parapeto(16, 8), None),
        "pieza-base-16x8": (base(16, 8), None),
    }
    for b in ("colonial", "cincuentas", "contemporanea"):
        pieces.update({
            f"pieza-pared-{b}-16x32": (modulo_pared(b), b),
            f"pieza-ventana-reja-{b}-16x32": (modulo_ventana_reja(b), b),
            f"pieza-ventana-persiana-{b}-16x32": (modulo_ventana_reja(b, persiana=True), b),
            f"pieza-puerta-{b}-16x32": (modulo_puerta(b), b),
            f"pieza-arco-{b}-16x32": (modulo_arco(b), b),
            f"pieza-columna-{b}-16x32": (modulo_columna(b), b),
            f"pieza-balcon-{b}-16x32": (modulo_balcon(b), b),
            f"pieza-porton-reja-{b}-16x32": (modulo_porton_reja(b), b),
            f"pieza-ventana-moderna-{b}-16x32": (modulo_ventana_moderna(b), b),
        })
    for name, (canvas, b) in pieces.items():
        p = pal(b) if b else pal("colonial")
        save(canvas, f"{OUT}/{name}.png", pal=p)
        if b is None:
            map_to_svg(["".join(r) for r in canvas], p, f"{OUT}/{name}.svg", pxsize=8)
    # edificios completos + maestro SVG
    for name, fn in [("edificio-colonial-64x96", edificio_colonial),
                     ("edificio-cincuentas-64x88", edificio_cincuentas),
                     ("edificio-contemporanea-64x88", edificio_contemporanea)]:
        canvas = fn()
        b = name.split("-")[1]
        p = pal(b)
        save(canvas, f"{OUT}/{name}.png", pal=p)
        map_to_svg(["".join(r) for r in canvas], p, f"{OUT}/{name}.svg", pxsize=8)
        upscale(canvas, 3, pal=p).save(f"{OUT}/{name}-x3.png")
    # composición de las tres fachadas juntas (diversidad de épocas) — por PIL
    from nmart import to_img
    imgs = []
    for fn in (edificio_colonial, edificio_cincuentas, edificio_contemporanea):
        canvas = fn()
        b = {edificio_colonial: "colonial", edificio_cincuentas: "cincuentas",
             edificio_contemporanea: "contemporanea"}[fn]
        imgs.append(to_img(canvas, pal=pal(b)))
    W = sum(i.width for i in imgs) + 8
    H = max(i.height for i in imgs) + 10
    comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    x = 2
    for i in imgs:
        comp.paste(i, (x, H - i.height - 2), i)
        x += i.width + 3
    comp.save(f"{OUT}/comp-test-fachadas-diversas.png", "PNG")
    comp.resize((W * 3, H * 3), Image.NEAREST).save(f"{OUT}/comp-test-fachadas-diversas-x3.png", "PNG")
    print("OK arquitectura ->", OUT)


if __name__ == "__main__":
    main()
