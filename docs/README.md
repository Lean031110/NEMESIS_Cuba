# Índice y organización documental — NÉMESIS CUBA

**Última revisión documental:** 2026-12-10 (America/Havana).
**Estado del repositorio comprobado en esta revisión:** `Lean031110/NEMESIS_Cuba` es público y su rama predeterminada es `main` @ `71e9eae` (2026-12-10). El CI de `main` está en verde (5/5 workflows) y la batería local completa pasa; la evidencia está en `audit/TEST_EVIDENCE_2026-12-10.md`. Los estados de otras PR, CI y despliegues son dinámicos y deben comprobarse en GitHub; este índice no los declara como vigentes.
**Decisión visual incorporada:** `VIS-001` quedó registrada en `main` el 2026-12-09. La especificación canónica es [Sistema visual compartido del mundo y niveles residenciales](architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md).

Este índice es la puerta de entrada. Indica qué documento manda en cada dominio, en qué estado está cada pieza y cómo leer el corpus sin contradicciones.

## 1. Por dónde empezar

Repositorio de producción (público): [`Lean031110/NEMESIS_Cuba`](https://github.com/Lean031110/NEMESIS_Cuba). Este expediente se importó desde `Lean031110/NEMESIS_MCA`; la trazabilidad está en [`MIGRATION.md`](../MIGRATION.md).

| Si eres… | Lee en este orden |
|---|---|
| Propietario o revisor | Este índice → 01 → PRODUCT_IDENTITY_AND_NAME → PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY → 09 → 35 → 42 → 48 → 49 → 46 → 23 (auditoría) |
| Agente nuevo | `../AGENT_GUIDE.md` → `../MASTER_PROMPT.md` → este índice → 01 → 02 → 03 → 05 → 14 → 21 → 24 → architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md → 25 → 28 → 30 → 42 → 44 → 45 → 47 → operations/NEON_TEST_DATABASE.md → 48 → 49 → 51 → 52 → 53 |
| Persona que va a implementar | 03 → 07 → 12 → 25 → 32 → 39 → 40 → 42 → 44 → 45 → 46 → 47 → 48 → 49 → 51 → 52 → 53 |
| Diseño de contenido | 01 → 14 → 16 → 28 → 29 → 30 → 34 |
| Economía | 04 → 25 → 31 → 37 → 41 |
| Comunidad y moderación | 06 → 17 → 19 → 33 → 36 |
| Legal y privacidad | 06 → 10 → `research/SOURCES.md` → 41 |

## 2. Registro completo de documentos

La especificación visual y funcional integral de interfaz está en [47 — Interfaz de NÉMESIS CUBA](ux/47_GAME_INTERFACE_AND_VISUAL_SPECIFICATION.md) y es canónica para portal, HUD, teléfono, responsive, accesibilidad y estados visuales. La línea base de arquitectura y las decisiones cerradas están en [48](implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md); el prompt operativo está en [49](implementation/49_AGENT_IMPLEMENTATION_PROMPT.md).

Leyenda de estado documental: **CANÓNICO** (fuente vigente del dominio), **CONTEXTO** (histórico o de apoyo; no prevalece), **AUDITORÍA** (revisión de coherencia), **OPERACIÓN** (procesos internos).

### Producto y diseño

| ID | Documento | Dominio | Estado |
|---|---|---|---|
| 01 | Visión del juego y GDD | Producto, fantasía, entrada, alcance | CANÓNICO |
| 02 | Sistemas, módulos y mecánicas | Catálogo de módulos y bucles | CANÓNICO (monedas: ver 25) |
| 13 | Plano maestro de ampliación | Integración de sistemas | CANÓNICO |
| 23 | Auditoría integral de coherencia | Revisión | AUDITORÍA |
| 28 | Experiencia, sitio público, ciudades y apps | UX de producto | CANÓNICO |
| 34 | Manuales, tutoriales y ayuda | Contenido de ayuda | CANÓNICO |
| 35 | Auditoría integrada y gates de publicación | Precedencia y release | AUDITORÍA / CANÓNICO en gates |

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
| VIS-001 | Sistema visual compartido del mundo y niveles de vivienda | Assets territoriales, estructuras comunes y fachadas/interiores residenciales | CANÓNICO (architecture/) |
| 46 | Base jugable y guía de ejecución | Implementación del prototipo | CONTEXTO (implementation/) |
| 48 | Línea base técnica y decisiones cerradas | Arquitectura de producción y orden de fases | CANÓNICO (implementation/) |
| 49 | Prompt operativo del agente | Instrucciones de implementación | CANÓNICO (implementation/) |
| 50 | Auditoría final del repositorio (2026-12-02) | Preparación, riesgos y gates históricos | CONTEXTO (status/) |
| 51 | Auditoría de reutilización del prototipo | Matriz KEEP/REFACTOR/REWRITE/DISCARD con evidencia | CANÓNICO (implementation/) |
| 52 | Matriz de trazabilidad de requisitos | IDs estables requisito→módulo→API/evento→permiso→parámetro→test | CANÓNICO (implementation/) |
| 53 | Fase A: fundación del repositorio y CI | Entrega, evidencia local y criterios de aceptación | CONTEXTO (implementation/) |
| 54 | Auditoría del titular de Fase A | Hallazgos, correcciones, gates y secuencia de continuación | CONTEXTO (implementation/) |
| 58 | Contrato del núcleo runtime | Módulos, comandos, queries y eventos | CANÓNICO (implementation/) |
| 59 | Auditoría de fundación y evidencia P1 | Evidencia histórica | CONTEXTO (status/) |
| 60 | Baseline de endurecimiento del runtime | Evidencia histórica | CONTEXTO (status/) |
| 61 | Revisión de contabilidad e identidad | Auditoría | CONTEXTO (reviews/) |
| 62 | Evidencia de endurecimiento del runtime | Evidencia histórica | CONTEXTO (status/) |
| 63 | Auditoría inicial y baseline del World Kernel | Diagnóstico, reutilización y primer incremento del Kernel | IMPLEMENTACIÓN / AUDITORÍA |
| 64 | Laboratorio causal del World Kernel | Cadena TEST_ONLY energía→fábrica→inventario→mercado→hogar→indicadores→gobierno | IMPLEMENTACIÓN / EVIDENCIA |
| 66 | P0: lease, CI e integración | Evidencia histórica | CONTEXTO (status/) |
| 67 | Plan de integración de ramas (2026-12-06) | Plan histórico | CONTEXTO (status/) |
| 68 | P1: servicios y worker | Evidencia histórica | CONTEXTO (status/) |
| 69 | P1.1: atomicidad, reloj y readiness | Correcciones y evidencia PG17/18 | VERIFIED en laboratorio (status/) |
| 70 | P2: movimiento autoritativo | Servidor, identidad, Phaser 4 y límites | IMPLEMENTED / VERIFIED (status/) |
| 71 | Contrato de API de movimiento | Rutas, cabeceras, códigos y flujo | IMPLEMENTED (architecture/) |
| 72 | Informe de entrega P1.1 + P2 + P2.1 | SHAs, CI y estados separados | CONTEXTO (status/) |
| 73 | Identidad propia de jugador | Cuenta, personaje, sesiones y correo | IMPLEMENTED / VERIFIED (architecture/) |
| 74 | Verificación visual en navegador | Estado y método | CONTEXTO (status/) |
| 75 | Implementación de identidad y mundo | Rutas, flujo y seguridad | IMPLEMENTED (architecture/) |
| 76 | Validación E2E real (2026-12-07) | Recorrido, capturas y resultados | CONTEXTO (status/) |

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
| 77 | Auditoría económica y estado actual | Economía implementada | CONTEXTO (economy/) |
| 78 | Arquitectura del núcleo económico y ledger | Ledger y contabilidad | CANÓNICO (economy/) |
| 79 | CADECA, mercados y tesorería | Circuitos económicos | CANÓNICO (economy/) |
| 80 | Contrato e integración del módulo económico | Contratos | CANÓNICO (economy/) |
| 81 | Resultados de simulación económica | Evidencia | EVIDENCIA (economy/) |
| 82 | Guía de administración y observabilidad económica | Operación | OPERACIÓN (economy/) |
| 83 | Informe de seguridad y pruebas económicas | Evidencia | EVIDENCIA (economy/) |
| 84 | Limitaciones y decisiones pendientes | Gates | CANÓNICO (economy/) |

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
| `status/50_FINAL_REPOSITORY_AUDIT_2026-12-02.md` | Auditoría histórica del repositorio, prototipo, UI y CI (CONTEXTO) |
| `status/DAILY_REVIEW_LOG.md` | Registro diario de revisión |
| `status/CONSISTENCY_REPORT_2026-12-03.md` | Auditoría histórica de coherencia |
| `operations/INSTALL.md` | Instalación y entorno local (anexo de 53) |
| `operations/THREAT_MODEL.md` | Modelo de amenazas inicial por fase (anexo de 53) |
| `operations/CI_SETUP.md` | Plantilla de GitHub Actions; no activa hasta crear workflow con permiso Workflows |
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
| Reloj, calendario y tareas | 07 |
| Cuentas, privacidad y confianza | 06; administración en 19 y 33 |
| Modelo de datos | 12 |
| Monedas, NEM, CUP-R y mercados | 25; circuitos en 31 |
| Banca, ahorro y préstamos | 37; instituciones en 04 |
| Mapa, provincias, perfiles costeros/interiores y parcelas | 05 + VIS-001 |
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
| Estado y evidencia | `status/CURRENT_STATUS.md` (vigente), `status/42` §0 (snapshot 2026-12-10), `audit/TEST_EVIDENCE_2026-12-10.md`, `audit/REPOSITORY_STATUS.md`; los informes 50/59/60/62/66/67/68/69/70/72/74/76 son CONTEXTO |
| Implementación del prototipo | 46 |
| Auditoría de reutilización del prototipo | 51 |
| Requisitos con IDs estables y trazabilidad de pruebas | 52 |
| Línea base técnica y orden de fases | 48 |
| Prompt de desarrollo | 49 |
| Auditoría vigente | `audit/REPOSITORY_STATUS.md`; el doc 50 es CONTEXTO |

## 4. Precedencia ante conflictos

1. `DECISION_LOG.md` para decisiones aprobadas, supersesiones y su historial.
2. Documento canónico más reciente del dominio (tabla anterior).
3. Documentos de contexto y auditorías anteriores quedan como historia; si contradicen, se corrigen o se etiquetan como supersedidos.
4. Backlog, propuestas y borradores no son decisiones aprobadas.
5. Ninguna afirmación externa (ley, tarifa, dato geográfico) vale sin fuente registrada y fecha de verificación.

Conflictos históricos: `status/CONSISTENCY_REPORT_2026-12-03.md`. Auditoría vigente: `audit/REPOSITORY_STATUS.md` (2026-12-10); el doc 50 es CONTEXTO. La línea base técnica y el prompt del agente están en 48–49; las decisiones aprobadas, en `DECISION_LOG.md`.

## 5. Regla de estado

`SPECIFIED` ≠ `IMPLEMENTED` ≠ `VERIFIED` ≠ `APPROVED_FOR_RELEASE`.

- **SPECIFIED:** descrito en documentos; no existe código.
- **IMPLEMENTED:** código localizado en una rama concreta.
- **VERIFIED:** pruebas reproducibles PASS con evidencia enlazada.
- **APPROVED_FOR_RELEASE:** seguridad, privacidad, licencia, legalidad y operación aceptadas.

En `Lean031110/NEMESIS_Cuba`, `main` contiene el backend modular, la economía, el juego, el social, el chat y las políticas; el detalle verificado está en `status/CURRENT_STATUS.md` y `audit/TEST_EVIDENCE_2026-12-10.md`. El prototipo local del doc 46 es histórico y permanece en el repositorio padre. La fundación de Fase A (PR #1) quedó integrada por squash mediante #23, #25 y #27; no debe re-fusionarse. Están implementados y verificados: identidad/sesiones, movimiento autoritativo, ledger, economía CUP/NEM/CADECA, mercados, tesorería, worker, juego, NPC, misiones, eventos, social, chat y políticas. Están parcialmente implementados: mapa nacional, metabolismo, producción/empresas, aplicación de políticas en todos los flujos, reputación y frontend visual. No están habilitados: pagos reales, casino/lotería con apuestas, NEM con compra real, multijugador público ni despliegue de producción. Los documentos 44 y 45 son especificaciones y gates, no código. La situación detallada está en `status/CURRENT_STATUS.md`.

## 6. Árbol de carpetas

```text
games/nemesis-cuba/   (expediente de origen, en NEMESIS_MCA)
  README.md            presentación del producto
  AGENT_GUIDE.md       reglas obligatorias de trabajo
  MASTER_PROMPT.md     prompt maestro
  brand/               logotipo original (logos/), exportaciones y guía de marca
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

- Índice reconstruido con registro 01–46 y estados documentales.
- Documento 02 armonizado con el modelo de tres saldos (25) y con la separación Némesis Bank / BCN / Tesorería (04, 37).
- Decisiones NC-064 a NC-066: autorización del prototipo local, su stack y la puerta de entrada documental.
- Nuevo `docs/implementation/46` con la base jugable, su evidencia y sus límites.
- Nuevo `docs/status/CONSISTENCY_REPORT_2026-12-03.md` con hallazgos y correcciones.
- Nuevo `brand/` con el primer logotipo original y su guía de uso.
- Se conservan los documentos 44 (parámetros) y 45 (contratos de módulos) incorporados en la misma fecha por la revisión documental paralela.

## 8. Novedades históricas de la entrega de Fase A (2026-12-03)

- Verificación del repositorio y de la migración documental (corrección de dos filas duplicadas del índice; hallazgo DOC-02).
- Restauración de los 8 `README.md` de subcarpeta que faltaban en la migración, con corrección de precedencia en dos (NC-068 Phaser y NC-072 Workers Builds; ver 53 §6).
- Nuevo `docs/implementation/51` — auditoría de reutilización del prototipo con matriz KEEP/REFACTOR/REWRITE/DISCARD y evidencia directa.
- Nuevo `docs/implementation/52` — matriz de trazabilidad de requisitos con IDs estables (REQ-A-001…REQ-SYS-011).
- Nuevo `docs/implementation/53` — entrega de Fase A: estructura, plantilla CI, licencia/avisos, base de pruebas y criterios de aceptación.
- PR #1 sigue en Draft; la revisión del titular y los bloqueos de CI/lockfile/Compose están registrados en `docs/implementation/54`.
- Decisiones nuevas NC-074 a NC-078 registradas en `DECISION_LOG.md`.
- Andamiaje del monorepo en `apps/`, `services/`, `packages/`, `db/migrations`, `tests` y `assets`. La CI de GitHub Actions solo tenía plantilla en esa entrega; hoy hay workflows activos en `.github/workflows/` y el CI de `main` está en verde.

> **Estado documental:** esta sección es CONTEXTO. La fundación de Fase A fue integrada por squash en `main` mediante los PR #23, #25 y #27; no describe el estado vigente.

## 8 bis. Novedades de la auditoría 2026-12-10

- Nuevo registro persistente en `docs/audit/`: estado del repositorio, inventario de 42 ramas y 41 PR, 21 hallazgos `AUD-001`–`AUD-021`, plan `M1`–`M10` y evidencia de pruebas.
- `main` verificado en `71e9eae` con CI 5/5 y batería local completa en verde.
- La rama de assets `art/visual-foundation-pack-2026-12-04` se mantiene separada y no se fusiona.
- No se modificó código de producción en la auditoría; las misiones de corrección están en `docs/audit/MASTER_PLAN.md`.

## 9. Navegación por tema

- **¿Cómo gana dinero un jugador?** 02 §2, 14, 31.
- **¿Qué puede comprar con NEM?** 25 §2 y §12, 41.
- **¿Cómo se evita el pay-to-win?** 25, 41, NC-055.
- **¿Cómo funciona el reloj y el descanso?** 07, 14 §9, NC-014 y NC-044.
- **¿Qué pasa si el jugador se desconecta?** 07 §5, 14 §2, 39.
- **¿Qué edificios y apps debe haber?** 28 §4 y §5.
- **¿Qué assets comparten las ciudades y cómo se ven las viviendas?** VIS-001; implementación funcional de vivienda en 14 y 30.
- **¿Qué está implementado hoy?** 44 y `status/42`.
- **¿Qué falta antes de producción?** 42 y `status/CURRENT_STATUS.md`.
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
├── apps/                        # React/Vite: web del jugador y admin (shells)
├── services/                    # API Fastify y worker (esqueletos)
├── packages/                    # config, contratos, dominio y design-system compartido
├── db/migrations/               # migraciones SQL versionadas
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
| `architecture/AI_ARCHITECTURE.md` | diseño de NPC e IA (no implementado) |
| `architecture/FRONTEND_CONTRACT.md` | contrato para el frontend |
| `database/DATABASE_ARCHITECTURE.md` | migraciones y esquema |
| `economy/ECONOMY_MODEL.md` | monedas, CADECA, ciclos e invariantes |
| `economy/ACCOUNTING.md` | doble partida y reglas contables |
| `testing/TEST_STRATEGY.md` | niveles y comandos |
| `testing/TEST_MATRIX.md` | resultados y brechas |
| `operations/LOCAL_DEVELOPMENT.md` | arranque local y demo |
| `operations/CLOUDFLARE_DEPLOYMENT.md` | preparación de despliegue |
| `roadmap/PHASES_AND_ACCEPTANCE.md` | fases y criterios |


## 11. Novedad documental — 2026-12-09

- Se incorpora `VIS-001`, fuente canónica para los assets comunes entre provincias/municipios, los perfiles ambientales `INLAND`/`COASTAL`, las estructuras equivalentes y las cinco categorías exteriores de vivienda.
- Se armonizan las especificaciones 05, 14, 21, 24, 28, 30 y 48, además de las instrucciones de AGENT_GUIDE y MASTER_PROMPT.
- VIS-001 está **SPECIFIED**, no IMPLEMENTED ni VERIFIED. Los precios, umbrales, geometrías, dimensiones finales y licencias concretas siguen sujetos a sus fuentes y gates correspondientes.
