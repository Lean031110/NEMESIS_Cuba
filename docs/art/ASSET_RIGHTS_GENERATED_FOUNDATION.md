# Derechos y procedencia de assets

Actualizado: 2026-12-23.

## Licencia aplicable

Los assets originales de NÉMESIS CUBA identificados en el inventario canónico se rigen por **`LicenseRef-Nemesis-Cuba-Assets-1.0`**:

- Texto completo: [`LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md`](../../LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md).
- Resumen y reglas para autores/agentes: [`ASSET_LICENSE.md`](../../ASSET_LICENSE.md).
- Registro canónico: `tools/world-content/content/assets/registry.json`.
- Catálogo visual: `tools/assets-gallery/manifest.json`.

La licencia permite modificar y distribuir comercialmente los recursos únicamente integrados en el videojuego oficial, sus clientes web/móviles/APK, actualizaciones, servicios y materiales promocionales oficiales. No permite publicar, vender, extraer o reutilizar los archivos de forma independiente ni en otros proyectos.

El generador `tools/asset-production/produce.mjs` asigna automáticamente el identificador, versión y archivo de licencia a cada asset y a sus metadatos JSON. La validación rechaza discrepancias entre generador, atlas, manifiesto y registro.

## Procedencia de la biblioteca actual

Los ocho atlas PNG nuevos (`terrain-caribbean-v002`, `props-urban-v002`, `buildings-community-v002`, `characters-citizens-v002`, `vehicles-cuban-v001`, `interiors-furniture-v001`, `effects-ambient-v001`, `ui-icons-v001`) son composiciones creadas mediante código determinista del proyecto, sin incorporar descargas, capturas, sprites ni iconos de otros juegos o productos, según el registro de producción.

Los cuatro SVG de la primera tanda (`generated-ground-tileset-v001`, `generated-urban-props-v001`, `generated-cuban-buildings-v001`, `generated-citizens-v001`) y los placeholders visuales registrados también apuntan a la nueva política de assets.

## Gate de derechos

Todos los recursos actuales conservan estado `draft`, `licenseStatus=owner-review-required` y `distributionReady=false`. Esto significa que la política de licencia del proyecto está definida, pero todavía se deben comprobar los derechos y la procedencia de cada recurso antes de aprobar su distribución. La validación técnica no sustituye revisión legal ni artística.

La protección es efectiva en el despliegue: `tools/assets-gallery/distribution-gate.mjs` se ejecuta en `.github/workflows/deploy-cloudflare.yml` antes de compilar y publicar. Falla mientras cualquier recurso de ejecución no esté `approved` con evidencia de aprobación y hash coincidente en el manifiesto y el registro. La CI normal y los previews de QA no pasan por este gate y siguen funcionando. Sus pruebas están en `distribution-gate.test.mjs`, que forma parte de la CI.

El repositorio es público y la licencia de assets es propietaria: los archivos gráficos incluidos no pueden extraerse ni redistribuirse por separado, y el titular conserva todos los derechos. El texto legal ya no describe un repositorio privado.

Para futuros recursos creados con IA o proveedores externos debe guardarse la herramienta, fecha, términos aplicables, prompts/referencias permitidas y evidencia de que el proyecto tiene permisos suficientes. Si no se puede verificar, el recurso queda en `draft`. Los assets de terceros conservan su licencia original y no deben etiquetarse como propios.
