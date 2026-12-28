# Gobernanza documental y fuentes oficiales — NÉMESIS CUBA

**Estado:** CANÓNICO · vigente desde 2026-12-17; corte de estado actualizado el 2026-12-28.  
**Repositorio:** `Lean031110/NEMESIS_Cuba`.  
**Ámbito:** precedencia documental, estados de verdad, mantenimiento y reconciliación de especificaciones.

Este documento establece cómo se decide qué texto es oficial cuando dos archivos parecen describir la misma regla. No sustituye los contratos funcionales de cada dominio: define cuál prevalece y cómo deben mantenerse alineados.

## 1. Una fuente canónica por tema

El índice `docs/README.md` es la puerta de entrada y localizador; no duplica todos los requisitos. Para cada dominio, el archivo identificado como canónico en ese índice es la fuente normativa principal. Los demás documentos deben resumirla sin inventar una segunda versión y enlazarla directamente.

| Tema | Fuente normativa principal | Complementos o límites |
|---|---|---|
| Identidad, misión y nombre del producto | `docs/PRODUCT_IDENTITY_AND_NAME.md`, `docs/PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md` | Visión de destino no equivale a función implementada. |
| Decisiones aprobadas | `docs/DECISION_LOG.md` | Las decisiones supersedidas se conservan como historial; prevalece la última decisión aprobada. |
| Blueprint de producto y expansión | `docs/13_EXPANSION_MASTER_BLUEPRINT.md` | Fuente de diseño de destino; no se usa para inferir implementación. |
| Auditorías de diseño/documentación | `docs/23_INTEGRAL_DESIGN_AUDIT_2026-12-02.md`, `docs/35_INTEGRATED_DOCS_AUDIT_AND_RELEASE_GATES_2026-12-02.md` | Snapshots de 2026-12-02; no rigen precedencia ni estado operativo actual. |
| Arquitectura técnica | `docs/03_TECHNICAL_ARCHITECTURE.md`, `docs/implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md` | Contratos de módulo y estado implementado en sus fuentes especializadas. |
| Reloj, siesta, movimiento, proximidad y cámara | `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` | NC-101–NC-105; prevalece sobre contratos, código y ejemplos históricos incompatibles. |
| Reglas de tiempo y scheduler | `docs/07_REAL_TIME_AND_SCHEDULING.md` | La especificación espacial/temporal detalla las decisiones NC-101/102. |
| Vida, vivienda y familia | `docs/14_CHARACTER_LIFE_HOME_FAMILY.md` | Valores numéricos sujetos al registro 44. |
| Movimiento y transporte | `docs/16_MOVEMENT_TRANSPORT_LOGISTICS.md` | `architecture/71_MOVEMENT_API_CONTRACT.md` describe el protocolo cardinal heredado en zona TEST_ONLY; NC-103 es el objetivo aprobado por destino. |
| Teléfono y notificaciones | `docs/18_PHONE_PWA_NOTIFICATIONS_ANNOUNCEMENTS.md` | `docs/notifications/README.md` describe implementación; doc 28 fija el catálogo de apps. |
| Monedas, CADECA y mercados | `docs/25_ECONOMY_NEM_CUPR_EXCHANGE_AND_MARKETS.md` | Docs 41, 79 y `economy/ECONOMY_MODEL.md`; doc 15 solo es antecedente donde esté marcado. |
| Catálogo de experiencia y aplicaciones | `docs/28_PRODUCT_EXPERIENCE_AND_APPLICATION_CATALOG_2026-12-02.md` | Apps futuras se ocultan o etiquetan «Próximamente» hasta existir. |
| Vivienda y energía | `docs/30_HOUSING_HOME_ENERGY_AND_POWER_GRID_2026-12-02.md` | Balance numérico según doc 44; assets de vivienda según VIS-001. |
| Carga, conectividad y recuperación | `docs/ux/39_LOADING_CONNECTIVITY_AND_ERROR_FALLBACKS.md` | Estados reales del cliente, no secuencias cosméticas. |
| Sistema de diseño UI | `docs/design/DESIGN_SYSTEM.md` y `packages/design-system/` | `AGENTS.md` contiene reglas obligatorias de aplicación. |
| Proyección visual del mundo | `docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md` (VIS-002/NC-107) | Aprobada como dirección; no implementada. Solo renderizado; no altera reglas ni movimiento. |
| Inteligencias del juego | `docs/architecture/AI_NATIVE_INTELLIGENCES_PROPOSAL.md` | Propuesta AI-001; no canónica hasta aprobación e integración. En `main` solo la base NPC. |
| Marca e identidad | `brand/BRAND.md` | Emblema oficial: palma centrada con sol detrás, sin letras ni monograma NC. Archivo pendiente en #144. |
| Interfaz, HUD, overlays y accesibilidad | `docs/ux/47_GAME_INTERFACE_AND_VISUAL_SPECIFICATION.md` | Toda composición de jugador debe usar el sistema de diseño compartido. |
| Activos del mundo y vivienda | `docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md` (VIS-001) | Assets concretos requieren licencia y estado de aprobación. |
| Parámetros y gates | `docs/status/44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md` | Es la única fuente para valores operativos configurables. No promover hipótesis de laboratorio. |
| Contrato e integración de módulos | `docs/architecture/45_MODULE_CONTRACT_TEMPLATE_AND_INTEGRATION_RULES.md` | Contratos API específicos tienen versión y propietario de datos. |
| Implementación real y evidencias | Código de `main`, pruebas asociadas y `docs/status/CURRENT_STATUS.md` | Una descripción de diseño no prueba implementación; un test antiguo no prueba el HEAD actual. |
| Trazabilidad | `docs/implementation/52_REQUIREMENT_TRACEABILITY_MATRIX.md` | Requisitos estables vinculados a módulo, contrato, permisos, parámetros y pruebas. |
| Fases y aceptación | `docs/implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md` y `docs/roadmap/PHASES_AND_ACCEPTANCE.md` | El estado actual se resume en CURRENT_STATUS. |

## 2. Precedencia ante contradicciones

Aplicar este orden, siempre respetando la distinción entre norma e implementación:

1. **Decisión aprobada más reciente** en DECISION_LOG o un documento canónico expresamente aprobado por el propietario.
2. **Fuente normativa del dominio** indicada en §1, junto con los parámetros y gates del registro 44.
3. **Contrato de API/versionado** que describa el comportamiento de la implementación existente, cuando la pregunta sea «qué hace hoy».
4. **Código y pruebas del HEAD de main** para determinar qué está implementado y qué está verificado.
5. **CURRENT_STATUS.md**, que resume el corte actual y enlaza la evidencia.
6. Informes de auditoría, entregas, revisiones y documentos de apoyo.
7. Prototipos, propuestas y snapshots históricos.

La precedencia no autoriza a describir como implementada una decisión aprobada que aún no se ha integrado. Cuando la regla de producto y el código difieran, registrar ambos estados: **decisión aprobada / implementación heredada pendiente de migración**. No presentar el código antiguo como la regla futura ni afirmar que la nueva decisión ya funciona.

## 3. Estados oficiales

Usar estos estados de forma estricta:

- **SPECIFIED:** requisitos aprobados/documentados; no significa que haya código.
- **IN_PROGRESS:** ejecución iniciada y todavía incompleta.
- **IMPLEMENTED:** código presente e integrado en la rama indicada.
- **VERIFIED:** pruebas reproducibles con resultado **PASS** ejecutadas sobre un SHA concreto, con evidencia enlazada. Una ejecución fallida o sin SHA no es VERIFIED.
- **APPROVED_FOR_RELEASE:** aceptación explícita de requisitos funcionales, seguridad, privacidad, licencia, legalidad y operación.
- **BLOCKED:** existe un impedimento demostrado y descrito.
- **DEFERRED:** el trabajo se pospuso expresamente.
- **HISTORICAL_SNAPSHOT:** resultado válido en el corte indicado, no afirmación del estado actual.

No abreviar los estados combinados de forma que se confundan. Ejemplo: «SPECIFIED; implementación pendiente» y «IMPLEMENTED; E2E no verificado» son estados diferentes.

## 4. Registro de parámetros

El documento 44 gobierna valores de equilibrio, energía, precios, salarios, tasas, cooldowns, tiempos ajustables, capacidades y límites. Los documentos de mecánica pueden explicar el concepto, pero no copiar cifras provisionales como si fueran parámetros productivos.

Cuando una cifra cambia:
1. actualizar el registro 44 mediante el proceso de decisión aprobado;
2. actualizar la fuente normativa del dominio;
3. enlazarla desde manuales y documentos dependientes;
4. añadir prueba de límites y actualizar la matriz de requisitos.

No modificar valores aprobados dentro de una PR puramente documental si el registro los marca PENDING, PROVISIONAL o TEST_ONLY.

## 5. Historial, auditorías y capturas de estado

Los informes con fecha, SHA, rama, PR, número de migraciones, resultados de pruebas, proveedor o despliegue son fotografías de ese momento. Se conservan para trazabilidad; no deben borrarse ni editarse para aparentar que sus resultados ocurrieron sobre un SHA posterior.

Todo snapshot debe:
- indicar fecha de observación, rama y SHA cuando estén disponibles;
- decir expresamente «HISTORICAL_SNAPSHOT» o «evidencia válida solo para este corte»;
- enlazar a `docs/status/CURRENT_STATUS.md` para el estado actual;
- no presentarse en README/índices como auditoría vigente si existe una revisión posterior.

No borrar evidencias de un fallo, revisión, migración o despliegue. Corregir una interpretación obsoleta con una nota de supersesión y enlace al origen vigente.

## 6. Estado del repositorio comprobado en esta revisión

Corte de auditoría: **2026-12-28**.

- Repositorio: `Lean031110/NEMESIS_Cuba`; visibilidad **pública**; rama predeterminada `main`.
- HEAD de `main` inspeccionado: `5231271225940fcfb7a8d44c6303805a67d84cde`.
- Migraciones SQL presentes en `main`: `0001`–`0032` (32 archivos SQL; secuencia contigua), incluidas `0031_player_destination_route.sql` y `0032_continuous_world_clock.sql`.
- Workflows presentes: CI, E2E de navegador, laboratorios PG, P1/P2, economía, deploy Cloudflare y smoke de staging. Su mera presencia no acredita un resultado verde sobre cualquier SHA. En `main@5231271` hay 25 `check-runs`: 24 `success` y un fallo de despliegue de staging por el gate de derechos de assets.
- Integradas en `main`: #110 (`30b87312`), #114 (`a5062de8`), #123 (`387e84ac`) y el squash de #122 (`52312712`). #97 (`d16260e`), #106 (`7332c8a`) y #108 (`a3e5bfd`) pertenecen a cortes anteriores.
- **#155** (`feat/neighborhood-interiors-phase2-main`, HEAD `e9b29856`) sigue abierta y `blocked`; **#141** sigue abierta y apilada sobre la rama de #122. Ninguna está integrada. #122 sí está fusionada.
- #143 (geografía), #118 (APK), #142 (IA nativa), #149 (assets procedurales), #138 (UX), #144 (arte/marca), #148 (MCP), #140 (IA docs) y el resto del inventario siguen abiertas. Véase [OPEN_PRS_AND_BRANCHES_2026-12-28](status/OPEN_PRS_AND_BRANCHES_2026-12-28.md).
- NC-101/102 y NC-103/105 están **IMPLEMENTED en `main`** por #114 y #110, con `0032` y `0031`; NC-104 sigue parcial. No se declara verificación física en dispositivo.
- VIS-002 está **aprobada como dirección visual y no implementada**. La cámara 3/4 de NC-028 es histórica. La proyección solo pertenece al renderizador.

La auditoría de documentación contó **440 archivos Markdown versionados**: 395 bajo `docs/`, de los cuales 196 están activos y 199 son copias de `docs/archive/`; 45 quedan fuera de `docs/` (guías raíz, marca, base de datos y herramientas). El recuento describe el inventario, no la cobertura leída. La auditoría del 2026-12-28 inspeccionó íntegramente 27 documentos y rastreó los 196 activos por búsqueda dirigida; no se declara lectura línea por línea de todo el corpus.

## 7. Reglas para agentes y colaboradores

- Antes de modificar un tema, leer su fuente normativa y el registro de decisiones/gates relacionado.
- Buscar referencias contradictorias en el árbol; no limitarse al archivo principal.
- Preferir enlaces a la fuente oficial antes que duplicar cifras o contratos.
- No cambiar código, migraciones aplicadas, permisos, visibilidad, secretos, proveedores, despliegues o reglas de producto en una tarea documental.
- No hacer merge directo ni trabajar en `main` salvo autorización explícita del propietario. Una autorización de documentación no autoriza merges de código ni despliegues.
- No reescribir snapshots históricos para adaptarlos a hechos posteriores.
- En cada entrega documental, verificar enlaces relativos, duplicados de secciones, fechas, SHA, estados y diff completo. Si no se ejecuta un verificador, declarar NOT TESTED.
- No reescribir snapshots para ocultar que una capacidad cambió de estado: actualizar el documento vigente y dejar el snapshot con su fecha.
- No presentar una propuesta (AI-001, UX-001, VIS-002) como implementación. Diferenciar decisión, especificación, código y prueba.
- No declarar `approved` un asset por aceptación visual: la aprobación de derechos exige `licenseStatus=rights-cleared`, `distributionReady=true` y evidencia del titular.

## 8. Mantenimiento y salida esperada

Cada cambio de decisión actualiza DECISION_LOG y su fuente normativa. CURRENT_STATUS se actualiza cuando cambie el HEAD integrado, una prueba verificada, un parámetro aprobado, un gate o un estado de implementación. DOCS/README debe seguir siendo un índice, no una segunda copia del contenido.

**Resultado esperado:** el lector puede encontrar una sola regla vigente por dominio, distinguir claramente objetivo de implementación actual y localizar la prueba exacta que respalda cada afirmación de verificación.
