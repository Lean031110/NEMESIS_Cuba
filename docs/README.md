# Índice y organización documental — NÉMESIS CUBA

**Última revisión documental:** 2026-12-28 (America/Havana).
**Corte inspeccionado:** `Lean031110/NEMESIS_Cuba` es público; rama predeterminada `main`; HEAD `d1a0ccd544dacbda7a48448fe2db0c02d40f7abc` (2026-12-29). `main` contiene las migraciones SQL `0001`–`0032` y la fase 2 de interiores (#155). El estado integrado y la evidencia se resumen en [CURRENT_STATUS](status/CURRENT_STATUS.md); el mapa por dominio está en [DOMAIN_IMPLEMENTATION_MAP](status/DOMAIN_IMPLEMENTATION_MAP.md); PR, ramas, CI y despliegues deben verificarse en GitHub para el SHA consultado.
**Decisiones visuales:** `VIS-001` (prefabs compartidos y viviendas) es canónica y parcial. `VIS-002` (proyección isométrica 2.5D, rombo 2:1, 32×16) está **aprobada como dirección visual y no implementada**; fuente: [Dirección de arte isométrica](design/ISOMETRIC_PIXEL_ART_DIRECTION.md).
**Recuento real de esta rama:** 452 Markdown versionados; 407 bajo `docs/`; 208 activos; 199 en `docs/archive/`. En el SHA base `5231271` eran 440/395/196/199. No se declara lectura íntegra de los 208.

Este índice es la puerta de entrada. Indica qué documento manda en cada dominio, en qué estado está cada pieza y cómo leer el corpus sin contradicciones.

**Precedencia y mantenimiento:** lee primero [Gobernanza documental y fuentes oficiales](DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md). Ese documento establece la única fuente por dominio, la diferencia entre decisión aprobada e implementación real y el tratamiento de informes históricos. [CURRENT_STATUS](status/CURRENT_STATUS.md) es el corte operativo actual; este índice solo localiza documentos.

## 1. Por dónde empezar

Repositorio de producción (público): [`Lean031110/NEMESIS_Cuba`](https://github.com/Lean031110/NEMESIS_Cuba). Este expediente se importó desde `Lean031110/NEMESIS_MCA`; la trazabilidad está en [`MIGRATION.md`](../MIGRATION.md).

| Si eres… | Lee en este orden |
|---|---|
| Propietario o revisor | Gobernanza documental → CURRENT_STATUS → DECISION_LOG → este índice → fuentes canónicas del dominio → evidencia necesaria |
| Agente nuevo | `../AGENTS.md` → Gobernanza documental → CURRENT_STATUS → DECISION_LOG → `../AGENT_GUIDE.md` → `../MASTER_PROMPT.md` como suplementos → fuente canónica de la tarea → contratos, parámetros y pruebas afectados |
| Persona que va a implementar | 03 → 07 → 12 → 25 → 32 → 39 → 40 → 42 → 44 → 45 → 46 → 47 → 48 → 49 → 51 → 52 → 53 |
| Diseño de contenido | 01 → 14 → 16 → 28 → 29 → 30 → 34 |
| Economía | 04 → 25 → 31 → 37 → 41 |
| Comunidad y moderación | 06 → 17 → 19 → 33 → 36 |
| Legal y privacidad | 06 → 10 → `research/SOURCES.md` → 41 |

## 2. Registro completo de documentos

La especificación [47 — Interfaz de NÉMESIS CUBA](ux/47_GAME_INTERFACE_AND_VISUAL_SPECIFICATION.md) es la fuente de componentes, sistema visual, responsive, accesibilidad y estados de UI. [UX-001 — Mundo fullscreen, HUD y teléfono](ux/UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md) define la composición objetivo del mundo y el centro de aplicaciones; es una especificación de producto y no prueba por sí misma que ya esté implementada. La precedencia global está en [Gobernanza documental](DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md); el estado de `main` está en [CURRENT_STATUS](status/CURRENT_STATUS.md). La línea base de arquitectura está en [48](implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md); el prompt operativo está en [49](implementation/49_AGENT_IMPLEMENTATION_PROMPT.md).

Leyenda de estado documental: **CANÓNICO** (fuente normativa vigente del dominio), **CONTEXTO** (histórico o de apoyo; no prevalece), **AUDITORÍA** (revisión de coherencia), **OPERACIÓN** (procedimientos internos; su configuración/estado se verifica aparte).

### Producto y diseño

| — | Gobernanza documental y fuentes oficiales | Precedencia, fuente por dominio, estados y tratamiento de snapshots | CANÓNICO |
| ID | Documento | Dominio | Estado |
|---|---|---|---|
| 01 | Visión del juego y GDD | Producto, fantasía, entrada, alcance | CANÓNICO |
| 02 | Sistemas, módulos y mecánicas | Catálogo de módulos y bucles | CANÓNICO (monedas: ver 25) |
| 13 | Plano maestro de ampliación | Integración de sistemas | CANÓNICO |
| 23 | Auditoría integral de coherencia | Revisión de diseño F0 al corte 2026-12-02 | HISTORICAL_SNAPSHOT (AUDITORÍA) |
| 28 | Experiencia, sitio público, ciudades y apps | UX de producto | CANÓNICO |
| 34 | Manuales, tutoriales y ayuda | Contenido de ayuda | CANÓNICO |
| 35 | Auditoría integrada y gates de publicación | Matriz documental y gates al corte 2026-12-02 | HISTORICAL_SNAPSHOT (AUDITORÍA) |

### Arquitectura y datos

| ID | Documento | Dominio | Estado |
|---|---|---|---|
| 03 | Arquitectura técnica | Phaser, Fastify, PostgreSQL y autoridad | CANÓNICO |
| 07 | Tiempo real, calendario y scheduler | Reloj y tareas durables | CANÓNICO |
| 08 | Modularidad y continuidad | Despliegues y módulos | CANÓNICO |
| 12 | Modelo de dominio | Entidades y persistencia | CANÓNICO |
| 26 | Motor web, simulación, NPC y clima | Motor y simulación | CANÓNICO |
| 27 | Evaluación y decisión Phaser 4 | Decisión NC-068; benchmark de aceptación | CANÓNICO / AUDITORÍA |
| 32 | Servidor, IA, NPC y rendimiento | Presupuesto técnico | CANÓNICO |
| 39 | Carga, conectividad y errores | Estados del cliente | CANÓNICO (ux/) |
| 47 | Especificación integral de interfaz | Portal, HUD, teléfono, responsive y accesibilidad | CANÓNICO (ux/) |
| 40 | GitHub, CI y web de pruebas | Staging y previews | CANÓNICO (operations/) |
| 44 | Registro de parámetros y gates | Valores y configuración | CANÓNICO (status/) |
| 45 | Contrato e integración de módulos | Estándar de ingeniería | CANÓNICO (architecture/) |
| VIS-001 | Sistema visual compartido del mundo y niveles de vivienda | Assets territoriales, estructuras comunes y fachadas/interiores residenciales | CANÓNICO · PARCIAL (architecture/) |
| — | Prompt de implementación IA nativa sin LLM | Fases, gates y límites de implementación | PROMPT OPERATIVO (implementation/) |
| — | Conversaciones NPC escritas y contextuales | Intents, contenido, selección y pruebas | PROPUESTA · SPECIFIED (architecture/) |
| — | Integraciones tecnológicas opcionales del mundo 2D | Recast Navigation JS y EffekseerForWeb; gates y límites de uso | OPTIONAL · EVALUATION (architecture/) |
| 46 | Base jugable y guía de ejecución | Implementación del prototipo | IMPLEMENTADO (implementation/) |
| 48 | Línea base técnica y decisiones cerradas | Arquitectura de producción y orden de fases | CANÓNICO (implementation/) |
| 49 | Prompt operativo del agente | Instrucciones de implementación | CANÓNICO (implementation/) |
| 50 | Auditoría final del repositorio | Preparación y riesgos al corte 2026-12-02 | HISTORICAL_SNAPSHOT (status/) |
| 51 | Auditoría de reutilización del prototipo | Matriz KEEP/REFACTOR/REWRITE/DISCARD con evidencia | CANÓNICO (implementation/) |
| 52 | Matriz de trazabilidad de requisitos | IDs estables requisito→módulo→API/evento→permiso→parámetro→test | CANÓNICO (implementation/) |
| 53 | Fase A: fundación del repositorio y CI | Entrega inicial y evidencia local del 2026-12-03 | HISTORICAL_SNAPSHOT (implementation/) |
| 54 | Auditoría del titular de Fase A | Hallazgos y gates al corte 2026-12-03 | HISTORICAL_SNAPSHOT (AUDITORÍA) |
| — | Prompt operativo de movimiento, cámara y reloj continuo | Instrucciones de implementación y aceptación NC-101–NC-105 | CANÓNICO (implementation/) |
| 69 | P1.1: atomicidad, reloj y readiness | Evidencia PG17/18 de la entrega original | HISTORICAL_SNAPSHOT (status/) |
| 70 | P2: movimiento autoritativo | Evidencia de movimiento cardinal P2 en zona TEST_ONLY | HISTORICAL_SNAPSHOT (status/) |
| 71 | Contrato de API de movimiento | Rutas/cabeceras P2 cardinal conservadas como legado TEST_ONLY; NC-103 destino integrada en main mediante #110/0031 | LEGACY_CONTRACT (architecture/) |
| — | Mundo persistente: tiempo continuo, movimiento por destino, proximidad y cámara | Decisiones NC-101–NC-105; reloj, input, rutas, interacciones, cámara y zoom | CANÓNICO; decisiones e implementación deben contrastarse con CURRENT_STATUS y pruebas de main (architecture/) |
| 72 | Informe de entrega P1.1 + P2 + P2.1 | SHAs, CI y estados de su corte | HISTORICAL_SNAPSHOT (status/) |
| — | VIS-002 — Dirección de arte isométrica pixel art | Proyección 2.5D, tile 2:1 y separación renderizador/lógica | CANÓNICO · NO IMPLEMENTADO (design/) |
| — | Producción digital de la marca | Checklist de integración y QA; `brand/BRAND.md` sigue siendo la única fuente de emblema, paleta y tipografía | COMPLEMENTARIO (design/) |
| — | UX-001 — Mundo fullscreen, HUD y teléfono | Resultado de producto aprobado; estado SPECIFIED/pendiente de implementación | CANÓNICO · SPECIFIED (ux/) |
| — | AI-001 — Arquitectura de inteligencias sin LLM | Reglas, determinismo, autoridad y estado de subsistemas | CANÓNICO · SPECIFIED · PARCIAL (architecture/) |
| — | Herramientas MCP para agentes | Investigación, seguridad, licencias y gates de herramientas de desarrollo | INVESTIGACIÓN · NO RUNTIME (research/) |
| 73 | Identidad propia de jugador | Cuenta, personaje, sesiones y correo | IMPLEMENTED / VERIFIED (architecture/) |
| 74 | Verificación visual en navegador | Evidencia Chromium del SHA indicado | HISTORICAL_SNAPSHOT (status/) |
| 75 | Implementación de identidad y mundo | Rutas, flujo y seguridad | IMPLEMENTED (architecture/) |
| 76 | Validación E2E real | Recorrido y capturas del SHA indicado | HISTORICAL_SNAPSHOT (status/) |
| 85 | Cierre de la experiencia de dos jugadores | Amistad, chat WS, no leídos, bloqueo, E2E y límites | VALIDATED en rama (status/) |

| 63 | Auditoría inicial y baseline del World Kernel | Diagnóstico, reutilización y primer incremento del Kernel | IMPLEMENTACIÓN / AUDITORÍA |
| 64 | Laboratorio causal del World Kernel | Cadena TEST_ONLY energía→fábrica→inventario→mercado→hogar→indicadores→gobierno | IMPLEMENTACIÓN / EVIDENCIA |

### Mundo, vida y servicios

| ID | Documento | Dominio | Estado |
|---|---|---|---|
| 05 | Mundo, mapa y provincias | Geografía y parcelas | CANÓNICO |
| 14 | Personaje, vida, vivienda y familia | Necesidades y hogar | CANÓNICO |
| 16 | Movimiento, transporte y logística | Viajes y carga | CANÓNICO |
| 18 | Teléfono, PWA y notificaciones | Cliente y avisos | CANÓNICO |
| 29 | Misiones, eventos, encuestas y elecciones | Contenido vivo | CANÓNICO |
| 30 | Vivienda, hogar y energía | Fachadas, unidades, red eléctrica | CANÓNICO |
| 36 | Social, amistades, grupos y fiestas | Comunidad | CANÓNICO (social/) |

### Economía, banca y monetización

| ID | Documento | Dominio | Estado |
|---|---|---|---|
| 04 | Economía, banca y Estado inteligente | Política económica | CANÓNICO |
| 15 | Monedas, premium y azar | Referencia histórica | CONTEXTO (supersedido por 25) |
| 25 | CUP, NEM, CUP-R, CADECA y mercados | Tres saldos y mercados | CANÓNICO |
| 31 | Mercados, cadenas, impuestos, bodega y remesas | Circuitos económicos | CANÓNICO |
| 37 | Némesis Bank: cuentas, ahorro y préstamos | Banca comercial | CANÓNICO (economy/) |
| 41 | Ingresos sin pay-to-win | Monetización | CANÓNICO (economy/) |

### Personas, seguridad y operación

| ID | Documento | Dominio | Estado |
|---|---|---|---|
| 06 | Cuentas, identidad, seguridad y privacidad | Datos personales | CANÓNICO |
| 10 | Investigación jurídica y gobernanza | Legal | CANÓNICO |
| 11 | QA, métricas, equilibrio y anti-exploit | Calidad | CANÓNICO |
| 17 | Red social textual y creadores | Contenido social | CANÓNICO |
| 19 | Administración, seguridad y anti-trampas | Operación | CANÓNICO |
| 20 | La Calle, casino, lotería y dominó | Ocio (bloqueado el azar) | CONTEXTO |
| 21 | Assets, contenido y expansión | Licencias de contenido | CANÓNICO |
| 22 | Backlog vivo y riesgos | Riesgos | CANÓNICO (backlog) |
| 33 | Dashboard, monetización y donaciones | Administración | CANÓNICO |
| 38 | Audio, radio y derechos musicales | Medios | CANÓNICO (audio/) |
| 42 | Checklist de preparación | Evidencia de estados | CANÓNICO (status/) |
| 43 | Revisión diaria y gobernanza | Proceso interno | CANÓNICO (operations/) |

### Registros y anexos

| Documento | Función |
|---|---|
| `DECISION_LOG.md` | Decisiones aprobadas y gates abiertos (incluye nota de colisión NC-074/075) |
| `PRODUCT_IDENTITY_AND_NAME.md` | Significado canónico del nombre, acrónimo ficticio, lema y semilla narrativa |
| `PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md` | Visión de destino, audiencia global, red social, custodia de IP y modelo de apoyo comunitario |
| `research/SOURCES.md` | Registro de fuentes con fecha y uso |
| `research/EXPANSION_RESEARCH_2026-12-02.md` | Investigación de ampliación |
| `status/CURRENT_STATUS.md` | Estado vigente del producto y gates |
| `status/DOMAIN_IMPLEMENTATION_MAP.md` | Mapa por dominio: decisión, contrato, implementación, prueba y pendientes |
| `status/OPEN_PRS_AND_BRANCHES_2026-12-28.md` | Inventario de las 79 PR abiertas (2026-12-29) y su clasificación |
| `audit/DOCUMENTATION_AUDIT_AND_RECONCILIATION_2026-12-28.md` | Auditoría integral, matriz de contradicciones, cobertura y límites |
| `status/85_TWO_PLAYER_EXPERIENCE_CLOSURE.md` | Cierre y evidencia de la experiencia de dos jugadores |
| `status/87_NOTIFICATION_SYSTEM_CLOSURE.md` | Cierre, auditoría y evidencia verificable del sistema de notificaciones NC-022 |
| `status/50_FINAL_REPOSITORY_AUDIT_2026-12-02.md` | Auditoría vigente del repositorio, prototipo, UI y CI |
| `status/DAILY_REVIEW_LOG.md` | Registro diario de revisión |
| `status/CONSISTENCY_REPORT_2026-12-03.md` | Auditoría histórica de coherencia |
| `operations/INSTALL.md` | Instalación y entorno local (anexo de 53) |
| `operations/THREAT_MODEL.md` | Modelo de amenazas inicial por fase (anexo de 53) |
| `operations/CI_SETUP.md` | Plantilla histórica de Fase A; los workflows activos se inspeccionan en `.github/workflows/` |
| `operations/NEON_TEST_DATABASE.md` | Base PostgreSQL Neon aislada, roles mínimos y variables de conexión para agentes/CI |
| `../brand/BRAND.md` | Identidad visual y uso del logotipo |
| `../README.md` | Presentación del producto y lectura obligatoria |
| `../AGENT_GUIDE.md` | Reglas de trabajo para agentes |
| `../MASTER_PROMPT.md` | Prompt maestro de arquitectura |

## 3. Fuentes canónicas por dominio

| Dominio | Manda |
|---|---|
| Visión, fantasía y alcance | 01; ampliación en 13 y 28 |
| Módulos y sistemas | 02; integración en 13 |
| Arquitectura, stack y autoridad | 03 y 48; rendimiento en 32; Phaser en 26/27 |
| Reloj, calendario y tareas | 07 + WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md |
| Cuentas, privacidad y confianza | 06; administración en 19 y 33 |
| Modelo de datos | 12 |
| Monedas, NEM, CUP-R y mercados | 25; circuitos en 31 |
| Banca, ahorro y préstamos | 37; instituciones en 04 |
| Mapa, provincias, perfiles costeros/interiores y parcelas | 05 + VIS-001 |
| Movimiento del jugador, proximidad, cámara y zoom | WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md; transporte en 16 |
| Proyección isométrica 2.5D y producción de pixel art | `design/ISOMETRIC_PIXEL_ART_DIRECTION.md` (VIS-002) |
| Identidad de marca (única fuente) y entrega digital | `../brand/BRAND.md`; checklist complementario en `design/BRAND_IDENTITY_GUIDELINES.md` |
| UX de mundo fullscreen/HUD/teléfono | `ux/UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md` (SPECIFIED, sin asumir implementación) |
| Inteligencias de juego sin LLM | `architecture/AI_ARCHITECTURE.md` y `architecture/NPC_CONVERSATION_CONTENT_SYSTEM.md` |
| Herramientas MCP de desarrollo | `research/AI_AGENT_MCP_TOOLING_2026-12-27.md` (optativas, no runtime) |
| Vivienda, energía y descanso | 30; vida en 14; fachadas y niveles visuales en VIS-001 |
| Transporte y viajes | 16 |
| Empleo, negocios y producción | 02; cadena en 31 |
| Misiones, eventos y elecciones | 29 |
| Social, perfiles y fiestas | 36; creadores en 17 |
| Teléfono, PWA y notificaciones | 18; apps en 28 |
| Ayuda y tutoriales | 34 |
| Assets y dirección visual | 21 y 24; reutilización territorial y categorías residenciales en VIS-001 |
| Audio y radio | 38 |
| Carga, errores y reconexión | 39 |
| Staging, CI y previews | 40; base PostgreSQL de test en `operations/NEON_TEST_DATABASE.md` |
| Monetización y donaciones | 41; operación en 33 |
| Roadmap y aceptación | 09; gates en 35 y 42 |
| Legal | 10; fuentes en `research/SOURCES.md` |
| Parámetros y gates de configuración | 44 |
| Contratos de módulos y APIs | 45 |
| Estado y evidencia | `status/CURRENT_STATUS.md`, `status/42`, `status/DAILY_REVIEW_LOG.md`, `status/50` y auditoría 54 |
| Implementación del prototipo | 46 |
| Auditoría de reutilización del prototipo | 51 |
| Requisitos con IDs estables y trazabilidad de pruebas | 52 |
| Línea base técnica y orden de fases | 48 |
| Prompt de desarrollo | 49 |
| Auditoría vigente | 50 |

## 4. Precedencia ante conflictos

1. `DECISION_LOG.md` para decisiones aprobadas, supersesiones y su historial.
2. Documento canónico más reciente del dominio (tabla anterior).
3. Documentos de contexto y auditorías anteriores quedan como historia; si contradicen, se corrigen o se etiquetan como supersedidos.
4. Backlog, propuestas y borradores no son decisiones aprobadas.
5. Ninguna afirmación externa (ley, tarifa, dato geográfico) vale sin fuente registrada y fecha de verificación.

Los informes `status/50`, `CONSISTENCY_REPORT_2026-12-03`, los informes de ramas y las auditorías fechadas son **HISTORICAL_SNAPSHOT**. Ninguno sustituye CURRENT_STATUS ni la fuente canónica de su dominio.

## 5. Regla de estado

`SPECIFIED` ≠ `IMPLEMENTED` ≠ `VERIFIED` ≠ `APPROVED_FOR_RELEASE`.

- **SPECIFIED:** descrito en documentos; no existe código.
- **IMPLEMENTED:** código localizado en una rama concreta.
- **VERIFIED:** pruebas reproducibles PASS con evidencia enlazada.
- **APPROVED_FOR_RELEASE:** seguridad, privacidad, licencia, legalidad y operación aceptadas.

El estado de `main` se determina por el código y las pruebas vinculadas a su SHA, no por el número de una PR. Al corte 2026-12-29, `main` tiene HEAD `d1a0ccd5` y migraciones SQL `0001`–`0032`; véase [CURRENT_STATUS](status/CURRENT_STATUS.md). Los incrementos integrados (portal, identidad, teléfono, chat, notificaciones, territorio, NPC, misiones, economía, movimiento por destino, reloj continuo y fase 2 de interiores) no equivalen a un mundo nacional completo ni a un release desplegado. La geografía nacional ampliada, la dirección visual isométrica completa, Android/APK y otras capacidades continúan en sus PR/ramas y no deben presentarse como integradas. Los pagos reales, la distribución de assets y los parámetros TEST_ONLY permanecen sujetos a sus gates.

## 6. Árbol de carpetas

```text
games/nemesis-cuba/   (expediente de origen, en NEMESIS_MCA)
  README.md            presentación del producto
  AGENT_GUIDE.md       reglas obligatorias de trabajo
  MASTER_PROMPT.md     prompt maestro
  brand/               identidad canónica, emblema histórico actual y futuros exports aprobados
  docs/
    01..35             documentos numerados (se conservan en la raíz por enlaces históricos)
    architecture/      45 (contratos de módulos)
    audio/             38
    economy/           37, 41
    social/            36
    ux/                39, 47
    operations/        40, 43, INSTALL, THREAT_MODEL
    research/          fuentes e investigación
    status/            42, 44 (parámetros), estado y revisión diaria
    implementation/    46, 48, 49, 51, 52, 53, 54
  app/                 prototipo de referencia; permanece en la rama fuente NEMESIS_MCA y no se copió en esta migración documental
```

Los documentos 01–35 permanecen en la raíz de `docs/` para no romper enlaces. Las carpetas agrupan las especificaciones 36–45 por dominio y los anexos operativos.

## 7. Novedades de la revisión 2026-12-03

> **HISTORICAL_SNAPSHOT.** Esta sección registra una entrega documental/migración del 2026-12-03; sus ramas, recuentos, PR y estados de CI son los observados entonces. No sustituyen el inventario de `main` del 2026-12-17.

- Índice reconstruido con registro 01–46 y estados documentales.
- Documento 02 armonizado con el modelo de tres saldos (25) y con la separación Némesis Bank / BCN / Tesorería (04, 37).
- Decisiones NC-064 a NC-066: autorización del prototipo local, su stack y la puerta de entrada documental.
- Nuevo `docs/implementation/46` con la base jugable, su evidencia y sus límites.
- Nuevo `docs/status/CONSISTENCY_REPORT_2026-12-03.md` con hallazgos y correcciones.
- Nuevo `brand/` con el primer logotipo original y su guía de uso.
- Se conservan los documentos 44 (parámetros) y 45 (contratos de módulos) incorporados en la misma fecha por la revisión documental paralela.

## 8. Novedades de la entrega de Fase A (2026-12-03, rama feature/phase-a-foundation)

> **HISTORICAL_SNAPSHOT.** La afirmación «no hay workflow activo», PR #1 Draft y el estado del lockfile/Compose pertenecen a esa entrega inicial; no describen el estado actual. Los workflows presentes y su resultado se consultan directamente en `.github/workflows/` y GitHub Actions.

- Verificación del repositorio y de la migración documental (corrección de dos filas duplicadas del índice; hallazgo DOC-02).
- Restauración de los 8 `README.md` de subcarpeta que faltaban en la migración, con corrección de precedencia en dos (NC-068 Phaser y NC-072 Workers Builds; ver 53 §6).
- Nuevo `docs/implementation/51` — auditoría de reutilización del prototipo con matriz KEEP/REFACTOR/REWRITE/DISCARD y evidencia directa.
- Nuevo `docs/implementation/52` — matriz de trazabilidad de requisitos con IDs estables (REQ-A-001…REQ-SYS-011).
- Nuevo `docs/implementation/53` — entrega de Fase A: estructura, plantilla CI, licencia/avisos, base de pruebas y criterios de aceptación.
- PR #1 sigue en Draft; la revisión del titular y los bloqueos de CI/lockfile/Compose están registrados en `docs/implementation/54`.
- Decisiones nuevas NC-074 a NC-078 registradas en `DECISION_LOG.md`.
- Andamiaje del monorepo en `apps/`, `services/`, `packages/`, `db/migrations`, `tests` y `assets`. La CI de GitHub Actions solo tiene plantilla en esta entrega: no hay workflow activo (NC-079).

## 9. Navegación por tema

- **¿Cómo gana dinero un jugador?** 02 §2, 14, 31.
- **¿Qué puede comprar con NEM?** 25 §2 y §12, 41.
- **¿Cómo se evita el pay-to-win?** 25, 41, NC-055.
- **¿Cómo funciona el reloj y el descanso?** 07, 14 §9 y `architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` (NC-101/102); valores numéricos en doc 44.
- **¿Qué pasa si el jugador se desconecta?** 07 §5, 14 §2, 39.
- **¿Qué edificios y apps debe haber?** 28 §4 y §5.
- **¿Qué assets comparten las ciudades y cómo se ven las viviendas?** VIS-001; implementación funcional de vivienda en 14 y 30.
- **¿Qué está implementado hoy?** `status/CURRENT_STATUS.md`, código de `main` y checks reproducidos sobre su SHA. Doc 42 conserva criterios y marcas de cortes anteriores; doc 44 gobierna parámetros.
- **¿Qué falta antes de producción?** `status/CURRENT_STATUS.md`, gates aprobados del doc 44 y checklist 42 actualizada con evidencia.
- **¿Qué se reutiliza del prototipo?** 51.
- **¿Dónde están los requisitos con IDs estables?** 52.

## 10. Árbol canónico de implementación (actualizado)

~~~text
NEMESIS_Cuba/                 # raíz del repositorio público de producción
├── README.md
├── AGENTS.md                    # reglas obligatorias para agentes
├── CLAUDE.md                    # delega en AGENTS.md
├── AGENT_GUIDE.md
├── MASTER_PROMPT.md
├── brand/                       # marca original y guía
├── apps/                        # React/Vite: web del jugador y admin
├── services/                    # API Fastify modular y worker duradero
├── packages/                    # config, contratos, dominio y design-system compartido
├── db/migrations/               # migraciones SQL versionadas 0001–0032 en main (corte 2026-12-28)
├── tests/                       # pruebas transversales
├── assets/                      # recursos con licencias registradas
└── docs/
    ├── design/                   # sistema visual compartido
    ├── 01–35*.md                 # visión, sistemas, auditorías y dominios iniciales
    ├── social/                   # 36
    ├── economy/                  # 37, 41
    ├── audio/                    # 38
    ├── ux/                       # 39, 47
    ├── operations/               # 40, 43, INSTALL, THREAT_MODEL
    ├── status/                   # 42, 44, 50 y estado/registro/auditorías
    ├── architecture/             # 45
    ├── implementation/           # 46, 48, 49, 51, 52, 53, 54
    └── research/                 # fuentes e investigación
~~~

Este es el árbol raíz del repositorio público de producción `Lean031110/NEMESIS_Cuba`. El prototipo `app/` permanece como referencia en el repositorio padre `Lean031110/NEMESIS_MCA`; no se confunde con las apps productivas del monorepo.


## 11. Entorno de base de datos de pruebas (2026-12-05)

La infraestructura de prueba PostgreSQL ya está creada en Neon: rama `testing`, base vacía `nemesis_cuba_test`, rol de aplicación `nemesis_test_app` y rol de migraciones `nemesis_test_migrator`. La guía operativa y los límites de seguridad están en [operations/NEON_TEST_DATABASE.md](operations/NEON_TEST_DATABASE.md). La instancia es PostgreSQL 18.7; los secretos de GitHub Actions y la integración con las migraciones del backend siguen pendientes. Esto no habilita ni modifica producción.

## Entrega P1.1 + P2 (2026-12-07)

Informe de publicación, equivalencia de árboles, resultados de GitHub Actions y estados reales:
`docs/status/72_DELIVERY_REPORT_P1_P2.md`.

## Documentos de administración (2026-12-18)

| Documento | Contenido |
|---|---|
| `architecture/ADMINISTRATION.md` | autorización administrativa, MFA, CSRF y rutas del panel |
| `architecture/ADMIN_OPERATIONS.md` | moderación de chat, canales, jugadores, seguridad, auditoría y funciones pendientes |
| `architecture/CHAT.md` | chat, canales, moderación y auditoría desde `/admin` |

## Documentos de la entrega backend 2026-12-07

| Documento | Contenido |
|---|---|
| `audit/REPOSITORY_STATUS.md` | estado real, evidencia y bloqueos |
| `audit/BRANCH_INVENTORY.md` | ramas, PRs y orden de integración |
| `audit/INTEGRATION_EVIDENCE_2026-12-07.md` | evidencia reproducible de la suite |
| `architecture/SYSTEM_ARCHITECTURE.md` | arquitectura y capas |
| `architecture/KERNEL.md` | kernel y contratos |
| `architecture/SERVICE_CATALOG.md` | servicios implementados/parciales/pendientes |
| `architecture/DEPENDENCY_GRAPH.md` | dependencias y eventos |
| `architecture/AI_ARCHITECTURE.md` | diseño de NPC e IA; implementación parcial |
| `architecture/FRONTEND_CONTRACT.md` | contrato para el frontend |
| `notifications/README.md` | centro de notificaciones, chat, API, preferencias y evidencia NC-022 |
| `api/NOTIFICATIONS_OPENAPI.yaml` | contrato OpenAPI de la bandeja persistente |
| `audit/NOTIFICATION_SYSTEM_AUDIT_2026-12-08.md` | auditoría de PR #1/#11/#14 y estrategia de integración |
| `database/DATABASE_ARCHITECTURE.md` | migraciones y esquema |
| `economy/ECONOMY_MODEL.md` | monedas, CADECA, ciclos e invariantes |
| `economy/ACCOUNTING.md` | doble partida y reglas contables |
| `economy/85_LIVING_NATIONAL_ECONOMY_ARCHITECTURE.md` | arquitectura de la economía nacional viva |
| `economy/86_PRODUCTION_COMPANIES_EMPLOYMENT_AND_HOUSEHOLDS.md` | producción, empresas, empleo y hogares |
| `economy/87_LOGISTICS_PRICES_FOREIGN_TRADE_AND_INDICATORS.md` | logística, precios, comercio exterior e indicadores |
| `economy/88_ECONOMY_WORLD_TEST_AND_BENCHMARK_REPORT.md` | pruebas y benchmark de la economía viva |
| `economy/89_ECONOMY_WORLD_LIMITATIONS_AND_PENDING_DECISIONS.md` | límites y parámetros `TEST_ONLY` |
| `economy/90_OMEGA_ECONOMY_FINAL_INTEGRATION_REPORT.md` | informe final y estado de integración |
| `economy/91_OMEGA_II_HARDENING_AND_FUNCTIONAL_CLOSURE.md` | endurecimiento OMEGA II y cierre funcional |
| `testing/TEST_STRATEGY.md` | niveles y comandos |
| `testing/TEST_MATRIX.md` | resultados y brechas |
| `operations/LOCAL_DEVELOPMENT.md` | arranque local y demo |
| `operations/CLOUDFLARE_DEPLOYMENT.md` | preparación de despliegue |
| `roadmap/PHASES_AND_ACCEPTANCE.md` | fases y criterios |


## 11. Novedad documental — 2026-12-09

- Se incorpora `VIS-001`, fuente canónica para los assets comunes entre provincias/municipios, los perfiles ambientales `INLAND`/`COASTAL`, las estructuras equivalentes y las cinco categorías exteriores de vivienda.
- Se armonizan las especificaciones 05, 14, 21, 24, 28, 30 y 48, además de las instrucciones de AGENT_GUIDE y MASTER_PROMPT.
- VIS-001 está **SPECIFIED**, no IMPLEMENTED ni VERIFIED. Los precios, umbrales, geometrías, dimensiones finales y licencias concretas siguen sujetos a sus fuentes y gates correspondientes.
- Entrega del sistema territorial (rama `feature/national-territory-frontend`): el catálogo de la PR #37 se consume como paquete estático validado, con explorador nacional, fichas, estados de disponibilidad, plantillas de escena y ficha propia del municipio especial. Detalle y evidencia en [world-content/CLIENT_INTEGRATION.md](world-content/CLIENT_INTEGRATION.md) y en la [segunda pasada](status/88_NATIONAL_TERRITORY_PASS2.md). El territorio de origen ya tiene contrato aditivo, CSRF y pruebas; VIS-001 sigue parcial porque faltan las cinco fachadas de vivienda.


## Investigación añadida el 2026-12-27

- [Repositorios gratuitos de GitHub para el juego](research/GITHUB_RESOURCES_2026-12-27.md): herramientas de mapas y pixel art, packs CC0, iconografía, audio, límites territoriales y utilidades de rendimiento.
- [Integraciones tecnológicas opcionales](architecture/OPTIONAL_GAME_TECHNOLOGY_INTEGRATIONS.md): contratos y gates para Recast Navigation JS y EffekseerForWeb. Ninguna se carga en producción por defecto.

## 12. Novedades de la reconciliación 2026-12-28

- Corte actualizado a `main@d1a0ccd5`; migraciones `0001–0032`.
- Integradas en `main`: #110, #114, #123, el squash de #122 y el squash de #155 (fase 2 de interiores). #141 está cerrada sin fusión, sustituida por #155.
- Documentos destacados: [DOMAIN_IMPLEMENTATION_MAP](status/DOMAIN_IMPLEMENTATION_MAP.md), [OPEN_PRS_AND_BRANCHES_2026-12-28](status/OPEN_PRS_AND_BRANCHES_2026-12-28.md), [auditoría integral](audit/DOCUMENTATION_AUDIT_AND_RECONCILIATION_2026-12-28.md), [VIS-002](design/ISOMETRIC_PIXEL_ART_DIRECTION.md), [UX-001](ux/UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md), [MCP](research/AI_AGENT_MCP_TOOLING_2026-12-27.md), [arquitectura AI-001](architecture/AI_ARCHITECTURE.md), [conversación NPC](architecture/NPC_CONVERSATION_CONTENT_SYSTEM.md), [prompt de implementación IA](implementation/AI_NATIVE_SYSTEMS_NO_LLM_IMPLEMENTATION_PROMPT.md), [sistema de interiores](art/INTERIORS_SYSTEM.md) y [plan de la siguiente fase](art/NEXT_PHASE_PLAN.md).
- La cámara 3/4 de NC-028 queda como referencia histórica; VIS-002 solo cambia el renderizado y no altera coordenadas, pathfinding, colisiones ni movimiento autoritativo.
- El emblema oficial es una palma centrada con sol detrás, sin letras ni monograma NC. El PNG histórico de `main` no es la marca aprobada; la sustitución sigue pendiente en #144.
