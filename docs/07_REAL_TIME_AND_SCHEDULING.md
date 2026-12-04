# 07 — Tiempo real, calendario y tareas persistentes

## 1. Reloj del mundo

- Zona horaria de presentación: `America/Havana`.
- Fuente autoritativa: reloj UTC del servidor sincronizado.
- Guardar timestamps en UTC; convertir a hora local solo para presentar y programar eventos por calendario local.
- No fijar UTC-5 ni UTC-4 manualmente; las reglas de cambio horario se obtienen de tzdata/IANA.
- Escala inicial: 1 segundo real = 1 segundo de mundo. Un día de mundo dura 24 horas reales.
- El navegador nunca es fuente de tiempo autoritativa.

## 2. Resolver la contradicción del sueño

El requisito de usar el tiempo real de Cuba y la idea de “dormir 30 segundos” son dos cosas distintas. Si el mundo avanza 1:1, dormir 30 segundos reales no puede equivaler a ocho horas globales sin romper horarios, viajes y cierres de negocios.

Regla propuesta:
- El reloj mundial no se acelera por la acción de un jugador.
- “Descansar 30 segundos” puede ser una acción de siesta con recuperación parcial de fatiga, con límites y enfriamiento.
- El descanso completo puede ser una acción prolongada/estado offline cuya recuperación se calcula por tiempo real transcurrido, o una mecánica comprimida personal que no adelanta el mundo.
- Cualquier aceleración global debe ser un modo de prueba separado y nunca mezclarse con producción.

**Decisión aprobada por el propietario:** la siesta dura 30 segundos reales y recupera energía parcialmente. No adelanta ni pausa el reloj mundial. La recuperación exacta, el enfriamiento y los límites de uso quedan pendientes de balanceo con pruebas; no deben inventarse como valores definitivos durante la implementación.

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

## 9. Calendario de economía nacional y simulación híbrida — NC-082/087

El scheduler durable es la autoridad temporal de los ciclos económicos definidos en doc 56. No debe existir un reloj independiente por fábrica, mercado, hogar o NPC. Los subsistemas registran jobs versionados, con clave idempotente, ventana de ejecución, orden determinista y política de retry.

Los ciclos pueden incluir energía e infraestructura; turnos y nóminas; producción; movimientos de almacén; entregas y rutas; actualización de precios por canal; consumo de hogares; liquidación de contratos externos; impuestos y presupuesto; agendas NPC; métricas y conciliación. Cada sistema define su propia frecuencia en doc 44; no todos corren cada tick ni cada segundo.

La progresión offline se calcula mediante eventos y cohortes, no mediante simulación frame a frame de cada NPC. Al reconectar, el mundo procesa exclusivamente el intervalo permitido, en orden cronológico, y no vuelve a acreditar salarios, compras, producción, intereses, entregas o recompensas ya ejecutadas.

El orden de ciclos y dependencias debe ser explícito: no consumir un producto antes de recibirlo, no pagar una nómina antes del periodo y no ejecutar un evento futuro antes de su hora. Los checkpoints conservan estado del scheduler, reglas y RNG para recuperación determinista.
