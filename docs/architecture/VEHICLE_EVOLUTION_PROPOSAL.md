# Propuesta técnica: vehículos funcionales (Fase 5)

**Estado:** propuesta de arquitectura. **No implementa vehículos funcionales.**
Se separa de las PR de integración #160–#163/#159 y no cambia el
comportamiento actual. Los coches siguen siendo decoración estática dibujada
por el cliente, sin conducción, colisión, rutas, persistencia ni sincronización.

Base: `main` `507aaee0d9bdcaedb58f2e7b3dbf38ffd5f81736` (incluye #162 y #163).
Referencias reales: `docs/art/NEXT_PHASE_PLAN.md` (inventario de 8 celdas
consumidas y 24 sin consumidor), `apps/web/src/game/territory/decorationSprites.ts`,
`apps/web/src/game/territory/drawTerritoryScene.ts`,
`apps/web/src/game/territory/assetConsumers.test.ts`,
`tools/world-content/content/playable-scenes/scenes.json` y
`docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md`.

## 1. Punto de partida comprobado

- En `scenes.json`, los vehículos son `decorations` con `kind: "car"`:
  `barrio-primer-encuentro` tiene 6, `costa-sintetica` 1 y
  `zona-comercial-sintetica` 1.
- El render los trata como decoración: `planDecorationPlacements` asigna un
  frame del atlas `vehicles-cuban-v001`, pivote `(0.5, 28/32)`, huella
  `DECORATION_FOOTPRINTS_PX` y profundidad por pies. No existe una entidad de
  dominio «vehículo».
- El arte solo tiene dos dibujos por modelo: columnas 0 y 2 son idénticas
  (vertical) y columnas 1 y 3 son idénticas (horizontal). No hay frente,
  trasera ni espejado distintos. La orientación visual actual se elige por
  colocación, no por movimiento.
- El servidor es la autoridad del mundo y del movimiento; el cliente dibuja y
  predice. La orientación visual de un sprite no puede modificar la posición
  lógica ni la geometría autoritativa.

## 2. Principios de la evolución

1. **Autoridad del servidor.** Posición lógica, estado, ruta, ocupantes,
   aparcamiento, colisiones con valor de dominio y persistencia pertenecen al
   servidor (`services/api`) y a las reglas puras de `packages/domain`. El
   cliente solo envía intenciones y dibuja el estado confirmado, con
   interpolación visual.
2. **Separación entre lógica y orientación visual.** La posición lógica es un
   punto en las coordenadas del mundo (las mismas que usa el peatón). El rumbo
   (`heading`) es un dato aparte. Cambiar el sprite de horizontal a vertical o
   aplicar un espejado es una decisión de render; nunca suma un desplazamiento
   ni rota coordenadas lógicas. La huella de colisión es una forma de dominio
   independiente del rectángulo del sprite.
3. **Primero el contrato, después el arte.** Con dos dibujos por modelo, el
   render puede mapear `north/south` al dibujo vertical y `east/west` al
   horizontal sin falsear el arte ni pedir assets nuevos. Un frente/trasera
   distinto exige aprobación de arte y derechos (gate de assets sigue cerrado).
4. **Parámetros sin inventar.** Velocidad, aceleración, capacidad de
   aparcamiento, densidad de tráfico, tiempos de parada y consecuencias de
   atropello son parámetros del propietario. Se implementan como configuración
   validada y desactivada por defecto hasta que estén en el registro de
   parámetros; las pruebas usan valores `TEST_ONLY` explícitos.
5. **Medir antes de optimizar.** El coste móvil se mide con
   `window.__NEMESIS_PERF__` (Fase 4) y `docs/operations/ANDROID_DEVICE_BENCHMARK.md`;
   no se fijan presupuestos de rendimiento sin medición real.

## 3. Arquitectura propuesta

### 3.1 Dominio puro (`packages/domain`, sin Phaser ni React)

- `VehicleSpec`: modelo del atlas (`almendron`, `car-modern`, …), dimensiones
  lógicas de colisión, velocidad máxima y aceleración configurables.
- `VehicleState`: `id`, `specId`, `position {x, y}` lógica, `heading` en
  grados o cardinal + vector, `speed`, `state: 'parked' | 'moving' | 'blocked'`,
  `routeId | null`, `nextWaypoint | null`, `ownerId | null`, `revision`.
- `RoadGraph`: nodos y aristas derivados de la geometría autoritativa de la
  escena (calles y aceras existentes). No se dibujan calles nuevas para
  vehículos. El grafo se valida contra la escena con el mismo criterio que
  `scene-content.test.mjs`.
- `ParkingSpot`: `id`, posición, `heading` de aparcado, capacidad (1 por
  plaza), ámbito (escena) y estado de reserva.
- `advanceVehicle(state, dtMs, context)`: paso determinista con reloj continuo
  (tiempo real transcurrido, no número de ticks): avance según velocidad,
  giro limitado, detección de colisión contra obstáculos, vehículos y peatones,
  parada y espera. La misma entrada y el mismo `dtMs` producen el mismo estado
  en servidor, pruebas y cliente.
- `planRoute(graph, from, to)`: búsqueda determinista sobre el grafo (A* con
  desempate estable) que devuelve waypoints. La ruta no cambia la posición
  lógica directamente: alimenta `advanceVehicle`.

### 3.2 Servidor y persistencia (`services/api` + PostgreSQL)

- Tablas nuevas (expand/contract, numeración coordinada con las migraciones
  vigentes):
  - `vehicles`: identidad, `spec_id`, posición, `heading`, estado, `revision`,
    `owner_character_id` nullable, timestamps.
  - `vehicle_parking_spots`: plazas por escena y su ocupante actual, con
    restricción única para impedir dos reservas.
  - `vehicle_routes`: ruta activa por vehículo o cálculo en memoria a partir de
    la petición; si se persiste, incluye waypoints versionados.
- Comandos/eventos versionados e idempotentes:
  - `vehicle:spawn` / `vehicle:despawn` (solo sistema/administración).
  - `vehicle:driveTo` (destino o plaza), `vehicle:stop`, `vehicle:park`.
  - `vehicle:board` / `vehicle:leave` si el propietario autoriza vehículos de
    jugador; si no, quedan fuera de la primera fase.
- Resolución de movimiento en el servidor con reloj continuo y la misma fórmula
  de progreso que el peatón; el cliente no envía posiciones finales, solo la
  intención. Cada comando lleva clave idempotente; repetirlo no duplica efectos.
- Validación de distancia, pertenencia a escena, plaza libre, estado y
  revisión. Conflictos devuelven error explícito y el cliente reconcilia con el
  último snapshot autoritativo.
- Sincronización: snapshot al entrar en la escena y delta por tick o evento;
  si el cliente se reconecta, descarta la predicción y adopta el snapshot.
- Los vehículos NPC se simulan en el servidor (o en un ticker de dominio
  compartido con autoridad única); nunca en cada cliente por separado, para
  evitar posiciones divergentes.

### 3.3 Render y cliente (`apps/web`)

- Los vehículos activos dejan de ser `decorations` estáticas y pasan a un
  consumidor propio que lee el snapshot autoritativo.
- El render interpola posición y `heading` visualmente entre revisiones. El
  `heading` elige el dibujo disponible (vertical/horizontal) y, cuando el arte
  lo permita, espejado; la posición lógica dibujada es siempre la del snapshot.
- Colisión visual: la huella de dominio (forma lógica) se dibuja/solapa con
  `DECORATION_FOOTPRINTS_PX` solo como referencia de anclaje; no se usa la
  huella del sprite como colisión autoritativa.
- Las decoraciones `car` existentes se sustituyen por vehículos activos de una
  en una escena, no se duplican: la escena no puede tener a la vez el sprite
  estático y la entidad activa en el mismo punto.
- Prueba clave de regresión: al cambiar `heading` de este a norte, `x`/`y`
  lógicos y la forma de colisión no cambian; cambia solo el frame visual.

### 3.4 Interacción con peatones

- Los peatones son actores autoritativos (jugador y NPC). Un vehículo en
  movimiento consulta su forma de colisión y su velocidad; si hay un peatón en
  la trayectoria, frena dentro de la distancia de parada configurada.
- Un vehículo aparcado ocupa plaza y colisión estática mientras esté activo;
  una plaza reservada no se comparte.
- Consecuencias de un contacto (empujón, daño, sanción) son reglas de dominio
  configurables; no se inventan en esta propuesta. Hasta que el propietario
  defina el parámetro, el contacto se resuelve como bloqueo/parada y evento
  auditable, sin efectos no aprobados.
- Los NPC conductores siguen el mismo `advanceVehicle` y el mismo grafo que
  los vehículos de jugador; no hay una «IA de cliente» distinta.

### 3.5 Persistencia y sincronización: reglas de integridad

- Toda mutación de estado pasa por transacción y evento de dominio; el estado
  autoritativo se puede reconstruir desde PostgreSQL.
- `revision` monotónica por vehículo para ordenar deltas; un delta con
  revisión menor o igual se descarta en el cliente.
- Las plazas se reservan en transacción (`UPDATE ... WHERE occupant IS NULL`
  o restricción equivalente) y se liberan al salir o al desaparcar.
- Un vehículo no se elimina si tiene ocupantes o una reserva activa sin
  liberar; el cierre de sesión de un jugador libera su intención de ruta pero
  no borra el vehículo persistido.
- Los eventos llevan versión y esquema; los cambios de esquema son
  expand/contract.

## 4. Coste de simulación y rendimiento móvil

- El tick de dominio es independiente del refresco de render; el cliente
  interpola. El número de ticks por segundo y el límite de vehículos activos
  son parámetros configurables, no constantes inventadas.
- Índice espacial por escena (rejilla o partición) para colisiones
  vehículo-obstáculo y vehículo-peatón; sin recorrer todas las entidades en
  cada paso.
- Los vehículos lejanos a la cámara pueden actualizar solo lógica (sin
  sprites ni animaciones) y los activos cercanos dibujarse con el atlas ya
  existente; no se añaden texturas nuevas sin aprobación de assets.
- La sonda `window.__NEMESIS_PERF__` (Fase 4) y el procedimiento de
  `ANDROID_DEVICE_BENCHMARK.md` miden FPS, frame time, heap, transiciones y
  sesión prolongada con y contra vehículos activos. No se publican resultados
  de escritorio como resultados móviles.
- Pruebas de estrés de dominio (muchos vehículos y rutas) en Node, sin GPU,
  más mediciones reales en los dos teléfonos antes de fijar presupuestos.

## 5. Fases de implementación y criterios de aceptación

Cada fase es una PR pequeña, reversible y separada de #160–#163/#159.

| Fase | Alcance | Criterios verificables | Pruebas |
|---|---|---|---|
| V0 (hecho) | Inventario estático y arte | 8/32 celdas consumidas; 2 dibujos por modelo; sin conducción ni colisión | `assetConsumers.test.ts` (#162) |
| V1 | Contratos de dominio y grafo de una escena piloto (`barrio-primer-encuentro`) | `VehicleState`, `RoadGraph`, `ParkingSpot`, `advanceVehicle` y `planRoute` puros; parámetros `TEST_ONLY`; escena valida grafo | Unitarias de dominio, deterministas con `dtMs` y reloj continuo; validación de contenido |
| V2 | Persistencia y API autoritativa (aún sin render funcional) | Migraciones PG17/18, comandos idempotentes, snapshot/delta, reserva de plaza transaccional | Integración PG17/18, idempotencia, concurrencia de plazas, actualización de esquema |
| V3 | Render de vehículos activos y orientación | Sustitución de decoraciones `car` por entidades activas; `heading` no altera `x/y`; fallback si falta el frame | Pruebas de render/orientación, E2E que compara posición lógica antes/después de girar |
| V4 | Tráfico NPC y rutas | Varios NPC con rutas deterministas; parada ante peatón; sin divergencia entre clientes | Dominio + integración; estrés de muchos vehículos; rendimiento local |
| V5 | Aparcamiento e interacción de jugador (solo si el propietario lo autoriza) | Plazas, ocupantes, permisos y persistencia; consecuencias según parámetros aprobados | Seguridad/autorización, integración, E2E de aparcar/desaparcar |

Cada fase debe incluir migración (si aplica), pruebas, documentación, anatomía
de rollback (feature flag o desactivación de la simulación) y actualización de
`docs/status/CURRENT_STATUS.md`. Una fase no se considera completa si solo
existe el modelo o la pantalla.

## 6. Riesgos y decisiones abiertas

- **Riesgo de doble autoridad:** si el cliente dibuja vehículos por su cuenta y
  el servidor también los mueve, aparecen divergencias. Se mitiga con autoridad
  única y reconciliación por `revision`.
- **Riesgo de coste móvil:** muchos NPC y colisiones pueden degradar el
  rendimiento. Se mitiga con tick desacoplado, índice espacial y presupuestos
  medidos; no se optimiza antes de medir.
- **Riesgo de arte:** el atlas actual no distingue frente/trasera ni
  espejado. Se acepta el mapeo a dos dibujos hasta que el titular apruebe arte
  nuevo; el gate de assets permanece cerrado.
- **Decisiones reservadas al propietario:** alcance (solo NPC o también
  vehículos de jugador), valores de velocidad/aceleración, capacidad de plazas,
  densidad de tráfico, consecuencias de atropello, escenas habilitadas y
  presupuestos de rendimiento.
- **Fuera de alcance:** conducción libre del jugador sin reglas de dominio,
  tráfico entre escenas, armas, daños a edificios, nuevos assets sin aprobación
  y cualquier despliegue.

## 7. Próxima tarea concreta

Implementar V1 en una PR independiente: tipos y funciones puras de
`VehicleState`, `RoadGraph`, plaza y `advanceVehicle`/`planRoute` con pruebas
deterministas y parámetros `TEST_ONLY`, usando la geometría real de
`barrio-primer-encuentro`. No conectar aún el render ni el servidor.
