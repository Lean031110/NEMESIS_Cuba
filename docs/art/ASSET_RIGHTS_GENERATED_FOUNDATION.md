# Derechos y procedencia de assets

Actualizado: 2026-12-30.

## Licencia aplicable

Los recursos originales de NÉMESIS CUBA se rigen, cuando están identificados en el registro canónico y tienen procedencia suficiente, por **`LicenseRef-Nemesis-Cuba-Assets-1.0`**:

- Texto completo: [`LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md`](../../LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md).
- Resumen y reglas para autores/agentes: [`ASSET_LICENSE.md`](../../ASSET_LICENSE.md).
- Registro canónico: `tools/world-content/content/assets/registry.json`.
- Catálogo visual: `tools/assets-gallery/manifest.json`.
- Autorización expresa del titular: [`tools/assets-gallery/owner-rights-authorizations.json`](../../tools/assets-gallery/owner-rights-authorizations.json).
- Evidencia en GitHub: [comentario del titular en PR #122](https://github.com/Lean031110/NEMESIS_Cuba/pull/122#issuecomment-8236350541).

La licencia permite modificar y distribuir comercialmente los recursos únicamente integrados en el videojuego oficial, sus clientes web/móviles/APK, actualizaciones, servicios y materiales promocionales oficiales. No permite publicar, vender, extraer o reutilizar los archivos de forma independiente ni en otros proyectos.

## Autorización expresa del titular — 2026-12-30

La cuenta autenticada de GitHub es `Lean031110`, coincide con el propietario del repositorio y con el titular indicado en la licencia. El titular emitió una autorización expresa en el comentario enlazado arriba. La autorización se registró bajo el identificador `NEMESIS-ASSET-RIGHTS-2026-12-30-01`.

La autorización cubre **12 archivos concretos** con rutas y SHA-256 fijados en el registro de autorización: ocho atlas PNG de la biblioteca actual y cuatro SVG históricos de la primera tanda. El alcance es el desarrollo, reproducción técnica, modificación, adaptación, optimización e integración en el videojuego oficial; permite distribución comercial exclusivamente como parte del juego, sus clientes web/móviles/APK, builds de prueba, actualizaciones, servicios necesarios y promoción oficial.

Quedan expresamente prohibidos la venta o redistribución independiente, los packs de recursos, la extracción para otros proyectos y el uso para entrenamiento, ajuste o evaluación de IA. Los servicios de hosting/CDN/tiendas solo pueden procesar estos archivos en lo necesario para ofrecer el juego.

La autorización solo alcanza los derechos que el titular está legitimado para conceder. No reemplaza cesiones o permisos de colaboradores que pudieran resultar necesarios ni cambia licencias de terceros. Cualquier recurso externo, contribución con derechos no acreditados o asset futuro queda fuera y requiere su propia revisión. Los cuatro SVG se autorizaron para uso en el proyecto, pero **no** recibieron aprobación visual ni se consideran integrados.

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

El modelo separa distribución integrada de redistribución independiente. El generador, el registro, el manifiesto y los metadatos JSON deben conservar los mismos campos; el validador rechaza el campo obsoleto `redistribution` y cualquier contradicción.

## Estado real por familia

| Familia | Archivos | Derechos de uso | Integración | Aprobación visual | Distribución |
|---|---:|---|---|---|---|
| Terreno | 1 PNG | `rights-cleared` | `integrated` | Aceptada para MVP | Bloqueada |
| Props urbanos | 1 PNG | `rights-cleared` | `integrated` | Aceptada para MVP | Bloqueada |
| Edificios | 1 PNG | `rights-cleared` | `partially-integrated` | Aceptada para MVP | Bloqueada |
| Ciudadanos | 1 PNG | `rights-cleared` | `partially-integrated` | Aceptada para MVP | Bloqueada |
| Vehículos | 1 PNG | `rights-cleared` | `partially-integrated` | Aceptada para MVP | Bloqueada |
| Muebles interiores | 1 PNG | `rights-cleared` | `integrated` | Aceptada para MVP | Bloqueada |
| Efectos ambientales | 1 PNG | `rights-cleared` | `partially-integrated` | Aceptada para MVP | Bloqueada |
| Iconos UI | 1 PNG | `rights-cleared` | `partially-integrated` | Aceptada para MVP | Bloqueada |
| Primera tanda histórica | 4 SVG | `rights-cleared` | `not-integrated` | No revisada | Bloqueada |
| Placeholders/plantillas | 20 registros sin archivo | Pendiente/no aplicable a archivo | No son archivos de arte | No aprobados | Excluidos |

Los ocho atlas PNG conservan su aceptación visual V0.1 registrada previamente por hash en el comentario `#8097483198` de PR #122. Esa aceptación visual y la nueva autorización de derechos son decisiones distintas. Los cuatro SVG históricos no reciben aprobación visual por esta autorización. Los veinte registros sin archivo no tienen binario ni SHA-256 y no se presentan como assets de arte aprobados.

## Separación obligatoria: derechos de uso ≠ distribución lista

La autorización del titular actualiza `licenseStatus=rights-cleared` para los 12 archivos fijados por hash, con `reviewedBy=Lean031110`, `reviewedAt=2026-12-30` y `licenseEvidence` enlazada al comentario de autorización.

**No** cambia los estados técnicos ni concede aprobación de publicación:

- Los 12 registros conservan `status=draft`.
- Los 12 conservan `distributionReady=false`.
- Cinco PNG permanecen `partially-integrated`.
- Cuatro SVG permanecen `not-integrated`.
- Ningún recurso se marca `status=approved`.
- No se autoriza deploy, staging público, publicación de packs ni lanzamiento.

La aprobación final de distribución (`status=approved`) requiere, por recurso, derechos aclarados, evidencia verificable, hash real coincidente, metadatos válidos, validación técnica, integración completa (`integrationStatus=integrated`), revisión, fecha y `distributionReady=true` coherente en manifiesto y registro. El gate de distribución debe seguir bloqueando builds hasta que todos los assets runtime cumplan el contrato.

## Procedencia de la biblioteca actual

El productor `tools/asset-production/produce.mjs` identifica los ocho PNG como composiciones generadas mediante código determinista del proyecto y declara que no incorporan descargas ni recursos de terceros. Sus registros incluyen proveedor, procedencia y SHA-256. Los cuatro SVG antiguos están marcados como `procedural-svg`; se inspeccionaron los archivos y no se encontraron elementos `<image>` ni referencias externas `href` para traer imágenes. La autorización del titular no extiende derechos sobre material ajeno ni resuelve aportaciones no documentadas.

La arquitectura de edificios usa arquetipos VIS-001 compartidos y tipologías genéricas. No se declara una arquitectura provincial completa ni variantes regionales verificadas.

## Gate y rutas de distribución

El gate `tools/assets-gallery/distribution-gate.mjs` comprueba de forma independiente identidad y SHA-256 real del PNG, existencia de PNG/JSON, correspondencia manifiesto ↔ registro ↔ metadatos, licencia canónica, estado `approved`, `rights-cleared`, evidencia, revisor, fecha y dimensiones coherentes. La validación técnica de catálogo no sustituye esta decisión.

Se ejecuta en `.github/workflows/deploy-cloudflare.yml` antes de compilar y publicar, y en `npm run deploy:edge` mediante `predeploy:edge`. La CI normal y las previews de QA no son distribución pública. No se debe desactivar ni debilitar el gate para forzar una publicación.

## Para recursos futuros

Para recursos creados con IA o proveedores externos debe guardarse la herramienta, fecha, términos aplicables, prompts/referencias permitidas y evidencia de que el proyecto tiene permisos suficientes. Si no se puede verificar, el recurso queda en `draft` y `owner-review-required`. Los assets de terceros conservan su licencia original y nunca deben etiquetarse como propios.
