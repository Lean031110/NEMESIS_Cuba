#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_catalog_md.py — Regenera `docs/art/ASSET_CATALOG.md` desde la única
fuente de verdad (`assets/catalog/ASSET_CATALOG.json`), tabla por familia.

Uso: python3 tools/art/gen_catalog_md.py
"""
import json
import os
from collections import defaultdict

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC = os.path.join(ROOT, "assets/catalog/ASSET_CATALOG.json")
DST = os.path.join(ROOT, "docs/art/ASSET_CATALOG.md")


def main():
    cat = json.load(open(SRC, encoding="utf-8"))
    fams = defaultdict(list)
    for rec in cat["recursos"]:
        fams[rec.get("category", "?")].append(rec)

    lines = [
        "# Catálogo de recursos visuales — NÉMESIS CUBA",
        "",
        f"**Versión:** {cat.get('version')} · **Rama:** `{cat.get('rama')}` · **Recursos:** {cat['total_recursos']}",
        "",
        "Estados válidos: " + " / ".join(cat.get("regla_estados", [])) + ".",
        "Procedencia: recursos originales generados por código (pipeline `nmart`). Licencia: propietario del proyecto.",
        "El detalle completo por recurso está en `assets/catalog/ASSET_CATALOG.json` (única fuente de verdad;",
        "este documento se regenera con `tools/art/gen_catalog_md.py`).",
        "",
    ]
    for fam in sorted(fams):
        recs = fams[fam]
        lines.append(f"## {fam} ({len(recs)})")
        lines.append("")
        lines.append("| ID | Nombre | Ruta | Dimensiones | Formato | Estado | Notas |")
        lines.append("|---|---|---|---|---|---|---|")
        for r in recs:
            lines.append(
                f"| {r['id']} | {r.get('name','')} | `{r.get('path','')}` "
                f"| {r.get('dimensions','')} | {r.get('formato','')} "
                f"| {r.get('estado','')} | {r.get('notas','') or ''} |")
        lines.append("")

    with open(DST, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    print(f"regenerado: docs/art/ASSET_CATALOG.md ({cat['total_recursos']} recursos, {len(fams)} familias)")


if __name__ == "__main__":
    main()
