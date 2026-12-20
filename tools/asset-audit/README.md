<!-- coderabbit-ai-generated:v1 -->

# Auditoría local del pack visual

El CSV de docs/art contiene metadatos, no permisos. No publicar recursos con este informe. Se necesitan Python con Pillow, Git y el objeto de la rama de arte indicado abajo. Ejecutar desde la raíz en directorios vacíos y privados fuera de la aplicación:

```sh
mkdir /tmp/artsource
git archive dd7a20eecf0f1a7c3f4e100f7b2f18c7df2e2785 assets brand | tar -x -C /tmp/artsource
python3 -B tools/asset-audit/test_validate_manifest.py
python3 -B tools/asset-audit/audit_assets.py --source /tmp/artsource --out /tmp/meta
python3 -B tools/asset-audit/validate_manifest.py --source /tmp/artsource --manifest /tmp/meta/asset-audit-2026-12-11.manifest.json
python3 -B tools/asset-audit/provenance.py --manifest /tmp/meta/asset-audit-2026-12-11.manifest.json --check
```

La última operación coteja los hashes del archivo Git con el inventario. No eliminar la referencia de origen: el manifiesto por sí solo no permite comprobar los bytes. Los 383 candidatos requieren acreditar titular, fuente, licencia, versión y redistribución. Otros 461 quedan excluidos. El isotipo oficial es la palma con el sol.
