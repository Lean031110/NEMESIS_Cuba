# Contrato de diálogo NPC para la UI

**Estado:** contrato cerrado; superficie visual pendiente de coordinación.
**Autoridad:** servidor. El cliente no decide presencia, intención, memoria, precio, saldo ni permisos.

Este documento fija lo que la UI puede consumir y mostrar. No autoriza a editar
`apps/web/src/game/**`, `apps/web/src/geography/**`, Phaser ni ninguna ruta
reservada. La implementación visual necesita una rama y una ubicación acordadas
con el propietario.

## 1. Rutas reales

Las rutas viven en `services/api/src/dialogue.ts`. No existe una ruta separada
`/dialogue/topics`: los temas se leen con el `GET` de la conversación.

| Método | Ruta | Uso |
| --- | --- | --- |
| `GET` | `/worlds/:worldId/npcs/:npcId/dialogue` | Abrir el panel y listar temas, sin consumir turno. |
| `POST` | `/worlds/:worldId/npcs/:npcId/dialogue` | Enviar `{ "text": "..." }` **o** `{ "optionId": "..." }`. |

Ambas exigen sesión de jugador y presencia autoritativa. `worldId` y `npcId`
deben pasar los patrones del servidor. La API no acepta texto y opción juntos.

### Respuesta de apertura

```json
{
  "npc": { "npcId": "npc-marta-bodega", "displayName": "Marta", "placeId": "bodega-la-esquina" },
  "contentVersion": "0123456789abcdef",
  "traits": ["..."],
  "turnIndex": 0,
  "openTopicId": null,
  "lastOptions": [],
  "topics": [{ "id": "shop.ask_stock", "label": "Preguntar por existencias", "topic": "shop" }]
}
```

### Respuesta de turno

```json
{
  "npc": { "npcId": "npc-marta-bodega", "displayName": "Marta" },
  "source": "text",
  "text": "Respuesta escrita y saneada por el servidor.",
  "options": [
    {
      "id": "option-id",
      "label": "Texto de la opción",
      "intentId": "shop.ask_price",
      "nodeId": null,
      "command": null
    }
  ],
  "topic": "shop",
  "contentVersion": "0123456789abcdef",
  "turnIndex": 1
}
```

`source` es `text` o `option`. `text` se renderiza como texto, nunca como HTML.
`options[].command` es una propuesta tipada; la UI solo puede abrir una app,
misión, perfil o tema permitido. No ejecuta pagos ni cambios de saldo.

## 2. Estados del cliente

| Estado | Entrada | Salida | UI |
| --- | --- | --- | --- |
| `closed` | El jugador no ha abierto el panel. | `opening` al pulsar el NPC. | Sin panel. |
| `opening` | `GET` en curso. | `ready`, `unavailable` o `error`. | Indicador de carga; no bloquear el mundo. |
| `ready` | Temas y `turnIndex` recibidos. | `submitting` al enviar texto u opción. | Texto del NPC, opciones y campo de texto. |
| `submitting` | `POST` en curso. | `ready` con nuevo turno o error. | Deshabilitar envío; mantener el texto del jugador en memoria local. |
| `unavailable` | `403 not_nearby`, `503 dialogue_presence_unavailable`, `404 npc_not_found`, `409 npc_inactive` o `404 npc_dialogue_unavailable`. | Reintento explícito. | Explicar el motivo sin inventar cercanía ni presencia. |
| `error` | Error de red, `400`, `413`, `415` o `409 dialogue_conflict`. | Reintento. | Mensaje breve y opción de reintentar. |

Un `409 dialogue_conflict` significa que otro turno cambió la sesión. La UI
debe recargar el `GET` antes de reintentar; no reenviar el mismo texto a ciegas.

## 3. Reglas de producto

1. **Sin generación local:** no hay LLM, embeddings, RAG ni servicio externo.
   Todo texto mostrado llega del catálogo versionado y del motor determinista.
2. **Sin autoridad económica:** la UI no calcula precios, stock, salarios ni
   saldos. Solo muestra `text` y las opciones ofrecidas.
3. **Sin persistencia de transcripción:** la UI no envía ni guarda el texto del
   jugador en almacenamiento del navegador. La sesión del servidor guarda IDs,
   temas, banderas y memoria estructurada, no el texto.
4. **Presencia real:** el cliente no puede forzar el diálogo si el servidor
   responde `403` o `503`. No se añade un botón de "hablar" fuera del radio.
5. **Accesibilidad:** el panel es un `dialog` con nombre accesible, foco atrapado,
   cierre con `Escape`, retorno de foco al NPC y `aria-live="polite"` para el
   texto nuevo. Las opciones son botones nativos; los objetivos táctiles miden
   al menos 44×44 px.
6. **Móvil primero:** el panel no tapa el HUD de forma permanente, respeta
   `prefers-reduced-motion` y no introduce desplazamiento horizontal.
7. **Sin estilos locales arbitrarios:** cuando se implemente, usará
   `packages/design-system` y sus tokens; no creará botones, tarjetas ni campos
   propios.

## 4. Mapa de errores

| HTTP | `error` | Acción UI |
| --- | --- | --- |
| 400 | `invalid_request`, `text_too_long` | Corregir el texto; no reintentar automáticamente. |
| 401 | `unauthenticated` | Enviar al acceso. |
| 403 | `forbidden`, `not_nearby` | Cerrar el panel; explicar que debe acercarse. |
| 404 | `npc_not_found`, `npc_dialogue_unavailable` | Cerrar; no mostrar NPC inexistente. |
| 409 | `npc_inactive`, `dialogue_conflict` | Cerrar o recargar el `GET`. |
| 413 | `payload_too_large` | Acortar el mensaje. |
| 415 | `unsupported_media_type` | Usar JSON. |
| 503 | `dialogue_presence_unavailable` | Mostrar "no disponible"; no fingir presencia. |

## 5. Ubicación y coordinación de archivos

La UI no se implementa en esta entrega. Cuando el propietario lo autorice, la
propuesta es:

- nuevo componente aislado en `apps/web/src/features/dialogue/` (o la ruta que
  el dueño apruebe), consumiendo la API anterior;
- un único punto de montaje en la capa React del HUD, **sin** tocar Phaser ni
  `apps/web/src/game/**` hasta coordinarlo;
- pruebas de contrato de API en `services/api/src/dialogue.test.ts` y pruebas
  E2E de teclado, foco, axe y 360×640/390×844 cuando exista la superficie.

Cualquier cambio en `apps/web/src/game/**` o `apps/web/src/geography/**`
requiere coordinación previa de archivos y rutas. Este documento no reserva ni
modifica esos directorios.

## 6. Criterios de aceptación de la futura UI

- Abre con `GET`, muestra temas y no consume turno.
- Envía texto con `POST`, limita a 280 caracteres y muestra la respuesta del
  servidor sin interpretar HTML.
- Reutiliza `optionId` exactamente como lo devolvió el turno anterior.
- No anuncia la función dentro de `/juego` hasta que la superficie visual, la
  presencia y la prueba E2E estén verdes.
- No crea dinero, no modifica precios ni permisos, y no guarda texto del jugador
  en el navegador.
