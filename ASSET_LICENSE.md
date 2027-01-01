# Licencia de los recursos artísticos

La política de assets de NÉMESIS CUBA es propietaria y específica del videojuego.

- **Identificador:** `LicenseRef-Nemesis-Cuba-Assets-1.0`
- **Texto íntegro:** [LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md](LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md)
- **Registro obligatorio:** `tools/world-content/content/assets/registry.json`
- **Catálogo visual:** `tools/assets-gallery/manifest.json`

Los assets originales del proyecto pueden utilizarse, modificarse y distribuirse **dentro del videojuego oficial NÉMESIS CUBA**, sus clientes web/móviles/APK, actualizaciones, servicios y materiales promocionales oficiales, incluso cuando el juego se comercialice. No se concede permiso para vender, publicar, extraer, compartir como pack ni reutilizar esos archivos independientemente en otros proyectos.

## Campos de permisos en manifiesto, registro y metadatos

| Campo | Valor | Significado |
|---|---|---|
| `embeddedDistribution` | `true` | Distribución integrada dentro del videojuego oficial y sus builds/actualizaciones. |
| `standaloneRedistribution` | `false` | Prohibido publicar, vender o compartir los archivos como recurso o pack independiente. |
| `commercialUse` | `true` | Uso comercial lícito limitado al producto oficial. |
| `modification` | `true` | Edición permitida a colaboradores autorizados del proyecto. |
| `thirdPartyReuse` | `false` | Prohibido reutilizar el recurso en otros proyectos. |
| `aiTraining` | `false` | Prohibido entrenar o alimentar sistemas de IA con estos recursos. |
| `scope` | `nemesis-cuba-game-only` | Ámbito exclusivo del juego oficial. |

El antiguo campo `license.redistribution` queda obsoleto y el validador lo rechaza: la distribución integrada se expresa con `embeddedDistribution` y la redistribución independiente con `standaloneRedistribution`. Aprobar un recurso (`status=approved`) exige `licenseStatus=rights-cleared`, `distributionReady=true`, `integrationStatus=integrated`, `validationStatus=validated`, revisor identificado (`reviewedBy`), fecha (`reviewedAt`) y evidencia de derechos (`licenseEvidence`) coherentes en manifiesto y registro. `approved` representa elegibilidad completa para distribución, no una simple revisión artística; los recursos `prepared` o `partially-integrated` no cumplen ese contrato.

## Regla para todo asset nuevo

Todo recurso original producido para el juego debe:

1. llevar `LicenseRef-Nemesis-Cuba-Assets-1.0` en sus metadatos y ficha de registro;
2. tener autor/proveedor, procedencia, fecha, herramienta o método y SHA-256 documentados;
3. permanecer en `draft` y con revisión de derechos pendiente hasta comprobar que el proyecto tiene derechos suficientes;
4. conservar la evidencia de las condiciones del proveedor cuando intervenga IA o un servicio externo.

Un recurso de terceros conserva su licencia real: nunca se le debe cambiar la licencia para hacerlo pasar por propiedad del proyecto. Ningún generador o validador puede declarar por sí mismo que los derechos están aprobados.

Esta política se refiere a assets, no reemplaza la licencia del código fuente ni concede permisos generales sobre el repositorio. La licencia completa es el documento normativo.

## Autorización de uso registrada

El titular registró una autorización expresa para 12 archivos concretos (ocho PNG y cuatro SVG históricos). El detalle por ruta y SHA-256, su alcance y sus exclusiones está en [`tools/assets-gallery/owner-rights-authorizations.json`](tools/assets-gallery/owner-rights-authorizations.json) y en [`docs/art/ASSET_RIGHTS_GENERATED_FOUNDATION.md`](docs/art/ASSET_RIGHTS_GENERATED_FOUNDATION.md). Esta autorización marca `licenseStatus=rights-cleared`, pero no equivale a `status=approved` ni a `distributionReady=true`: no autoriza por sí sola despliegue o distribución; los estados `draft` y el gate permanecen.
