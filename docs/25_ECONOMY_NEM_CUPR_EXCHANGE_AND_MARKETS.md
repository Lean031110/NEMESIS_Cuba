# 25 — CUP, NEM, CUP-R, CADECA y mercados

**Estado:** propuesta de rediseño; reemplaza la regla de no conversión de NC-016.

## 1. Tres saldos
| Saldo | Origen | Uso | Transferencia/retiro |
|---|---|---|---|
| CUP libre | trabajo, producción, contratos y recompensas | economía general | P2P limitado; nunca retiro |
| NEM | compra real aprobada | catálogo premium y conversión | no P2P ni retiro |
| CUP-R | conversión NEM en CADECA | catálogo restringido | no P2P ni retiro |

Todos son saldos ficticios internos. La compra NEM es una transacción real independiente, sujeta a elegibilidad de proveedor, territorios, edad, impuestos, reembolsos y distribución.

## 2. CUP-R
Saldo denominado en CUP, pero restringido por categoría. Para impedir pay-to-win indirecto, el catálogo inicial se limita a cosméticos, decoración, temas, marcos, emotes, coleccionables no comerciables y experiencias opcionales de audio/radio. Se excluyen transporte, comida esencial, energía, trámites necesarios, ahorro, préstamos, impuestos, apuestas, capital empresarial, inventario, alquileres, publicidad y cualquier servicio que sustituya un gasto CUP o libere CUP para competir. Lista pública, versionada y auditada. La activación de una categoría nueva requiere simulación que pruebe que no genera ventaja económica directa o indirecta.

## 3. Tasa NEM→CUP-R
Fórmula visible: CUP-R recibido = NEM convertidos × tasa vigente − spread/fee publicado. No representa tipo de cambio de CUP cubano ni valor fuera del juego.

Automática: cesta fija de bienes NPC, índice de poder adquisitivo CUP, promedio móvil de 7 días, banda de variación, límites por cuenta/periodo, spread visible y revisión de reservas/consumo CUP-R. El saldo total de CUP no puede ser la única variable.

Manual: dos aprobadores, motivo, vigencia, aviso y auditoría. Sin retroactividad. CADECA de todas las ciudades consulta servicio central para evitar arbitraje local. Cotización con TTL, idempotencia y asiento contable atómico.

## 4. Compra NEM
Orden pendiente → proveedor → webhook firmado → verificación de firma/importe/moneda/cuenta/estado/no-replay → acreditación única → recibo. Reembolso/chargeback produce asiento compensatorio, nunca edición directa. Función apagada hasta aprobación legal/proveedor/canal. No ocultar ubicación o beneficiario real.

## 5. Premium y balance
NEM puede comprar ropa, accesorios, peinados, gestos, stickers, temas, prestigio visual, interiores y fachadas puramente estéticas, vehículos de exhibición sin rendimiento y derechos opcionales de radio licenciada. Casas y carros premium no generan renta, producción, carga, velocidad sustancial, probabilidades ni acceso exclusivo a recursos. No se venden buffs funcionales que recuperen energía, ahorren CUP, aceleren procesos o modifiquen servicios. Solo cambios visuales o experiencias opcionales que no sustituyan gastos necesarios. Un buff que altere energía, salud, salario, producción, velocidad laboral o combate sería ventaja pagada y requiere aprobación aparte; recomendación: excluirlo.

## 6. CADECA
Servicio físico del mundo conectado a cotizador nacional: tasa, spread, límites, categorías permitidas, conversor, confirmación, recibos, historial y estado. No es banco real ni caja de efectivo.

## 7. Mercado nacional
- Clasificados tipo Revolico: anuncios estructurados de venta/alquiler; no mueve saldos.
- Mercado P2P: listing único, stock reservado, escrow CUP, entrega, disputa y reputación.
- Compra estatal/NPC: presupuesto, necesidad, calidad, almacén y precio de referencia finitos.
- Alquiler: contrato, activo, periodo, tarifa, depósito, condiciones, daños, mantenimiento, cancelación y devolución.

Publicación social enlaza listing único, no crea una segunda oferta. Sin fotos de usuario en la fase textual inicial.

## 8. Negocios y cadenas
Regla ficticia de progresión: TCP inicia con máximo 3 locales/negocios activos. Para ampliar, exige contabilidad estable, impuestos, capital, empleados, reputación, plan y formación, y conversión a MiPyME ficticia. Actividades técnicas requieren título o responsable cualificado. No representa automáticamente legislación cubana real. Cadenas son matrices con sucursales, inventario, plantilla, gerente y resultados locales/consolidados. Oferta por ciudad/provincia depende de demanda, infraestructura y recursos.

## 9. Trading futuro
Nombre provisional para unidad de cuenta de inversión: **NÉX (Nexo de Inversión)**. Alternativa NVC (Némesis Valor). Ficticia, no cripto, no convertible a NEM/CUP-R ni dinero real, sin retiro. Mercado simulado de acciones/bonos solo después de ledger, tesorería y antifraude.

## 10. Métricas
Ledger de doble partida; emisión/destrucción por motivo; concentración de riqueza; velocidad; índice de precios; stock; diferencia regional; volumen CUP-R por categoría; fraude/reversos/disputas. La IA propone política versionada; un servicio transaccional ejecuta con límites y asientos.

## 11. Precedencia y mercados formales/informales

La economía de tres saldos de este documento es canónica. Documento 15 queda como historial cuando contradiga la conversión NEM→CUP-R.

Revolico es exclusivamente el mercado de clasificados informales de jugadores: publicación y negociación a precio del vendedor, con stock real, reserva, escrow, entrega y disputa. El Mercado Estatal es una app distinta: la administración virtual publica convocatorias con precio fijo, cantidad máxima, condiciones de calidad, lugar de entrega y presupuesto. El Estado solo compra lo presupuestado y necesario.

Las cadenas productivas conectan jugadores y empresas en cada etapa: productores, proveedores, transportistas, almacenes, transformadores, comercios y consumidores. Los servicios estatales (electricidad, infraestructura, bancos, terminales, permisos y compra pública) afectan a toda la cadena, pero no eliminan la actividad privada ni garantizan compras infinitas. Proveedores NPC y reservas de emergencia reducen el riesgo de bloqueo si un jugador se desconecta. Véase documento 31.

Toda transmisión exitosa de vivienda incorpora el impuesto de propiedad definido en documento 30. Bodega y remesas tienen calendarios y límites en documento 31.


## 12. Catálogo CUP-R endurecido contra pay-to-win indirecto

El documento 41 añade el principio de sustitución económica: un objeto no es seguro solo porque no se venda por CUP. Si NEM/CUP-R paga transporte, comida, electricidad, trámites o cualquier servicio que otro jugador debe pagar en CUP, libera CUP para adquirir ventaja en el mercado. Esa categoría se considera ventaja indirecta y queda excluida. CUP-R solo paga categorías cosméticas/no comerciables y entretenimiento opcional (por ejemplo, radio). Una revisión económica comparará jugadores free/premium antes de aceptar una categoría nueva.

## 13. Liquidez CUP y economía nacional — NC-088

CUP libre es la moneda principal ficticia. Su disponibilidad no depende de una caja física con billetes iniciales ni de patrón oro obligatorio. El oro puede existir como activo/reserva narrativa, no como convertibilidad fija.

Esto no permite dinero sin control: emisión institucional, gasto, crédito, compra pública, remesas y recompensas usan cuentas explícitas, contrapartidas, reglas versionadas, límites cuando corresponda y auditoría. Un préstamo puede crear un depósito acreditado registrando en la misma operación el activo por cobrar del banco. El crédito se limita por solvencia y exposición, no por una bóveda finita de billetes.

Mercados y circuitos premium se integran en doc 56. NEM/CUP-R mantienen las restricciones de NC-055 y docs 41; no pagan bienes productivos, inventario, transporte, alimentos esenciales, insumos, licencias rentables ni ventajas competitivas directas o indirectas.
