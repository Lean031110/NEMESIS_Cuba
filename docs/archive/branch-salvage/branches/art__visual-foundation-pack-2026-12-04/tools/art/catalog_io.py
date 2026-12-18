#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
catalog_io.py — Punto ÚNICO de lectura y escritura del catálogo de recursos
(`assets/catalog/ASSET_CATALOG.json`).

Por qué existe (corrección de la revisión del titular, 2026-12-05):
los generadores escribían el catálogo por separado y sobrescribían la
versión global con valores fijos (p. ej. gen_emblema_exports.py degradaba
«2026-12-06.2» a «2026-12-06.1»), de modo que el resultado dependía del
orden de ejecución. Aquí se centraliza la escritura.

Terminología honesta (corrección de la TERCERA revisión del titular,
2026-12-05): la versión «2026-12-05.3» NO es un hash del contenido.
Es una REVISIÓN FECHADA del inventario: la fecha es la de America/Havana
del día del cambio y el sufijo es un contador por día que se incrementa
cada vez que el inventario cambia. `contenido_sha256` SÍ es un hash
(sha256 de los registros canonicalizados) y actúa como DETECTOR de
cambios: si el hash recalculado difiere del declarado, el inventario
cambió y se incrementa la revisión. El hash no sustituye a la revisión:
la revisión cuenta los cambios, el hash los detecta.

Reglas de escritura de `guardar()` (corrección de la tercera revisión:
antes, el retorno anticipado «hash igual → no escribir» descartaba
cambios de metadatos que no afectan al inventario):

  * recalcula `total_recursos` y lo corrige SIEMPRE en disco, aunque los
    registros no cambien (un total erróneo en disco se arregla);
  * si los registros cambian → actualiza `contenido_sha256` e incrementa
    la revisión `version`;
  * si SOLO cambian metadatos (total, esquema_version, significado_estados,
    reglas generales...) → escribe el archivo SIN incrementar la revisión;
  * si nada cambia (la serialización es idéntica al archivo en disco) →
    no escribe nada (ni reescribe el archivo).
La decisión de escribir compara el texto serializado COMPLETO, no solo el
hash de los recursos: ningún cambio de metadatos queda descartado.

`esquema_version` = versión del ESQUEMA de registro (campos), separada de
la revisión del inventario; cambiarla no incrementa la revisión.

Convención de fecha: America/Havana (zona horaria del titular). Los
documentos y versiones jamás se fechan en el futuro respecto a La Habana.
`hoy_habana()` FALLA EXPLÍCITAMENTE si zoneinfo/tzdata no está disponible
(mensaje claro con la causa y el remedio); NUNCA se degrada en silencio a
UTC, que podría fechar un día equivocado (corrección de la tercera
revisión: el fallback a `datetime.utcnow()` era una fecha de La Habana
falsa).
"""
import hashlib
import json
import os
from datetime import datetime

try:
    from zoneinfo import ZoneInfo
    _TZ = ZoneInfo("America/Havana")
    _TZ_ERROR = None
except Exception as e:  # pragma: no cover - entorno sin tzdata
    _TZ = None
    _TZ_ERROR = e

CATALOG_RELPATH = "assets/catalog/ASSET_CATALOG.json"


def ruta(root=None):
    root = root or raiz_repo()
    return os.path.join(root, CATALOG_RELPATH)


def raiz_repo():
    return os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def hoy_habana():
    """Fecha ISO (YYYY-MM-DD) en America/Havana; nunca futura respecto a La Habana.

    Sin zoneinfo/tzdata falla explícitamente con un mensaje claro: UTC no
    garantiza la fecha de La Habana y un fallback silencioso podría fechar
    un día que allí aún no ha llegado (o quedó atrás)."""
    if _TZ is None:
        raise RuntimeError(
            "zoneinfo 'America/Havana' no disponible (%s). No puedo garantizar "
            "la fecha de La Habana, así que no voy a inventarla: instala "
            "tzdata/zoneinfo (paquete del sistema o 'pip install tzdata') y "
            "vuelve a ejecutar." % _TZ_ERROR)
    return datetime.now(_TZ).strftime("%Y-%m-%d")


def _hash_recursos(recursos):
    canon = json.dumps(recursos, ensure_ascii=False, sort_keys=True,
                       separators=(",", ":"))
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()


def bump_version(version_previa, hoy):
    """'2026-12-05.3' -> '2026-12-05.4' (mismo día) o '2026-12-05.1' (nuevo día).

    Revisión fechada del inventario: el sufijo cuenta los cambios del día."""
    if version_previa and version_previa.startswith(hoy + "."):
        try:
            n = int(version_previa.rsplit(".", 1)[1])
            return f"{hoy}.{n + 1}"
        except ValueError:
            pass
    return f"{hoy}.1"


def cargar(root=None):
    with open(ruta(root), encoding="utf-8") as fh:
        return json.load(fh)


def _serializar(cat):
    """Texto canónico del archivo de catálogo (formato de escritura único)."""
    return json.dumps(cat, ensure_ascii=False, indent=1) + "\n"


def guardar(cat, root=None):
    """Escribe el catálogo si ALGO cambia (inventario o metadatos).

    - recalcula `total_recursos` y comprueba ids/rutas únicos;
    - ordena por (category, id) para salida determinista;
    - si el hash de los registros difiere del declarado: actualiza
      `contenido_sha256` e incrementa la revisión `version` (derivada del
      contenido: ningún generador la fija a mano);
    - si solo cambian metadatos: escribe SIN incrementar la revisión;
    - si la serialización resulta idéntica al archivo en disco: no escribe;
    - devuelve (cambio: bool, version).
    """
    path = ruta(root)
    recursos = cat["recursos"]
    ids = [r.get("id") for r in recursos]
    rutas = [r.get("path") for r in recursos]
    if len(set(ids)) != len(ids):
        raise ValueError("ids duplicados en el catálogo: %s" %
                         sorted({i for i in ids if ids.count(i) > 1}))
    if len(set(rutas)) != len(rutas):
        raise ValueError("rutas duplicadas en el catálogo: %s" %
                         sorted({p for p in rutas if rutas.count(p) > 1}))
    recursos.sort(key=lambda r: (r.get("category", ""), r.get("id", "")))
    cat["total_recursos"] = len(recursos)

    h = _hash_recursos(recursos)
    if cat.get("contenido_sha256") != h:
        # el inventario cambió de verdad (o el hash declarado era erróneo):
        # actualizar el hash e incrementar la revisión fechada
        cat["contenido_sha256"] = h
        cat["version"] = bump_version(cat.get("version"), hoy_habana())

    texto = _serializar(cat)
    try:
        with open(path, encoding="utf-8") as fh:
            texto_actual = fh.read()
    except OSError:
        texto_actual = None
    if texto == texto_actual:
        # nada que escribir: archivo en disco ya es exactamente el resultado
        return False, cat.get("version")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(texto)
    return True, cat.get("version")


if __name__ == "__main__":
    cat = cargar()
    cambio, version = guardar(cat)
    print(f"catálogo: {cat['total_recursos']} recursos · versión {version} · "
          f"{'escrito' if cambio else 'sin cambios (contenido idéntico)'}")
