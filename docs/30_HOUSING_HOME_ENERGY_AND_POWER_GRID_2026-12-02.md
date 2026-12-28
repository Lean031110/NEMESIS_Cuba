# 30 — Vivienda, hogar, energía y sistema electroenergético

**Estado:** diseño de simulación. La red eléctrica del juego será ficticia y equilibrada; no mostrará el estado real de la red cubana.

## 1. Viviendas visibles sin duplicar ciudades

### Decisión de diseño recomendada: fachadas compartidas e interiores instanciados

El mapa exterior es una única ciudad compartida. Las fachadas, calles, edificios y bloques de apartamentos se dibujan una sola vez para todos. Un edificio residencial contiene un conjunto finito de unidades identificadas por property_id y unit_id: apartamentos, habitaciones o locales.

El jugador compra o alquila una unidad ya existente. Al entrar por la puerta, el servidor le asigna el interior privado correcto. Ese interior es una instancia ligera separada del mapa compartido. Los invitados acceden solo con permiso del dueño o residente. La decoración se guarda como datos de objetos colocados en puntos permitidos; no crea una nueva fachada en la ciudad.

La propiedad de un jugador puede reconocerse exteriormente mediante detalles pequeños compartidos por todos: placa de puerta, buzón, luz de ventana, cortinas o distintivo. No se clona una casa completa para cada cuenta. Las viviendas unifamiliares son parcelas predefinidas y limitadas; su fachada también ocupa una sola posición del mapa.

### Por qué es la mejor opción

- No aumenta el tamaño del mapa por cada nuevo jugador.
- Evita que miles de casas tapen calles y servicios.
- Conserva la sensación de una ciudad común.
- Permite interiores privados y decoración personal.
- Hace posible vender/alquilar unidades existentes sin modificar el mapa global.
- Limita la cantidad de escenas activas y reduce memoria del cliente.

## 2. Vivienda inicial y progresión

Al comenzar, cada personaje puede solicitar una habitación o apartamento básico en una vivienda del Estado con alquiler módico configurado por ciudad. Siempre habrá una reserva suficiente para nuevos jugadores. El alquiler se paga en CUP ficticio por periodo, con condiciones visibles; no debe generar deuda irreversible por desconexión.

Las unidades públicas tienen inventario, capacidad, estado, ocupantes, contrato, tarifa, mantenimiento y fecha de renovación. El jugador no puede subarrendar sin permiso contractual.

Más adelante puede pasar a un estudio, apartamento mayor, casa familiar o vivienda de categoría superior. La mejora depende de ingresos, ubicación, disponibilidad, mantenimiento y necesidades del hogar, no de pagar NEM.

## 3. Compra, venta e impuesto de transmisión

Toda compraventa privada se liquida mediante escrow: se reserva el pago, se verifica la propiedad y se ejecuta el cambio de titularidad en una única transacción. En el cierre se calcula el impuesto de transmisión de propiedad y se ingresa en la Tesorería del juego.

El resumen previo muestra precio, tasa aplicable, base imponible, quién paga, impuesto exacto, comisiones y cantidad neta que recibe cada parte. La regla por defecto propuesta es que el comprador asuma el impuesto, con posibilidad de que el contrato pacte un reparto permitido por las reglas. La operación no se completa si no puede pagar el impuesto. Una venta fallida o cancelada no recauda el impuesto de transferencia.

La tasa será un parámetro de política versionado, no una cifra fija inventada en este documento. El cambio se aplica a transacciones posteriores a la fecha de vigencia, nunca retroactivamente. Se conserva historial de precio y valoración para limitar fraude entre cuentas.

## 4. Sistema eléctrico simulado

La red se modela en capas:

1. **Generación:** centrales térmicas, renovables y generación distribuida ficticias con disponibilidad, combustible/insumos, mantenimiento y capacidad.
2. **Red regional:** corredores y nodos que conectan generación con regiones.
3. **Subestaciones:** reducen/distribuyen energía hacia ciudades y circuitos.
4. **Circuitos de barrio:** grupos de edificios con demanda, prioridad y horario de servicio.
5. **Medidor de vivienda/negocio:** registra consumo en unidades de energía de juego (kWh simulados).
6. **Equipos domésticos:** luces, refrigerador, ventilador, aire acondicionado, cocina, televisor, bombas y cargadores, cada uno con potencia, consumo, horario y prioridad.

No se simula el flujo eléctrico físico a nivel de ingeniería. Se usa una simulación de capacidad, demanda, reserva y distribución que conserva causalidad y resultados explicables.

## 5. Apagones y prioridades

Los apagones pueden surgir de déficit de generación, averías, mantenimiento o eventos de clima. El administrador del mundo también puede crear una incidencia con duración, zona y causa registradas.

El despachador compara capacidad disponible con demanda, reserva y cargas prioritarias. Los servicios críticos —hospitales, bombeo de agua, comunicaciones esenciales y seguridad— tienen prioridad o respaldo específico. El resto puede recibir rotaciones por circuito. No todas las ciudades deben tener idéntico calendario: se distinguen demanda, capacidad y configuración.

Cada aviso muestra barrio afectado, inicio, previsión, circuito, causa conocida y última actualización. Si no hay dato fiable, se marca «estimación del juego». Un fallo imprevisto puede durar más o menos que la previsión; debe explicarse.

## 6. Gestión de energía doméstica

La app Energía del Hogar muestra:

- consumo actual y acumulado del periodo;
- factura estimada y factura cerrada;
- equipos conectados y su potencia;
- consumo por electrodoméstico;
- horario y prioridad de cada equipo;
- batería, carga, paneles solares y reserva;
- próxima ventana de servicio si está programada;
- historial de apagones y consumo.

El jugador puede apagar equipos, crear horarios y elegir perfiles: ahorro, normal, confort o emergencia. Se recomienda apagar primero equipos no esenciales y proteger batería para luz, refrigerador y carga básica. Los equipos continúan según las preferencias configuradas incluso cuando el personaje está desconectado, pero el perfil de ausencia reduce consumo para evitar castigos desproporcionados.

## 7. Paneles solares y baterías

Los sistemas solares incluyen paneles con capacidad, orientación abstracta y producción variable por hora/clima, controlador y batería. Las estaciones portátiles de energía tienen capacidad, potencia máxima, carga y desgaste. «EcoFlow» puede servir como referencia coloquial de la categoría, pero el juego utilizará marcas ficticias o genéricas, sin insinuar patrocinio.

Los sistemas se adquieren con CUP mediante progresión, proveedores y mercado; NEM no concede inmunidad frente a apagones ni ventaja económica. El jugador decide qué circuitos del hogar respalda y qué equipos tienen prioridad. El sistema solar no crea energía infinita: hay capacidad, batería, mantenimiento y límite de descarga.

## 8. Factura eléctrica

La factura suma consumo de red por periodo, tarifa por tramos, alquiler de equipos si aplica y ajustes publicados. El pago se realiza desde Némesis Bank; el importe pasa a la cuenta de servicio/Tesorería definida y queda en doble partida. Las tarifas son parámetros de equilibrio del juego y no se presentan como tarifa oficial de Cuba.

El jugador ve el cálculo antes de cerrar el periodo. Si no paga, se aplican avisos y medidas graduales; no se corta inmediatamente un servicio crítico ni se crea una deuda infinita. Puede solicitar plan de pago o revisar un medidor incorrecto.

## 9. Efecto del apagón en la vida

Sin respaldo, una interrupción prolongada puede reducir el confort y el ánimo gradualmente, impedir el uso de ciertos equipos, afectar conservación de alimentos después de un umbral y limitar actividades del hogar. No causa muerte, pérdida de casa ni sanción automática. Tener batería o energía solar reduce esos efectos dentro de la capacidad disponible.

Los negocios consumen energía según equipo y producción. Un corte puede retrasar producción, refrigeración o servicios, pero no destruye automáticamente mercancía ni salarios ya devengados.

## 10. Descanso y recuperación de energía

- **Dormir en la cama:** recuperar la barra al 100%, máximo tres sesiones completas por día de juego. Cada sesión requiere un periodo de descanso y no puede activarse en medio de una acción bloqueada. La duración real y el enfriamiento se calibran en pruebas; no se acelera el reloj mundial.
- **Siesta corta:** acción de 30 segundos reales según NC-102. El reloj mundial, NPC, calendario y necesidades continúan avanzando; la siesta no pausa ni compensa el tiempo del personaje. La recuperación es parcial, se aplica una sola vez al completar y no supera 100%. La cifra de 50 puntos y la curva decreciente que aparecen en borradores anteriores son valores provisionales, no parámetros productivos; la cantidad, el enfriamiento y la curva se leen del registro 44 y permanecen bloqueados mientras no estén aprobados.
- **Sofá:** descanso breve ilimitado, con recuperación pequeña y progresiva durante el tiempo de reposo. No puede explotarse con clics; la energía se acredita por tiempo efectivo sentado, hasta el máximo.
- **Café y energizantes:** consumibles comprados en cafeterías, bodegas o comercios. Proporcionan recuperación o un impulso temporal modesto, con límites/cooldowns y coste en CUP. No sustituyen el sueño ni se compran con NEM.

Dormir, siesta, sofá, café y bebidas deben aparecer en la ayuda con valores vigentes, duración, coste y límites. Fuente normativa temporal: `docs/07_REAL_TIME_AND_SCHEDULING.md` y `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md`; parámetros numéricos: doc 44. Los parámetros se pueden ajustar mediante balanceo, sin cambiar la regla esencial sin nota de versión.

## 11. Protección contra frustración

Las necesidades del hogar se degradan despacio, con periodo de gracia por ausencias. La configuración «ausente» apaga equipos no esenciales y conserva una rutina mínima. El jugador nunca pierde automáticamente su vivienda por un apagón o por no iniciar sesión un día.

## 12. Criterios de aceptación

- Dos jugadores pueden ocupar unidades diferentes de la misma fachada.
- La fachada compartida es idéntica para todos; la decoración interior permanece privada.
- Una unidad no se vende o alquila a dos jugadores simultáneamente.
- Una compraventa exitosa paga el impuesto exactamente una vez.
- Un corte afecta solo los circuitos definidos y respeta prioridad.
- La energía almacenada no puede quedar negativa ni producirse más de la capacidad posible.
- La factura se reproduce a partir del consumo y la tarifa versionada.
- El descanso no altera el reloj global ni permite recuperar por encima del máximo.


## 13. Fachadas residenciales por categoría e interiores por propiedad

Se mantiene una sola biblioteca nacional de fachadas residenciales. Cada vivienda recibe una categoría visual estable según el catálogo de valor/tamaño/prestaciones: `ECONOMY`, `STANDARD`, `FAMILY`, `UPPER` o `LUXURY`. Todas las propiedades de la misma categoría reutilizan el mismo prefab y la misma huella exterior, con una escala progresivamente mayor en las categorías superiores. No se generan fachadas únicas por jugador, por provincia ni por municipio.

La categoría no fija aquí precios ni umbrales de CUP. Se asigna mediante un catálogo y parámetros económicos aprobados, considerando las características de la propiedad; no se deduce únicamente de una cifra improvisada por el cliente. Una futura revisión de categorías o prefabs debe actualizar VIS-001 y el catálogo correspondiente.

Por dentro, cada unidad utiliza una plantilla de interior vinculada a su categoría y tipo de estructura. El dueño puede personalizar distribución permitida, muebles, colores, iluminación y decoración dentro de sus límites de habitaciones, superficie, puntos de colocación y colisiones. Una vivienda económica conserva una capacidad menor; las viviendas de mayor categoría permiten interiores más grandes y más opciones. La decoración no cambia la fachada ni eleva automáticamente la categoría del inmueble.

El estado interior es privado por unidad y se comparte con invitados únicamente mediante permisos. El mapa exterior permanece común a todos. Esta sección desarrolla la política de vivienda de [VIS-001](architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md) sin sustituir las reglas de asignación, propiedad, energía, privacidad y transacciones de este documento.

## 14. Perfil visual implementado (2026-12-10)

`HOUSING_VISUAL_PROFILES` en `packages/domain/src/housing-visual.ts` define las
cinco categorías con `housingVisualTier`, `visualPrefabId`, `footprintId`,
`interiorTemplateId`, arquetipo exterior, reglas de colocación y colisión y
metadatos de versión. No contiene precios, umbrales de CUP ni criterios de
adquisición.

Todas las propiedades de una categoría comparten fachada y huella. El arte sigue
siendo placeholder sin aprobar; no hay variantes por provincia, municipio ni
propietario.
