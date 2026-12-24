# Derechos y procedencia de assets

Actualizado: 2026-12-24.

## Licencia aplicable

Los assets originales de NÉMESIS CUBA identificados en el inventario canónico se rigen por **`LicenseRef-Nemesis-Cuba-Assets-1.0`**:

- Texto completo: [`LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md`](../../LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md).
- Resumen y reglas para autores/agentes: [`ASSET_LICENSE.md`](../../ASSET_LICENSE.md).
- Registro canónico: `tools/world-content/content/assets/registry.json`.
- Catálogo visual: `tools/assets-gallery/manifest.json`.

La licencia permite modificar y distribuir comercialmente los recursos únicamente integrados en el videojuego oficial, sus clientes web/móviles/APK, actualizaciones, servicios y materiales promocionales oficiales. No permite publicar, vender, extraer o reutilizar los archivos de forma independiente ni en otros proyectos.

## Modelo de permisos sin contradicciones

| Campo | Valor del proyecto | Significado |
|---|---|---|
| `embeddedDistribution` | `true` | Distribución integrada autorizada dentro del producto oficial. |
| `standaloneRedistribution` | `false` | Redistribución independiente de archivos prohibida. |
| `commercialUse` | `true` | Uso comercial dentro del producto oficial. |
| `modification` | `true` | Modificación por colaboradores autorizados. |
| `thirdPartyReuse` | `false` | Reutilización en otros proyectos prohibida. |
| `aiTraining` | `false` | Entrenamiento de IA prohibido. |
| `scope` | `nemesis-cuba-game-only` | Ámbito exclusivo del juego oficial. |

El campo anterior `license.redistribution` era contradictorio con la aprobación (`false` fijado para todo recurso, `true` exigido al aprobar). Ahora el modelo separa distribución integrada y redistribución independiente. El generador, el registro, el manifiesto y los metadatos JSON escriben los mismos campos; el validador rechaza el campo obsoleto `redistribution` y cualquier contradicción.

Una aprobación futura (`status=approved`) exige en manifiesto y registro:

- `licenseStatus=rights-cleared` y `distributionReady=true`;
- `integrationStatus=integrated` y `validationStatus=validated`; los estados `prepared` y `partially-integrated` no cumplen todavía el contrato de aprobación;
- `reviewedBy` (identidad de quien revisa), `reviewedAt` (fecha AAAA-MM-DD) y `licenseEvidence` (evidencia de derechos);
- `embeddedDistribution=true`, `standaloneRedistribution=false`, `commercialUse=true`, `modification=true`;
- archivo, SHA-256 real y metadatos coherentes con el archivo.

`approved` representa elegibilidad completa para distribución, no solo aceptación artística.

Ningún recurso actual está `approved`. No se ha concedido aprobación automática: todos siguen en `draft`, `licenseStatus=owner-review-required`, `distributionReady=false`.

## Procedencia de la biblioteca actual

Los ocho atlas PNG (`terrain-caribbean-v002`, `props-urban-v002`, `buildings-community-v002`, `characters-citizens-v002`, `vehicles-cuban-v001`, `interiors-furniture-v001`, `effects-ambient-v001`, `ui-icons-v001`) son composiciones creadas mediante código determinista del proyecto, sin incorporar descargas, capturas, sprites ni iconos de otros juegos o productos. Los cuatro SVG de la primera tanda y los placeholders visuales registrados apuntan a la misma licencia.

La arquitectura de edificios usa arquetipos VIS-001 compartidos y tipologías de vivienda genéricas (categorías VIS-001 más repartida, portal y escalonada). No se declara una arquitectura provincial completa ni variantes regionales verificadas.

## Gate de derechos y rutas de distribución

Todos los recursos actuales conservan `draft`, `licenseStatus=owner-review-required` y `distributionReady=false`. La validación técnica (`validate.mjs`) no sustituye revisión legal ni artística.

El gate `tools/assets-gallery/distribution-gate.mjs` comprueba de forma independiente:

- identidad y SHA-256 real del PNG (detecta un PNG alterado con un hash antiguo);
- existencia de PNG y JSON;
- correspondencia manifiesto ↔ registro ↔ metadatos;
- licencia canónica, distribución integrada autorizada y redistribución independiente prohibida;
- estado de aprobación, revisor, fecha y evidencia;
- dimensiones reales y validez de los metadatos del atlas.

Se ejecuta en `.github/workflows/deploy-cloudflare.yml` antes de compilar y publicar, y en `npm run deploy:edge` mediante `predeploy:edge`. No existe un script npm de despliegue que lo evite. La CI normal y las previews de QA no pasan por el gate; staging es un entorno público y por eso sí lo exige. Está documentado en `docs/operations/CLOUDFLARE_DEPLOYMENT.md`.

## Para recursos futuros

Para recursos creados con IA o proveedores externos debe guardarse la herramienta, fecha, términos aplicables, prompts/referencias permitidas y evidencia de que el proyecto tiene permisos suficientes. Si no se puede verificar, el recurso queda en `draft`. Los assets de terceros conservan su licencia original y no deben etiquetarse como propios.
