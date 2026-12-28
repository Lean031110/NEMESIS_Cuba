#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_muestra_vehiculos.py — Muestras maestras de vehículos (orden §15.4/§15.5).
Almendrón (50s americano, redondeado, dos tonos, cromo, whitewalls) y Lada
(2105, cajas rectas, parachoques negros). Cámara top-down oblicua 3/4.
Salida: assets/samples/vehiculos/
"""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nmart import PAL, mk, px, rect, line, save, upscale, map_to_svg, to_img
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "samples", "vehiculos")
PALV = dict(PAL)
PALV.update({
    "r": (180, 74, 48),    # coral sombra (cuerpo almendrón)
    "h": (120, 152, 160),  # cristal con brillo
    "G2": (200, 186, 150), # crema techo sombra
})


# ------------------------------------------------------------------ almendrón
def almendron(body="R", body_sh="r", roof="C", roof_sh="G2", tail="t"):
    """32×20, frente a la izquierda, top-down 3/4. 1950s americano."""
    c = mk(32, 20)
    # --- techo redondeado (14×8) x9-22, y1-8 con borde definido
    for j, (a, b) in enumerate([(11, 21), (9, 23), (8, 24), (8, 24), (8, 24), (8, 24), (9, 23), (10, 22)]):
        for i in range(a, b):
            px(c, i, 1 + j, roof)
    # borde del techo (contorno suave G2) para que no se funda con fondos claros
    for i in range(8, 24):
        if c[1][i] != ".": px(c, i, 1, roof_sh)
    for i in range(9, 24):
        if c[8][i] != ".": px(c, i, 8, roof_sh)
    for j in range(1, 9):
        if c[j][8] != ".": px(c, 8, j, roof_sh)
        if c[j][23] != ".": px(c, 23, j, roof_sh)
    # sombreado lateral derecho del techo (solo el borde: 2 columnas)
    for j in range(2, 8):
        for i in (22, 23):
            if c[j + 1][i] not in (".",):
                px(c, i, j + 1, roof_sh)
    # --- banda de cristal (parabrisas envolvente) y8-10
    for i in range(7, 24):
        px(c, i, 8, "I")
    for i in range(8, 23):
        px(c, i, 9, "I")
    # reflejo diagonal
    for i, j in [(9, 9), (10, 9), (11, 8), (12, 8), (13, 9), (14, 9)]:
        px(c, i, j, "h")
    # pilar central fino
    px(c, 16, 9, roof_sh); px(c, 16, 8, roof_sh)
    # --- ALETAS TRASERAS prominentes: bloque contiguo y7-10, punta cromo
    for j in (7, 8, 9, 10):
        for i in range(26, 30):
            px(c, i, j, body)
    for i in range(26, 30):
        px(c, i, 10, body_sh)
    px(c, 28, 7, "F"); px(c, 29, 7, "F")        # punta cromo unida a la aleta
    # --- superficie superior del cuerpo y11-12
    for i in range(1, 30):
        px(c, i, 11, body)
    for i in range(2, 29):
        px(c, i, 12, body_sh if i > 16 else body)
    # franja cromo lateral superior (sin tapar los faros)
    for i in range(8, 26):
        px(c, i, 10, "F")
    # --- costado del cuerpo y13-16 (guardabarros, puertas)
    for j in range(13, 17):
        for i in range(1, 30):
            px(c, i, j, body if j < 15 else body_sh)
    # línea de moldura y doble tono inferior
    for i in range(2, 29):
        px(c, i, 16, "C" if roof == "R" else "C")
    # manillas de puerta (2 px, alineadas)
    px(c, 12, 13, "F"); px(c, 13, 13, "F")
    px(c, 20, 13, "F"); px(c, 21, 13, "F")
    # hueco rueda delantera (muesca oscura)
    for i in range(2, 9):
        px(c, i, 16, "k")
    for i in range(22, 29):
        px(c, i, 16, "k")
    # --- parrilla cromo + faros gemelos bombé 2×2 (frontal izquierdo)
    for i in range(1, 8):
        px(c, i, 14, "F")
    for (hx, hy) in ((1, 11), (4, 11)):
        for dx in range(2):
            for dy in range(2):
                px(c, hx + dx, hy + dy, "U")
    # parachoques cromo delantero (2 filas, ancho)
    for i in range(1, 8):
        px(c, i, 17, "F")
        px(c, i, 18, "f")
    # --- trasera: luces y parachoques
    px(c, 29, 12, tail); px(c, 29, 13, tail); px(c, 29, 11, tail)
    for i in range(24, 30):
        px(c, i, 17, "F")
        px(c, i, 18, "f")
    # --- ruedas con whitewall (delantera x3-7, trasera x23-27) y16-19
    for wx in (3, 23):
        for j in range(16, 20):
            for i in range(wx, wx + 5):
                px(c, i, j, "x")
        # whitewall: anillo claro 1px
        for i in range(wx, wx + 5):
            px(c, i, 16, "w")
        for j in range(16, 20):
            px(c, wx, j, "w"); px(c, wx + 4, j, "w")
        # tapa buje
        px(c, wx + 2, 17, "F"); px(c, wx + 2, 18, "F")
    return c


# ----------------------------------------------------------------------- lada
def lada(body="f", body_sh="x", roof=None):
    """28×18, frente a la izquierda. Cajas rectas, parachoques plástico."""
    roof = roof or body
    c = mk(28, 18)
    # --- techo plano con esquinas RECTAS (8×7) x8-17, y1-7
    for j in range(1, 8):
        for i in range(8, 18):
            px(c, i, j, roof if j < 7 else body_sh)
    # canaleta/rack fino
    for i in range(9, 17):
        px(c, i, 1, "x")
    # --- cristales rectos y7-9 con pilares rectos (banda amplia)
    for i in range(6, 19):
        px(c, i, 7, "I")
    for i in range(7, 18):
        px(c, i, 8, "I")
    for i in range(7, 18):
        px(c, i, 9, "I")
    # pilares B
    px(c, 13, 7, body_sh); px(c, 13, 8, body_sh); px(c, 13, 9, body_sh)
    # reflejo
    px(c, 9, 8, "h"); px(c, 10, 7, "h"); px(c, 10, 9, "h")
    # --- capó y maletero planos y10-11
    for i in range(1, 25):
        px(c, i, 10, body)
    for i in range(2, 24):
        px(c, i, 11, body_sh)
    # --- costado y12-15
    for j in range(12, 16):
        for i in range(1, 25):
            px(c, i, j, body if j < 14 else body_sh)
    # moldura fina horizontal
    for i in range(2, 24):
        px(c, i, 13, "F")
    # manillas
    px(c, 11, 12, "x"); px(c, 17, 12, "x")
    # hueco ruedas
    for i in range(2, 8):
        px(c, i, 15, "k")
    for i in range(19, 25):
        px(c, i, 15, "k")
    # --- frontal cuadrado: rejilla negra con listones cromo + faro rectangular
    for j in range(11, 15):
        for i in range(1, 6):
            px(c, i, j, "x")
    for j in (12, 14):                          # listones horizontales
        for i in range(2, 5):
            px(c, i, j, "F")
    px(c, 1, 11, "k"); px(c, 2, 11, "k")
    # faro rectangular cromado 2×2
    px(c, 1, 12, "F"); px(c, 2, 12, "h")
    px(c, 1, 13, "F"); px(c, 2, 13, "h")
    # parachoques plástico negro
    for i in range(1, 8):
        px(c, i, 15, "k"); px(c, i, 16, "k")
    # --- trasera cuadrada
    px(c, 24, 12, "t"); px(c, 24, 13, "t")
    for i in range(20, 25):
        px(c, i, 15, "k"); px(c, i, 16, "k")
    # --- ruedas negras (delantera x2-6, trasera x20-24) y16-17
    for wx in (2, 20):
        for j in range(16, 18):
            for i in range(wx, wx + 5):
                px(c, i, j, "x")
        px(c, wx + 2, 17, "f")
        px(c, wx + 2, 16, "f")
    return c


def export(canvas, name, master_svg=None, svg_rows=None):
    # BUG corregido (auditoría del 2026-12-05, America/Havana; fecha corregida
    # desde «2026-12-06», fechada mal con el reloj del agente — nota conservada
    # para trazabilidad): hay que pasar PALV; sin ella, save/upscale usan PAL
    # y los colores propios del vehículo ('r', 'h', 'G2') quedaban transparentes
    # en la base y MAGENTA en los escalados.
    save(canvas, f"{OUT}/{name}.png", pal=PALV)
    for n in (2, 4, 6):
        upscale(canvas, n, pal=PALV).save(f"{OUT}/{name}-x{n}.png")
    if svg_rows is not None:
        map_to_svg(svg_rows, PALV, f"{OUT}/{name}.svg", pxsize=8)
    return canvas


def meta(path, data):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)


def main():
    os.makedirs(OUT, exist_ok=True)
    # variantes justificadas de color (silueta idéntica reconocible)
    almendron("R", "r", "C", "G2")            # coral/crema clásico
    export(almendron(), "almendron-3q")
    export(almendron(body="a", body_sh="I", roof="w", roof_sh="F"), "almendron-3q-celeste")
    export(almendron(body="o", body_sh="t", roof="g", roof_sh="b"), "almendron-3q-ocre")
    # masters SVG: convertir canvas a filas
    def rows_of(c):
        return ["".join(r) for r in c]
    map_to_svg(rows_of(almendron()), PALV, f"{OUT}/almendron-3q.svg", pxsize=8, title="Almendrón 50s — master editable")
    export(lada(), "lada-3q")
    export(lada(body="o", body_sh="t", roof="o"), "lada-3q-crema")
    export(lada(body="g", body_sh="b", roof="g"), "lada-3q-verde")
    map_to_svg(rows_of(lada()), PALV, f"{OUT}/lada-3q.svg", pxsize=8, title="Lada 2105 — master editable")
    # metadatos de integración
    meta(f"{OUT}/almendron-3q-meta.json", {
        "sprite": "almendron-3q.png", "size": [32, 20], "grid": "16x16 (2×1.25 tiles)",
        "pivot": "centro del chasis (0.5, 0.6)", "collision": {"box": [30, 14], "offset": [1, 3]},
        "vista": "top-down oblicuo 3/4, frente a la izquierda",
        "identidad": "aletas traseras, techo redondeado dos tonos, parrilla cromo, faros gemelos, whitewalls",
        "variantes": ["almendron-3q-celeste", "almendron-3q-ocre"], "estado": "REVIEW_REQUIRED"})
    meta(f"{OUT}/lada-3q-meta.json", {
        "sprite": "lada-3q.png", "size": [28, 18], "grid": "16x16",
        "pivot": "centro del chasis (0.5, 0.6)", "collision": {"box": [24, 12], "offset": [2, 3]},
        "vista": "top-down oblicuo 3/4, frente a la izquierda",
        "identidad": "techo plano de esquinas rectas, pilares rectos, parachoques plástico negro, faro rectangular",
        "variantes": ["lada-3q-crema", "lada-3q-verde"], "estado": "REVIEW_REQUIRED"})
    print("OK vehiculos ->", OUT)


if __name__ == "__main__":
    main()
