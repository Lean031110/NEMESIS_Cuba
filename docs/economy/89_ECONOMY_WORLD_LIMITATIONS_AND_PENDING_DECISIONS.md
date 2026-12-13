# 89 — Limitaciones y decisiones pendientes de la economía viva

**Estado:** misión OMEGA ECONOMY con implementación integrada; quedan
decisiones de producto y superficies de interfaz.

## 1. Decisiones pendientes

| ID | Decisión | Estado actual |
|---|---|---|
| ECON-101 | Salarios definitivos por profesión y territorio | `TEST_ONLY` |
| ECON-102 | Impuestos definitivos (nómina, ventas, empresas) | `TEST_ONLY` |
| ECON-103 | Precios y costes de referencia definitivos | `TEST_ONLY` |
| ECON-104 | Cuotas de importación/exportación | `TEST_ONLY` |
| ECON-105 | Presupuesto público por período y partida | `TEST_ONLY` |
| ECON-106 | Umbrales de quiebra, suspensión y recuperación | `TEST_ONLY` |
| ECON-107 | Deuda pública y remesas | No implementadas |
| ECON-108 | Banca provincial y libros territoriales | Preparado, no activado |
| ECON-109 | Interfaz del teléfono para empresas, producción y logística | Parcial: pestaña `negocios` con producción, empleo, envíos, inventario y reservas; faltan proveedores y precios |
| ECON-110 | Integración con mapas y ciudades jugables | Pendiente por diseño del mundo |

## 2. Limitaciones técnicas

- Las rutas de transporte son abstractas; no hay coordenadas reales.
- La simulación de hogares es agregada; el nivel individual se reserva a NPC
  con comportamiento detallado.
- El benchmark mide ciclos en un proceso; no es una prueba de carga de miles de
  jugadores concurrentes.
- La pérdida de envíos usa una función determinista sobre el identificador; es
  reproducible, no una distribución estadística validada.
- La producción planifica por capacidad de instalación; no modela averías
  parciales, turnos ni mantenimiento preventivo detallado.
- La empresa no tiene todavía estados contables completos (balance, cuenta de
  resultados) más allá de saldos, costes e ingresos registrados.
- El comercio exterior automático cubre combustible; otros bienes requieren
  decisión de producto.
- La reserva de inventario es explícita; todavía no existe una política
  automática que reserve insumos para una orden de producción futura.
- Las migraciones 0027–0029 se incorporan desde la línea de metabolismo e
  instituciones para mantener la secuencia contigua; su código de dominio se
  integra en sus propias PR.
- La reposición automática compra insumos aunque la empresa no tenga demanda
  suficiente; una empresa sin canal de venta puede suspenderse por falta de
  caja. Es un comportamiento económico válido, pero falta una política de
  prioridad de pagos y presupuesto de compras por empresa.
- Si el almacén destino se llena antes de la llegada, el envío se rechaza y se
  reembolsa al comprador; no bloquea la cola logística.

## 3. Reglas que no deben debilitarse

- No crear dinero sin asiento.
- No crear mercancía sin lote y movimiento.
- No pagar dos veces la misma nómina.
- No consumir dos veces los mismos insumos.
- No vender existencias inexistentes o caducadas.
- No permitir que el cliente fije precios, salarios, impuestos o saldos.
- No usar `localStorage` para sesiones.
- No implementar conversión CUP → NEM ni CUP-R → NEM.

## 4. Siguiente paso recomendado

1. Aprobar los parámetros `TEST_ONLY` con el propietario.
2. Ampliar las pantallas del teléfono (proveedores y precios) sobre los
   endpoints ya expuestos; inventario y reservas ya están conectados.
3. Integrar rutas lógicas con el mapa nacional cuando exista.
4. Añadir pruebas de carga con poblaciones y empresas a escala nacional.
