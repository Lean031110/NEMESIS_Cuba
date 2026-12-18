#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_muestra_escenas.py — Escenas de validación (orden §15.7/§15.8 y §21).
Calle cubana compuesta e interior de vivienda, usando SOLO recursos reales
de producción/muestras del paquete (fachadas, vehículos, personajes, clima).

Desde la tercera revisión del titular (2026-12-05) genera también la HOJA DE
DETALLE del interior (`hoja-detalle-interior.png`): los 6 muebles clave
(sofá, TV antigua, mecedora, refrigerador, cocina de gas, olla de presión)
a escala entera ×4 y a tamaño real 1×, construida desde MUEBLES_INTERIOR —
la MISMA lista de piezas y posiciones que compone la escena — y con
verificación automática de que cada pieza aparece de verdad en la escena.
La escena y sus recursos originales no se modifican.

Referencias cubanas registradas en docs/art/CUBAN_VISUAL_REFERENCES.md:
palma real (Roystonea regia, tallo único alto), flamboyán (copa aparasolada,
flor roja), tinajones, ropas tendidas, cables enmarañados, mosaicos hidráulicos,
mecedora, refri, TV vieja.
Salida: assets/samples/escenas/
"""
import os, sys, math, random, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
from nmart import (PAL, mk, px, rect, line, save, upscale, to_img, compose as cc,
                   shadow_ellipse, draw_text57, ui_font)
import nmart
import catalog_io
from nmart_humanoid import new_layers, draw_frame, composite

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "assets", "samples", "escenas")
SPR = os.path.join(ROOT, "assets", "samples")

# fix 2026-12-05 (auditoría; fecha corregida desde «2026-12-06»: la pasada
# correctiva ocurría en America/Havana del 2026-12-05 y se fechó mal con el
# reloj del agente — se conserva la nota para trazabilidad): el carácter 'O'
# (tono claro emparejado con la sombra 't' en muebles y paredes) no existía
# en PAL y quedaba TRANSPARENTE en la base y MAGENTA en el escalado ×3.
# Se mapea a 'e' (beige) — tono claro dentro de la paleta declarada, sin
# colores huérfanos.
PALE = dict(PAL)
PALE["O"] = PAL["e"]

# ------------------------------------------------------------------- vegetación
def palma_real(h=96):
    """Palma real: tallo único alto y delgado, penacho arqueado (Roystonea regia)."""
    c = mk(30, h)
    cx = 15
    for j in range(14, h):
        px(c, cx, j, "t" if (j // 4) % 2 else "o")
        if h - j > 4:
            px(c, cx - 1, j, "t")
    # penacho: hojas en 7 direcciones arqueadas (líneas, no blob)
    import math
    for k in range(7):
        ang = 180 + k * 45
        for r in range(3, 13):
            x = cx + int(r * math.cos(math.radians(ang)) * 1.1)
            y = 13 + int(r * math.sin(math.radians(ang)) * 0.35 - r * 0.15)
            if 0 <= x < 30 and 0 <= y < h:
                px(c, x, y, "g" if r < 6 else "b")
    # yemas doradas en el centro del penacho
    px(c, cx - 1, 10, "U"); px(c, cx, 10, "U"); px(c, cx + 1, 10, "U")
    return c


def flamboyan():
    """Flamboyán: copa aparasolada ancha con flores rojas (Delonix regia)."""
    c = mk(30, 36)
    for j in range(26, 36):
        px(c, 14, j, "t"); px(c, 15, j, "t")
        if j % 4 == 0:
            px(c, 13, j, "t")
    for k in range(4):
        x0, y0 = 14, 26
        for st in range(7):
            x0 += (k - 1.5) * 1.3
            y0 -= 2
            px(c, int(x0), int(y0), "t")
    for j in range(2, 17):
        wj = 26 if 7 <= j <= 13 else 18
        for i in range((30 - wj) // 2, (30 + wj) // 2):
            px(c, i, j, "g" if (i + j) % 7 else "b")
    # racimos rojos bien visibles (3 píxeles)
    for (i, j) in ((6, 6), (7, 6), (12, 4), (13, 4), (19, 7), (20, 7), (9, 10), (10, 10), (16, 11), (22, 5), (23, 5), (14, 3), (5, 9), (8, 7), (17, 4), (21, 9), (11, 12), (15, 9), (24, 6), (4, 12)):
        px(c, i, j, "R")
    return c


# ------------------------------------------------------------------------ props
def tinajon():
    """Tinajón: tinaja de barro grande sobre base de piedra."""
    c = mk(14, 12)
    for j in range(2, 9):
        w = [6, 8, 10, 10, 9, 8, 7][j - 2]
        for i in range((14 - w) // 2, (14 + w) // 2):
            px(c, i, j, "t" if i % 3 else "o")
    px(c, 4, 9, "t"); px(c, 9, 9, "t")
    px(c, 5, 10, "o"); px(c, 8, 10, "o")
    px(c, 5, 1, "o"); px(c, 8, 1, "o")
    px(c, 6, 0, "o"); px(c, 7, 0, "o")
    return c


def farola():
    """Farola de acera con brazo y cable."""
    c = mk(8, 30)
    for j in range(4, 30):
        px(c, 4, j, "x"); px(c, 5, j, "x")
    for i in range(0, 8):
        px(c, i, 4, "x")
    px(c, 1, 3, "U"); px(c, 2, 3, "U"); px(c, 1, 4, "U"); px(c, 2, 4, "U")
    px(c, 2, 2, "U"); px(c, 1, 2, "U")
    px(c, 0, 5, "G")
    return c


def ropa_tendida(w=40):
    """Tendedero con ropa colgada (prendas legibles de 2-3 px de alto)."""
    c = mk(w, 14)
    for i in range(w):
        px(c, i, 0, "x")
        px(c, i, 1, "x")
    random.seed(3)
    for i in range(4, w - 5, 7):
        h = random.randint(4, 7)
        col = random.choice(["C", "a", "p", "E", "w"])
        for j in range(2, h + 2):
            px(c, i, j, col)
            px(c, i + 1, j, col)
            if j == 2:
                px(c, i + 2, j, col)
    return c


# -------------------------------------------------------------------- suelos
def suelo_tile(kind, w=16, h=16):
    c = mk(w, h)
    if kind == "asfalto":
        for j in range(h):
            for i in range(w):
                px(c, i, j, "x" if (i * 7 + j * 3) % 11 == 0 else "k")
    elif kind == "adoquin":
        # adoquines con junta clara
        for j in range(h):
            for i in range(w):
                off = (j // 8) % 2
                px(c, i, j, "f")
        for j in range(0, h, 8):
            for i in range(w):
                px(c, i, j, "F")
        for j in range(h):
            for i in range((j // 8) % 2 * 8 - 8, w, 16):
                for jj in range(8):
                    if 0 <= jj + (j // 8) * 8 < h:
                        px(c, i + 4, j, "F") if False else None
        for j in range(h):
            for i in range(w):
                if i % 8 == (4 if (j // 8) % 2 else 0):
                    px(c, i, j, "F")
    elif kind == "acera":
        # baldosa de acera con sardinel
        for j in range(h):
            for i in range(w):
                px(c, i, j, "F" if (i in (0, 15) or j in (0, 15)) else "w")
                if (i + j) % 9 == 0:
                    px(c, i, j, "f")
    elif kind == "mosaico":
        # mosaico hidráulico: motivo geométrico 2 tonos
        for j in range(h):
            for i in range(w):
                px(c, i, j, "C")
        for j in range(h):
            for i in range(w):
                if (i - j) % 8 == 0 or (i + j) % 8 == 0:
                    px(c, i, j, "R")
        for j in range(4, 12):
            for i in range(4, 12):
                if abs(i - 8) + abs(j - 8) <= 3:
                    px(c, i, j, "a")
    return c


# ------------------------------------------------------------------ muebles
def mecedora():
    """Mecedora 18×16: respaldo curvado alto, brazos, asiento, patas y
    patines curvos unidos en un esqueleto continuo. Corrección mínima de la
    tercera revisión (ronda VLM 3): respaldo y asiento quedaban como barras
    sueltas sin unión visible — ahora brazos+asiento+patas conectan el
    respaldo con los patines en una sola silueta."""
    c = mk(18, 16)
    # 1) respaldo curvado alto (3 px de grosor): la firma de la mecedora
    for j in range(0, 7):
        d = 1 if j >= 5 else 0
        px(c, 2 + d, j, "O"); px(c, 3 + d, j, "O"); px(c, 4 + d, j, "t")
    # 2) brazos horizontales que unen respaldo y frente
    for i in range(2, 16):
        px(c, i, 5, "O")
    # 3) asiento de 3 filas, unido al respaldo y al frente
    for i in range(3, 14):
        px(c, i, 6, "O")
        px(c, i, 7, "t")
        px(c, i, 8, "t")
    for j in range(6, 9):
        px(c, 13, j, "O"); px(c, 14, j, "t")
    # 4) patas que bajan del asiento a los patines
    for i in (4, 10):
        for j in range(9, 12):
            px(c, i, j, "t")
    # 5) patines curvos continuos, más gruesos en el centro
    for i in range(0, 18):
        j = 15 - abs(8 - i) // 2
        if 11 <= j <= 15:
            px(c, i, j, "t")
        if abs(8 - i) <= 4 and j >= 14:
            px(c, i, j - 1, "t")
    return c


def sofa():
    c = mk(32, 14)
    for j in range(2, 12):
        for i in range(0, 32):
            px(c, i, j, "a")
    for i in range(0, 32):
        px(c, i, 2, "P"); px(c, i, 12, "P")
    for j in range(2, 12):
        px(c, 0, j, "P"); px(c, 31, j, "P")
    # cojines
    for i in range(3, 14):
        px(c, i, 6, "E"); px(c, i, 7, "E")
    for i in range(18, 29):
        px(c, i, 6, "E"); px(c, i, 7, "E")
    return c


def tv_vieja():
    c = mk(20, 14)
    # mueble
    for j in range(6, 14):
        for i in range(0, 20):
            px(c, i, j, "O" if j < 12 else "t")
    # televisor
    for j in range(0, 8):
        for i in range(2, 18):
            px(c, i, j, "f" if (i in (2, 17) or j in (0, 7)) else "k")
    for j in range(2, 6):
        for i in range(4, 16):
            px(c, i, j, "q" if (i + j) % 2 else "E")
    px(c, 18, 3, "U")
    return c


def refri():
    """Refrigerador clásico con puerta y tirador.
    Corrección mínima de la tercera revisión: el cuerpo «w» (blanco puro)
    era invisible sobre el damero claro de la hoja de detalle y la nevera
    se leía como «escalera» de dos barandillas; el cuerpo pasa a «C» (crema,
    tono de nevera cubana real) y el tirador se hace vertical."""
    c = mk(14, 20)
    for j in range(0, 20):
        for i in range(2, 12):
            px(c, i, j, "C")
        px(c, 2, j, "F"); px(c, 11, j, "f")
    # divisiones: congelador (j=2) y puerta (j=5)
    for j in (2, 5):
        for i in range(3, 10):
            px(c, i, j, "F")
    # tirador vertical de la puerta (4 px: se lee como manija, no como punto)
    for j in range(8, 12):
        px(c, 10, j, "x")
    px(c, 2, 19, "f"); px(c, 11, 19, "f")
    return c


def mesa_redonda():
    c = mk(18, 18)
    for j in range(2, 12):
        for i in range(0, 18):
            if (i - 9) ** 2 / 81 + (j - 7) ** 2 / 25 <= 1:
                px(c, i, j, "O" if j % 3 else "t")
    px(c, 8, 12, "t"); px(c, 9, 12, "t")
    px(c, 8, 13, "t"); px(c, 9, 13, "t")
    return c


def cocina_gas():
    c = mk(16, 12)
    for j in range(2, 12):
        for i in range(0, 16):
            px(c, i, j, "w" if j < 10 else "f")
    # 4 quemadores oscuros en fila (corrección mínima de la tercera revisión:
    # 2 quemadores aislados se leían como «ojos» de una cara; cuatro en fila
    # leen como parrilla de cocina)
    for cx in (1, 5, 9, 13):
        px(c, cx, 2, "x"); px(c, cx + 1, 2, "x")
        px(c, cx, 3, "x"); px(c, cx + 1, 3, "x")
    px(c, 7, 6, "U"); px(c, 8, 6, "U")
    # puerta del horno (línea oscura con el tirador encima)
    for i in range(3, 13):
        px(c, i, 8, "x")
    return c


def olla_presion():
    """Olla de presión 8×7: válvula oscura elevada, tapa en gris medio,
    asas laterales y cuerpo de acero liso. Corrección mínima de la tercera
    revisión (ronda VLM 5): válvula y tapa ambas oscuras se fundían en una
    banda; ahora la válvula es un bulto estrecho sobre una tapa intermedia,
    legible a 8×."""
    c = mk(8, 7)
    # válvula oscura estrecha y elevada (se lee como válvula, no como banda)
    px(c, 3, 0, "x"); px(c, 4, 0, "x")
    # tapa en gris medio (contraste entre válvula oscura y cuerpo claro)
    for i in range(1, 7):
        px(c, i, 1, "f")
    # cuerpo de acero liso con sombra lateral derecha
    for j in range(2, 6):
        for i in range(1, 7):
            px(c, i, j, "w")
        px(c, 6, j, "f")
    # asas oscuras que sobresalen a los lados
    px(c, 0, 2, "x"); px(c, 7, 2, "x")
    # base con sombra
    for i in range(1, 7):
        px(c, i, 6, "f")
    return c


def planta_maceta():
    c = mk(10, 12)
    for j in range(7, 12):
        for i in range(2, 8):
            px(c, i, j, "t" if (i + j) % 3 else "o")
    for (i, j) in ((4, 6), (5, 6), (3, 5), (6, 5), (4, 4), (5, 3), (2, 4), (7, 4), (3, 2), (6, 3)):
        px(c, i, j, "g")
    return c


def cuadro():
    c = mk(12, 10)
    for j in range(0, 10):
        for i in range(0, 12):
            px(c, i, j, "U" if (i in (0, 11) or j in (0, 9)) else "q")
    px(c, 5, 4, "R"); px(c, 6, 5, "g")
    return c


# ------------------------------------------------------------------- escena 1
def calle_cubana():
    """Calle completa: 3 edificios, acera, calle, vehículos, NPC, palma,
    flamboyán, tinajón, tendedero, farola y cables. Composición por imágenes
    PIL (cada recurso conserva SU paleta: nunca se mezclan chars)."""
    import gen_muestra_arquitectura as arch
    import gen_muestra_vehiculos as veh
    from nmart import to_img
    Wc, Hc = 200, 196
    # 1) suelo + cielo (chars de PAL únicamente)
    ground = mk(Wc, Hc)
    for j in range(0, 20):
        for i in range(Wc):
            px(ground, i, j, "q" if j % 5 else "E")
    for j in range(20, 118):
        for i in range(Wc):
            px(ground, i, j, "q" if j % 9 == 0 else "E")
    # acera con juntas
    for j in range(118, 133):
        for i in range(Wc):
            px(ground, i, j, "f" if (i % 8 == 0 or j % 8 == 0) else "w")
    # sardinel
    for i in range(Wc):
        px(ground, i, 133, "F"); px(ground, i, 134, "f")
    # asfalto con moteado
    for j in range(134, Hc):
        for i in range(Wc):
            px(ground, i, j, "x" if (i * 5 + j * 3) % 13 == 0 else "k")
    # tramo de adoquín (variación de material de calle)
    for j in range(150, Hc):
        for i in range(0, 48):
            px(ground, i, j, "f" if (i % 8 == (4 if (j // 8) % 2 else 0)) or j % 8 == 0 else "k")
    # línea discontinua central
    for i in range(10, Wc - 8, 18):
        for d in range(6):
            px(ground, i + d, 172, "w")
    base = to_img(ground).convert("RGBA")
    dr = ImageDraw.Draw(base)
    # 2) edificios (cada uno con su paleta propia)
    base.alpha_composite(to_img(arch.edificio_colonial(), pal=arch.pal("colonial")), (2, 22))
    base.alpha_composite(to_img(arch.edificio_cincuentas(), pal=arch.pal("cincuentas")), (68, 30))
    base.alpha_composite(to_img(arch.edificio_contemporanea(), pal=arch.pal("contemporanea")), (134, 30))
    # 3) vehículos con sombra bajo chasis
    for spr, (vx, vy) in [(veh.almendron(), (26, 138)), (veh.lada(), (118, 142))]:
        sh = shadow_ellipse(30, 5, 70)
        base.alpha_composite(sh, (vx + 1, vy + 14))
        base.alpha_composite(to_img(spr, pal=veh.PALV), (vx, vy))
    # 4) personajes (idle) sobre la acera, con sombra
    for cfg, xx in [(PLAYER_WALK_CFG, 86), (NPC_VEND_CFG, 150), (NPC_EST_CFG, 44)]:
        layers = new_layers()
        draw_frame(layers, cfg, "down", 0, "idle")
        base.alpha_composite(shadow_ellipse(14, 3, 70), (xx + 1, 116))
        base.alpha_composite(to_img(composite(layers)), (xx, 86))
    # 5) vegetación y mobiliario urbano (chars de PAL)
    base.alpha_composite(to_img(palma_real()), (168, 22))
    base.alpha_composite(to_img(flamboyan()), (4, 78))
    base.alpha_composite(to_img(tinajon()), (156, 106))
    base.alpha_composite(to_img(farola()), (22, 88))
    base.alpha_composite(to_img(ropa_tendida(36)), (66, 40))
    # 6) cables eléctricos enmarañados entre fachadas
    for (x0, y0, x1, y1) in ((2, 26, 68, 24), (68, 24, 134, 20), (134, 20, 198, 26),
                              (30, 30, 100, 38), (100, 38, 170, 32)):
        dr.line([(x0, y0), (x1, y1)], fill=(20, 24, 26, 255), width=1)
    return base


PLAYER_WALK_CFG = {
    "skin": "2", "skin_sh": "3", "hair": "corto", "hair_color": "k", "hair_sh": "x",
    "shirt": "C", "shirt_sh": "e", "pants": "a", "pants_sh": "I",
    "shoe": "w", "shoe_sh": "x", "torso_w": 10, "torso_h": 6, "legs_h": 10,
    "leg_w": 3, "head_w": 10, "details": ["guayabera"], "accessories": [],
}
NPC_VEND_CFG = {
    "skin": "3", "skin_sh": "4", "hair": "gris_canas", "hair_color": "x", "hair_sh": "f",
    "shirt": "g", "shirt_sh": "b", "apron": "a", "pants": "f", "pants_sh": "x",
    "shoe": "k", "shoe_sh": "I", "torso_w": 12, "torso_h": 7, "legs_h": 8,
    "leg_w": 3, "head_w": 10, "y_offset": 2, "mustache": True,
    "details": ["apron"], "accessories": ["gorra"], "cap_color": "b",
}
NPC_EST_CFG = {
    "skin": "1", "skin_sh": "2", "hair": "cola", "hair_color": "k", "hair_sh": "x",
    "shirt": "E", "shirt_sh": "P", "pants": "P", "pants_sh": "I", "skirt": True,
    "shoe": "w", "shoe_sh": "x", "torso_w": 8, "torso_h": 6, "legs_h": 11,
    "leg_w": 2, "head_w": 10, "details": ["uniforme"], "accessories": ["mochila"], "pack_color": "R",
}


# ------------------------------------------------------------------- escena 2
# Muebles del interior en su ORDEN de composición real. La hoja de detalle
# se construye desde ESTA lista: lo que se muestra es exactamente lo que hay
# en la escena (misma pieza, misma posición).
MUEBLES_INTERIOR = [
    ("sofá", sofa, 8, 96),
    ("TV antigua", tv_vieja, 56, 96),
    ("cuadro", cuadro, 30, 60),
    ("planta", planta_maceta, 12, 86),
    ("mesa", mesa_redonda, 88, 104),
    ("mecedora", mecedora, 118, 100),
    ("refrigerador", refri, 150, 92),
    ("cocina de gas", cocina_gas, 132, 118),
    ("olla de presión", olla_presion, 136, 112),
]

# Los 6 muebles que el titular pidió ver en detalle (tercera revisión,
# 2026-12-05).
DETALLE_INTERIOR = ["sofá", "TV antigua", "mecedora", "refrigerador",
                    "cocina de gas", "olla de presión"]


def interior_vivienda():
    """Sala-comedor-cocina cubana: mosaico hidráulico, mecedora, sofá,
    TV vieja, refri, cocina de gas con ollas, plantas y cuadros.
    Corregido 2026-12-05 (auditoría + revisión VLM; fecha corregida desde
    «2026-12-06»: la pasada correctiva ocurría en America/Havana del
    2026-12-05 y se fechó mal con el reloj del agente — nota conservada para
    trazabilidad): el suelo estaba arriba y los muebles flotaban sin muros;
    ahora muro arriba (0-79), mosaico abajo (80-143) y los muebles apoyados
    sobre el suelo. Los muebles se componen desde MUEBLES_INTERIOR (mismo
    orden de siempre: salida idéntica a la versión anterior)."""
    Wc, Hc = 176, 144
    c = mk(Wc, Hc)
    # ---- muro superior (0..79) crema con friso, zócalo abajo
    for y in range(0, 79):
        for x in range(Wc):
            px(c, x, y, "C" if y % 7 else "w")
    for x in range(Wc):
        px(c, x, 78, "f")
        px(c, x, 79, "x")
    # ---- suelo de mosaico hidráulico (4×4 motivos) en toda la zona baja
    for ty in range(4):
        for tx in range(11):
            cc(c, suelo_tile("mosaico"), tx * 16, 80 + ty * 16)
    # ---- puerta en el muro (120..135, hasta el zócalo)
    for j in range(50, 78):
        for i in range(120, 136):
            px(c, i, j, "O" if i in (120, 135) else ("o" if j % 4 else "t"))
    px(c, 132, 64, "U")                                  # pomo cromo
    # ---- ventana con reja y cortina en el muro (24..47)
    for j in range(50, 66):
        for i in range(24, 48):
            px(c, i, j, "D")
        if j % 2 == 0:
            for i in range(26, 46):
                px(c, i, j, "p" if (i // 4) % 2 else "C")
    for i in (26, 31, 36, 41):
        for j in range(50, 66):
            px(c, i, j, "k")
    # ---- muebles, en el orden de composición declarado (sin cambios)
    for _nombre, fn, x, y in MUEBLES_INTERIOR:
        cc(c, fn(), x, y)
    return c


def _ver_en_escena(nombre, sprite, escena, x, y, tol=0.85):
    """Comprueba que la pieza `sprite` aparece de verdad en `escena` en (x, y):
    proporción de píxeles del sprite presentes en la región correspondiente
    de la escena. Tolerancia 0.85 por los solapes legítimos de composición
    (p. ej. la planta tapa el borde superior del sofá, dibujada después)."""
    sp, esc = sprite.load(), escena.load()
    total = presentes = 0
    for j in range(sprite.height):
        for i in range(sprite.width):
            if sp[i, j][3] == 0:            # transparente del sprite: no aplica
                continue
            total += 1
            sx, sy = x + i, y + j
            if (0 <= sx < escena.width and 0 <= sy < escena.height
                    and esc[sx, sy][:3] == sp[i, j][:3]):
                presentes += 1
    ratio = (presentes / total) if total else 0.0
    if ratio < tol:
        raise AssertionError(
            f"{nombre}: no aparece en la escena en ({x}, {y}) — "
            f"{presentes}/{total} píxeles ({ratio:.0%}) < {tol:.0%}")
    return ratio


def hoja_detalle_interior():
    """Hoja de DETALLE del interior de vivienda (tercera revisión del titular,
    2026-12-05): los 6 muebles pedidos — sofá, TV antigua, mecedora,
    refrigerador, cocina de gas, olla de presión — a escala entera 4× y a
    tamaño real 1×, con etiquetas discretas y la posición exacta que ocupan
    en la escena. Cada pieza se verifica contra la escena REAL antes de
    mostrarse. La escena y sus recursos NO se modifican. Devuelve
    (imagen, verificaciones) para registro y pruebas."""
    ESC = 4
    PANEL_W, PANEL_H, GAP = 252, 150, 14
    MARGEN, ARR = 16, 96
    f_tit = ui_font(19, bold=True)
    f_sub = ui_font(12)
    f_nom = ui_font(13, bold=True)
    f_dat = ui_font(11)

    W = MARGEN * 2 + 3 * PANEL_W + 2 * GAP

    escena = to_img(interior_vivienda(), pal=PALE)      # escena REAL, sin tocar
    piezas = [(n, fn, x, y) for n, fn, x, y in MUEBLES_INTERIOR
              if n in DETALLE_INTERIOR]
    assert len(piezas) == 6, "faltan muebles pedidos en MUEBLES_INTERIOR"

    # subtítulo partido en líneas MEDIDAS: nada cortado por el borde derecho
    dummy = ImageDraw.Draw(Image.new("RGB", (8, 8)))
    subtexto = ("misma pieza y misma posición que interior-vivienda-176x144.png · "
                "escala entera 4× (8× en las piezas diminutas) y tamaño real 1× · "
                "presencia verificada en la escena")
    ancho_texto = W - 2 * MARGEN
    lineas_sub, actual = [], ""
    for palabra in subtexto.split(" "):
        prueba = (actual + " " + palabra).strip()
        if dummy.textlength(prueba, font=f_sub) <= ancho_texto or not actual:
            actual = prueba
        else:
            lineas_sub.append(actual)
            actual = palabra
    if actual:
        lineas_sub.append(actual)
    for linea in lineas_sub:
        assert dummy.textlength(linea, font=f_sub) <= ancho_texto, \
            f"subtítulo desborda el lienzo: {linea}"
    # la altura de cabecera crece con el número de líneas reales
    ARR = 46 + len(lineas_sub) * 18 + 14
    H = ARR + 2 * PANEL_H + GAP + 56
    im = Image.new("RGB", (W, H), (245, 243, 238))
    dr = ImageDraw.Draw(im)

    verificaciones = {}
    dr.text((MARGEN, 14), "DETALLE DEL INTERIOR DE VIVIENDA — 6 MUEBLES CLAVE",
            font=f_tit, fill=(20, 26, 32))
    assert dummy.textlength("DETALLE DEL INTERIOR DE VIVIENDA — 6 MUEBLES CLAVE",
                            font=f_tit) <= ancho_texto, "título desborda el lienzo"
    for i, linea in enumerate(lineas_sub):
        dr.text((MARGEN, 46 + i * 18), linea, font=f_sub, fill=(90, 96, 102))

    for k, (nombre, fn, x, y) in enumerate(piezas):
        fila, col = divmod(k, 3)
        px0 = MARGEN + col * (PANEL_W + GAP)
        py0 = ARR + fila * (PANEL_H + GAP)
        sprite = to_img(fn(), pal=PALE)
        verificaciones[nombre] = round(
            _ver_en_escena(nombre, sprite, escena, x, y), 3)
        # escala entera adaptada: las piezas diminutas (< 12 px) se muestran
        # a ×8 para que la revisión humana pueda distinguirlas de verdad
        esc_item = ESC * 2 if max(sprite.width, sprite.height) < 12 else ESC
        # panel: fondo damero claro + pieza ampliada centrada + pieza 1× en franja
        panel = Image.new("RGB", (PANEL_W, PANEL_H), (250, 250, 250))
        d2 = ImageDraw.Draw(panel)
        for yy in range(0, PANEL_H, 10):
            for xx in range(0, PANEL_W, 10):
                if (xx // 10 + yy // 10) % 2:
                    d2.rectangle([xx, yy, xx + 9, yy + 9], fill=(222, 222, 222))
        grande = sprite.resize((sprite.width * esc_item, sprite.height * esc_item), Image.NEAREST)
        gx = (PANEL_W - grande.width) // 2
        gy = 40 + (PANEL_H - 76 - grande.height) // 2
        panel.paste(grande, (gx, gy), grande)
        # franja inferior reservada para el tamaño real 1× (margen garantizado)
        y1x = PANEL_H - 38 + (26 - sprite.height) // 2
        panel.paste(sprite, (14, y1x), sprite)
        im.paste(panel, (px0, py0))
        # etiquetas discretas (comprobadas dentro del panel)
        dr.text((px0 + 10, py0 + 8), nombre.upper(), font=f_nom, fill=(20, 26, 32))
        dato = f"{sprite.width}×{sprite.height} · en escena ({x}, {y})"
        if esc_item != ESC:
            dato += f" · mostrado a ×{esc_item}"
        bb = dr.textbbox((px0 + 10, py0 + 26), dato, font=f_dat)
        assert bb[2] <= px0 + PANEL_W, f"etiqueta desborda el panel: {nombre}"
        dr.text((px0 + 10, py0 + 26), dato, font=f_dat, fill=(96, 104, 112))
        bb1x = dr.textbbox((px0 + 18 + sprite.width, py0 + y1x + sprite.height // 2),
                           "1× (tamaño real)", font=f_dat, anchor="lm")
        assert bb1x[2] <= px0 + PANEL_W, f"etiqueta 1× desborda el panel: {nombre}"
        dr.text((px0 + 18 + sprite.width, py0 + y1x + sprite.height // 2),
                "1× (tamaño real)", font=f_dat, fill=(110, 116, 122), anchor="lm")

    dr.text((MARGEN, H - 26), "REVIEW_REQUIRED — pendiente del veredicto humano del "
                             "titular · la escena original (176×144) no se modifica",
            font=f_dat, fill=(110, 116, 122))
    assert dummy.textlength("REVIEW_REQUIRED — pendiente del veredicto humano del "
                            "titular · la escena original (176×144) no se modifica",
                            font=f_dat) <= ancho_texto, "pie desborda el lienzo"
    return im, verificaciones


# ------------------------------------------------------------------- catálogo
_ID_RE = re.compile(r"^SAMPLE-ESCE-(\d+)$")


def registrar(path, notas):
    """Registra la hoja de detalle vía catalog_io (punto único de escritura;
    la versión se deriva del contenido)."""
    cat = catalog_io.cargar()
    num = max((int(m.group(1)) for r in cat["recursos"]
               for m in [_ID_RE.match(r.get("id", ""))] if m), default=157)
    for r in cat["recursos"]:
        if r["path"] == path:
            r["notas"] = notas
            nuevos = 0
            break
    else:
        num += 1
        cat["recursos"].append({
            "id": f"SAMPLE-ESCE-{num:03d}",
            "name": os.path.basename(path),
            "path": path,
            "category": "samples/escenas",
            "formato": "PNG",
            "estado": "REVIEW_REQUIRED",
            "procedencia": "original (pipeline tools/art)",
            "licencia": "propietario (proyecto)",
            "notas": notas,
        })
        nuevos = 1
    cambio, version = catalog_io.guardar(cat)
    return nuevos, cat["total_recursos"], version, cambio


def main():
    os.makedirs(OUT, exist_ok=True)
    calle = calle_cubana()
    calle.save(f"{OUT}/calle-cubana-200x196.png", "PNG")
    calle.resize((200 * 3, 196 * 3), Image.NEAREST).save(f"{OUT}/calle-cubana-200x196-x3.png", "PNG")
    # ciclo horario sobre la escena real
    for name in ("amanecer", "atardecer", "noche"):
        ov = Image.open(f"{ROOT}/assets/clima/ciclo-horario/overlay-{name}-360x640.png").convert("RGBA")
        ov2 = ov.resize(calle.size, Image.NEAREST)
        sc = calle.copy(); sc.alpha_composite(ov2)
        sc.save(f"{OUT}/calle-cubana-{name}-200x196.png", "PNG")
        sc.resize((200 * 3, 196 * 3), Image.NEAREST).save(f"{OUT}/calle-cubana-{name}-200x196-x3.png", "PNG")
    inter = interior_vivienda()
    save(inter, f"{OUT}/interior-vivienda-176x144.png", pal=PALE)
    upscale(inter, 3, pal=PALE).save(f"{OUT}/interior-vivienda-176x144-x3.png")
    # hoja de detalle (tercera revisión): 6 muebles verificados contra la escena
    hoja, verif = hoja_detalle_interior()
    hoja.save(f"{OUT}/hoja-detalle-interior.png", "PNG")
    nuevos, total, version, cambio = registrar(
        "assets/samples/escenas/hoja-detalle-interior.png",
        "hoja de detalle del interior: 6 muebles (sofá, TV antigua, mecedora, "
        "refrigerador, cocina de gas, olla de presión) a escala entera 4× y "
        "tamaño real 1×, con posición en escena y presencia verificada "
        "automáticamente; material de revisión, no sprite de producción")
    print("OK escenas ->", OUT)
    print(f"detalle interior: 6/6 muebles verificados en escena ({verif})")
    print(f"catálogo: {total} recursos · versión {version} · "
          f"{'contenido actualizado' if cambio else 'sin cambios (contenido idéntico)'}")


if __name__ == "__main__":
    main()
