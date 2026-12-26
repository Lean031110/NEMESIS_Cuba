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
3. el jugador está dentro del radio del acceso;
4. el horario está abierto;
5. si es residencial, hay autorización;
6. existe interior y su id coincide.

Devuelve `spawn`, `exit` e `interiorId` o un motivo tipado:
`unknown-building`, `not-interactive`, `too-far`, `closed`, `unauthorized`,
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

## Pruebas

- interior por edificio interactivo y ninguno huérfano;
- puerta exterior única y bidireccional;
- habitaciones dentro de la huella y sin solapes;
- acceso correcto, lejano, cerrado, no autorizado e inexistente;
- salida al punto exterior correcto.

## Límites

- Los interiores son planos 2D, no geometría 3D.
- No todos los edificios decorativos tienen interior.
- La interfaz de entrada y salida en el juego aún no está conectada a
  `GameView`; la validación y el paquete están listos para hacerlo.
