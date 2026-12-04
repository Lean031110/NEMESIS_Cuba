# 37 — Némesis Bank: cuentas, ahorros y préstamos

Estado: diseño financiero ficticio. No ofrece servicios financieros reales ni consulta historiales crediticios externos.

## 1. Separación institucional obligatoria

- **Némesis Bank:** banco comercial del mundo. Mantiene cuentas de jugadores, empresas y organizaciones; ejecuta depósitos, transferencias, ahorro, préstamos y pagos.
- **Banco Central Némesis (BCN):** autoridad monetaria simulada. Define reglas de liquidez, reservas, emisión autorizada, tasas de referencia, compensación y supervisión del sistema.
- **Tesorería del Estado:** entidad fiscal separada que recauda impuestos y administra presupuesto y gasto público.

El documento 04 queda armonizado con esta separación. Ninguna de las tres instituciones puede editar saldos sin asientos y auditoría.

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

El jugador acepta mediante confirmación explícita. El servidor verifica capacidad y crea el préstamo como activo por cobrar del banco y depósito/abono para el jugador en una sola transacción. No se concede crédito en NEM ni CUP-R. Los préstamos entre jugadores quedan fuera del MVP.

## 6. Pago, mora y protección

Los pagos separan principal, interés y comisión. Se permiten pagos anticipados y consulta de tabla de amortización. Una mora desencadena aviso, periodo de gracia y opción de reestructurar; nunca interés compuesto ilimitado, castigo sorpresa ni confiscación automática de vivienda. El historial de crédito es interno al juego, explicable y corregible por error.

Las garantías/collaterales quedan desactivadas en primera versión. No se hipotecan viviendas sin diseño contractual, consentimiento y procedimiento independiente.

## 7. Equilibrio bancario y liquidez flexible

El banco conserva cartera de préstamos, depósitos, activos, obligaciones, liquidez de liquidación, pérdidas esperadas y límites de exposición. No se simula una bóveda física finita cuya cantidad de billetes pueda impedir pagos válidos.

Un préstamo puede crear un depósito CUP al acreditarse, registrando simultáneamente el activo por cobrar del banco y el depósito del cliente. La concesión depende de capacidad de pago, concentración, mora, exposición y reglas versionadas, no de la falta de efectivo físico imaginario. La liquidación de pagos respaldados por saldo válido debe funcionar.

El BCN aplica instrumentos simples de liquidez/emisión. Tesorería utiliza presupuesto, ingresos, obligaciones y financiación registrada. Compras públicas mantienen cupos y presupuestos explícitos. Ninguna institución crea dinero o activos sin contrapartida, motivo, permiso y auditoría.

El oro no es patrón de convertibilidad ni respaldo fijo por CUP. Puede constar como activo/reserva narrativa; no se implementa gestión de oro al detalle. Intereses de ahorro y préstamos avanzados siguen sujetos al doc 44; esta política no aprueba tasas ni importes. Véanse docs 04, 25 y 56.

## 8. Antiexploit

Idempotencia; límite de solicitudes; cooldown; prohibir refinanciar circularmente; no otorgar crédito para casino/lotería; no prestar para comprar NEM ni activos premium; detectar cuentas vinculadas y colusión; pruebas de quiebra del empleador, caída de ingresos y picos de mora.

## 9. Fases

Fase inicial: cuenta corriente, extractos y transferencias CUP protegidas. Después: ahorro sin interés, metas, luego préstamos NPC de bajo importe y finalmente crédito empresarial. Intereses de ahorro y modelos más complejos requieren simulación y gate específico.

## 10. Addendum — liquidez flexible y equilibrio bancario — NC-088

El banco conserva cartera de préstamos, depósitos, activos, obligaciones, liquidez de liquidación, pérdidas esperadas y límites de exposición. No se simula una bóveda física finita cuya cantidad de billetes pueda impedir pagos válidos.

Un préstamo puede crear un depósito CUP al acreditarse, registrando simultáneamente el activo por cobrar del banco y el depósito del cliente. La concesión depende de capacidad de pago, concentración, mora, exposición y reglas versionadas, no de la falta de efectivo físico imaginario. La liquidación de pagos respaldados por saldo válido debe funcionar.

El BCN aplica instrumentos simples de liquidez/emisión. Tesorería utiliza presupuesto, ingresos, obligaciones y financiación registrada. Compras públicas mantienen cupos y presupuestos explícitos. Ninguna institución crea dinero o activos sin contrapartida, motivo, permiso y auditoría.

El oro no es patrón de convertibilidad ni respaldo fijo por CUP. Puede constar como activo/reserva narrativa; no se implementa gestión de oro al detalle. Intereses de ahorro y préstamos avanzados siguen sujetos al doc 44; esta política no aprueba tasas ni importes. Véanse docs 04, 25 y 56.
