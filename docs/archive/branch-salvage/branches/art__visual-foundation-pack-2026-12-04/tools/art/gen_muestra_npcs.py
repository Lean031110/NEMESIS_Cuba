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
La hoja 4× es una COMPOSICIÓN DE REVISIÓN (no sprite de producción): su
damero representa la transparencia de los sprites, y su maquetación es
dinámica (columna de texto medida con textbbox/textlength, descripciones
en varias líneas, lienzo dimensionado por el texto y verificación
automática de límites: ningún texto cortado, ningún solape).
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


def _envolver(dr, texto, font, ancho_max):
    """Divide `texto` en líneas cuya anchura (textlength) no exceda
    `ancho_max`: las descripciones largas se parten en 2+ líneas en lugar
    de desbordarse (tercera revisión del titular)."""
    lineas, actual = [], ""
    for palabra in texto.split(" "):
        prueba = (actual + " " + palabra).strip()
        if dr.textlength(prueba, font=font) <= ancho_max or not actual:
            actual = prueba
        else:
            lineas.append(actual)
            actual = palabra
    if actual:
        lineas.append(actual)
    return lineas


def _solapan(a, b):
    """Solapamiento real entre dos cajas (x0, y0, x1, y1)."""
    return not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])


def _verificar_limites(textos, W, H, damero):
    """Comprobación de límites exigida por el titular: cada texto dentro del
    lienzo, ninguno invadiendo el damero de los sprites y sin solapes entre
    textos. Devuelve la lista de violaciones (vacía = correcto)."""
    violaciones = []
    for s, bb in textos:
        if bb[0] < 0 or bb[1] < 0 or bb[2] > W or bb[3] > H:
            violaciones.append(f"«{s[:38]}» fuera del lienzo {W}x{H} (bbox {bb})")
        if _solapan(bb, damero):
            violaciones.append(f"«{s[:38]}» invade el área de sprites (bbox {bb})")
    for i in range(len(textos)):
        for j in range(i + 1, len(textos)):
            if _solapan(textos[i][1], textos[j][1]):
                violaciones.append(
                    f"«{textos[i][0][:24]}» y «{textos[j][0][:24]}» se solapan")
    return violaciones


def _hoja_diferenciacion_x4(base, path):
    """Presentación legible 4× de la prueba de diferenciación.

    COMPOSICIÓN DE REVISIÓN, no sprite de producción: reúne sprites reales
    escalados 4× nearest-neighbor con etiquetas legibles; el damero
    representa la TRANSPARENCIA de los sprites (la hoja en sí es opaca por
    diseño, no es un recurso de producción).

    Maquetación dinámica (corrección de la tercera revisión del titular,
    2026-12-05): la columna de texto se dimensiona midiendo los rótulos con
    textlength/textbbox, las descripciones se parten en varias líneas, el
    lienzo crece según el texto y se verifica que NINGÚN texto exceda el
    lienzo, invada el damero ni se solape con otro rótulo. Devuelve la
    geometría usada (canvas, damero y cajas de texto) para que las pruebas
    automáticas verifiquen los límites de forma independiente.
    """
    ESC = 4
    esc = base.resize((base.width * ESC, base.height * ESC), Image.NEAREST)
    f_tit, f_sub = ui_font(19, bold=True), ui_font(12)
    f_modo, f_dir = ui_font(12, bold=True), ui_font(11)
    f_nom, f_desc, f_pie = ui_font(15, bold=True), ui_font(11), ui_font(11)

    MARGEN, HUECO = 16, 12
    ANCHO_DESC_MAX = 240          # las descripciones largas se parten en 2-3 líneas

    dummy = ImageDraw.Draw(Image.new("RGB", (8, 8)))
    largo = lambda t, f: int(dummy.textlength(t, font=f))
    alto_linea = lambda f: int(dummy.textbbox((0, 0), "Ág", font=f)[3]) + 4

    # ---- 1) descripciones partidas en líneas + anchura real de la columna
    descripciones = [_envolver(dummy, rasgos, f_desc, ANCHO_DESC_MAX)
                     for _, rasgos in NOMBRES_5]
    ancho_col = max(
        [largo(f"{r + 1} · {n}", f_nom) for r, (n, _) in enumerate(NOMBRES_5)]
        + [largo(l, f_desc) for lineas in descripciones for l in lineas])
    IZQ = MARGEN + ancho_col + HUECO

    # ---- 2) título / subtítulo / pie: el lienzo se adapta al texto
    titulo = "PRUEBA ANTI-RECOLOR — 5 PERSONAJES × 3 POSES"
    subtitulo = ("escala entera 4× (nearest-neighbor) · damero = transparencia de "
                 "los sprites · composición de revisión, no sprite de producción · "
                 "cada personaje debe reconocerse por silueta, ropa y accesorios")
    pie = ("original sin escalar: comp-test-diferenciacion.png (72×190) · "
           "REVIEW_REQUIRED: pendiente del veredicto humano del titular")
    ancho_wrap = max(IZQ + esc.width - MARGEN, 260)
    lineas_sub = _envolver(dummy, subtitulo, f_sub, ancho_wrap)
    lineas_pie = _envolver(dummy, pie, f_pie, ancho_wrap)
    W = max(IZQ + esc.width + MARGEN, MARGEN + largo(titulo, f_tit) + 8)

    # ---- 3) geometría vertical calculada (nada pegado ni cortado)
    h_tit, h_sub, h_pie = alto_linea(f_tit), alto_linea(f_sub), alto_linea(f_pie)
    h_pose = alto_linea(f_modo) + alto_linea(f_dir) + 4
    y_tit = MARGEN
    y_sub = y_tit + h_tit + 2
    sub_fondo = y_sub + len(lineas_sub) * h_sub
    ARR = sub_fondo + 10 + h_pose + 4
    PIE = len(lineas_pie) * h_pie + 18
    H = ARR + esc.height + PIE

    im = Image.new("RGB", (W, H), (245, 243, 238))
    dr = ImageDraw.Draw(im)
    textos = []          # (texto, caja) — evidencia para la verificación

    def rótulo(xy, s, f, fill, anchor="la"):
        dr.text(xy, s, font=f, fill=fill, anchor=anchor)
        bb = dr.textbbox(xy, s, font=f, anchor=anchor)
        textos.append((s, list(bb)))

    # ---- 4) damero bajo los sprites (transparencia visible)
    dam = Image.new("RGB", (esc.width, esc.height), (250, 250, 250))
    d2 = ImageDraw.Draw(dam)
    celda = 12
    for y in range(0, esc.height, celda):
        for x in range(0, esc.width, celda):
            if (x // celda + y // celda) % 2:
                d2.rectangle([x, y, x + celda - 1, y + celda - 1], fill=(218, 218, 218))
    dam.paste(esc, (0, 0), esc)
    im.paste(dam, (IZQ, ARR))

    # ---- 5) título, subtítulo y etiquetas de poses (sobre el damero)
    rótulo((MARGEN, y_tit), titulo, f_tit, (20, 26, 32))
    for i, linea in enumerate(lineas_sub):
        rótulo((MARGEN, y_sub + i * h_sub), linea, f_sub, (90, 96, 102))
    for c, (etiqueta, _) in enumerate(POSES_5):
        modo, direccion = etiqueta.split(" · ")
        cx = IZQ + (4 + c * 20) * ESC + (16 * ESC) // 2
        rótulo((cx, ARR - h_pose + 2), modo, f_modo, (46, 62, 74), anchor="ma")
        rótulo((cx, ARR - alto_linea(f_dir) - 4), direccion, f_dir, (46, 62, 74), anchor="ma")

    # ---- 6) nombres y descripciones (varias líneas) a la izquierda
    for r, (nombre, _) in enumerate(NOMBRES_5):
        cy = ARR + (4 + r * 38) * ESC + (32 * ESC) // 2
        rótulo((MARGEN, cy - alto_linea(f_nom) // 2), f"{r + 1} · {nombre}",
               f_nom, (20, 26, 32), anchor="lm")
        yy = cy + alto_linea(f_nom) // 2 + 6
        for linea in descripciones[r]:
            rótulo((MARGEN, yy), linea, f_desc, (96, 104, 112), anchor="lm")
            yy += alto_linea(f_desc)

    # ---- 7) pie
    y_pie = H - PIE + 10
    for i, linea in enumerate(lineas_pie):
        rótulo((MARGEN, y_pie + i * h_pie), linea, f_pie, (110, 116, 122))

    # ---- 8) verificación de límites (exigida por el titular)
    damero = (IZQ, ARR, IZQ + esc.width, ARR + esc.height)
    violaciones = _verificar_limites(textos, W, H, damero)
    if violaciones:
        raise AssertionError("maquetación de la hoja 4×: " + "; ".join(violaciones))

    im.save(path, "PNG")
    return {"canvas": (W, H), "damero": damero, "textos": textos}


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
                     "presentación legible de la prueba anti-recolor: escala entera 4× "
                     "nearest, nombres de los 5 personajes y sus 3 poses, sobre damero; "
                     "composición de revisión (no sprite de producción): el damero "
                     "representa la transparencia de los sprites"))

    nuevos, total, version, cambio = registrar(archivos)
    print(f"NPCs: {len(NUEVOS)} nuevos, {nuevos} recursos registrados")
    print(f"catálogo: {total} recursos · versión {version} · "
          f"{'contenido actualizado' if cambio else 'sin cambios (contenido idéntico)'}")
    print("diferenciación: 5 personajes (hoja original + presentación 4× etiquetada)")


if __name__ == "__main__":
    main()
