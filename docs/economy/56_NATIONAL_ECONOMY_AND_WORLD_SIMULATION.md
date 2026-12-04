# 56 — Economía nacional viva, cadenas productivas y simulación híbrida

**Estado:** especificación canónica aprobada por el propietario el 2026-12-04.  
**Relacionado:** docs 02, 04, 05, 09, 12, 13, 16, 25, 26, 31, 32, 37, 44, 45 y 48.  
**Implementación:** SPECIFIED. El laboratorio 1.1.0 de docs 54/55 es experimental, parcial y no equivale a esta economía productiva.

## 1. Fantasía económica

NÉMESIS CUBA representa un país cubano ficticio, persistente y económicamente conectado. El país ya funciona cuando entra el primer jugador y continúa funcionando cuando todos se desconectan. Los jugadores pueden trabajar, producir, comerciar, transportar, administrar, negociar, arrendar y adquirir activos; sus decisiones modifican los mercados, las empresas, las regiones y las oportunidades de otros habitantes.

La economía incluye agricultura, industrias, fábricas, comercio mayorista y minorista, servicios, empleo, hogares, almacenes, logística, energía, finanzas, sector público y comercio exterior. No pretende simular cada proceso político ni cada ciudadano de forma individual.

**Principio rector:** la complejidad debe surgir de la interacción entre sistemas económicos conectados, no de reglas financieras innecesarias ni de simulaciones que no produzcan juego.

## 2. Reglas no negociables

1. **El país existe sin jugadores.** NPC, hogares agregados, empresas, Estado, fábricas, servicios y mercados ejecutan sus ciclos con población online cero.
2. **Las mercancías tienen procedencia.** Todo stock procede del inventario inicial, producción, importación, transferencia registrada o una fuente explícita.
3. **No hay reposición mágica.** Vender o consumir reduce existencias. La disponibilidad futura depende de producción, importación, transferencia o evento explícito y auditable.
4. **Dinero y bienes son distintos.** Tener CUP no crea alimentos, combustible, cemento ni capacidad productiva.
5. **Simulación híbrida.** Jugadores, empresas importantes, contratos, activos y operaciones se registran individualmente. La mayoría de la población NPC y su demanda se simulan por cohortes, hogares agregados y eventos.
6. **Datos antes que código específico.** Productos, recetas, fábricas y almacenes se incorporan mediante definiciones versionadas.
7. **Mercados diferentes, reglas diferentes.** Bodega/estatal, mercados agrícolas, cooperativas, mayoristas, comercios privados, Revolico y contratación estatal no son una sola tienda.
8. **Reglas explicables.** Precios, producción, salarios, contratos, inventarios, emisión monetaria y decisiones del Estado tienen entradas, versiones y resultados reconstruibles.
9. **Progresión sin techo artificial.** Siempre pueden aparecer metas, especializaciones, activos, proyectos y logros; el juego no se reduce a acumular CUP.
10. **Inmersión sin castigo permanente.** La escasez puede crear decisiones y oportunidades, pero no debe bloquear indefinidamente necesidades básicas ni a jugadores nuevos.

## 3. Arquitectura de simulación híbrida

### 3.1 Escalas de detalle

| Escala | Qué representa | Ejecución |
|---|---|---|
| Individual autoritativa | Jugadores, cuentas, propiedades, negocios, contratos, inventarios propios y transacciones | Estado persistente por entidad y operaciones transaccionales |
| Ciudad y empresa | Fábricas, comercios NPC relevantes, turnos, rutas, almacenes, abastecimiento y agendas | Eventos/lotes por intervalo; detalle cuando genera interacción |
| Nacional y regional | Hogares, empleo, consumo, demanda, sectores, precios, producción pública y comercio exterior | Cohortes agregadas y ciclos deterministas |

No se crea un agente autónomo con pathfinding y actualización por frame para cada habitante. El NPC individual se materializa cuando hay presencia o interacción relevante y deriva de una cohorte y agenda reproducibles.

### 3.2 Ciclos

Separar y versionar: reloj y vencimientos; energía e infraestructura; disponibilidad de materias primas; turnos y nóminas; producción; transferencias de stock; precios y ventas; consumo de hogares; importaciones/exportaciones; crédito, pagos e impuestos; quiebras y reasignación; NPC/eventos; conciliación y métricas.

No ejecutar todas las tareas cada segundo. Usar intervalos por subsistema y trabajos durables. La misma versión, estado, configuración, semilla y orden de eventos debe producir el mismo resultado.

## 4. Catálogo de productos y estado inicial

### 4.1 Catálogo data-driven

Cada producto define ID estable, nombre, categoría, unidad, calidad, perecibilidad, conservación, posibilidad de almacenar/transportar/consumir/transformar/comerciar/importar/exportar, volumen/peso, recetas de origen/destino, necesidades energéticas, canal y restricciones.

Familias: productos agrícolas y alimentos; materias primas; combustible y energía; construcción; textiles, ropa y calzado; higiene; muebles; electrodomésticos; electrónica; herramientas; maquinaria; productos farmacéuticos ficticios; servicios y ocio. La arquitectura admite ampliación sin reescribir motores.

### 4.2 Inventario inicial finito

El país inicia con un snapshot versionado de existencias por producto, región, empresa, tienda, almacén, puerto y canal. Registra cantidad, calidad, titularidad, ubicación, lote, fecha y restricciones.

Las cantidades iniciales, cesta de consumo, capacidad instalada, precios, salarios y perfiles regionales son datos TEST_ONLY durante el balance. No se presentan como estadísticas reales de Cuba ni pasan a producción sin el proceso del doc 44.

La carga inicial es reproducible e idempotente. Reiniciar el servidor no vuelve a repartir el inventario encima de un mundo ya activo.

### 4.3 Contabilidad de mercancías

Todo movimiento tiene tipo: recepción inicial, producción, consumo, merma, deterioro, ajuste autorizado, reserva, compra, venta, devolución, transferencia, importación o exportación. Registra origen, destino, cantidad, lote, motivo, actor/servicio, timestamp y clave idempotente.

Invariantes: stock no negativo; no vender dos veces el mismo lote; retries no duplican; transferencias parciales son visibles; toda desaparición tiene causa.

## 5. Estructura productiva e industrial

### 5.1 Propiedad inicial

En el escenario inicial, las **fábricas y principales instalaciones industriales de fabricación** comienzan como activos del Estado ficticio. Esto no significa que todas las tiendas, restaurantes, productores agrícolas, transportistas, cooperativas o servicios tengan que ser estatales. La propiedad inicial de cada categoría se define por datos del escenario.

Empresa estatal no significa stock, energía, presupuesto o producción ilimitados.

### 5.2 Ficha de fábrica

Cada fábrica declara activo físico, ubicación, sector, titular; líneas y capacidad; recetas, insumos, subproductos y calidad; mano de obra, cualificaciones y turnos; energía, combustible, agua y repuestos; mantenimiento, desgaste y averías; inventarios de entrada/proceso/salida; almacén y conexión logística; presupuesto, contratos, costes, ingresos, obligaciones y estado operativo.

Una orden de producción solo se ejecuta cuando hay insumos, capacidad, personal, energía y condiciones necesarias. No excede la capacidad ni crea subproductos sin receta.

### 5.3 Propiedad y progresión

El sistema admite operación estatal, arrendamiento de instalación/espacio/línea/capacidad por turno, concesión, cooperativa, asociación o empresa mixta, adquisición de fábrica completa y transferencia posterior conforme a las reglas ficticias.

El arrendamiento concede derechos sin duplicar fábrica, lote o capacidad. El contrato especifica plazo, renta, depósito si aplica, mantenimiento, inventarios, acceso, responsabilidades, rendimiento, incumplimiento y terminación. La compra transfiere titularidad y obligaciones de forma atómica con historial.

La propiedad completa es una meta avanzada, no un privilegio inicial. Requisitos y cifras se balancean; no se codifican topes arbitrarios no aprobados.

### 5.4 Sectores y cadenas

La fundación soporta agricultura, ganadería/pesca ficticias, alimentos y bebidas, azúcar y derivados, textiles, construcción, muebles, metalmecánica, química ligera, energía, reparación, maquinaria, embalaje, transporte, turismo y servicios. El alcance de contenido puede limitarse por fase, pero el modelo de datos y los motores deben admitir estos sectores.

## 6. Almacenes y distribución

Tipos configurables: industrial/materias primas; agrícola/cosecha; frío/perecederos; mayorista/regional; minorista/comercial; personal/empresa; portuario/tránsito internacional.

Cada almacén declara capacidad por volumen/tipo, ubicación, titularidad, tarifas, condiciones, carga/descarga, pérdidas y acceso.

La cadena conecta productor/fábrica → almacén → mayorista → comercio/restaurante/servicio → hogar/consumidor. El transporte ocupa capacidad, requiere rutas, combustible/energía, tiempo, personal y costes. Las diferencias regionales de precios se explican por stock, origen, demanda, transporte, almacenamiento, deterioro y demoras.

Proveedores NPC de respaldo y reservas estratégicas evitan que una ciudad se detenga si un jugador se desconecta. El respaldo también tiene capacidad, coste, límites y registro; no crea recursos infinitos.

## 7. Hogares, trabajo y estructura socioeconómica

### 7.1 Hogares NPC

Los hogares se agrupan por región, tamaño, composición, empleo, ingresos, vivienda, necesidades, propensión al consumo y capacidad de ahorro. Cestas y compras responden a ingresos disponibles, precios, existencias y preferencias. Se registran demanda satisfecha/no satisfecha, gasto y ahorro.

El hogar no compra una cifra fija sin presupuesto. Su capacidad disponible limita consumo; necesidades, prioridades y sustitución se configuran como datos.

### 7.2 Empleo y salarios

Se representan empleo estatal, privado, cooperativo, autoempleo, profesiones y servicios. Cada puesto define sector, empleador, localización, requisitos, cualificaciones, turno, contrato, salario, productividad y obligaciones.

La nómina se rastrea al presupuesto estatal, caja empresarial o fuente definida. No se pagan salarios ilimitados a empresas insolventes ni se crean vacantes sin plazas. Los salarios pueden diferir por cualificación, productividad, sector, región, oferta laboral y desempeño del empleador. Los importes son parámetros.

### 7.3 Clases y movilidad

Los perfiles socioeconómicos son dinámicos, no castas permanentes. Surgen de ingresos/estabilidad, patrimonio/ahorro/deuda, educación/habilidades, ocupación, propiedad empresarial, vivienda, consumo y resiliencia.

Un hogar/personaje puede ascender, descender o cambiar de perfil. Las etiquetas sirven para medir y contextualizar, no para privilegios secretos ni limitadores arbitrarios. Las rutas de progreso incluyen empleo, formación, negocios, ahorro, propiedad, transporte, logística, contratos, producción, servicios y comunidad.

## 8. Mercados y precios

### 8.1 Canales diferenciados

| Canal | Regla principal |
|---|---|
| Bodega/distribución estatal | Existencias, cupos y precio administrado publicado; no inventa stock |
| Mercado agrícola | Productores/cooperativas, calidad, cosecha, transporte, demanda y temporada |
| Cooperativas | Contratos y precios acordados según reglas de juego |
| Mayorista | Volumen, contrato, calidad, disponibilidad y logística |
| Comercio privado/MIPYME | Coste, stock, competencia, demanda y estrategia |
| Revolico | Negociación P2P, stock real, escrow, entrega y disputa |
| Mercado Estatal | Precio, cantidad, calidad, centro de entrega y presupuesto publicados |
| Mercado exterior | Cotización externa, divisa, contrato, transporte y entrega |

Los canales comparten el inventario físico, pero no necesariamente la regla de precio.

### 8.2 Motor de precios

El precio por producto/región/canal considera oferta disponible y comprometida; demanda; cobertura de inventario; coste de producción/adquisición; transporte, almacenamiento y conservación; calidad/perecibilidad; competencia/concentración; canal, contrato y precio administrado; shocks habilitados.

Se actualiza por ciclos con suavizado, bandas, límites y revisión de atípicos. Una compra individual no reescribe instantáneamente el precio nacional. Los mercados administrados pueden mantener precio por vigencia de política; la disponibilidad, coste y presupuesto siguen siendo reales.

No fijar coeficientes, elasticidades, inflación objetivo o fórmulas finales en este documento. Se registran en 44 y se validan multisemilla. No se maquillan crisis imprimiendo CUP, creando bienes, ocultando demanda o congelando precios arbitrariamente.

## 9. Comercio exterior

Existe un sector exterior abstracto conectado con puertos, almacenes de tránsito, importadores, exportadores y contratos internacionales. Soporta proveedores/compradores sintéticos; oferta/demanda y cotizaciones por producto; divisas ficticias separadas; contratos y entregas; transporte, seguro/cargos y aduanas ficticias; plazos, retrasos, incumplimientos y cancelaciones; liquidación y conciliación de divisas.

No se simula la población ni economía completa de otros países. Mercados externos usan perfiles versionados de oferta, demanda, precio, disponibilidad, moneda y calendario. Importar aumenta stock al recibirse; exportar lo reduce conforme al hito contractual. No son grifos infinitos ni cotizaciones reales.

## 10. Dinero, bancos e instituciones

CUP es la moneda económica principal ficticia. Su disponibilidad no depende de una bóveda física inicial ni de una cantidad fija de oro por CUP. El oro puede existir como activo/reserva narrativa, no como patrón oro ni convertibilidad obligatoria.

La liquidez es de libros y reglas. Cada emisión, préstamo, subsidio, compra pública, recompensa o pago institucional tiene motivo, contrapartida, autorización, regla versionada, límites cuando corresponda y auditoría. Un préstamo puede originar simultáneamente el activo por cobrar y el depósito acreditado al jugador en una operación atómica; riesgo y exposición limitan crédito nuevo.

Un pago respaldado por saldo válido no falla porque se agoten billetes físicos imaginarios. Presupuesto público y riesgo del crédito sí conservan límites. Tesorería tiene instrumentos de financiación explícitos y registrados; no puede gastar sin presupuesto ni comprar infinitamente toda la producción.

- **Némesis Bank:** cuentas, pagos, depósitos, préstamos y servicios a jugadores/empresas.
- **Banco Central Némesis:** reglas monetarias simples, liquidación sistémica, estabilidad, indicadores e instrumentos autorizados.
- **Tesorería:** presupuesto, tributos, compras públicas, nóminas y gasto estatal.

No recrear política monetaria académica al detalle. NEM/CUP-R mantienen las restricciones de docs 25/41 y NC-055.

## 11. Estado algorítmico e IA

Los controladores estatales son deterministas, modulares, versionados, explicables y auditables. Incluyen producción/abastecimiento, bienes esenciales, energía, transporte, tesorería/presupuesto, anomalías, eventos y misiones.

Cada política conserva entradas, regla/modelo, restricciones, intervalo, explicación, efecto previsto, métricas y rollback. Puede recomendar o aplicar únicamente políticas autorizadas y limitadas. Acciones de gran impacto pueden requerir aprobación humana.

Un LLM nunca es autoridad sobre dinero, precios, salarios, contratos, inventarios, sanciones, propiedad, elecciones ni producción. Puede redactar diálogo ambiental no vinculante como módulo opcional filtrado y con fallback.

## 12. Progresión, identidad cubana y juego largo

Rutas: patrimonio personal; oficio/carrera; negocios; industria; logística; comercio exterior; influencia y comunidad; colecciones, cultura, ocio y experiencias.

Un jugador puede comenzar como trabajador de un taller, crear una cafetería, aprender un oficio, convertirse en transportista, operar un almacén, arrendar una línea industrial o dirigir una empresa. Los logros y metas intermedias no dependen solo de una cifra monetaria. Se pueden añadir sectores y contenido durante años sin reiniciar el mundo.

La identidad cubana debe aparecer en bodegas, agromercados, cooperativas, MIPYMES, talleres, guaguas, terminales, puertos, dominó, patios, cultura, provincias y formas de resolver. No copiar un simulador extranjero y cambiarle nombres. Las dificultades reales no se convierten en castigo extremo; hay alternativas, NPC de respaldo y movilidad.

## 13. Datos, rendimiento y seguridad

Catálogos, recetas, capacidades, escenarios y parámetros son versionados. PostgreSQL guarda estado duradero y libros; workers procesan ciclos. Eventos/operaciones son idempotentes, auditables y recuperables. Jobs sobreviven a caída sin duplicar producción, compras, remesas, salarios o entregas.

Medir duración de ciclos, memoria, eventos, filas, colas y latencias. Población general se procesa por cohortes/eventos; detalle por frame solo para entidades cercanas. Cliente no cambia precios, cantidades, balances, lotes, contratos, propiedad ni resultados. Ajustes administrativos requieren transacción, motivo, permiso y auditoría reforzada.

## 14. Pruebas y aceptación

La fundación no está lista hasta demostrar:
1. El mundo se inicia desde un snapshot finito, versionado e idempotente.
2. Existencias iniciales se localizan y concilian.
3. Producción consume insumos y respeta receta, capacidad, trabajo, energía y mantenimiento.
4. Almacenes limitan capacidad y conservan procedencia/lotes.
5. Transporte reduce stock de origen y aumenta destino una sola vez.
6. Mercados no venden stock inexistente y precios responden por canal.
7. Compras públicas respetan presupuesto, cupo y precio publicado.
8. Revolico reserva stock y liquida P2P con protección.
9. Hogares NPC consumen dentro de su presupuesto y miden demanda no cubierta.
10. Empleo, turnos, salarios, desempleo e inactividad son coherentes.
11. Perfiles socioeconómicos evolucionan y permiten movilidad.
12. Fábricas estatales, arrendadas, cooperativas y privadas respetan titularidad.
13. Arrendar línea o comprar fábrica no duplica activos, lotes ni capacidad.
14. Importar/exportar concilia inventario y cuentas de divisas.
15. CUP/NEM/CUP-R permanecen separados y movimientos son contables.
16. Emisión/crédito no dependen de bóveda física finita, pero sí son trazables.
17. Economía avanza con cero jugadores conectados y es reproducible.
18. Misma versión/estado/seed reproduce resultado; checkpoint/restore se prueba si se declara soportado.
19. Campañas 90 días, 1, 3 y 5 años usan varias semillas y ejercitan shocks anunciados.
20. Un shock puede causar crisis, pero baseline y experiencia nueva no quedan en espiral permanente de hambre, quiebra o inflación extrema.
21. Rendimiento/memoria se miden en entorno documentado.
22. Parámetros pendientes siguen TEST_ONLY/PENDING y no se promueven solos.

La mera existencia del laboratorio 54/55 no verifica estos criterios.

## 15. Exclusiones conscientes

No simular cada ciudadano cada segundo; no crear economía completa de cada país extranjero; no modelar política monetaria real al detalle; no adoptar patrón oro obligatorio; no reponer inventario sin fuente; no cambiar precios por cada operación individual; no mantener escasez o inflación artificiales; no otorgar autoridad económica al LLM; no construir interfaz completa antes de motores y contratos.

## 16. Registro de parámetros

Cantidad inicial por producto/región; composición de hogares; cestas; capacidad/número de fábricas; recetas/coefs; insumos; salarios/productividad; costes de energía, agua, transporte y almacén; capacidad/pérdidas; precios, elasticidades, suavizado y bandas; aranceles y costes externos; tasa de crédito; presupuesto público; impuestos y transferencias siguen PENDING/TEST_ONLY en doc 44.

## 17. Documentos relacionados

Visión/mecánicas 01/02; dominio 12; mercados 25/31; banca 04/37; simulación/NPC 26/32; geografía/logística 05/16; parámetros 44; contratos 45; orden 48; prompt 57.

Esta especificación supersede cualquier sección histórica que deje fábricas, almacenes o comercio exterior fuera de la fundación. El contenido puede habilitarse gradualmente; modelos, contratos y motores deben existir desde la base.