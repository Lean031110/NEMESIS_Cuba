#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
migrar_catalogo_v2.py — Migración del catálogo al esquema v2 (pasada
correctiva ordenada por el titular el 2026-12-05).

QUÉ CAMBIA (y por qué, con la investigación detrás):

1) Dimensiones de las hojas de lluvia (las 3 discrepancias del titular).
   Investigación del generador `tools/art/gen_muestra_clima.py`:
     - `lluvia()` construye hojas de 4 frames de 360×640 (cada frame es un
       tileSprite que cubre la pantalla completa 360×640) => archivo físico
       1440×640. El atlas declara exactamente eso (4 frames, meta.size
       1440×640) y coincide con el PNG real.
     - `charcos_y_salpicadura()` construye 4 frames de 16×16 => archivo
       físico 64×16; el atlas declara meta.size 64×16.
     - `relampago()` construye 2 frames de 360×640 => archivo 720×640.
   Los valores que tenía el catálogo (192×64 «3 frames de 64x64», 32×8
   «4 frames de 8x8») provenían de la BIBLIOTECA VIEJA y quedaron obsoletos
   tras la reconstrucción: por eso `dimensions` Y `real_dimensions` estaban
   mal (la sincronización anterior copió lo declarado como si fuera real).

   Esquema v2 — campos distintos para conceptos distintos:
     - `dimensions`         : tamaño FÍSICO del archivo (hoja completa).
     - `frame_dimensions`   : tamaño de CADA frame del atlas/hoja.
     - `logical_dimensions` : tamaño lógico del recurso en juego (frame de
       lluvia 360×640 en pantalla; salpicadura 16×16 por frame).
     - `frame_count`        : número de frames.

2) `assets/clima/lluvia/relampago-atlas.json` no estaba registrado en el
   catálogo (lo detectó la auditoría v2 como `archivo_sin_registrar`);
   se registra como CLM-REL-ATLAS.

3) El duplicado exacto `brand/logos/favicon.svg` ==
   `nemesis-cuba-emblem-selected.svg` (hallazgo del titular) se declara como
   ALIAS INTENCIONAL en el propio registro (`alias_de`) y en
   `tools/art/audit_exceptions.json`; la auditoría lo acepta como excepción
   justificada y vigila que ambas copias sigan sincronizadas.

4) Esquema v2 de evidencia: se eliminan los campos heredados `checks` y
   `real_dimensions` de todos los registros. El catálogo DECLARA
   (dimensions/frame_dimensions/logical_dimensions/frame_count); la
   EVIDENCIA MEDIDA (dimensiones reales, alfa, hash, tamaño, resultado de
   cada comprobación) vive en `docs/art/QA_VISUAL_AUDIT_DATA.json`,
   generada por `tools/art/audit_visual.py`. Los bloques `checks` heredados
   afirmaban p. ej. `dims_ok: true` en registros cuyas dimensiones declaradas
   eran falsas: evidencia no reproducible y contradictoria, eliminada.

5) Semántica de estados explícita (con especial claridad para
   IMPLEMENTATION_READY = técnicamente listo, NO aprobado) y regla de
   duplicados con la excepción del alias.

La versión del inventario la fija `tools/art/catalog_io.py` a partir del
hash del contenido (centralizada; independiente del orden de ejecución).
Idempotente: re-ejecutar sobre el mismo contenido no cambia la versión.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import catalog_io  # noqa: E402

CORRECCIONES = {
    "assets/clima/lluvia/lluvia-ligera-sheet.png": {
        "dimensions": "1440x640",
        "frame_dimensions": "360x640",
        "frame_count": 4,
        "logical_dimensions": "360x640",
        "grid": "4 frames de 360x640 en franja horizontal (tileables)",
    },
    "assets/clima/lluvia/lluvia-fuerte-sheet.png": {
        "dimensions": "1440x640",
        "frame_dimensions": "360x640",
        "frame_count": 4,
        "logical_dimensions": "360x640",
        "grid": "4 frames de 360x640 en franja horizontal (tileables)",
    },
    "assets/clima/lluvia/salpicadura-sheet.png": {
        "dimensions": "64x16",
        "frame_dimensions": "16x16",
        "frame_count": 4,
        "logical_dimensions": "16x16",
        "grid": "4 frames de 16x16 en franja horizontal",
    },
    "assets/clima/lluvia/relampago-sheet.png": {
        "dimensions": "720x640",
        "frame_dimensions": "360x640",
        "frame_count": 2,
        "logical_dimensions": "360x640",
        "grid": "2 frames de 360x640 en franja horizontal",
    },
}

NUEVO_RELAMPAGO_ATLAS = {
    "id": "CLM-REL-ATLAS",
    "name": "relampago-atlas.json",
    "path": "assets/clima/lluvia/relampago-atlas.json",
    "category": "clima/lluvia",
    "formato": "JSON",
    "estado": "IMPLEMENTATION_READY",
    "procedencia": "original (pipeline tools/art/gen_muestra_clima.py)",
    "licencia": "propietario (proyecto)",
    "notas": "atlas del relámpago: 2 frames de 360x640, meta.size 720x640; "
             "registrado en la pasada correctiva 2026-12-05 (estaba sin registrar)",
    "dimensions": "720x640",
    "frame_dimensions": "360x640",
    "frame_count": 2,
    "logical_dimensions": "360x640",
    "categories": ["clima/lluvia", "metadata/atlas"],
}

SIGNIFICADO_ESTADOS = {
    "PROPOSAL": "propuesta sin producir",
    "CONCEPT": "concepto diseñado, sin producción final",
    "IN_PROGRESS": "en producción",
    "IMPLEMENTATION_READY": "preparado TÉCNICAMENTE (generado, registrado y "
                            "verificado por la auditoría automática); NO "
                            "implica aprobación visual del titular",
    "REVIEW_REQUIRED": "esperando revisión y veredicto del titular",
    "APPROVED": "aprobado explícitamente por el titular (regla: 0 recursos "
                "aprobados hasta su decisión)",
}


def main():
    cat = catalog_io.cargar()
    recs = cat["recursos"]
    cambios = []

    # 1) correcciones de dimensiones (declaración física + frames)
    for r in recs:
        if r.get("path") in CORRECCIONES:
            r.update(CORRECCIONES[r["path"]])
            cambios.append(f"dimensiones corregidas: {r['path']}")

    # 2) registro del atlas del relámpago si falta
    if not any(r.get("path") == NUEVO_RELAMPAGO_ATLAS["path"] for r in recs):
        recs.append(dict(NUEVO_RELAMPAGO_ATLAS))
        cambios.append("registrado: assets/clima/lluvia/relampago-atlas.json (CLM-REL-ATLAS)")

    # 3) alias intencional del favicon vectorial
    for r in recs:
        if r.get("path") == "brand/logos/favicon.svg":
            r["alias_de"] = "brand/logos/nemesis-cuba-emblem-selected.svg"
            r["notas"] = ("alias intencional del emblema seleccionado (commit 5428658, "
                          "2026-12-05): copia exacta para favicon vectorial del sitio; "
                          "fuente maestra única = nemesis-cuba-emblem-selected.svg; "
                          "excepción declarada en tools/art/audit_exceptions.json")
            cambios.append("alias declarado: brand/logos/favicon.svg")

    # 4) esquema v2: fuera evidencia heredada (checks/real_dimensions)
    n_strip = 0
    for r in recs:
        for campo in ("checks", "real_dimensions"):
            if campo in r:
                del r[campo]
                n_strip += 1

    # 5) metadatos del catálogo
    cat["esquema_version"] = "2"
    cat["significado_estados"] = SIGNIFICADO_ESTADOS
    cat["regla_duplicados"] = (
        'un registro por archivo físico; use "categories" (lista) en lugar de '
        "registros duplicados. Excepción declarada: brand/logos/favicon.svg es "
        "alias intencional de brand/logos/nemesis-cuba-emblem-selected.svg "
        "(ver tools/art/audit_exceptions.json)"
    )

    cambio, version = catalog_io.guardar(cat)
    print(f"registros: {len(recs)} · esquema v2 · version {version} · "
          f"{'escrito' if cambio else 'sin cambios'}")
    print(f"campos heredados eliminados (checks/real_dimensions): {n_strip}")
    for c in cambios:
        print(" -", c)


if __name__ == "__main__":
    main()
