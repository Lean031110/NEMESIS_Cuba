# Índice y organización documental — NÉMESIS CUBA

**Última revisión:** 2026-12-04.
**Estado del producto:** Diseño documentado; prototipo local (46) existente; línea base de producción definida en 48–49. No hay backend, multijugador, pagos ni despliegue.

Este índice es la puerta de entrada. Indica qué documento manda en cada dominio, en qué estado está cada pieza y cómo leer el corpus sin contradicciones.

## 1. Por dónde empezar

Repositorio privado de producción: [`Lean031110/NEMESIS_Cuba`](https://github.com/Lean031110/NEMESIS_Cuba). Este expediente se importó desde `Lean031110/NEMESIS_MCA`; la trazabilidad está en [`MIGRATION.md`](../MIGRATION.md).

| Si eres… | Lee en este orden |
|---|---|
| Propietario o revisor | Este índice → 01 → 09 → 35 → 42 → 48 → 49 → 46 → 23 (auditoría) |
| Agente nuevo | `../AGENT_GUIDE.md` → `../MASTER_PROMPT.md` → este índice → 01 → 02 → 03 → 12 → 24 → 25 → 28 → 42 → 44 → 45 → 47 → 48 → 49 → 56 → 57 |
| Persona que va a implementar | 03 → 07 → 12 → 56 → 32 → 39 → 40 → 42 → 44 → 45 → 48 → 49 → 57 |
| Diseño de contenido | 01 → 14 → 16 → 28 → 29 → 30 → 34 |
| Economía | 56 → 56 → 04 → 25 → 31 → 37 → 41 → 54/55 (laboratorio experimental) |
| Comunidad y moderación | 06 → 17 → 19 → 33 → 36 |
| Legal y privacidad | 06 → 10 → `research/SOURCES.md` → 41 |

## 2. Registro completo de documentos

La especificación visual y funcional integral de interfaz está en [47 — Interfaz de NÉMESIS CUBA](ux/47_GAME_INTERFACE_AND_VISUAL_SPECIFICATION.md). La línea base de arquitectura y orden de fases están en [48](implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md); las reglas generales del agente en [49](implementation/49_AGENT_IMPLEMENTATION_PROMPT.md); la economía nacional en [56](economy/56_NATIONAL_ECONOMY_AND_WORLD_SIMULATION.md) y la misión operativa de fundación en [57](implementation/57_FOUNDATION_ENGINES_IMPLEMENTATION_PROMPT.md).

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
| 46 | Base jugable y guía de ejecución | Implementación del prototipo | IMPLEMENTADO (implementation/) |
| 48 | Línea base técnica y decisiones cerradas | Arquitectura de producción y orden de fases | CANÓNICO (implementation/) |
| 49 | Prompt operativo del agente | Instrucciones generales | CANÓNICO (implementation/) |\n| 57 | Prompt de fundación de motores | Plan operativo headless y por fases | CANÓNICO (implementation/) |
| 50 | Auditoría final del repositorio | Preparación, riesgos y gates reales | AUDITORÍA (status/) |\n| 54 | Laboratorio de simulación económica | Herramienta experimental TEST_ONLY | EXPERIMENTAL (economy/) |\n| 55 | Resultados de escenarios económicos | Evidencia experimental del motor 1.1.0 | EXPERIMENTAL (economy/) |\n| 56 | Economía nacional viva y simulación híbrida | Producción, fábricas, stock, hogares, mercados y comercio exterior | CANÓNICO (economy/) |\n| 57 | Prompt de fundación de motores | Plan operativo headless y por fases | CANÓNICO (implementation/) |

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
| 41 | Ingresos sin pay-to-win | Monetización | CANÓNICO (economy/) |\n| 54 | Laboratorio de simulación económica | Herramienta experimental TEST_ONLY | EXPERIMENTAL (economy/) |\n| 55 | Resultados de escenarios económicos | Evidencia experimental del motor 1.1.0 | EXPERIMENTAL / pendiente de reejecución |\n| 56 | Economía nacional viva y simulación híbrida | Producción, fábricas, stock, hogares, mercados y comercio exterior | CANÓNICO (economy/) |
| 54 | Laboratorio de simulación económica, balance y estrés | Herramienta local experimental | VERIFIED como herramienta (economy/) |
| 55 | Resultados de la campaña de 36 escenarios | Evidencia experimental del motor 1.1.0 | VERIFIED como herramienta (economy/) |

El laboratorio `tools/economy-lab/` es experimental (NC-074/075), no es backend ni aprueba parámetros. Sus pruebas/cobertura reportadas deben reejecutarse; doc 54 señala una discrepancia entre 93,33 % y 93,48 % que sigue sin reconciliarse.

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
| `DECISION_LOG.md` | Decisiones aprobadas NC-001 a NC-088 y gates abiertos |
| `research/SOURCES.md` | Registro de fuentes con fecha y uso |
| `research/EXPANSION_RESEARCH_2026-12-02.md` | Investigación de ampliación |
| `status/CURRENT_STATUS.md` | Estado vigente del producto y gates |
| `status/50_FINAL_REPOSITORY_AUDIT_2026-12-02.md` | Auditoría vigente del repositorio, prototipo, UI y CI |
| `status/DAILY_REVIEW_LOG.md` | Registro diario de revisión |
| `status/CONSISTENCY_REPORT_2026-12-03.md` | Auditoría histórica de coherencia |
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
| Mapa, provincias y parcelas | 05 |
| Vivienda, energía y descanso | 30; vida en 14 |
| Transporte y viajes | 16 |
| Economía nacional, producción y cadenas | 56; mercados en 31; monedas en 25 |\n| Empleo, negocios y producción | 02; cadena en 31 |
| Misiones, eventos y elecciones | 29 |
| Social, perfiles y fiestas | 36; creadores en 17 |
| Teléfono, PWA y notificaciones | 18; apps en 28 |
| Ayuda y tutoriales | 34 |
| Audio y radio | 38 |
| Carga, errores y reconexión | 39 |
| Staging, CI y previews | 40 |
| Monetización y donaciones | 41; operación en 33 |
| Roadmap y aceptación | 09; gates en 35 y 42 |
| Legal | 10; fuentes en `research/SOURCES.md` |
| Parámetros y gates de configuración | 44 |
| Contratos de módulos y APIs | 45 |
| Estado y evidencia | `status/CURRENT_STATUS.md`, `status/42`, `status/DAILY_REVIEW_LOG.md`, `status/50` |
| Implementación del prototipo | 46 |
| Línea base técnica y orden de fases | 48 |
| Prompt de desarrollo general | 49 |\n| Prompt operativo de fundación headless | 57 |
| Auditoría vigente | 50 |
| Economía nacional y simulación híbrida | 56 |\n| Línea base para producción y orden de fases | 48 |
| Prompt de desarrollo | 49 |

## 4. Precedencia ante conflictos

1. `DECISION_LOG.md` para decisiones aprobadas, supersesiones y su historial.
2. Documento canónico más reciente del dominio (tabla anterior).
3. Documentos de contexto y auditorías anteriores quedan como historia; si contradicen, se corrigen o se etiquetan como supersedidos.
4. Backlog, propuestas y borradores no son decisiones aprobadas.
5. Ninguna afirmación externa (ley, tarifa, dato geográfico) vale sin fuente registrada y fecha de verificación.

Conflictos históricos: `status/CONSISTENCY_REPORT_2026-12-03.md`. Auditoría vigente: `status/50_FINAL_REPOSITORY_AUDIT_2026-12-02.md`. La línea base actualizada, el prompt del agente y la auditoría vigente están en 48–50 y en DECISION_LOG.

## 5. Regla de estado

`SPECIFIED` ≠ `IMPLEMENTED` ≠ `VERIFIED` ≠ `APPROVED_FOR_RELEASE`.

- **SPECIFIED:** descrito en documentos; no existe código.
- **IMPLEMENTED:** código localizado en una rama concreta.
- **VERIFIED:** pruebas reproducibles PASS con evidencia enlazada.
- **APPROVED_FOR_RELEASE:** seguridad, privacidad, licencia, legalidad y operación aceptadas.

El único bloque con estado IMPLEMENTED es el prototipo local descrito en el documento 46. Ningún sistema de pago, casino, NEM, CUP-R o multijugador está implementado. Los documentos 44 y 45 son especificaciones canónicas: sus valores y contratos no están implementados por existir.

## 6. Árbol de carpetas

```text
games/nemesis-cuba/
  README.md            presentación del producto
  AGENT_GUIDE.md       reglas obligatorias de trabajo
  MASTER_PROMPT.md     prompt maestro
  brand/               logotipo original (logos/), exportaciones y guía de marca
  docs/
    01..35             documentos numerados (se conservan en la raíz por enlaces históricos)
    architecture/      45 (contratos de módulos)
    audio/             38
    economy/           37, 41, 54, 55, 56
    social/            36
    ux/                39
    operations/        40, 43
    research/          fuentes e investigación
    status/            42, 44 (parámetros), estado y revisión diaria
    implementation/    46 (base jugable y runbook)
  app/                 prototipo de referencia; permanece en la rama fuente NEMESIS_MCA y no se copió en esta migración documental
```

Los documentos 01–35 permanecen en la raíz de `docs/` para no romper enlaces. Las carpetas agrupan las especificaciones 36–44 por dominio.

## 7. Novedades de la revisión 2026-12-03

- Índice reconstruido con registro 01–57 y estados documentales.
- Documento 02 armonizado con el modelo de tres saldos (25) y con la separación Némesis Bank / BCN / Tesorería (04, 37).
- Decisiones NC-064 a NC-066: autorización del prototipo local, su stack y la puerta de entrada documental.
- Nuevo `docs/implementation/46` con la base jugable, su evidencia y sus límites.
- Nuevo `docs/status/CONSISTENCY_REPORT_2026-12-03.md` con hallazgos y correcciones.
- Nuevo `brand/` con el primer logotipo original y su guía de uso.
- Se conservan los documentos 44 (parámetros) y 45 (contratos de módulos) incorporados en la misma fecha por la revisión documental paralela.

## 8. Navegación por tema

- **¿Cómo gana dinero un jugador?** 02 §2, 14, 31.
- **¿Qué puede comprar con NEM?** 25 §2 y §12, 41.
- **¿Cómo se evita el pay-to-win?** 25, 41, NC-055.
- **¿Cómo funciona el reloj y el descanso?** 07, 14 §9, NC-014 y NC-044.
- **¿Qué pasa si el jugador se desconecta?** 07 §5, 14 §2, 39.
- **¿Qué edificios y apps debe haber?** 28 §4 y §5.
- **¿Qué está implementado hoy?** 44 y `status/42`.
- **¿Qué falta antes de producción?** 42 y `status/CURRENT_STATUS.md`.


## 9. Árbol canónico de implementación (actualizado)

~~~text
games/nemesis-cuba/
├── README.md
├── AGENT_GUIDE.md
├── MASTER_PROMPT.md
├── app/                         # referencia en el repo padre; no está copiada en este repo privado
├── brand/                       # marca original y guía
└── docs/
    ├── 01–35*.md                 # visión, sistemas, auditorías y dominios iniciales
    ├── social/                   # 36
    ├── economy/                  # 37, 41, 54–56
    ├── audio/                    # 38
    ├── ux/                       # 39, 47
    ├── operations/               # 40, 43
    ├── status/                   # 42, 44, 50 y estado/registro/auditorías
    ├── architecture/             # 45
    ├── implementation/           # 46, 48, 49, 57
    └── research/                 # fuentes e investigación
~~~

La ruta de producción es el repositorio privado `Lean031110/NEMESIS_Cuba`. Este árbol describe el expediente documental migrado, no la futura estructura completa del backend. El código `app/` sigue en el repositorio padre y su migración se trata por separado.

## 10. Nueva autoridad de economía y fundación — 2026-12-04

[56 — Economía nacional viva](economy/56_NATIONAL_ECONOMY_AND_WORLD_SIMULATION.md) es la fuente canónica de economía nacional; [57 — Prompt de fundación de motores](implementation/57_FOUNDATION_ENGINES_IMPLEMENTATION_PROMPT.md) es la orden operativa vigente. Doc 56 Docs 04, 25, 31 y 37 siguen siendo canónicos en detalles institucionales, monetarios, mercados y banca, leídos conforme a NC-080–NC-088 y doc 56. El laboratorio 54/55 es experimental y no fuente de parámetros aprobados.

Doc 57 contiene el prompt operativo: primero motores headless, NPC, IA determinista, persistencia y APIs; después UI completa. Se superseden secciones antiguas que releguen fábricas, almacenes o comercio exterior a una expansión lejana. El contenido puede habilitarse progresivamente; contratos y motores forman parte de la base.
