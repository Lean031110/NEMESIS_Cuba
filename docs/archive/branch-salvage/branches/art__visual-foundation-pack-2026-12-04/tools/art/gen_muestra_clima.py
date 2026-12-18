#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_muestra_clima.py — Reconstrucción de los efectos climáticos (orden §14/§15.10).
Los overlays anteriores eran bandas planas casi opacas y el relámpago era
un rectángulo blanco. Aquí se reconstruyen con alfa real, degradados suaves
con dithering (sin bandas) y mezcla verificable con la escena debajo.

Corrige en producción: assets/clima/ciclo-horario/* y assets/clima/lluvia/relampago*.
Muestras y pruebas: assets/samples/clima/
"""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
CLIMA = os.path.join(ROOT, "assets", "clima")
OUT = os.path.join(ROOT, "assets", "samples", "clima")
W, H = 360, 640


def gradient_overlay(path, stops, alpha_top, alpha_bottom, w=W, h=H):
    """Degradado vertical suave con dithering por fila (sin bandas de color).
    stops: [(t, (r,g,b)), ...] puntos de color a lo largo del alto."""
    def col_at(t):
        if t <= stops[0][0]:
            return stops[0][1]
        for k in range(len(stops) - 1):
            t0, c0 = stops[k]
            t1, c1 = stops[k + 1]
            if t0 <= t <= t1:
                f = (t - t0) / max(t1 - t0, 1e-6)
                return tuple(int(c0[i] + (c1[i] - c0[i]) * f) for i in range(3))
        return stops[-1][1]
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    for y in range(h):
        t = y / (h - 1)
        r, g, b = col_at(t)
        a = int(alpha_top + (alpha_bottom - alpha_top) * t)
        # dithering: alterna ±1 el color por fila para romper bandas
        d = (y % 3) - 1
        dr.line([(0, y), (w, y)], fill=(max(r + d, 0), max(g + d, 0), max(b + d, 0), a))
    im.save(path, "PNG")
    # versión tile 16 para mapas
    if (w, h) == (W, H):
        im.resize((16, 16), Image.BILINEAR).save(path.replace(".png", "-tile-16.png").replace(
            f"-{w}x{h}", "") + "-t.png") if False else None
    return im


def ciclo_horario():
    """Reconstruye los 5 overlays del ciclo + tiles 16 equivalentes."""
    specs = {
        "amanecer": [(0.0, (120, 78, 60)), (0.45, (196, 128, 74)), (1.0, (232, 168, 96))],
        "dia": [(0.0, (222, 236, 228)), (1.0, (240, 248, 244))],
        "atardecer": [(0.0, (120, 62, 74)), (0.4, (190, 96, 70)), (1.0, (232, 144, 92))],
        "noche": [(0.0, (17, 26, 44)), (0.6, (27, 42, 74)), (1.0, (52, 66, 104))],
        "atenuado-interior": [(0.0, (40, 52, 64)), (1.0, (64, 76, 88))],
    }
    alphas = {"amanecer": (96, 62), "dia": (30, 14), "atardecer": (108, 70),
              "noche": (118, 96), "atenuado-interior": (88, 60)}
    for name, stops in specs.items():
        a0, a1 = alphas[name]
        gradient_overlay(f"{CLIMA}/ciclo-horario/overlay-{name}-360x640.png", stops, a0, a1)
        # tile 16 (versión reducida coherente, alfa medio)
        im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
        mid = stops[len(stops) // 2][1] if len(stops) > 1 else stops[0][1]
        dr = ImageDraw.Draw(im)
        for y in range(16):
            t = y / 15
            r, g, b = stops[0][1]
            for k in range(len(stops) - 1):
                t0, c0 = stops[k]
                t1, c1 = stops[k + 1]
                if t0 <= t <= t1:
                    f = (t - t0) / max(t1 - t0, 1e-6)
                    r, g, b = [int(c0[i] + (c1[i] - c0[i]) * f) for i in range(3)]
                    break
            a = int(a0 + (a1 - a0) * t)
            dr.line([(0, y), (16, y)], fill=(r, g, b, a))
        im.save(f"{CLIMA}/ciclo-horario/overlay-{name}-tile-16.png", "PNG")


def relampago():
    """Relámpago real: rayo con zigzag, glow y destello tenue de fondo.
    2 frames (trazo descendente + retorno) en una hoja 720×640."""
    random.seed(20261204)
    sheet = Image.new("RGBA", (720, 640), (0, 0, 0, 0))
    for frame in range(2):
        im = Image.new("RGBA", (360, 640), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im)
        # destello de fondo muy tenue (la escena sigue viéndose debajo)
        flash_a = 46 if frame == 0 else 30
        dr.rectangle([0, 0, 360, 640], fill=(224, 230, 236, flash_a))
        # trazado del rayo: del cielo a tierra con bifurcaciones
        x, y = (170 if frame == 0 else 200), 0
        pts = [(x, y)]
        while y < 560:
            y += random.randint(14, 26)
            x += random.randint(-16, 16)
            pts.append((max(24, min(336, x)), min(y, 560)))
        # glow (halo ancho, alfa medio)
        for k in range(len(pts) - 1):
            dr.line([pts[k], pts[k + 1]], fill=(210, 226, 240, 110), width=7)
        # cuerpo del rayo
        for k in range(len(pts) - 1):
            dr.line([pts[k], pts[k + 1]], fill=(248, 250, 252, 235), width=3)
        # ramas
        for b in range(3):
            (bx, by) = pts[len(pts) // (b + 2)]
            for s in range(3):
                bx += random.randint(-14, 14)
                by += random.randint(10, 18)
                dr.line([(bx, by), (bx + random.randint(-10, 10), by + 12)],
                        fill=(248, 250, 252, 200 if s == 0 else 150), width=2)
                bx, by = bx + random.randint(-8, 8), by
        sheet.paste(im, (frame * 360, 0), im)
        # frame individual para uso directo
        sheet.save(f"{CLIMA}/lluvia/relampago-sheet.png", "PNG")
    # sustituye la versión defectuosa (rectángulo blanco opaco) por el frame 1
    sheet.crop((0, 0, 360, 640)).save(f"{CLIMA}/lluvia/relampago-360x640.png", "PNG")
    # atlas
    import json
    with open(f"{CLIMA}/lluvia/relampago-atlas.json", "w", encoding="utf-8") as fh:
        json.dump({
            "frames": {
                "relampago-0": {"frame": {"x": 0, "y": 0, "w": 360, "h": 640}},
                "relampago-1": {"frame": {"x": 360, "y": 0, "w": 360, "h": 640}},
            },
            "animations": {"relampago": ["relampago-0", "relampago-1"]},
            "meta": {"image": "relampago-sheet.png", "size": {"w": 720, "h": 640},
                     "uso": "mostrar 1-2 frames aleatorios con lluvia fuerte; alfa ya incluida",
                     "blend": "NORMAL"},
        }, fh, ensure_ascii=False, indent=1)


def lluvia():
    """Reconstruye los manteles de lluvia: trazos finos diagonales con alfa."""
    for intensidad, (n_streaks, alpha, largo) in {"ligera": (26, 110, (4, 8)), "fuerte": (64, 130, (6, 12))}.items():
        random.seed(47 + len(intensidad))
        sheet = Image.new("RGBA", (360 * 4, 640), (0, 0, 0, 0))
        dr = ImageDraw.Draw(sheet)
        for f in range(4):
            for k in range(n_streaks):
                x0 = random.randint(0, 360) + f * 360
                y0 = random.randint(-40, 620)
                L = random.randint(*largo)
                a = alpha + random.randint(-16, 16)
                col = (198, 216, 228, max(60, min(170, a)))
                dr.line([(x0, y0), (x0 - L // 2, y0 + L)], fill=col, width=1)
            # gotas cortas (velocidad variable)
        sheet.save(f"{CLIMA}/lluvia/lluvia-{intensidad}-sheet.png", "PNG")
        import json
        with open(f"{CLIMA}/lluvia/lluvia-{intensidad}-atlas.json", "w", encoding="utf-8") as fh:
            json.dump({
                "frames": {f"lluvia-{intensidad}-{i}": {"frame": {"x": i * 360, "y": 0, "w": 360, "h": 640}}
                           for i in range(4)},
                "animations": {f"lluvia-{intensidad}": [f"lluvia-{intensidad}-{i}" for i in range(4)]},
                "meta": {"image": f"lluvia-{intensidad}-sheet.png", "size": {"w": 1440, "h": 640},
                         "uso": "tileSprite a 8-10 fps, tilePosition desplazándose",
                         "nota": "trazos diagonales finos (1 px) con alfa real; la escena se ve debajo",
                         "blend": "NORMAL"},
            }, fh, ensure_ascii=False, indent=1)


def charcos_y_salpicadura():
    """Charcos con brillo especular y salpicaduras en 4 frames."""
    import json
    # charcos 16
    for n, (w, h) in ((1, (14, 7)), (2, (16, 9))):
        im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im)
        cx, cy = 8, 8
        dr.ellipse([cx - w // 2, cy - h // 2, cx + w // 2, cy + h // 2],
                   fill=(72, 167, 173, 120))
        dr.ellipse([cx - w // 2 + 1, cy - h // 2 + 1, cx - w // 2 + 3, cy - h // 2 + 3],
                   fill=(207, 227, 216, 130))
        im.save(f"{CLIMA}/lluvia/charco-{n}-16.png", "PNG")
    # salpicaduras 4 frames
    sheet = Image.new("RGBA", (16 * 4, 16), (0, 0, 0, 0))
    dr = ImageDraw.Draw(sheet)
    for f in range(4):
        r = 1 + f
        cx = f * 16 + 8
        for ang in range(0, 360, 45):
            import math
            dx = int((r + 1) * math.cos(math.radians(ang)))
            dy = int((r + 1) * math.sin(math.radians(ang)) // 2)
            dr.point((cx + dx, 8 + dy), fill=(207, 227, 216, 170 - f * 28))
            dr.point((cx + dx // 2, 8 + dy // 2), fill=(198, 216, 228, 150 - f * 28))
    sheet.save(f"{CLIMA}/lluvia/salpicadura-sheet.png", "PNG")
    with open(f"{CLIMA}/lluvia/salpicadura-atlas.json", "w", encoding="utf-8") as fh:
        json.dump({
            "frames": {f"salpicadura-{i}": {"frame": {"x": i * 16, "y": 0, "w": 16, "h": 16}} for i in range(4)},
            "animations": {"salpicadura": [f"salpicadura-{i}" for i in range(4)]},
            "meta": {"image": "salpicadura-sheet.png", "size": {"w": 64, "h": 16},
                     "uso": "sprite efímero sobre charcos; 4 frames a 10 fps"},
        }, fh, ensure_ascii=False, indent=1)


# ------------------------------------------------------------------- pruebas
def pruebas():
    """Comp de verificación: escena real bajo cada overlay (mezcla comprobable)."""
    os.makedirs(OUT, exist_ok=True)
    # escena base: fachadas + suelo (recursos reales del paquete)
    base = Image.new("RGBA", (360, 640), (116, 152, 110, 255))
    from nmart import upscale, to_img
    import importlib
    arch = importlib.import_module("gen_muestra_arquitectura")
    veh = importlib.import_module("gen_muestra_vehiculos")
    # cielo arriba y suelo abajo
    dr = ImageDraw.Draw(base)
    dr.rectangle([0, 0, 360, 260], fill=(174, 206, 200, 255))
    dr.rectangle([0, 260, 360, 640], fill=(158, 148, 132, 255))
    # fachadas
    f1 = to_img(arch.edificio_colonial(), pal=arch.pal("colonial"))
    f2 = to_img(arch.edificio_cincuentas(), pal=arch.pal("cincuentas"))
    f3 = to_img(arch.edificio_contemporanea(), pal=arch.pal("contemporanea"))
    base.alpha_composite(f1, (4, 150))
    base.alpha_composite(f2, (72, 158))
    base.alpha_composite(f3, (140, 158))
    # vehículos en la calle
    base.alpha_composite(to_img(veh.almendron(), pal=veh.PALV), (60, 470))
    base.alpha_composite(to_img(veh.lada(), pal=veh.PALV), (200, 486))
    base.save(f"{OUT}/escena-base-360x640.png", "PNG")
    # cada overlay sobre la escena + lluvia + niebla
    for name in ("amanecer", "dia", "atardecer", "noche"):
        ov = Image.open(f"{CLIMA}/ciclo-horario/overlay-{name}-360x640.png")
        sc = base.copy()
        sc.alpha_composite(ov, (0, 0))
        sc.save(f"{OUT}/prueba-overlay-{name}-360x640.png", "PNG")
    # noche + lluvia fuerte + relámpago (compuesta)
    sc = base.copy()
    sc.alpha_composite(Image.open(f"{CLIMA}/ciclo-horario/overlay-noche-360x640.png"))
    sc.alpha_composite(Image.open(f"{CLIMA}/lluvia/lluvia-fuerte-sheet.png").crop((0, 0, 360, 640)))
    sc.alpha_composite(Image.open(f"{CLIMA}/lluvia/relampago-360x640.png"))
    sc.save(f"{OUT}/prueba-noche-lluvia-relampago-360x640.png", "PNG")
    # niebla
    sc = base.copy()
    sc.alpha_composite(Image.open(f"{CLIMA}/ciclo-horario/overlay-atardecer-360x640.png"))
    fog = Image.new("RGBA", (360, 640), (0, 0, 0, 0))
    for y in range(0, 640, 64):
        fog.alpha_composite(Image.open(f"{CLIMA}/niebla/niebla-ligera-tile-64.png"), (0, y))
    sc.alpha_composite(fog)
    sc.save(f"{OUT}/prueba-niebla-360x640.png", "PNG")
    print("OK clima ->", OUT)


if __name__ == "__main__":
    ciclo_horario()
    relampago()
    lluvia()
    charcos_y_salpicadura()
    pruebas()
