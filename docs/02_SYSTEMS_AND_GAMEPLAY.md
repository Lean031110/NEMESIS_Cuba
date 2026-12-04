# 02 — Sistemas, módulos y mecánicas

## 1. Mapa de módulos

| ID | Módulo | Responsabilidad | Prioridad |
|---|---|---|---|
| CORE-01 | Host y contratos | Cargar módulos, permisos, eventos y configuración | Crítica |
| CORE-02 | Identidad | Cuentas, sesiones y seguridad | Crítica |
| CORE-03 | Personajes | Perfil, estado, atributos y progresión | Crítica |
| WORLD-01 | Geografía | País, provincias, municipios, ciudades, barrios y parcelas | Crítica |
| WORLD-02 | Movimiento | Posición, zonas, colisiones, interacción | Alta |
| WORLD-03 | Transporte | Rutas, horarios, billetes, costes y viajes | Crítica |
| TIME-01 | Reloj | Hora, calendario, tareas y eventos durables | Crítica |
| FIN-01 | Libro mayor CUP | Cuentas, asientos, saldos derivados y conciliación | Crítica |
| FIN-02 | Némesis Bank comercial | Cuenta corriente, ahorro y transferencias CUP; préstamos por fases | Crítica |
| FIN-03 | Banco Central Némesis | Política monetaria, reservas, liquidez y supervisión | Alta |
| FIN-04 | Tesorería | Presupuesto público, impuestos, deuda y gasto | Alta |
| FIN-05 | NEM/CUP-R premium | Recargas, conversión restringida, catálogo y reversos; compras desactivadas | Alta, bloqueado por gates legal/proveedor |
| ECON-01 | Mercado | Bienes, precios, oferta, demanda y liquidez | Alta |
| ECON-02 | Inversiones | Instrumentos ficticios, órdenes y rentabilidad/riesgo | Posterior |
| LIFE-01 | Necesidades | Energía, hambre, higiene, descanso y estado general | Alta |
| LIFE-02 | Empleo | Vacantes, requisitos, contratos, turnos y nómina | Crítica |
| LIFE-03 | Formación | Estudios, credenciales y habilidades | Alta |
| LIFE-04 | Estado social | Ánimo, salud, reputación y estatus | Alta |
| HOME-01 | Parcelas y vivienda | Catastro, asignación única, compra, renta y construcción | Alta |
| HOME-02 | Hogar y familia | Permisos, convivencia, relaciones y visitas | Posterior |
| BIZ-01 | Negocios | Registro, compras, inventario, producción, ventas y empleados | Alta |
| CITY-01 | Servicios | Bancos, salud, mercados, escuelas y oficinas | Alta |
| GOV-01 | Estado algorítmico | Sensores, políticas, simulación, aplicación y auditoría | Alta |
| LAW-01 | Reglas y sanciones | Infracciones simuladas, evidencias, notificación y apelación | Alta |
| SOCIAL-01 | Red social | Feed, perfiles, tarjeta compartible, publicaciones y algoritmo | Posterior |
| SOCIAL-02 | Grafo social y comunidad | Amigos, grupos, salas de texto, fiestas, regalos y dominó | Posterior, moderación obligatoria |
| SOCIAL-03 | Recompensas | Recompensas CUP presupuestadas a creadores y contribuciones provinciales | Diferida |
| AUDIO-01 | Audio y radio | Sonido ambiental local y radio futura con catálogo licenciado | Futura, derechos pendientes |
| FUN-01 | Ocio | Dominó, juegos de salón, casino/lotería con gates | Diferida |
| STREET-01 | La Calle | Actividades clandestinas ficticias, riesgo y consecuencias | Diferida |
| WEB-01 | Portal y PWA | Noticias, FAQ, blog, estado, caché y cliente instalable | Crítica |
| PHONE-01 | Teléfono virtual | Apps, carpetas, widgets, personalización | Crítica |
| NOTIFY-01 | Notificaciones | Bandeja, vencimiento, acciones y novedades | Alta |
| ADS-01 | Anuncios | Comunicados, anuncios y campañas internas | Posterior |
| OPS-01 | Administración | Operación, soporte, métricas y auditoría | Crítica |

Los módulos se dividen por dominio, no por pantallas. El módulo de banco no calcula nóminas, el de empleo no escribe saldos directamente, el premium no acredita CUP y el social no crea recompensas sin presupuesto.

## 2. Empleo

Tipos a investigar: empleo público, empleo privado, trabajo por cuenta propia, cooperativas y empresas privadas; además de trabajos eventuales y autoempleo. Las categorías deben reflejar la legislación de referencia sin convertir el juego en un asesor jurídico.

Cada puesto define identificador, sector, municipio, empleador y plazas; requisitos de educación, habilidades, certificaciones y experiencia; turno, jornada, descanso y condiciones; salario bruto, periodicidad, deducciones de juego y salario neto; riesgos, reputación y ascensos; contrato, fechas y motivos de terminación; control de asistencia y política frente a ausencias.

Los jugadores empleadores pueden publicar vacantes cuando el negocio cumple requisitos, tiene plazas y puede respaldar la nómina. El anuncio declara puesto, requisitos, experiencia, formación, salario, ubicación, turno, plazas, vigencia y proceso de selección. Las vacantes no pueden ofrecer empleos inexistentes ni extraer datos personales. La ubicación del trabajador se valida según el contrato.

El empleo no crea dinero gratis: el salario debe estar respaldado por presupuesto público, ingresos del empleador o actividad económica simulada. Los salarios de NPC y vacantes reaccionan al sector, región, productividad y presupuesto.

## 3. Necesidades y tiempo personal

Modelo gradual:
- Energía/fatiga.
- Alimentación.
- Higiene.
- Salud/bienestar general.
- Estado de ánimo o estrés (atributo ficticio, no diagnóstico).
- Necesidad de descanso.

No conviertas necesidades en castigos que obliguen a estar conectado continuamente. Debe existir margen de tolerancia, notificaciones configurables y recuperación razonable offline.

### Siesta aprobada por el propietario

- Una siesta dura 30 segundos reales.
- Al completarse recupera una cantidad parcial de energía; no equivale a una noche completa.
- Es individual: no modifica, pausa ni acelera el reloj mundial, turnos, viajes ni cierres económicos.
- La cantidad recuperada, enfriamiento, usos y condiciones de interrupción se definirán mediante pruebas.
- Si el jugador se desconecta durante la siesta, el servidor resolverá el estado idempotentemente.

La definición ampliada de salud, alimentación, ánimo, reputación y estatus está en 14_CHARACTER_LIFE_HOME_FAMILY.md.

## 4. Vivienda, familia y visitas

Cada parcela tiene identificador, región, geometría, zonificación y disponibilidad. Un inmueble pertenece a una parcela y puede tener propietario, arrendatario, ocupantes, estado y obligaciones. La asignación es transaccional y exclusiva.

Operaciones: alquiler, compra, venta, depósito, mantenimiento, mejora, reforma, decoración y permisos. Se añaden tipos residenciales, decoración por habitaciones, hogar compartido, vínculos familiares voluntarios y visitas vecinales. Las relaciones, la entrada a viviendas y los aportes familiares requieren consentimiento y permisos explícitos.

Los detalles y protecciones se encuentran en 14_CHARACTER_LIFE_HOME_FAMILY.md y 30_HOUSING_HOME_ENERGY_AND_POWER_GRID_2026-12-02.md. Las fachadas exteriores son compartidas; cada jugador ocupa una unidad con interior privado instanciado. La simulación de menores queda pendiente de política de edad y salvaguardas.

## 5. Empresas, fábricas y producción

Cada empresa tiene forma económica ficticia, actividad, propietario, empleados, contratos, inventario, proveedores, instalaciones, almacenes, gastos, ingresos y obligaciones. La producción se ejecuta mediante recetas y órdenes; depende de insumos, personal, cualificaciones, capacidad, energía, mantenimiento y almacenamiento.

En el escenario inicial, las fábricas y principales instalaciones industriales de fabricación comienzan como activos del Estado ficticio. Esto no obliga a que todos los comercios, restaurantes, productores agrícolas o transportistas sean estatales. Los jugadores pueden acceder progresivamente mediante arrendamiento de locales, líneas o capacidad de producción, concesión, cooperativa, asociación y finalmente adquisición completa conforme a las reglas del juego.

Los bienes tienen lotes y procedencia. Las cadenas conectan producción, almacenes, transporte, mayoristas, comercios, servicios y hogares. No se crea stock mediante una venta o recompensa: procede del inventario inicial, producción, importación o transferencia.

El país comienza con inventario nacional finito por regiones, almacenes y empresas. Los NPC sostienen oferta, consumo y demanda aun sin jugadores conectados. Los precios varían por oferta, demanda, cobertura de inventario, costes, calidad, logística y canal. Bodega/mercado estatal, agromercado, cooperativa, mayorista, comercio privado, Revolico y contratación estatal son circuitos distintos.

El jugador puede progresar como trabajador, profesional, comerciante, productor, transportista, operador de almacén, importador/exportador o empresario. Los perfiles socioeconómicos se derivan de ingresos, patrimonio, educación, vivienda y estabilidad, y pueden cambiar. La fundación completa está en doc 56.

## 6. Banco, monedas, inversiones y rankings

CUP es la moneda principal ficticia del mundo, no dinero cubano real. CUP libre es la moneda económica ficticia. NEM es premium, no transferible ni retirable; puede convertirse unidireccionalmente a CUP-R en CADECA solo cuando la función esté habilitada. CUP-R es restringido y su catálogo vigente se limita a cosméticos, decoración, coleccionables no comerciables y entretenimiento opcional; no puede sustituir gastos CUP necesarios ni liberar CUP para obtener ventaja. Los tres libros permanecen separados. Compras reales NEM siguen desactivadas hasta revisión jurídica, territorial, del proveedor y del canal. Ver docs/25 y 41.

Némesis Bank es el banco comercial de jugadores y empresas; el Banco Central Némesis (BCN) gestiona política monetaria, liquidez y reservas; Tesorería administra impuestos y presupuesto público. Las cuentas de las tres instituciones son distintas. Ahorro comienza sin interés y los préstamos solo se habilitan después de ledger, liquidez, provisiones y simulaciones según docs/04 y 37. Inversiones, acciones, bonos y divisas son instrumentos ficticios, sin conexión con mercados ni dinero real.

Rankings separados: patrimonio neto estimado, saldo bancario, ingreso legal por periodo, negocio, contribución fiscal, logros y participación. No mezclar facturación, saldo y patrimonio en una sola lista ni publicar datos privados.

Ver 15_CURRENCY_CUP_NEM_GAMBLING.md y 04_ECONOMY_AND_STATE_AI.md.

## 7. Servicios de ciudades y movilidad

La capa urbana y niveles de servicios se definen en 28_PRODUCT_EXPERIENCE_AND_APPLICATION_CATALOG_2026-12-02.md. Incluye banco/agencia, bodega, correos, electricidad, policlínico/hospital según tamaño, farmacia, seguridad simulada, mercados, escuelas, oficinas, transporte, parques, ocio y servicios de capital provincial.

El jugador camina tocando el mapa y puede entrar en lugares, tocar edificios y visitar vecinos con permiso. Viajes interurbanos: a pie en distancias cortas, guagua económica y lenta, carro propio más rápido con combustible/mantenimiento, y transporte particular más costoso. La duración depende de distancia, medio, esperas y condiciones; se calibra para no imponer esperas excesivas sin acelerar el reloj global.

Los bienes pueden costar menos donde se producen y más en otra provincia por demanda, transporte, escasez y almacenamiento. La diferencia debe surgir de costes y stock reales del juego. Ver 16_MOVEMENT_TRANSPORT_LOGISTICS.md.

## 8. Vida social, ocio y La Calle

Némesis Social usa perfiles configurables y tarjetas compartibles, amistades mutuas, publicaciones/reels textuales, feed por afinidad/cercanía/tendencia/campañas rotuladas, grupos, salas de texto, fiestas, regalos y dominó. Todo está sometido a privacidad, bloqueos, reportes y moderación. Monetización de creadores, si se aprueba, entrega CUP presupuestado por audiencia auténtica y calidad, nunca por seguidores brutos ni por NEM. Véase doc social/36.

Dominó multijugador casual; casino y lotería con apuestas quedan condicionados y apagados hasta revisión legal, de edad y plataforma. La Calle es ficción con mercancías inventadas, riesgos y consecuencias; no enseña delitos reales. Ver docs 17 y 20.

## 9. Teléfono, PWA, notificaciones y administración

El catálogo completo del teléfono está en doc 28; cada app tiene manual y tutorial en doc 34. Incluye banca, Revolico, Mercado Estatal, bodega, correos, energía, social, eventos, elecciones, ayuda, soporte y radio futura.

El cliente implementa splash, pantallas de carga, conexión perdida, errores, modo degradado y reconexión según doc 39. La PWA cachea interfaz y contenido temporal, permite borradores offline y revalida cualquier acción en servidor. Las notificaciones ordinarias vencen a las 24 horas y pueden contener acciones que se revalidan. Los anuncios pueden mostrarse a pantalla completa con frecuencia limitada y etiqueta; las actualizaciones publican explicación e historial.

El panel de administración separa métricas de economía, actividad, seguridad, infraestructura y decisiones del Estado. Ver docs 18 y 19.
