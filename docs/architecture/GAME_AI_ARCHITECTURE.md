<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8fcb72bcb103b51cfe53b10e599309b6df8758014f5dca131933e67f173ddd81 -->

# IA del juego · núcleo local

El contrato 32 separa decisión y lenguaje. El worker programa los ciclos de [autonomía](../world/NPC_AUTONOMY.md). El motor puro de packages/npc puntúa acciones con necesidades, memoria, percepción y agenda. GameStore verifica el lease y persiste los resultados; el ledger conserva la autoridad económica. El diálogo no participa en el tick ni tiene puertos de escritura.

## Contrato de presentación

POST /worlds/:worldId/npcs/:npcId/dialogue sin cuerpo, con sesión y cabecera CSRF del cliente. El jugador debe pertenecer al mundo. La API solo consulta NPC activos y visibles. Devuelve {text: string} o errores 400 (cuerpo), 401/403 (identidad), 404 (ausente), 503 (servicio). Es un saludo contextual remoto, sin prueba de proximidad ni efecto de interacción física. No envía texto libre, inventario, dinero, nombre ni identidad al proveedor.

Una instancia de DialogueService por registro de rutas. NODE_ENV=test selecciona simulation-v1; los otros entornos usan local-v1. NPC_DIALOGUE_PROVIDER permite elegir local o simulated en desarrollo y pruebas. En staging y producción solo se admite local. Un valor desconocido impide el arranque. El registro cerrado de dialogueProviders no acepta direcciones ni modelos indicados por HTTP. Ambos cuestan cero y no necesitan claves. El proveedor recibe tema y señal de retorno, y elige 0 o 1; el servidor resuelve texto propio. Ninguna respuesta puede ejecutar una acción. En particular no se instala el laboratorio de propuestas #92.

## Límites por proceso

- Recuerdo de visita por mundo, jugador y NPC: 5 minutos y 1024 claves. No es memoria persistente de conversación. Solo se almacena el vencimiento junto a la clave; no se guarda transcripción.
- Ocho combinaciones anónimas posibles; caché de variante de 30 segundos y solicitudes en curso compartidas por combinación. Dos intentos activos simultáneos como máximo y cuatro plazas en espera.

- 60 intentos por minuto, un reintento, 250 ms por intento. Tres errores abren el circuito durante 30 segundos. El proveedor debe respetar AbortSignal. Ante saturación, timeout o respuesta inesperada se usa la primera variante local. Si un adaptador no termina al abortar, la llamada conserva su plaza hasta finalizar. Con ambas plazas ocupadas el servicio responde localmente sin crear nuevas llamadas. La prueba de 100 solicitudes cubre este límite.

- Registro de modelo y resultado, sin contexto. No hay coordinación de cuota entre réplicas ni proveedor externo autorizado. Antes de integrar uno exigir presupuesto compartido, revisión de datos y prueba de cancelación efectiva.

Ejecutar npm test -w @nemesis/api -- dialogue npc y npm run test:npc tras compilar. La primera suite prueba selección, aislamiento, visibilidad, acceso y fallos. La segunda verifica la simulación persistente, no el diálogo web. La interfaz de conversación y los agentes sociales nacionales están pendientes.

<!-- /coderabbit-ai-generated:v1 -->