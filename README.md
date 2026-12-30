# NÉMESIS CUBA — Base maestra del proyecto

**Nombre de trabajo:** NÉMESIS CUBA  
**Tipo:** simulador de vida persistente, multijugador masivo y basado en la economía de un mundo inspirado en Cuba.  
**Plataforma objetivo:** navegador web, con diseño mobile-first y cliente adaptable a PC; PWA instalable.  
**Expediente documental importado desde:** `Lean031110/NEMESIS_MCA`, rama `game/nemesis-cuba-foundation-2026-12-02`, commit `d0486920221bd44cf864a234fe33b253f5509dbd`  
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2e7fec0b127fb94f346185897ee8b6b175607995f27835fcc8c7f42697d23be5 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:855e2d6341be2459fb205d47102990e2a14e25a5d0b32d92e8e7fa88ccbc9d34 -->

**Corte de documentación: 2026-12-29.** El HEAD de `main` verificado es `d1a0ccd544dacbda7a48448fe2db0c02d40f7abc`; el repositorio es público y usa `main` como rama predeterminada. La secuencia integrada contiene las migraciones `0001`–`0032`, incluidas `0031_player_destination_route.sql` y `0032_continuous_world_clock.sql`. NC-101/NC-102, el movimiento por destino y la fase 2 de interiores (#155) están implementados en `main`; otras capacidades siguen en PR. La precedencia documental está en [DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH](docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md).

**Estado real en una frase:** existe un vertical slice web/API con identidad, portal, administración, teléfono, barrio Phaser, interiores explorables, reloj continuo, movimiento por destino, social, chat, notificaciones, NPC, misiones y economía; **no** existe todavía el mundo nacional jugable de los 168 municipios, el APK, la IA nativa completa, los assets con derechos aprobados ni un staging operativo. El estado por dominio está en [DOMAIN_IMPLEMENTATION_MAP](docs/status/DOMAIN_IMPLEMENTATION_MAP.md).

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

![Emblema histórico de NÉMESIS CUBA](brand/logos/nemesis-cuba-logo-800.png)

> El emblema oficial aprobado es una **palma centrada con el sol detrás, sin letras ni monograma NC**. El PNG enlazado es el archivo histórico que sigue en `main`; no representa la marca aprobada y su sustitución está pendiente en la PR [#144](https://github.com/Lean031110/NEMESIS_Cuba/pull/144). Véase [brand/BRAND.md](brand/BRAND.md).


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

Repositorio de trabajo: `https://github.com/Lean031110/NEMESIS_Cuba` (público; estado comprobado el 2026-12-28).

El corpus se migró desde `Lean031110/NEMESIS_MCA` en la rama `game/nemesis-cuba-foundation-2026-12-02` (commit `d0486920221bd44cf864a234fe33b253f5509dbd`). El registro de la migración y su alcance está en [`MIGRATION.md`](MIGRATION.md).

## Lectura obligatoria

La puerta de entrada es **[docs/README.md](docs/README.md)**. Para precedencia, fuentes oficiales y tratamiento de contradicciones, consulta primero **[DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH](docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md)**. El estado integrado está en **[CURRENT_STATUS](docs/status/CURRENT_STATUS.md)** y el mapa por dominio en **[DOMAIN_IMPLEMENTATION_MAP](docs/status/DOMAIN_IMPLEMENTATION_MAP.md)**.

Orden mínimo:

1. `AGENTS.md` — puerta canónica para agentes.
2. `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` — precedencia y estados.
3. `docs/status/CURRENT_STATUS.md` — corte operativo.
4. `docs/status/DOMAIN_IMPLEMENTATION_MAP.md` — qué existe, qué es parcial y qué sigue en PR.
5. `docs/DECISION_LOG.md` — decisiones aprobadas, supersesiones y gates.
6. `docs/README.md` — índice y fuente canónica de cada dominio.
7. `AGENT_GUIDE.md` — guía de ingeniería subordinada a `AGENTS.md`.
8. `MASTER_PROMPT.md` — referencia operativa histórica; no prevalece sobre `AGENTS.md`.

El inventario documental completo, con estados, está en el índice. No se mantiene aquí una segunda lista de 54 documentos que se desactualiza.

## Regla visual territorial y residencial

La apariencia del mundo sigue VIS-001: las estructuras equivalentes (por ejemplo, bancos) comparten el mismo prefab entre Camagüey, La Habana y todas las provincias; las zonas costeras incorporan mar, playas y elementos litorales donde la geografía lo justifique; las viviendas tienen fachadas comunes por categoría económica y cada jugador personaliza el interior dentro de los límites de su casa. La fuente canónica es [docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md](docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md).

## Experiencia visual principal

La jerarquía aprobada para la experiencia jugable es mundo 2D a pantalla completa, HUD compacto y centro de aplicaciones que sustituye temporalmente el HUD: [UX-001 — Mundo a pantalla completa, HUD persistente y centro de aplicaciones](docs/ux/UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md). La organización del teléfono, catálogo y notificaciones complementa esa especificación en [documento 18](docs/18_PHONE_PWA_NOTIFICATIONS_ANNOUNCEMENTS.md). Es una especificación de producto; no declara la composición fullscreen ya implementada.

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

## Base jugable histórica (2026-12-03) — no describe el estado actual

> **HISTORICAL_SNAPSHOT.** Describe el prototipo importado en 2026-12-03. El monorepo actual ya contiene `apps/web`, `apps/admin`, `services/api`, `services/worker` y `packages/*`; no debe confundirse este párrafo con el estado actual de `main`.

En la rama de origen `game/nemesis-cuba-foundation-2026-12-02` existe un prototipo web local de referencia (TypeScript + React + Canvas 2D) documentado en el documento 46. **El código de `app/` no forma parte de esta migración documental**, por lo que no debe asumirse que existe en este repositorio. El agente puede recuperarlo desde [la rama de origen](https://github.com/Lean031110/NEMESIS_MCA/tree/game/nemesis-cuba-foundation-2026-12-02/games/nemesis-cuba/app) cuando vaya a realizar la auditoría KEEP / REFACTOR / REWRITE / DISCARD. Sus límites están documentados: una sola sesión local, sin servidor autoritativo, sin cuentas reales y con importes de prueba.

## Estado del trabajo

El repositorio contiene backend, frontend, migraciones y laboratorios integrados en `main`. Al corte 2026-12-29, el CI de `main@d1a0ccd5` tiene 19 checks: 18 en verde y un único fallo en el despliegue de staging, bloqueado por el gate de derechos de assets. Chromium headless (5 viewports) y SonarCloud están en verde. Esto no significa que exista un servicio público de juego, que todas las funciones estén terminadas ni que pagos o producción estén habilitados. El documento 46 conserva el prototipo local histórico; 48–49 y las decisiones posteriores gobiernan la implementación actual.


## Documentación ampliada 28–49

Los documentos 28–35 definen producto, misiones, vivienda/energía, mercados, servidor, administración, manuales y auditoría. Los documentos 36–50 amplían vida social, banca, radio, estados de conexión, staging, monetización, checklist, gobernanza, parámetros, contratos, prototipo local, interfaz integral, línea base técnica y prompt de implementación. La tabla de fuentes canónicas está en docs/README.md. Si un documento histórico difiere, prevalecen DECISION_LOG y la fuente canónica del dominio.


## Preparación de implementación y contratos

El documento 44 registra parámetros pendientes y reglas que prohíben inventar cifras. El documento 45 fija el contrato obligatorio de APIs, comandos, queries, eventos, permisos, transacciones, idempotencia, errores, pruebas y rollback. Una feature dependiente de un parámetro PENDING/DISABLED no puede activarse.


## Decisión de motor y arquitectura vigente

NC-068 selecciona Phaser 4 + TypeScript para el mundo web; React + Vite gestiona portal, teléfono y paneles. El backend objetivo es Node.js LTS + Fastify + PostgreSQL como monolito modular. La especificación 48 reúne las decisiones cerradas; las mediciones en móviles siguen siendo gates de aceptación.

## Repositorio de producción

Este repositorio independiente y público es la fuente de trabajo de NÉMESIS CUBA (comprobado el 2026-12-28). El expediente original se importó desde `NEMESIS_MCA`; el repositorio padre queda como referencia histórica/prototipo. La afirmación histórica de que «la fundación de producción está en PR #1 Draft» pertenece a 2026-12-03 y **no** describe el estado actual: el monorepo ya está integrado en `main`. La implementación debe respetar gates, pruebas, licencias y aprobaciones definidas en docs/48–54. No incorporar credenciales, datos reales ni funciones de pago activas sin las autorizaciones correspondientes.


La auditoría histórica del prototipo está en el documento 50. La entrega de Fase A se describe en el doc 53 y la revisión vigente del titular está en doc 54. Los informes anteriores conservan valor histórico; DECISION_LOG, checklist 42 y las fuentes canónicas del dominio gobiernan el estado actual.
