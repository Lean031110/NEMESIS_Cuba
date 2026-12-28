# Propuesta — Sistema de conversaciones NPC escritas y contextuales

**Estado:** CANÓNICO · parte de AI-001 · SPECIFIED; implementación integrada en main pendiente.  
**Prohibición:** ningún LLM, modelo generativo, embedding, RAG o servicio externo participa en una conversación.

**Estado:** PROPUESTA · SPECIFIED · no implementada en `main`. Documento integrado el 2026-12-28 desde la PR [#140](https://github.com/Lean031110/NEMESIS_Cuba/pull/140), que sigue abierta. El chat entre jugadores existente es un sistema distinto.

## 1. Objetivo

Los NPC conversan sin generación por modelos. El equipo escribe y mantiene un catálogo amplio de preguntas, intenciones, respuestas, variaciones y transiciones. Un motor ligero selecciona qué decir usando el contexto real.

Una misma intención debe tener múltiples respuestas válidas y diferentes condiciones. No se busca responder cualquier texto inventando información: sin cobertura, el NPC pide aclaración o indica los temas que puede tratar.

## 2. Experiencia

Una conversación puede durar varios turnos y cambiar de tema sin perder continuidad. El NPC conoce su identidad, personalidad, trabajo, lugar, horario, relaciones y hechos disponibles. Puede recordar una pregunta previa, retomar un asunto, reconocer al jugador y referirse a sucesos reales.

Ejemplo para «¿Cómo va la bodega hoy?»:
- Si hay mercancía recién recibida: «Hoy entró un poco de mercancía. Estoy organizando las cajas; pregunta por lo que necesites».
- Si faltan productos: «Está floja la cosa con algunos productos. Hay cosas que no han llegado todavía».
- Si hay mucha demanda: «Hoy ha venido bastante gente. Estoy atendiendo por orden para que todos puedan comprar».
- Si ya lo conversaron hace poco: «Seguimos con el mismo problema de ayer. A ver si el próximo pedido llega completo».
- Si Marta está fuera de turno: «Ahora mismo no estoy atendiendo la bodega; vuelvo en mi horario».

Primero se descartan respuestas cuyo contexto no coincide. Entre las válidas se elige la mejor candidata y se evita repetir las últimas.

## 3. Flujo de selección

1. Recibir texto limitado y/o una opción contextual.
2. Normalizar minúsculas, Unicode, espacios y puntuación; nunca ejecutar HTML.
3. Detectar intención mediante frases, sinónimos, palabras clave y patrones versionados. Trie, índice invertido y distancia de edición acotada pueden ayudar con erratas.
4. Si hay varias intenciones cercanas, pedir aclaración; no adivinar con baja confianza.
5. Construir contexto autoritativo: NPC, jugador, lugar, hora local, actividad, relación, memoria, eventos y hechos consultables.
6. Filtrar candidatos por condiciones obligatorias.
7. Puntuar intención, contexto, personalidad, relación, continuidad, prioridad y novedad; penalizar repetición.
8. Elegir variante escrita con semilla reproducible y stream separado.
9. Resolver placeholders permitidos desde datos validados y escapar el texto.
10. Actualizar estado conversacional y ofrecer transiciones u opciones.
11. Persistir IDs de intent/nodo/variante, flags y hechos relevantes; evitar transcripción ilimitada.

## 4. Catálogo de intents

Ejemplos:
- greeting.hello, greeting.goodbye, greeting.how_are_you
- npc.identity, npc.occupation, npc.schedule
- place.location, place.opening_hours, place.services
- economy.stock, economy.price, economy.delivery
- social.relationship, social.remember_event, social.invitation
- work.vacancies, work.requirements
- world.weather, world.recent_event
- quest.current, quest.hint
- help.unknown_topic, help.clarify

Cada patrón necesita ejemplos positivos, negativos y una prueba. Las consultas multi-intent se dividen o responden por partes mediante reglas explícitas.

## 5. Modelo de contenido

Catálogo JSON/TypeScript validado, versionado por zona. Cada nodo declara:
- ID y versión del paquete.
- NPC/perfil de personalidad y locale.
- Intent, sinónimos/patrones y tema.
- Condiciones de elegibilidad, prioridad y señales de contexto.
- Variantes de respuesta.
- Transiciones/follow-ups.
- Cooldown y antirrepetición.
- Opciones y acción tipada opcional.
- Autor, editor y estado de revisión.

Ejemplo conceptual:

~~~json
{
  "packId": "marta-bodega",
  "version": 1,
  "locale": "es-CU",
  "npcId": "npc-marta-bodega",
  "intents": [{
    "id": "economy.stock",
    "patterns": ["como va la bodega", "que productos tienes", "que hay hoy"],
    "nodes": ["stock-general"]
  }],
  "nodes": [{
    "id": "stock-general",
    "conditions": ["npc.on_shift"],
    "variants": [
      {
        "id": "stock-incoming",
        "when": ["inventory.has_recent_delivery"],
        "priority": 50,
        "text": "Hoy entró mercancía y estoy organizando los productos."
      },
      {
        "id": "stock-shortage",
        "when": ["inventory.has_shortage"],
        "priority": 40,
        "text": "Algunos productos están faltando; todavía no llega el pedido completo."
      }
    ],
    "fallbackNodeId": "stock-unknown"
  }]
}
~~~

El ejemplo no es un schema implementado. Los schemas definitivos usarán el validador compartido y rechazarán campos desconocidos o condiciones no registradas.

## 6. Contexto

El contexto es una estructura explícita, no un prompt ni un bloque de texto libre:
- Identidad y personalidad NPC.
- Identidad pública del jugador y preferencias permitidas.
- Hora del mundo en America/Havana.
- Ubicación y proximidad.
- Actividad/turno.
- Relación y eventos sociales comprobados.
- Memorias resumidas relevantes.
- Inventario, precio, empleo, evento o servicio público consultable.
- Últimos intents/nodos/variantes.
- Estado y progreso de la conversación.

Si un dato no se confirma, se considera desconocido y no habilita una respuesta que lo afirme.

## 7. Selección

Aplicar primero filtros duros: NPC activo, locale, intent, requisitos espaciales/temporales, actividad, conocimiento, relación, progreso y cooldown.

Después combinar puntuaciones de intención, contexto, personalidad, relación, continuidad, prioridad y novedad, menos penalización por repetición. La fórmula y sus pesos son versionados. Los empates se resuelven por ID estable o pseudoaleatoriedad reproducible con worldId, npcId, conversationId, turnIndex y contentVersion.

La variación nunca puede contradecir un hecho. La factualidad tiene prioridad sobre la variedad.

## 8. Personalidad y conversaciones largas

La personalidad se expresa con variantes redactadas: formalidad, vocabulario, longitud, humor, cortesía, confianza y temas preferidos. No se cambia texto al azar.

Los nodos forman un grafo dirigido con preguntas de seguimiento, temas relacionados, acciones, cierres, aclaraciones y regreso a asuntos abiertos. Persistir flags explícitas, IDs de turnos y ventana corta de continuidad. No guardar contexto infinito.

## 9. Acciones del juego

Una respuesta puede mostrar «Consultar productos», «Solicitar empleo» o «Aceptar invitación». La selección envía un comando tipado; API autentica y autoriza; el servicio dueño valida stock, saldo, requisitos y proximidad; la mutación queda transaccional e idempotente; el diálogo recibe el resultado validado.

El diálogo nunca escribe directamente en ledger, inventario, misiones, reputación, relaciones, permisos o propiedad.

## 10. Seguridad y rendimiento

- Escapar texto; placeholders con allowlist.
- No interpolar HTML, código, SQL ni contenido arbitrario.
- Limitar longitud, frecuencia y tamaño del contexto.
- No exponer memoria privada de terceros.
- Versionar contenido y conservar autor/editor.
- Sin peticiones de red externas por conversación.
- Precargar/cachar paquetes locales.
- Indexar intents; limitar candidatas.
- La caída del diálogo no detiene al NPC.
- No registrar transcripciones indefinidamente por defecto.

## 11. Pruebas de aceptación

1. Una intención tiene varias respuestas válidas según contexto.
2. Una pregunta de inventario no afirma stock inexistente.
3. Un NPC fuera de turno no responde como trabajador activo.
4. Un diálogo sobre un evento exige que el NPC lo conozca.
5. Memoria y relación alteran la selección sin revelar datos privados.
6. Se respetan cooldowns y antirrepetición.
7. Ambigüedad produce aclaración.
8. Intención desconocida usa fallback.
9. Igual estado/semilla/versión produce resultado reproducible.
10. Reinicio conserva continuidad.
11. Acciones no saltan servicios de dominio.
12. Tests bloquean accesos HTTP externos y dependencias de inferencia.

## 12. Mejora continua

Detectar intents sin cobertura, ambigüedades, repeticiones, contradicciones y turnos abandonados mediante métricas agregadas y respetuosas de privacidad. Añadir intents y respuestas escritos, condiciones, ejemplos positivos/negativos, revisión editorial y tests. Publicar paquetes versionados y observar resultados. La profundidad crece con más contenido y reglas probadas, no con modelos más grandes.
