# Primer barrio jugable — Barrio Primer Encuentro

**Estado:** IMPLEMENTED en `main`; selección e interacción de lugares verificadas en
la rama `feature/first-playable-place-interactions` (PR Draft).
**Naturaleza:** barrio ficticio de La Habana para el vertical slice. No es un
mapa real, no usa geometrías oficiales y no representa producción.

## Qué incluye

- Geometría autoritativa en `packages/domain/src/neighborhood.ts`:
  dimensiones, aparición, obstáculos y velocidad.
- Siete lugares con identidad, descripción y destino dentro del teléfono:
  bodega, consultorio, escuela, parque, mercado, casa de barrio y delegación.
- Colisiones y movimiento siguen calculándose en el servidor con
  `moveWithinZone`; el cliente solo dibuja y envía intenciones.
- Escena Phaser `apps/web/src/game/NeighborhoodScene.ts` con calles, edificios,
  marcadores, etiquetas y seis NPC `TEST_ONLY` con nombre y actividad visible.
- HUD con barrio, hora local, energía/hambre y posición autoritativa.
- La app Mundo lista los lugares y abre la app correspondiente sin crear tablas
  de instituciones ni canales artificiales.
- Los siete marcadores de la escena son interactivos y llevan a la app de su
  lugar solo cuando la posición confirmada está dentro del radio.

## API

`GET /worlds/:worldId/neighborhood`

- Exige sesión válida y mundo autorizado.
- Devuelve `id`, `name`, `municipality`, `testOnly`, dimensiones, aparición,
  obstáculos y lugares.
- `Cache-Control: private, max-age=60`.
- No acepta coordenadas del cliente.

`GET /worlds/:worldId/npcs` devuelve solo la proyección pública de los NPC
activos y visibles: nombre, lugar, posición, actividad y rutina. No expone
estado interno, memoria, objetivos ni percepciones.

## Destinos de los lugares

| Lugar | App | Motivo |
|---|---|---|
| Bodega La Esquina | Economía | Compras y canasta |
| Consultorio 28 | Perfil | Estado del personaje |
| Escuela República | Misiones | Tareas de la comunidad |
| Parque Central | Gente | Encuentro social |
| Mercado Agropecuario | Economía | Mercado estatal |
| Casa de Barrio | Chat | Conversaciones |
| Delegación Municipal | Perfil | Avisos y trámites (sin publicación oficial todavía) |

## Selección e interacción con lugares

El jugador puede seleccionar cualquiera de los siete lugares desde la escena
Phaser o desde la lista del teléfono. La selección no cambia la posición ni
abre nada por sí sola.

- **Marcadores interactivos.** `NeighborhoodScene` crea una zona sensible por
  lugar con `FIRST_NEIGHBORHOOD.places`: mismo id, mismas coordenadas y mismo
  radio que valida el servidor. `pilotNeighborhoodScene()` falla si el contenido
  de la escena deja de coincidir con el dominio, así que no existe un segundo
  catálogo de coordenadas. El marcador seleccionado se resalta y, cuando el
  jugador está dentro del radio, cambia al color de disponible.
- **Proximidad autoritativa.** `apps/web/src/game/placeInteraction.ts` calcula
  la distancia al lugar y el lugar actual con la última posición **confirmada**
  por el servidor. El borde exacto del radio cuenta como dentro. Si dos lugares
  se solapan gana el más cercano y un empate se resuelve por id.
- **Una sola fuente de posición.** `GameView` entrega a `WorldApp` cada estado
  confirmado, incluidas las reconciliaciones por conflicto de versión o de
  secuencia. `acceptConfirmedPosition` descarta respuestas con versión o
  secuencia anterior, y `AuthoritativeMovementClient` aplica la misma regla antes
  de notificar. La lectura inicial de `/players/me/position` también pasa por
  esa regla, así que el lugar mostrado no se queda obsoleto.
- **Navegación contextual.** Fuera del radio se muestra el lugar seleccionado,
  el aviso de que hay que acercarse y la acción deshabilitada. Dentro del radio
  se muestra la etiqueta real del lugar y la acción se habilita. La acción llama
  a `WorldApp.onNavigate` con el `app` canónico del lugar; no hay aplicaciones
  duplicadas.
- **Nada de teletransporte.** El cliente solo envía intenciones de movimiento.
  Ni la selección ni la interfaz modifican la posición.

| Lugar | `app` de destino |
|---|---|
| Bodega La Esquina | `economy` |
| Consultorio 28 | `profile` |
| Escuela República | `missions` |
| Parque Central | `social` |
| Mercado Agropecuario | `economy` |
| Casa de Barrio | `chat` |
| Delegación Municipal | `profile` |

## Qué es autoritativo y qué no

- **Autoritativo (servidor):** posición, colisiones, energía, tiempo del mundo,
  catálogo de lugares (id, nombre, coordenadas, radio, `app` y etiqueta de
  acción).
- **Derivado en el cliente:** qué lugar está seleccionado, cuál es el lugar
  actual según la última posición confirmada y si la acción está habilitada.
  Son proyecciones de estado del servidor, no decisiones de dominio.

## Límites explícitos

- No hay interiores, compra desde el mapa ni mapa nacional.
- Los NPC son simulados por el servidor; no hay economía, combate ni diálogo
  libre con ellos todavía.
- La delegación no publica avisos oficiales: falta el publicador administrativo
  y el modelo de membresías/instituciones.
- Los lugares son contenido ficticio y `testOnly`; los parámetros geográficos
  productivos siguen pendientes (`GEO-001`).
- No se crean canales de chat por cada lugar. La Casa de Barrio abre el chat
  existente; los demás lugares usan la app ya implementada.

## Pruebas

- `packages/domain/src/neighborhood.test.ts`: aparición libre, lugares fuera de
  edificios y rutas peatonales.
- `services/api/src/app.test.ts`: sesión obligatoria y contrato del barrio.
- `tools/npc-lab/run.mjs`: seis NPC, rutinas, idempotencia, dos workers,
  reinicio, aislamiento de mundos y dead-letter.
- `apps/web/src/game/placeInteraction.test.ts`: resolución del lugar por
  posición confirmada, fuera del radio, borde exacto, dos lugares próximos,
  selección determinista, posición nula, respuestas antiguas descartadas y
  selección/limpieza del lugar.
- `apps/web/src/game/movementClient.test.ts`: una respuesta de movimiento
  anterior no reemplaza la posición confirmada más nueva.
- `tools/e2e/run.mjs`: en los cinco tamaños (360×640, 390×844, 768×1024,
  1280×720 y 1366×768) se abre Mundo, se verifican los siete lugares, se
  selecciona el marcador de la bodega en la escena, se comprueba que la acción
  está deshabilitada fuera del radio, se camina con los controles existentes, se
  comprueba que la acción se habilita, que la bodega abre Economía y que el
  estado de proximidad vuelve a deshabilitarse al alejarse. También se
  selecciona un NPC, se comprueban HUD y píxeles de la escena, la recarga
  conserva la posición confirmada y corre el flujo de dos jugadores.

**Estado:** IMPLEMENTED y verificado con pruebas locales reproducibles en la
rama `feature/first-playable-place-interactions`. Un CI en verde no sustituye la
validación funcional en cada candidato; consulta la PR para la evidencia de la
última ejecución.
