# Auditoria independiente de assets — NEMESIS CUBA

Herramientas reproducibles de la auditoria del paquete grafico de la PR #2
(`art/visual-foundation-pack-2026-12-04`). No modifican el paquete original,
no escriben en la rama de arte y no tocan el runtime del juego.

## Requisitos

- Python 3.11+
- Pillow (`python3 -m pip install pillow`)

## Reproducir la auditoria

```sh
# 1. Materializar el arbol de la PR #2 como fuente de solo lectura
git fetch origin art/visual-foundation-pack-2026-12-04
mkdir -p /tmp/nemesis-pr2
git archive FETCH_HEAD assets brand | tar -x -C /tmp/nemesis-pr2

# 2. Ejecutar la auditoria
python3 tools/asset-audit/audit_assets.py \
  --source /tmp/nemesis-pr2 \
  --out docs/art

# 3. Validar el manifiesto contra los archivos reales y el catalogo
python3 tools/asset-audit/validate_manifest.py \
  --source /tmp/nemesis-pr2 \
  --manifest docs/art/asset-audit-2026-12-11.manifest.json
```

Salidas:

- `docs/art/asset-audit-2026-12-11.manifest.json`: un registro por recurso con
  ruta, formato, dimensiones, tamano, SHA-256, estado del catalogo, estado
  recomendado, incidencias y comprobaciones.
- `docs/art/asset-audit-2026-12-11.csv`: resumen tabular.
- `docs/art/asset-audit-2026-12-11.summary.json`: totales, integridad del
  catalogo, duplicados y archivos no registrados.

## Stub de registro para PR #43

Genera una propuesta de `nemesis.asset-registry/1` con los recursos aprobados.
Todas las entradas salen con `status: review` y `distribution_ready: false`;
no modifica la PR #43.

```sh
python3 tools/asset-audit/export_registry_stub.py \
  --manifest docs/art/asset-audit-2026-12-11.manifest.json \
  --out docs/art/asset-registry-stub-2026-12-11.json
```

## Hojas de contacto temporales

No se versionan. Se generan fuera del repositorio para la revision visual:

```sh
python3 tools/asset-audit/contact_sheets.py \
  --source /tmp/nemesis-pr2 \
  --out /tmp/asset-audit-sheets

# Detalle de tiles con zoom entero y repeticion 3x3 para revisar costuras
python3 tools/asset-audit/contact_sheets.py \
  --source /tmp/nemesis-pr2 \
  --out /tmp/asset-audit-sheets-zoom \
  --categories tilesets/terrain tilesets/fachadas \
  --zoom 6 --tile-3x3 --cell 120
```

## Estados

| Estado | Significado |
|---|---|
| `APPROVED` | Apto para integracion segun esta auditoria. No sustituye la aprobacion final del titular. |
| `CORREGIR` | Valido, pero necesita ajustes tecnicos o visuales antes de produccion. |
| `RECREAR` | No cumple los requisitos visuales o tecnicos. |
| `RECHAZADO` | No debe utilizarse en producto; se conserva como archivo cuando aplica. |
| `PENDIENTE` | Falta evidencia visual, tecnica o de aprobacion; no se puede aprobar. |

`audit_rules.json` concentra la politica por categoria, las excepciones
documentadas y la lista de duplicados permitidos. Cualquier cambio de politica
debe justificarse y volver a ejecutar la auditoria y la validacion.

## Comprobaciones

- Existencia y legibilidad de cada archivo registrado.
- Formato real frente al declarado.
- Dimensiones reales frente a las declaradas y convenciones por categoria.
- SHA-256 y deteccion de duplicados exactos; alias declarados.
- Pixeles magenta (255,0,255) y transparencia total o casi total.
- Integridad de atlas: imagen, `meta.size`, frames dentro del lienzo, frames
  vacios, frames de tamano variable y animaciones declaradas.
- Ciclos de caminata con menos frames unicos de los esperados.
- Acciones duplicadas y reutilizacion de frames entre acciones del jugador.
- Siluetas de NPC: hash de la mascara alfa para detectar recolores.
- ICO: resoluciones reales frente a las declaradas.
- Archivos en disco no registrados; excepciones de politica.
- Integridad del catalogo: `contenido_sha256`, ids y rutas unicos, total.

## Limitaciones

- La revision estetica es humana y subjetiva; la auditoria aporta evidencia
  tecnica y hojas de contacto, no un veredicto artistico definitivo.
- La autoría se contrasta con el catalogo, los generadores de `tools/art`, los
  avisos de terceros y los metadatos de imagen. No hay peritaje forense de
  autoría por archivo.
- No se valida en dispositivo movil real ni en navegador.
- La licencia de distribucion del proyecto sigue pendiente (gate F0-003); la
  auditoria no la resuelve.
