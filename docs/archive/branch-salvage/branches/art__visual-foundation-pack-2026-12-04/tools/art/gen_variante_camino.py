#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_variante_camino.py — Propuestas OPCIONALES de «camino compartido» para el
emblema ELEGIDO por el titular (tercera revisión del titular, 2026-12-05).

Contexto: la retroalimentación vigente dice que en el maestro SVG el CAMINO
es el elemento menos legible — a ciertos tamaños se lee como una franja
diagonal o parte del skyline. El titular pidió, como MÁXIMO dos variantes
visuales SEPARADAS que hagan más evidente el camino compartido.

Reglas duras de este script:

  * el maestro `brand/logos/nemesis-cuba-emblem-selected.svg` NO SE TOCA:
    se verifica su SHA-256 al inicio y se aborta si no coincide (defensa
    activa contra sustituciones accidentales del maestro);
  * las variantes se escriben en `assets/previews/variantes-camino/`
    (carpeta exenta de registro por política: material de revisión), como
    archivos SEPARADOS: nunca sustituyen al maestro ni regeneran las
    exportaciones oficiales de `gen_emblema_exports.py`;
  * la decisión final (elegir variante, quedarse con el maestro o pedir
    otra cosa) pertenece EXCLUSIVAMENTE al titular.

Variantes (ambas derivan del maestro cambiando SOLO el camino, dibujado
encima de las colinas para que llegue al borde inferior del emblema):

  V1 «camino central» — camino en perspectiva desde el primer plano hacia
     el sol naciente: se estrecha al subir, con líneas de borde petróleo y
     trazos discontinuos marfil de línea central. Lectura: el camino que
     sube hacia el sol.
  V2 «camino serpenteante» — conserva la salida por la izquierda del
     maestro pero despejada: banda ancha en S, bordes marcados y trazos
     discontinuos, bajando hasta el primer plano. Lectura: el camino que
     baja al barrio.

Reproducción: python3 tools/art/gen_variante_camino.py (idempotente;
re-ejecutar produce los mismos archivos).
"""
import hashlib
import io
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import nmart  # noqa: E402

try:
    import cairosvg
except ImportError:
    sys.exit("cairosvg requerido: pip install cairosvg")

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
MASTER = os.path.join(ROOT, "brand/logos/nemesis-cuba-emblem-selected.svg")
OUTDIR = os.path.join(ROOT, "assets/previews/variantes-camino")

# SHA-256 del maestro elegido por el titular (commit f26ffe6). Si esto
# cambia, ABORTAR: las variantes deben derivarse del maestro vigente y el
# maestro no se toca desde aquí.
SHA_MAESTRO = "b2b29deb2f294b3154ce725ae2957fa3ba1a7b406ae60885b7ee6ee215dc6d35"

# camino actual del maestro (se sustituye SOLO dentro de las variantes)
CAMINO_ACTUAL = '  <path fill="#f07832" d="M180 514 398 586v42L180 557z"/>'

V1_CAMINO = (
    '  <!-- V1 · camino central en perspectiva (propuesta, NO maestro) -->\n'
    '  <path fill="#f07832" stroke="#06384b" stroke-width="7" '
    'stroke-linejoin="round" '
    'd="M494 566 L530 566 C548 646 566 726 598 816 L430 816 C468 726 480 646 494 566 Z"/>\n'
    '  <path fill="#f7ecd7" d="M509 604h6v22h-6z M507 650h10v28h-10z '
    'M502 702h12v34h-12z M497 764h16v42h-16z"/>\n'
)
V2_CAMINO = (
    '  <!-- V2 · camino serpenteante (propuesta, NO maestro) -->\n'
    '  <path fill="#f07832" stroke="#06384b" stroke-width="7" '
    'stroke-linejoin="round" '
    'd="M180 538 C280 556 332 606 334 676 C336 748 296 798 246 816 L74 816 '
    'C120 716 142 606 180 538 Z"/>\n'
    '  <path fill="#f7ecd7" d="M236 596h8v24h-8z M262 648h10v28h-10z '
    'M248 708h12v30h-12z M210 768h14v36h-14z"/>\n'
)

VARIANTES = [
    ("variante-1-camino-central.svg", V1_CAMINO,
     "V1 · camino central en perspectiva hacia el sol"),
    ("variante-2-camino-serpenteante.svg", V2_CAMINO,
     "V2 · camino serpenteante que baja al barrio"),
]


def checker(w, h, celda=12, c1=(250, 250, 250), c2=(222, 222, 222)):
    im = Image.new("RGB", (w, h), c1)
    dr = ImageDraw.Draw(im)
    for y in range(0, h, celda):
        for x in range(0, w, celda):
            if (x // celda + y // celda) % 2:
                dr.rectangle([x, y, x + celda - 1, y + celda - 1], fill=c2)
    return im


def render(svg_text, size):
    png = cairosvg.svg2png(bytestring=svg_text.encode("utf-8"),
                            output_width=size, output_height=size)
    return Image.open(io.BytesIO(png)).convert("RGBA")


def variante_svg(master_text, camino_nuevo):
    """Deriva el SVG de la variante: quita el camino actual e inserta el
    nuevo al FINAL del grupo recortado (por encima de las colinas), para
    que el camino llegue visible hasta el borde inferior."""
    assert CAMINO_ACTUAL in master_text, "camino actual no encontrado en el maestro"
    texto = master_text.replace(CAMINO_ACTUAL, "")
    # insertar justo antes del cierre del grupo recortado (único </g>)
    idx = texto.rindex("</g>")
    return texto[:idx] + camino_nuevo + texto[idx:]


def hoja_comparativa(master_text, variantes_texto):
    """Hoja de revisión: maestro vigente + las dos variantes, cada una a
    240 px sobre damero y a escalas reales 48/32/16. Material de revisión
    (la transparencia se aprecia en el damero)."""
    f_tit = nmart.ui_font(19, bold=True)
    f_sub = nmart.ui_font(12)
    f_lbl = nmart.ui_font(13, bold=True)
    f_peq = nmart.ui_font(11)

    filas = [("MAESTRO VIGENTE (elegido por usted — NO modificado)", master_text)] + \
            [(etiqueta, texto) for etiqueta, texto in variantes_texto]
    GRANDE, MARGEN, ARR, GAP = 240, 16, 100, 18
    W = MARGEN * 2 + 3 * (GRANDE + 16) + 2 * 16
    H = ARR + len(filas) * (GRANDE + 74) + 78
    im = Image.new("RGB", (W, H), (245, 243, 238))
    dr = ImageDraw.Draw(im)
    dr.text((MARGEN, 14), "EMBLEMA — PROPUESTAS OPCIONALES PARA EL CAMINO COMPARTIDO",
            font=f_tit, fill=(20, 26, 32))
    dr.text((MARGEN, 46), "maestro intacto (SHA-256 verificado) · las variantes son "
                          "propuestas separadas: no sustituyen al maestro ni generan "
                          "exportaciones · decisión final: el titular",
            font=f_sub, fill=(90, 96, 102))

    for fila, (etiqueta, svg_text) in enumerate(filas):
        y0 = ARR + fila * (GRANDE + 74)
        for col, fondo in enumerate((("damero", None), ("marfil", (247, 236, 215)),
                                     ("petróleo", (6, 56, 75)))):
            x0 = MARGEN + col * (GRANDE + 16)
            base = checker(GRANDE, GRANDE, 12) if fondo[1] is None else \
                Image.new("RGB", (GRANDE, GRANDE), fondo[1])
            base = base.convert("RGBA")
            emb = render(svg_text, GRANDE - 24)
            base.alpha_composite(emb, (12, 12))
            im.paste(base.convert("RGB"), (x0, y0))
        dr.text((MARGEN, y0 + GRANDE + 8), etiqueta, font=f_lbl, fill=(20, 26, 32))
        # escalas reales sobre damero
        x = MARGEN
        y_esc = y0 + GRANDE + 30
        for n in (48, 32, 16):
            e = render(svg_text, n)
            t = checker(n + 12, n + 12, 6)
            t = t.convert("RGBA")
            t.alpha_composite(e, (6, 6))
            im.paste(t.convert("RGB"), (x, y_esc))
            dr.text((x, y_esc + n + 14), f"{n} px", font=f_peq, fill=(96, 104, 112))
            x += n + 12 + 14

    dr.text((MARGEN, H - 24), "REVIEW_REQUIRED — propuestas visuales pendientes "
                             "del veredicto del titular; nada sustituye al emblema "
                             "seleccionado",
            font=f_peq, fill=(110, 116, 122))
    return im


def main():
    data = open(MASTER, "rb").read()
    sha = hashlib.sha256(data).hexdigest()
    if sha != SHA_MAESTRO:
        sys.exit("ABORTADO: el SHA-256 del maestro no coincide con el "
                 "registrado (%s != %s). El maestro cambió y las variantes "
                 "deben derivarse del vigente." % (sha[:12], SHA_MAESTRO[:12]))
    print(f"maestro verificado (SHA-256 {sha[:16]}…): intacto, NO se modifica")

    master_text = data.decode("utf-8")
    os.makedirs(OUTDIR, exist_ok=True)

    variantes_texto = []
    for nombre, camino, etiqueta in VARIANTES:
        texto = variante_svg(master_text, camino)
        # rotular la variante dentro del propio SVG (propuesta, no maestro)
        texto = texto.replace(
            "<title>NÉMESIS CUBA — emblema del barrio</title>",
            "<title>NÉMESIS CUBA — emblema del barrio (VARIANTE DE PROPUESTA "
            "para el camino — no es el maestro)</title>")
        ruta = os.path.join(OUTDIR, nombre)
        with open(ruta, "w", encoding="utf-8") as fh:
            fh.write(texto)
        variantes_texto.append((etiqueta, texto))
        print("variante escrita:", os.path.relpath(ruta, ROOT))

    hoja = hoja_comparativa(master_text, variantes_texto)
    hoja_path = os.path.join(OUTDIR, "hoja-variantes-camino.png")
    hoja.save(hoja_path, "PNG")
    print("hoja comparativa:", os.path.relpath(hoja_path, ROOT))
    print("hecho: 2 variantes + hoja · maestro intacto · decisión: titular")


if __name__ == "__main__":
    main()
