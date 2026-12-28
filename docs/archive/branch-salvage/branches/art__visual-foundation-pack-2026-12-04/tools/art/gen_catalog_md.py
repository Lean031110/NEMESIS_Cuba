#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_catalog_md.py — Regenera `docs/art/ASSET_CATALOG.md` desde la única
fuente de verdad (`assets/catalog/ASSET_CATALOG.json`), tabla por familia.

Uso: python3 tools/art/gen_catalog_md.py
"""
import json
import os
from collections import Counter, defaultdict

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC = os.path.join(ROOT, "assets/catalog/ASSET_CATALOG.json")
DST = os.path.join(ROOT, "docs/art/ASSET_CATALOG.md")


def _frames(rec):
    """'360x640 ×4' si el registro declara dimensiones de frame."""
    fd, fc = rec.get("frame_dimensions"), rec.get("frame_count")
    if fd and fc:
        return f"{fd} ×{fc}"
    if fd:
        return fd
    return ""


def main():
    cat = json.load(open(SRC, encoding="utf-8"))
    fams = defaultdict(list)
    for rec in cat["recursos"]:
        fams[rec.get("category", "?")].append(rec)
    estados = Counter(r.get("estado", "?") for r in cat["recursos"])
    significado = cat.get("significado_estados", {})

    lines = [
        "# Catálogo de recursos visuales — NÉMESIS CUBA",
        "",
        f"**Versión del inventario:** {cat.get('version')} · **Esquema:** v{cat.get('esquema_version')} "
        f"· **Rama:** `{cat.get('rama')}` · **Recursos:** {cat['total_recursos']} · **Familias:** {len(fams)}",
        "",
        "Estados (recuento actual): "
        + " · ".join(f"**{e}** {n}" for e, n in sorted(estados.items()))
        + " (0 APPROVED: la aprobación solo la otorga el titular).",
        "",
        f"«IMPLEMENTATION_READY» significa: {significado.get('IMPLEMENTATION_READY', '')}",
        "",
        "Campos de dimensiones (esquema v2): `dimensions` = tamaño físico del "
        "archivo · `frame_dimensions` = tamaño de cada frame · "
        "`logical_dimensions` = tamaño lógico en juego · `frame_count` = nº de frames.",
        "",
        "Estados válidos: " + " / ".join(cat.get("regla_estados", [])) + ".",
        f"Duplicados: {cat.get('regla_duplicados', '')}",
        "Procedencia: recursos originales generados por código (pipeline `nmart`). Licencia: propietario del proyecto.",
        "El detalle completo por recurso está en `assets/catalog/ASSET_CATALOG.json` (única fuente de verdad;",
        "este documento se regenera con `tools/art/gen_catalog_md.py`). La evidencia medida por archivo",
        "(dimensiones reales, alfa, hash, tamaño, comprobaciones) vive en `docs/art/QA_VISUAL_AUDIT_DATA.json`.",
        "",
    ]
    for fam in sorted(fams):
        recs = fams[fam]
        lines.append(f"## {fam} ({len(recs)})")
        lines.append("")
        lines.append("| ID | Nombre | Ruta | Dimensiones | Frames | Formato | Estado | Notas |")
        lines.append("|---|---|---|---|---|---|---|---|")
        for r in recs:
            lines.append(
                f"| {r['id']} | {r.get('name','')} | `{r.get('path','')}` "
                f"| {r.get('dimensions','')} | {_frames(r)} | {r.get('formato','')} "
                f"| {r.get('estado','')} | {r.get('notas','') or ''} |")
        lines.append("")

    with open(DST, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    print(f"regenerado: docs/art/ASSET_CATALOG.md ({cat['total_recursos']} recursos, {len(fams)} familias)")


if __name__ == "__main__":
    main()
