# 15 — Monedas, premium y juegos de azar: referencia histórica y reglas vigentes

**Estado:** este documento conserva contexto histórico. Para las reglas actuales prevalecen docs/25, docs/economy/41, docs/operations/33 y DECISION_LOG.

## Regla vigente

- **CUP libre:** moneda económica principal ficticia, obtenida mediante trabajo, producción, ventas y pagos presupuestados.
- **NEM:** moneda premium separada, comprada con dinero real solo después de superar los gates legales, territoriales, de proveedor y distribución. No se transfiere, no se retira y no es activo financiero.
- **CUP-R:** saldo restringido por conversión unidireccional NEM→CUP-R en CADECA. No se transfiere, retira ni convierte a CUP libre.

La política estricta de no pay-to-win limita CUP-R y NEM a cosméticos, decoración, perfil, emotes, coleccionables no comerciables y experiencias opcionales de audio/radio. No pueden pagar transporte, comida esencial, energía, préstamos, ahorro, insumos, inventario, licencias productivas, publicidad, votos, seguidores ni servicios que liberen CUP para competir. Los catálogos son visibles y versionados.

## Libros y contabilidad

CUP libre, NEM y CUP-R usan libros separados y conciliables. Toda acreditación/reverso usa asiento, fuente, referencia, idempotencia y auditoría. Nunca se modifica un saldo directamente. NEM solo se acredita tras verificación autorizada del pago real. El flujo manual de solicitudes está descrito en doc 33; no hay integración automática de Transfermóvil.

## Tienda y reembolsos

Cada artículo muestra precio real, cantidad, duración, alcance, restricciones, política de devolución y si es temporal/permanente. No cajas de botín pagadas, probabilidades opacas, compras accidentales ni presión con temporizadores falsos. Los objetos premium no se pueden revender ni transferir.

## Juegos de azar

Casino y lotería con apuestas permanecen desactivados hasta completar revisión legal, clasificación por edad y políticas de distribución. Nunca usan NEM/CUP-R ni premios de valor real. El dominó casual sin apuestas tiene prioridad.

## Historial de decisiones

NC-016 (documentación inicial de CUP/NEM sin conversión) quedó supersedida por NC-026/NC-027. NC-026 estableció tres saldos y conversión unidireccional NEM→CUP-R. Esta nueva auditoría añade la restricción para impedir pay-to-win indirecto. Ver docs/25 y docs/economy/41.

**No activar pagos, casino ni tienda real por el hecho de que exista una especificación.**
