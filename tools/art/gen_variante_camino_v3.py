#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_variante_camino_v3.py — Tercera variante OPCIONAL (V3) del «camino
compartido» del emblema, petición del titular (cuarta instrucción, 2026-12-06
UTC = 2026-12-05 America/Havana al preparar la pasada histórica; esta hoja se
prepara en la sesión de consolidación posterior).

Encargo textual del titular para V3:
  «Un camino identificable mediante dos bordes paraleles.
   Perspectiva clara hacia el sol.
   Sensación de recorrido compartido y entrada al barrio.
   Sin apariencia de cono, señal, escalera o simple franja.
   Respeta la composición y la paleta del emblema.»

Diseño V3 «camino de doble borde»:
  * DOS BORDES PARALELOS explícitos: dos líneas marfil (#f7ecd7)
    continuas que recorren los dos lados de la cinta por DENTRO de la
    superficie naranja (como líneas de borde de una carretera). Razón
    (iteración VLM 1): los bordes petróleo sobre fondo petróleo de los
    edificios se fundían y dejaban de delimitar; las líneas interiores
    van siempre sobre el naranja y son legibles ante CUALQUIER fondo.
  * Perspectiva hacia el sol: la cinta sube por el eje x=512 (el centro
    exacto del sol) desde la boca inferior de la ventana interior
    (y=858, ancho 160) hasta y=495 (ancho 56), 7 px bajo el borde plano
    del sol (y=488). NO termina en punta: el corte de horizonte es
    plano y ancho (anti-cono).
  * Entrada al barrio: la boca del camino toca el borde inferior de la
    ventana del emblema — el espectador entra al barrio por el camino.
  * Recorrido compartido: curvas suaves en S y marcas centrales marfil
    alargadas en la dirección del camino (marca vial, no peldaño: 4
    marcas cortas y espaciadas que se acortan con la distancia).
  * Anti-escalera: las marcas centrales son estrechas (9-14 px) y NO
    atraviesan la cinta; los dos bordes son curvas continuas paralelas
    y la marca central es discontinua — triada de marcado vial (borde,
    centro, borde), no raíles con travesaños.
  * Anti-señal: el camino nace en el borde inferior (suelo) y muere
    junto al sol — encaja en la escena, no flota.
  * Paleta exacta del emblema: #f07832 (cinta), #06384b (contorno,
    como V1/V2), #f7ecd7 (dos bordes + marca central).

Reglas duras (idénticas a gen_variante_camino.py):
  * el maestro NO SE TOCA (SHA-256 verificado, aborta si cambió);
  * V3 se escribe en assets/previews/variantes-camino/ (carpeta exenta
    de registro por política: material de revisión), como archivo
    SEPARADO;
  * no se regeneran las exportaciones oficiales;
  * V1 y V2 NO se regeneran aquí: se derivan de las MISMAS definiciones
    de gen_variante_camino.py (una sola fuente de verdad) para la hoja
    comparativa NUEVA que reúne maestro + V1 + V2 + V3 a 256/48/32/16
    px sobre damero y fondos de contraste;
  * la decisión final pertenece EXCLUSIVAMENTE al titular.

Reproducción: python3 tools/art/gen_variante_camino_v3.py (idempotente).
"""
import hashlib
import io
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import nmart  # noqa: E402
import gen_variante_camino as gc  # noqa: E402  (una sola fuente de verdad)

ROOT = gc.ROOT
MASTER = gc.MASTER
OUTDIR = gc.OUTDIR

# ---------------------------------------------------------------------------
# V3 — geometría (viewBox 1024): eje del camino x=512 (centro del sol)
# bocas: y=858 (borde inferior de la ventana) ancho 160 -> y=495 ancho 56
# borde izq.: (432,858) (432,760) (456,650) (484,560) (484,495)
# borde der.: (592,858) (568,760) (568,650) (564,560) (540,495)
# ---------------------------------------------------------------------------
V3_ELEMENTOS = (
    '  <!-- V3 · camino de doble borde en perspectiva hacia el sol '
    '(propuesta, NO maestro) -->\n'
    # cinta naranja con contorno petróleo (mismo lenguaje de V1/V2)
    '  <path fill="#f07832" stroke="#06384b" stroke-width="7" '
    'stroke-linejoin="round" '
    'd="M432 858 C436 800 440 720 456 650 C472 590 480 540 484 495 '
    'L540 495 C544 540 552 590 568 650 C584 720 588 800 592 858 Z"/>\n'
    # DOS BORDES PARALELOS marfil, por dentro de la cinta (líneas de borde
    # vial): siempre sobre el naranja, legibles ante cualquier fondo;
    # gruesas (iteración VLM 2: jerarquizar sobre la marca central)
    '  <path fill="none" stroke="#f7ecd7" stroke-width="11" '
    'stroke-linecap="round" '
    'd="M444 856 C448 800 452 722 468 652 C484 592 492 542 496 500"/>\n'
    '  <path fill="none" stroke="#f7ecd7" stroke-width="11" '
    'stroke-linecap="round" '
    'd="M528 500 C532 542 540 592 556 652 C572 722 580 800 580 856"/>\n'
    # marca central discontinua marfil (marca vial, no peldaño): 3 marcas
    # cortas, espaciadas, acortándose con la distancia, sobre el eje
    # (iteración VLM 2: reducida de 4 a 3 para que los DOS bordes dominen)
    '  <rect fill="#f7ecd7" x="496" y="782" width="14" height="46" '
    'rx="5"/>\n'
    '  <rect fill="#f7ecd7" x="500" y="700" width="13" height="38" '
    'rx="5"/>\n'
    '  <rect fill="#f7ecd7" x="510" y="622" width="11" height="30" '
    'rx="4"/>\n'
)

NOMBRE_V3 = "variante-3-camino-doble-borde.svg"
ETIQUETA_V3 = "V3 · camino de doble borde en perspectiva hacia el sol"


def variante_v3(master_text):
    texto = gc.variante_svg(master_text, V3_ELEMENTOS)
    return texto.replace(
        "<title>NÉMESIS CUBA — emblema del barrio</title>",
        "<title>NÉMESIS CUBA — emblema del barrio (VARIANTE DE PROPUESTA "
        "V3 para el camino — no es el maestro)</title>")


def hoja_comparativa_v3(master_text, textos_variantes):
    """Hoja NUEVA: maestro + V1 + V2 + V3, cada uno a 256 px sobre damero,
    marfil y petróleo, y a escalas reales 48/32/16 sobre damero.

    Maquetación verificada (corrección tras inspección VLM de la primera
    versión): el subtítulo se parte en líneas medidas con textbbox para
    que ninguna se corte, y las miniaturas 48/32/16 se alinean por su
    base con una línea única de etiquetas (antes la etiqueta seguía a la
    altura de CADA miniatura y quedaba en escalera)."""
    f_tit = nmart.ui_font(19, bold=True)
    f_sub = nmart.ui_font(12)
    f_lbl = nmart.ui_font(13, bold=True)
    f_peq = nmart.ui_font(11)

    filas = [("MAESTRO VIGENTE (elegido por usted — NO modificado)",
              master_text)] + textos_variantes
    GRANDE, MARGEN, ARR = 256, 16, 118
    FILA_ALTO = GRANDE + 128          # 256 cuadros + etiqueta + miniaturas
    W = MARGEN * 2 + 3 * (GRANDE + 16) + 2 * 16
    SUB_LINEAS = [
        "maestro intacto (SHA-256 verificado) · las tres variantes son "
        "propuestas separadas:",
        "no sustituyen al maestro ni generan exportaciones · decisión "
        "final: el titular.",
        "cada fila: 256 px sobre damero / marfil / petróleo · escalas "
        "reales: 48 / 32 / 16 px.",
    ]
    PIE = ("REVIEW_REQUIRED — propuestas visuales pendientes del "
           "veredicto del titular; nada sustituye al emblema seleccionado")
    H = ARR + len(filas) * FILA_ALTO + 60
    im = Image.new("RGB", (W, H), (245, 243, 238))
    dr = ImageDraw.Draw(im)

    # verificación de límites (textbbox): ningún texto fuera del lienzo
    assert dr.textbbox((0, 0), "EMBLEMA — CAMINO COMPARTIDO: MAESTRO Y "
                               "TRES VARIANTES OPCIONALES (V1, V2, V3)",
                       font=f_tit)[2] <= W - MARGEN * 2, "título cortado"
    for lin in SUB_LINEAS:
        assert dr.textbbox((0, 0), lin, font=f_sub)[2] <= W - MARGEN * 2, \
            "subtítulo cortado: " + lin
    assert dr.textbbox((0, 0), PIE, font=f_peq)[2] <= W - MARGEN * 2, \
        "pie cortado"

    dr.text((MARGEN, 14), "EMBLEMA — CAMINO COMPARTIDO: MAESTRO Y TRES "
                          "VARIANTES OPCIONALES (V1, V2, V3)",
            font=f_tit, fill=(20, 26, 32))
    y_sub = 50
    for lin in SUB_LINEAS:
        dr.text((MARGEN, y_sub), lin, font=f_sub, fill=(90, 96, 102))
        y_sub += 18

    for fila, (etiqueta, svg_text) in enumerate(filas):
        y0 = ARR + fila * FILA_ALTO
        assert dr.textbbox((0, 0), etiqueta, font=f_lbl)[2] <= \
            W - MARGEN * 2, "etiqueta cortada: " + etiqueta
        for col, fondo in enumerate((("damero", None),
                                     ("marfil", (247, 236, 215)),
                                     ("petróleo", (6, 56, 75)))):
            x0 = MARGEN + col * (GRANDE + 16)
            base = gc.checker(GRANDE, GRANDE, 12) if fondo[1] is None else \
                Image.new("RGB", (GRANDE, GRANDE), fondo[1])
            base = base.convert("RGBA")
            emb = gc.render(svg_text, GRANDE - 24)
            base.alpha_composite(emb, (12, 12))
            im.paste(base.convert("RGB"), (x0, y0))
        dr.text((MARGEN, y0 + GRANDE + 10), etiqueta,
               font=f_lbl, fill=(20, 26, 32))
        # escalas reales sobre damero, alineadas por la BASE (48 es la más
        # alta): una única línea de etiquetas, sin escalera
        base_y = y0 + GRANDE + 36 + 48   # base común de las miniaturas
        y_lbl = base_y + 12             # línea única de etiquetas
        x = MARGEN
        for n in (48, 32, 16):
            e = gc.render(svg_text, n)
            t = gc.checker(n + 12, n + 12, 6).convert("RGBA")
            t.alpha_composite(e, (6, 6))
            im.paste(t.convert("RGB"), (x, base_y - n))
            dr.text((x, y_lbl), f"{n} px", font=f_peq,
                    fill=(96, 104, 112))
            x += n + 12 + 16

    dr.text((MARGEN, H - 26), PIE, font=f_peq, fill=(110, 116, 122))
    return im


def main():
    data = open(MASTER, "rb").read()
    sha = hashlib.sha256(data).hexdigest()
    if sha != gc.SHA_MAESTRO:
        sys.exit("ABORTADO: el SHA-256 del maestro no coincide con el "
                 "registrado (%s != %s). El maestro cambió y las variantes "
                 "deben derivarse del vigente."
                 % (sha[:12], gc.SHA_MAESTRO[:12]))
    print(f"maestro verificado (SHA-256 {sha[:16]}…): intacto, NO se "
          "modifica")
    master_text = data.decode("utf-8")
    os.makedirs(OUTDIR, exist_ok=True)

    # V3 (nueva)
    texto_v3 = variante_v3(master_text)
    ruta_v3 = os.path.join(OUTDIR, NOMBRE_V3)
    with open(ruta_v3, "w", encoding="utf-8") as fh:
        fh.write(texto_v3)
    print("variante escrita:", os.path.relpath(ruta_v3, ROOT))

    # V1/V2 derivadas de las MISMAS definiciones de gen_variante_camino.py
    textos = []
    for nombre, camino, etiqueta in gc.VARIANTES:
        texto = gc.variante_svg(master_text, camino)
        texto = texto.replace(
            "<title>NÉMESIS CUBA — emblema del barrio</title>",
            "<title>NÉMESIS CUBA — emblema del barrio (VARIANTE DE "
            "PROPUESTA para el camino — no es el maestro)</title>")
        textos.append((etiqueta, texto))
        # comprobar que el archivo existente coincide con la derivación
        ruta_v = os.path.join(OUTDIR, nombre)
        if os.path.exists(ruta_v):
            existente = open(ruta_v, encoding="utf-8").read()
            estado = "coincide" if existente == texto else "DIFIERE"
            print(f"V existente {nombre}: {estado} con la derivación")
    textos.append((ETIQUETA_V3, texto_v3))

    hoja = hoja_comparativa_v3(master_text, textos)
    hoja_path = os.path.join(OUTDIR, "hoja-comparativa-camino-v3.png")
    hoja.save(hoja_path, "PNG")
    print("hoja comparativa nueva:", os.path.relpath(hoja_path, ROOT))
    print("hecho: V3 + hoja (maestro + V1 + V2 + V3) · maestro intacto · "
          "decisión: titular")


if __name__ == "__main__":
    main()
