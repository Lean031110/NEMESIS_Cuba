#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
nmart_humanoid.py — Motor de personajes por capas para NÉMESIS CUBA.

Garantías (orden §8-§9):
  - todas las capas comparten la MISMA rejilla por dirección/pose/frame;
  - ninguna capa se congela ni se desplaza (el pelo sigue a la cabeza);
  - los NPC se diferencian por silueta, ropa, pelo, proporciones y accesorios,
    no solo por color.

Malla: 16×32, pivote en pies (0.5, 1.0). Zancada de 4 fases reales.
"""
from nmart import mk, px, dims, compose

H = 32          # alto de malla
W = 16          # ancho de malla
HEAD_Y0 = 2     # primera fila de cabeza estándar


# ------------------------------------------------------------------ estructura
def head_rows(cfg):
    return HEAD_Y0 + (cfg.get("hair_extra", 0) if cfg.get("hair_extra") else 0)


def layout(cfg):
    """Devuelve (head_y, neck_y, torso_y, torso_h, legs_y, legs_h, foot_y)."""
    head_h = 8
    torso_h = cfg.get("torso_h", 6)
    legs_h = cfg.get("legs_h", 10)
    head_y = 2 + cfg.get("y_offset", 0)
    neck_y = head_y + head_h
    torso_y = neck_y + 1
    legs_y = torso_y + torso_h
    foot_y = legs_y + legs_h          # primera fila de zapato
    return head_y, neck_y, torso_y, torso_h, legs_y, legs_h, foot_y


# --------------------------------------------------------------------- cabeza
def draw_head(layers, cfg, direction, hy, bob=0):
    """Cabeza + cara en la capa base. hy = fila superior tras bob."""
    hy += bob
    sk, sks = cfg["skin"], cfg.get("skin_sh", "2" if cfg["skin"] == "1" else "3")
    tw = cfg.get("head_w", 10)
    x0 = (W - tw) // 2
    base = layers["base"]
    # bloque craneal redondeado 10×8
    rows = [(2, tw - 3), (1, tw - 2), (0, tw), (0, tw), (0, tw), (0, tw), (1, tw - 2), (1, tw - 2)]
    for j, (a, b) in enumerate(rows):
        for i in range(a, b):
            px(base, x0 + i, hy + j, sk)
    # sombreado lateral derecho (luz desde arriba-izquierda)
    for j in range(2, 7):
        for i in range(tw - 2, tw):
            px(base, x0 + i, hy + j, sks)
    # cuello (2 filas: nunca deja hueco en el bob)
    for i in range(4, 6 + (1 if tw > 10 else 0)):
        px(base, i, hy + 8, sk)
        px(base, i, hy + 9, sk)
    if direction == "down":
        # ojos 2px separados + boca
        ey, ey2 = hy + 5, hy + 5
        px(base, 6, ey, "k"); px(base, 9, ey2, "k")
        px(base, 7, hy + 7, sks); px(base, 8, hy + 7, sks)
        if cfg.get("gafas"):
            # gafas: armazón oscura alrededor de los ojos + puente + brazos
            px(base, 5, ey, "k"); px(base, 7, ey, "k")
            px(base, 8, ey, "k"); px(base, 10, ey, "k")
            px(base, 7, ey - 1, "k"); px(base, 8, ey - 1, "k")
            px(base, 4, ey - 1, "k"); px(base, 11, ey - 1, "k")   # brazos
        if cfg.get("mustache"):
            for i in (6, 7, 8, 9):
                px(base, i, hy + 6, "k")
    elif direction == "up":
        pass  # nuca: el pelo cubre (capa pelo)
    else:  # perfil izquierdo (derecha = espejo)
        px(base, x0 + 3, hy + 5, "k")            # ojo de perfil
        if cfg.get("gafas"):
            px(base, x0 + 2, hy + 5, "k"); px(base, x0 + 4, hy + 5, "k")
            px(base, x0 + 3, hy + 4, "k")
        px(base, x0 + 1, hy + 6, sk)               # nariz
        px(base, x0 + 1, hy + 6, sks)
        if cfg.get("mustache"):
            px(base, x0 + 2, hy + 6, "k"); px(base, x0 + 3, hy + 6, "k")


# ---------------------------------------------------------------------- torso
def draw_torso(layers, cfg, direction, ty, th, bob=0, arm_swing=0):
    """Torso+brazos en capas camisa/base. arm_swing: -1/0/1 desplaza manos."""
    ty += bob
    base, shirt = layers["base"], layers["camisa"]
    tw = cfg.get("torso_w", 10)
    if direction in ("left", "right"):
        tw = max(tw - 2, 6)          # el perfil es más estrecho que el frente
    x0 = (W - tw) // 2
    sh, shs = cfg["shirt"], cfg.get("shirt_sh")
    if shs is None:
        shs = sh
    # bloque torso
    for j in range(th):
        for i in range(tw):
            px(shirt, x0 + i, ty + j, sh)
    # sombreado derecho
    for j in range(1, th):
        for i in range(tw - 2, tw):
            px(shirt, x0 + i, ty + j, shs)
    if direction in ("down", "up"):
        # brazos 2px a los lados (mangas camisa + mano base)
        for j in range(th + 2):
            px(shirt, x0 - 1, ty + j, sh); px(shirt, x0, ty + j, sh)
            px(shirt, x0 + tw, ty + j, sh); px(shirt, x0 + tw + 1, ty + j, sh)
            if j >= 1:
                px(shirt, x0 - 1, ty + j, shs); px(shirt, x0 + tw + 1, ty + j, shs)
        # manos (base) al final de cada manga, con vaivén por frame
        la = ty + th + 1 + arm_swing
        ra = ty + th + 1 - arm_swing
        for j in range(la, la + 1):
            px(base, x0 - 1, j, cfg["skin"]); px(base, x0, j, cfg["skin"])
        for j in range(ra, ra + 1):
            px(base, x0 + tw, j, cfg["skin"]); px(base, x0 + tw + 1, j, cfg["skin"])
    else:
        # perfil izquierdo: brazo visible junto al borde frontal, en tono sombra
        ax = x0
        for j in range(th + 1):
            px(shirt, ax, ty + j, shs); px(shirt, ax + 1, ty + j, shs)
        px(base, ax, ty + th + 1 + arm_swing, cfg["skin"])
        px(base, ax + 1, ty + th + 1 + arm_swing, cfg["skin"])
    # detalles de prenda
    draw_garment_details(layers, cfg, direction, x0, ty, th, tw)


def draw_garment_details(layers, cfg, direction, x0, ty, th, tw):
    shirt = layers["camisa"]
    d = cfg.get("details", [])
    for name in d:
        if name == "guayabera":
            # cuello abierto + alforjas + pinzas verticales (tono beige 'e')
            px(shirt, 7, ty, "e"); px(shirt, 8, ty, "e")
            for j in range(1, th):
                px(shirt, 6, ty + j, "e")
                px(shirt, 9, ty + j, "e")
            px(shirt, 4, ty + 2, "e")
            px(shirt, 11, ty + 2, "e")
        elif name == "apron":
            # delantal frontal sobre camisa
            ax = x0 + 2
            aw = tw - 4
            for j in range(0, th):
                for i in range(aw):
                    px(shirt, ax + i, ty + j, cfg["apron"] or "a")
            for i in range(aw):
                px(shirt, ax + i, ty + th - 1, cfg.get("apron_sh", "x"))
        elif name == "uniforme":
            # blusa con cuello blanco
            px(shirt, 7, ty, "w"); px(shirt, 8, ty, "w")
        elif name == "bata":
            # bata médica blanca: abertura central (uniforme interior añil),
            # bolsillo con bolígrafo y acento de estetoscopio en el pecho
            for j in range(1, th):
                px(shirt, 7, ty + j, "a"); px(shirt, 8, ty + j, "a")
            px(shirt, 5, ty + 2, "F"); px(shirt, 5, ty + 3, "F")
            px(shirt, 5, ty + 2, "U")
            if tw >= 10:
                px(shirt, 6, ty + 1, "U"); px(shirt, 9, ty + 1, "R")
        elif name == "stripes":
            for j in range(0, th, 2):
                for i in range(tw):
                    px(shirt, x0 + i, ty + j, cfg.get("shirt_sh", "w"))


# --------------------------------------------------------------------- piernas
def draw_legs(layers, cfg, direction, gy, gh, frame, bob=0, mode="walk"):
    """Piernas según frame de zancada. Pantalón/falda en capa pantalón."""
    pants = layers["pantalón"]
    base = layers["base"]
    P = cfg.get("pants", "x")
    Ps = cfg.get("pants_sh", P)
    skirt = cfg.get("skirt")
    foot = cfg.get("shoe", "w")
    footS = cfg.get("shoe_sh", "x")
    x0 = (W - cfg.get("torso_w", 10)) // 2
    tw = cfg.get("torso_w", 10)
    lw = cfg.get("leg_w", 3)
    gap = tw - 2 * lw  # separación entre piernas
    lx, rx = x0 + 1, x0 + 1 + lw + max(gap - 2, 1)

    def leg(colx, rows):
        for j in range(rows):
            for i in range(lw):
                px(pants, colx + i, gy + j, P)
            px(pants, colx + lw - 1, gy + j, Ps)

    def shoe(colx, row, w=None):
        ww = lw + 1 if w is None else w
        for i in range(ww):
            px(pants, colx + i, row, foot)
            px(pants, colx + i, row + 1, footS)

    if direction in ("down", "up"):
        if skirt:
            # falda: trapecio 3 filas sobre la cadera
            for j in range(3):
                wj = tw + 2 if j < 2 else tw
                sx = (W - wj) // 2
                for i in range(wj):
                    px(pants, sx + i, gy + j - 1, P)
                for i in range(2):
                    px(pants, sx + wj - 1 - i, gy + j - 1, Ps)
            gys = gy + 2
            gh2 = gh - 2
            lw2 = max(lw - 1, 2)
            lx, rx = x0 + 2, x0 + tw - 2 - lw2 + 1
            if frame == 0:
                for j in range(gh2 - 1):
                    for i in range(lw2):
                        px(pants, lx + i, gys + j, P)
                shoe(lx, gys + gh2 - 1)
                for j in range(gh2 - 3):
                    for i in range(lw2):
                        px(pants, rx + i, gys + j, P)
                shoe(rx, gys + gh2 - 3)
            elif frame == 2:
                for j in range(gh2 - 3):
                    for i in range(lw2):
                        px(pants, lx + i, gys + j, P)
                shoe(lx, gys + gh2 - 3)
                for j in range(gh2 - 1):
                    for i in range(lw2):
                        px(pants, rx + i, gys + j, P)
                shoe(rx, gys + gh2 - 1)
            else:
                for j in range(gh2 - 2):
                    for i in range(lw2):
                        px(pants, lx + i, gys + j, P)
                shoe(lx, gys + gh2 - 2)
                for j in range(gh2 - 2):
                    for i in range(lw2):
                        px(pants, rx + i, gys + j, P)
                shoe(rx, gys + gh2 - 2)
            return
        if mode == "idle":
            # de pie: ambas piernas plantadas
            leg(lx, gh - 1); shoe(lx, gy + gh - 1)
            leg(rx, gh - 1); shoe(rx, gy + gh - 1)
        elif frame == 0:      # contacto izquierda extendida
            leg(lx, gh - 1); shoe(lx, gy + gh - 1)
            leg(rx, gh - 3); shoe(rx, gy + gh - 3)
        elif frame == 2:     # contacto derecha extendida
            leg(lx, gh - 3); shoe(lx, gy + gh - 3)
            leg(rx, gh - 1); shoe(rx, gy + gh - 1)
        elif frame == 1:     # paso: izquierda a punto de impulsarse
            leg(lx, gh - 2); shoe(lx, gy + gh - 2)
            leg(rx, gh - 1); shoe(rx, gy + gh - 1)
        else:                 # paso: derecha a punto de impulsarse
            leg(lx, gh - 1); shoe(lx, gy + gh - 1)
            leg(rx, gh - 2); shoe(rx, gy + gh - 2)
    else:  # perfil izquierdo (derecha = espejo)
        stride = {0: 3, 1: 1, 2: -3, 3: -1}[frame]
        if mode == "idle":
            front_x = (W - lw) // 2
            leg(front_x, gh - 1); shoe(front_x, gy + gh - 1)
        elif frame in (0, 2):
            front_x = (W - lw) // 2 - stride
            back_x = (W - lw) // 2 + stride
            leg(front_x, gh - 1); shoe(front_x, gy + gh - 1)
            leg(back_x, gh - 3); shoe(back_x, gy + gh - 3)
        elif frame == 1:
            front_x = (W - lw) // 2 - 1
            back_x = (W - lw) // 2
            leg(back_x, gh - 1); shoe(back_x, gy + gh - 1)
            leg(front_x, gh - 2); shoe(front_x, gy + gh - 2)
        else:
            front_x = (W - lw) // 2 - 1
            back_x = (W - lw) // 2
            leg(front_x, gh - 1); shoe(front_x, gy + gh - 1)
            leg(back_x, gh - 2); shoe(back_x, gy + gh - 2)


# ----------------------------------------------------------------------- pelo
def draw_hair(layers, cfg, direction, hy, bob=0, frame=0):
    hair = layers["pelo"]
    hh = cfg.get("hair")
    if hh is None:
        return
    hy += bob
    tw = cfg.get("head_w", 10)
    x0 = (W - tw) // 2
    H1 = cfg.get("hair_color", "k")
    H2 = cfg.get("hair_sh", "x")

    def put(x, y, c=H1):
        px(hair, x0 + x, hy + y, c)

    if hh == "corto":
        for i in range(2, 8): put(i, 0)
        for i in range(1, 9): put(i, 1, H1)
        for i in range(0, 10): put(i, 2)
        put(0, 3); put(1, 3); put(8, 3); put(9, 3)
        put(0, 4); put(9, 4)
        for i in (0, 1, 8, 9): put(i, 2, H2)
    elif hh == "rizado":
        for i in (2, 4, 6): put(i, -1 if hy > 2 else 0)
        for i in (2, 3, 4, 5, 6, 7): put(i, 0)
        for i in range(1, 9): put(i, 1)
        for i in range(0, 10): put(i, 2)
        put(0, 3); put(9, 3); put(1, 3); put(8, 3)
        put(0, 4); put(9, 4); put(1, 4); put(8, 4)
        for i in range(1, 9): put(i, 1, H2 if i > 5 else H1)
    elif hh == "largo":
        for i in range(2, 8): put(i, 0)
        for i in range(1, 9): put(i, 1)
        for i in range(0, 10): put(i, 2)
        for j in (3, 4, 5, 6):
            put(0, j); put(1, j); put(8, j); put(9, j)
        for j in (3, 4): put(2, j); put(7, j)
        for i in range(4, 8): put(i, 3, H2) if direction == "down" else None
    elif hh == "cola":  # cola de caballo
        for i in range(2, 8): put(i, 0)
        for i in range(1, 9): put(i, 1)
        for i in range(0, 10): put(i, 2)
        put(0, 3); put(1, 3); put(8, 3); put(9, 3)
        put(0, 4); put(9, 4)
        # flequillo asimétrico
        put(3, 3); put(4, 3)
        # cola detrás (visible en side/up; en down, asoma a un lado)
        sw = 1 if frame in (0, 2) else 0
        if direction == "up":
            for j in range(0, 6):
                for i in range(3, 7):
                    px(hair, x0 + i, hy + 2 + j, H1)
            for j in range(6, 9):
                px(hair, x0 + 4, hy + j + sw, H1); px(hair, x0 + 5, hy + j + sw, H1)
        elif direction == "left":
            # cola hacia atrás (lado derecho de la cabeza)
            for j in range(2, 8):
                px(hair, x0 + 8, hy + j, H1)
                px(hair, x0 + 9, hy + j, H1)
            for j in range(8, 10):
                px(hair, x0 + 8, hy + j + sw, H1)
                px(hair, x0 + 9, hy + j + sw, H1)
        else:  # down: mechón lateral más visible (2 px de ancho)
            for j in range(3, 7):
                px(hair, x0 + 8, hy + j, H1)
                px(hair, x0 + 9, hy + j, H1)
            px(hair, x0 + 9, hy + 7 + sw, H1)
            px(hair, x0 + 8, hy + 7 + sw, H1)
    elif hh == "gris_canas":
        for i in range(3, 7): put(i, 0)
        for i in range(2, 8): put(i, 1)
        for i in range(1, 9): put(i, 2)
        put(1, 3); put(2, 3); put(7, 3); put(8, 3)
        # entradas
        put(4, 2, cfg["skin"]); put(5, 2, cfg["skin"])
    if direction == "up" and hh in ("corto", "rizado"):
        # nuca cubierta
        for j in (3, 4):
            for i in range(1, 9):
                px(hair, x0 + i, hy + j, H1)
        for i in range(2, 8):
            px(hair, x0 + i, hy + 5, H2)


# ---------------------------------------------------------------- accesorios
def draw_accessories(layers, cfg, direction, hy, ty, bob=0, frame=0):
    acc = layers.get("accesorios")
    if acc is None:
        return
    for name in cfg.get("accessories", []):
        if name == "gorra":
            hy2 = hy + bob
            col = cfg.get("cap_color", "R")
            x0 = (W - cfg.get("head_w", 10)) // 2
            for i in range(1, 9):
                px(acc, x0 + i, hy2 - 1, col)
            for i in range(0, 10):
                px(acc, x0 + i, hy2, col)
            for i in range(0, 10):
                px(acc, x0 + i, hy2 + 1, col)
            # sombreado + visera
            for i in range(0, 10):
                px(acc, x0 + i, hy2 + 1, "x" if col != "x" else "k")
            if cfg.get("cap_badge"):
                # insignia dorada en el frontal (p. ej. gorra de chofer)
                bx = x0 + (1 if direction == "left" else 4)
                px(acc, bx, hy2, "U")
                px(acc, bx + 1, hy2, "U")
            if direction == "down":
                for i in range(4, 8):
                    px(acc, x0 + i, hy2 + 2, "x" if col != "x" else "k")
            elif direction == "left":
                for i in range(0, 5):
                    px(acc, x0 + i, hy2 + 2, "x" if col != "x" else "k")
        elif name == "boina":
            hy2 = hy + bob
            x0 = (W - cfg.get("head_w", 10)) // 2
            for j in (0, 1):
                for i in range(1, 9):
                    px(acc, x0 + i, hy2 + j, "a")
            px(acc, x0 + 4, hy2 + 2, "a")
        elif name == "mochila":
            ty2 = ty + bob
            col = cfg.get("pack_color", "o")
            if direction == "up":
                x0 = (W - cfg.get("torso_w", 10)) // 2
                for j in range(3):
                    for i in range(cfg.get("torso_w", 10) - 2):
                        px(acc, x0 + 1 + i, ty2 + j, col)
            elif direction == "down":
                x0 = (W - cfg.get("torso_w", 10)) // 2
                twm = cfg.get("torso_w", 10)
                s1, s2 = x0 + 2, x0 + twm - 3
                # tirantes al hombro
                px(acc, s1, ty2, col); px(acc, s2, ty2, col)
                px(acc, s1, ty2 + 1, col); px(acc, s2, ty2 + 1, col)
                # masa de la mochila asomando sobre los hombros (señal visual)
                for i in range(2, twm - 2):
                    px(acc, x0 + i, ty2 - 1, col)
            else:  # perfil: bulto a la espalda (lado derecho del lienzo)
                x0 = (W - cfg.get("torso_w", 10)) // 2
                twp = cfg.get("torso_w", 10)
                bx = x0 + twp - 2
                for j in range(4):
                    for i in range(2):
                        px(acc, bx + i, ty2 + j, col)
                # tirante visible al hombro
                px(acc, bx, ty2, col); px(acc, bx + 1, ty2, col)
        elif name == "bastón":
            gy = ty + cfg.get("torso_h", 6)
            col = "o"
            x = 2 if direction in ("down", "left") else 13
            for j in range(gy, H - 2):
                px(acc, x, j, col)
            px(acc, x, gy, "U")


# ------------------------------------------------------------------- frame -*-
def draw_frame(layers, cfg, direction, frame, mode="walk"):
    """mode: 'idle' (2 f) o 'walk' (4 f). frame >= 0."""
    head_y, neck_y, torso_y, torso_h, legs_y, legs_h, foot_y = layout(cfg)
    bob = 1 if (mode == "walk" and frame in (1, 3)) else 0
    if mode == "idle":
        bob = 1 if frame == 1 else 0
    arm = 0
    if mode == "walk":
        arm = {0: 1, 1: 0, 2: -1, 3: 0}[frame]
    draw_head(layers, cfg, direction, head_y, bob)
    draw_hair(layers, cfg, direction, head_y, bob, frame)
    draw_torso(layers, cfg, direction, torso_y, torso_h, bob, arm)
    draw_legs(layers, cfg, direction, legs_y, legs_h, frame, bob, mode=mode)
    draw_accessories(layers, cfg, direction, head_y, torso_y, bob, frame)
    return layers


def new_layers():
    return {k: mk(W, H) for k in ("base", "pelo", "camisa", "pantalón", "calzado", "accesorios")}


def composite(layers, order=("base", "pantalón", "camisa", "pelo", "calzado", "accesorios")):
    out = mk(W, H)
    for k in order:
        out = compose(out, layers[k], 0, 0)
    return out


def merged_frames(cfg, directions=("down", "up", "left"), mode="walk"):
    """[(direction, frame, canvas)] para armado de sheets."""
    out = []
    for d in directions:
        n = 4 if mode == "walk" else 2
        for f in range(n):
            layers = new_layers()
            draw_frame(layers, cfg, d, f, mode)
            out.append((d, f, composite(layers), layers))
    return out


def mirror_canvas(c):
    w, h = dims(c)
    out = mk(w, h)
    for j in range(h):
        for i in range(w):
            out[j][w - 1 - i] = c[j][i]
    return out
