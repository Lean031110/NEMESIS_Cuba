# 04 — Economía, banca y Estado inteligente

## 1. Instituciones distintas

### Némesis Bank — banco comercial

Responsabilidades:
- Cuentas corrientes, ahorro, depósitos y extractos de jugadores/empresas.
- Transferencias, pagos, préstamos y conciliación.
- Evaluación de capacidad de pago usando únicamente datos internos de juego.
- Límites operativos, alertas de fraude y soporte de cuentas.

### Banco Central Némesis (BCN) — autoridad monetaria

Responsabilidades:
- Política monetaria, reservas, liquidez sistémica y reglas de emisión.
- Supervisión de Némesis Bank y compensación interbancaria.
- Tasa de referencia, reglas de cambio ficticio y estabilidad financiera.
- Circuit breakers y límites de riesgo agregados.

El BCN no atiende cuentas corrientes de jugadores ni sustituye a Némesis Bank.

### Tesorería del Estado

Entidad separada del banco:
- Recauda impuestos, tasas y multas confirmadas.
- Mantiene presupuesto anual y caja disponible.
- Paga salarios públicos, compras, transferencias y obras.
- Mantiene deuda, obligaciones y activos públicos.
- Publica informes del presupuesto y ejecución.

Un pago de impuesto mueve dinero de una cuenta del jugador a la cuenta de Tesorería mediante Némesis Bank. El Banco no “se queda” todos los impuestos ni la Tesorería crea dinero automáticamente.

## 2. Contabilidad obligatoria

Libro mayor de doble partida, append-only:
- Cada transacción tiene identificador único, fecha, autor/servicio, referencia, moneda, estado y clave de idempotencia.
- Cada asiento tiene como mínimo una línea débito y otra crédito.
- Por moneda, total débito = total crédito.
- Saldos visibles son proyecciones del libro, no campos editables libremente.
- Corregir un error con asiento reverso/compensatorio; nunca borrar el historial.
- Dinero se almacena como entero en unidades mínimas. Nada de float/double para cantidades monetarias.
- Conciliaciones automáticas detectan descuadres y bloquean la clase de operación afectada.
- Emisión y destrucción de moneda se contabilizan contra cuentas especiales de contrapartida y límites de política.

Invariantes: no transacciones duplicadas, no transferencias parciales, no saldo negativo salvo crédito explícito aprobado, no doble cobro de impuesto, no cobro retroactivo oculto.

## 3. Fuentes y sumideros

Fuentes legítimas:
- Nóminas respaldadas por producción/ventas o presupuesto.
- Venta de bienes y servicios.
- Contratos, recompensas y eventos con presupuesto definido.
- Intereses que correspondan a un instrumento y una obligación real del sistema.

Sumideros:
- Impuestos, alquileres, servicios, transporte y mantenimiento.
- Compras a NPC/proveedores y costes de producción.
- Comisiones, licencias, formación y trámites.
- Reparaciones, depreciación y costes de capital.

Cada fuente/sumidero debe tener propietario, regla, límite, frecuencia y cuenta contable. El dinero no aparece por un cron job sin contrapartida.

## 4. Estado algorítmico sin LLM

Nombre de sistema propuesto: **Núcleo de Gestión Estatal (NGE)**. No es un chatbot ni una mente consciente. Es un controlador económico compuesto por sensores, estimador, simulador de escenarios, motor de reglas, optimizador/controlador, ejecutor y auditor.

Técnicas a comparar: reglas deterministas, control de realimentación, optimización lineal/entera o heurística bajo restricciones y simulación multiagente. Elegir lo más simple que funcione. No introducir redes neuronales porque “suena a IA”.

## 5. Variables objetivo

Objetivos simultáneos, ponderados y con restricciones:
- Inflación y estabilidad de precios.
- Empleo y productividad.
- Acceso a bienes esenciales.
- Liquidez y capacidad de pago.
- Solvencia de Tesorería.
- Continuidad de servicios públicos.
- Equilibrio regional y movilidad.
- Concentración de mercado y riesgo sistémico.
- Satisfacción/retención sin manipulación psicológica.

No existe una única función objetivo perfecta. Documenta trade-offs y bandas; no optimices solo PIB o recaudación.

## 6. Restricciones de seguridad del NGE

- No puede editar código ni activar módulos sin aprobación de despliegue.
- No puede crear multas fuera de un catálogo y una infracción verificada.
- No puede alterar transacciones ya confirmadas.
- No puede cambiar tasas fuera de bandas y límites de variación definidos.
- No puede crear impuestos retroactivos.
- No puede dejar un servicio esencial sin financiación mínima sin registrar una crisis y escalar a revisión.
- No puede cambiar políticas con efecto inmediato a mitad de un periodo sin regla transitoria.
- Cada política tiene versión, fecha de vigencia, fórmula, objetivo, simulación previa, límite, explicación y condición de rollback.
- Toda acción excepcional requiere revisión del operador y registro.
- Operador humano puede pausar una política, pero no editar saldos sin auditoría.

## 7. ¿Puede un jugador hacerse más rico que el Estado?

No se debe prometer que el saldo bancario de la Tesorería siempre superará el dinero de cualquier jugador. Esa comparación confunde caja líquida con patrimonio total: el Estado también posee infraestructura, suelo, reservas, empresas y obligaciones. Un jugador puede tener más efectivo que la caja disponible de una institución sin que el Estado sea “más pobre” en términos patrimoniales.

Solución:
- Publicar patrimonio neto del sector público, caja, deuda, ingresos y gastos por separado.
- Controlar monopolios, concentración, riesgo sistémico y evasión con reglas generales y procesos de apelación.
- Evitar límites arbitrarios de riqueza y confiscaciones automáticas.
- Dar oportunidad de competir, no igualdad forzada de resultados.
- No conceder privilegios secretos a administradores o cuentas especiales.

## 8. Multas e impuestos

Cada impuesto declara hecho imponible, base, fórmula, tasa, periodo, exenciones, cuenta receptora, vigencia, notificación y apelación. Cada multa declara infracción, prueba, agente que la registra, fórmula/intervalo, fecha, vencimiento y proceso de impugnación.

La legislación cubana real es inspiración y fuente de investigación, pero el juego necesita reglas internas comprensibles y revisables. Nunca etiquetar una tasa ficticia como tasa legal cubana vigente.

## 9. Inversiones y mercado

Primera etapa: cuenta corriente y ahorro sin interés inicialmente. Intereses, préstamos, bonos y acciones solo después de contar con ledger, activos/obligaciones, provisiones, liquidez y simulación. El documento 37 define el orden bancario.

El motor de negociación especifica tipos de órdenes, prioridad precio-tiempo, spread, liquidez, límites, comisiones, suspensiones, mercado cerrado, circuit breakers, errores y reversos. Precio no equivale a valor garantizado; mostrar escenarios y riesgos. No copiar datos de bolsa real ni usar marcas reales sin licencia.

## 10. Pruebas económicas previas

Simular meses/años virtuales con población baja/media/alta; entrada y salida masiva; aumento de insumos, escasez y choques de transporte; concentración de riqueza, monopolios y evasión; quiebra de empleadores y bancos; pérdida de liquidez de Tesorería; tasas/impuestos/subsidios distintos; bots, arbitraje, duplicación y abuso de reembolsos.

No lanzar economía si los tests no muestran estabilidad bajo perturbaciones razonables y conciliación exacta.

## 11. Tres saldos: CUP libre, NEM y CUP-R (NC-026/NC-027)

La regla vigente está en docs/25_ECONOMY_NEM_CUPR_EXCHANGE_AND_MARKETS.md. CUP libre es la moneda económica; NEM es premium no transferible; CUP-R se origina en conversión unidireccional NEM→CUP-R en CADECA. No existe CUP→NEM, CUP-R→CUP libre, retiro ni transferencia P2P de NEM/CUP-R.

**Prevención de pay-to-win indirecto:** CUP-R solo se canjea por cosméticos, decoración, temas, emotes, coleccionables no comerciables y experiencias de audio/radio opcionales. Se excluyen transporte, comida esencial, energía, préstamos, intereses, ahorro, inventario, insumos, producción, licencias rentables, anuncios, votos y todo servicio que libere CUP que se habría tenido que gastar o que se convierta en ventaja. La tasa y catálogo son versionados, visibles y auditables.

Compra NEM y donaciones permanecen apagadas hasta aprobar jurisdicción, proveedor, banco, términos, edad, reembolsos y distribución. La solicitud manual se desarrolla en doc 33; no existe integración automática de Transfermóvil. Véanse docs 25, 33 y 41.

## 12. Recompensas sociales y empleo publicado por jugadores

Cualquier recompensa a creadores se paga en CUP desde un presupuesto de comunidad/marketing aprobado, con límites por periodo y detección de interacción inválida. No se paga por seguidor bruto ni por likes autogenerados. La promoción de negocios usa presupuestos CUP del negocio; nunca NEM. Las ofertas de empleo de jugadores requieren negocio activo, plaza, requisitos y nómina respaldada.

Ver 17_SOCIAL_NETWORK_TEXTUAL_CREATOR_ECONOMY.md y 19_ADMIN_SECURITY_ANTICHEAT_ANALYTICS.md.

## 13. Política monetaria simplificada y economía nacional — NC-088

Se mantiene la separación Némesis Bank / BCN / Tesorería, pero la política monetaria se simplifica para el juego. La disponibilidad CUP no depende de una bóveda física inicial ni de un stock limitado de billetes; tampoco se exige una cantidad fija de oro por CUP. El oro puede ser un activo/reserva narrativa, no patrón oro obligatorio.

La liquidez se modela mediante libros, cuentas, contrapartidas, reglas de emisión, crédito, activos, obligaciones y riesgos. Emisión, financiación, subsidios, compras y pagos institucionales tienen motivo, regla versionada, autorización y auditoría. Un préstamo puede crear un activo por cobrar y depósito para el prestatario en una operación atómica. El riesgo de cartera y la exposición limitan crédito, no una bóveda imaginaria.

Un pago respaldado por saldo válido no falla porque se agotó el efectivo físico ficticio. La Tesorería mantiene presupuesto y puede utilizar mecanismos de financiación explícitos y registrados; la contratación pública sigue limitada por convocatoria, necesidad, cantidad y presupuesto.

El Estado algorítmico utiliza controladores deterministas y acotados, no un modelo académico de política monetaria. Doc 56 fija el modelo nacional; doc 44 conserva los parámetros pendientes.
