# Procedencia y compuerta de distribución de assets

**Estado:** bloqueo activo. Ningún recurso visual está listo para distribución.
**Ámbito:** `tools/asset-audit/**` y `docs/art/**`.

## Regla

Una aprobación técnica de auditoría (`APPROVED`) significa apto para revisión e
integración interna. No es una licencia. Ningún binario se integra, publica ni
activa en producción, y `distributionReady` no puede pasar a `true`, hasta
acreditar **por recurso** estos seis datos y ligarlos a su SHA-256:

| Campo | Evidencia exigida |
|---|---|
| `titular` | persona u organización con derechos, identificada |
| `fuente_original` | URL o expediente del archivo original |
| `licencia` | identificador de licencia y texto aplicable |
| `permiso_redistribucion` | autorización explícita compatible con el producto |
| `atribucion` | texto y ubicación de atribución requeridos |
| `sha256` | hash del recurso exacto al que se refiere la autorización |

Además se exige `owner_signoff: true` (aprobación explícita del titular referida
al mismo hash) en un expediente separado. La auditoría no sustituye ese
expediente.

## Estados

- `PENDING_SOURCE_VALIDATION`: estado actual de los 844 recursos auditados y de
  los 372 recursos del stub de registro. La procedencia individual no está
  acreditada.
- `TEST_ONLY`: datos o pruebas internas que no autorizan publicación.
- `VALIDATED`: no se asigna a ningún recurso visual todavía.

## Implementación

- `tools/asset-audit/provenance_gate.py`: campos obligatorios, verificación de
  hash y rechazo de `distribution_ready: true` sin evidencia completa, con hash
  coincidente y firma del titular.
- `tools/asset-audit/validate_manifest.py`: aplica la compuerta a cada recurso;
  exige `owner_signoff_required: true` y coherencia entre `sha256`,
  `checks.sha256` y `checks.size_bytes`.
- `tools/asset-audit/audit_assets.py`: cada recurso nuevo del manifiesto lleva
  `provenance_evidence` con los seis campos (`null` cuando no están acreditados,
  `status: PENDING_SOURCE_VALIDATION`, `owner_signoff: false`).
- `tools/asset-audit/export_registry_stub.py`: el stub de registro incluye
  `distribution_ready: false`, `distributionReady: false`, `provenanceGate` y
  `provenanceEvidence` por recurso; falla si el manifiesto trae
  `distribution_ready` distinto de `false`.
- `tools/asset-audit/provenance.py --check`: falla si el manifiesto rompe la
  compuerta de distribución.
- `tools/asset-audit/rights_dossier.py`: genera el expediente de derechos por
  recurso desde el manifiesto, sin leer binarios. Salidas:
  `docs/art/rights-dossier-2026-12-22.json` (titular, fuente original,
  licencia, permiso de redistribución, atribución, hash, firma, estado y
  faltantes) y `docs/art/rights-dossier-2026-12-22.missing.csv` (informe de
  faltantes con celdas seguras frente a fórmulas).
- `docs/art/provenance-review.csv`: lista de revisión por recurso con columnas
  de titular, licencia, permiso de redistribución y atribución en «Sin
  acreditar». No es una licencia.

## Cómo se demuestra

```sh
# Compuerta del stub (sin Pillow)
python3 -m unittest tools/asset-audit/test_registry_gate.py -v

# Contrato del stub contra el registro real
node --test tools/asset-audit/test_registry_stub.mjs

# Validador del manifiesto (requiere Pillow)
python3 -m unittest tools/asset-audit/test_validate_manifest.py -v

# Manifiesto completo contra el árbol de la PR #2 (solo lectura)
python3 tools/asset-audit/validate_manifest.py \
  --source /tmp/nemesis-pr2 \
  --manifest docs/art/asset-audit-2026-12-11.manifest.json

# Procedencia y bloqueo de distribución
python3 tools/asset-audit/provenance.py --check
```

Para regenerar el stub:

```sh
mkdir -p /tmp/nemesis-pr2
git archive dd7a20eecf0f1a7c3f4e100f7b2f18c7df2e2785 assets brand | tar -x -C /tmp/nemesis-pr2
python3 tools/asset-audit/export_registry_stub.py \
  --manifest docs/art/asset-audit-2026-12-11.manifest.json \
  --source /tmp/nemesis-pr2 \
  --out docs/art/asset-registry-stub-2026-12-11.json
```

## Prohibiciones vigentes

- No copiar binarios del pack visual (`apps/web/asset-pack/`, `assets/`,
  `brand/`, `tools/asset-integration/asset-pack.lock.json`) sin el expediente
  completo por recurso.
- No cambiar `distributionReady`, `distribution_ready` ni el flag
  `VITE_ASSET_PACK` a un valor de publicación.
- No usar la aprobación técnica de la auditoría como permiso legal.
