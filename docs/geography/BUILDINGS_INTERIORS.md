# Edificios, servicios e interiores

## Catálogo

`ARCHETYPE_SPECS` define, por arquetipo:

- categoría (`residential`, `commercial`, `institutional`, `public`);
- tamaño base;
- si es interactivo;
- plantilla de interior;
- servicios que ofrece;
- aplicación del teléfono;
- capacidad;
- horario;
- perfiles ambientales donde aparece.

Arquetipos mínimos: casa, bodega, CADECA, mercado, escuela, consultorio,
hospital, farmacia, correo, delegación, banco, restaurante, cafetería, parque,
transporte, taller, gasolinera e industria.

Los edificios decorativos se marcan `interactive: false` y no tienen interior.
Los interactivos siempre tienen `interiorId`, acceso y punto exterior.

## Servicios esenciales

Cada municipio garantiza:

`bodega`, `consultorio`, `escuela`, `farmacia`, `mercado`, `banco`, `correo`,
`delegacion`, `restaurante`, `transporte`.

La validación falla si falta uno. Los servicios adicionales dependen de la
plantilla y de la semilla.

## Interiores

`generateInterior` produce:

- `bounds` absolutos iguales a la huella del edificio;
- un pasillo de acceso junto a la puerta;
- habitaciones sin solape y dentro de la huella;
- puertas interiores entre pasillo y habitación;
- una puerta exterior bidireccional;
- `spawn` en el pasillo;
- `exit` en la puerta exterior.

Las habitaciones se reducen en edificios pequeños: el generador calcula cuántas
caben con un mínimo de 8 unidades y evita solapes. Un interior siempre tiene al
menos una habitación.

## Accesos

`validateBuildingAccess(pkg, request)` comprueba, en este orden:

1. el edificio existe;
2. es interactivo;
3. su estado de funcionamiento es `open`;
4. el jugador está dentro del radio del acceso;
5. el horario está abierto;
6. si es residencial, hay autorización;
7. existe interior y su id coincide.

Devuelve `spawn`, `exit` e `interiorId` o un motivo tipado:
`unknown-building`, `not-interactive`, `closed`, `too-far`, `unauthorized`,
`missing-interior`, `interior-mismatch`.

`validateInteriorExit(pkg, interiorId)` devuelve el acceso exterior del edificio.
No se permite teletransportar a otra escena sin pasar por estas comprobaciones.

## Horarios

Formato `HH:MM-HH:MM` o `24h`. Un horario nocturno (`22:00-06:00`) se interpreta
correctamente. La hora es la del servidor; el cliente no decide si está abierto.

## Proyección visual

`exportSettlementScene` mapea arquetipos a los prefabs compartidos. Los
arquetipos sin prefab propio (`taller`, `gasolinera`, `industria`) usan el
prefab comercial o de transporte más cercano para no crear estilos locales.

## Interiores navegables en el juego

La cadena completa está conectada:

1. `GET /public/geography/municipalities/:code/zone` devuelve `buildings` con
   los edificios interactivos, su acceso, horario, estado e `interiorId`.
2. `GameView` permite seleccionar un edificio, caminar hasta su acceso y pulsar
   **Entrar**. El botón solo se habilita a menos de 30 unidades del acceso.
3. `POST /worlds/:worldId/players/me/interiors/enter` valida sesión, versión,
   secuencia, distancia, estado y horario. La transición ocurre en una
   transacción y persiste `scene_id = interior-<interiorId>`.
4. `GET /public/geography/municipalities/:code/interiors/:interiorId` sirve el
   plano, las habitaciones, las puertas y los muros.
5. `zoneClient.ts` normaliza el plano a miliunidades locales; `NeighborhoodScene`
   dibuja suelo, habitaciones, puertas y salida, y desactiva el streaming
   municipal mientras dura el interior.
6. La salida solo se autoriza junto a la puerta exterior (radio de 4 unidades).
   `POST /worlds/:worldId/players/me/interiors/exit` devuelve al acceso del
   edificio en el municipio, conservando versión, secuencia e idempotencia.

`services/api/src/geography-zone.ts` genera muros de 140 miliunidades en los
bordes de cada habitación y deja un hueco alineado con cada puerta. El jugador
puede recorrer el pasillo y entrar en las habitaciones sin atravesar paredes.

## Pruebas

- interior por edificio interactivo y ninguno huérfano;
- puerta exterior única y bidireccional;
- habitaciones dentro de la huella y sin solapes;
- acceso correcto, lejano, cerrado, no autorizado e inexistente;
- salida al punto exterior correcto;
- muros dentro de la huella y ruta del acceso a una habitación atravesando la
  puerta;
- entrada y salida autoritativas en P2 con PostgreSQL real;
- entrada, dibujo del plano, salida y conservación de posición en E2E.

## Límites

- Los interiores son planos 2D, no geometría 3D.
- No todos los edificios decorativos tienen interior.
- El endpoint autoritativo solo abre edificios públicos; la autorización
  residencial requiere una relación de propiedad que aún no existe en el
  modelo de juego. La UI muestra el error del servidor si se intenta una casa.
- La certificación de rendimiento en hardware móvil físico sigue pendiente;
  las mediciones son en Node y Chromium headless.
