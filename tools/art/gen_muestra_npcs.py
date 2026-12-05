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
personajes. Registra los recursos en el catálogo.

Reproducción: python3 tools/art/gen_muestra_npcs.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from gen_muestra_personajes import (  # noqa: E402
    OUT, PLAYER, NPC_VENDEDOR, NPC_ESTUDIANTE,
    frames_of, build_sheet, build_atlas, build_npc_gifs,
)
from nmart import mk, save  # noqa: E402
from nmart_humanoid import new_layers, draw_frame, composite, compose as cc  # noqa: E402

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
def build_diferenciacion_5(path):
    """Prueba anti-'mismo muñeco': 5 personajes lado a lado, 3 poses cada uno."""
    cfgs = [("jugador", PLAYER), ("vendedor", NPC_VENDEDOR), ("estudiante", NPC_ESTUDIANTE),
            ("médico", NPC_MEDICO), ("chofer", NPC_CHOFER)]
    sheet = mk(3 * 16 + 24, (32 + 6) * len(cfgs))
    for r, (nm, cfg) in enumerate(cfgs):
        for c, (mode, f, d) in enumerate([("idle", 0, "down"), ("walk", 0, "left"), ("walk", 1, "down")]):
            layers = new_layers()
            draw_frame(layers, cfg, d, f, mode)
            cc(sheet, composite(layers), 4 + c * 16 + (c * 4), 4 + r * 38)
    return save(sheet, path)


# ------------------------------------------------------------------- catálogo
def registrar(archivos):
    cat = json.load(open(CATALOG, encoding="utf-8"))
    existentes = {r["path"] for r in cat["recursos"]}
    num = 38                                     # SAMPLE-PERS-038 es el máximo actual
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
    cat["recursos"].sort(key=lambda r: (r["category"], r["id"]))
    cat["total_recursos"] = len(cat["recursos"])
    cat["version"] = "2026-12-06.2"
    with open(CATALOG, "w", encoding="utf-8") as fh:
        json.dump(cat, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    return nuevos, cat["total_recursos"]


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
    # prueba de diferenciación ampliada a 5 personajes (actualiza la existente)
    build_diferenciacion_5(f"{OUT}/comp-test-diferenciacion.png")
    archivos.append(("assets/samples/personajes/comp-test-diferenciacion.png",
                     "prueba anti-recolor: 5 personajes (jugador, vendedor, estudiante, médico, chofer), 3 poses cada uno"))

    nuevos, total = registrar(archivos)
    print(f"NPCs: {len(NUEVOS)} nuevos, {nuevos} recursos registrados")
    print(f"catálogo: {total} recursos (versión 2026-12-06.2)")
    print("diferenciación: 5 personajes")


if __name__ == "__main__":
    main()
