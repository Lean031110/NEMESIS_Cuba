# 64 — Roadmap de versiones del juego NÉMESIS CUBA

**Estado:** roadmap de producto propuesto y aprobado como dirección por el propietario; no representa funcionalidades ya implementadas.  
**Ámbito:** versiones jugables desde la alpha interna hasta el lanzamiento nacional estable.  
**Autoridad:** las fases de ingeniería continúan gobernadas por el documento 09 y el orden técnico vigente; este documento define qué objetivo visible debe cumplir cada versión.

---

## 1. Cómo se numeran las versiones

Se utiliza versionado semántico `MAJOR.MINOR.PATCH`:

- **MAJOR (1.0.0):** lanzamiento estable nacional con compatibilidad y operación aprobadas.
- **MINOR (0.x.0):** nueva entrega de producto con un conjunto de funciones reconocible.
- **PATCH (0.x.y):** correcciones, seguridad, estabilidad, rendimiento y ajustes que no cambian el alcance principal de la versión.
- **0.0.x:** compilaciones internas, laboratorios y pruebas; no son versiones públicas ni prometen estabilidad.

Una versión no se publica por calendario ni porque el código “parezca terminado”. Cada una requiere sus criterios de aceptación, evidencia reproducible y gates de seguridad/operación. No se anuncian fechas hasta tener capacidad y presupuesto verificados.

## 2. Reglas que aplican a todas las versiones

1. Una versión posterior amplía la anterior; no reinicia las cuentas, los personajes ni el historial económico.
2. Las migraciones deben ser compatibles, expand/contract y con plan de recuperación.
3. Los saldos y la propiedad siempre proceden del servidor y del ledger; el cliente no puede decidirlos.
4. Una función puede estar documentada y no implementada. Los estados SPECIFIED, IMPLEMENTED, VERIFIED y APPROVED_FOR_RELEASE se mantienen separados.
5. Las funciones económicas avanzadas se activan con pruebas de inflación, solvencia, liquidez, explotación y conciliación.
6. El modelo nacional/provincial del documento 63 se respeta desde el diseño de base de datos, aunque su interfaz se habilite gradualmente.
7. CUP es una sola moneda nacional. Los bancos, las tesorerías y los libros territoriales son independientes; no hay monedas provinciales.
8. La cobertura geográfica nacional debe estar preparada con los 15 provincias y el municipio especial Isla de la Juventud. En versiones tempranas puede existir un solo distrito detallado; esto no significa que el resto del país se haya borrado.
9. Las compras NEM, donaciones y monetización comercial permanecen apagadas hasta superar los gates legales, de proveedor, territorios, edad, contabilidad y distribución.

## 3. Objetivo de cada versión

### 0.1.0 — Alpha técnica interna

**Objetivo:** demostrar que existe una plataforma reproducible y segura sobre la que se pueda construir el juego.

Incluye:
- Monorepo, contratos, API y persistencia.
- Identidad, cuentas y sesiones con controles básicos.
- Runtime durable, reloj, eventos, scheduler, outbox/inbox y recuperación.
- Migraciones, observabilidad, logs saneados y copias/restauración.
- Cliente web/PWA mínimo y panel interno protegido.
- Laboratorios automatizados y datos sintéticos.

No incluye:
- Economía pública, dinero premium, pagos reales ni mundo nacional abierto.
- Promesa de multijugador público.
- Funciones productivas no verificadas.

**Gate:** pruebas de identidad, seguridad, PostgreSQL, durabilidad, recuperación y CI deben ser reproducibles.

### 0.2.0 — Prototipo de mundo 2D

**Objetivo:** permitir que un grupo cerrado entre en un distrito jugable y compruebe la experiencia central.

Incluye:
- Cliente 2D y control del personaje.
- Mapa nacional cargado con la identidad de las 15 provincias y el municipio especial.
- Uno o pocos distritos con detalle visual y edificios interactivos.
- Aparición inicial, movimiento, colisiones e interiores básicos.
- Primeros NPC cercanos y estados de conexión/carga/error.
- Rutas y nodos territoriales preparados para expansión.

No exige todavía que todos los municipios tengan calles, interiores o edificios detallados. La cobertura funcional mínima de cada territorio se exige antes de la beta nacional, conforme al documento 05.

**Gate:** rendimiento, controles táctiles, persistencia de posición, seguridad de comandos y experiencia en Android modesto.

### 0.3.0 — Vida cotidiana y progresión personal

**Objetivo:** hacer que el jugador pueda desarrollar un ciclo de vida reconocible, más allá de caminar por el mapa.

Incluye:
- Perfil y atributos del personaje.
- Necesidades, energía, hambre, descanso y ánimo.
- Tutorial contextual.
- Empleo, formación, contratos y nómina básica.
- Inventario inicial y consumo.
- Vivienda/hogar básico y servicios esenciales.
- Actividades NPC suficientes para sostener la rutina.

El dinero que se entregue como salario o recompensa debe tener fuente y contrapartida contable. No se generan CUP por cron jobs sin presupuesto o actividad.

**Gate:** ciclos repetibles, nóminas idempotentes, persistencia offline y ausencia de castigos abusivos por desconexión.

### 0.4.0 — CUP nacional y banca territorial básica

**Objetivo:** abrir el ciclo económico autoritativo con una moneda CUP y una red bancaria local desde el principio.

Incluye:
- Ledger CUP de doble partida, append-only e idempotente.
- Un CUP nacional, sin tipo de cambio provincial.
- 15 bancos provinciales y 1 institución bancaria territorial para Isla de la Juventud.
- Libros contables separados por banco y jurisdicción.
- Némesis Bank como red comercial; Banco Central Némesis como autoridad nacional, no banco minorista.
- Cuenta corriente, recibos, movimientos internos y transferencias básicas.
- Identidad de Tesorería Nacional y tesorerías subnacionales, con libros separados aunque su interfaz se habilite gradualmente.
- Estadísticas bancarias por institución, con agregación nacional.

No incluye:
- Intereses de ahorro, préstamos amplios, crédito empresarial ni emisión discrecional.
- CUP-R como sustituto de dinero libre.
- Dinero real, pagos ni compras NEM.

**Gate:** conciliación exacta, aislamiento entre libros, pruebas multi-banco, idempotencia, protección de saldo e historial.

### 0.5.0 — Vivienda, negocios y mercado local

**Objetivo:** permitir que la vida del jugador y la economía tengan propiedad, oferta, demanda y producción.

Incluye:
- Viviendas y parcelas con asignación única.
- Comercios, inventario, proveedores y stock.
- Revolico y Mercado Estatal como sistemas diferentes.
- Producción y venta con costes.
- Tributos según la autoridad nacional o local competente.
- Tesorerías con ingresos/gastos presupuestados.
- Primeras estadísticas de producción, actividad, precios y empleo por provincia.

**Gate:** ninguna venta sin stock; ninguna nómina sin caja/presupuesto; impuestos no duplicados; cierre contable repetible.

### 0.6.0 — Movilidad, logística y comercio interprovincial

**Objetivo:** conectar las economías territoriales mediante transporte y operaciones verificables.

Incluye:
- Rutas entre provincias y municipio especial.
- Guaguas, vehículos y costes de viaje.
- Transporte de mercancías y logística.
- Comercio entre empresas y jugadores de diferentes provincias.
- Transferencias entre bancos territoriales mediante compensación/liquidación.
- Costes de transporte, almacenamiento, impuestos autorizados y demanda local.
- Panel de flujos comerciales entrantes y salientes.

No incluye conversiones de moneda entre provincias: todas las operaciones CUP se expresan en CUP nacional.

**Gate:** una transferencia interbancaria se refleja de forma coherente en ambos libros; los fallos/reintentos no duplican liquidaciones ni entregas.

### 0.7.0 — Comunidad y vida social

**Objetivo:** convertir el mundo en una comunidad persistente sin sacrificar privacidad ni moderación.

Incluye:
- Perfiles y privacidad por campo.
- Amistades, grupos y salas.
- Eventos, fiestas y dominó.
- Publicaciones textuales, notificaciones y ranking provincial.
- Encuestas y contribuciones comunitarias.
- Herramientas de reporte, bloqueo, moderación y apelación.

Las recompensas económicas requieren fuente presupuestaria y nunca dependen únicamente de likes/seguidores ni de compras NEM.

**Gate:** pruebas anti-abuso, privacidad, moderación, retención, consentimiento y escalado.

### 0.8.0 — Gobierno nacional/provincial y sistema financiero avanzado

**Objetivo:** activar la administración territorial diseñada en NC-098 y permitir que las instituciones administren políticas y presupuestos con límites.

Incluye:
- Gobierno Central único.
- Gobierno autónomo para cada provincia y administración territorial de Isla de la Juventud.
- Gobierno Nacional y 16 administraciones subnacionales con competencias explícitas.
- Tesorería Nacional, 15 tesorerías provinciales y tesorería territorial equivalente.
- Banco Central Némesis con supervisión de los 16 bancos territoriales.
- Reglas provinciales versionadas y configurables dentro de bandas nacionales.
- Presupuestos, asignaciones y transferencias intergubernamentales auditables.
- Estadísticas provinciales comparables y consolidado nacional.
- Ahorro y préstamos solo cuando existan pruebas de solvencia, liquidez, provisiones y estrés.
- Selección y mandato de cargos según un sistema de gobierno ficticio aprobado.

**Gate:** ninguna autoridad puede crear CUP, editar el ledger ni gastar fondos sin competencia/presupuesto; pruebas de aislamiento, permisos, simulación y rollback.

### 0.9.0 — Beta nacional

**Objetivo:** probar el país completo con población real de testers y operación controlada.

Incluye:
- Las 15 provincias y el municipio especial accesibles.
- Cada jurisdicción con zona de aparición, nodo de transporte y servicios esenciales funcionales.
- Los 16 bancos, 16 tesorerías subnacionales y autoridades correspondientes registrados y operativos.
- Comercio, pagos y estadísticas interprovinciales.
- Simulación económica por territorio.
- Panel nacional y paneles provinciales/territoriales.
- Soporte, moderación, auditoría, backups, recuperación y control de carga.

El nivel de detalle visual de municipios puede seguir creciendo por lotes. La beta no exige reconstruir cada calle, parcela o edificio de Cuba, pero sí cumplir los servicios mínimos del documento 05.

**Gate:** pruebas de carga y soak, recuperación, seguridad, conciliación, moderación, soporte, presupuesto operativo y aceptación del propietario.

### 1.0.0 — Lanzamiento nacional estable

**Objetivo:** publicar el primer NÉMESIS CUBA estable como un solo país persistente, con administraciones y economías territoriales funcionales.

Condiciones obligatorias:
- Identidad, personaje y mundo jugable estables.
- 15 provincias y municipio especial integrados.
- Gobierno Central, gobiernos provinciales y administración territorial de Isla operativos.
- Banco Central Némesis único y 16 instituciones bancarias territoriales con balances segregados.
- Tesorería Nacional y 16 tesorerías subnacionales con libros separados.
- Una sola moneda CUP y conciliación por libro, moneda e institución.
- Estadísticas regionales y nacionales reconstruibles.
- Reglas provinciales versionadas, autorizadas y aisladas.
- Comercio y transferencias interprovinciales probados.
- Seguridad, recuperación, backups, observabilidad, soporte y despliegue aprobados.
- Manuales, tutoriales, documentación de economía y transparencia de reglas.

No significa que todos los municipios, interiores, fábricas, rutas secundarias o servicios de expansión estén terminados. La cobertura funcional mínima nacional sí debe estar cumplida.

### 1.x — Expansión continua

**Objetivo:** ampliar profundidad y contenido sin romper contratos ni economías existentes.

Ejemplos:
- Más municipios, barrios e interiores.
- Nuevas cadenas productivas, fábricas y empresas.
- Nuevos servicios y rutas.
- Más herramientas de gobierno y planificación.
- Mejoras visuales, accesibilidad y rendimiento.
- Funciones bancarias adicionales tras simulaciones.
- Integraciones sociales y comunitarias nuevas.

Las expansiones no podrán alterar saldos, impuestos, tipos de cambio, derechos o contratos de forma retroactiva sin un procedimiento versionado, comunicado y auditado.

## 4. Relación con las fases F0–F10

Las versiones son entregas del producto; las fases son bloques de ingeniería. No existe una equivalencia obligatoria de uno a uno. Una versión puede agrupar varias fases y una fase puede distribuirse entre varias versiones.

| Fase de ingeniería | Entregas de producto principales |
|---|---|
| F0–F1 | 0.1.0 |
| F2 | 0.2.0 |
| F3 | 0.3.0 y preparación de 0.4.0 |
| F4 | 0.4.0 y 0.5.0 |
| F5–F6 | 0.5.0 y 0.6.0 |
| F7 | 0.7.0 |
| F8–F9 | 0.8.0 |
| F10 | 0.9.0 y puerta hacia 1.0.0 |
| Expansión | 1.x |

La arquitectura provincial del documento 63 se incorpora al modelo de datos desde el diseño inicial. No se debe esperar a la versión 0.8 para descubrir que hace falta separar bancos o libros: la 0.4 debe nacer con ese aislamiento.

## 5. Qué debe contener cada release

Toda release debe publicar:
- Número de versión y fecha real de construcción.
- Objetivo y resumen de funciones.
- Requisitos y límites conocidos.
- Cambios en datos, APIs, eventos y parámetros.
- Migraciones y estrategia de compatibilidad.
- Resultados de pruebas y evidencia.
- Riesgos, incidentes y rollback.
- Manual de usuario y novedades visibles.

Una release con un gate BLOCKED no puede anunciar esa función como disponible. Una función PROPOSED o SPECIFIED no puede aparecer en las notas como implementada.

## 6. Política de publicación

- Las 0.1–0.8 son versiones internas, alpha o pruebas cerradas según su gate.
- 0.9 es beta nacional controlada.
- 1.0 es el primer lanzamiento nacional estable.
- Las compras NEM y la monetización real no son requisito para alcanzar 1.0; continúan sujetas a sus propios gates.
- No se fija una fecha arbitraria para ninguna versión.
- No se abre una versión nacional si su alcance geográfico y sus servicios mínimos no cumplen el documento 05.

## 7. Criterios generales para avanzar

Una versión puede avanzar únicamente si:
- Sus criterios de aceptación están escritos y trazados.
- Las pruebas unitarias, de integración y E2E relevantes pasan.
- PostgreSQL real se usa en los tests que requieren semántica PostgreSQL.
- Se han probado permisos, concurrencia, idempotencia y recuperación.
- Los cambios económicos concilian y han pasado pruebas de estrés.
- La migración puede ejecutarse y recuperarse.
- La experiencia móvil y accesibilidad cumplen los mínimos.
- La documentación y manuales reflejan el comportamiento real.
- El propietario acepta los gates que le corresponden.

**Regla final:** cada versión debe representar una mejora real y verificable del mundo. El roadmap no es una promesa de fechas, sino una definición de qué debe ser verdad antes de llamar a una entrega “versión del juego”.
