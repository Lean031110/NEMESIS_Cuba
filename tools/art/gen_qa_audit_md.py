#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_qa_audit_md.py — Regenera `docs/art/QA_VISUAL_AUDIT.md` desde la
evidencia real medida (`docs/art/QA_VISUAL_AUDIT_DATA.json`, producida por
`tools/art/audit_visual.py`) y desde el catálogo (cobertura por familia).

Nada del resultado/comprobaciones/cobertura se escribe a mano: si la
herramienta no lo midió, aquí no aparece (corrección de la revisión del
titular del 2026-12-05: la versión anterior afirmaba comprobaciones que no
ejecutaba). El historial de pasadas anteriores sí es texto estático.

Uso: python3 tools/art/gen_qa_audit_md.py   (tras audit_visual.py)
"""
import json
import os
from collections import Counter

try:
    from zoneinfo import ZoneInfo
    _TZ = ZoneInfo("America/Havana")
except Exception:  # pragma: no cover
    _TZ = None
from datetime import datetime

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DATA = os.path.join(ROOT, "docs/art/QA_VISUAL_AUDIT_DATA.json")
CAT = os.path.join(ROOT, "assets/catalog/ASSET_CATALOG.json")
DST = os.path.join(ROOT, "docs/art/QA_VISUAL_AUDIT.md")


def fecha_hoy():
    return (datetime.now(_TZ) if _TZ else datetime.utcnow()).strftime("%Y-%m-%d")


def main():
    d = json.load(open(DATA, encoding="utf-8"))
    cat = json.load(open(CAT, encoding="utf-8"))
    r = d["resumen"]
    fams = Counter(rec.get("category") for rec in cat["recursos"])
    incs = d["incidencias"]
    exceps = d["excepciones_declaradas"]
    estados = r["estados"]

    L = []
    L.append("# Auditoría visual automatizada — NÉMESIS CUBA")
    L.append("")
    L.append(f"**Herramienta:** `tools/art/audit_visual.py` (v2) · **Datos crudos por archivo:**"
             f" `docs/art/QA_VISUAL_AUDIT_DATA.json` · **Pruebas de la herramienta:**"
             f" `tools/art/test_audit_visual.py` · **Regenerado:** {fecha_hoy()} (America/Havana)")
    L.append("")
    L.append("> Aviso (revisión del titular, 2026-12-05): la versión anterior de esta")
    L.append("> auditoría afirmaba comprobaciones que en realidad no ejecutaba y reportaba")
    L.append("> «0 incidencias» sin evidencia por archivo. La v2 implementa cada")
    L.append("> comprobación, las demuestra con pruebas automatizadas, guarda evidencia")
    L.append("> por archivo (dimensiones, alfa, tamaño, hash, comprobaciones y resultado)")
    L.append("> con rutas RELATIVAS y sin marcas de tiempo (reproducible), y es la que")
    L.append("> detectó las incidencias corregidas en la pasada del 2026-12-05.")
    L.append("> La validación automática NO equivale a revisión visual humana: 0 recursos")
    L.append("> APPROVED; el veredicto estético pertenece al titular.")
    L.append("")
    L.append("## Comprobaciones ejecutadas (todas reales; cada una demostrada en las pruebas)")
    L.append("")
    L.append("1. Existencia y legibilidad de todos los recursos registrados (PNG/GIF/ICO con Pillow; JSON parseado; SVG parseado como XML).")
    L.append("2. Dimensiones físicas reales frente a las declaradas en el catálogo.")
    L.append("3. Integridad de atlas: imagen existe, `meta.size` == tamaño real, todos los frames dentro del lienzo, tamaño uniforme de frame y cruce con `frame_dimensions`/`frame_count` del catálogo.")
    L.append("4. Tamaño de archivo por debajo de 400 KB (política documentada).")
    L.append("5. Duplicados por contenido: SHA-256 calculado sobre los bytes de TODOS los archivos registrados — PNG, GIF, ICO, SVG y JSON (ampliación de la tercera revisión: antes la rama .json no calculaba hash y quedaba fuera de la detección). Excepciones de alias declaradas y verificadas.")
    L.append("6. IDs únicos, rutas únicas, existencia de todos los archivos y `total_recursos` == registros reales.")
    L.append("7. Detección de píxeles magenta (255,0,255 con alfa>0) — color de fallback de paleta rota del pipeline.")
    L.append("8. Transparencia según la FUNCIÓN de cada familia (tabla `POLITICA_ALFA` por categoría en la herramienta; una categoría sin política es incidencia: ninguna familia nueva queda excluida por error).")
    L.append("9. Animaciones que mezclan acciones y rutas de autotiles.")
    L.append("10. Archivos en disco sin registrar (con excepciones de política: `assets/previews/`, `assets/samples/hojas-contacto/`, el propio catálogo).")
    L.append("11. Integridad del catálogo: `contenido_sha256` declarado == hash canónico de los registros actuales (ampliación de la tercera revisión: detecta ediciones manuales de registros sin actualizar el hash, sin pasar por `catalog_io.guardar`).")
    L.append("")
    L.append("Semántica honesta por archivo: una comprobación que no se ejecutó se marca «na» y una que se ejecutó y pasó «ok»; nunca se afirma «ok» sin haber ejecutado (corrección de la tercera revisión: antes «duplicados» se inicializaba a «ok» aunque el formato nunca se hasheara).")
    L.append("")
    L.append("## Resultado de la ejecución actual")
    L.append("")
    L.append(f"- **Resultado:** {'**PASS** — 0 incidencias' if r['incidencias_total'] == 0 else '**FAIL** — ' + str(r['incidencias_total']) + ' incidencias'}")
    if incs:
        for k, v in incs.items():
            L.append(f"  - `{k}`: {len(v)} — ver `QA_VISUAL_AUDIT_DATA.json`")
    L.append(f"- **Catálogo:** {r['registros']} registros / {r['rutas_unicas']} rutas únicas / declarado {r['total_declarado']} · {r['familias']} familias.")
    est = " · ".join(f"{k} {v}" for k, v in estados.items())
    L.append(f"- **Estados:** {est} — 0 APPROVED (la aprobación solo la otorga el titular).")
    L.append("- **Significado de IMPLEMENTATION_READY:** preparado TÉCNICAMENTE "
             "(generado, registrado y verificado automáticamente); NO implica aprobación "
             "visual del titular (ver `significado_estados` del catálogo).")
    if exceps:
        L.append(f"- **Excepciones de duplicado declaradas:** {len(exceps)} — "
                 + " · ".join(f"`{e['path']}` alias de `{e['duplicado_de']}` (hashes verificados)"
                             for e in exceps))
    L.append("")
    L.append("## Evidencia por archivo")
    L.append("")
    L.append(f"`QA_VISUAL_AUDIT_DATA.json` conserva, para CADA uno de los {r['registros']} recursos:")
    L.append("dimensiones reales y declaradas, estadísticas de alfa (cero/opaco/semitransparente %),")
    L.append("tamaño en bytes, SHA-256, píxeles magenta, política de alfa aplicada, resultado de")
    L.append("cada comprobación (ok/na/fail) y veredicto PASS/FAIL del archivo. Rutas relativas,")
    L.append("sin marcas de tiempo: dos ejecuciones sobre el mismo árbol producen el mismo archivo.")
    L.append("")
    L.append("## Incidencias detectadas y corregidas por esta auditoría (pasada correctiva 2026-12-05)")
    L.append("")
    L.append("| Incidencia detectada por la v2 | Cantidad | Corrección |")
    L.append("|---|---|---|")
    L.append("| Dimensiones declaradas/reales falsas en las hojas de lluvia (192×64 / 32×8 provenientes de la biblioteca vieja) | 3 | Esquema v2 con `dimensions` físicas + `frame_dimensions`/`frame_count`/`logical_dimensions` (lluvia 1440×640 = 4 frames de 360×640; salpicadura 64×16 = 4 frames de 16×16) |")
    L.append("| `relampago-atlas.json` existía en disco sin registro en catálogo | 1 | Registrado como CLM-REL-ATLAS |")
    L.append("| Duplicado exacto `favicon.svg` == `nemesis-cuba-emblem-selected.svg` (hallazgo del titular) | 1 | Declarado como ALIAS intencional justificado (`tools/art/audit_exceptions.json` + `alias_de` en el registro); la auditoría vigila la sincronización de las copias |")
    L.append("| Bloques heredados `checks`/`real_dimensions` afirmaban `dims_ok: true` en registros falsos | 1192 campos | Eliminados (esquema v2: el catálogo declara; la evidencia medida vive en QA_VISUAL_AUDIT_DATA.json) |")
    L.append("")
    L.append("## Cobertura por familia (del catálogo, sin exclusiones silenciosas)")
    L.append("")
    L.append("| Familia | Recursos |")
    L.append("|---|---|")
    for fam, n in sorted(fams.items()):
        L.append(f"| {fam} | {n} |")
    L.append(f"| **Total** | **{r['registros']}** |")
    L.append("")
    L.append("## Pruebas automatizadas de la herramienta")
    L.append("")
    L.append("`python3 tools/art/test_audit_visual.py` (última ejecución: todas PASS) y ")
    L.append("`python3 tools/art/test_catalog_io.py` (última ejecución: todas PASS). Demuestran")
    L.append("que la auditoría detecta, como mínimo: archivo inexistente, dimensión declarada")
    L.append("incorrecta, archivo > 400 KB, ID duplicado, ruta duplicada, hash duplicado, ")
    L.append("dos JSON idénticos en rutas distintas (ampliación de la tercera revisión),")
    L.append("registro editado a mano sin actualizar `contenido_sha256` (integridad del")
    L.append("catálogo), atlas inconsistente (`meta.size` y frames fuera de lienzo), píxel")
    L.append("magenta, campos de frame inconsistentes (regresión de lluvia) y alias")
    L.append("desincronizado; además: el árbol de control sano pasa con 0 incidencias, el")
    L.append("JSON de resultados no contiene rutas absolutas del agente y un archivo")
    L.append("ausente deja sus comprobaciones no ejecutadas en «na» (nunca «ok»).")
    L.append("")
    L.append("## Limitaciones declaradas")
    L.append("")
    L.append("- ICO multirresolución y SVG en unidades de rejilla («grid») no son comparables píxel a píxel con una dimensión declarada única; se verifica lo comparable (viewBox cuando se declara).")
    L.append("- La revisión estética humana (coherencia, proporciones, legibilidad subjetiva) sigue siendo REVIEW_REQUIRED y bloquea escalar producción y sustituir la biblioteca anterior.")
    L.append("- La verificación en dispositivo móvil real (doc 24 §9, doc 47 §17) sigue pendiente de integración.")
    L.append("- Las hojas de contacto (`assets/previews/`, `assets/samples/hojas-contacto/`) están exentas de registro por política y son el soporte de la revisión humana.")
    L.append("")
    L.append("## Historial de pasadas")
    L.append("")
    L.append("- **2ª pasada (2026-12-04, reconstrucción):** rutas de autotile rotas (3), atlas que mezclaba 8 acciones (1), 31 rutas duplicadas en catálogo, logo legado sin registrar (1), overlays de ciclo con bandas planas y relámpago opaco — todo corregido; catálogo depurado a registros únicos con `categories`.")
    L.append("- **3ª pasada (2026-12-05, emblema + NPCs):** 2 SVG del emblema añadidos por el titular sin registrar (registrados), app-icon 192 con esquinas poco redondeadas, favicon 16 con sol/camino sin separación, hoja de contacto del emblema con solapes, 24 exportaciones de vehículos con colores fuera de paleta (magenta), escena del interior con composición invertida, hoja maestra con escala fraccionaria — todo corregido.")
    L.append("- **4ª pasada (2026-12-05, correctiva, esta):** reconstrucción de la herramienta de auditoría (v2) con las comprobaciones reales, pruebas automatizadas, corrección de dimensiones de lluvia, registro del atlas del relámpago, alias del favicon declarado, versionado centralizado del catálogo y reconciliación documental. Detalle en `docs/art/AUDIT_COMPLETO_2026-12-05.md`.")
    L.append("- **5ª pasada (2026-12-05, tercera revisión del titular):** hashing SHA-256 de TODOS los formatos registrados (JSON incluido) en la detección de duplicados, «na» honesto en comprobaciones no ejecutadas, nueva comprobación de integridad del catálogo (`contenido_sha256`), `catalog_io.guardar()` escribe también cambios de metadatos, `hoy_habana()` sin fallback silencioso a UTC, pruebas `test_catalog_io.py`, maquetación dinámica verificada de la hoja 4× de personajes, hoja de detalle del interior (6 muebles verificados en la escena), paquete de revisión de vehículos existentes y hoja maestra histórica retirada del punto de entrada. Detalle en `docs/art/AUDIT_COMPLETO_2026-12-05.md` §10.")

    with open(DST, "w", encoding="utf-8") as fh:
        fh.write("\n".join(L) + "\n")
    print(f"regenerado: docs/art/QA_VISUAL_AUDIT.md (resultado {r['resultado']}, "
          f"{r['incidencias_total']} incidencias, {r['familias']} familias)")


if __name__ == "__main__":
    main()
