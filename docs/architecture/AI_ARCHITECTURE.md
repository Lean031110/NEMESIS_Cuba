# Arquitectura de inteligencias propias de NÉMESIS CUBA — AI-001

**Estado:** CANÓNICO · SPECIFIED · decisión aprobada por el propietario el 2026-12-25.  
**Auditoría inicial:** main@387e84aca6fff6a4f9b6764265e5f3fe072abcf5 (2026-12-25; snapshot histórico).  
**Implementación:** parcial; consultar la matriz siguiente y CURRENT_STATUS. Este documento no convierte requisitos en código terminado.

**Reconciliación — 2026-12-28:** el HEAD actual de `main` es `5231271225940fcfb7a8d44c6303805a67d84cde`. La matriz y cualquier referencia a PR deben validarse contra `CURRENT_STATUS` y el código de ese corte; #140 (documentación) y #142 (implementación) siguen abiertas, al igual que #139 (consolidación funcional). Este documento define decisiones y diseño aprobados, no certifica que las inteligencias descritas estén desplegadas.

## 1. Regla absoluta: cero LLM

El runtime de NÉMESIS CUBA no utilizará LLM, modelos generativos locales o remotos, servicios externos de inferencia, embeddings, RAG ni bases vectoriales para ninguna funcionalidad del juego.

Está prohibido:
- Generar diálogos, ambientación, misiones, noticias, ayuda o decisiones mediante un modelo.
- Instalar modelos locales, pesos, runtimes, SDK o dependencias de inferencia.
- Crear proveedores LLM opcionales, claves, endpoints, variables de entorno o colas de inferencia.
- Enviar conversaciones, memoria, datos del jugador o contexto del mundo a proveedores generativos.
- Usar generación de texto durante build, staging o producción.

Los agentes externos que ayudan al equipo a programar no forman parte del runtime y no pueden introducir sus SDK, claves ni servicios en el juego.

Toda inteligencia se implementará con código del proyecto: reglas, máquinas de estado, árboles de comportamiento, grafos, puntuación determinista, heurísticas, planificación, estadísticas sencillas, simulación por eventos y contenido escrito/versionado.

## 2. Principios no negociables

1. Servidor autoritativo: el cliente presenta el estado y envía intenciones; el servidor decide, valida y persiste.
2. Determinismo: igual estado, versión de regla, semilla y eventos producen el mismo resultado.
3. Ligereza: no ejecutar un loop caro por NPC cada frame; usar eventos, lotes y cohortes.
4. Modularidad: cada inteligencia tiene contrato, dueño de datos, permisos, eventos, límites y pruebas.
5. Memoria acotada: conservar hechos, IDs y resúmenes estructurados, no transcripciones infinitas.
6. Conocimiento limitado: cada NPC conoce solo los hechos accesibles por ubicación, rol, relación y experiencia.
7. Autoridad de dominio: ninguna IA modifica dinero, inventarios, propiedad, permisos o sanciones saltándose los servicios dueños.
8. Degradación segura: si falla diálogo o ambiente, el reloj, economía y rutinas esenciales continúan.
9. Evolución progresiva: ampliar datos, contenido y reglas sin sustituir toda la arquitectura.
10. Reutilización: extender @nemesis/npc, @nemesis/kernel, @nemesis/runtime, @nemesis/policy, economía y servicios sociales antes de crear duplicados.

## 3. Matriz de implementación en main

La auditoría inicial revisó main@387e84a (2026-12-25). Para el estado integrado actual, la base es main@5231271225940fcfb7a8d44c6303805a67d84cde; una rama o PR abierta no es implementación integrada. Revalidar cada fila contra ese SHA y las pruebas asociadas.

| # | Inteligencia | Estado confirmado en main | Qué falta |
|---|---|---|---|
| 1 | Comportamiento NPC | **IMPLEMENTED**: @nemesis/npc tiene necesidades, objetivos, ánimo, memoria, valoración y validación de acciones. La autonomía del primer barrio tiene evidencia histórica de pruebas. | Revalidar en SHA actual de integración; ampliar personalidad, comportamiento y cobertura de situaciones. |
| 2 | Percepción | **PARTIAL**: buildNpcPerception construye acciones y contexto de rutinas. | Percepción completa de eventos, servicios, objetos, obstáculos dinámicos, conocimiento y alcance. |
| 3 | Memoria | **PARTIAL**: tipos de memoria de eventos/personas/lugares, límite de entradas y decaimiento temporal. | Memoria episódica/social completa, consolidación, privacidad, retención y conexión con diálogo. |
| 4 | Conversación NPC | **NOT IMPLEMENTED en main** como sistema integrado. El chat entre jugadores es distinto. PR #139 menciona diálogo local simulado, pero sigue fuera de main y en Draft. | Catálogo escrito, intents, sinónimos, motor de selección contextual, árboles, memoria conversacional y pruebas. |
| 5 | Inteligencia social | **PARTIAL**: existen perfiles, amistad y relaciones de jugadores. | Relaciones NPC-NPC y jugador-NPC con consecuencias persistentes, confianza, conflictos, familiaridad y reputación contextual. |
| 6 | Inteligencia económica | **IMPLEMENTED como motores de dominio**: economía nacional viva, producción, hogares, empleo, logística, precios, indicadores y ledger. | Parámetros definitivos: muchas reglas siguen TEST_ONLY; ampliar escenarios y validar el equilibrio. |
| 7 | Inteligencia estatal / NGE | **PARTIAL**: existen motores económicos, políticas, presupuestos e indicadores. | Ciclo completo de diagnóstico, escenario, propuesta, autorización, aplicación y evaluación. |
| 8 | Inteligencia narrativa | **PARTIAL**: existe infraestructura de misiones y eventos. | Director que seleccione plantillas, personajes, lugares y continuidad a partir del mundo real. |
| 9 | Inteligencia ambiental | **PARTIAL**: hay componentes de mundo, transporte y economía. | Controlador integrado de clima, energía, movilidad y actividad urbana con reglas y eventos coherentes. |
| 10 | Seguridad y moderación | **PARTIAL**: existen permisos, auditoría, filtros y moderación administrativa de chat. | Detección propia de anomalías, alertas explicables y apoyo al revisor. No sanción grave automática. |
| 11 | Asistencia al jugador | **NOT IMPLEMENTED** como asistente contextual. Manuales y tutoriales existen como contenido, no como motor asistente. | Intentos de ayuda, contexto de app/pantalla, catálogo de artículos y respuestas escritas. |
| 12 | Optimización de simulación | **PARTIAL**: scheduler durable, niveles NPC y lotes. | Controlador adaptativo de presupuesto CPU/RAM/DB/colas y pruebas en hardware modesto. |

No ascender un estado por documentación, mocks, PR abierta, benchmark aislado o pruebas de otra rama. VERIFIED exige tests reproducibles y SHA exacto.

## 4. Diseño de cada inteligencia

### 4.1 Comportamiento NPC
Reutiliza @nemesis/npc. Cada agente combina necesidades, ánimo, metas, memoria, ubicación, capacidades, cooldowns y rutina versionada. El motor ofrece acciones factibles, puntúa utilidad/riesgo/distancia/objetivo y aplica una acción pura. La persistencia y validación pertenecen al servidor. Registrar versión de política y motivo legible.

### 4.2 Percepción
Genera un snapshot limitado desde datos autoritativos: ubicación, rutas y accesos, actividad, personas cercanas, horarios, servicios consultables, inventario visible para su rol, eventos dentro del radio de conocimiento y restricciones. Dato desconocido significa desconocido; nunca se inventa. No entregar toda la base del mundo a cada NPC.

### 4.3 Memoria
Separar:
- Trabajo: contexto mínimo del turno actual.
- Episódica: acontecimiento, fecha, participantes, lugar y resultado.
- Social: confianza, familiaridad, amistad, conflicto, promesa y favor.
- Semántica: ocupación, preferencias, conocimiento y objetivos estables.

Cada memoria tiene origen, marca temporal, relevancia, privacidad, mundo y retención. La conversación persiste IDs de turnos/nodos y hechos relevantes, no una transcripción infinita.

### 4.4 Conversación NPC
Fuente normativa: [NPC_CONVERSATION_CONTENT_SYSTEM.md](NPC_CONVERSATION_CONTENT_SYSTEM.md). El catálogo contiene intents, frases equivalentes, respuestas múltiples, condiciones, transiciones y fallbacks escritos. El selector normaliza entrada, detecta intención, desambigua, obtiene contexto del servidor, filtra variantes, puntúa contexto/persona/relación/continuidad/novedad y elige de forma reproducible. No genera texto.

### 4.5 Inteligencia social
Cambia amistad, confianza, respeto, familiaridad, afinidad y conflicto solo ante hechos verificables: ayudas, visitas, promesas, transacciones, conversaciones relevantes y acontecimientos. Evitar progresión instantánea o farming.

### 4.6 Inteligencia económica
Reutilizar @nemesis/economy-world y el ledger: producción, consumo por cohortes, precios, empresas, empleo, nómina, logística, presupuesto e indicadores. El ledger es la autoridad financiera. Ninguna regla TEST_ONLY se habilita en producción sin el proceso del registro 44.

### 4.7 Núcleo de Gestión Estatal (NGE)
Separar sensores, estimador, simulador de escenarios, motor de reglas, optimizador acotado, propuesta y ejecutor autorizado. Guardar entradas, regla/version, restricciones, explicación, escenarios, resultado esperado, autorizador y rollback. Los cambios excepcionales requieren revisión humana.

### 4.8 Director narrativo
No genera historias ni mecánicas. Selecciona plantillas existentes según progreso, ubicación, horario, disponibilidad de personajes/objetos/empleo, eventos, relaciones, temporada, repetición y presupuesto. Recompensas y condiciones se validan en los dominios dueños.

### 4.9 Controladores ambientales
Motores separados para clima, energía, transporte y actividad urbana. Reaccionan a variables del mundo por reglas y eventos durables. Diferenciar fuente oficial, simulación y override; nunca etiquetar simulación como observación oficial.

### 4.10 Seguridad y supervisión
Primero reglas deterministas: autenticación, permisos, rate limits, idempotencia y auditoría. La detección estadística solo genera alertas explicables; moderación humana conserva pruebas, motivo y apelación.

### 4.11 Asistente del jugador
Responde mediante catálogo de intents y artículos versionados. Puede conocer la app y pantalla donde está el usuario y enlazar manuales. Nunca inventa normas, precios, ubicación o disponibilidad.

### 4.12 Optimización
NPC visibles: detalle; fuera de cámara: lotes; población distante: cohortes; país: ciclos territoriales/económicos; contenido: caché versionada. Reducir frecuencia o detalle bajo carga sin alterar hechos autoritativos. Medir CPU, RAM, DB, cola, latencia y bytes.

## 5. Organización técnica

- @nemesis/npc: rutinas, necesidades, percepción y decisiones de NPC.
- @nemesis/kernel / @nemesis/runtime: ciclo de vida, reloj, scheduler, eventos y coordinación.
- @nemesis/economy-world / @nemesis/economy-store: economía y ledger.
- @nemesis/policy: políticas versionadas.
- Servicio social existente: perfiles, amistad y relaciones.
- @nemesis/dialogue solo si no existe implementación compatible: intents, catálogo, filtros, selector y memoria de turnos.

No crear un segundo motor NPC, scheduler, reloj, ledger o clase GodAI. Dominio headless, independiente de React y Phaser.

## 6. Calidad, rendimiento y pruebas

- Cero inferencia generativa y cero llamadas externas por conversación.
- Indexar diálogo por NPC/intención/tema/locale; limitar candidatas.
- Contenido por barrio cacheado y versionado.
- Procesar mediante eventos/lotes; no un tick costoso por NPC por segundo.
- Probar determinismo, concurrencia, reinicio, idempotencia, recuperación, privacidad, carga y degradación.
- Probar frases positivas/negativas, sinónimos, erratas acotadas y ambigüedad.
- Confirmar que cada variante factual es correcta con contexto real.
- Verificar que las acciones conversacionales pasan por la API del dominio.
- Medir P50/P95, CPU/RAM, consultas y tamaño de catálogo en hardware modesto.

## 7. Ruta por fases

1. Auditar código, ramas y PR; actualizar la matriz de estados.
2. Contratos de percepción, memoria, contexto, decisiones y eventos.
3. Motor de diálogo escrito y selector determinista.
4. Integración con personalidad, memoria y relaciones.
5. Percepción ampliada y memoria episódica/social.
6. Relaciones NPC-NPC y jugador-NPC.
7. Director narrativo.
8. NGE y controladores ambientales.
9. Seguridad, asistencia y optimización adaptativa.
10. Pruebas de carga, persistencia, recuperación, privacidad y E2E.

Cada fase requiere código integrado, pruebas, documentación, métricas y SHA exacto.

## 8. Criterios de aceptación global

- Runtime sin LLM, modelos generativos, embeddings, RAG ni proveedores.
- Diálogo sin Internet ni dependencia externa.
- Igual contexto/versión/semilla produce igual selección.
- Varias respuestas por intención, elegidas según contexto.
- Ningún dato no autorizado o inexistente aparece en diálogo.
- Conversación no ejecuta directamente operaciones económicas o privilegiadas.
- Fallo del diálogo no detiene NPC, reloj ni economía.
- Continuidad entre simulación detallada, lote y cohorte.
- Cada módulo posee contratos, permisos y pruebas.
- IMPLEMENTED/VERIFIED se justifican con código, tests y SHA.

## 9. Documentos relacionados

- [Autonomía NPC](../world/NPC_AUTONOMY.md)
- [Economía nacional viva](../economy/85_LIVING_NATIONAL_ECONOMY_ARCHITECTURE.md)
- [Servidor, IA, NPC y rendimiento](../32_SERVER_AI_NPC_AND_PERFORMANCE_MODEL_2026-12-02.md)
- [Misiones y eventos](../29_MISSIONS_EVENTS_SURVEYS_AND_ELECTIONS_2026-12-02.md)
- [Gobernanza documental](../DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md)
