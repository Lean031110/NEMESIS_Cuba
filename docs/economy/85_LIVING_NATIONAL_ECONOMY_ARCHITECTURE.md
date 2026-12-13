# 85 — Arquitectura de la economía nacional viva

**Estado:** IMPLEMENTADO en la rama de integración de la misión OMEGA ECONOMY.
**Ámbito:** producción, empresas, empleo, hogares, logística, precios, comercio
exterior, presupuesto e indicadores sobre el ledger existente.

## 1. Principio de autoridad

La economía nacional no crea una contabilidad paralela. Toda operación con
dinero termina en `economy_journal`/`economy_account` mediante
`EconomyStore.postJournal`, que valida partida doble, divisa, cuenta e
idempotencia. La economía viva añade **inventario físico, producción y
relaciones económicas**, no una segunda fuente de saldos.

Reglas duras:

1. Ninguna mercancía aparece sin lote, movimiento y procedencia.
2. Ningún saldo cambia sin asiento y contrapartida.
3. Toda mutación tiene `Idempotency-Key` y `economy_operation`.
4. Los ciclos son durables, deterministas por `(world, kind, cycle)` y
   reintentables sin duplicar efectos.
5. El cliente nunca envía precios, salarios, impuestos, capacidades ni saldos.

## 2. Módulos

| Módulo | Responsabilidad |
|---|---|
| `@nemesis/economy-world` | Dominio puro + `EconomyWorldStore` autoritativo. |
| `catalog.ts` | Catálogo versionado, recetas, empresas, almacenes, instalaciones, empleos, cohortes, presupuesto y rutas lógicas. |
| `production.ts` | Planificador puro de lotes, insumos, energía, merma, subproductos y bloqueos. |
| `households.ts` | Consumo agregado por cohortes con prioridad y presupuesto. |
| `logistics.ts` | Plan de envío, distancia lógica, tránsito, coste y pérdida determinista. |
| `pricing.ts` | Precio con coste, oferta, demanda, referencia, suavizado y límites. |
| `indicators.ts` | Inflación ponderada, desempleo, salario medio y agregados. |
| `company.ts` | Adquisición, administración y valoración simple de empresas. |
| `store.ts` | Implementación PostgreSQL: bootstrap, inventario, producción, nómina, hogares, proveedores, logística, precios, indicadores y administración. |

`@nemesis/economy-store` sigue siendo la autoridad financiera.
`services/worker` ejecuta los ciclos. `services/api` expone el contrato HTTP.

## 3. Persistencia

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fedc9d4dc230452966e0f520565dddef674f1bd72224c50f6f3f44ffc5a4a311 -->

Migración aditiva: `db/migrations/0030_economy_production.sql`.

<!-- /coderabbit-ai-generated:v1 -->

Tablas principales:

- Catálogo: `economy_good`, `economy_recipe`, `economy_recipe_input`,
  `economy_recipe_byproduct`.
- Empresas: `economy_company`, `economy_company_admin`, `economy_facility`,
  `economy_facility_recipe`, `economy_warehouse`, `economy_job`,
  `economy_employment`.
- Inventario: `economy_inventory_lot`, `economy_inventory_movement`.
- Producción: `economy_production_order`, `economy_production_run`.
- Nómina: `economy_payroll_run`, `economy_payroll_line`.
- Hogares: `economy_household_cohort`, `economy_household_consumption`.
- Suministro y logística: `economy_supplier_order`, `economy_shipment`.
- Reservas: `economy_inventory_reservation`.
- Precios: `economy_price_state`, `economy_price_history`.
- Estado: `economy_budget_line`, `economy_foreign_trade_order`.
- Operación: `economy_operation`, `economy_cycle_run`,
  `economy_indicator_snapshot`.
- Conciliación: `economy_ledger_reconciliation`,
  `economy_inventory_lot_reconciliation`.

Todas las tablas llevan `world_id` y claves únicas por mundo. Las migraciones
históricas no se reescriben.

## 4. Inventario y trazabilidad

Cada lote registra almacén, empresa, bien, cantidad, reserva, coste unitario,
calidad, estado, origen, caducidad y referencia de origen. Cada cambio de
cantidad crea un `economy_inventory_movement` con `delta_units`, motivo, lote,
almacén y clave idempotente.

Motivos: `initial`, `production_input`, `production_output`, `purchase`,
`sale`, `transfer_out`, `transfer_in`, `loss`, `adjustment`, `import`,
`export`.

Las reservas son durables y no alteran la cantidad física: incrementan
`reserved_units` del lote y solo pueden consumirse al liberarse. Toda consulta
de disponibilidad usa `quantity_units - reserved_units`; por tanto una reserva
impide vender, producir, exportar o comprar dos veces las mismas unidades. Las
operaciones `reserve` y `release` son idempotentes y quedan auditadas.

La vista `economy_inventory_lot_reconciliation` compara cantidad física con la
suma de movimientos. El laboratorio exige `drift_units = 0` en todos los lotes.

## 5. Producción

Una orden pasa por `draft → scheduled → waiting_materials/ready → running →
completed|failed|cancelled`. El planificador calcula lotes posibles con:

- capacidad de la instalación,
- insumos disponibles y su coste,
- energía y eficiencia,
- coste de operación,
- caja real de la empresa,
- merma y subproductos.

La ejecución es atómica por orden y ciclo:

1. consume insumos con clave `production:{world}:{order}:{cycle}:input:{good}`;
2. crea lotes de salida y subproductos con clave
   `production:{world}:{order}:{cycle}:output:{good}`;
3. paga energía/operación contra Tesorería con clave
   `production:{world}:{order}:{cycle}:cost`;
4. registra `economy_production_run` con clave única
   `(world, order, cycle)`.

Si falta un insumo, la orden pasa a `waiting_materials` y no consume nada. Si
la instalación está averiada, pasa a `paused`. Una instalación operativa sin
orden activa recibe planificación recurrente por su capacidad; así la economía
sigue produciendo sin jugadores.

## 6. Cadenas reales incluidas

- Agrícola: semilla → maíz/trigo/frijol/café/algodón → molino → harina →
  panadería → comercio → hogar.
- Ganadera: maíz → pienso → leche → lácteos → comercio.
- Industrial: mineral → acero → componente → electrodoméstico → comercio.
- Forestal: aserradero → madera → mueble → comercio.
- Textil: algodón → tela → ropa → comercio.
- Energía: combustible importado → electricidad → instalaciones.
- Comercio exterior: importadora compra combustible y lo distribuye.

Las rutas son lógicas (`DEFAULT_ROUTE_KM`), no coordenadas reales.

## 7. Empleo y nómina

`economy_job` define empresa, instalación, profesión, plazas, salario, turno y
estado. `economy_employment` vincula trabajadores NPC (`household`) o jugadores
(`character`). La nómina diaria:

- calcula bruto, impuesto y neto con reglas versionadas;
- verifica caja de la empresa;
- paga solo líneas cubiertas;
- registra recibo y asiento;
- es única por `(world, company, day)`;
- aplica distress, suspensión y quiebra tras impagos consecutivos.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:95306dc6f4951e02d210dae6ca14ccf3236215a221aa43044550864f43f470ec -->

Un trabajador no puede cobrar dos veces el mismo período. La fecha es el día UTC programado. Un alta de personaje posterior a ese día no participa aunque el trabajo se procese tarde. El inicio debe ser anterior a la medianoche siguiente y el final, si existe, posterior al inicio del día. Las cohortes iniciales de hogares representan población desde el origen del mundo. Un recibo ya confirmado no se reescribe.

Producción, reposición y pedidos manuales toman primero el mismo bloqueo transaccional de suministro del mundo. Producción bloquea en orden de identificador todos los almacenes de salida antes de tomar la primera cartera. Un interbloqueo, fallo de serialización, espera agotada o cancelación se propaga para revertir el ciclo completo; no convierte una orden en un fallo permanente.

<!-- /coderabbit-ai-generated:v1 -->

## 8. Hogares NPC

`economy_household_cohort` representa población agregada con necesidades,
presupuesto y saldo. El consumo:

- ordena necesidades por prioridad;
- calcula demanda por población;
- compra solo existencias disponibles y asequibles;
- descuenta inventario del comercio;
- paga al comercio y tributa a Tesorería;
- registra demanda insatisfecha.

El nivel individual de NPC sigue en `@nemesis/npc`; la economía usa cohortes
para población lejana y trabajadores agregados.

## 9. Suministro y logística

`economy_supplier_order` reserva escrow, consume existencias del proveedor y
crea un lote `in_transit`. `economy_shipment` registra distancia, tránsito,
coste, pérdida y estado. Al entregar:

- el lote cambia al almacén destino y al comprador;
- escrow paga al proveedor y al transportista;
- se registra el asiento de liquidación.

Si se pierde o rechaza, el lote vuelve o se marca perdido y el escrow se
reembolsa. Los envíos viven en PostgreSQL: sobreviven a reinicios.

## 10. Precios

`economy_price_state` guarda precio, coste, oferta, demanda y versión.
`economy_price_history` guarda una foto por ciclo. La regla combina coste,
escasez, demanda, referencia, competencia y suavizado, con límites por paso y
bandas. No se recalcula por compra individual.

## 11. Estado, presupuesto y comercio exterior

`economy_budget_line` define partidas por período con límite y gasto. Las
compras públicas consumen inventario real, pagan a la empresa y actualizan la
partida. La Tesorería no puede gastar por encima de su caja.

`economy_foreign_trade_order` registra importaciones/exportaciones con cuota,
precio, coste, tránsito y asiento contra `EXTERNAL_SECTOR`. El ciclo automático
importa combustible cuando el almacén de importación baja del objetivo. No es
un grifo infinito: hay cuota y pago real.

## 12. Ciclos del worker

El worker usa el scheduler durable existente. Añade:

- `economy.world.logistics` cada 60 ticks (1 hora de juego);
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:07b7cedd55f8dfa931cc49121e9dcabe686104dfb37e358221c9b2c8331b6a18 -->

- `economy.world.daily`: el ciclo cero comienza en la génesis. Cada ciclo posterior vence en el primer tick que alcanza la siguiente medianoche UTC, según `runtime_world.epoch_ms` y `tick_ms` (1.440 ticks por día completo cuando cada tick dura un minuto). La fecha de alta se toma del calendario mundial dentro de la contratación. No se recalculan altas históricas automáticamente.

<!-- /coderabbit-ai-generated:v1 -->

Orden diario:

1. llegada de comercio exterior;
2. entrega de envíos;
3. importación automática;
4. producción;
5. reposición de proveedores;
6. nómina;
7. consumo de hogares;
8. precios;
9. indicadores.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b050a54d8b9aef008834a85da486cae2bd782271b8eaad2df58d5cb852789342 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:95e7919da459d57c4101ece0464db88a9965cd51a6313dc53629a74ba17908d4 -->

El ciclo diario usa el tick programado, el origen y el paso persistidos. Cada fase confirma su transacción con un recibo propio; la nómina se identifica por empresa y día. El outbox retiene días posteriores mientras haya un día anterior sin acuse en el mismo mundo. Si pasa a la cola de fallos definitivos, investigar y recuperar ese mensaje antes de continuar. No simular el acuse ni borrar recibos. Una entrega anterior no puede rebobinar precios ya confirmados.

### Recuperación de un día sin acuse

1. Pausar los **consumidores de la cola** del mundo afectado y drenar sus transacciones. El tiempo mundial sigue avanzando. Conservar una copia de filas, identificadores, intentos, errores y recibos. Revisar por ciclo ascendente tanto `runtime_jobs` (`handler = 'economy.world.daily'`) como `runtime_outbox` (`topic` del mismo nombre). Un trabajo anterior aún sin mensaje también bloquea al día posterior. Ante un lease vivo esperar a su propietario. Si el trabajo está en `dead` y no emitió mensaje, investigar ese trabajo antes de reintentar el mismo ID mediante recuperación controlada del scheduler. No crear un mensaje sustitutivo.
2. Para el primer mensaje pendiente, comprobar `world_id`, `payload.cycle`, `payload.tick`, fecha UTC derivada del calendario persistido, `payload.day` y clave original. Conciliar envíos y comercio exterior por sus estados, inventario y asientos. Comparar `economy_cycle_run` para `foreign_trade`, `production`, `logistics`, `households`, `pricing` e `indicators`, los recibos `economy_payroll_run` por empresa y día y sus líneas, y `economy_indicator_snapshot` por ciclo. No deducir pagos a partir de la instantánea. Si hay asientos sin recibo o faltan efectos de una fase confirmada, detener la recuperación y reconciliar en copia.
3. Corregir la causa y ensayar la reentrega en una restauración. Si todos los efectos existen falta el acuse; si hay fases pendientes, deben completarse. En ambos casos reentregar el mensaje original: el consumidor reconoce los recibos. Si quedó en fallo definitivo, con aprobación del operador, bloquear **esa fila** en una transacción, verificar que sigue sin acuse, sin lease y con el mismo instante de fallo, conceder un intento adicional (`max_attempts = attempts + 1` cuando se agotaron), quitar solo `dead_lettered_at_ms` y programar `next_attempt_ms = 0`. Exigir exactamente una fila, conservar historial e identificadores y registrar la intervención. No alterar `published_at_ms` ni borrar recibos.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4ece3ee7bffbe4ee4c9950852c4a772b25c69ee65ff57f2c8ff5572c279bb436 -->

4. Mantener detenido el bucle ordinario. Ejecutar **una sola** llamada a `drainOutboxLeased` con el publicador real y `maxMessages: 1`. Verificar el ID y acuse del mensaje objetivo, un pago por empresa y día, igualdad de los saldos confirmados y ausencia de indicadores duplicados. Si se reclamó otro mensaje o falta el acuse esperado, no avanzar automáticamente: volver a conciliar. Solo tras verificar el día recuperado reanudar el bucle normal.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b19ad97743acc202139c76a93cc5e00f9b357ab6dc6a66b8ce7cf2d8b2748215 -->

Si el trabajo se agotó **antes de emitir un mensaje**, detener también los ejecutores del scheduler y comprobar la ausencia del mensaje y de efectos. Con copia, causa corregida y aprobación del operador, usar `tools/runtime-hardening-pg17/recover-daily-job.sql` en una transacción dedicada, vinculando mundo, ID, ciclo original de `payload.cycle`, clave de deduplicación, intentos observados y valor actual de `run_at_tick` (puede haberse desplazado por reintentos). Exigir exactamente una fila y verificar sus valores antes de confirmar. No cambiar tick, período, clave ni intentos consumidos. Ejecutar `runOnce` una sola vez en ese mundo, comprobar el ID procesado, estado `done` y mensaje original con sufijo `:apply`; si hay otro trabajo elegible primero, detenerse y revisarlo. Volver al paso 2. No marcar manualmente el trabajo como completado.

Antes del relevo, excluir todos los emisores anteriores. Comparar también los mensajes ya confirmados, trabajos, altas previas y recibos con el calendario. El arranque comprueba las identidades y fechas de los mensajes diarios pendientes y los trabajos pendientes antes de iniciar el consumo. Un mensaje heredado fechado en el día de ejecución en vez del día programado bloquea el relevo. Conservar copia íntegra, contrastar los recibos de cada fase y conciliar individualmente. No cambiar la fecha del mensaje ni volver a emitirlo si pudo haber efectos parciales. Ante evidencia incompleta, mantener el corte y restaurar la copia comprobada. El control automático no prueba por sí solo que el historial esté completo.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

La identidad de una solicitud es mundo, actor y clave. Las claves internas de pedidos y movimientos se derivan para no colisionar entre actores. En un envío consolidado se conserva el primer vencimiento de los lotes de origen, también al devolverlo. La recepción manual aplica la misma decisión de pérdida que la automática. Sin caja para importar combustible se registra un ciclo sin compra y continúa la liquidación. La suspensión no interrumpe el cómputo de impagos.

<!-- /coderabbit-ai-generated:v1 -->

## 13. API

Lectura pública: catálogo, recetas, precios, hogares e indicadores.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:233fe22d2e8c15af7dc679afdd11585194d4f9037f7060b140e4e855747a9a5c -->

Lectura autenticada: empresas, panel de empresa, envíos y vacantes. `GET /worlds/:worldId/economy-world/jobs` lista puestos abiertos con plazas en empresas activas. En Negocios se puede solicitar empleo sin administrar una empresa. Crear una orden de producción la deja programada.

<!-- /coderabbit-ai-generated:v1 -->
Mutaciones autenticadas con `Idempotency-Key`: adquisición, orden de
producción, programación, pedido a proveedor, compra minorista, comercio
exterior, solicitud de empleo, recepción de envío, reserva de inventario y
liberación de reserva.
Administración: overview, concesión de administradores y compra pública.

## 14. Seguridad

- Identidad de jugador desde sesión; nunca desde el cuerpo.
- Administración con resolvedor separado y auditoría.
- Aislamiento por `world_id` en todas las consultas.
- Idempotencia y detección de conflicto por contenido.
- Transacciones atómicas y bloqueos `FOR UPDATE`/advisory locks.
- CSRF y cookies de sesión los aplica la capa existente.
- No hay endpoints para escribir saldos o inventario directamente.
- No se usan pasarelas de pago reales.

## 15. Estado y límites

Implementado y probado: catálogo, producción, empresas, empleo, nómina,
hogares, proveedores, logística, precios, indicadores, presupuesto, comercio
exterior y administración.

Pendiente de decisión de producto: valores definitivos de salarios, impuestos,
precios, cuotas y presupuestos. Todos los valores actuales son `TEST_ONLY`.
El teléfono incorpora la pestaña `negocios` para consultar empresas, programar
producción, solicitar empleo, recibir envíos, ver lotes y reservar o liberar
existencias. Quedan pendientes las pantallas avanzadas de proveedores y
precios, y la integración con mapas/territorios jugables.

La secuencia de migraciones incluye las migraciones 0027–0029 procedentes de
la línea de metabolismo e instituciones (alimentos, efectos alimenticios e
instituciones de jugador) y la migración aditiva 0030 de la economía viva. El
número 0030 evita la colisión con esa línea y mantiene la secuencia contigua
hasta 0030.
