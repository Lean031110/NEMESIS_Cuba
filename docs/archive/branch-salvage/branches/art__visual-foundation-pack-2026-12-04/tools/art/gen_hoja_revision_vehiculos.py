#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_hoja_revision_vehiculos.py — Paquete de REVISIÓN VISUAL de los vehículos
que YA existen (tercera revisión del titular, 2026-12-05).

Presenta, como material de revisión (NO como producción nueva):

  * Almendrón y Lada: sprite principal a escala entera 4× sobre damero,
    con la sombra elíptica al 70 % que usan las escenas;
  * las variantes de color REALMENTE disponibles (celeste y ocre para el
    almendrón; crema y verde para el Lada) a escala entera 3× y a tamaño
    real 1×;
  * dimensiones, vista única disponible (top-down 3/4), rejilla, pivote,
    caja de colisión yoffset — leídos de los `*-meta.json` REALES (fuente
    única de integración), sin cifras inventadas;
  * inventario de escalas exportadas (1×/2×/4×/6×) y master SVG editable.

NO produce vehículos nuevos: guagua, motorinas, motos, bicicletas y
manzana completa siguen SUSPENDIDAS hasta el veredicto del titular por
familia. Ninguna familia se marca APPROVED.

Registro: la hoja se registra en el catálogo (samples/vehiculos) vía
catalog_io; la auditoría la trata como «hoja» (composición de revisión,
no sprite de producción).

Reproducción: python3 tools/art/gen_hoja_revision_vehiculos.py (idempotente).
"""
import json
import os
import re
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from nmart import ui_font, shadow_ellipse  # noqa: E402
import catalog_io  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "assets/samples/vehiculos")
ID_RE = re.compile(r"^SAMPLE-VEHI-(\d+)$")

VEHICULOS = [
    {"nombre": "ALMENDRÓN", "base": "almendron-3q.png",
     "variantes": ["almendron-3q-celeste.png", "almendron-3q-ocre.png"],
     "meta": "almendron-3q-meta.json", "escala": 4},
    {"nombre": "LADA", "base": "lada-3q.png",
     "variantes": ["lada-3q-crema.png", "lada-3q-verde.png"],
     "meta": "lada-3q-meta.json", "escala": 4},
]


def checker(w, h, celda=10, c1=(250, 250, 250), c2=(222, 222, 222)):
    im = Image.new("RGB", (w, h), c1)
    dr = ImageDraw.Draw(im)
    for y in range(0, h, celda):
        for x in range(0, w, celda):
            if (x // celda + y // celda) % 2:
                dr.rectangle([x, y, x + celda - 1, y + celda - 1], fill=c2)
    return im


def _partir(dr, texto, font, ancho_max):
    """Parte `texto` en líneas que no excedan `ancho_max` (medidas): las
    líneas de metadatos largas se muestran completas, nunca cortadas."""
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


def _lineas_meta(meta, variantes, escalas):
    """Líneas de metadatos desde el meta.json REAL (sin inventar cifras)."""
    col = meta.get("collision", {})
    return [
        f"tamaño: {meta.get('size')[0]}×{meta.get('size')[1]} px · rejilla: {meta.get('grid')}",
        f"vista única disponible: {meta.get('vista')}",
        f"pivote: {meta.get('pivot')}",
        f"colisión: caja {col.get('box')} · offset {col.get('offset')}",
        f"identidad: {meta.get('identidad')}",
        f"variantes de color: {len(variantes)} · escalas exportadas: {escalas}",
        "master editable SVG + meta.json de integración en el mismo directorio",
    ]


def main():
    os.makedirs(OUT, exist_ok=True)
    MARGEN, ARR, GAP = 16, 108, 14
    PANEL_A_W, PANEL_B_W, META_W, ROW_H = 264, 264, 420, 330
    W = MARGEN * 2 + PANEL_A_W + GAP + PANEL_B_W + GAP + META_W
    H = ARR + 2 * (ROW_H + GAP) + 64

    f_tit = ui_font(19, bold=True)
    f_sub = ui_font(12)
    f_lbl = ui_font(13, bold=True)
    f_dat = ui_font(11)

    im = Image.new("RGB", (W, H), (245, 243, 238))
    dr = ImageDraw.Draw(im)

    dr.text((MARGEN, 14), "REVISIÓN DE VEHÍCULOS EXISTENTES — almendrón y lada",
            font=f_tit, fill=(20, 26, 32))
    sub = ("material de revisión de lo YA producido (no producción nueva) · única vista "
           "disponible: top-down 3/4 · sombra elíptica al 70 % como en las escenas · "
           "metadatos leídos de los meta.json reales · familias nuevas suspendidas "
           "(guagua · motorinas · motos · bicicletas · manzana)")
    # subtítulo partido en líneas medidas (nada cortado)
    ancho_texto = W - 2 * MARGEN
    lineas, actual = [], ""
    for palabra in sub.split(" "):
        prueba = (actual + " " + palabra).strip()
        if dr.textlength(prueba, font=f_sub) <= ancho_texto or not actual:
            actual = prueba
        else:
            lineas.append(actual)
            actual = palabra
    if actual:
        lineas.append(actual)
    for i, linea in enumerate(lineas):
        dr.text((MARGEN, 44 + i * 17), linea, font=f_sub, fill=(90, 96, 102))
    ARR = 44 + len(lineas) * 17 + 22
    H = ARR + 2 * (ROW_H + GAP) + 64

    im = Image.new("RGB", (W, H), (245, 243, 238))
    dr = ImageDraw.Draw(im)
    dr.text((MARGEN, 14), "REVISIÓN DE VEHÍCULOS EXISTENTES — almendrón y lada",
            font=f_tit, fill=(20, 26, 32))
    for i, linea in enumerate(lineas):
        dr.text((MARGEN, 44 + i * 17), linea, font=f_sub, fill=(90, 96, 102))

    for fila, veh in enumerate(VEHICULOS):
        y0 = ARR + fila * (ROW_H + GAP)
        base_img = Image.open(os.path.join(OUT, veh["base"])).convert("RGBA")
        meta = json.load(open(os.path.join(OUT, veh["meta"]), encoding="utf-8"))
        w, h = base_img.size
        esc = veh["escala"]

        # ---- panel A: sprite principal ×4 sobre damero + sombra real
        pa = checker(PANEL_A_W, ROW_H, 10)
        grande = base_img.resize((w * esc, h * esc), Image.NEAREST)
        sombra = shadow_ellipse(int(w * esc * 0.94), int(h * esc * 0.22), 70)
        sx = (PANEL_A_W - w * esc) // 2
        sy = 34 + (ROW_H - 70 - h * esc) // 2
        pa = pa.convert("RGBA")
        pa.alpha_composite(sombra, (sx + int(w * esc * 0.03), sy + int(h * esc * 0.62)))
        pa.alpha_composite(grande, (sx, sy))
        im.paste(pa.convert("RGB"), (MARGEN, y0))
        dr.text((MARGEN + 8, y0 + 8), f"{veh['nombre']} · {w}×{h} px · ×{esc}",
               font=f_lbl, fill=(20, 26, 32))
        # tira de tamaño real 1× (damero local, dentro del panel)
        tira = checker(w + 24, h + 18, 6).convert("RGBA")
        tira.alpha_composite(base_img, (12, 9))
        # tira elevada 16 px (corrección de solape con el texto de sombra,
        # detectado por VLM y verificado geométricamente en la sesión de
        # consolidación): la tira termina en y0+ROW_H-24 y el texto de
        # sombra empieza en y0+ROW_H-16, con 8 px de separación
        im.paste(tira.convert("RGB"), (MARGEN + 10, y0 + ROW_H - h - 42))
        dr.text((MARGEN + 10 + w + 30, y0 + ROW_H - h - 42 + h // 2), "1× (tamaño real)",
                font=f_dat, fill=(110, 116, 122), anchor="lm")
        dr.text((MARGEN + 8, y0 + ROW_H - 16), "sombra: elipse al 70 % (como en la escena)",
                font=f_dat, fill=(96, 104, 112))

        # ---- panel B: variantes de color realmente disponibles
        xb = MARGEN + PANEL_A_W + GAP
        dr.text((xb, y0 + 6), "variantes disponibles", font=f_lbl, fill=(20, 26, 32))
        for k, vname in enumerate(veh["variantes"]):
            vimg = Image.open(os.path.join(OUT, vname)).convert("RGBA")
            vw, vh = vimg.size
            vx = xb + k * (PANEL_B_W // 2)
            pv = checker(PANEL_B_W // 2 - 8, ROW_H - 44, 10).convert("RGBA")
            vg = vimg.resize((vw * 3, vh * 3), Image.NEAREST)
            pv.alpha_composite(vg, ((PANEL_B_W // 2 - 8 - vw * 3) // 2,
                                    12 + (ROW_H - 44 - vh * 3) // 2))
            im.paste(pv.convert("RGB"), (vx, y0 + 30))
            et = vname.replace("almendron-3q-", "").replace("lada-3q-", "") \
                     .replace(".png", "")
            dr.text((vx + 6, y0 + 30 + ROW_H - 44 - 2), f"{et} · ×3",
                    font=f_dat, fill=(96, 104, 112))
            # tamaño real de la variante
            pv2 = Image.new("RGBA", (PANEL_B_W // 2 - 8, ROW_H - 44), (0, 0, 0, 0))
            pv2.alpha_composite(vimg, (8, ROW_H - 44 - vh - 10))
            im.paste(pv2.convert("RGB"), (vx, y0 + 30), pv2)

        # ---- panel C: metadatos reales (meta.json)
        xm = MARGEN + PANEL_A_W + GAP + PANEL_B_W + GAP
        escalas = "1× · 2× · 4× · 6× (exportadas)"
        dr.text((xm, y0 + 6), "metadatos de integración (meta.json)",
                font=f_lbl, fill=(20, 26, 32))
        yy = y0 + 30
        for linea in _lineas_meta(meta, veh["variantes"], escalas):
            for parte in _partir(dr, linea, f_dat, META_W - 8):
                dr.text((xm, yy), parte, font=f_dat, fill=(70, 76, 82))
                yy += 17
        dr.text((xm, yy + 4), "sombra de integración: elipse 30×5 al 70 % bajo el chasis",
                font=f_dat, fill=(96, 104, 112))

    dr.text((MARGEN, H - 26), "REVIEW_REQUIRED — veredicto por familia: el titular · "
                             "sin producción nueva · 0 APPROVED",
            font=f_dat, fill=(110, 116, 122))
    assert dr.textlength("REVIEW_REQUIRED — veredicto por familia: el titular · "
                         "sin producción nueva · 0 APPROVED",
                         font=f_dat) <= ancho_texto, "pie desborda el lienzo"

    salida = os.path.join(OUT, "hoja-revision-vehiculos.png")
    im.save(salida, "PNG")

    # registro en el catálogo vía catalog_io (idempotente)
    cat = catalog_io.cargar()
    num = max((int(m.group(1)) for r in cat["recursos"]
               for m in [ID_RE.match(r.get("id", ""))] if m), default=192)
    path = "assets/samples/vehiculos/hoja-revision-vehiculos.png"
    notas = ("paquete de revisión de vehículos existentes: almendrón y lada con "
             "variantes de color disponibles, dimensiones, sombra, vista única "
             "top-down 3/4 y metadatos de colisión/pivote de sus meta.json; "
             "material de revisión (no sprite de producción), familias nuevas "
             "suspendidas")
    for r in cat["recursos"]:
        if r["path"] == path:
            r["notas"] = notas
            nuevos = 0
            break
    else:
        num += 1
        cat["recursos"].append({
            "id": f"SAMPLE-VEHI-{num:03d}", "name": "hoja-revision-vehiculos.png",
            "path": path, "category": "samples/vehiculos", "formato": "PNG",
            "estado": "REVIEW_REQUIRED",
            "procedencia": "original (pipeline tools/art)",
            "licencia": "propietario (proyecto)", "notas": notas})
        nuevos = 1
    cambio, version = catalog_io.guardar(cat)
    print(f"OK -> {os.path.relpath(salida, ROOT)} ({im.width}×{im.height})")
    print(f"catálogo: {cat['total_recursos']} recursos · versión {version} · "
          f"{'contenido actualizado' if cambio else 'sin cambios (contenido idéntico)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
