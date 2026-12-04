# 16 — Movimiento, transporte y logística entre ciudades

## 1. Movimiento dentro de la ciudad

El jugador aparece en una posición concreta del mapa 2D. Puede tocar un punto, una calle, una puerta o un edificio para caminar hasta allí mediante una ruta transitable; consultar el lugar y sus horarios; entrar si el edificio está abierto y cumple requisitos; visitar a un vecino con permiso; o interactuar con NPC/jugadores cercanos cuando la función esté habilitada.

Tocar un punto no teletransporta al personaje. El servidor valida posición inicial, ruta, velocidad, obstáculos, zona permitida y tiempo transcurrido. El cliente puede predecir animación para fluidez, pero la posición confirmada viene del servidor.

Los edificios tienen entradas, zonas interiores y servicios. No todos necesitan un interior individual detallado en la primera versión: se pueden usar interiores funcionales reutilizables mientras la fachada y el punto de entrada permanezcan en el mapa.

## 2. Medios de transporte

Catálogo gradual:
- **A pie:** gratuito, flexible, lento y con pequeño consumo de energía.
- **Guagua/autobús:** económico, con terminales, rutas, horarios, paradas y esperas; suele tardar más.
- **Carro propio:** rápido y flexible; necesita compra, combustible, mantenimiento, parqueo y reparación.
- **Particular/taxi:** más rápido o directo, pero más caro; paga un servicio de transporte simulado.
- **Transporte colectivo contratado:** variante futura para viajes o rutas especiales.
- **Tren, ferry y avión:** expansión futura según infraestructura y alcance geográfico.

Los vehículos tienen tipo, capacidad, velocidad, consumo, depósito, estado, desgaste, mantenimiento y propiedad/contrato. Los vehículos iniciales no deben ser todos idénticos: distintos modelos pueden tener coste, velocidad, capacidad y consumo diferentes, pero ningún modelo premium puede dar ingresos gratuitos.

## 3. Tiempo de viaje

La duración depende de distancia de ruta, velocidad media por modo, esperas, transbordos, estado de carretera, tráfico y eventos, paradas y condiciones del vehículo.

El mundo conserva el reloj global 1:1 aprobado. Para evitar viajes frustrantes, se calibrarán distancias jugables y velocidades con un benchmark; no se usarán duraciones reales de carretera de forma literal si convierten el juego en una espera excesiva. Mostrar antes de confirmar una estimación de duración, salida, llegada, coste y posibles incidencias.

Los viajes son tareas durables: sobreviven a desconexiones, reinicios y reconexiones. No se reinician ni duplican. Un viaje cancelado aplica reglas de devolución y costes publicadas.

## 4. Combustible y energía del jugador

Un viaje en carro propio consume combustible según distancia, consumo del vehículo, condiciones y ruta. El servidor calcula litros y coste. La gasolina se compra en puntos de abastecimiento locales, con stock y precios de juego. No se acepta que el cliente envíe el consumo final.

Cada modelo de carro muestra consumo, capacidad del tanque, distancia estimada restante, coste de repostar, mantenimiento y estado.

Conducir durante mucho tiempo puede producir fatiga moderada; caminar consume energía física en proporción al esfuerzo. Viajar como pasajero tiene un coste bajo. La fatiga no debe castigar todas las acciones ni crear un incentivo a pagar NEM.

## 5. Tarifas, acceso y presencia geográfica

Toda acción define una política de ubicación:
- **Cualquier lugar:** disponible desde cualquier sitio.
- **Ciudad requerida:** exige estar en la ciudad concreta.
- **Provincia requerida:** exige estar en la provincia indicada.
- **Institución requerida:** exige estar dentro de una institución o edificio.
- **Remoto permitido:** permite trabajo/gestión remota, quizá con límites o demora.
- **Viaje requerido:** exige completar un viaje validado.

Ejemplos:
- Cobrar una venta en el mostrador de un negocio requiere estar en el local o que exista un empleado autorizado que la procese.
- Gestionar una tienda desde otra provincia puede permitirse para tareas administrativas, pero no fingir presencia física ni retirar mercancía.
- Entregar mercancía, reparar un vehículo o cumplir un turno presencial requiere ubicación compatible.
- Un trabajo remoto debe declararse como remoto en la oferta; no se inventa presencia.
- El propietario no puede cobrar una nómina presencial si no ha cumplido condiciones laborales del contrato, salvo excepciones publicadas.

El servidor contrasta posición, ruta, horario, contrato y actor autorizado. La política se aplica también a llamadas API directas, no solo a la interfaz.

## 6. Comercio y distribución interprovincial

Los productos tienen lugar de origen, productor, lote, cantidad, coste base, caducidad si corresponde, estado, ubicación actual y trazabilidad. El precio local responde al coste de producción y materias primas; stock y demanda local; distancia a centros de producción; coste de transporte, combustible, carga y almacenamiento; tiempo de llegada, pérdidas, deterioro y riesgo logístico; impuestos/comisiones ficticios definidos por las reglas del juego.

La ciudad donde se produce un bien puede ofrecerlo a menor coste logístico. Otra provincia puede tener un precio mayor por escasez, transporte o demanda; la diferencia debe ser explicable, no una bonificación arbitraria.

Para evitar que el arbitraje se convierta en dinero fácil:
- El jugador debe comprar stock real, transportarlo y asumir coste/tiempo.
- Capacidad de vehículos y almacenes limitada.
- Registro de origen, lote, ruta y venta final.
- Límites anti-colusión, precios manipulados y stock duplicado.
- Oferta NPC y producción responden a capacidad real.
- Bienes perecederos pueden perder valor si la demora lo justifica.
- No permitir compras simultáneas de la misma unidad de stock.

## 7. Cadena productiva, almacenes y transporte de carga — fundación

La logística industrial y comercial es parte de la fundación. Conecta productores, fábricas, almacenes, mayoristas, comercios, puertos y consumidores mediante órdenes de carga y entrega persistentes.

Almacenes industriales, agrícolas, frigoríficos, mayoristas, minoristas, personales y portuarios tienen capacidad, zonas, costes, conservación y permisos. Vehículos de carga tienen capacidad, combustible/energía, velocidad, mantenimiento, personal, coste y ruta.

Una orden reserva mercancía, capacidad, vehículo, origen, destino y ventana de entrega. El despacho descuenta stock del origen; la recepción acredita destino una sola vez. Cancelaciones, pérdidas, deterioro, retrasos y entregas parciales tienen estados y movimientos explícitos. La mercancía no puede venderse, despacharse o reservarse dos veces.

El jugador puede ser transportista, dueño de flota, operador de almacén, distribuidor o proveedor. Costes logísticos afectan precios regionales; no se permite arbitraje sin coste, capacidad, tiempo o riesgo.

La red incluye puertos y terminales de carga para comercio exterior abstracto. Fábricas empiezan estatales en el escenario, con alquiler de líneas/capacidad, concesiones, cooperativas y adquisición gradual. Doc 56 contiene las reglas completas.

## 8. Pruebas de aceptación futuras

- Tocar destino inicia una ruta, nunca un teletransporte gratuito.
- Un viaje tiene duración y coste repetibles con la misma versión de reglas.
- Un jugador no cobra por una tarea que exige ubicación que no cumple.
- El combustible descontado coincide con la fórmula del servidor.
- La misma unidad de producto no puede venderse en dos provincias a la vez.
- La diferencia regional de precio puede reconstruirse desde producción, stock y logística.
- Un viaje continúa correctamente tras desconectar, reiniciar o cambiar de instancia.


## 9. Presentación de viajes y límite de espera

La experiencia de viaje debe mostrar antes de confirmar: origen y destino, provincias/municipios atravesados, terminales y paradas, línea de ruta y progreso, medio de transporte, hora de salida/llegada estimada, coste, combustible si aplica, transbordos, incidencias y promociones disponibles. La pantalla puede mostrar publicidad del servidor, avisos de servicio público o campañas pagadas claramente etiquetadas; los anuncios no alteran el precio del billete ni bloquean controles.

**Límite de experiencia:** ningún trayecto debe mantener al jugador esperando más de tres minutos reales. Si una ruta geográfica excedería ese límite, se comprime el tiempo de viaje del juego mediante una escala de viaje publicada y consistente; no se cambia el reloj global ni se teletransporta al personaje. El servidor mantiene el estado «en viaje» y valida ruta, progreso y llegada. La estimación mostrada es una duración de juego, no una promesa de tiempo real de carretera.

En trayectos que superen el umbral configurable, se ofrece un minijuego opcional sencillo de bloques/piezas o puzzle original. El minijuego corre en el cliente, puede cerrarse en cualquier momento y no genera CUP, inventario, experiencia laboral ni ventaja competitiva. El servidor sigue controlando el reloj del viaje y la llegada; jugar o cerrar el minijuego no adelanta el viaje.
