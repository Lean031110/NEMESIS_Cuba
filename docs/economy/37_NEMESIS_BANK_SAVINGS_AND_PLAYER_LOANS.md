# 37 — Némesis Bank: cuentas, ahorros y préstamos

Estado: diseño financiero ficticio. No ofrece servicios financieros reales ni consulta historiales crediticios externos.

## 1. Separación institucional obligatoria

### Némesis Bank — red comercial territorial

Némesis Bank es la red bancaria comercial nacional, no un único banco con un balance común. La integran:
- Un banco provincial en cada una de las 15 provincias.
- Una institución bancaria territorial equivalente para el municipio especial Isla de la Juventud.

Cada banco administra cuentas de jugadores, empresas y organizaciones de su jurisdicción; ejecuta depósitos, transferencias, ahorro, préstamos y pagos. Cada institución conserva su libro, balance, liquidez, cartera, riesgos, ingresos, gastos y estadísticas propios. Las sucursales/agencias municipales pertenecen al banco de su jurisdicción.

### Banco Central Némesis (BCN) — autoridad monetaria única

El BCN es una institución nacional única. Define reglas de liquidez, reservas, emisión autorizada, tasas de referencia, compensación interbancaria, supervisión prudencial y estabilidad del sistema. Supervisa los 16 bancos territoriales. No es banco minorista y no mantiene las cuentas corrientes ordinarias de los jugadores.

### Tesorería Nacional y tesorerías provinciales/territoriales

La Tesorería Nacional recauda y administra ingresos, presupuesto y gastos de alcance nacional. Cada provincia tiene una tesorería propia; Isla de la Juventud tiene una tesorería territorial equivalente. Cada una mantiene libro fiscal y presupuesto separados. Las tesorerías no son bancos ni administran depósitos comerciales.

### Gobierno Central y gobiernos subnacionales

Existe un Gobierno Central único y un gobierno autónomo por cada provincia. Isla de la Juventud tiene una administración territorial equivalente, sin cambiar su condición de municipio especial. Los gobiernos administran competencias y presupuestos públicos, pero no editan saldos bancarios ni crean moneda.

### Moneda y libros

CUP es una moneda nacional única. No existen CUP de Camagüey y CUP de La Habana como monedas distintas. Lo separado son los libros, balances, presupuestos, riesgos y estadísticas de cada institución territorial. NEM/CUP-R permanecen separados según docs/25 y 41.

## 2. Cuentas del jugador

- Cuenta corriente CUP: pagos, cobros, nómina y transferencias.
- Cuenta de ahorro CUP: separar dinero de gasto y crear objetivos.
- Bolsillos/metas: subapartados informativos de ahorro, no monedas nuevas.
- Historial: asientos, recibos, cargos, intereses y liquidaciones.
- NEM y CUP-R permanecen en libros separados; no se mezclan con las cuentas CUP.

Las transferencias entre cuenta corriente y ahorro son movimientos internos del mismo titular, atómicos e idempotentes. La cuenta de ahorro no es un producto de inversión real ni se puede retirar fuera del juego.

## 3. Intereses de ahorro

En el primer prototipo, la cuenta de ahorro puede funcionar sin intereses, con objetivos y separación de saldo. El interés se habilita solo después de simular el balance del banco. Nunca se promete una tasa sin una cuenta que la financie.

Si se activa remuneración:
- la tasa, base, periodicidad, capitalización, límite y fecha de vigencia se muestran antes de abrir la cuenta;
- el pago procede de ingresos contabilizados del banco (por ejemplo, rendimiento neto de préstamos/activos simulados) y reserva asignada;
- se registra el gasto del banco y el ingreso del jugador por doble partida;
- se establece un límite por saldo/cuenta para evitar farming;
- cambios futuros de tasa no son retroactivos.

## 4. Solicitud de préstamo

La app permite simular una oferta y presentar solicitud. El banco comprueba únicamente datos internos del juego:
- ingresos verificados y regularidad de nómina;
- antigüedad de contratos y actividad;
- gastos recurrentes y deudas vigentes;
- historial de pagos de préstamos anteriores;
- flujo de caja del negocio cuando se trate de crédito empresarial;
- capacidad de pago y límites de exposición del banco.

No usar dinero real, datos personales externos, amistad, provincia de origen, NEM, popularidad, ideología ni variables sensibles para decidir. Los requisitos se publican y cada rechazo explica qué condición verificable no se cumplió.

## 5. Oferta y contrato

La oferta contiene principal, moneda (CUP libre únicamente), tasa fija o variable definida, comisión, calendario, pago total estimado, cuota, fecha de vencimiento, periodo de gracia, penalizaciones máximas, amortización, posibilidad de pago anticipado y condiciones de reestructuración.

El jugador acepta mediante confirmación explícita. El servidor identifica el banco territorial que administra la cuenta, verifica capacidad y crea el préstamo como activo por cobrar del banco y depósito/abono para el jugador en el mismo libro y una sola transacción. No se concede crédito en NEM ni CUP-R. Los préstamos entre jugadores quedan fuera del MVP.

## 6. Pago, mora y protección

Los pagos separan principal, interés y comisión. Se permiten pagos anticipados y consulta de tabla de amortización. Una mora desencadena aviso, periodo de gracia y opción de reestructurar; nunca interés compuesto ilimitado, castigo sorpresa ni confiscación automática de vivienda. El historial de crédito es interno al juego, explicable y corregible por error.

Las garantías/collaterales quedan desactivadas en primera versión. No se hipotecan viviendas sin diseño contractual, consentimiento y procedimiento independiente.

## 7. Equilibrio bancario

Cada banco provincial/territorial mantiene cartera de préstamos, depósitos, reservas, liquidez, pérdidas esperadas y límites en su propio libro. El BCN supervisa los 16 bancos, define parámetros nacionales y circuit breakers, y opera la compensación interbancaria. No se permite emitir CUP sin contrapartida. La concesión de préstamos se detiene en la institución afectada si no cumple liquidez, capital/reserva o métricas de mora. Un problema de un banco no se oculta sumándolo a otro.

## 8. Antiexploit

Idempotencia; límite de solicitudes; cooldown; prohibir refinanciar circularmente; no otorgar crédito para casino/lotería; no prestar para comprar NEM ni activos premium; detectar cuentas vinculadas y colusión; pruebas de quiebra del empleador, caída de ingresos y picos de mora.

## 9. Fases

Fase inicial: cuenta corriente, extractos y transferencias CUP protegidas. Después: ahorro sin interés, metas, luego préstamos NPC de bajo importe y finalmente crédito empresarial. Intereses de ahorro y modelos más complejos requieren simulación y gate específico.
