#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_muestra_personajes.py — Muestras maestras de personajes (orden §15.2/§15.3).
Genera: jugador completo (capas, 4 direcciones, idle+andar, atlas con
animaciones SEPARADAS, GIF), 2 NPC diferenciados y pruebas de composición.
Salida: assets/samples/personajes/
"""
import os, json, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from nmart import PAL, mk, px, dims, to_img, save, upscale, to_gif, shadow_ellipse, compose as cc
from nmart_humanoid import (new_layers, draw_frame, composite, mirror_canvas,
                            layout, H, W)
import nmart_humanoid as nh

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "samples", "personajes")

# ------------------------------------------------------------------- jugador
PLAYER = {
    "skin": "2", "skin_sh": "3",
    "hair": "corto", "hair_color": "k", "hair_sh": "x",
    "shirt": "C", "shirt_sh": "w",
    "pants": "a", "pants_sh": "I",  # pantalón azul vaquero oscuro (añil→sombra ink)
    "shoe": "w", "shoe_sh": "x",
    "torso_w": 10, "torso_h": 6, "legs_h": 10, "leg_w": 3, "head_w": 10,
    "details": ["guayabera"],
    "accessories": [],
}

VARIANTS = {
    "pelo": {"rizado": {"hair": "rizado"}},
    "camisa": {"anil": {"shirt": "a", "shirt_sh": "I", "details": []}},
    "pantalon": {"kaki": {"pants": "o", "pants_sh": "t"}},
    "calzado": {"negro": {"shoe": "k", "shoe_sh": "I"}},
}
ACC_GORRA = {"accessories": ["gorra"], "cap_color": "R"}
ACC_MOCHILA = {"accessories": ["mochila"], "pack_color": "o"}

# ----------------------------------------------------------------------- NPC
NPC_VENDEDOR = {
    "skin": "3", "skin_sh": "4",
    "hair": "gris_canas", "hair_color": "x", "hair_sh": "f",
    "shirt": "g", "shirt_sh": "b",      # camisa oliva
    "apron": "a",                        # delantal azul
    "pants": "f", "pants_sh": "x",      # pantalón gris
    "shoe": "k", "shoe_sh": "I",
    "torso_w": 12, "torso_h": 7, "legs_h": 8, "leg_w": 3, "head_w": 10,
    "y_offset": 2, "mustache": True,
    "details": ["apron"], "accessories": ["gorra"], "cap_color": "b",
}
NPC_ESTUDIANTE = {
    "skin": "1", "skin_sh": "2",
    "hair": "cola", "hair_color": "k", "hair_sh": "x",
    "shirt": "E", "shirt_sh": "P",      # blusa celeste (uniforme)
    "pants": "P", "pants_sh": "I",      # falda azul marino
    "skirt": True,
    "shoe": "w", "shoe_sh": "x",
    "torso_w": 8, "torso_h": 6, "legs_h": 11, "leg_w": 2, "head_w": 10,
    "details": ["uniforme"], "accessories": ["mochila"], "pack_color": "R",
}

DIRS = ["down", "up", "left"]


def frames_of(cfg, mode):
    """[(d, f, canvas)] con right espejo de left."""
    out = []
    for d in DIRS:
        n = 4 if mode == "walk" else 2
        for f in range(n):
            layers = new_layers()
            draw_frame(layers, cfg, d, f, mode)
            out.append((d, f, composite(layers)))
        if d == "left":
            for f in range(n):
                layers = new_layers()
                draw_frame(layers, cfg, "left", f, mode)
                out.append(("right", f, mirror_canvas(composite(layers))))
    return out


def build_sheet(frames, path):
    """6 columnas (idle 2 + walk 4) × 4 filas (down/up/left/right) → 96×128."""
    cols = 6
    sheet = mk(16 * cols, 32 * 4)
    order = ["down", "up", "left", "right"]
    byd = {}
    for d, f, c in frames:
        byd.setdefault(d, {})[f] = c
    for r, d in enumerate(order):
        for col, (mode, f) in enumerate([("idle", 0), ("idle", 1)] + [("walk", f) for f in range(4)]):
            c = byd[d][f]
            cc(sheet, c, col * 16, r * 32)
    return save(sheet, path)


def build_layer_sheet(cfg, layer, variant=None, path=None):
    cfg2 = dict(cfg)
    if variant:
        cfg2.update(variant)
    sheet = mk(96, 128)
    order = ["down", "up", "left", "right"]
    for r, d in enumerate(order):
        drawdir = "left" if d == "right" else d
        for col, f in enumerate([0, 1, 0, 1, 2, 3]):
            mode = "idle" if col < 2 else "walk"
            layers = new_layers()
            draw_frame(layers, cfg2, drawdir, f, mode)
            lay = layers[layer]
            if d == "right":
                lay = mirror_canvas(lay)
            cc(sheet, lay, col * 16, r * 32)
    return save(sheet, path)


def build_atlas(cfg, name, path):
    """Atlas Phaser 4 con animaciones SEPARADAS por acción y dirección."""
    frames, animations = {}, {}
    fi = 0
    order = ["down", "up", "left", "right"]
    byd = {}
    for d in DIRS:
        for mode in ("idle", "walk"):
            n = 2 if mode == "idle" else 4
            for f in range(n):
                layers = new_layers()
                draw_frame(layers, cfg, d, f, mode)
                byd.setdefault((d, mode), []).append(composite(layers))
                if d == "left":
                    byd.setdefault(("right", mode), []).append(mirror_canvas(composite(layers)))
    for d in order:
        for mode in ("idle", "walk"):
            n = 2 if mode == "idle" else 4
            names = []
            for f in range(n):
                fn = f"{name}-{mode}-{d}-{f}"
                row = order.index(d)
                col = f if mode == "idle" else 2 + f
                frames[fn] = {"frame": {"x": col * 16, "y": row * 32, "w": 16, "h": 32},
                               "pivot": {"x": 0.5, "y": 1.0}}
                names.append(fn)
            animations[f"{name}-{mode}-{d}"] = names
    meta = {"image": f"{name}-sheet.png", "size": {"w": 96, "h": 128}, "scale": "1",
            "frame_grid": "16x32", "app": "Phaser 4", "formato": "atlas JSON hash",
            "pivot": "pies (0.5, 1.0)", "nota": "animaciones separadas por acción y dirección; right = espejo de left"}
    with open(path, "w", encoding="utf-8") as fh:
        json.dump({"frames": frames, "animations": animations, "meta": meta}, fh, ensure_ascii=False, indent=1)
    return path


def frames_to_gif(cfg, mode, direction, path, ms=120, scale=4, slow=False):
    ims = []
    n = 4 if mode == "walk" else 2
    for f in range(n):
        layers = new_layers()
        draw_frame(layers, cfg, direction, f, mode)
        c = composite(layers)
        im = upscale(c, scale).convert("RGBA")
        # sombra elíptica bajo pies
        sh = shadow_ellipse(14 * scale // 4, 3 * scale // 4, 70)
        im.alpha_composite(sh, (W * scale - 14 * scale // 4 * 2 + 16, (H - 3) * scale))
        ims.append(im)
    return to_gif(ims, path, ms=(ms * 2 if slow else ms))


def build_npc_gifs(cfg, name, base):
    for mode in ("idle", "walk"):
        for d in ("down", "left"):
            frames_to_gif(cfg, mode, d, f"{base}/{name}-{mode}-{d}.gif", ms=140, scale=4)
            frames_to_gif(cfg, mode, d, f"{base}/{name}-{mode}-{d}-lento.gif", ms=140, scale=4, slow=True)


# ------------------------------------------------------------------- pruebas
def build_composicion(path):
    """Prueba de capas: 6 combinaciones en una fila + accesorios."""
    combos = []
    base = dict(PLAYER)
    combos.append(("guayabera + pelo corto", base))
    c2 = dict(PLAYER); c2.update(VARIANTS["camisa"]["anil"]); c2.update(VARIANTS["pelo"]["rizado"]); c2.update(VARIANTS["calzado"]["negro"])
    combos.append(("camiseta añil + pelo rizado", c2))
    c3 = dict(PLAYER); c3.update(VARIANTS["pantalon"]["kaki"]); c3.update(VARIANTS["camisa"]["anil"])
    c3["accessories"] = ["gorra"]; c3["cap_color"] = "R"
    combos.append(("kaki + gorra", c3))
    c4 = dict(PLAYER); c4.update(VARIANTS["pelo"]["rizado"])
    c4["accessories"] = ["mochila", "gorra"]; c4["cap_color"] = "T"
    combos.append(("mochila + gorra teal", c4))
    c5 = dict(PLAYER); c5.update(VARIANTS["camisa"]["anil"]); c5["accessories"] = ["mochila"]
    combos.append(("camiseta + mochila", c5))
    c6 = dict(NPC_VENDEDOR); c6["accessories"] = []
    combos.append(("vendedor (sin gorra)", c6))
    sheet = mk(16 * len(combos) + 20, 32 + 8)
    for i, (label, cfg) in enumerate(combos):
        layers = new_layers()
        draw_frame(layers, cfg, "down", 0, "idle")
        cc(sheet, composite(layers), 2 + i * 16, 4)
    return save(sheet, path)


def build_diferenciacion(path):
    """Prueba anti-'mismo muñeco': jugador + 2 NPC lado a lado, 3 poses."""
    cfgs = [("jugador", PLAYER), ("vendedor", NPC_VENDEDOR), ("estudiante", NPC_ESTUDIANTE)]
    sheet = mk(3 * 16 + 24, (32 + 6) * 3)
    for r, (nm, cfg) in enumerate(cfgs):
        for c, (mode, f, d) in enumerate([("idle", 0, "down"), ("walk", 0, "left"), ("walk", 1, "down")]):
            layers = new_layers()
            draw_frame(layers, cfg, d, f, mode)
            cc(sheet, composite(layers), 4 + c * 16 + (c * 4), 4 + r * 38)
    return save(sheet, path)


def main():
    os.makedirs(OUT, exist_ok=True)
    # jugador
    frames = frames_of(PLAYER, "idle") + frames_of(PLAYER, "walk")
    build_sheet(frames, f"{OUT}/player-muestra-sheet.png")
    build_atlas(PLAYER, "player-muestra", f"{OUT}/player-muestra-atlas.json")
    for layer, fn in [("base", "player-muestra-base"), ("pelo", "player-muestra-pelo-corto")]:
        build_layer_sheet(PLAYER, layer, path=f"{OUT}/{fn}-sheet.png")
    build_layer_sheet(PLAYER, "pelo", variant=VARIANTS["pelo"]["rizado"], path=f"{OUT}/player-muestra-pelo-rizado-sheet.png")
    build_layer_sheet(PLAYER, "camisa", variant=VARIANTS["camisa"]["anil"], path=f"{OUT}/player-muestra-camisa-anil-sheet.png")
    build_layer_sheet(PLAYER, "pantalón", variant=VARIANTS["pantalon"]["kaki"], path=f"{OUT}/player-muestra-pantalon-kaki-sheet.png")
    build_layer_sheet(PLAYER, "calzado", variant=VARIANTS["calzado"]["negro"], path=f"{OUT}/player-muestra-calzado-negro-sheet.png")
    build_layer_sheet(PLAYER, "accesorios", variant=ACC_GORRA, path=f"{OUT}/player-muestra-gorra-sheet.png")
    build_layer_sheet(PLAYER, "accesorios", variant=ACC_MOCHILA, path=f"{OUT}/player-muestra-mochila-sheet.png")
    # GIF jugador: normal y lento
    for mode in ("idle", "walk"):
        frames_to_gif(PLAYER, mode, "down", f"{OUT}/player-{mode}-down.gif", ms=130, scale=4)
        frames_to_gif(PLAYER, mode, "down", f"{OUT}/player-{mode}-down-lento.gif", ms=130, scale=4, slow=True)
        frames_to_gif(PLAYER, mode, "left", f"{OUT}/player-{mode}-left.gif", ms=130, scale=4)
    # NPC
    for cfg, name in [(NPC_VENDEDOR, "npc-vendedor-muestra"), (NPC_ESTUDIANTE, "npc-estudiante-muestra")]:
        frames = frames_of(cfg, "idle") + frames_of(cfg, "walk")
        build_sheet(frames, f"{OUT}/{name}-sheet.png")
        build_atlas(cfg, name, f"{OUT}/{name}-atlas.json")
        build_npc_gifs(cfg, name, OUT)
    build_composicion(f"{OUT}/comp-test-capas-muestra.png")
    build_diferenciacion(f"{OUT}/comp-test-diferenciacion.png")
    print("OK personajes ->", OUT)


if __name__ == "__main__":
    main()
