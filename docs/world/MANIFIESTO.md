# MANIFIESTO VIVO — Generación progresiva del mundo de NÉMESIS CUBA

> Estado vivo del trabajo. Se actualiza en cada chequeo programado (cada 2 h)
> y en cada avance real. La instrucción permanente está en
> [`PROMPT-MAESTRO-MUNDO.md`](./PROMPT-MAESTRO-MUNDO.md). Rama de trabajo:
> `feat/world-camaguey-pilot`. Nunca se commitea directamente en `main`.

## 0. Cómo continúa este trabajo (automatización)

- **Chequeo cada 2 horas en este mismo chat** (tarea programada recurrente,
  intervalo de 7200 s, reejecuta esta tarea conservando el contexto).
  Actualizado el 2026-12-23 desde el chequeo cada 12 h inicial. **Regla de
  créditos de Manus:** si Manus no tiene créditos/saldo para ejecutar un
  disparo, no se insiste ni se reintenta en bucle; se deja constancia si es
  posible y se espera al día siguiente para reanudar. Nunca se gasta PixelLab
  en un disparo que no pueda completarse.
- En cada disparo, el agente debe:
  1. Consultar el saldo real de PixelLab con `get_balance` (créditos USD y
     generaciones restantes) y registrarlo en la tabla §7.
  2. Si hay generaciones/créditos utilizables, avanzar **una unidad de trabajo
     completa** del plan (§5) sin romper contratos: investigar → diseñar →
     generar → integrar → validar → documentar → entregar en la rama.
  3. Si no hay saldo, registrar el chequeo y reportar el bloqueo sin gastar.
  4. Actualizar este manifiesto, ejecutar las pruebas afectadas y subir los
     cambios a `feat/world-camaguey-pilot` en GitHub.
  5. No marcar nada como terminado sin evidencia (pruebas ejecutadas).
- Regla de gasto PixelLab: consultar `get_balance` antes de cada generación;
  dejar margen (el propio servicio recomienda dejar ~25 generaciones de
  margen cuando el coste exacto no está confirmado) y no generar si el saldo
  no cubre el coste estimado. Las generaciones son asíncronas (2–5 min):
  usar `wait_for_jobs`/`get_*` para recoger resultados.

## 1. Auditoría del repositorio (Fase A — hecha el 2026-12-22)

Repo: `Lean031110/NEMESIS_Cuba` (base `main` @ `a5062de`). Monorepo npm
(`apps/*`, `services/*`, `packages/*`) + herramientas en `tools/`.

### Lo que ya existe y NO se debe duplicar

| Sistema | Dónde | Estado |
|---|---|---|
| Catálogo administrativo de Cuba (184 registros: 15 provincias, 167 municipios + 1 especial, todos `draft`, sin geometría) | `apps/web/src/territory/data/cuba-territories.json`, generado por `tools/world-content/src/territory-export.mjs` desde `tools/world-content/reference/cuba-administrative/` | ✅ Fuente de verdad territorial |
| Registro de contenido del mundo (catálogo versionado, validador, grafo de rutas, portales, escenas, assets con estado de revisión) | `tools/world-content/` (`src/`, `schemas/world-catalog.schema.json`, `fixtures/`, `tests/`) | ✅ Pipeline completo y con pruebas |
| Escenas jugables exportadas al cliente | `apps/web/src/game/territory/data/playable-scenes.json` (formato `nemesis.playable-scenes/1`), generadas por `tools/world-content/src/scene-export.mjs` (`npm run scenes:export`) | ✅ 9 escenas totales; 4 sintéticas enlazadas a territorios en desarrollo |
| Geometría autoritativa del piloto y zonas municipales | `packages/domain/src/neighborhood.ts` y `packages/domain/src/camaguey-neighborhood.ts` | ✅ El servidor valida colisiones para zonas registradas, aún `testOnly` |
| Renderizador y paridad dominio↔contenido por id estable | `apps/web/src/game/territory/` (`pilotScene.ts`, `playableScenes.ts`, `drawTerritoryScene.ts`, `prefabs.ts`, `sceneModel.ts` → reexporta `@nemesis/domain`) | ✅ Si contenido y dominio difieren, la construcción falla |
| Movimiento por destino, cámara con zoom, reloj continuo | `apps/web/src/game/` (`NeighborhoodScene.ts`, `movementClient.ts`, `routePlan.ts`), migración `0032_continuous_world_clock.sql` | ✅ (PR #110, #114) |
| Demo previo de Camagüey (sintético, catálogo `camaguey-demo`) | `tools/world-content/data/camaguey-demo/` (world, catalog, scenes, locations, routes, assets) | ⚠️ Válido (0 errores) pero **no conectado al juego** y con 7 pendientes: 6 assets en revisión + 1 ruta planificada no transitable |
| Assets del juego | `assets/README.md` | ⚠️ Vacío deliberadamente; cada asset exige registro de licencia en `THIRD_PARTY_NOTICES.md` |

### Contratos que el trabajo nuevo debe respetar

- El servidor es la autoridad de movimiento/colisiones; el cliente dibuja.
- Asociación edificio↔obstáculo por `id` estable (`obstacle.visualId`), nunca
  por posición u orden.
- Una escena **sintética no puede declararse de un territorio real** (el
  validador lo rechaza), salvo la excepción histórica `barrio-primer-encuentro`.
  Toda geometría de Camagüey que no sea cartografía verificable debe marcarse
  `synthetic: true` y documentarse como aproximación.
- Comandos útiles: `npm run scenes:export` / `scenes:check`,
  `npm run territory:export` / `territory:check`, `npm run territory:parity`,
  `npm run test:territory-content`, `npm run test:content`, y en
  `tools/world-content`: `node src/cli.mjs validate --strict`, `npm run verify`.
- Diseño visual de UI: autoridad única `packages/design-system/` (AGENTS.md).
  La identidad del mundo (sprites/tiles) se rige por VIS-001 (doc 24) y no se
  mezcla con tokens de UI.

## 2. Camagüey en el catálogo (punto de partida)

- Provincia: `cu-camaguey`, código administrativo **30**, estado `draft`.
- Municipios (13): Carlos Manuel de Céspedes (3001), Esmeralda (3002),
  Sierra de Cubitas (3003), Minas (3004), Nuevitas (3005), Guaímaro (3006),
  Sibanicú (3007), **Camagüey (3008)**, Florida (3009), Vertientes (3010),
  Jimaguayú (3011), Najasa (3012), Santa Cruz del Sur (3013).
- Escenas municipales en desarrollo: Camagüey (3008), Nuevitas (3005) y
  Carlos Manuel de Céspedes (3001), todas sintéticas, `draft`, no publicadas
  ni verificadas. El piloto histórico de La Habana sigue en `review`.

## 3. Estrategia de assets con PixelLab (MCP)

El MCP de PixelLab está instalado como conector (`pixellab`, 149 herramientas).
Decisiones de uso:

- **No** usar una ilustración como fondo de mapa. PixelLab genera tilesets,
  objetos y sprites que se integran como assets del registro
  (`tools/world-content/content/assets/registry.json` + `THIRD_PARTY_NOTICES.md`).
- Orden de generación (reutilizable entre provincias, paleta consistente):
  1. Tileset top-down base (terreno urbano/tierra, calles y aceras).
  2. Tileset de conexión (p. ej. tierra↔asfalto, parque↔calle) encadenado.
  3. Objetos: árboles/palmas, farolas, mobiliario urbano, señales.
  4. Edificios por arquetipo (bodega, consultorio, escuela, mercado, casa,
     delegación…) como objetos reutilizables.
  5. Personaje base con animaciones (idle/walk) si el sistema de NPC lo requiere.
- Cada generación se registra aquí (§6) con coste, fecha y procedencia, y el
  asset se descarga y versiona en el repo (los UUID de PixelLab son la clave
  de descarga, pero el repo debe guardar los PNG resultantes).
- Saldo de partida (2026-12-22): plan trial, **40 generaciones**, $0.00 USD,
  bonus diario +5 (máx. 20). Concurrencia: 1 job. Alcance cada generación.

## 4. Mapa de trabajo por fases (Prompt Maestro §15)

- [x] **A. Investigación/auditoría** — este documento (§1–§3).
- [x] **B. Diseño Camagüey** — ver `CAMAGUEY-DISENO-PROVINCIAL.md` (B1 provincial, 2026-12-23) — representación provincial, municipios, ciudad de
      Camagüey en barrios/zonas, red de calles, plazas, edificios e interiores
      como datos del registro (sin inventar cartografía oficial).
- [ ] **C. Generación** — assets PixelLab registrados + escenas jugables.
- [ ] **D. Integración** — dominio + exportación + render, sin romper paridad. (D/E1: geometría autoritativa y enlace territorial; D/E2: Camagüey navegable en cliente/servidor con zona persistida por jugador.)
- [ ] **E. Validación** — pruebas del Prompt §14 + capturas.
- [ ] **F. Documentación** — manifiesto y fichas por territorio.
- [ ] **G. Entrega** — PR desde `feat/world-camaguey-pilot` siguiendo
      `.github/pull_request_template.md`.

## 5. Cola de trabajo (en orden; una unidad por chequeo si el saldo no alcanza para más)

1. **B1 — Diseño provincial Camagüey** ✅ (2026-12-23): `docs/world/CAMAGUEY-DISENO-PROVINCIAL.md`
   — 13 municipios (3001–3013) con fuentes ONEI/Ley 110/DL-269 verificables,
   roles de diseño y aproximación sintética documentada (sin cartografía oficial).
2. **C1 — Tileset base top-down** (calle/acera/tierra) vía PixelLab + registro
   del asset con licencia/procedencia. Descargar PNG al repo.
   - [x] C1a Tierra seca/hierba 16px generado y registrado (2026-12-23, coste 1; ver §6).
   - [x] C1b Hierba/asfalto 16px encadenado desde la hierba de C1a, generado y registrado (2026-12-23, coste 1; ver §6).
   - [x] C1c Asfalto/acera 16px encadenado desde el asfalto de C1b, generado y registrado (2026-12-23, coste 1; ver §6). Cadena C1 cerrada: tierra seca-hierba-asfalto-acera.
   - [x] C1d Objetos urbanos reutilizables (arboles/palmas, farolas, mobiliario) ✅ — unidad C3 completada el 2026-12-23 (ver §5.6); la escena piloto ya era navegable (D/E2).
   - [x] **B2/C2 Autoría de escena piloto** ✅ (2026-12-23): escena `barrio-camaguey-sintetico` en la fuente de contenido y exportada al cliente (5 escenas); sintética, `draft`, `territoryId: null` (ver §8). Sin gasto PixelLab.
3. **B2/C2 — Escena piloto "Camagüey — barrio"** ✅ (autoría, 2026-12-23):
   escena `barrio-camaguey-sintetico` (`urban-base`, INLAND, 480x360, ppu 1)
   con avenida + calle con aceras, plaza, 6 edificios por arquetipo
   (bodega, consultorio, escuela, mercado, casa, delegación), mobiliario y
   7 puntos de interacción; validada por el validador del dominio (0
   hallazgos) y exportada a `playable-scenes.json`. Es sintética con
   `territoryId: null`: el exporter rechaza escenas sintéticas con
   territorio real salvo el piloto histórico, y la paridad territorial
   exige que todo enlace coincida con el `territoryId` canónico. Por eso
   aún no hay enlace a `cu-camaguey-camaguey` en `TERRITORY_SCENE_LINKS`
   (documentado en `apps/web/src/territory/sceneLinks.ts`).
4. **D/E1 — Integración y validación** ✅ (2026-12-23): geometría
   autoritativa `CAMAGUEY_NEIGHBORHOOD` en `@nemesis/domain`
   (`packages/domain/src/camaguey-neighborhood.ts`, `testOnly: true`),
   registro cerrado `AUTHORITATIVE_NEIGHBORHOODS` (piloto + Camagüey) y
   exportador generalizado: la excepción de territorio para escenas
   sintéticas exige zona autoritativa registrada y la paridad
   contenido↔dominio se comprueba para todas ellas. La escena declara
   `territoryId: cu-camaguey-camaguey` y tiene enlace territorial
   (`synthetic: true`, `inDevelopment: true`, `published/verified: false`)
   en ambas copias de `sceneLinks.ts`. Rutas verificadas con `findPath`
   del dominio: spawn → los 7 lugares, sin destino dentro de edificios.
   **Corrección de autoría:** el ancla de la plaza (250,90) caía dentro del
   consultorio; se movió a (300,90) en dominio y contenido.
5. **D/E2 — Navegabilidad de la escena Camagüey** ✅ (2026-12-23):
   segunda zona jugable abierta en cliente y servidor. El servidor persiste
   la zona por jugador (`world_player_state.zone_id`, migración 0033,
   retrocompatible con backfill al piloto) y valida cada intención contra
   la zona registrada del jugador; `POST /players/me/zone` traslada con la
   misma disciplina optimista/idempotente y `GET /neighborhood?zone=<id>`
   sirve cualquier zona registrada (404 si no existe). El cliente dibuja la
   zona parametrizada (`NeighborhoodScene.setZone`, paridad contenido↔dominio
   por id antes de dibujar, escala desde la config) y la cambia solo cuando
   el servidor confirma (`GameView`: selector de zonas del registro). Prueba
   reproducible ejecutada: `services/api/src/player-store-zones.test.mjs`
   (Node, 3/3) — aparición en el piloto, cambio a Camagüey idempotente,
   destino fuera de zona rechazado, ruta real a la plaza con llegada por
   reloj del servidor, vuelta al piloto y rechazo de zona desconocida;
   dominio Node 5/5, pipeline 190/190, territorio 17/17, paridad OK,
   `scenes:check` al día, typecheck web OK. La escena sigue `draft` y el
   enlace territorial `inDevelopment`: `verified` exige además la captura
   en navegador y la suite vitest en CI (ver §8).
6. **C3 — Objetos y vegetación** reutilizables ✅ (2026-12-23): dos objetos
   Pro Flash 32x32 de 1 dirección generados y registrados en `draft`
   (palmera `923b52f2…` y árbol de sombra `cfa04a21…`, 5 generaciones cada
   uno; PNG RGBA verificados en `assets/pixellab/camaguey/`, SHA-256 en
   §6 y en `THIRD_PARTY_NOTICES.md`). Nuevo tipo de decoración `tree`
   (con `variant`) en `@nemesis/domain` con huella propia, dibujo
   procedural en el renderizador y validación de variante no finita;
   la escena Camagüey pasa de 8 a 16 decoraciones (2 palmeras nuevas y
   6 árboles en plaza, avenida, casa y mercado) y se reexportó al
   cliente. **Limitación honesta:** los PNG quedan como referencia de
   arte en `draft`; el render sigue dibujando por código hasta cargar
   texturas Phaser, así que no se marcan `verified`. Pruebas ejecutadas:
   dominio Node 5/5, pipeline 190/190, navegación store 3/3, paridad OK,
   `scenes:check` al día, typecheck web OK y `validateSceneConfig` sobre
   la escena con 0 errores (solo el warning histórico de escena sintética
   con territorio). Saldo tras el gasto: 27/40 (ver §7).
7. **B3 — Interiores por portales** ✅ (2026-12-23): contrato de portal en
   el dominio (`PortalSpec` opcional en la escena: parseo, destino no vacío
   ni a sí misma, radio lógico y huella visual dentro de la escena con el
   mismo marcador validado que los puntos), dibujo de puerta ámbar en el
   renderizador, y validación de grafo en el exportador: todo portal debe
   apuntar a una escena del paquete y tener portal de vuelta o el paquete
   no se publica. Contenido: dos escenas interiores nuevas
   (`interior-bodega-camaguey` e `interior-consultorio-camaguey`,
   `interior-base` 20x14, `draft`, sintéticas) con portal de salida al
   barrio, puertas de entrada en la boca sur de la bodega (105,116) y el
   consultorio (220,111) de Camagüey, y el par histórico del piloto
   (`puerta-bodega-piloto` ↔ `salida-bodega-piloto`). Zonas autoritativas
   interiores en el dominio (`INTERIOR_BODEGA_CAMAGUEY`,
   `INTERIOR_CONSULTORIO_CAMAGUEY`, sin obstáculos en v1, spawn junto a la
   puerta) registradas en `AUTHORITATIVE_NEIGHBORHOODS`: el servidor las
   sirve y acepta el cambio de zona, y el cliente las dibuja con la misma
   paridad contenido↔dominio de D/E2 (los interiores aparecen también en
   el selector de zonas, que es la vía actual de cambio; el portal es la
   puerta prevista en el mundo). **Limitación honesta:** activar un portal
   al entrar en su radio (teletransporte cliente→servidor al pisarlo) es
   trabajo posterior; B3 deja el contrato de datos, el contenido, el
   grafo validado y la navegabilidad de las zonas. Pruebas ejecutadas:
   dominio Node 6/6, navegación store 4/4 (incluye entrar a ambos
   interiores y volver), pipeline 191/191 (incluye portal sin vuelta
   bloqueando el paquete), `validateSceneConfig` con 0 errores en las 7
   escenas y casos negativos de portal rechazados, paridad OK,
   `scenes:check` al día (7 escenas), typecheck web y dominio OK;
   `validate` del catálogo demo sigue con 0 errores bloqueantes (7
   pendientes históricos). Sin gasto PixelLab.
8. **EXP-1 — Nuevitas (municipio 3005, costero)** ✅ (2026-12-23): primer
   municipio tras el piloto. Zona autoritativa `NUEVITAS_NEIGHBORHOOD`
   (`barrio-nuevitas-sintetico`, `testOnly`, 480×360, spawn (24,120), 6
   edificios con `visualId edificio-*-nuevitas`, 7 lugares: bodega,
   consultorio, escuela, malecón, mercado, casa y delegación) registrada en
   `AUTHORITATIVE_NEIGHBORHOODS` (5 zonas). Escena costera nueva en
   `scenes.json` (`coastal-base`, perfil `COASTAL`, territorio
   `cu-camaguey-nuevitas`, mar/playa/muelle ficticios, 12 decoraciones con
   kinds existentes) con paridad exacta dominio↔contenido exigida por el
   exportador. Enlace territorial en ambas copias de `sceneLinks.ts`
   (`synthetic`, `inDevelopment`, no publicada ni verificada) y corrección de
   la nota obsoleta de Camagüey («aún no es navegable» → navegable desde D/E2).
   Sin interior ni portales en esta unidad. Pruebas ejecutadas: dominio Node
   7/7 (incluye Nuevitas: spawn libre y ruta a cada lugar), navegación store
   5/5 (cambio de zona a Nuevitas y ruta al malecón), pipeline 192/192
   (8 escenas; cobertura 3 sintéticas en desarrollo), `scenes:export` +
   `scenes:check` al día (8 escenas, sha256
   7d4e49b53bf0e6a2c390d4424f181bb9ad65c6e98f829fd60ca2d5525e75f419),
   `validateSceneConfig` con 0 bloqueantes en la escena de Nuevitas, paridad
   territorial OK (184 ids), typecheck web OK y `validate` del catálogo demo
   con 0 errores bloqueantes. Sin gasto PixelLab.
9. **EXP-2 — Carlos Manuel de Céspedes (municipio 3001, rural/agrícola)** ✅
   (2026-12-23): zona autoritativa `CESPEDES_NEIGHBORHOOD` con id
   `barrio-cespedes-sintetico`, `testOnly`, perfil `INLAND`, 480×360, seis
   edificios por arquetipos compartidos y siete puntos de interacción. La
   escena sintética `draft` declara el municipio canónico
   `cu-camaguey-carlos-m-de-cespedes`; calles, plaza, edificios y objetos son
   una composición procedural, no cartografía ni ubicaciones reales. Identidad
   agrícola inspirada con cautela por EcuRed (fuente secundaria); nomenclatura
   y código corroborados con la DPA de ONEI citada en
   `CAMAGUEY-DISENO-PROVINCIAL.md`. Sin gasto PixelLab. Enlace `synthetic: true`,
   `inDevelopment: true`, `published/verified: false` en ambas copias de
   `sceneLinks.ts`. Pruebas: dominio Node 8/8 (spawn libre y rutas a los siete
   lugares), navegación API 6/6 (cambio de zona y llegada al mercado
   agropecuario), pipeline 193/193, `scenes:export` + `scenes:check` al día
   (9 escenas; SHA-256
   `f322aa7354e0374369fbf62f31f6db4e2adeb0f2072c8ad768dfa29feb7eacbb`),
   paridad territorial OK (184 IDs), typecheck web OK, `validate --strict` con
   0 errores bloqueantes (7 pendientes históricos). Vitest no se ejecutó en
   este sandbox por el bloqueo de dependencias opcionales descrito en §8.
10. **Expansión** ← siguiente unidad: resto de municipios de Camagüey (3002–3013, sin contar 3005, 3008 y 3001 ya hechos) y después las
   demás provincias en el orden del catálogo, una zona validada a la vez.

## 6. Registro de assets generados

| Fecha | Asset | Herramienta PixelLab | Coste | Destino en repo | Licencia/procedencia |
|---|---|---|---|---|---|
| 2026-12-23 | camaguey-tileset-tierra-hierba-16px — tileset Wang 16px tierra seca/hierba (16 tiles, 64x64px) | create_topdown_tileset standard | 1 generacion | assets/tilesets/camaguey-pilot/tileset-tierra-hierba-16px.png (+ .metadata.json) | PixelLab ToS 2026-10-30: propiedad del usuario, uso comercial/no comercial. SHA-256 a3267d5f10b7903cbbe48bd2fa750eb4269b54d3804f7cd05720fc6dc3d175da. Estado draft (pendiente revision propietario) |
| 2026-12-23 | camaguey-tileset-hierba-asfalto-16px — tileset Wang 16px hierba/asfalto (16 tiles, 64x64px), encadenado desde C1a | create_topdown_tileset standard | 1 generacion | assets/tilesets/camaguey-pilot/tileset-hierba-asfalto-16px.png (+ .metadata.json) | PixelLab ToS 2026-10-30: propiedad del usuario, uso comercial/no comercial. SHA-256 d3187869bdbedfce8ec578edbaa3782ee12bf1c98a363b7b485f24cbff991988. Estado draft. Borde marron pronunciado: revisar en integracion |
| 2026-12-23 | camaguey-tileset-asfalto-acera-16px — tileset Wang 16px asfalto/acera (16 tiles, 64x64px), encadenado desde C1b | create_topdown_tileset standard | 1 generacion | assets/tilesets/camaguey-pilot/tileset-asfalto-acera-16px.png (+ .metadata.json) | PixelLab ToS 2026-10-30: propiedad del usuario, uso comercial/no comercial. SHA-256 499bdf97145280beb961646371301ad765e145d3736bacd953dfc6fa52837ba3. Estado draft. Cadena completa tierra-hierba-asfalto-acera |
| 2026-12-23 | camaguey-palm-tree-32x32 — objeto Pro Flash 32x32, 1 direccion, vista cenital: palmera real reutilizable (unidad C3) | create_object_pro_flash | 5 generaciones | assets/pixellab/camaguey/camaguey-palm-tree-32x32.png | PixelLab ToS 2026-10-30: propiedad del usuario, uso comercial/no comercial. Object id 923b52f2-8ee2-426e-8fdc-d2132b158adc. SHA-256 342b8e0a9c404a09aa2d32ceb222cce17fb129b29daed26e5a77b908688bdedb. PNG RGBA 32x32 verificado. Estado draft (referencia de arte; render procedural hasta cargar texturas) |
| 2026-12-23 | camaguey-shade-tree-32x32 — objeto Pro Flash 32x32, 1 direccion, vista cenital: arbol de sombra de copa redonda para plazas (unidad C3) | create_object_pro_flash | 5 generaciones | assets/pixellab/camaguey/camaguey-shade-tree-32x32.png | PixelLab ToS 2026-10-30: propiedad del usuario, uso comercial/no comercial. Object id cfa04a21-5f27-4c53-89d2-a93de9d2ff8a. SHA-256 95863e98e25b5a3bd2c22f1e6abb6daa2ab43bbfbe9c066a7fc8268ddc503555. PNG RGBA 32x32 verificado. Estado draft (referencia de arte para la decoracion tree; render procedural) |

## 7. Registro de chequeos de créditos (cada 2 h desde 2026-12-23; antes cada 12 h)

| Fecha/hora (UTC) | Créditos USD | Generaciones restantes | Generaciones hoy | Decisión |
|---|---|---|---|---|
| 2026-12-23 02:29 | $0.00 | 40 / 40 (trial) | 5 | Saldo inicial confirmado con `get_balance`; se programa el chequeo cada 12 h y se inicia la Fase B |
| 2026-12-23 03:34 | $0.00 | 39 / 40 (trial) | 4 | Primera generacion manual: tileset tierra/hierba Camaguey (coste 1) completado, descargado y validado; ver §6 |
| 2026-12-23 03:37 | $0.00 | 38 / 40 (trial) | 3 | Paso C1b manual: tileset hierba/asfalto encadenado desde C1a (coste 1) completado, descargado y validado; ver §6 |
| 2026-12-23 03:51 | — (sin cambios) | 38 / 40 (trial) | 3 | Programacion actualizada de cada 12 h a cada 2 h por instruccion del propietario, con regla de pausa diaria si Manus no tiene creditos |
| 2026-12-23 05:32 | $0.00 | 37 / 40 (trial) | 2 | Disparo programado 2h: paso C1c asfalto/acera encadenado desde C1b (coste 1) completado, descargado y validado; ver §6 |
| 2026-12-23 07:30 | $0.00 | 37 / 40 (trial) | 2 | Disparo programado 2h: unidad B1 (diseno provincial Camaguey) completada sin gasto PixelLab; ver CAMAGUEY-DISENO-PROVINCIAL.md |
| 2026-12-23 09:30 | $0.00 | 37 / 40 (trial) | 2 | Disparo programado 2h: unidad B2/C2 (autoria escena barrio-camaguey-sintetico) completada sin gasto PixelLab; pipeline 190/190, paridad OK, validate 0 errores; ver §5.3 y §8 |
| 2026-12-23 11:30 | $0.00 | 37 / 40 (trial) | 2 | Disparo programado 2h: unidad D/E1 (geometria autoritativa CAMAGUEY_NEIGHBORHOOD + enlace territorial + paridad generalizada) completada sin gasto PixelLab; dominio Node 5/5, pipeline 190/190, paridad OK, validate 0 errores; ver §5.4 y §8 |
| 2026-12-23 13:30 | $0.00 | 37 / 40 (trial) | 2 | Disparo programado 2h: unidad D/E2 (Camaguey navegable cliente/servidor: zone_id persistido, POST /players/me/zone, escena parametrizada con selector) completada sin gasto PixelLab; prueba Node de navegacion 3/3, dominio 5/5, pipeline 190/190, paridad OK; ver §5.5 y §8 |
| 2026-12-23 15:30 | $0.00 | 37 / 40 (trial) | 2 | Disparo programado 2h: consulta de saldo al inicio (37 restantes); coste confirmado con get_pro_flash_capabilities (objeto 32x32, 1 direccion = 5 generaciones) |
| 2026-12-23 15:33 | $0.00 | 27 / 40 (trial) | 4 | Unidad C3 completada: palmera + arbol de sombra Pro Flash (5+5 generaciones), PNG verificados e integrados en registro/dominio/render/escena; quedan 27, sobre el margen de ~25 del manifiesto; ver §5.6 y §6 |
| 2026-12-23 17:30 | $0.00 | 27 / 40 (trial) | 4 | Disparo programado 2h: saldo sin cambios (27 restantes, 0 jobs); unidad B3 (interiores por portales) completada sin gasto PixelLab; ver §5.7 |
| 2026-12-23 19:31 | $0.00 | 27 / 40 (trial) | 4 | Disparo programado 2h: saldo sin cambios (27 restantes, 0 jobs activos); unidad EXP-1 (Nuevitas costera) completada sin gasto PixelLab; ver §5.8 |
| 2026-12-23 21:30 | $0.00 | 27 / 40 (trial) | 4 | Saldo confirmado con `get_balance` (0 jobs); unidad EXP-2 Céspedes completada proceduralmente, sin gasto PixelLab; ver §5.9 |
| 2026-12-27 17:34 | $0.00 | 27 / 40 (trial) | 20 (bonus diario disponible) | Reanudación manual: saldo reconfirmado con `get_balance` (0 jobs activos); se cierra y publica EXP-2 sin gasto PixelLab porque la escena ya quedó resuelta proceduralmente |

## 8. Decisiones y limitaciones conocidas

- El demo `camaguey-demo` es un catálogo de datos válido pero **no** es una
  escena jugable del cliente; no se reutiliza como mapa, solo como referencia
  de estructura (y sus 6 assets `pending` no se dan por aprobados).
- La geometría jugable de Camagüey será **sintética y documentada** hasta
  disponer de cartografía abierta verificable integrada al pipeline; el
  validador impide presentarla como territorio real.
- PixelLab (plan trial): 40 generaciones + 5/día. El mundo completo de Cuba
  no cabe en ese saldo: el trabajo avanza por reutilización de assets y
  generación procedural de escenas; el gasto de PixelLab se reserva a
  tilesets/objetos base reutilizables. Si se requiere más volumen, hará falta
  ampliar el plan de PixelLab (decisión del propietario).
- **Enlace territorial (D/E1) y navegabilidad (D/E2) resueltos:** la
  escena `barrio-camaguey-sintetico` declara
  `territoryId: cu-camaguey-camaguey`, está enlazada en ambas copias de
  `TERRITORY_SCENE_LINKS` (`synthetic: true`, `inDevelopment: true`,
  `published/verified: false`) y ya es navegable: el servidor persiste la
  zona por jugador (migración 0033) y valida contra ella, y el cliente la
  dibuja tras confirmación del servidor. La vía fue endurecer el contrato,
  no relajarlo: solo las zonas del registro cerrado
  `AUTHORITATIVE_NEIGHBORHOODS` del dominio pueden declararse, y tanto el
  exportador como la escena comprueban su paridad exacta. Sigue sin
  marcarse `verified`: falta la captura en navegador y la suite vitest en
  CI (el sandbox no puede ejecutarlas, ver abajo).
- **vitest no ejecutable en este sandbox:** `npm test -w @nemesis/territory`
  y la suite web fallan al arrancar por `@rollup/rollup-linux-arm64-gnu`
  ausente (bug de dependencias opcionales de npm), también en HEAD limpio
  sin cambios de esta rama. Las validaciones ejecutadas son las de Node
  (`node --test`), `scenes:check`, paridad territorial, `validate` del
  pipeline y `typecheck` de web. La suite vitest debe correr en CI.
- Concurrencia PixelLab trial: 1 job simultáneo; las generaciones tardan
  2–5 min. En cada chequeo se recoge el resultado con `wait_for_jobs`.
- **Portales B3 (contrato y activación):** el campo `portals` de una escena
  es opcional y retrocompatible; el validador de escena única no conoce el
  destino (solo geometría/plantilla) y el exportador del paquete exige
  destino presente y portal de vuelta. Las zonas interiores no tienen
  obstáculos en v1 (se camina libre por el suelo) y su cambio se hace hoy
  por el selector de zonas del registro, igual que D/E2; queda pendiente
  la activación automática al pisar una puerta. `verified` sigue exigiendo
  captura en navegador y vitest en CI.
- **Build de `services/api` en este sandbox:** `npm run build -w @nemesis/api`
  falla por módulos de workspace no construidos en el sandbox
  (`@nemesis/economy-world`, `@nemesis/npc`) y un error previo en
  `policies.test.ts`, ajenos a esta rama; el `dist` previo sí permite
  ejecutar las pruebas Node del store (4/4). La compilación completa debe
  confirmarse en CI.
