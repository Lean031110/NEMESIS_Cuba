# 04 — Economía, banca y Estado inteligente

## 1. Instituciones distintas y estructura territorial

### Gobierno Central y gobiernos subnacionales

Existe un solo **Gobierno Central** para todo el país. Cada una de las 15 provincias tiene un gobierno autónomo dentro de competencias delegadas por el marco nacional. Isla de la Juventud, por ser municipio especial, tiene una administración territorial equivalente, no un gobierno provincial.

El Gobierno Central dicta reglas comunes, aprueba el presupuesto nacional, coordina proyectos interprovinciales y recibe rendición de cuentas. Los gobiernos provinciales administran su presupuesto y políticas locales autorizadas. Ninguna autoridad provincial puede crear moneda, editar saldos ni comprometer el presupuesto de otro territorio.

El método de selección de presidentes/gobernadores y de la autoridad nacional queda pendiente de una decisión específica; la existencia de las instituciones es obligatoria.

### Némesis Bank — red de bancos comerciales territoriales

Némesis Bank es la red comercial nacional, no un balance bancario único. Comprende:
- 15 bancos provinciales, uno por provincia.
- Una institución bancaria territorial equivalente para Isla de la Juventud.

Cada institución mantiene cuentas, depósitos, préstamos, liquidez, capital, resultados, riesgos, estadísticas y **libro contable propio**. Las sucursales municipales pertenecen al banco de su jurisdicción y no crean balances independientes por defecto.

### Banco Central Némesis (BCN) — autoridad monetaria única

Existe un único BCN para todo el país. Le corresponden:
- Política monetaria nacional, emisión autorizada y límites.
- Supervisión de los 16 bancos territoriales.
- Reservas, liquidez y reglas prudenciales.
- Compensación, liquidación y conciliación interbancaria.
- Estadísticas del sistema financiero y medidas de riesgo sistémico.

El BCN no mantiene las cuentas corrientes ordinarias de los jugadores ni sustituye a los bancos territoriales.

### Tesorería Nacional y tesorerías subnacionales

Existe una Tesorería Nacional, 15 tesorerías provinciales y una tesorería territorial equivalente para Isla de la Juventud.

Cada tesorería posee presupuesto, cuentas de sistema, libro fiscal, ingresos, gastos, obligaciones, deuda y estadísticas propios. La Tesorería no es un banco: no administra depósitos comerciales ni puede alterar los libros de Némesis Bank.

Un impuesto se abona a la tesorería competente mediante una operación bancaria contabilizada. Una transferencia nacional a una provincia debe tener asignación presupuestaria, autorización, evento y auditoría; nunca es una edición directa de saldo.

### Moneda y balances regionales

CUP es una sola moneda nacional. Los 16 bancos usan la misma unidad de cuenta, pero mantienen balances, libros, reservas, depósitos, carteras y riesgos separados. NEM y CUP-R conservan sus libros y restricciones independientes según docs/25 y 41.

La estructura detallada de instituciones, libros, ámbitos territoriales y reglas está en `docs/architecture/63_PROVINCIAL_GOVERNANCE_BANKING_AND_ECONOMY.md` (NC-098).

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

Cada transacción pertenece a un libro (`ledger_book_id`) y a una institución (`institution_id`) con ámbito nacional, provincial o territorial. Cada libro concilia por separado y por moneda. Los consolidados nacionales se construyen desde esos libros sin borrar su separación. Las operaciones entre bancos usan un flujo de compensación/liquidación del BCN; no escriben directamente en el libro de otro banco. Los presupuestos de tesorería también se mantienen separados de los balances bancarios.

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
- Cada política local identifica `territory_id`, versión y ámbito. Una regla provincial solo cambia ese territorio; el marco nacional establece límites y prevalece cuando existe conflicto.
- Los cambios que afecten a más de una provincia requieren una política nacional o un acuerdo/operación explícita, con impacto y liquidación documentados.
- Los indicadores provinciales se agregan a estadísticas nacionales sin exponer PII ni confundir depósitos de bancos con caja de tesorerías.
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
