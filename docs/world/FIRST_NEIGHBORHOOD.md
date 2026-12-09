# Primer barrio jugable — Barrio Primer Encuentro

**Estado:** IMPLEMENTED / VERIFIED en la rama `feature/notification-system-completion`.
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
  marcadores y etiquetas.
- La app Mundo lista los lugares y abre la app correspondiente sin crear tablas
  de instituciones ni canales artificiales.

## API

`GET /worlds/:worldId/neighborhood`

- Exige sesión válida y mundo autorizado.
- Devuelve `id`, `name`, `municipality`, `testOnly`, dimensiones, aparición,
  obstáculos y lugares.
- `Cache-Control: private, max-age=60`.
- No acepta coordenadas del cliente.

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

## Límites explícitos

- No hay interiores, NPC visibles, compra desde el mapa ni mapa nacional.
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
- `tools/e2e/run.mjs`: en los tres tamaños se abre Mundo, se verifica la lista
  de lugares y se entra a la bodega; además corre el flujo de dos jugadores.
