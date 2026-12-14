# OMEGA II — endurecimiento y cierre funcional de la economía nacional

**Fecha:** 2026-12-12
**Base:** `main` @ `b6e56750e95b572282f5bd9272db13e4ba3b3601`
**Rama:** `fix/economy-phone-hardening`

## 1. Alcance

Esta entrega no crea una economía paralela. Corrige defectos funcionales
detectados después del cierre de OMEGA ECONOMY y completa las pantallas
económicas del teléfono usando las rutas y el store existentes.

Se mantienen como invariantes:

- El ledger es la única autoridad financiera.
- Toda mercancía conserva lote, movimiento y trazabilidad.
- Las operaciones de escritura son idempotentes y transaccionales.
- El servidor calcula precios, salarios, cantidades y saldos.
- Los parámetros no aprobados siguen marcados `TEST_ONLY`.

## 2. Defectos corregidos

### A1. Orden de producción programada dos veces

`EconomyApp` creaba la orden y después llamaba a
`economyScheduleProductionOrder`. El store ya devuelve la orden en estado
`scheduled`; la segunda llamada respondía `409 policy_denied` y la interfaz
mostraba un error después de haber creado la orden.

Ahora la interfaz usa la respuesta de creación, muestra su estado real y no
invoca el endpoint redundante. El endpoint de programación se conserva para
órdenes que estén en borrador o espera, y el store sigue rechazando una
programación inválida.

Evidencia:

- `apps/web/src/phone/EconomyApp.test.tsx` comprueba que la creación se llama
  una vez y la programación cero veces.
- `tools/economy-world/run.mjs` comprueba que programar de nuevo una orden ya
  programada falla con un conflicto, sin duplicar efectos.

### A2. `maxStepBp` no era un límite duro

`nextPrice` recortaba el precio al suelo y al techo **después** de aplicar el
límite por ciclo. Con un coste muy superior al precio actual, el resultado
podía saltar hasta el suelo y superar `maxStepBp` en una sola actualización.

Ahora el límite por ciclo se aplica al resultado final. El suelo y el techo
siguen guiando el objetivo y el suavizado, pero no autorizan un salto superior
al permitido. Si el límite no alcanza una unidad entera, el precio se mantiene.

Evidencia:

- `packages/economy-world/tests/domain.test.ts`: caso de coste 2.000 con precio
  1.000, precio final 1.080 y variación 800 pb; prueba de 2.000 entradas
  deterministas que nunca superan `maxStepBp`.
- `tools/economy-world/run.mjs`: los precios persistidos de cinco ciclos
  respetan el límite.

### A3. La API imponía un tick de 60.000 ms

La ruta de comercio exterior enviaba un contexto calculado con
`WORLD_EPOCH_MS` y `60_000`. El worker usa `runtime_world.epoch_ms` y
`runtime_world.tick_ms`, que pueden ser distintos.

La ruta ya no envía contexto. El store lee el reloj persistido, igual que el
worker. La prueba de integración inserta un mundo con `tick_ms = 120.000` y
comprueba que la llegada se calcula con ese reloj, no con 60.000.

### A4. Los ciclos atrasados perdían su identidad

Los handlers calculaban el ciclo con `ctx.clock.tick` (el tick actual) en vez
de `job.runAtTick` (el tick programado). Un trabajo ejecutado tarde podía
liquidar la nómina del día equivocado y saltarse el día original.

Ahora los ciclos diario, de reposición, de CADECA y fiscal usan `runAtTick`
para su identidad. El ciclo diario conserva además `scheduledTick` y calcula
la fecha con `clock.epochMs + scheduledTick * clock.tickMs`. El tick actual
solo se usa para avanzar logística.

Evidencia:

- `services/worker/src/economy.test.ts`: un ciclo diario programado en el tick
  1.440 y ejecutado en el 2.880 conserva ciclo 1, fecha programada y
  `scheduledTick`.
- `tools/economy-world/run.mjs`: un ciclo 100 ejecutado en el tick 200 liquida
  el día 100, no el 200, y un segundo intento no duplica la nómina.

### A5. La prueba de concurrencia de nómina era un reintento

La prueba existente liquidaba primero y después lanzaba dos solicitudes. Eso
demostraba el reintento, pero no la carrera entre dos ejecuciones que ven el
día sin liquidar.

Se añadió una prueba con un día sin nómina y dos `runPayrollCycle` simultáneos.
Se verifica:

- una sola nómina por empresa y día;
- suma de líneas pagadas igual a `paid_minor`;
- un diario por nómina pagada;
- un reintento posterior no vuelve a liquidar;
- deriva contable y de lotes cero.

### A6. La cancelación no detenía el consumidor de outbox

`createEconomyOutboxPublisher` comprobaba la señal antes de empezar, pero no
entre las etapas del ciclo diario ni antes de escribir JSONL. Un lease perdido
podía publicar un mensaje que ya no se poseía.

Ahora se comprueba la señal antes de cada etapa, después de aplicar el mensaje
y antes de escribir. Si la cancelación llega después de una transacción ya
aplicada, no se escribe JSONL y el reintento idempotente del scheduler cierra
el mensaje. La prueba de worker cubre tres casos: señal ya abortada, aborto
durante la primera etapa y aborto tras la última etapa.

### A7. Las vacantes solo eran visibles para administradores

La lista de empleos vivía dentro del tablero de una empresa administrada. Un
jugador sin empresa no podía consultar plazas ni solicitar empleo.

Se añadió:

- `WorldEconomyService.listVacancies(worldId)`;
- `GET /worlds/:worldId/economy-world/vacancies` con sesión de jugador;
- `PhoneApi.economyVacancies()`;
- pestaña `empleo` en el teléfono con empresa, plaza, salario y turno;
- solicitud mediante el endpoint existente `applyForJob`, que revalida la
  vacante y el salario en el servidor.

El panel de la empresa conserva la autorización y la producción, pero ya no
duplica el control de solicitud de empleo.

## 3. Pantallas económicas completadas

### Precios

Nueva pestaña `precios`:

- precio actual, minorista y coste;
- demanda, oferta y ciclo de actualización;
- variación entre los dos últimos ciclos;
- aviso explícito de que son precios de simulación, no precios oficiales.

La variación se calcula en el servidor (`changeBp`); el navegador no la
recalcula ni puede modificarla.

### Proveedores

Dentro del tablero de una empresa administrada:

- lista de proveedores con existencias disponibles y precio de referencia;
- selección de bien, proveedor y unidades;
- creación de pedido con `Idempotency-Key`;
- listado de órdenes con estado, envío y tick de llegada;
- recepción de envíos con la operación existente.

Las rutas nuevas son de lectura y exigen que el personaje administre la
empresa compradora:

- `GET /worlds/:worldId/economy-world/companies/:companyId/suppliers`
- `GET /worlds/:worldId/economy-world/companies/:companyId/supplier-orders`

No exponen caja, costes internos, salarios ni inventario de otras empresas.
Solo muestran cantidades agregadas disponibles de bienes terminados o
minoristas, precio de mercado y estado del pedido.

## 4. Pruebas ejecutadas

| Prueba | Resultado |
|---|---|
| `npm run typecheck` | pasa |
| `npm run lint` | pasa |
| `npm run design:check` | pasa |
| `npm run build` | pasa |
| `npm test` | 738/738 en todos los workspaces |
| `@nemesis/economy-world` | 13/13 |
| `@nemesis/worker` | 20/20 |
| `@nemesis/api` (`economy-world.test.ts`) | 10/10 |
| `@nemesis/web` (`EconomyApp.test.tsx`) | 8/8 |
| `@nemesis/web` (`phoneApi.test.ts`) | 6/6 |
| `npm run test:economy-world` | 28/28 |
| `npm run test:e2e` | OK en 360×640, 390×844, 768×1024, 1280×720 y 1366×768 |
| Benchmark de 4 ciclos diarios | ~2.081 ms |
| Deriva contable / lotes | 0 / 0 |

El laboratorio usa PostgreSQL real y los mismos servicios que la API y el
worker. No se añadieron migraciones: la entrega reutiliza
`0030_economy_production.sql` y las tablas existentes.

## 4b. PR #97 integrada y revisión

La revisión automática detectó tres puntos y se corrigieron antes del merge:

- Las lecturas del teléfono usan `Promise.allSettled` por panel: un fallo en
  vacantes, precios o proveedores ya no descarta la cartera, la tasa CADECA ni
  el tablero de empresa.
- `updatePrices` solo actualiza el estado vigente si `updated_cycle <= cycleNo`;
  un ciclo atrasado conserva su historia sin retroceder precios ni demanda.
- El consumidor de outbox trata `idempotency_conflict` como efecto ya
  comprometido y publica el mensaje en el reintento, sin recalcular otra
  mutación ni llegar a dead-letter. Otros errores siguen propagándose.
- Al cambiar de empresa se limpian tablero, ofertas, proveedor seleccionado,
  pedidos e instalación; una respuesta tardía de la empresa anterior no pisa
  la vista actual.
- Un ciclo de precios rechazado no inserta historia: la historia solo se
  escribe cuando el `UPDATE` condicionado se aplica.
- Las solicitudes de empleo se serializan por personaje con un lock de
  asesoría; dos vacantes concurrentes no dejan dos empleos activos.
- La producción atrasada solo procesa órdenes con `created_cycle <= cycleNo`;
  no adelanta trabajo creado para un ciclo posterior.
- El precio toma un lock por mundo, no por ciclo, para que la lectura y la
  escritura queden serializadas entre ciclos atrasados.
- Los indicadores usan la historia del ciclo objetivo o el estado solo si
  `updated_cycle <= cycleNo`; nunca atribuyen a un ciclo anterior un precio
  posterior.
- Las órdenes manuales guardan `created_cycle` desde el reloj persistido; una
  ejecución atrasada no las adelanta.
- La creación de pedidos a proveedores usa el mismo `nowMs` persistido que la
  selección de ofertas, sin mezclar `Date.now()`.
- El consumidor diario usa `scheduledTick` para producción, nómina, hogares,
  precios e indicadores, y el tick actual para llegadas y programación de
  procurement; los payloads antiguos caen a `tick`.
- La solicitud de empleo revalida que la empresa siga activa.
- La producción automática no queda bloqueada por una orden manual de un ciclo
  futuro.
- Los pedidos a proveedores usan el `nowMs` persistido de `runtime_world`, no
  una duración fija de 60 segundos por tick.
- El procurement (reposición y comercio exterior) valida existencias y
  caducidad con el reloj actual, aunque conserve el número de ciclo atrasado.

Pruebas añadidas: lectura parcial del teléfono, cambio de empresa con
proveedores fallidos, replay de conflicto de idempotencia, error no
idempotente y ciclo de precios atrasado sin historia inventada sobre
PostgreSQL real.

## 5. Estado de integración

- Rama de trabajo: `fix/economy-phone-hardening`.
- PR: #97, integrada en `main` con squash `d16260e`.
- SHA validado en CI: `4ac12fd`; 19/19 checks obligatorios en verde.
- Pruebas posteriores al merge sobre `d16260e`: 738/738 unitarias y 28/28 de
  economía viva.
- No se desplegó producción ni se tocó una base productiva.

## 6. Límites y decisiones pendientes

- Los precios, salarios, impuestos y presupuestos siguen siendo parámetros
  `TEST_ONLY`; no se presentan como valores oficiales aprobados.
- La economía no depende de mapas nacionales. La logística usa rutas
  abstractas y distancias configuradas.
- El comercio exterior sigue siendo simulado y con cuota; no hay pasarela de
  pago real.
- La lectura de proveedores está limitada a bienes terminados o minoristas y a
  empresas activas. No sustituye una futura vista mayorista con contratos
  marco.
- La simulación de hogares mantiene el modelo híbrido: cohortes agregadas para
  población lejana y NPC detallados para actividades cercanas.


## 10. Limitaciones conocidas y decisiones pendientes

Estos puntos quedan documentados para no declarar una garantía que el código
todavía no ofrece:

- Un cierre de Tesorería ejecutado después de su periodo fiscal puede mezclar
  saldos vivos con el mes solicitado. Requiere balances acotados por periodo o
  una distinción explícita entre cierre histórico y foto viva.
- Un ciclo diario muy atrasado puede autorizar procurement nuevo con el número
  de ciclo antiguo si el sucesor ya liquidó sus pedidos y el stock volvió a
  bajar. No duplica un envío, pero sí crea un compromiso nuevo.
- El teléfono genera una clave de idempotencia nueva en cada reintento de pago
  a proveedor; un fallo de red después de aplicar puede mostrar un error aunque
  el pedido exista.
- La foto de indicadores omite bienes sin precio histórico del ciclo objetivo.
  La inflación resultante puede cubrir una canasta parcial y no distingue
  “sin movimiento” de “sin precios utilizables”.
