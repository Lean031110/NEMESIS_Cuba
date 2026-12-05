#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
catalog_io.py — Punto ÚNICO de lectura y escritura del catálogo de recursos
(`assets/catalog/ASSET_CATALOG.json`).

Por qué existe (corrección de la revisión del titular, 2026-12-05):
los generadores escribían el catálogo por separado y sobrescribían la
versión global con valores fijos (p. ej. gen_emblema_exports.py degradaba
«2026-12-06.2» a «2026-12-06.1»), de modo que el resultado dependía del
orden de ejecución. Aquí se centraliza:

  * `version` = versión del INVENTARIO, derivada del CONTENIDO:
    solo cambia cuando los registros cambian de verdad (hash sha256 de
    `recursos`). Si el contenido no cambia, no se reescribe el archivo y
    la versión no se toca. El orden de ejecución de los generadores deja
    de importar.
  * `esquema_version` = versión del ESQUEMA de registro (campos), separada
    de la del inventario.

Convención de fecha: America/Havana (zona horaria del titular). Los
documentos y versiones jamás se fechan en el futuro respecto a La Habana.
"""
import hashlib
import json
import os
from datetime import datetime

try:
    from zoneinfo import ZoneInfo
    _TZ = ZoneInfo("America/Havana")
except Exception:  # pragma: no cover - entorno sin tzdata
    _TZ = None

CATALOG_RELPATH = "assets/catalog/ASSET_CATALOG.json"


def ruta(root=None):
    root = root or raiz_repo()
    return os.path.join(root, CATALOG_RELPATH)


def raiz_repo():
    return os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def hoy_habana():
    """Fecha ISO (YYYY-MM-DD) en America/Havana; nunca futura respecto a La Habana."""
    return (datetime.now(_TZ) if _TZ else datetime.utcnow()).strftime("%Y-%m-%d")


def _hash_recursos(recursos):
    canon = json.dumps(recursos, ensure_ascii=False, sort_keys=True,
                       separators=(",", ":"))
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()


def bump_version(version_previa, hoy):
    """'2026-12-05.3' -> '2026-12-05.4' (mismo día) o '2026-12-05.1' (nuevo día)."""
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


def guardar(cat, root=None):
    """Escribe el catálogo SOLO si el contenido cambió.

    - recalcula `total_recursos` y comprueba ids/rutas únicos;
    - ordena por (category, id) para salida determinista;
    - deriva la versión del inventario del hash de contenido;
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
    if cat.get("contenido_sha256") == h:
        # contenido idéntico: no tocar versión ni reescribir el archivo
        return False, cat.get("version")

    hoy = hoy_habana()
    cat["version"] = bump_version(cat.get("version"), hoy)
    cat["contenido_sha256"] = h
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(cat, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    return True, cat["version"]


if __name__ == "__main__":
    cat = cargar()
    cambio, version = guardar(cat)
    print(f"catálogo: {cat['total_recursos']} recursos · versión {version} · "
          f"{'escrito' if cambio else 'sin cambios (contenido idéntico)'}")
