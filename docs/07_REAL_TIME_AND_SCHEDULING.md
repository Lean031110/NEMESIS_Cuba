# 07 — Tiempo real, calendario y tareas persistentes

## 1. Reloj del mundo

- Zona horaria de presentación: `America/Havana`.
- Fuente autoritativa: reloj UTC del servidor sincronizado.
- Guardar timestamps en UTC; convertir a hora local solo para presentar y programar eventos por calendario local.
- No fijar UTC-5 ni UTC-4 manualmente; las reglas de cambio horario se obtienen de tzdata/IANA.
- Escala inicial: 1 segundo real = 1 segundo de mundo. Un día de mundo dura 24 horas reales.
- El navegador nunca es fuente de tiempo autoritativa.

## 2. Continuidad absoluta y siesta

La regla aprobada NC-101 es estricta: el reloj mundial nunca se detiene, ni global ni individualmente.

- Escala 1:1: un segundo real del servidor equivale a un segundo de mundo.
- Ningún endpoint, administrador, trabajador, modo mantenimiento, desconexión o pantalla puede congelarlo.
- Todos los personajes observan la misma hora mundial. No existe compensación personal que reste la duración del sueño.
- Tras una caída o reinicio, el reloj incluye el tiempo real transcurrido desde la última persistencia; las tareas vencidas se recuperan por lotes durables sin congelar el reloj.
- Los tests pueden inyectar un reloj controlado, pero no debe existir una palanca de pausa o aceleración temporal en producción.

La fórmula canónica, sus reglas de migración y la retirada de toda capacidad de pausa se especifican en [WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md](architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md).

### 2.1 Siesta: actividad, no pausa temporal

La siesta aprobada dura 30 segundos reales y recupera energía parcialmente. Durante ella, el personaje está en estado de descanso y no puede caminar ni iniciar acciones incompatibles; sin embargo, el reloj mundial, las rutinas NPC, el calendario y las necesidades siguen avanzando normalmente. Al completarse, la recuperación configurada se aplica una sola vez, incluso si el jugador estuvo desconectado o el servidor se reinició.

La magnitud, enfriamiento y límites de recuperación se rigen por el registro de parámetros 44 y el balance aprobado. Un valor usado por un laboratorio no se convierte automáticamente en parámetro productivo.

## 3. Trabajo y economía por tiempo

- Turnos y citas usan intervalos UTC con presentación local.
- Los negocios pueden cerrar periodos contables cada hora local/UTC según regla explícita, pero los asientos deben depender de ventas, costes, producción, inventario y demanda, no de imprimir beneficios fijos.
- Salarios y facturas tienen calendario propio y reglas de vencimiento.
- Procesos que ocurren a una hora local repetida o inexistente por cambio horario deben tener política definida y pruebas.

## 4. Scheduler duradero

Cada tarea programada registra:
- `job_id`, tipo/version, entidad afectada, fecha de vencimiento, clave idempotente, payload mínimo, intentos, último error, estado y timestamps.
- Reintentos con backoff y límite.
- Lock/claim seguro para múltiples workers.
- Dead-letter y herramienta de recuperación.
- Registro de ejecución y resultado.

Al reiniciar el servidor, el scheduler recupera tareas vencidas y las procesa sin duplicar pagos, intereses, nóminas, multas o cierres.

## 5. Progreso offline

El motor calcula al reconectar el progreso permitido desde `last_processed_at`, aplicando límites y orden de eventos. No simular cada segundo de cada NPC si basta con eventos agregados por intervalos. La actividad económica debe poder avanzar por lotes reproducibles.

## 6. Pruebas temporales

- UTC↔America/Havana y cambios de horario.
- Reinicio del servidor antes/durante/después de un tick.
- Dos workers intentando la misma tarea.
- Backlog de tareas y recuperación.
- Jugador desconectado por varios días.
- Pagos que vencen el mismo instante.
- Horas locales ambiguas o inexistentes.
- Hora del dispositivo manipulada.


## 7. Calendarios de bodega, remesas y descanso

Los siguientes jobs forman parte del scheduler durable y utilizan UTC internamente con presentación America/Havana:

- **Bodega:** un derecho semanal por hogar y periodo, un solo paquete por household_id/period_id y recogida idempotente.
- **Remesa:** un ciclo cada tres horas, un sobre máximo por jugador y ciclo, caducidad treinta minutos después de entrega/sincronización confirmada, sin acumulación. Si la sesión estuvo desconectada, se evalúa la vigencia y no se crea una cola de sobres.
- **Sueño:** contador por día de juego; tres recuperaciones completas de cama; siesta 30 segundos reales y recuperación decreciente tras tres; sofá por tiempo efectivo; café/energizante como consumible con cooldown.
- **Energía doméstica:** consumo agregado por intervalos y eventos de encendido/apagado, no por cada equipo cada frame.
- **Viajes:** progreso y llegada mediante job idempotente y durable.
- **Eventos y elecciones:** apertura, cierre, escrutinio, caducidad y resultados mediante jobs versionados.

Tras una caída, ningún job puede duplicar paquetes, sobres, saldos, votos, recompensas, impuestos o llegadas. Un job vencido aplica política de caducidad explícita, nunca genera un backlog infinito.


## 8. Reintentos de conexión y estados del cliente

El ciclo de carga, pérdida de conexión, reconexión y fallback se especifica en docs/ux/39. La interfaz distingue BOOT, ASSETS, AUTH, CONNECT, SYNC, READY, DEGRADED, MAINTENANCE y FATAL. WebSocket reintenta con backoff exponencial y jitter, límite y fallback HTTP. El servidor decide posición, llegada, transacciones y acciones persistentes. Nunca confirmar una compra, viaje, voto, transferencia, recompensa, remesa o publicación monetizada desde caché.

Los jobs de radio y audio no transmiten el flujo desde el servidor de simulación: el scheduler administra vencimiento de derechos y rotación de playlist; los clientes descargan pistas estáticas desde CDN cuando estén autorizados.
