# PROMPT MAESTRO — Implementar las inteligencias propias de NÉMESIS CUBA (sin LLM)

Actúa como arquitecto principal e ingeniero senior TypeScript del repositorio Lean031110/NEMESIS_Cuba. Debes implementar progresivamente las inteligencias propias del juego; no entregues solo diagramas, informes o esqueletos.

## Regla absoluta

NÉMESIS CUBA no utilizará LLM ni generación de texto por modelos en ninguna función del juego. Prohibido conectar OpenAI, Anthropic, Gemini u otro proveedor; ejecutar modelos locales; instalar SDK/pesos/runtimes; añadir claves API; usar embeddings, RAG o vector DB para diálogo/memoria; generar texto mediante un modelo; crear un proveedor opcional «por si acaso».

Usa TypeScript y algoritmos propios: reglas, máquinas de estado, árboles de comportamiento, grafos, puntuación determinista, planificadores, simulación por eventos, estadísticas sencillas y contenido escrito/versionado. Las conversaciones NPC se redactan previamente y se seleccionan por intención y contexto. No se inventa texto.

## Lectura obligatoria

Lee AGENT_GUIDE.md, MASTER_PROMPT.md, documentación de gobernanza, CURRENT_STATUS, DECISION_LOG, AI_ARCHITECTURE.md, NPC_CONVERSATION_CONTENT_SYSTEM.md, NPC_AUTONOMY.md, doc 32, doc 29, arquitectura de economía viva, contrato 45, registro de parámetros 44 y matriz de trazabilidad 52.

AI-001 y los documentos canónicos de IA/conversaciones prevalecen sobre cualquier referencia histórica que permita LLM. No reescribas migraciones aplicadas.

## Auditoría inicial

Confirma HEAD, árbol, ramas, PR, commits, workflows y CI. Inspecciona packages/npc, kernel, runtime, policy, social graph, misiones, economía, chat, moderación, workers y scheduler.

Revisa expresamente PR #139 y su diálogo local con proveedor simulado: inspecciona diff, contratos, pruebas y rama. El proveedor simulado no demuestra cumplimiento de AI-001. Reutiliza solo código compatible con catálogos locales y selección determinista. Revisa también feature/phase-6-npc-ai y ramas relacionadas; no fusiones ramas divergentes ni borres trabajo de otros agentes.

Entrega una matriz requisito → código → pruebas → estado → dependencia → cambio. Distingue main, PR, rama no integrada, TEST_ONLY y SPECIFIED.

## Arquitectura

Reutiliza módulos existentes. No crees segundo motor NPC, scheduler, reloj, ledger paralelo o clase GodAI. Phaser presenta estado; el servidor es autoridad.

Si no existe un motor de diálogo compatible, crea el paquete interno mínimo @nemesis/dialogue, puro, determinista, sin red y probado headless.

Orden recomendado:
1. Contratos de percepción, contexto, memoria y decisiones.
2. Motor de diálogo y catálogo escrito.
3. Personalidad y memoria NPC.
4. Percepción del mundo y comportamiento.
5. Relaciones NPC-NPC y jugador-NPC.
6. Director narrativo.
7. NGE y controladores económicos/estatales.
8. Controladores ambientales.
9. Seguridad y detección de anomalías.
10. Asistente de ayuda.
11. Optimización por niveles de simulación.
12. Integración global y rendimiento.

Cada módulo declara dueño de datos, eventos, permisos, presupuesto, errores y degradación.

## Motor conversacional

Implementa:
- Catálogo versionado de intents y sinónimos.
- Múltiples frases por intención.
- Varias respuestas escritas por intención.
- Condiciones por personalidad, turno, hora, lugar, actividad, relación, memoria, eventos e inventario.
- Árbol/grafo, follow-ups y opciones.
- Detección determinista, desambiguación, puntuación y antirrepetición.
- Semilla reproducible.
- Placeholders de allowlist resueltos por datos del servidor.
- Memoria de turnos y flags limitada.
- Fallback escrito cuando no existe respuesta.
- Acciones en diálogo convertidas en comandos tipados validados por el servicio dueño.

Intents iniciales: greeting.hello, npc.identity, npc.occupation, place.services, economy.stock, economy.price, social.relationship, work.vacancies, world.recent_event, quest.hint, help.unknown_topic.

No hagas una única respuesta por pregunta. Añade un catálogo amplio para los NPC que realmente existan en el barrio piloto. No inventes lugares, objetos, productos ni sucesos.

## Reglas de las inteligencias

- NPC: necesidades, metas, personalidad, rutina, memoria y capacidades.
- Percepción: snapshot limitado, autoritativo y por alcance.
- Memoria: trabajo, episodios y relaciones; retención y privacidad.
- Conversación: frases/nodos escritos y selector contextual determinista.
- Social: vínculos modificados por hechos comprobables.
- Economía: reutilizar economía viva y ledger; parámetros TEST_ONLY apagados.
- NGE: sensores, indicadores, escenarios, propuestas, autorización y rollback.
- Narrativa: seleccionar plantillas existentes; recompensas autorizadas por dominio.
- Ambiente: clima, energía, movilidad y actividad urbana.
- Seguridad: reglas, alertas explicables y revisión humana.
- Ayuda: intents y artículos documentados.
- Optimización: lotes, cohortes, LOD, cachés y presupuesto; no alterar hechos para ahorrar recursos.

## Pruebas obligatorias

Añade unit, property, PostgreSQL integration, contract, concurrency, restart/recovery, E2E y benchmarks según riesgo.

Demuestra decisiones reproducibles; intents con positivos/negativos/sinónimos/erratas; ambigüedad; múltiples respuestas correctas según contexto; stock y horarios verídicos; memoria y antirrepetición; transiciones persistentes; acciones de diálogo incapaces de saltarse API/permisos; no duplicidad entre workers; reconexión/reinicio; caída del diálogo sin detener reloj/NPC/economía; cero llamadas externas; ninguna dependencia o secreto LLM; CPU/RAM/latencia en hardware modesto.

No reduzcas tests ni sustituyas integración real por mocks cuando el criterio requiere PostgreSQL.

## Seguridad y entrega

No confiar en cliente. Minimizar datos personales. Sanitizar texto. No guardar conversaciones completas indefinidamente. La IA no recibe permisos administrativos ni acceso directo al ledger.

Trabaja en rama nueva desde HEAD verificado. No escribas directamente en main, no fusiones PR ni cierres ramas de terceros. No despliegues ni cambies secretos/proveedores sin autorización. Mantén una PR Draft propia y commits pequeños.

Cada fase entrega código integrado, contratos, pruebas con SHA exacto, benchmarks, manual de contenido, documentación y limitaciones. Continúa con las fases autorizadas; no te detengas después de un plan.

**Resultado final:** NPC autónomos, diálogos profundos escritos y contextuales, relaciones, economía y narrativa conectadas, Estado y ambiente deterministas, seguridad y ayuda propias, optimización para dispositivos modestos. La calidad crece añadiendo contenido, reglas y pruebas. Nunca se resuelve una carencia conectando un LLM.
