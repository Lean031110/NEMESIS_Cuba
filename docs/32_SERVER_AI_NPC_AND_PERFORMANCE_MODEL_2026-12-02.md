# 32 — Modelo de servidor, IA, NPC y rendimiento del cliente

**Estado:** arquitectura objetivo para F0. No se ha desplegado ni probado.

## 1. Regla principal: el servidor hace el trabajo de verdad

El móvil o navegador debe ser ligero. Su responsabilidad es presentar el mundo, leer controles, reproducir animaciones, aplicar predicción visual temporal, mostrar interfaces, cachear recursos aprobados y enviar intenciones al servidor.

El servidor conserva la autoridad sobre: cuentas, permisos, posición confirmada, colisiones relevantes, inventarios, propiedad, economía, impuestos, electricidad, contratos, empleo, misiones, recompensas, viajes, elecciones, NPC persistentes, horarios, mercados, remesas, bodega, sanciones y notificaciones.

El cliente nunca envía un resultado final como «vendí», «llegué», «gané», «tengo 500 CUP» o «esta casa es mía». Envía una intención y el servidor valida si puede ejecutarse.

## 2. Arquitectura de primera etapa

Se recomienda un **monolito modular** en el backend antes de separar servicios. Debe tener módulos internos con contratos claros y límites transaccionales. Separar procesos prematuramente aumenta costes de red, operación y depuración.

Bloques principales:

- Gateway/API: autenticación, sesiones, límites, REST/HTTP y WebSocket.
- Mundo: mapa, posición, movimiento, interiores y regiones.
- Simulation Core: reloj, scheduler, NPC, clima, eventos, energía y rutinas.
- Economía: libros CUP/NEM/CUP-R, banco, tesorería, impuestos, nóminas, compras y conciliación.
- Comercio: inventario, Revolico, mercado estatal, escrow, logística y suministro.
- Vida: personaje, necesidades, vivienda, familia, salud ficticia y energía doméstica.
- Comunidad: publicaciones, encuestas, elecciones, moderación y eventos.
- Administración: RBAC, telemetría, soporte, anuncios, feature flags y auditoría.
- Contenido: catálogos, manuales, misiones, edificios, sprites y traducciones.

La base de datos relacional es la fuente duradera de verdad. PostgreSQL es el candidato natural para transacciones, restricciones únicas, relaciones y consultas. Redis puede añadirse como caché, rate limiter, presencia efímera o coordinación no autoritativa cuando el benchmark lo justifique; nunca será la fuente oficial de saldos o propiedad. El patrón outbox/inbox evita perder eventos entre base de datos y workers. El scheduler debe ser durable e idempotente.

## 3. Trabajo dividido cliente/servidor

| Operación | Cliente | Servidor |
|---|---|---|
| Render de mapa y sprites | Sí | No dibuja |
| Animación local/interpolación | Sí, provisional | Confirma posición/estado |
| Movimiento | Solicita destino | Valida velocidad, ruta y obstáculos |
| NPC visibles | Dibuja e interpola | Decide estado, agenda y acciones |
| Teléfono | Renderiza apps | Entrega datos y autoriza operaciones |
| Inventario | Presenta datos | Valida cantidades y cambios |
| Compras/ventas | Presenta resumen | Reserva stock, calcula precio e impuestos y registra |
| Viajes | Presenta ruta y progreso | Crea, avanza y concluye el viaje |
| Energía del hogar | Interfaz y controles | Simula equipos, corte, batería y factura |
| Misiones | Muestra pasos | Comprueba condiciones y paga una vez |
| Encuestas/elecciones | Interfaz y voto cifrado/seguro según diseño | Elegibilidad, custodia, cierre y escrutinio |
| Bugs | Recoge error saneado | Agrupa, prioriza y notifica al Dashboard |

La renderización debe usar atlas de sprites, chunks, batching, culling, animaciones reutilizadas y descarga por región. La escena no carga recursos nacionales de una vez. Las interfaces de mercado, banco y administración deben cargarse al abrirse, no estar ejecutándose en segundo plano.

## 4. IA estatal y control público

La IA estatal inicial es un conjunto de motores deterministas separados:

1. **Economía y tesorería:** calcula indicadores, detecta inflación/escasez, proyecta escenarios y recomienda políticas dentro de límites.
2. **Energía:** compara generación disponible, reserva y demanda por circuitos y programa rotaciones o incidencias.
3. **Abastecimiento:** estima necesidades de bodegas, mercados y servicios a partir de demanda y existencias.
4. **Movilidad:** estima demanda de rutas, capacidad y saturación.
5. **Eventos y misiones:** selecciona plantillas y dificultad con reglas versionadas.
6. **Supervisión:** detecta anomalías, jobs atascados, errores recurrentes y desequilibrios.

Cada decisión registra datos de entrada, versión de reglas, explicación legible, límites, escenarios comparados, resultado esperado, responsable y rollback. Políticas con impacto económico requieren aprobación humana o autorización previa limitada. El sistema no puede inventar saldos, saltarse presupuesto, sancionar basándose únicamente en puntuaciones o cambiar retroactivamente contratos.

Un LLM puede ayudar a redactar diálogos ambientales o borradores de noticias, pero el contenido pasa por filtros, plantillas, validación y aprobación editorial. No tiene acceso directo a base de datos de producción, llaves, ledger o sanciones.

## 5. NPC: tres niveles de detalle

### Nivel 1 — cercanos

NPC visibles en la zona del jugador. Tienen nombre ficticio, rol, agenda, estado, animación sencilla y un conjunto pequeño de comportamientos: caminar, esperar, trabajar, comprar, conversar, entrar y salir de edificios. Se usa máquina de estados o árbol de comportamiento pequeño. La navegación y colisiones se calculan solo cuando son necesarias.

Objetivo inicial del benchmark: 20–30 NPC visibles; prueba de estrés posterior a 50. Son objetivos de prueba, no una promesa de capacidad final.

### Nivel 2 — ciudad

NPC no visibles: no se dibujan ni se mueve cada uno cada frame. Su agenda avanza por eventos y lotes: comienzan turno, consumen, cambian de empleo, compran productos, viajan o regresan a casa. Se materializan con detalle cuando el jugador se acerca. Un conjunto de reglas y semilla reproducible produce los mismos resultados bajo la misma versión.

### Nivel 3 — población nacional agregada

La población se representa por grupos estadísticos y sectores: hogares, trabajadores, consumidores, negocios, demanda de transporte y necesidades. La simulación actualiza agregados por intervalos. No se calcula cada ciudadano cada segundo. Un NPC individual se genera cuando una interacción concreta lo necesita, con registro de procedencia y agenda.

## 6. IA conversacional opcional

La conversación básica usa árboles de diálogo y respuestas estructuradas. Una IA generativa puede producir variaciones de texto no vinculantes, con límites de longitud, tono, filtros de seguridad y respuestas de fallback cuando no hay conexión. No debe ejecutarse una llamada costosa por cada NPC ni bloquear tareas de juego. No decide precios, inventarios, elecciones, sanciones, contratos ni resultados.

## 7. Procesamiento y ahorro de recursos

- Simulación por eventos o lotes, no loops por jugador/ciudadano a cada frame.
- Actividad cercana priorizada por distancia y relevancia.
- Población fuera de cámara agregada.
- Cachear consultas repetidas y catálogos estáticos.
- Limitar frecuencia de actualización de widgets y métricas.
- Enviar deltas y snapshots pequeños, no toda la ciudad.
- Comprimir mensajes y permitir reconexión con cursor de eventos.
- Separar workers de tareas programadas del proceso de peticiones.
- Límites por usuario, endpoint, ciudad y subsistema.
- Medir P50/P95/P99, CPU, RAM, DB, cola, red y coste por jugador concurrente.
- Desactivar temporalmente efectos visuales y tareas secundarias bajo presión, sin alterar dinero o estado canónico.

## 8. Rendimiento mínimo que debe demostrar el prototipo

La escena de aceptación se construye una sola vez en Phaser 4, con mapa, arte y número de NPC versionados. Medir Android real modesto y navegador móvil: tiempo hasta primera pantalla, FPS/frame time, RAM, descarga inicial, batería, temperatura, tráfico por minuto, desconexión/reconexión y coste de desarrollo. Solo si falla un criterio crítico se reabre NC-068 con datos.

No fijar un número máximo de usuarios concurrentes hasta ejecutar pruebas de carga y soak. No usar la cifra de NPC visibles como sustituto de un test de backend.

## 9. Criterios de aceptación

- El cliente modificado no puede alterar saldo, propiedad, inventario ni posición confirmada.
- Una simulación repetida con misma semilla y versión reproduce el resultado.
- NPC fuera de cámara no requieren actualización por frame.
- El servidor puede reiniciarse y recuperar trabajos persistentes sin duplicarlos.
- La UI sigue respondiendo cuando el backend está temporalmente desconectado y muestra el estado correcto.
- El benchmark registra hardware, versión, configuración y resultados reproducibles.


## 10. Motor de cliente vigente — NC-068

La matriz histórica de motores en documentos 26–27 queda supersedida como recomendación por NC-068. Phaser 4 + TypeScript es el único motor seleccionado para el mundo 2D web; React mantiene portal, HUD DOM, teléfono y paneles. No desarrollar versiones paralelas en Godot y Defold. La aceptación de rendimiento sigue pendiente y requiere datos de Android modesto y navegador móvil.

## 11. Motores headless de la economía y el mundo — NC-089

La simulación se ejecuta en servidor/worker y se prueba sin cliente visual. Los módulos esenciales son reloj/eventos/persistencia; identidad/ledger; catálogo/inventario/almacenes; producción/propiedad; hogares/empleo; mercados/precios; logística/transporte; energía/clima; comercio exterior; NPC/controladores de Estado; vivienda/necesidades/misiones/social.

La población general se procesa por cohortes/eventos. NPC de ciudad avanzan por agenda. NPC cercanos se simulan con detalle limitado. La economía usa inventario real y libro de doble partida. Scheduler, outbox/inbox, checkpoints y replay deben recuperarse sin duplicar producción, compras, salarios, entregas o recompensas.

El motor no requiere UI completa para verificar reglas. Se expone mediante APIs y harness headless. Docs 56 y 57 definen el alcance y la secuencia.
