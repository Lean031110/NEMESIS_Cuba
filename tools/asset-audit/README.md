# Auditoria independiente de assets — NEMESIS CUBA

Herramientas reproducibles de la auditoria del paquete grafico de la PR #2
(`art/visual-foundation-pack-2026-12-04`). No modifican el paquete original,
no escriben en la rama de arte y no tocan el runtime del juego.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b533fa0d9e77801704c80a2b0dd4209245cce219311a97bb5e1473aa7072abab -->

## Procedencia y permisos

La compuerta completa está en `docs/art/PROVENANCE_AND_DISTRIBUTION_GATE.md` y en `tools/asset-audit/provenance_gate.py`.

Con la referencia de #2 disponible, ejecutar `python3 tools/asset-audit/provenance.py --check`. Sin `--check` regenera `docs/art/provenance-review.csv` desde el commit de origen fijado y compara los bytes con la auditoría. Es una lista de revisión, no una licencia ni un paquete distribuible. La URL identifica el archivo en el proyecto; no acredita por sí misma la autoría original. El registro no publica binarios ni datos de contacto.

Ningún dictamen técnico autoriza la distribución. Los cuatro glifos UI-MISC-025 a 028 y cualquier recurso no aprobado técnicamente quedan excluidos. Antes de seleccionar un recurso, acreditar origen, titular, licencia y versión, permiso de adaptación y redistribución, atribución y aprobación explícita referida al hash en un expediente separado. Revisar individualmente toda obligación de atribución o distribución compartida. No sustituir el expediente editando el CSV generado.

### Compuerta de distribución

- Cada recurso debe declarar `provenance_evidence` con titular, fuente original, licencia, permiso de redistribución, atribución y `sha256`; mientras falte evidencia queda `PENDING_SOURCE_VALIDATION`.
- `distribution_ready` y `distributionReady` deben ser `false`. `validate_manifest.py` y `export_registry_stub.py` rechazan un `true` sin evidencia completa, con hash coincidente y firma del titular (`owner_signoff: true`).
- El stub incluye `provenanceGate` y `provenanceEvidence` por recurso. Revisar la integración de #64 en `docs/art/ASSET_INTEGRATION_REVIEW_2026-12-22.md`: no se integraron binarios.
- `provenance.py --check` también falla si un recurso rompe la compuerta de distribución.

### Expediente de derechos por recurso

`rights_dossier.py` genera un expediente solo de metadatos por cada uno de los
844 recursos: titular, fuente original, licencia, permiso de redistribución,
atribución, hash, firma del titular, estado de aprobación y lista de faltantes.
No lee, copia ni publica binarios; usa solo el manifiesto. El estado de
aprobación queda en `PENDING_SOURCE_VALIDATION` o `EXCLUIDO_TECNICO` mientras
falten datos, y el export CSV neutraliza fórmulas de hoja de cálculo.

```sh
python3 tools/asset-audit/rights_dossier.py
python3 tools/asset-audit/rights_dossier.py --check
python3 -m unittest tools/asset-audit/test_rights_dossier.py -v
```

Salidas: `docs/art/rights-dossier-2026-12-22.json` (expediente por recurso) y
`docs/art/rights-dossier-2026-12-22.missing.csv` (informe de faltantes).

## Requisitos

<!-- /coderabbit-ai-generated:v1 -->

- Python 3.11+
- Pillow (`python3 -m pip install pillow`)
- cairosvg (`python3 -m pip install cairosvg`) para rasterizar los SVG en las
  hojas de contacto. Si falta, la herramienta lo registra como limitacion.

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
  recomendado, procedencia explicita, incidencias y comprobaciones.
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
  --source /tmp/nemesis-pr2 \
  --out docs/art/asset-registry-stub-2026-12-11.json
```

El stub usa `format`, `version` y `assets`, solo los kinds `image` y
`sprite-sheet`, IDs kebab-case y licencia conservadora. Los JSON de guias,
tokens, metadatos de componentes y sidecars de atlas van en `metadata[]`, fuera
de `assets[]`.

Validacion con el validador real de `main`:

```sh
node --test tools/asset-audit/test_registry_stub.mjs
```

## Hojas de contacto temporales

No se versionan. Se generan fuera del repositorio para la revision visual. La
herramienta incluye PNG, SVG rasterizado, todos los frames de cada GIF y todas
las resoluciones embedded de cada ICO.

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

Cada ejecucion escribe `contact-sheets-manifest.json` con el numero de SVG
rasterizados, frames GIF decodificados y resoluciones ICO extraidas.

## Pruebas

```sh
# Pruebas del validador: 15 totales (11 negativas/de deteccion y 4 controles positivos)
python3 -m unittest tools/asset-audit/test_validate_manifest.py -v

# Compuerta de procedencia del stub: 6 pruebas
python3 -m unittest tools/asset-audit/test_registry_gate.py -v

# Contrato real del stub contra tools/world-content/src/assets.mjs de main: 5 pruebas
node --test tools/asset-audit/test_registry_stub.mjs

# Formato, tipos, lint, build y pruebas del monorepo
FORMAT_BASE=origin/main npm run format:check
npm run design:check
npm run test:design-system
npm run lint
npm run typecheck
npm run build
npm test
```

## Estados

| Estado | Significado |
|---|---|
| `APPROVED` | Apto para integracion segun esta auditoria. No sustituye la aprobacion final del titular. |
| `CORREGIR` | Valido, pero necesita ajustes tecnicos o visuales antes de produccion. |
| `RECREAR` | No cumple los requisitos visuales o tecnicos. |
| `RECHAZADO` | No debe utilizarse en producto; se conserva como archivo cuando aplica. |
| `PENDIENTE` | Falta evidencia visual, tecnica o de aprobacion; no se puede aprobar. |

`audit_rules.json` concentra la politica por categoria, la clasificacion
explicita de procedencia, las excepciones documentadas y la lista de duplicados
permitidos. `audit_assets.py` y `validate_manifest.py` fallan si una categoria
nueva no tiene politica o clase de procedencia; no existe una clasificacion
original por defecto.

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
- SVG: `viewBox` valido y rasterizacion temporal para la revision visual.
- GIF: todos los frames se decodifican; se mide alfa y magenta de cada frame.
- ICO: cada resolucion embedded se decodifica y se compara con la declarada.
- Archivos en disco no registrados; excepciones de politica recalculadas.
- Correspondencia uno a uno entre manifiesto y catalogo por ID y ruta.
- Integridad del catalogo: `contenido_sha256`, ids y rutas unicos, total.

## Limitaciones

- La revision estetica es humana y subjetiva; la auditoria aporta evidencia
  tecnica y hojas de contacto, no un veredicto artistico definitivo.
- La autoria se contrasta con el catalogo, los generadores de `tools/art`, los
  avisos de terceros y los metadatos de imagen. No hay peritaje forense de
  autoria por archivo.
- Las categorias de produccion de UI, sprites y tilesets solo tienen procedencia
  declarada en el catalogo; la PR #2 no incluye el generador que la demuestre.
- No se valida en dispositivo movil real ni en navegador.
- La licencia de distribucion del proyecto sigue pendiente (gate F0-003); la
  auditoria no la resuelve.
