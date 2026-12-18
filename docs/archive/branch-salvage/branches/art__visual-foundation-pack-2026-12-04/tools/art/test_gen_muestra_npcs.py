#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
test_gen_muestra_npcs.py — Pruebas de los límites de texto de la hoja de
presentación 4× de la prueba de diferenciación (exigencia de la tercera
revisión del titular, 2026-12-05).

La versión anterior fijaba la columna de texto en 170 px y dibujaba
título, subtítulo, descripciones y pie sin medirlos: el título y el
subtítulo quedaban cortados por el borde derecho, las descripciones de
vendedor/estudiante/chofer invadían los sprites y el pie quedaba
incompleto. Estas prueban que la maquetación dinámica de verdad:

  * deja TODO texto dentro del lienzo (nada cortado por ningún borde);
  * mantiene la columna de texto fuera del damero (sin solapes entre
    etiquetas y sprites);
  * no solapa ningún rótulo con otro;
  * parte las descripciones largas en varias líneas de anchura contenida;
  * conserva la hoja original sin escalar (72×190) del repositorio;
  * el PNG guardado coincide con el lienzo calculado.

El propio generador ejecuta la misma verificación y lanza AssertionError
si algo se corta o se solapa (defensa en profundidad: si un texto futuro
crece, la generación falla en vez de publicar una hoja cortada).

Uso: python3 tools/art/test_gen_muestra_npcs.py   (exit 0 = todo PASS)
"""
import os
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from PIL import Image, ImageDraw  # noqa: E402

import gen_muestra_npcs as g  # noqa: E402

FALLOS = []
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))


def chequeo(nombre, condicion):
    estado = "PASS" if condicion else "FAIL"
    print(f"  [{estado}] {nombre}")
    if not condicion:
        FALLOS.append(nombre)


def main():
    print("Pruebas de límites de texto — comp-test-diferenciacion-x4.png")
    tmp = tempfile.mkdtemp(prefix="qa_npcs_")
    try:
        # hoja sintética del MISMO tamaño que la original (72×190)
        base = Image.new("RGBA", (72, 190), (0, 0, 0, 0))
        path_x4 = os.path.join(tmp, "comp-test-diferenciacion-x4.png")
        layout = g._hoja_diferenciacion_x4(base, path_x4)   # lanza si algo se corta
        W, H = layout["canvas"]
        damero = layout["damero"]
        textos = layout["textos"]
        png = Image.open(path_x4)

        # 1) el PNG guardado coincide con el lienzo calculado
        chequeo("1a. PNG guardado = lienzo calculado", png.size == (W, H))
        # 2) título completo dentro del lienzo (antes quedaba cortado a la derecha)
        titulo = [t for t, _ in textos if t.startswith("PRUEBA ANTI-RECOLOR")]
        chequeo("2a. el título existe como rótulo completo", len(titulo) == 1)
        if titulo:
            bb = [b for t, b in textos if t.startswith("PRUEBA ANTI-RECOLOR")][0]
            chequeo("2b. título íntegro dentro del lienzo (no cortado)",
                    0 <= bb[0] and bb[2] <= W and 0 <= bb[1] and bb[3] <= H)
        # 3) TODOS los rótulos dentro del lienzo
        fuera = [(t, b) for t, b in textos
                 if b[0] < 0 or b[1] < 0 or b[2] > W or b[3] > H]
        chequeo("3a. ningún texto fuera del lienzo", not fuera)
        # 4) ningún rótulo invade el damero (etiquetas vs sprites)
        invaden = [(t, b) for t, b in textos if g._solapan(b, damero)]
        chequeo("4a. ningún texto invade el área de sprites", not invaden)
        # 5) sin solapes entre rótulos
        solapes = []
        for i in range(len(textos)):
            for j in range(i + 1, len(textos)):
                if g._solapan(textos[i][1], textos[j][1]):
                    solapes.append((textos[i][0], textos[j][0]))
        chequeo("5a. ningún rótulo se solapa con otro", not solapes)
        # 6) descripciones partidas en líneas de anchura contenida
        dr = ImageDraw.Draw(Image.new("RGB", (8, 8)))
        f_desc = g.ui_font(11)
        descs = [g._envolver(dr, rasgos, f_desc, 240) for _, rasgos in g.NOMBRES_5]
        chequeo("6a. las descripciones largas se parten en varias líneas",
                any(len(lineas) >= 2 for lineas in descs))
        chequeo("6b. ninguna línea de descripción excede su anchura máxima",
                all(dr.textlength(l, font=f_desc) <= 240
                    for lineas in descs for l in lineas))
        # 7) los rótulos de descripción quedan dentro de la columna izquierda
        x_col = damero[0]
        en_columna = all(b[2] <= x_col for t, b in textos
                         if any(l in t for lineas in descs for l in lineas))
        chequeo("7a. las descripciones no llegan al damero", en_columna)
        # 8) la hoja original sin escalar se conserva en el repositorio
        orig = os.path.join(REPO, "assets/samples/personajes/comp-test-diferenciacion.png")
        if os.path.exists(orig):
            chequeo("8a. hoja original 72×190 conservada",
                    Image.open(orig).size == (72, 190))
        else:
            chequeo("8a. hoja original 72×190 conservada", False)
        # 9) 3 columnas de poses etiquetadas y 5 personajes con rótulo
        modos = [t for t, _ in textos if t in ("idle", "andar")]
        dirs = [t for t, _ in textos if t in ("frente", "perfil")]
        chequeo("9a. etiquetas de modo en las 3 columnas (idle, andar, andar)",
                sorted(modos) == ["andar", "andar", "idle"])
        chequeo("9b. etiquetas de dirección en las 3 columnas (frente, perfil, frente)",
                sorted(dirs) == ["frente", "frente", "perfil"])
        nombres = [t for t, _ in textos if " · " in t and any(
            n in t for n, _ in g.NOMBRES_5)]
        chequeo("9c. los 5 personajes tienen rótulo de nombre", len(nombres) == 5)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    print()
    if FALLOS:
        print(f"RESULTADO: FAIL ({len(FALLOS)} pruebas fallidas)")
        for f in FALLOS:
            print("  -", f)
        sys.exit(1)
    print("RESULTADO: PASS — ningún texto cortado, ningún solape, hoja "
          "original conservada y descripciones partidas en líneas.")


if __name__ == "__main__":
    main()
