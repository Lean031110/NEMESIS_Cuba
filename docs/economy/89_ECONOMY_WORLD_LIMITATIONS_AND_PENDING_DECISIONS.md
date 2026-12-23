# 89 — Limitaciones y decisiones pendientes de la economía viva

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fe8b83029d85f1c6b7f91fcb7cd39de2009a9d7e1fd7afa2c2bb6a8a91640059 -->

**Estado:** núcleo OMEGA integrado. ECON-101 a ECON-106 fijan reglas de diseño, sin activar cifras. El laboratorio es independiente del mundo persistente y no certifica su equilibrio.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5f415ad2dcbbc6ee1af7b8317f0b46c25eb03fe7b02769979914ad2149f71c3f -->

## 1. Reglas de producto y parámetros pendientes

Decisiones del propietario tras la consolidación de diciembre de 2026. Las seis reglas son requisitos de diseño; los parámetros siguen en `TEST_ONLY`. No son una descripción de todas las capacidades actuales ni habilitan el uso de fondos. OMEGA coordina y el ledger confirma los movimientos. Toda regla debe conservar autoridad, versión, período prospectivo, territorio, motivo y trazabilidad. Una modificación aprobada inicia otro período; nunca recalcula el pasado.

- **ECON-101.** Salario por profesión, responsabilidad, nivel y territorio. Separar contratos de jugadores y NPC y empleadores privados, estatales y públicos. Registrar altas, bajas, ascensos y cambios. Pagar con cargo al empleador y su presupuesto autorizado; una liquidación por contrato y período, sin emisión. La protección frente a duplicados debe cubrir también el reintento después de un fallo parcial.
- **ECON-102.** Distinguir nómina, ventas y beneficios. Registrar base, autoridad, exención motivada y reparto nacional y provincial, reconciliando los importes con el asiento. Ninguna tasa retroactiva.
- **ECON-103.** Precios estatales públicos y controlados; ofertas negociables en Revolico. Conservar cotización, versión e historial. Calcular referencias en servidor con insumos, producción, transporte, almacenamiento y caducidad. El cliente no determina costes, tarifas oficiales ni saldos.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2b92f0b3d99a76a3d5ee70186e81c6dd83b40614426c9a29802ccccc42d48ab0 -->

- **ECON-104.** Limitar cuotas a comercio regulado y bienes estratégicos. Ponderar necesidad, población, existencias, capacidad, demanda y transporte. Registrar asignación, reserva, uso y devolución; ninguna utilización puede superar la cuota disponible ni el inventario material. En el ensayo de intercambio interregional, cada compra confirmada descuenta la capacidad restante del importador frente a todos sus vecinos. La regresión con demanda 100 y transporte al 10 % redujo las exportaciones conjuntas de 50 a 10 unidades, cotejando existencias y asiento. Esto no implementa aduanas ni autoriza cuotas exteriores.

<!-- /coderabbit-ai-generated:v1 -->
- **ECON-105.** Separar período, territorio, partida y nivel nacional o provincial. Distinguir ingresos, inversión, gastos y transferencias autorizadas. Exigir simultáneamente fondos y crédito presupuestario, registrar contrapartidas territoriales y señalar el déficit sin monetizarlo.
- **ECON-106.** Distinguir iliquidez, suspensión, impago, insolvencia, reestructuración y recuperación. Motivar cada transición y preservar obligaciones, acreedores, inventarios e historial. Caja cero en un período no autoriza liquidar ni borrar deudas.

### Comparación administrativa sin escritura

En `tools/economy-lab`, con Node 22.18 o posterior, ejecutar `node src/cli/policy-review.ts`. Devuelve JSON para comparar la base y once tensiones, dos semillas, 500 hogares y 180 días. El escenario fiscal compara dos regímenes desde el inicio, no un cambio retroactivo. Los territorios son sintéticos, no provincias calibradas. Se registran ingresos, abastecimiento, empleo, empresas, precios, caja y atrasos. Fallar ante deriva contable no demuestra que haya buen equilibrio. Comprobar que cada choque produjo el fenómeno esperado; una ausencia de quiebras o escasez no valida por sí sola el escenario. No hay activación, conexión a servicios ni edición de parámetros productivos. Quedan pendientes la calibración territorial, los modelos fiscales y presupuestarios completos y las transiciones empresariales persistentes.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:67abcf8a002bea03ecfa53c02c94902d086324f5aee2effbface9dfe7962106c -->

### Resultados de referencia del ensayo TEST_ONLY

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:16ae1a7de1f8415e1ff365affbcc3ce8b11d282d0a1fb9e82ac7433bbd55407e -->

En 180 días, las semillas 7 y 20261203 dieron 0 quiebras en la base y 23 y 24 en el escenario de capital bajo y salarios altos. El desempleo medio pasó de 10,56 % y 11,50 % a 43,42 % y 44,50 %, respectivamente. Las unidades de alimento no cubiertas subieron de 158 946 y 190 486 a 421 374 y 443 336. El máximo de cierres en una jornada fue 12 y 11, respectivamente. El ensayo exige al menos dos el mismo día en cada semilla, sin inferir simultaneidad al minuto. El JSON incluye la configuración efectiva y el desglose diario de cierres. La suma debe coincidir con el acumulado y cada día debe conciliar. El déficit dejó atrasos de 342 000 y 294 500 en unidades internas. La meta alta de inventario elevó la cobertura media con la primera semilla pero no con la segunda; no acredita sobreproducción sostenida. No extrapolar estas dos semillas a parámetros de juego.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ea64a61554e80a996fd732b9bf49001da13a8db0e818059494766cb610ce1a15 -->

ECON-106 modifica el comportamiento anterior del laboratorio: al cerrar no se da de baja automáticamente toda la mercancía como si fuera perecedera. Inventario e insumos permanecen inmovilizados, sin ventas ni producción. Se preservan saldos y atrasos. La regresión verifica seis jornadas con mercancías, insumos y una obligación pendiente. La comparación de los 24 resultados agregados de este experimento antes y después no mostró cambios. El laboratorio registra insolvencia y admite ensayar iliquidez, impago, suspensión, reestructuración y recuperación con día y motivo. Exportar y reimportar el historial TEST_ONLY sobre la misma empresa no transfiere mercancías, modifica deudas ni restaura puestos automáticamente. El ensayo manual no decide viabilidad, no escribe en OMEGA y no sustituye un respaldo. Quedan pendientes la política de reapertura, el comercio exterior y las mermas por caducidad.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

### Tabla de estado

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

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
