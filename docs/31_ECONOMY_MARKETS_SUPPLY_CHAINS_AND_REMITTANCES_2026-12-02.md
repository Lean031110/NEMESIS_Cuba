# 31 — Mercados, cadenas de suministro, impuestos, bodega y remesas

**Estado:** especificación del diseño económico. Los precios, porcentajes e importes son parámetros pendientes de simulación.

## 1. Tres circuitos monetarios

- **CUP libre:** moneda de juego para salarios, ventas, alquileres, consumo, transporte, servicios e impuestos.
- **NEM:** moneda premium separada. Se adquiere con pago real solo cuando exista una ruta legal y admitida por proveedor/plataforma.
- **CUP-R:** saldo restringido creado únicamente por conversión NEM→CUP-R en CADECA. No se transfiere, retira ni convierte a CUP libre. Solo compra categorías publicadas y autorizadas.

Los tres saldos tienen libros separados, unidades enteras, recibos e idempotencia. El documento 25 es la fuente económica vigente; el documento 15 queda como antecedente histórico en lo relativo a la antigua prohibición de conversión.

## 2. Revolico: clasificados informales de jugadores

Revolico es una plataforma de anuncios y clasificados creada por los jugadores. Un usuario publica lo que desea vender o alquilar dentro de las categorías permitidas: muebles, ropa, alimentos, materias primas, vehículos, artículos usados, servicios, alquileres y otros productos ficticios.

Un anuncio contiene título, descripción, categoría, cantidad, precio solicitado, ciudad, ubicación general de entrega, estado, vigencia y condiciones. El comprador puede contactar con acciones predefinidas, hacer una oferta y abrir una transacción protegida. Los anuncios no crean inventario: al venderse, el stock se reserva y descuenta en el ledger de inventario.

El mercado informal es entre jugadores, con precios de oferta/demanda y negociación. Para operaciones internas se recomienda escrow CUP, recibo, evidencia de entrega, disputa y devolución reglada. No se permiten datos personales externos, artículos NEM revendibles, bienes reales ni contenido ilegal.

## 3. Mercado formal: venta al Estado

Es una app y circuito separado de Revolico. El Estado virtual publica productos que necesita, categorías elegibles, especificaciones, precio fijo por unidad, cantidades máximas, calidad, centro de entrega, presupuesto y fecha de cierre.

El jugador ofrece existencias reales. El Estado verifica calidad y cantidad, acepta o rechaza según condiciones publicadas y paga desde una cuenta de compras públicas con presupuesto disponible. No se trata de un mercado P2P ni de un precio negociado libremente: el precio estatal es fijo durante la convocatoria. El Estado puede suspender compras si se agota presupuesto o necesidad. El jugador siempre ve el precio y los requisitos antes de transportar o entregar.

La compra estatal es un sumidero/uso de presupuesto y una fuente de ingreso para el vendedor, no una fábrica de CUP ilimitado. El Estado no compra infinitamente toda producción.

## 4. Diferencia entre mercados

| Elemento | Revolico | Mercado Estatal |
|---|---|---|
| Contraparte | Otro jugador | Estado virtual |
| Precio | Publicado/negociado por el vendedor | Fijo y publicado por el Estado |
| Cantidad | Según stock del vendedor | Según cupo y presupuesto |
| Pago | Escrow P2P CUP | Presupuesto de compras públicas |
| Entrega | Según trato y ubicación | Punto/centro oficial |
| Riesgo | Fraude, no entrega, disputa | Inspección, cupo, rechazo justificado |
| Función | Mercado informal de clasificados | Canal formal de venta al Estado |

## 5. Cadena económica entre jugadores

Los negocios no deben operar aislados. Una cadena ejemplo:

Productor agrícola → proveedor de materias primas → transportista → almacén mayorista → restaurante → cliente final → banco → Tesorería mediante impuestos y tarifas.

Otra cadena:

Fabricante de muebles → proveedor de madera → carpintero → transporte → tienda → hogar → mantenimiento/reparación.

Cada etapa necesita insumos, trabajadores, local, inventario, electricidad, transporte, cobros, permisos y servicios. El jugador puede ganar dinero aportando valor en cualquier eslabón. El Estado está presente al final y alrededor de la cadena: infraestructura, electricidad, permisos ficticios, banco, terminales, compras públicas, reservas estratégicas, impuestos y servicios. No puede comprar toda la producción ni resolver automáticamente cualquier fallo privado.

La dependencia es económica, no un bloqueo artificial: deben existir proveedores alternativos, NPC de respaldo y existencias de emergencia para que una ciudad no se detenga si un único jugador se desconecta.

## 6. Impuestos

Todo impuesto tiene: base imponible, sujeto, evento que lo activa, tasa versionada, exención/umbral, cuenta de destino, periodo, fecha de vigencia, explicación, recibo y vía de reclamación. El Estado recauda y gasta con presupuesto separado de Némesis Bank.

Los impuestos de compraventa de propiedades se cobran al cerrar la transmisión (documento 30). Los negocios pagan los tributos configurados para su actividad; nóminas, permisos, alquileres y ventas pueden tener obligaciones cuando el diseño lo justifique. No se copiarán porcentajes de la legislación real cubana sin revisión oficial y profesional. Las tasas del juego no son asesoría fiscal.

## 7. Bodega y mandados semanales

Cada hogar elegible recibe un derecho de compra semanal en la Bodega. La entrega ocurre cada siete días de juego por calendario UTC/local del mundo y se puede recoger en la bodega asignada. El paquete incluye una lista y cantidad definida por tamaño del hogar y disponibilidad: alimentos básicos y productos domésticos seleccionados.

El paquete no se duplica al cambiar de ciudad, reconectar, cambiar de personaje o abrir varias sesiones. Se registra household_id, period_id, cantidades, precio, fecha de disponibilidad y recogida. El pago, si lo hay, se descuenta una sola vez. Al recogerlo, los productos entran al inventario doméstico y se pueden consumir desde casa sin comprar comida en un restaurante.

La Bodega puede tener inventario adicional para compra normal. El mandado semanal es limitado y no reemplaza por completo restaurantes ni negocios de alimentos.

## 8. Remesa virtual cada tres horas

El ciclo de remesa se programa cada tres horas reales de forma durable. Todos los personajes válidos con cuenta activa reciben un aviso en el teléfono y pueden recoger el sobre en la Oficina de Correos durante los treinta minutos siguientes a la hora oficial de emisión del ciclo.

Reglas:
- Un sobre máximo por jugador y ciclo; no se acumulan sobres.
- La caducidad es absoluta: expires_at = issued_at + 30 minutos, aunque el jugador esté desconectado o no abra la notificación. Al reconectar no se reinicia el temporizador ni se entrega una remesa vencida.
- Si la ventana expira, el sobre se pierde y el jugador espera al siguiente ciclo. No se acumulan sobres anteriores.
- La cantidad se configura por política de economía, con límites y presupuesto por ciclo.
- La remesa se contabiliza contra una cuenta de flujo externo/remesas simuladas y su correspondiente fuente de fondos. Es un flujo ficticio de personaje con familia en el exterior, nunca una operación real. Nunca se acredita saldo sin asiento.
- La elegibilidad, los límites por periodo y el impacto sobre la oferta monetaria deben mostrarse en el balance del mundo.
- No se requiere comprar NEM ni pagar nada para recibirla.

El importe no se fija en este documento. Antes de activar la frecuencia nacional se simulará la oferta monetaria con distintos tamaños de población para evitar inflación por emisión periódica.

## 9. Fuentes y sumideros para equilibrio

Fuentes CUP: nóminas con presupuesto/ingresos, venta de bienes, contratos, remesas simuladas, recompensas presupuestadas y pagos de NPC respaldados por cuentas. Sumideros: consumo, alquiler, electricidad, transporte, combustible, mantenimiento, impuestos, comisiones y compras de servicios.

Cada mecánica nueva debe indicar de qué cuenta sale el dinero y a qué cuenta llega. Se prohíbe crear saldo con una simple animación de «recompensa».

## 10. Pruebas de aceptación

- Revolico no vende unidades inexistentes ni duplica stock.
- La venta estatal utiliza el precio fijo de la convocatoria.
- La compra estatal se detiene al agotar cupo o presupuesto.
- Una cadena permite rastrear cada lote desde origen hasta cliente.
- Cada venta inmobiliaria recauda el impuesto una vez.
- La bodega entrega un solo paquete por hogar y periodo.
- Las remesas no se apilan y tienen vencimiento reproducible.
- La oferta CUP puede reconstruirse por fuente, sumidero y cuenta.


## 11. Contexto narrativo de remesas

La remesa periódica representa una ayuda ficticia de un familiar/personaje de la historia que vive fuera del país del juego. No se solicita ni almacena información de familiares reales ni se conecta con una remesa real. La ficha de personaje puede mostrar una relación narrativa genérica, igual para todos los jugadores elegibles, y no debe dar ventajas por provincia, origen, apellido ni perfil real. El importe es una fuente controlada del modelo económico, con límites por periodo y cuenta de origen simulada. El ciclo de tres horas es un evento de ambientación/recogida, no un sustituto de empleo ni ingreso dominante.

## 12. Producción nacional, almacenes y comercio exterior — NC-082/085

Las secciones anteriores sobre Revolico, Mercado Estatal, impuestos, bodega y remesas permanecen vigentes, con parámetros sujetos al doc 44. Se amplía el alcance para que base industrial, almacenamiento y sector exterior formen parte del núcleo del mundo.

- Inventario inicial finito y versionado por producto, región, empresa y almacén.
- Fábricas y principales plantas industriales de fabricación estatales al inicio; arrendamiento de instalaciones/líneas/capacidad, concesiones, cooperativas, asociaciones y adquisición progresiva.
- Recetas con insumos, mano de obra, capacidad, energía y mantenimiento; lotes trazables.
- Almacenes industriales, agrícolas, frigoríficos, mayoristas, comerciales, personales y portuarios.
- Transporte de carga enlaza origen, almacén, comercio y consumidor. Transferencias/entregas idempotentes.
- Mercados diferenciados y precios por oferta, demanda, cobertura, coste, calidad y logística; precios administrados por política publicada.
- Comercio exterior abstracto con proveedores/compradores, contratos, divisas, puertos, costes, plazos, importaciones y exportaciones.

Doc 56 especifica economía nacional y aceptación. La existencia de Revolico y Mercado Estatal no significa que exista la cadena productiva completa.
