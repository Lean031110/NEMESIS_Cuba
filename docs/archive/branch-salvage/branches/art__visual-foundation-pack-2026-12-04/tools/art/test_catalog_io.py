#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
test_catalog_io.py — Pruebas automatizadas de `tools/art/catalog_io.py`
(exigencia de la tercera revisión del titular, 2026-12-05).

Cinco pruebas exigidas:

 1. Si `total_recursos` está mal en disco, `guardar()` lo corrige también
    en disco (la corrección no se descarta por coincidir el hash).
 2. Si cambia `esquema_version` (o `significado_estados`) sin cambiar los
    recursos, el cambio se guarda SIN incrementar la revisión.
 3. Si cambian los recursos, se actualizan `contenido_sha256` y la
    revisión del inventario.
 4. Si nada cambia, la segunda ejecución no produce escrituras ni
    diferencias (bytes y mtime intactos).
 5. La versión y la integridad del catálogo no dependen del orden de
    ejecución de los generadores.

Adicionales:

 6. `hoy_habana()` falla explícitamente (nunca se degrada en silencio) si
    zoneinfo/tzdata no está disponible; con zoneinfo devuelve una fecha
    ISO válida y nunca futura respecto a La Habana.
 7. La terminología queda documentada: la versión es una REVISIÓN FECHADA
    que se incrementa cuando cambia el inventario; el hash es el DETECTOR,
    no la versión.

Uso: python3 tools/art/test_catalog_io.py   (exit 0 = todo PASS)
"""
import json
import os
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import catalog_io  # noqa: E402

FALLOS = []
CATALOGO_RELPATH = catalog_io.CATALOG_RELPATH
V0 = "2026-12-05.1"          # revisión de partida (fija: fecha histórica del árbol de prueba)


def chequeo(nombre, condicion):
    estado = "PASS" if condicion else "FAIL"
    print(f"  [{estado}] {nombre}")
    if not condicion:
        FALLOS.append(nombre)


def recurso(rid, nombre):
    return {"id": rid, "name": nombre, "path": f"assets/x/{nombre}",
            "category": "sprites/npc", "formato": "PNG",
            "estado": "REVIEW_REQUIRED"}


def arbol(recursos=None):
    """Árbol temporal con catálogo mínimo BIEN escrito (hash correcto,
    formato exacto de catalog_io._serializar)."""
    tmp = tempfile.mkdtemp(prefix="qa_cat_")
    os.makedirs(os.path.join(tmp, "assets/catalog"))
    cat = {
        "version": V0, "esquema_version": "2", "rama": "test",
        "total_recursos": len(recursos or []),
        "significado_estados": {"REVIEW_REQUIRED": "pendiente del titular"},
        "contenido_sha256": catalog_io._hash_recursos(recursos or []),
        "recursos": list(recursos or []),
    }
    with open(os.path.join(tmp, CATALOGO_RELPATH), "w", encoding="utf-8") as fh:
        fh.write(catalog_io._serializar(cat))
    return tmp, cat


def ruta_cat(tmp):
    return os.path.join(tmp, CATALOGO_RELPATH)


def en_disco(tmp):
    with open(ruta_cat(tmp), encoding="utf-8") as fh:
        return json.load(fh)


# ---------------------------------------------------------------- prueba 1
def prueba_total_incorrecto():
    print("— 1. total_recursos incorrecto se corrige en disco —")
    tmp, _ = arbol([recurso("R-001", "a.png")])
    try:
        # estado malo en disco: total 99, recursos intactos, mismo formato
        cat = catalog_io.cargar(root=tmp)
        cat["total_recursos"] = 99
        with open(ruta_cat(tmp), "w", encoding="utf-8") as fh:
            fh.write(catalog_io._serializar(cat))
        cat2 = catalog_io.cargar(root=tmp)
        cambio, version = catalog_io.guardar(cat2, root=tmp)
        disco = en_disco(tmp)
        chequeo("1a. total_recursos corregido en disco", disco["total_recursos"] == 1)
        chequeo("1b. se escribió el archivo (cambio=True)", cambio is True)
        chequeo("1c. revisión NO incrementada (recursos sin cambios)", version == V0)
        chequeo("1d. integridad intacta tras la corrección",
                disco["contenido_sha256"] == catalog_io._hash_recursos(disco["recursos"]))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ---------------------------------------------------------------- prueba 2
def prueba_esquema_version():
    print("— 2. cambio de esquema_version sin tocar recursos —")
    tmp, _ = arbol([recurso("R-001", "a.png")])
    try:
        cat = catalog_io.cargar(root=tmp)
        cat["esquema_version"] = "3"
        cambio, version = catalog_io.guardar(cat, root=tmp)
        disco = en_disco(tmp)
        chequeo("2a. esquema_version persistido en disco", disco["esquema_version"] == "3")
        chequeo("2b. revisión del inventario SIN incremento", version == V0)
        cat = catalog_io.cargar(root=tmp)
        cat["significado_estados"]["APPROVED"] = "solo lo otorga el titular"
        cambio2, version2 = catalog_io.guardar(cat, root=tmp)
        disco = en_disco(tmp)
        chequeo("2c. significado_estados persistido en disco",
                disco["significado_estados"].get("APPROVED") == "solo lo otorga el titular")
        chequeo("2d. revisión sigue SIN incremento", version2 == V0)
        chequeo("2e. hash de recursos intacto (esquema no es inventario)",
                disco["contenido_sha256"] == catalog_io._hash_recursos(disco["recursos"]))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ---------------------------------------------------------------- prueba 3
def prueba_recursos_cambian():
    print("— 3. cambio de recursos: hash y revisión se actualizan —")
    tmp, _ = arbol([recurso("R-001", "a.png")])
    try:
        cat = catalog_io.cargar(root=tmp)
        cat["recursos"].append(recurso("R-002", "b.png"))
        cambio, version = catalog_io.guardar(cat, root=tmp)
        disco = en_disco(tmp)
        chequeo("3a. contenido_sha256 actualizado al nuevo contenido",
                disco["contenido_sha256"] == catalog_io._hash_recursos(disco["recursos"]))
        chequeo("3b. revisión del inventario incrementada", version != V0)
        chequeo("3c. cambio reportado", cambio is True)
        chequeo("3d. total_recursos recalculado", disco["total_recursos"] == 2)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ---------------------------------------------------------------- prueba 4
def prueba_idempotencia():
    print("— 4. nada cambia: sin escrituras ni diferencias —")
    tmp, _ = arbol([recurso("R-001", "a.png"), recurso("R-002", "b.png")])
    try:
        with open(ruta_cat(tmp), "rb") as fh:
            antes = fh.read()
        mtime_antes = os.stat(ruta_cat(tmp)).st_mtime_ns
        cat = catalog_io.cargar(root=tmp)
        cambio, version = catalog_io.guardar(cat, root=tmp)
        with open(ruta_cat(tmp), "rb") as fh:
            despues = fh.read()
        mtime_despues = os.stat(ruta_cat(tmp)).st_mtime_ns
        chequeo("4a. guardar reporta cambio=False", cambio is False)
        chequeo("4b. contenido del archivo byte a byte idéntico", antes == despues)
        chequeo("4c. sin escritura real (mtime intacto)", mtime_antes == mtime_despues)
        chequeo("4d. revisión intacta", version == V0)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ---------------------------------------------------------------- prueba 5
def prueba_orden_generadores():
    print("— 5. independencia del orden de los generadores —")

    def generador_A(tmp):
        cat = catalog_io.cargar(root=tmp)
        if not any(r["id"] == "R-A" for r in cat["recursos"]):
            cat["recursos"].append(recurso("R-A", "a.png"))
            catalog_io.guardar(cat, root=tmp)

    def generador_B(tmp):
        cat = catalog_io.cargar(root=tmp)
        if not any(r["id"] == "R-B" for r in cat["recursos"]):
            cat["recursos"].append(recurso("R-B", "b.png"))
            catalog_io.guardar(cat, root=tmp)

    tmpA, _ = arbol([])
    tmpB, _ = arbol([])
    try:
        generador_A(tmpA); generador_B(tmpA)      # orden A -> B
        generador_B(tmpB); generador_A(tmpB)      # orden B -> A
        with open(ruta_cat(tmpA), "rb") as fh:
            finalA = fh.read()
        with open(ruta_cat(tmpB), "rb") as fh:
            finalB = fh.read()
        dA, dB = json.loads(finalA), json.loads(finalB)
        hA = catalog_io._hash_recursos(dA["recursos"])
        chequeo("5a. catálogo final idéntico en ambos órdenes", finalA == finalB)
        chequeo("5b. integridad: hash declarado == canónico", dA["contenido_sha256"] == hA)
        chequeo("5c. misma revisión final en ambos órdenes", dA["version"] == dB["version"])
        # y una re-ejecución completa no cambia nada:
        generador_A(tmpA); generador_B(tmpA)
        with open(ruta_cat(tmpA), "rb") as fh:
            reejecutado = fh.read()
        chequeo("5d. re-ejecución idempotente", reejecutado == finalA)
    finally:
        shutil.rmtree(tmpA, ignore_errors=True)
        shutil.rmtree(tmpB, ignore_errors=True)


# ---------------------------------------------------------------- prueba 6
def prueba_hoy_habana():
    print("— 6. hoy_habana: fallo explícito sin zoneinfo (nunca silencio) —")
    original = catalog_io._TZ
    catalog_io._TZ = None
    try:
        fallo, mensaje = False, ""
        try:
            catalog_io.hoy_habana()
        except RuntimeError as e:
            fallo, mensaje = True, str(e)
        chequeo("6a. sin zoneinfo, hoy_habana lanza RuntimeError", fallo)
        chequeo("6b. el mensaje explica la causa y el remedio",
                fallo and "America/Havana" in mensaje and "tzdata" in mensaje)
    finally:
        catalog_io._TZ = original
    if catalog_io._TZ is not None:
        d = catalog_io.hoy_habana()
        import datetime as _dt
        ahora = _dt.datetime.now(catalog_io._TZ).strftime("%Y-%m-%d")
        chequeo("6c. con zoneinfo, fecha ISO válida", len(d) == 10 and d[4] == "-" and d[7] == "-")
        chequeo("6d. nunca futura respecto a La Habana", d <= ahora)


# ---------------------------------------------------------------- prueba 7
def prueba_terminologia():
    print("— 7. terminología documentada (revisión fechada vs. hash detector) —")
    doc = catalog_io.__doc__ or ""
    chequeo("7a. la versión se documenta como REVISIÓN FECHADA",
            "REVISIÓN FECHADA" in doc)
    chequeo("7b. el hash se documenta como DETECTOR (no como la versión)",
            "DETECTOR" in doc and "NO es un hash" in doc)
    chequeo("7c. el fallback de fecha se documenta sin degradar a UTC",
            "FALLA EXPLÍCITAMENTE" in doc and "datetime.utcnow" in doc)


def main():
    print("Pruebas de tools/art/catalog_io.py (revisión fechada + metadatos)")
    prueba_total_incorrecto()
    prueba_esquema_version()
    prueba_recursos_cambian()
    prueba_idempotencia()
    prueba_orden_generadores()
    prueba_hoy_habana()
    prueba_terminologia()
    print()
    if FALLOS:
        print(f"RESULTADO: FAIL ({len(FALLOS)} pruebas fallidas)")
        for f in FALLOS:
            print("  -", f)
        sys.exit(1)
    print("RESULTADO: PASS — las 5 pruebas exigidas más fecha honesta y "
          "terminología documentada, todas en verde.")


if __name__ == "__main__":
    main()
