#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_muestra_npcs.py — NPCs restantes del plan de reconstrucción (§7.2): médico
y chofer, con el estándar de muestras maestras (siluetas propias, no recolor).

  NPC MÉDICO   — bata blanca con abertura y bolsillo, gafas, canas, pantalón
                  gris, complexión delgada (policlínico).
  NPC CHOFER   — guayabera crema, gorra petróleo con insignia dorada, bigote,
                  pantalón kaki, complexión media ancha (almendrón/guagua).

Salidas (assets/samples/personajes/): sheet 96×128, atlas con animaciones
separadas, GIFs idle+andar (normal y lento) y prueba de diferenciación de 5
personajes — la hoja original (72×190, sin tocar) MÁS una presentación
legible con escalado entero 4× nearest-neighbor, nombres de los 5
personajes y sus 3 poses sobre damero (comp-test-diferenciacion-x4.png;
orden del titular 2026-12-05: conservar también la original sin escalar).
Registra los recursos en el catálogo vía tools/art/catalog_io.py (la
versión del catálogo se deriva del contenido; ningún generador la fija a
mano ni degrada la global).

Reproducción: python3 tools/art/gen_muestra_npcs.py (idempotente: la 2ª
ejecución no añade registros ni cambia la versión).
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from gen_muestra_personajes import (  # noqa: E402
    OUT, PLAYER, NPC_VENDEDOR, NPC_ESTUDIANTE,
    frames_of, build_sheet, build_atlas, build_npc_gifs,
)
from nmart import mk, save, to_img, ui_font  # noqa: E402
from nmart_humanoid import new_layers, draw_frame, composite, compose as cc  # noqa: E402
import catalog_io  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
CATALOG = os.path.join(ROOT, "assets/catalog/ASSET_CATALOG.json")

# ----------------------------------------------------------------------- NPCs
NPC_MEDICO = {
    "skin": "2", "skin_sh": "3",
    "hair": "gris_canas", "hair_color": "f", "hair_sh": "F",
    "shirt": "w", "shirt_sh": "F",        # bata blanca
    "pants": "f", "pants_sh": "x",        # pantalón gris
    "shoe": "k", "shoe_sh": "I",          # zapato de vestir
    "torso_w": 10, "torso_h": 6, "legs_h": 10, "leg_w": 3, "head_w": 10,
    "gafas": True,
    "details": ["bata"],
    "accessories": [],
}

NPC_CHOFER = {
    "skin": "3", "skin_sh": "4",
    "hair": "corto", "hair_color": "k", "hair_sh": "x",
    "shirt": "C", "shirt_sh": "e",        # guayabera crema
    "pants": "o", "pants_sh": "t",        # pantalón kaki
    "shoe": "k", "shoe_sh": "I",
    "torso_w": 11, "torso_h": 6, "legs_h": 9, "leg_w": 3, "head_w": 10,
    "mustache": True,
    "details": ["guayabera"],
    "accessories": ["gorra"], "cap_color": "P", "cap_badge": True,
}

NUEVOS = [(NPC_MEDICO, "npc-medico-muestra"), (NPC_CHOFER, "npc-chofer-muestra")]


# ------------------------------------------------------------- diferenciación
NOMBRES_5 = [
    ("JUGADOR", "guayabera · pelo corto"),
    ("VENDEDOR", "delantal · gorra · canas · bigote"),
    ("ESTUDIANTE", "uniforme · falda · mochila · cola"),
    ("MÉDICO", "bata blanca · gafas · canas"),
    ("CHOFER", "guayabera crema · gorra con insignia · bigote"),
]
POSES_5 = [("idle · frente", ("idle", 0, "down")),
           ("andar · perfil", ("walk", 0, "left")),
           ("andar · frente", ("walk", 1, "down"))]


def build_diferenciacion_5(path, path_x4=None):
    """Prueba anti-'mismo muñeco': 5 personajes, 3 poses cada uno.

    Conserva la hoja original sin escalar (`path`) y, si se pide, genera una
    presentación legible (`path_x4`): escalado entero 4× nearest-neighbor,
    nombres de los 5 personajes y etiquetas de las 3 poses, sobre damero
    para que la transparencia se vea como tal (orden del titular 2026-12-05)."""
    cfgs = [PLAYER, NPC_VENDEDOR, NPC_ESTUDIANTE, NPC_MEDICO, NPC_CHOFER]
    sheet = mk(3 * 16 + 24, (32 + 6) * len(cfgs))
    for r, cfg in enumerate(cfgs):
        for c, (mode, f, d) in enumerate([p[1] for p in POSES_5]):
            layers = new_layers()
            draw_frame(layers, cfg, d, f, mode)
            cc(sheet, composite(layers), 4 + c * 16 + (c * 4), 4 + r * 38)
    save(sheet, path)
    if path_x4:
        _hoja_diferenciacion_x4(to_img(sheet), path_x4)
    return path


def _hoja_diferenciacion_x4(base, path):
    """Presentación legible 4× de la prueba de diferenciación."""
    ESC = 4
    esc = base.resize((base.width * ESC, base.height * ESC), Image.NEAREST)
    IZQ, ARR, PIE = 170, 96, 34
    W, H = IZQ + esc.width + 24, ARR + esc.height + PIE
    im = Image.new("RGB", (W, H), (245, 243, 238))
    dr = ImageDraw.Draw(im)
    # damero bajo los sprites (transparencia visible)
    dam = Image.new("RGB", (esc.width, esc.height), (250, 250, 250))
    d2 = ImageDraw.Draw(dam)
    celda = 12
    for y in range(0, esc.height, celda):
        for x in range(0, esc.width, celda):
            if (x // celda + y // celda) % 2:
                d2.rectangle([x, y, x + celda - 1, y + celda - 1], fill=(218, 218, 218))
    dam.paste(esc, (0, 0), esc)
    im.paste(dam, (IZQ, ARR))
    # título y subtítulo
    dr.text((16, 14), "PRUEBA ANTI-RECOLOR — 5 PERSONAJES × 3 POSES",
            font=ui_font(19, bold=True), fill=(20, 26, 32))
    dr.text((16, 44), "escala entera 4× (nearest-neighbor) · damero = transparencia · "
                      "cada personaje debe reconocerse por silueta, ropa y accesorios",
            font=ui_font(12), fill=(90, 96, 102))
    # etiquetas de poses (encima de cada columna; celda de 20 px del original).
    # Dos líneas por columna (modo / dirección): las columnas están a 80 px y
    # una sola línea de ~90 px se solaparía (hallazgo de la revisión VLM 1).
    for c, (etiqueta, _) in enumerate(POSES_5):
        modo, direccion = etiqueta.split(" · ")
        cx = IZQ + (4 + c * 20) * ESC + (16 * ESC) // 2
        dr.text((cx, ARR - 32), modo, font=ui_font(12, bold=True),
                fill=(46, 62, 74), anchor="ma")
        dr.text((cx, ARR - 17), direccion, font=ui_font(11),
                fill=(46, 62, 74), anchor="ma")
    # nombres de los personajes (a la izquierda de cada fila de 38 px)
    for r, (nombre, rasgos) in enumerate(NOMBRES_5):
        cy = ARR + (4 + r * 38) * ESC + (32 * ESC) // 2
        dr.text((16, cy - 9), f"{r + 1} · {nombre}", font=ui_font(15, bold=True),
                fill=(20, 26, 32), anchor="lm")
        dr.text((16, cy + 11), rasgos, font=ui_font(11), fill=(96, 104, 112),
                anchor="lm")
    # pie
    dr.text((16, H - 22), "original sin escalar: comp-test-diferenciacion.png (72×190) · "
                          "REVIEW_REQUIRED: pendiente del veredicto humano del titular",
            font=ui_font(11), fill=(110, 116, 122))
    im.save(path, "PNG")
    return path


# ------------------------------------------------------------------- catálogo
_ID_RE = re.compile(r"^SAMPLE-PERS-(\d+)$")


def registrar(archivos):
    """Registra vía catalog_io (punto único de escritura). El siguiente ID
    se calcula del máximo REAL presente en el catálogo (no de una constante
    que queda obsoleta); la versión la fija catalog_io según el contenido."""
    cat = catalog_io.cargar()
    existentes = {r["path"] for r in cat["recursos"]}
    num = max((int(m.group(1)) for r in cat["recursos"]
               for m in [_ID_RE.match(r.get("id", ""))] if m), default=0)
    nuevos = 0
    for path, notas in archivos:
        if path in existentes:
            for r in cat["recursos"]:
                if r["path"] == path:
                    r["notas"] = notas
            continue
        num += 1
        cat["recursos"].append({
            "id": f"SAMPLE-PERS-{num:03d}",
            "name": os.path.basename(path),
            "path": path,
            "category": "samples/personajes",
            "formato": path.rsplit(".", 1)[-1].upper(),
            "estado": "REVIEW_REQUIRED",
            "procedencia": "original (pipeline tools/art)",
            "licencia": "propietario (proyecto)",
            "notas": notas,
        })
        nuevos += 1
    cambio, version = catalog_io.guardar(cat)
    return nuevos, cat["total_recursos"], version, cambio


# -------------------------------------------------------------------- principal
def main():
    os.makedirs(OUT, exist_ok=True)
    archivos = []
    for cfg, name in NUEVOS:
        frames = frames_of(cfg, "idle") + frames_of(cfg, "walk")
        build_sheet(frames, f"{OUT}/{name}-sheet.png")
        build_atlas(cfg, name, f"{OUT}/{name}-atlas.json")
        build_npc_gifs(cfg, name, OUT)
        archivos.append((f"assets/samples/personajes/{name}-sheet.png",
                         "NPC de la reconstrucción (§7.2): hoja 96×128 con idle+andar por dirección"))
        archivos.append((f"assets/samples/personajes/{name}-atlas.json",
                         "atlas con animaciones separadas por acción y dirección"))
        for mode in ("idle", "walk"):
            for d in ("down", "left"):
                archivos.append((f"assets/samples/personajes/{name}-{mode}-{d}.gif",
                                 "GIF de revisión (velocidad normal)"))
                archivos.append((f"assets/samples/personajes/{name}-{mode}-{d}-lento.gif",
                                 "GIF de revisión (velocidad lenta)"))
    # prueba de diferenciación ampliada a 5 personajes (actualiza la existente
    # y genera la presentación legible 4× con etiquetas)
    build_diferenciacion_5(f"{OUT}/comp-test-diferenciacion.png",
                           f"{OUT}/comp-test-diferenciacion-x4.png")
    archivos.append(("assets/samples/personajes/comp-test-diferenciacion.png",
                     "prueba anti-recolor: 5 personajes (jugador, vendedor, estudiante, médico, chofer), 3 poses cada uno; original sin escalar (72×190)"))
    archivos.append(("assets/samples/personajes/comp-test-diferenciacion-x4.png",
                     "presentación legible de la prueba anti-recolor: escala entera 4× nearest, "
                     "nombres de los 5 personajes y sus 3 poses, sobre damero (transparencia)"))

    nuevos, total, version, cambio = registrar(archivos)
    print(f"NPCs: {len(NUEVOS)} nuevos, {nuevos} recursos registrados")
    print(f"catálogo: {total} recursos · versión {version} · "
          f"{'contenido actualizado' if cambio else 'sin cambios (contenido idéntico)'}")
    print("diferenciación: 5 personajes (hoja original + presentación 4× etiquetada)")


if __name__ == "__main__":
    main()
