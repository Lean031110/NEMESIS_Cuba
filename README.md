# NÉMESIS CUBA — Base maestra del proyecto

**Nombre de trabajo:** NÉMESIS CUBA  
**Tipo:** simulador de vida persistente, multijugador masivo y basado en la economía de un mundo inspirado en Cuba.  
**Plataforma objetivo:** navegador web, con diseño mobile-first y cliente adaptable a PC; PWA instalable.  
**Expediente documental importado desde:** `Lean031110/NEMESIS_MCA`, rama `game/nemesis-cuba-foundation-2026-12-02`, commit `d0486920221bd44cf864a234fe33b253f5509dbd`  
**Estado (2026-12-08):** backend modular ejecutable integrado en `main` (PR #23, #25 y #27): kernel, identidad/sesiones, movimiento autoritativo, ledger de doble partida, economía (CUP/NEM/CADECA), mercados, tesorería, worker con ciclos persistentes y API Fastify. `npm run demo` ejecuta un flujo vertical real contra PostgreSQL y `npm run test:all` pasa build, pruebas de workspace/laboratorio, migraciones, E2E de tres viewports, dos jugadores, autonomía NPC y demo. El núcleo lúdico (`@nemesis/game-store`) ya persiste reloj, vida, siesta de 30 s, inventario, auditoría, NPC y misiones; `ADMIN_TOKEN` habilita la administración deny-by-default. El motor determinista de NPC, sus rutinas horarias, la percepción desde PostgreSQL y la cola durable con lease, idempotencia y dead-letter están implementados y verificados; el barrio visible incorpora NPC con nombre, actividad, HUD, selección y una escena renovada. La economía NPC y la población nacional agregada siguen planificadas. Las misiones verifican condiciones en servidor y pagan recompensas idempotentes por el ledger; el log durable de eventos se expone en solo lectura y las relaciones sociales son unidireccionales y auditadas; el chat multinivel separa privado, canal nacional de solo lectura y canales territoriales `test_only`, con idempotencia, cursor, reportes, moderación auditada y WebSocket; el motor de políticas versiona reglas y devuelve trazas explicables. Todavía faltan la emisión de eventos de dominio, reputación social, producción empresarial, aplicar las políticas en los flujos y el frontend visual. El backend base está integrado en `main` mediante los PR #23, #25 y #27 (squash `3dde162`). La experiencia de dos jugadores está publicada en la rama `feature/two-player-phone-experience` y tiene la PR **#38** en Draft: https://github.com/Lean031110/NEMESIS_Cuba/pull/38. No fusionar hasta que CI y la revisión estén en verde. Neon PostgreSQL está provisionado y verificado (`crimson-mode-01412023`) y el Worker de Cloudflare sirve los assets y enruta `/api/*` a la API de staging; ver `docs/audit/REPOSITORY_STATUS.md` y `docs/operations/CLOUDFLARE_DEPLOYMENT.md`.

![Logotipo de NÉMESIS CUBA](brand/logos/nemesis-cuba-logo-800.png)


## Inicio rápido del backend

```bash
npm ci
cp .env.example .env          # credenciales locales desechables
docker compose up -d postgres
npm run migrate
npm run demo                  # flujo vertical real + persistencia
npm run test:all              # build + pruebas + E2E + demo
```

API local: `npm run start -w @nemesis/api` → `http://localhost:3000/health/ready`.
Guía completa: [`docs/operations/LOCAL_DEVELOPMENT.md`](docs/operations/LOCAL_DEVELOPMENT.md).
Contrato para el frontend: [`docs/architecture/FRONTEND_CONTRACT.md`](docs/architecture/FRONTEND_CONTRACT.md).

## Qué es

NÉMESIS CUBA pretende simular una vida virtual persistente en un país inspirado en la Cuba contemporánea: provincias conectadas, ciudades, barrios, viviendas, empleo, negocios, bancos, presupuesto público, impuestos, transporte, servicios, familia, vida social, ocio y una economía que reacciona a las decisiones de los jugadores.

El jugador podrá caminar por el mapa 2D, entrar en lugares, visitar vecinos con permiso y viajar entre ciudades mediante guaguas, vehículos propios o transporte particular. Gestionará su vida desde un teléfono personalizable con aplicaciones, carpetas, widgets, notificaciones y funciones disponibles sin conexión de forma limitada.

El mundo seguirá funcionando aunque un jugador cierre sesión. La autoridad del estado estará en el servidor. Las reglas económicas y administrativas se ejecutarán mediante código determinista y auditable; el núcleo del Estado no dependerá de un LLM.

## Misión y visión de destino

NÉMESIS CUBA aspira a ser un simulador social de vida inspirado en la Cuba contemporánea, abierto a personas de cualquier lugar del mundo. Queremos que cubanos, miembros de la diáspora y personas que nunca han visitado la isla puedan vivir una experiencia interactiva, descubrir la cultura y las rutinas cotidianas, construir amistades y desarrollar una vida virtual compartida.

No pretende mostrar una Cuba perfecta ni convertir sus dificultades en espectáculo. Debe representar con respeto la diversidad, la creatividad, la vida familiar y comunitaria, las oportunidades y los problemas del día a día. La red social, los perfiles, las amistades, la convivencia y la familia voluntaria forman parte del destino del producto.

El proyecto aspira a sostenerse con apoyo comunitario voluntario y transparente, destinado exclusivamente al desarrollo y operación del juego. El creador no busca salario, dividendos ni beneficio personal de esas aportaciones. **No se aceptarán aportaciones ni se publicará una campaña hasta verificar beneficiario, proveedor, ruta legal, presupuesto y primer hito demostrable.** Consulta [la visión de producto y sostenibilidad comunitaria](docs/PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md).

Esta es la meta de largo plazo, no el estado actual ni una promesa de fecha. Hoy existe un prototipo local de referencia y documentación; no hay un servidor multijugador público ni una pasarela de apoyo aprobada. El orden de construcción sigue los documentos 09, 35 y 48.

## Qué significa NÉMESIS

**NÉMESIS es el mundo que recuerda.** El nombre expresa la idea de que cada habitante puede construir su propia historia y que sus decisiones, positivas o negativas, dejan huella en una sociedad virtual persistente. Nos inspiramos en la asociación mitológica de Némesis con la medida, el equilibrio y las consecuencias; el juego la reinterpreta sin convertirla en venganza ni castigo.

Dentro del universo ficticio, NÉMESIS también significa **Núcleo de Experiencias, Memoria, Evolución, Sociedad, Identidad y Simulación**. Es una expansión narrativa creada para el juego, no una traducción ni etimología de la palabra griega.

> **El mundo no se detiene por ti. Pero nunca será el mismo después de ti.**

La explicación canónica del nombre, el acrónimo ficticio y su trasfondo se desarrolla en [docs/PRODUCT_IDENTITY_AND_NAME.md](docs/PRODUCT_IDENTITY_AND_NAME.md).

## Repositorio de trabajo

Repositorio de trabajo independiente: `https://github.com/Lean031110/NEMESIS_Cuba` (público y con rama predeterminada `main` en la comprobación del 2026-12-09).

El corpus se migró desde `Lean031110/NEMESIS_MCA` en la rama `game/nemesis-cuba-foundation-2026-12-02` (commit `d0486920221bd44cf864a234fe33b253f5509dbd`). El registro de la migración y su alcance está en [`MIGRATION.md`](MIGRATION.md).

## Lectura obligatoria

La puerta de entrada es **`docs/README.md`**: índice canónico de los documentos 01–54, estados, fuentes por dominio, precedencia y rutas de lectura. La lista siguiente conserva el inventario inicial como referencia; consultar siempre el índice para documentos nuevos y rutas actualizadas.

1. AGENT_GUIDE.md
2. MASTER_PROMPT.md
3. docs/01_GAME_VISION_AND_GDD.md
4. docs/02_SYSTEMS_AND_GAMEPLAY.md
5. docs/03_TECHNICAL_ARCHITECTURE.md
6. docs/04_ECONOMY_AND_STATE_AI.md
7. docs/05_WORLD_MAP_AND_PROVINCES.md
8. docs/06_ACCOUNTS_SECURITY_PRIVACY.md
9. docs/07_REAL_TIME_AND_SCHEDULING.md
10. docs/08_MODULES_AND_ZERO_DOWNTIME.md
11. docs/09_ROADMAP_AND_ACCEPTANCE.md
12. docs/10_LEGAL_RESEARCH_AND_GOVERNANCE.md
13. docs/11_QA_METRICS_AND_ANTIEXPLOIT.md
14. docs/12_DOMAIN_MODEL.md
15. docs/13_EXPANSION_MASTER_BLUEPRINT.md
16. docs/14_CHARACTER_LIFE_HOME_FAMILY.md
17. docs/15_CURRENCY_CUP_NEM_GAMBLING.md
18. docs/16_MOVEMENT_TRANSPORT_LOGISTICS.md
19. docs/17_SOCIAL_NETWORK_TEXTUAL_CREATOR_ECONOMY.md
20. docs/18_PHONE_PWA_NOTIFICATIONS_ANNOUNCEMENTS.md
21. docs/19_ADMIN_SECURITY_ANTICHEAT_ANALYTICS.md
22. docs/20_LA_CALLE_CASINO_LOTTERY_DOMINO.md
23. docs/21_ASSETS_CONTENT_AND_FUTURE_EXPANSION.md
24. docs/22_LIVING_BACKLOG_RISK_REGISTER.md
25. docs/DECISION_LOG.md
26. docs/23_INTEGRAL_DESIGN_AUDIT_2026-12-02.md
27. docs/24_VISUAL_ART_DIRECTION_AND_ASSET_PIPELINE.md
28. docs/25_ECONOMY_NEM_CUPR_EXCHANGE_AND_MARKETS.md
29. docs/26_ENGINE_WORLD_SIMULATION_AI_NPC_WEATHER.md
30. docs/27_GAME_ENGINE_EVALUATION_2026-12-02.md
31. docs/28_PRODUCT_EXPERIENCE_AND_APPLICATION_CATALOG_2026-12-02.md
32. docs/29_MISSIONS_EVENTS_SURVEYS_AND_ELECTIONS_2026-12-02.md
33. docs/30_HOUSING_HOME_ENERGY_AND_POWER_GRID_2026-12-02.md
34. docs/31_ECONOMY_MARKETS_SUPPLY_CHAINS_AND_REMITTANCES_2026-12-02.md
35. docs/32_SERVER_AI_NPC_AND_PERFORMANCE_MODEL_2026-12-02.md
36. docs/33_ADMIN_DASHBOARD_MONETIZATION_AND_DONATIONS_2026-12-02.md
37. docs/34_PLAYER_GUIDES_TUTORIALS_AND_HELP_SYSTEM_2026-12-02.md
38. docs/35_INTEGRATED_DOCS_AUDIT_AND_RELEASE_GATES_2026-12-02.md
39. docs/social/36_SOCIAL_GRAPH_FRIENDS_GROUPS_CHAT_PARTIES_AND_PROFILES.md
40. docs/economy/37_NEMESIS_BANK_SAVINGS_AND_PLAYER_LOANS.md
41. docs/audio/38_RADIO_AUDIO_ASSETS_AND_MUSIC_RIGHTS.md
42. docs/ux/39_LOADING_CONNECTIVITY_AND_ERROR_FALLBACKS.md
43. docs/operations/40_GITHUB_PREVIEW_DEPLOYMENT_AND_STAGING.md
44. docs/economy/41_MONETIZATION_AND_REVENUE_WITHOUT_PAY_TO_WIN.md
45. docs/status/42_IMPLEMENTATION_READINESS_CHECKLIST.md
46. docs/operations/43_DAILY_REVIEW_AND_DOCUMENT_GOVERNANCE.md
47. docs/status/44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md
48. docs/architecture/45_MODULE_CONTRACT_TEMPLATE_AND_INTEGRATION_RULES.md
49. docs/README.md — índice y estructura por dominios
50. docs/status/CURRENT_STATUS.md
51. docs/status/DAILY_REVIEW_LOG.md
52. docs/research/SOURCES.md
53. docs/research/EXPANSION_RESEARCH_2026-12-02.md
54. docs/implementation/54_PHASE_A_OWNER_AUDIT_2026-12-03.md

**Regla visual transversal añadida:** [VIS-001 — Assets compartidos del mundo y niveles de vivienda](docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md).

## Regla visual territorial y residencial

La apariencia del mundo sigue VIS-001: las estructuras equivalentes (por ejemplo, bancos) comparten el mismo prefab entre Camagüey, La Habana y todas las provincias; las zonas costeras incorporan mar, playas y elementos litorales donde la geografía lo justifique; las viviendas tienen fachadas comunes por categoría económica y cada jugador personaliza el interior dentro de los límites de su casa. La fuente canónica es [docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md](docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md).

## Motor de juego: estado de la decisión

Decisión vigente NC-068: **Phaser 4 + TypeScript** para el mundo 2D web; **React + Vite** para portal, teléfono y paneles. El benchmark de aceptación en Android modesto y navegador móvil sigue pendiente. Godot 4 y Defold no se desarrollarán en paralelo. No se construirá un motor gráfico propio.

El núcleo de simulación, economía, NPC y estado debe permanecer independiente del motor visual.

## Monedas: distinción obligatoria

- **CUP libre:** moneda principal ficticia; no es CUP cubano real, no tiene valor externo ni se puede retirar.
- **NEM:** saldo ficticio separado; compra real y catálogo premium deshabilitados por NC-075. Solo pueden reabrirse mediante nueva decisión expresa del propietario y revisión de los gates aplicables.
- **CUP-R:** saldo restringido diseñado para conversión unidireccional desde NEM en CADECA; conversión y catálogo están deshabilitados mientras NEM no tenga fuente y habilitación aprobadas. No se transfiere, retira ni convierte a CUP libre.
- Los tres saldos tienen libros separados; el documento 25 es la fuente económica vigente y el 31 desarrolla mercados y circuitos.
- NEM no puede comprar salarios, producción, seguidores, votos, energía competitiva, activos rentables ni probabilidades. Los flujos de compra real descritos históricamente en el documento 33 están deshabilitados por NC-075 y no deben implementarse.
- Casino/lotería con apuestas siguen apagados; el dominó casual sin apuestas tiene prioridad.

## Principios no negociables

- **Servidor autoritativo:** el cliente nunca decide saldos, precios finales, propiedad, multas, salarios, combustible ni resultados.
- **Economía contable:** CUP, NEM y CUP-R usan libros separados y conciliables; cada movimiento debe ser verificable e idempotente.
- **Estado auditable:** la IA estatal propone y ejecuta solo políticas dentro de límites publicados, versionados y probados.
- **Mundo persistente:** horarios, trabajos, viajes, negocios y procesos continúan sin que el jugador esté conectado.
- **Economía nacional viva:** producción, empresas, empleo, hogares, proveedores, logística, precios e indicadores se ejecutan en ciclos durables sobre el ledger; toda mercancía tiene lote, movimiento, procedencia y reservas trazables. Ver `docs/economy/85_LIVING_NATIONAL_ECONOMY_ARCHITECTURE.md`.
- **Cuba verificable:** territorios, instituciones y legislación se documentan con fuentes y fechas; no se inventan datos oficiales.
- **Modularidad real:** cada módulo tiene contrato, pruebas, permisos, dependencias, migración y rollback.
- **Actualizaciones graduales:** no se promete cero interrupciones mágicas; se diseña para activar funcionalidades sin apagar el mundo y desplegar código mediante rolling/blue-green.
- **PWA honesta:** la caché local permite consultar contenido y redactar borradores, pero no confirma operaciones económicas.
- **Primero estabilidad y economía; después volumen de funciones.**

## Nota de separación con NÉMESIS MCA

Este directorio describe un producto de videojuego. No equivale a implementar ni validar la arquitectura cognitiva experimental de NÉMESIS MCA. El “Estado inteligente” de NÉMESIS CUBA es inicialmente un sistema algorítmico determinista, no una mente artificial consciente ni un LLM. Si en el futuro se integra una arquitectura cognitiva de NÉMESIS MCA, tendrá que hacerse mediante interfaces separadas y sin concederle autoridad directa sobre el libro contable.

## Riesgo de licencia y publicación

El repositorio de origen `NEMESIS_MCA` usa PolyForm Strict 1.0.0 y contiene avisos de derechos sobre su software/documentación. La migración a un repositorio privado no concede por sí sola una licencia pública ni elimina la necesidad de respetar los derechos del titular. Antes de distribuir el juego o explotarlo comercialmente, el propietario debe definir y documentar la licencia y los avisos aplicables. No incorporar código, imágenes, música, fuentes o dependencias externas sin auditar sus licencias. Véase AGENT_GUIDE.md.

## Primera meta demostrable

Un usuario puede crear una cuenta, escoger provincia de origen, personalizar su avatar, entrar en un mundo persistente, consultar el teléfono de juego, desplazarse por un primer distrito, visitar un lugar, viajar entre provincias, abrir una cuenta bancaria ficticia, conseguir un empleo básico y observar movimientos contables verificables. Las 15 provincias y el municipio especial deben existir desde el comienzo como territorios seleccionables y conectados, aunque la densidad de edificios y el detalle gráfico se amplíen por etapas.

## Base jugable (2026-12-03)

En la rama de origen `game/nemesis-cuba-foundation-2026-12-02` existe un prototipo web local de referencia (TypeScript + React + Canvas 2D) documentado en el documento 46. **El código de `app/` no forma parte de esta migración documental**, por lo que no debe asumirse que existe en este repositorio. El agente puede recuperarlo desde [la rama de origen](https://github.com/Lean031110/NEMESIS_MCA/tree/game/nemesis-cuba-foundation-2026-12-02/games/nemesis-cuba/app) cuando vaya a realizar la auditoría KEEP / REFACTOR / REWRITE / DISCARD. Sus límites están documentados: una sola sesión local, sin servidor autoritativo, sin cuentas reales y con importes de prueba.

## Estado del trabajo

El repositorio ya contiene código de backend y módulos integrados en `main`, además de documentación y laboratorios de validación; consulta `docs/status/CURRENT_STATUS.md` y las auditorías para distinguir qué está IMPLEMENTED, VERIFIED o pendiente. Esto no significa que exista un servicio público de juego, que todas las funciones estén terminadas ni que pagos o producción estén habilitados. El documento 46 conserva el prototipo local histórico; 48–49 y las decisiones posteriores gobiernan la implementación actual.


## Documentación ampliada 28–49

Los documentos 28–35 definen producto, misiones, vivienda/energía, mercados, servidor, administración, manuales y auditoría. Los documentos 36–50 amplían vida social, banca, radio, estados de conexión, staging, monetización, checklist, gobernanza, parámetros, contratos, prototipo local, interfaz integral, línea base técnica y prompt de implementación. La tabla de fuentes canónicas está en docs/README.md. Si un documento histórico difiere, prevalecen DECISION_LOG y la fuente canónica del dominio.


## Preparación de implementación y contratos

El documento 44 registra parámetros pendientes y reglas que prohíben inventar cifras. El documento 45 fija el contrato obligatorio de APIs, comandos, queries, eventos, permisos, transacciones, idempotencia, errores, pruebas y rollback. Una feature dependiente de un parámetro PENDING/DISABLED no puede activarse.


## Decisión de motor y arquitectura vigente

NC-068 selecciona Phaser 4 + TypeScript para el mundo web; React + Vite gestiona portal, teléfono y paneles. El backend objetivo es Node.js LTS + Fastify + PostgreSQL como monolito modular. La especificación 48 reúne las decisiones cerradas; las mediciones en móviles siguen siendo gates de aceptación.

## Repositorio de producción

Este repositorio independiente y público es la fuente de trabajo de NÉMESIS CUBA (comprobado el 2026-12-09). El expediente original se importó desde `NEMESIS_MCA`; el repositorio padre queda como referencia histórica/prototipo. La fundación de producción está en PR #1 Draft y no se considera integrada hasta cerrar CI y pruebas de la auditoría 54. La implementación debe respetar gates, pruebas, licencias y aprobaciones definidas en docs/48–54. No incorporar credenciales, datos reales ni funciones de pago activas sin las autorizaciones correspondientes.


La auditoría histórica del prototipo está en el documento 50. La entrega de Fase A se describe en el doc 53 y la revisión vigente del titular está en doc 54. Los informes anteriores conservan valor histórico; DECISION_LOG, checklist 42 y las fuentes canónicas del dominio gobiernan el estado actual.
