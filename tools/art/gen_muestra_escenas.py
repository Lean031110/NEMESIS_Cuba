#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_muestra_escenas.py — Escenas de validación (orden §15.7/§15.8 y §21).
Calle cubana compuesta e interior de vivienda, usando SOLO recursos reales
de producción/muestras del paquete (fachadas, vehículos, personajes, clima).

Referencias cubanas registradas en docs/art/CUBAN_VISUAL_REFERENCES.md:
palma real (Roystonea regia, tallo único alto), flamboyán (copa aparasolada,
flor roja), tinajones, ropas tendidas, cables enmarañados, mosaicos hidráulicos,
mecedora, refri, TV vieja.
Salida: assets/samples/escenas/
"""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
from nmart import (PAL, mk, px, rect, line, save, upscale, to_img, compose as cc,
                   shadow_ellipse, draw_text57)
import nmart
from nmart_humanoid import new_layers, draw_frame, composite

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "assets", "samples", "escenas")
SPR = os.path.join(ROOT, "assets", "samples")

# fix 2026-12-06 (auditoría): el carácter 'O' (tono claro emparejado con la
# sombra 't' en muebles y paredes) no existía en PAL y quedaba TRANSPARENTE en
# la base y MAGENTA en el escalado ×3. Se mapea a 'e' (beige) — tono claro
# dentro de la paleta declarada, sin colores huérfanos.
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
    c = mk(18, 16)
    # asiento
    for i in range(4, 12):
        px(c, i, 6, "O"); px(c, i, 7, "t")
    # respaldo curvado
    for j in range(0, 6):
        px(c, 3, j, "O"); px(c, 4, j, "t")
        px(c, 14 - j // 2 if j > 3 else 14, j, "O")
    # reposabrazos
    px(c, 2, 5, "O"); px(c, 15, 5, "O")
    # patines curvos (mecedora)
    for i in range(0, 18):
        j = 15 - abs(8 - i) // 2
        if 12 <= j <= 15:
            px(c, i, j, "t")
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
    """Refrigerador clásico con puerta y tirador."""
    c = mk(14, 20)
    for j in range(0, 20):
        for i in range(2, 12):
            px(c, i, j, "w")
        px(c, 2, j, "F"); px(c, 11, j, "f")
    px(c, 10, 8, "x"); px(c, 10, 12, "x")
    for j in (2, 5):
        for i in range(3, 10):
            px(c, i, j, "F")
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
    for (cx, cy) in ((4, 2), (11, 2)):
        px(c, cx, cy, "x"); px(c, cx + 1, cy, "x")
        px(c, cx, cy + 1, "x"); px(c, cx + 1, cy + 1, "x")
    px(c, 7, 6, "U"); px(c, 8, 6, "U")
    return c


def olla_presion():
    c = mk(8, 7)
    for j in range(2, 7):
        for i in range(1, 7):
            px(c, i, j, "F" if (i + j) % 5 else "f")
    px(c, 2, 1, "x"); px(c, 5, 1, "x")
    px(c, 3, 0, "x"); px(c, 4, 0, "x")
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
def interior_vivienda():
    """Sala-comedor-cocina cubana: mosaico hidráulico, mecedora, sofá,
    TV vieja, refri, cocina de gas con ollas, plantas y cuadros.
    Corregido 2026-12-06 (auditoría + revisión VLM): el suelo estaba arriba
    y los muebles flotaban sin muros; ahora muro arriba (0-79), mosaico abajo
    (80-143) y los muebles apoyados sobre el suelo."""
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
    # ---- sala (izquierda)
    cc(c, sofa(), 8, 96)
    cc(c, tv_vieja(), 56, 96)
    cc(c, cuadro(), 30, 60)
    cc(c, planta_maceta(), 12, 86)
    # ---- comedor (centro)
    cc(c, mesa_redonda(), 88, 104)
    cc(c, mecedora(), 118, 100)
    # ---- cocina (derecha)
    cc(c, refri(), 150, 92)
    cc(c, cocina_gas(), 132, 118)
    cc(c, olla_presion(), 136, 112)
    return c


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
    print("OK escenas ->", OUT)


if __name__ == "__main__":
    main()
