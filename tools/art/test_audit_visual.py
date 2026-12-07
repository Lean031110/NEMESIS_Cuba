#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
test_audit_visual.py — Pruebas automatizadas de la herramienta de auditoría
`tools/art/audit_visual.py` (v2, respuesta a la revisión del titular del
2026-12-05; ampliada ese mismo día tras la tercera revisión).

Construyen árboles de prueba aislados (tempdir, fuera del repo) y demuestran
que la auditoría DETECTA, como mínimo, los 8 defectos exigidos:

  1. archivo inexistente            -> catalogo_ruta_rota
  2. dimensión declarada incorrecta -> dimension_declarada_incorrecta
  3. archivo demasiado grande       -> archivo_sobrepasa_400kb
  4. ID duplicado                   -> catalogo_id_duplicado
  5. ruta duplicada                 -> catalogo_ruta_duplicada
  6. hash duplicado                 -> contenido_duplicado
  7. atlas inconsistente            -> atlas_meta_size_incorrecto / atlas_frame_fuera
  8. píxel magenta                  -> paleta_rota_magenta

Ampliación exigida por la tercera revisión del titular (2026-12-05):

  9.  dos JSON idénticos en rutas distintas -> contenido_duplicado (el
     hash se calcula para TODOS los formatos; antes la rama .json no
     calculaba hash y su comprobación de duplicados se afirmaba «ok»)
 10.  registro editado a mano sin actualizar contenido_sha256
     -> catalogo_contenido_sha256_incorrecto (integridad del catálogo)
 11.  un archivo ausente deja «duplicados» en «na»: una comprobación no
     ejecutada jamás se marca «ok»

Además: un árbol de control SANO pasa (0 incidencias), el alias declarado
de favicon.svg se acepta como excepción (y su desincronización se detecta),
y el JSON de resultados no contiene rutas absolutas del agente.

Uso: python3 tools/art/test_audit_visual.py   (exit 0 = todo PASS)
"""
import json
import os
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import audit_visual  # noqa: E402
import catalog_io  # noqa: E402

from PIL import Image, ImageDraw  # noqa: E402

FALLOS = []


# ------------------------------------------------------------------ utilidades
def arbol_base():
    """Árbol SANO de control: catálogo con 1 PNG válido registrado."""
    tmp = tempfile.mkdtemp(prefix="qa_audit_")
    os.makedirs(os.path.join(tmp, "assets/sprites/x"))
    os.makedirs(os.path.join(tmp, "docs/art"))
    os.makedirs(os.path.join(tmp, "tools/art"))
    png = os.path.join(tmp, "assets/sprites/x/sprite-sheet.png")
    im = Image.new("RGBA", (32, 16), (0, 0, 0, 0))
    ImageDraw.Draw(im).rectangle([4, 4, 12, 12], fill=(255, 0, 0, 255))
    im.save(png, "PNG")
    with open(os.path.join(tmp, "assets/sprites/x/atlas.json"), "w") as fh:
        json.dump({"frames": {"f0": {"frame": {"x": 0, "y": 0, "w": 32, "h": 16}}},
                   "meta": {"image": "sprite-sheet.png", "size": {"w": 32, "h": 16}}}, fh)
    os.makedirs(os.path.join(tmp, "assets/catalog"), exist_ok=True)
    os.makedirs(os.path.join(tmp, "assets/brand"), exist_ok=True)
    cat = {
        "version": "2026-12-05.1", "esquema_version": "2",
        "rama": "test", "regla_estados": ["IMPLEMENTATION_READY"],
        "total_recursos": 2, "contenido_sha256": "",
        "recursos": [
            {"id": "T-001", "name": "sprite-sheet.png",
             "path": "assets/sprites/x/sprite-sheet.png",
             "category": "sprites/npc", "formato": "PNG",
             "estado": "IMPLEMENTATION_READY", "dimensions": "32x16"},
            {"id": "T-002", "name": "atlas.json",
             "path": "assets/sprites/x/atlas.json",
             "category": "sprites/npc", "formato": "JSON",
             "estado": "IMPLEMENTATION_READY", "dimensions": "32x16"},
        ],
    }
    escribir_cat_correcto(tmp, cat)
    return tmp, cat


def escribir_cat_correcto(tmp, cat):
    """Escribe el catálogo como lo haría catalog_io.guardar: hash canónico
    correcto y total real. Modela catálogos «bien escritos» para que la
    comprobación de integridad no salte en los defectos que no la prueban."""
    cat["total_recursos"] = len(cat["recursos"])
    cat["contenido_sha256"] = catalog_io._hash_recursos(cat["recursos"])
    with open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json"), "w") as fh:
        json.dump(cat, fh)


def ejecutar(tmp):
    return audit_visual.audit(root=tmp, escribir=True)


def chequeo(nombre, condicion):
    estado = "PASS" if condicion else "FAIL"
    print(f"  [{estado}] {nombre}")
    if not condicion:
        FALLOS.append(nombre)


def caso(nombre, defectos, codigos_esperados):
    """Aplica los defectos al árbol base y comprueba los códigos detectados."""
    tmp, _ = arbol_base()
    try:
        for d in defectos:
            d(tmp)
        rep = ejecutar(tmp)
        inc = rep["incidencias"]
        for codigo in codigos_esperados:
            chequeo(f"{nombre}: detecta {codigo}", codigo in inc)
        return rep
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# --------------------------------------------------------------------- defectos
def d_archivo_inexistente(tmp):
    os.remove(os.path.join(tmp, "assets/sprites/x/sprite-sheet.png"))


def d_dimension_incorrecta(tmp):
    cat = json.load(open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json")))
    cat["recursos"][0]["dimensions"] = "16x16"      # real: 32x16
    escribir_cat_correcto(tmp, cat)


def d_archivo_grande(tmp):
    png = os.path.join(tmp, "assets/sprites/x/sprite-sheet.png")
    ruido = Image.effect_noise((700, 700), 42).convert("RGBA")  # > 400 KB
    ruido.save(png, "PNG")


def d_id_duplicado(tmp):
    cat = json.load(open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json")))
    cat["recursos"][1]["id"] = "T-001"
    escribir_cat_correcto(tmp, cat)


def d_ruta_duplicada(tmp):
    cat = json.load(open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json")))
    cat["recursos"][1]["path"] = cat["recursos"][0]["path"]
    escribir_cat_correcto(tmp, cat)


def d_hash_duplicado(tmp):
    shutil.copy(os.path.join(tmp, "assets/sprites/x/sprite-sheet.png"),
                os.path.join(tmp, "assets/sprites/x/copia.png"))
    cat = json.load(open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json")))
    cat["recursos"].append({"id": "T-003", "name": "copia.png",
                            "path": "assets/sprites/x/copia.png",
                            "category": "sprites/npc", "formato": "PNG",
                            "estado": "IMPLEMENTATION_READY", "dimensions": "32x16"})
    cat["total_recursos"] = 3
    escribir_cat_correcto(tmp, cat)


def d_atlas_inconsistente(tmp):
    atl = os.path.join(tmp, "assets/sprites/x/atlas.json")
    d = json.load(open(atl))
    d["meta"]["size"] = {"w": 64, "h": 16}                # real 32x16
    d["frames"]["f1"] = {"frame": {"x": 0, "y": 0, "w": 40, "h": 16}}  # fuera de límites
    json.dump(d, open(atl, "w"))


def d_pixel_magenta(tmp):
    png = os.path.join(tmp, "assets/sprites/x/sprite-sheet.png")
    im = Image.open(png)
    im.putpixel((1, 1), (255, 0, 255, 255))               # magenta de paleta rota
    im.save(png, "PNG")


def d_alias_declarado(tmp):
    """favicon.svg = copia exacta del maestro SVG, con excepción declarada."""
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="16" '
           'viewBox="0 0 32 16"><rect x="4" y="4" width="9" height="9" '
           'fill="#ff0000"/></svg>')
    master = os.path.join(tmp, "assets/brand/master.svg")
    fav = os.path.join(tmp, "assets/brand/favicon.svg")
    with open(master, "w") as fh:
        fh.write(svg)
    with open(fav, "w") as fh:            # copia exacta del maestro
        fh.write(svg)
    cat = json.load(open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json")))
    cat["recursos"].append({"id": "T-005", "name": "master.svg",
                            "path": "assets/brand/master.svg",
                            "category": "brand/logo-master", "formato": "SVG",
                            "estado": "IMPLEMENTATION_READY",
                            "dimensions": "32x16 (viewBox)"})
    cat["recursos"].append({"id": "T-006", "name": "favicon.svg",
                            "path": "assets/brand/favicon.svg",
                            "category": "brand/logo-master", "formato": "SVG",
                            "estado": "IMPLEMENTATION_READY",
                            "dimensions": "32x16 (viewBox)"})
    cat["total_recursos"] = 4
    escribir_cat_correcto(tmp, cat)
    with open(os.path.join(tmp, "tools/art/audit_exceptions.json"), "w") as fh:
        json.dump({"aliases_de_contenido": [
            {"path": "assets/brand/favicon.svg",
             "duplicado_de": "assets/brand/master.svg",
             "razon": "alias intencional de prueba"}]}, fh)


def d_frames_incorrectos(tmp):
    """campos de frame del catálogo inconsistentes con el atlas/hoja
    (regresión de las discrepancias de lluvia del titular)."""
    cat = json.load(open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json")))
    cat["recursos"][0]["frame_dimensions"] = "16x16"   # atlas: frame 32x16
    cat["recursos"][0]["frame_count"] = 4                 # atlas: 1 frame; rejilla daría 2
    escribir_cat_correcto(tmp, cat)


def d_alias_desincronizado(tmp):
    d_alias_declarado(tmp)
    fav = os.path.join(tmp, "assets/brand/favicon.svg")
    with open(fav, "wb") as fh:
        fh.write(b"contenido distinto")   # ya NO es copia exacta del maestro


def d_json_duplicado(tmp):
    """Dos JSON idénticos en rutas diferentes: la detección de duplicados
    cubre TODOS los formatos (antes la rama .json no calculaba hash)."""
    shutil.copy(os.path.join(tmp, "assets/sprites/x/atlas.json"),
                os.path.join(tmp, "assets/sprites/x/atlas-copia.json"))
    cat = json.load(open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json")))
    cat["recursos"].append({"id": "T-004", "name": "atlas-copia.json",
                            "path": "assets/sprites/x/atlas-copia.json",
                            "category": "sprites/npc", "formato": "JSON",
                            "estado": "IMPLEMENTATION_READY"})
    escribir_cat_correcto(tmp, cat)


def d_hash_catalogo_falsificado(tmp):
    """Registro editado A MANO sin actualizar contenido_sha256: la nueva
    comprobación de integridad del catálogo debe detectarlo."""
    cat = json.load(open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json")))
    cat["recursos"][0]["notas"] = "editado a mano sin catalog_io.guardar"
    json.dump(cat, open(os.path.join(tmp, "assets/catalog/ASSET_CATALOG.json"), "w"))


# ----------------------------------------------------------------------- pruebas
def main():
    print("Pruebas de tools/art/audit_visual.py (v2)")
    print("— árbol de control sano —")
    tmp, _ = arbol_base()
    try:
        rep = ejecutar(tmp)
        chequeo("control sano: 0 incidencias", rep["resumen"]["incidencias_total"] == 0)
        data = json.load(open(os.path.join(tmp, "docs/art/QA_VISUAL_AUDIT_DATA.json")))
        texto = json.dumps(data)
        chequeo("salida sin rutas absolutas del agente", tmp not in texto and "/tmp" not in texto)
        chequeo("evidencia por archivo presente", "assets/sprites/x/sprite-sheet.png" in
                data["archivos"])
        ev = data["archivos"]["assets/sprites/x/sprite-sheet.png"]
        chequeo("evidencia con hash sha256", len(ev.get("sha256", "")) == 64)
        chequeo("evidencia con resultado PASS", ev.get("resultado") == "PASS")
        evj = data["archivos"]["assets/sprites/x/atlas.json"]
        chequeo("JSON registrado con sha256 en la evidencia",
                len(evj.get("sha256", "")) == 64)
        chequeo("JSON con comprobación de duplicados ejecutada ('ok')",
                evj["comprobaciones"]["duplicados"] == "ok")
        chequeo("integridad del catálogo verificada en el resumen",
                data["resumen"].get("contenido_sha256_verificado") is True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    print("— defectos exigidos por el titular —")
    caso("archivo inexistente", [d_archivo_inexistente], ["catalogo_ruta_rota"])
    caso("dimensión incorrecta", [d_dimension_incorrecta], ["dimension_declarada_incorrecta"])
    caso("archivo demasiado grande", [d_archivo_grande], ["archivo_sobrepasa_400kb"])
    caso("id duplicado", [d_id_duplicado], ["catalogo_id_duplicado"])
    caso("ruta duplicada", [d_ruta_duplicada], ["catalogo_ruta_duplicada"])
    caso("hash duplicado", [d_hash_duplicado], ["contenido_duplicado"])
    caso("atlas inconsistente", [d_atlas_inconsistente],
         ["atlas_meta_size_incorrecto", "atlas_frame_fuera"])
    caso("píxel magenta", [d_pixel_magenta], ["paleta_rota_magenta"])
    caso("frames del catálogo inconsistentes (regresión de lluvia)",
         [d_frames_incorrectos],
         ["catalogo_frame_dimensions_incorrecta", "catalogo_frame_count_incorrecto",
          "dimension_fisica_vs_frames"])

    print("— ampliación de la tercera revisión del titular —")
    caso("json duplicado (dos JSON idénticos en rutas distintas)",
         [d_json_duplicado], ["contenido_duplicado"])
    caso("hash del catálogo falsificado (edición manual sin guardar)",
         [d_hash_catalogo_falsificado], ["catalogo_contenido_sha256_incorrecto"])

    print("— 'na' honesto: lo no ejecutado no se marca 'ok' —")
    tmp, _ = arbol_base()
    try:
        d_archivo_inexistente(tmp)
        rep = ejecutar(tmp)
        ev = rep["archivos"]["assets/sprites/x/sprite-sheet.png"]
        chequeo("archivo ausente: 'duplicados' queda 'na' (no 'ok')",
                ev["comprobaciones"]["duplicados"] == "na")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    print("— alias declarado (excepción justificada) —")
    tmp, _ = arbol_base()
    try:
        d_alias_declarado(tmp)
        rep = ejecutar(tmp)
        chequeo("alias: 0 incidencias pese al contenido duplicado",
                rep["resumen"]["incidencias_total"] == 0)
        chequeo("alias: contenido_duplicado ausente",
                "contenido_duplicado" not in rep["incidencias"])
        chequeo("alias: excepción documentada en el informe",
                len(rep["excepciones_declaradas"]) == 1 and
                rep["excepciones_declaradas"][0]["hashes_coinciden"] is True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    caso("alias desincronizado se detecta", [d_alias_desincronizado],
         ["alias_desincronizado"])

    print()
    if FALLOS:
        print(f"RESULTADO: FAIL ({len(FALLOS)} pruebas fallidas)")
        for f in FALLOS:
            print("  -", f)
        sys.exit(1)
    print("RESULTADO: PASS — la auditoría detecta los 8 defectos exigidos, la "
          "ampliación de la tercera revisión (JSON duplicado, hash del catálogo "
          "falsificado, 'na' honesto) y el árbol de control sano pasa sin "
          "incidencias.")


if __name__ == "__main__":
    main()
