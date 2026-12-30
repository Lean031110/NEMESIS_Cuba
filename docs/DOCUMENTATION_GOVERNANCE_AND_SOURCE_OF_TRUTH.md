# Gobernanza documental y fuentes oficiales — NÉMESIS CUBA

**Estado:** CANÓNICO · actualizado 2026-12-28.  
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
| Proyección y dirección de pixel art del mundo | `docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md` (VIS-002) | Sustituye la cámara top-down 3/4 de NC-028; la transformación se limita al renderer y no modifica coordenadas o contratos lógicos. |
| HUD, fullscreen y centro de aplicaciones | `docs/ux/UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md` | Especificación aprobada del resultado objetivo; no certifica implementación. |
| Inteligencias propias sin LLM | `docs/architecture/AI_ARCHITECTURE.md` (AI-001) | Runtime del juego sin LLM; desarrollo con agentes externos no implica inferencia LLM en producción. |
| Marca e identidad | `brand/BRAND.md` (fuente normativa); `docs/design/BRAND_IDENTITY_GUIDELINES.md` (checklist de producción digital) | Emblema oficial: palma centrada con sol detrás, sin letras ni monograma NC. El PNG de `main` es histórico; la sustitución está pendiente en #144. La guía complementaria no duplica paleta ni decisiones. |
| Herramientas MCP para OpenHands y assets | `docs/research/AI_AGENT_MCP_TOOLING_2026-12-27.md` | Herramientas de desarrollo opcionales, no dependencias del runtime; respetar licencia, coste, sandbox y autorización. |
| Reglas de tiempo y scheduler | `docs/07_REAL_TIME_AND_SCHEDULING.md` | La especificación espacial/temporal detalla las decisiones NC-101/102. |
| Vida, vivienda y familia | `docs/14_CHARACTER_LIFE_HOME_FAMILY.md` | Valores numéricos sujetos al registro 44. |
| Movimiento y transporte | `docs/16_MOVEMENT_TRANSPORT_LOGISTICS.md` | `architecture/71_MOVEMENT_API_CONTRACT.md` describe el protocolo cardinal heredado en zona TEST_ONLY; NC-103 es el objetivo aprobado por destino. |
| Teléfono y notificaciones | `docs/18_PHONE_PWA_NOTIFICATIONS_ANNOUNCEMENTS.md` | `docs/notifications/README.md` describe implementación; doc 28 fija el catálogo de apps. |
| Monedas, CADECA y mercados | `docs/25_ECONOMY_NEM_CUPR_EXCHANGE_AND_MARKETS.md` | Docs 41, 79 y `economy/ECONOMY_MODEL.md`; doc 15 solo es antecedente donde esté marcado. |
| Catálogo de experiencia y aplicaciones | `docs/28_PRODUCT_EXPERIENCE_AND_APPLICATION_CATALOG_2026-12-02.md` | Apps futuras se ocultan o etiquetan «Próximamente» hasta existir. |
| Vivienda y energía | `docs/30_HOUSING_HOME_ENERGY_AND_POWER_GRID_2026-12-02.md` | Balance numérico según doc 44; assets de vivienda según VIS-001. |
| Carga, conectividad y recuperación | `docs/ux/39_LOADING_CONNECTIVITY_AND_ERROR_FALLBACKS.md` | Estados reales del cliente, no secuencias cosméticas. |
| Sistema de diseño UI | `docs/design/DESIGN_SYSTEM.md` y `packages/design-system/` | `AGENTS.md` contiene reglas obligatorias de aplicación. |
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

La precedencia no autoriza a describir como implementada una decisión aprobada que aún no se ha integrado. Cuando la regla de producto y el código difieran, registrar ambos estados: **decisión aprobada / implementación pendiente**. Si la migración ya está integrada, no mantener el estado «pendiente» por copiar snapshots antiguos: comprobar migración, código y pruebas del SHA actual. No presentar el código antiguo como la regla futura ni afirmar que una decisión visual ya se ha desplegado.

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
- HEAD base de `main` inspeccionado: `5231271225940fcfb7a8d44c6303805a67d84cde`.
- HEAD actual de `main` al 2026-12-29: `d1a0ccd544dacbda7a48448fe2db0c02d40f7abc`, con el squash de #155.
- Migraciones SQL presentes en `main`: `0001`–`0032`, secuencia contigua. `0031_player_destination_route.sql` y `0032_continuous_world_clock.sql` están integradas; no son candidatas pendientes.
- Checks de `main` consultados sobre ese SHA: CI Node 22, format/design/lint/types/tests/build, runtime PostgreSQL 17/18, P1/P2, economía PG17/18, Chromium headless en cinco viewports y CodeQL aparecen en PASS. El workflow de staging se detuvo en el gate de derechos: cinco paquetes requieren revisión/aprobación del titular (`owner-review-required`, `distributionReady=false`); no llegó a compilar, desplegar ni ejecutar smoke. Por tanto, no se afirma staging ni producción desplegados.
- PR #122 se integró el 2026-12-28. PR #123 también está integrada. La fase 2 de interiores se integró el 2026-12-29 mediante el squash `d1a0ccd5` de #155; #141 quedó cerrada sin fusión y sustituida. La fase 2 añade interiores explorables del barrio, no un mundo nacional completo.
- Siguen abiertas, entre otras, las PR funcionales de geografía nacional (#143 y familia), Android/APK (#118), IA nativa (#142), assets procedurales (#149), scheduler/movimiento y varias escenas. PR documentales #138 (UX), #140 (AI-001), #144 (VIS-002/identidad) y #148 (herramientas MCP) son fuentes de documentación; este proceso incorpora solo Markdown seleccionado y deja intactas las PR de origen. El inventario completo y sus estados se registra en el informe de reconciliación.
- NC-101/NC-102 están implementadas mediante 0032; NC-103/NC-105 están integradas mediante #110/0031. NC-104 requiere evidencia separada de su alcance de proximidad; la fase 2 de interiores ya está en `main` mediante #155. NC-107 aprueba VIS-002 (proyección isométrica 2.5D) solo en renderizado; la migración de escenas no se da por hecha.

El árbol de esta rama contiene 452 archivos Markdown: 407 bajo `docs/`, de los cuales 208 están activos y 199 archivados; 45 quedan fuera de `docs/`. En el SHA base `5231271` eran 440/395/196/199. El conteo es inventario de archivos, no certificación de que cada documento activo haya recibido una edición. La cobertura concreta y las limitaciones constan en el informe final.

## 7. Reglas para agentes y colaboradores

- Antes de modificar un tema, leer su fuente normativa y el registro de decisiones/gates relacionado.
- Buscar referencias contradictorias en el árbol; no limitarse al archivo principal.
- Preferir enlaces a la fuente oficial antes que duplicar cifras o contratos.
- No cambiar código, migraciones aplicadas, permisos, visibilidad, secretos, proveedores, despliegues o reglas de producto en una tarea documental.
- No hacer merge directo ni trabajar en `main` salvo autorización explícita del propietario. Una autorización de documentación no autoriza merges de código ni despliegues.
- No reescribir snapshots históricos para adaptarlos a hechos posteriores.
- En cada entrega documental, verificar enlaces relativos, duplicados de secciones, fechas, SHA, estados y diff completo. Si no se ejecuta un verificador, declarar NOT TESTED.

## 8. Mantenimiento y salida esperada

Cada cambio de decisión actualiza DECISION_LOG y su fuente normativa. CURRENT_STATUS se actualiza cuando cambie el HEAD integrado, una prueba verificada, un parámetro aprobado, un gate o un estado de implementación. DOCS/README debe seguir siendo un índice, no una segunda copia del contenido.

**Resultado esperado:** el lector puede encontrar una sola regla vigente por dominio, distinguir claramente objetivo de implementación actual y localizar la prueba exacta que respalda cada afirmación de verificación.
