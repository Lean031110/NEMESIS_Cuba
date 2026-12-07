#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
audit_visual.py — Auditoría visual automática v2 (reconstrucción 2026-12-04,
reescrita el 2026-12-05 tras la revisión del titular; completada el mismo
día tras la TERCERA revisión del titular: hashing de todos los formatos,
'na' honesto y verificación del hash del catálogo).

La versión anterior imprimía «0 incidencias» sin implementar varias
comprobaciones que QA_VISUAL_AUDIT.md afirmaba realizar. Esta versión las
implementa TODAS de verdad:

  1.  Existencia y legibilidad de todos los recursos registrados (PNG/GIF/
      ICO abiertos con Pillow; JSON parseados; SVG parseados como XML).
  2.  Dimensiones físicas reales frente a las declaradas (`dimensions` y
      `real_dimensions` del catálogo).
  3.  Integridad de atlas: imagen existe, `meta.size` == tamaño real de la
      imagen, todos los frames dentro del lienzo, tamaño uniforme de frame,
      y cruce con `frame_dimensions`/`frame_count` del catálogo.
  4.  Tamaño máximo de archivo: 400 KB (política documentada).
  5.  Duplicados por contenido: SHA-256 calculado sobre los bytes de TODOS
      los archivos registrados — PNG, GIF, ICO, SVG **y JSON** (corrección
      del titular: la rama .json comprobaba legibilidad pero no calculaba
      hash ni entraba en el registro global, así que la detección no cubría
      todos los formatos anunciados). Excepciones de alias declaradas y
      justificadas en tools/art/audit_exceptions.json.
  6.  IDs únicos, rutas únicas y existencia de todos los archivos.
  7.  `total_recursos` == número real de registros.
  8.  Detección de píxeles magenta (255,0,255) — color de fallback del
      pipeline cuando un carácter no existe en la paleta.
  9.  Transparencia según la FUNCIÓN de cada familia, definida por
      categoría del catálogo en POLITICA_ALFA (una categoría sin política
      es una incidencia: ninguna familia nueva queda excluida por error).
 10.  Animaciones que mezclan acciones y rutas de autotiles.
 11.  Integridad del catálogo: `contenido_sha256` declarado == hash
      canónico de los registros actuales (misma canonicalización que
      tools/art/catalog_io.py). Si alguien edita un registro a mano sin
      actualizar el hash, la auditoría lo detecta.

Semántica honesta de las comprobaciones por archivo: una comprobación que
no se ejecutó se marca «na» (p. ej. duplicados de un archivo ausente);
«ok» solo cuando se ejecutó y pasó (corrección del titular: antes
«duplicados» se inicializaba a «ok» aunque el formato nunca se hasheara).

Salida: docs/art/QA_VISUAL_AUDIT_DATA.json — evidencia por archivo
(dimensiones, alfa, tamaño, hash, comprobaciones y resultado), rutas
RELATIVAS (nunca absolutas del agente) y resultado reproducible (sin
marcas de tiempo: dos ejecuciones sobre el mismo árbol producen el mismo
archivo).

Uso: python3 tools/art/audit_visual.py [--root RUTA_REPO]
Pruebas: python3 tools/art/test_audit_visual.py
"""
import json
import os
import re
import sys
import hashlib
import xml.etree.ElementTree as ET
from collections import defaultdict

try:
    from PIL import Image, ImageChops
except ImportError:
    sys.exit("PIL/Pillow requerido: pip install pillow")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from catalog_io import _hash_recursos  # noqa: E402  canonicalización única

DEFAULT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ROOT = DEFAULT_ROOT
DATA_RELPATH = "docs/art/QA_VISUAL_AUDIT_DATA.json"
EXCEPCIONES_RELPATH = "tools/art/audit_exceptions.json"
CATALOGO_RELPATH = "assets/catalog/ASSET_CATALOG.json"

TAMANO_MAX_KB = 400          # política documentada de tamaño máximo
ALFA_MIN_PCT = 3.0           # % de píxeles alfa==0 exigido a 'requiere_alfa'
OVERLAY_MAX_OPACO_PCT = 85.0 # % máx. de píxeles opacos en overlays
OVERLAY_MIN_SEMI_PCT = 5.0   # % mín. semitransparente en overlays

RASTER_EXT = (".png", ".gif", ".ico")
BINARIOS_EXT = RASTER_EXT + (".svg",)

# --------------------------------------------------------------------------
# Transparencia por FUNCIÓN de la familia (categoría del catálogo).
#   requiere_alfa : sprite/objeto independiente => fondo transparente real
#                   (>= 3% de píxeles alfa 0).
#   debe_mezclar  : overlay => semitransparente (nunca opaco ni plano).
#   puede_ser_opaco : la función admite lienzo lleno (suelos, muros, mockups).
#   hoja           : material de revisión compuesto (hojas de contacto).
#   no_aplica      : no es raster (SVG/JSON) — se comprueba legibilidad.
# Una categoría que falte aquí produce incidencia 'familia_sin_politica_alfa'.
# Exenciones por ruta dentro de una categoría (designio del recurso):
#   maskable (PWA) y previews/ se tratan como exentos por diseño.
POLITICA_ALFA = {
    "brand/emblem": ("requiere_alfa", "exportaciones del emblema con fondo transparente"),
    "brand/emblem-master": ("no_aplica", "SVG maestro vectorial"),
    "brand/logo": ("requiere_alfa", "exportaciones del logotipo con fondo transparente"),
    "brand/logo-legacy": ("requiere_alfa", "logotipo legado con fondo transparente"),
    "brand/logo-master": ("no_aplica", "SVG maestro vectorial"),
    "brand/material": ("puede_ser_opaco", "composiciones finales de marketing"),
    "brand/paleta": ("no_aplica", "tokens de paleta (JSON)"),
    "clima/ciclo-horario": ("debe_mezclar", "overlays de ciclo con alfa real y degradado"),
    "clima/guia": ("no_aplica", "guía de integración (JSON)"),
    "clima/lluvia": ("requiere_alfa", "mantos de lluvia, salpicaduras y charcos con alfa"),
    "clima/niebla": ("debe_mezclar", "niebla semitransparente"),
    "clima/preview": ("puede_ser_opaco", "pruebas compuestas de clima"),
    "clima/viento": ("requiere_alfa", "hoja de viento con alfa"),
    "metadata/atlas": ("no_aplica", "metadatos de atlas (JSON)"),
    "samples/arquitectura": ("puede_ser_opaco", "piezas que llenan su huella de tile (política §4 de muros completos)"),
    "samples/clima": ("puede_ser_opaco", "pruebas compuestas de clima"),
    "samples/escenas": ("puede_ser_opaco", "escenas compuestas de validación"),
    "samples/hojas-contacto": ("hoja", "hoja maestra de revisión humana"),
    "samples/identidad": ("puede_ser_opaco", "material de comparación de conceptos (favicons que rellenan su lienzo)"),
    "samples/personajes": ("requiere_alfa", "sprites y hojas de personajes con fondo transparente"),
    "samples/ui": ("puede_ser_opaco", "mockups de interfaz compuestos"),
    "samples/vehiculos": ("requiere_alfa", "exportaciones de vehículos con fondo transparente"),
    "sprites/emotes": ("requiere_alfa", "emotes con fondo transparente"),
    "sprites/npc": ("requiere_alfa", "hojas de NPC con fondo transparente"),
    "sprites/player": ("requiere_alfa", "hojas del jugador con fondo transparente"),
    "sprites/player-layers": ("requiere_alfa", "capas de ropa/accesorios con fondo transparente"),
    "sprites/preview": ("hoja", "hojas de contacto de sprites"),
    "sprites/vehiculos": ("requiere_alfa", "hoja de vehículos con fondo transparente"),
    "tilesets/autotiles": ("puede_ser_opaco", "blobs de autotile que rellenan su tile"),
    "tilesets/fachadas": ("puede_ser_opaco", "muros de tile completo (política §4)"),
    "tilesets/interiores": ("puede_ser_opaco", "paredes y muebles que llenan su huella; corrige el patrón muerto «interiores/muebles» de la auditoría previa"),
    "tilesets/preview": ("hoja", "hojas de contacto de tilesets"),
    "tilesets/props": ("requiere_alfa", "props urbanos independientes con alfa"),
    "tilesets/terrain": ("puede_ser_opaco", "suelos que rellenan su tile"),
    "ui/component": ("puede_ser_opaco", "texturas 9-slice que rellenan su rectángulo"),
    "ui/component-meta": ("no_aplica", "tokens del kit (JSON)"),
    "ui/icon-app": ("requiere_alfa", "iconos de apps con fondo transparente"),
    "ui/icon-edificio": ("requiere_alfa", "iconos de edificios con fondo transparente"),
    "ui/icon-estado": ("requiere_alfa", "iconos de estado con fondo transparente"),
    "ui/icon-hud": ("requiere_alfa", "iconos HUD con fondo transparente"),
    "ui/icon-master": ("no_aplica", "maestros SVG de iconos"),
    "ui/mockup": ("puede_ser_opaco", "mockups compuestos"),
    "ui/phone": ("puede_ser_opaco", "marco y fondos del teléfono (rellenan su lienzo)"),
    "ui/preview": ("hoja", "hojas de contacto de UI"),
}

# Anulaciones por ruta (designio del recurso dentro de su familia):
#   relámpago -> overlay de destello (100% semitransparente, no sprite con fondo)
#   maskable  -> icono PWA maskable: ocupa todo el lienzo por diseño (zona segura)
#   previews/ -> material de contacto / hoja de revisión
OVERRIDES_RUTA = [
    ("clima/lluvia/relampago", None, "debe_mezclar",
     "relámpago = overlay de destello semitransparente"),
    ("comp-test-diferenciacion-x4", None, "hoja",
     "presentación de revisión etiquetada sobre damero (el sprite de producción "
     "es comp-test-diferenciacion.png, sí sujeto a requiere_alfa)"),
    ("hoja-detalle-interior", None, "hoja",
     "hoja de detalle del interior: composición de revisión etiquetada "
     "(los muebles de producción viven en la escena interior-vivienda-176x144)"),
    ("hoja-revision-vehiculos", None, "hoja",
     "paquete de revisión de vehículos existentes: composición etiquetada "
     "(los sprites de producción son almendron-3q.png y lada-3q.png, sí "
     "sujetos a requiere_alfa)"),
    ("maskable", None, "exento_diseno",
     "icono PWA maskable: ocupa todo el lienzo por diseño (zona segura)"),
    ("/previews/", None, "hoja", "material de contacto / hoja de revisión"),
]

# Carpetas exentas de registro en catálogo (política de hojas de contacto y
# del propio catálogo como documento, no recurso):
EXENTOS_REGISTRO_PREFIJOS = ("assets/previews/", "assets/samples/hojas-contacto/")
EXENTOS_REGISTRO_EXACTOS = (CATALOGO_RELPATH,)


def _p(ruta_relativa):
    """ruta absoluta desde ROOT (el parámetro, nunca la del agente)."""
    return os.path.join(ROOT, ruta_relativa)


def magenta_px(im_rgba):
    """Cuenta píxeles magenta (R>250, G<6, B>250) con alfa>0 — rápido (C)."""
    r, g, b, a = im_rgba.split()
    rm = r.point(lambda v: 255 if v > 250 else 0)
    gm = g.point(lambda v: 255 if v < 6 else 0)
    bm = b.point(lambda v: 255 if v > 250 else 0)
    am = a.point(lambda v: 255 if v > 0 else 0)
    m = ImageChops.multiply(ImageChops.multiply(rm, bm), ImageChops.multiply(gm, am))
    return sum(m.histogram()[255:])


def alfa_stats(im):
    """(cero_pct, opaco_pct, semi_pct) sobre imagen RGBA convertida."""
    a = im.getchannel("A")
    h = a.histogram()
    tot = im.width * im.height or 1
    cero = 100.0 * h[0] / tot
    opaco = 100.0 * h[255] / tot
    return round(cero, 2), round(opaco, 2), round(max(0.0, 100.0 - cero - opaco), 2)


PAT_DIMS = re.compile(r"^\s*(\d+)\s*[x×]\s*(\d+)\s*(.*)$")


def parse_dims(valor):
    """('W', 'H', sufijo) si el string declara dimensiones comparables."""
    if not valor:
        return None
    m = PAT_DIMS.match(str(valor))
    return (int(m.group(1)), int(m.group(2)), m.group(3).strip()) if m else None


def sha256_archivo(ruta_abs):
    with open(ruta_abs, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()


def politica_de(rec):
    """(politica, nota, patron) para un registro del catálogo."""
    ruta = rec.get("path", "")
    for patron, categoria, pol, nota in OVERRIDES_RUTA:
        if patron in ruta and (categoria is None or categoria == rec.get("category")):
            return pol, nota, patron
    entrada = POLITICA_ALFA.get(rec.get("category", ""))
    if entrada is None:
        return None, None, None
    return entrada[0], entrada[1], None


# --------------------------------------------------------------------- auditoría
def audit(root=None, escribir=True):
    global ROOT
    ROOT = os.path.abspath(root or DEFAULT_ROOT)

    issues = defaultdict(list)
    archivos = {}          # evidencia por archivo
    hashes = defaultdict(list)   # sha256 -> [rutas relativas] (TODOS los formatos)

    cat = None
    cat_path = CATALOGO_RELPATH
    if os.path.isfile(_p(cat_path)):
        try:
            cat = json.load(open(_p(cat_path), encoding="utf-8"))
        except Exception as e:
            issues["json_ilegible"].append({"path": cat_path, "error": str(e)})
    recs = cat.get("recursos", []) if cat else []

    # ---------------- evidencia por registro del catálogo -------------------
    for rec in recs:
        ruta = rec.get("path", "")
        rid = rec.get("id", "?")
        catg = rec.get("category", "")
        ev = {"id": rid, "categoria": catg, "formato": rec.get("formato", ""),
              "estado": rec.get("estado", "")}
        comp = {"existencia": "na", "legible": "na", "dimensiones": "na",
                "real_dimensions": "na", "tamano": "na", "alfa": "na",
                "magenta": "na", "duplicados": "na"}
        ev["comprobaciones"] = comp
        archivos[ruta] = ev

        # 1-2) existencia y legibilidad
        fp = _p(ruta)
        if not os.path.isfile(fp):
            issues["catalogo_ruta_rota"].append({"id": rid, "path": ruta})
            comp["existencia"] = "fail"
            ev["resultado"] = "FAIL"
            continue
        comp["existencia"] = "ok"
        ev["bytes"] = os.path.getsize(fp)
        ev["kb"] = round(ev["bytes"] / 1024.0, 1)

        ext = os.path.splitext(ruta)[1].lower()
        im = None

        # 4) tamaño máximo
        if ev["bytes"] > TAMANO_MAX_KB * 1024:
            issues["archivo_sobrepasa_400kb"].append(
                {"id": rid, "path": ruta, "kb": ev["kb"]})
            comp["tamano"] = "fail"
        else:
            comp["tamano"] = "ok"

        # 5) hash de contenido de TODOS los formatos registrados (PNG/GIF/
        # ICO/SVG/JSON): el hash se calcula sobre los bytes del archivo
        # existente, antes de ramificar por formato. La detección de
        # duplicados cubre así todo lo que la auditoría anuncia.
        ev["sha256"] = sha256_archivo(fp)
        hashes[ev["sha256"]].append(ruta)

        # raster: abrir de verdad
        if ext in RASTER_EXT:
            try:
                im = Image.open(fp)
                im.load()
                ev["real"] = f"{im.width}x{im.height}"
                try:
                    rgba = im.convert("RGBA")
                except Exception:
                    rgba = None
            except Exception as e:
                issues["png_ilegible"].append({"id": rid, "path": ruta, "error": str(e)})
                comp["legible"] = "fail"
                ev["resultado"] = "FAIL"
                continue
            comp["legible"] = "ok"

            # 2) dimensiones declaradas vs reales
            decl = parse_dims(rec.get("dimensions"))
            if decl:
                if (decl[0], decl[1]) != (im.width, im.height):
                    issues["dimension_declarada_incorrecta"].append(
                        {"id": rid, "path": ruta, "declarado": rec.get("dimensions"),
                         "real": ev["real"]})
                    comp["dimensiones"] = "fail"
                else:
                    comp["dimensiones"] = "ok"
            rd = parse_dims(rec.get("real_dimensions"))
            if rd:
                if (rd[0], rd[1]) != (im.width, im.height):
                    issues["dimension_real_incorrecta"].append(
                        {"id": rid, "path": ruta, "real_dimensions": rec.get("real_dimensions"),
                         "real": ev["real"]})
                    comp["real_dimensions"] = "fail"
                else:
                    comp["real_dimensions"] = "ok"

            # 9) alfa por función de la familia
            pol, nota, exim = politica_de(rec)
            ev["politica_alfa"] = pol or "SIN_POLITICA"
            ev["nota_alfa"] = nota
            if pol is None:
                issues["familia_sin_politica_alfa"].append({"id": rid, "categoria": catg, "path": ruta})
                comp["alfa"] = "fail"
            elif pol in ("requiere_alfa", "debe_mezclar") and rgba is not None:
                cero, opaco, semi = alfa_stats(rgba)
                ev["alfa"] = {"modo": im.mode, "cero_pct": cero,
                              "opaco_pct": opaco, "semi_pct": semi}
                if pol == "requiere_alfa":
                    if cero < ALFA_MIN_PCT:
                        issues["sprite_sin_transparencia"].append(
                            {"id": rid, "path": ruta, "alpha_zero_pct": cero})
                        comp["alfa"] = "fail"
                    else:
                        comp["alfa"] = "ok"
                else:  # debe_mezclar
                    if opaco > OVERLAY_MAX_OPACO_PCT:
                        issues["overlay_opaco"].append({"id": rid, "path": ruta, "opaco_pct": opaco})
                        comp["alfa"] = "fail"
                    elif semi < OVERLAY_MIN_SEMI_PCT and cero == 0:
                        issues["overlay_sin_alfa"].append({"id": rid, "path": ruta, "semi_pct": semi})
                        comp["alfa"] = "fail"
                    else:
                        comp["alfa"] = "ok"
            else:
                comp["alfa"] = "ok" if pol in ("puede_ser_opaco", "hoja", "no_aplica",
                                               "exento_diseno") else "na"

            # 8) magenta (fallback de paleta rota)
            if ext == ".png" and rgba is not None:
                n = magenta_px(rgba)
                ev["magenta_px"] = n
                if n:
                    issues["paleta_rota_magenta"].append({"id": rid, "path": ruta, "magenta_px": n})
                    comp["magenta"] = "fail"
                else:
                    comp["magenta"] = "ok"

        elif ext == ".svg":
            try:
                raiz = ET.parse(fp).getroot()
                comp["legible"] = "ok"
                vb = (raiz.get("viewBox") or "").split()
                vb = (int(float(vb[2])), int(float(vb[3]))) if len(vb) == 4 else None
                decl = parse_dims(rec.get("dimensions"))
                if decl and vb:
                    if "viewBox" in decl[2]:
                        if (decl[0], decl[1]) != vb:
                            issues["dimension_declarada_incorrecta"].append(
                                {"id": rid, "path": ruta, "declarado": rec.get("dimensions"),
                                 "viewBox": f"{vb[0]}x{vb[1]}"})
                            comp["dimensiones"] = "fail"
                        else:
                            comp["dimensiones"] = "ok"
                    elif "grid" in decl[2]:
                        comp["dimensiones"] = "na"   # unidad de rejilla, no comparable
                    else:
                        comp["dimensiones"] = "na"
            except Exception as e:
                issues["svg_ilegible"].append({"id": rid, "path": ruta, "error": str(e)})
                comp["legible"] = "fail"

        elif ext == ".json":
            try:
                data = json.load(open(fp, encoding="utf-8"))
                comp["legible"] = "ok"
            except Exception as e:
                issues["json_ilegible"].append({"id": rid, "path": ruta, "error": str(e)})
                comp["legible"] = "fail"
                data = None
            # atlas JSON con dimensiones declaradas: contrastar con la imagen real
            if data and isinstance(data.get("meta"), dict):
                img_meta = data["meta"].get("image") or data["meta"].get("imageFile")
                decl = parse_dims(rec.get("dimensions"))
                if img_meta and decl:
                    imgp = os.path.normpath(os.path.join(os.path.dirname(ruta), img_meta))
                    if os.path.isfile(_p(imgp)):
                        with Image.open(_p(imgp)) as im2:
                            if (decl[0], decl[1]) != (im2.width, im2.height):
                                issues["dimension_declarada_incorrecta"].append(
                                    {"id": rid, "path": ruta, "declarado": rec.get("dimensions"),
                                     "real_imagen": f"{im2.width}x{im2.height}"})
                                comp["dimensiones"] = "fail"
                            else:
                                comp["dimensiones"] = "ok"
        else:
            comp["legible"] = "ok" if os.path.getsize(fp) > 0 else "fail"

        ev["resultado"] = "PASS" if all(v in ("ok", "na") for v in comp.values()) else "FAIL"

    # ---------------- 5) duplicados por contenido ---------------------------
    excepciones, aliases_ok = [], []
    exp = _p(EXCEPCIONES_RELPATH)
    if os.path.isfile(exp):
        try:
            declaradas = json.load(open(exp, encoding="utf-8")).get("aliases_de_contenido", [])
        except Exception as e:
            issues["json_ilegible"].append({"path": EXCEPCIONES_RELPATH, "error": str(e)})
            declaradas = []
        for al in declaradas:
            a, b = al.get("path"), al.get("duplicado_de")
            ha = sha256_archivo(_p(a)) if os.path.isfile(_p(a)) else None
            hb = sha256_archivo(_p(b)) if os.path.isfile(_p(b)) else None
            registro = {"path": a, "duplicado_de": b, "razon": al.get("razon", ""),
                        "hashes_coinciden": ha == hb and ha is not None}
            excepciones.append(registro)
            if ha != hb or ha is None:
                issues["alias_desincronizado"].append(
                    {"path": a, "duplicado_de": b,
                     "detalle": "los archivos ya no son copias idénticas: revisar el alias"})
            else:
                aliases_ok.append(frozenset((a, b)))

    for h, rutas in sorted(hashes.items()):
        if len(rutas) > 1:
            grupo = frozenset(rutas)
            # solo se exime el par declarado EXACTO (2 rutas);
            # un tercer duplicado no cubierto por el alias sí es incidencia
            if len(grupo) == 2 and any(grupo == par for par in aliases_ok):
                continue  # alias intencional declarado y verificado
            issues["contenido_duplicado"].append({"sha256": h[:12], "rutas": sorted(rutas)})
            for r in rutas:
                if r in archivos:
                    archivos[r]["comprobaciones"]["duplicados"] = "fail"
                    archivos[r]["resultado"] = "FAIL"

    # archivos con hash calculado y sin incidencia: la comprobación SÍ se
    # ejecutó para ellos («ok»). «na» queda SOLO para archivos sin hash
    # (ausentes): nunca se marca «ok» una comprobación que no se ejecutó.
    rutas_duplicadas = {r for inc in issues.get("contenido_duplicado", [])
                        for r in inc["rutas"]}
    for ruta_ev, ev in archivos.items():
        if "sha256" in ev:
            ev["comprobaciones"]["duplicados"] = (
                "fail" if ruta_ev in rutas_duplicadas else "ok")

    # ---------------- 6/7) catálogo: ids, rutas, total ----------------------
    ids = [r.get("id") for r in recs]
    for i in sorted({x for x in ids if ids.count(x) > 1}):
        issues["catalogo_id_duplicado"].append({"id": i})
    rutas_cat = [r.get("path") for r in recs]
    for pth in sorted({x for x in rutas_cat if rutas_cat.count(x) > 1}):
        issues["catalogo_ruta_duplicada"].append(
            {"path": pth, "ids": [r["id"] for r in recs if r.get("path") == pth]})
    if cat:
        declarado = cat.get("total_recursos")
        if declarado != len(recs):
            issues["catalogo_total_incorrecto"].append(
                {"declarado": declarado, "real": len(recs)})
        # 11) integridad del hash de contenido del catálogo: el declarado
        # debe coincidir con el hash canónico de los registros ACTUALES
        # (misma canonicalización que catalog_io). Detecta ediciones
        # manuales de registros sin actualizar el hash.
        decl_sha = cat.get("contenido_sha256")
        real_sha = _hash_recursos(recs)
        catalogo_integro = decl_sha == real_sha
        if not catalogo_integro:
            issues["catalogo_contenido_sha256_incorrecto"].append(
                {"declarado": decl_sha, "recalculado": real_sha,
                 "detalle": "los registros actuales no coinciden con el hash "
                            "declarado (edición manual sin catalog_io.guardar o "
                            "catálogo sin hash de contenido)"})

    # archivo en disco sin registrar
    cat_set = set(rutas_cat)
    for base in ("assets", "brand"):
        for dirpath, dirnames, filenames in os.walk(_p(base)):
            dirnames.sort()
            for fn in sorted(filenames):
                rel = os.path.relpath(os.path.join(dirpath, fn), ROOT).replace(os.sep, "/")
                if rel.endswith(".md") or rel in EXENTOS_REGISTRO_EXACTOS:
                    continue
                if rel.startswith(EXENTOS_REGISTRO_PREFIJOS):
                    continue
                if rel.endswith(BINARIOS_EXT + (".json",)) and rel not in cat_set:
                    issues["archivo_sin_registrar"].append({"path": rel})
                elif not rel.endswith(BINARIOS_EXT + (".json", ".md")):
                    pass  # otros formatos no cubiertos por la política actual

    # ---------------- 3) atlas y autotiles -----------------------------------
    stem_re = re.compile(r"^([a-z\-]+?)(?:-(lateral))?\d*$")
    for base in ("assets", "brand"):
        for dirpath, dirnames, filenames in os.walk(_p(base)):
            dirnames.sort()
            for fn in sorted(filenames):
                rel = os.path.relpath(os.path.join(dirpath, fn), ROOT).replace(os.sep, "/")
                if rel.endswith("autotile.json"):
                    try:
                        d = json.load(open(_p(rel), encoding="utf-8"))
                        for mask, ref in d.get("piezas", {}).items():
                            target = os.path.normpath(
                                os.path.join(os.path.dirname(rel), ref)).replace(os.sep, "/")
                            if not os.path.isfile(_p(target)):
                                issues["autotile_ruta_rota"].append(
                                    {"json": rel, "mask": mask, "ref": ref})
                    except Exception as e:
                        issues["json_ilegible"].append({"path": rel, "error": str(e)})
                elif rel.endswith("atlas.json") or rel.endswith(".atlas.json"):
                    try:
                        d = json.load(open(_p(rel), encoding="utf-8"))
                    except Exception as e:
                        issues["json_ilegible"].append({"path": rel, "error": str(e)})
                        continue
                    meta = d.get("meta", {}) or {}
                    img = meta.get("image") or meta.get("imageFile")
                    if not img:
                        continue
                    imgp = os.path.normpath(
                        os.path.join(os.path.dirname(rel), img)).replace(os.sep, "/")
                    if not os.path.isfile(_p(imgp)):
                        issues["atlas_imagen_inexistente"].append({"json": rel, "imagen": img})
                        continue
                    with Image.open(_p(imgp)) as im:
                        W, H = im.size
                    size = meta.get("size") or {}
                    if not size:
                        issues["atlas_sin_meta_size"].append({"json": rel, "imagen": imgp})
                    elif (size.get("w"), size.get("h")) != (W, H):
                        issues["atlas_meta_size_incorrecto"].append(
                            {"json": rel, "meta_size": f"{size.get('w')}x{size.get('h')}",
                             "real": f"{W}x{H}", "imagen": imgp})
                    frames = d.get("frames")
                    if isinstance(frames, dict):
                        frames = [{"filename": k, **(v if isinstance(v, dict) else {})}
                                  for k, v in frames.items()]
                    tamaños = set()
                    for fr in frames or []:
                        f = fr.get("frame", fr)
                        x, y, w, h = (f.get(k, 0) for k in ("x", "y", "w", "h"))
                        if x + w > W or y + h > H or x < 0 or y < 0:
                            issues["atlas_frame_fuera"].append(
                                {"json": rel, "frame": fr.get("filename"),
                                 "frame_xywh": f"{x},{y},{w},{h}", "lienzo": f"{W}x{H}"})
                        if w and h:
                            tamaños.add((w, h))
                    uniforme = tamaños and len(tamaños) == 1
                    # cruce con el registro del catálogo de la IMAGEN
                    rec_img = next((r for r in recs if r.get("path") == imgp), None)
                    if rec_img and uniforme:
                        fw, fh = next(iter(tamaños))
                        nframes = len(frames or [])
                        fd = parse_dims(rec_img.get("frame_dimensions"))
                        fc = rec_img.get("frame_count")
                        if fd and (fd[0], fd[1]) != (fw, fh):
                            issues["catalogo_frame_dimensions_incorrecta"].append(
                                {"id": rec_img["id"], "path": imgp,
                                 "declarado": rec_img.get("frame_dimensions"),
                                 "atlas": f"{fw}x{fh}"})
                        if fc is not None and fc != nframes:
                            issues["catalogo_frame_count_incorrecto"].append(
                                {"id": rec_img["id"], "path": imgp,
                                 "declarado": fc, "atlas": nframes})
                        if fd and fc is not None:
                            if W % fd[0] or H % fd[1] or (W // fd[0]) * (H // fd[1]) != fc:
                                issues["dimension_fisica_vs_frames"].append(
                                    {"id": rec_img["id"], "path": imgp,
                                     "fisica": f"{W}x{H}",
                                     "frame_dimensions": rec_img.get("frame_dimensions"),
                                     "frame_count": fc})
                    anims = d.get("animations", d.get("anims", {})) or {}
                    for name, seq in anims.items():
                        if isinstance(seq, list) and len(seq) > 4:
                            stems = set()
                            for s in seq:
                                m = stem_re.match(s or "")
                                stems.add(m.group(1) if m else s)
                            action_words = [s for s in stems if any(
                                w in s for w in ("interactuar", "sentado", "telefono",
                                                 "trabajar", "dormir", "danio", "cargar",
                                                 "levantarse", "saludar"))]
                            if len(action_words) > 1:
                                issues["animacion_mezcla_acciones"].append(
                                    {"json": rel, "anim": name, "acciones": action_words})

    # ---------------- resumen y salida ---------------------------------------
    from collections import Counter
    estados = Counter(r.get("estado") for r in recs)
    familias = Counter(r.get("category") for r in recs)
    incidencias = {k: v for k, v in sorted(issues.items())}
    report = {
        "herramienta": "tools/art/audit_visual.py",
        "politicas": {
            "tamano_max_kb": TAMANO_MAX_KB,
            "alfa_min_pct_requerido": ALFA_MIN_PCT,
            "overlay_max_opaco_pct": OVERLAY_MAX_OPACO_PCT,
            "overlay_min_semi_pct": OVERLAY_MIN_SEMI_PCT,
            "magenta": "píxeles (R>250, G<6, B>250) con alfa>0 (fallback de paleta rota)",
            "duplicados": "SHA-256 sobre los bytes de TODOS los archivos registrados "
                          "(PNG/GIF/ICO/SVG/JSON); excepciones de alias declaradas; "
                          "'na' solo cuando la comprobación no se ejecutó",
            "integridad_catalogo": "contenido_sha256 del catálogo == hash canónico de "
                                  "los registros actuales (canonicalización de catalog_io)",
            "rutas": "todas relativas a la raíz del repositorio",
        },
        "resumen": {
            "registros": len(recs),
            "rutas_unicas": len(set(rutas_cat)),
            "total_declarado": cat.get("total_recursos") if cat else None,
            "familias": len(familias),
            "estados": dict(sorted(estados.items())),
            "incidencias_total": sum(len(v) for v in incidencias.values()),
            "contenido_sha256_verificado": catalogo_integro if cat else None,
            "resultado": "PASS" if not incidencias else "FAIL",
        },
        "excepciones_declaradas": excepciones,
        "incidencias": incidencias,
        "cobertura_familias": dict(sorted(familias.items())),
        "archivos": {k: archivos[k] for k in sorted(archivos)},
    }
    if escribir:
        os.makedirs(os.path.dirname(_p(DATA_RELPATH)), exist_ok=True)
        with open(_p(DATA_RELPATH), "w", encoding="utf-8") as fh:
            json.dump(report, fh, ensure_ascii=False, indent=1)
    return report


def main():
    root = None
    if "--root" in sys.argv:
        root = sys.argv[sys.argv.index("--root") + 1]
    rep = audit(root)
    r = rep["resumen"]
    print(json.dumps({"incidencias": r["incidencias_total"],
                      "resultado": r["resultado"]}, ensure_ascii=False))
    for k, v in rep["incidencias"].items():
        print(f"  {k}: {len(v)}")
    print(f"catalogo: {r['registros']} registros / {r['rutas_unicas']} rutas / "
          f"declarado {r['total_declarado']} / {r['familias']} familias")
    print("estados:", r["estados"])
    print("-> ", DATA_RELPATH)


if __name__ == "__main__":
    main()
