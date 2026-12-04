# 13 — Plano maestro de ampliación e integración

**Estado:** especificación de diseño en F0. No hay funciones implementadas.

## 1. Visión ampliada

NÉMESIS CUBA será un simulador de vida 2D, persistente y multijugador. El jugador no se limita a abrir menús: crea un personaje, camina por barrios, entra en edificios, visita personas, viaja, trabaja, mantiene una vivienda, forma una familia, participa en la economía, publica contenido textual y toma decisiones que producen efectos verificables en el mundo.

El teléfono virtual es el centro de gestión, no un sustituto del mundo físico. El mapa representa dónde está el personaje; el teléfono permite consultar servicios, planificar y solicitar acciones. Una acción que requiera presencia debe validarse contra la ubicación autoritativa del servidor.

## 2. Principios que ordenan todas las funciones

1. **Tres saldos separados:** CUP libre es la moneda principal ficticia; NEM es premium comprada con dinero real solo cuando sea legal y admisible; CUP-R es saldo denominado en CUP, restringido y originado por conversión NEM→CUP-R en CADECA. No hay conversión inversa ni retiro. La regla anterior NC-016 queda supersedida por NC-026; ver documento 25.
2. **El servidor manda:** posición, tiempo, saldos, inventario, propiedad, resultados de juegos, viajes, recompensas y contratos se validan en backend.
3. **La riqueza se gana jugando:** CUP nace de trabajo, producción, ventas, contratos y recompensas presupuestadas. No nace de recargar NEM, de tener seguidores, de abrir una app o de repetir una misión sin límite.
4. **Ubicación con significado:** empleo, negocio, mercado, transporte y servicios declaran si requieren presencia física, una provincia concreta o permiten trabajo remoto.
5. **Progreso sin abuso:** cuentas nuevas pueden jugar y progresar, pero acceden gradualmente a transferencias, operaciones de alto valor, creación de negocios y monetización social.
6. **Vida sin agotamiento artificial:** hambre, energía, salud, ánimo y otras necesidades dan contexto y decisiones; no obligan a conectarse todo el día ni castigan de forma irreversible una desconexión.
7. **Social textual:** reels, publicaciones, comentarios, anuncios y promoción del jugador se basan en plantillas de texto. No se habilitan vídeos ni imágenes subidos por usuarios en esta especificación.
8. **Offline honesto:** la PWA conserva interfaz y datos temporales, pero no declara confirmadas acciones que necesitan al servidor.
9. **Reglas explicables:** cada sistema muestra qué hace, por qué existe, cómo se calcula y qué puede hacer el jugador.
10. **Ningún “anti-trampas perfecto”:** se diseña defensa por capas, detección, límites, auditoría y reclamación. No se promete que sea matemáticamente imposible encontrar un exploit.

## 3. Mapa funcional y dependencias

| Dominio | Módulos | Depende de | No debe controlar |
|---|---|---|---|
| Identidad y personaje | cuenta, avatar, reputación, estado vital | autenticación, catálogo de apariencia | saldos ni permisos de otros |
| Mundo y movimiento | mapa, posición, edificios, visitas | geografía, servidor autoritativo | teletransportes decididos por cliente |
| Transporte y logística | guagua, carro propio, particular, combustible, carga | mapa, tiempo, inventario, CUP | creación de dinero |
| Economía | CUP, doble partida, Banco, Tesorería, comercio | identidad, catálogo, ubicación, producción | moneda premium NEM |
| Premium | NEM, recargas, catálogo cosmético | proveedor de pago, recibos, controles antifraude | CUP, salarios, dividendos, apuestas |
| Vida y hogar | energía, hambre, ánimo, salud, vivienda, familia | personaje, tiempo, edificios | datos personales innecesarios |
| Trabajo y empresas | vacantes, requisitos, contratos, inventario, ventas | ubicación, formación, reputación, economía | editar saldos directamente |
| Social | perfiles, feed, reels textuales, amigos, grupos, salas, fiestas, regalos, dominó y promoción | privacidad, moderación, límites, recompensas presupuestadas | compra de alcance/seguidores o ventaja con NEM |
| Ocio | dominó, casino simulado, lotería interna | aleatoriedad auditable, reglas de moneda, edad/legal | premios reales o NEM |
| Bajo mundo | La Calle, delitos ficticios, investigación y sanciones | ubicación, evidencia, reputación, seguridad | instrucciones delictivas del mundo real |
| Interfaz | teléfono, carpetas, widgets, PWA, notificaciones | todos los módulos mediante APIs | autoridad de dominio |
| Operación | panel admin, métricas, anuncios, versiones | telemetría, RBAC, auditoría | modificación manual y opaca de saldos |

## 4. Ciclos centrales que deben encajar

### Ciclo de vida
Crear personaje → tutorial → necesidades → empleo/formación → vivienda → relaciones/familia → reputación y estatus → nuevas actividades. El progreso debe ser viable para alguien que juega poco y no compra NEM.

### Ciclo económico
Producir o trabajar → crear oferta → transportar bienes si procede → vender con ubicación y stock reales → registrar ingresos y costes → pagar nómina, mantenimiento e impuestos → reinvertir. CUP solo se emite mediante fuentes contabilizadas.

### Ciclo geográfico
Elegir destino → validar origen y ruta → seleccionar caminar/transporte → calcular tiempo, coste y combustible → reservar viaje → progreso durable → llegada confirmada → habilitar servicios locales. No hay salto instantáneo por cambiar la provincia en una pantalla.

### Ciclo social
Crear publicación con plantilla → revisar contenido → publicar → obtener distribución según calidad/relevancia/seguridad → recibir interacción válida → reputación social → recompensa CUP solo si cumple criterios y existe presupuesto. El número bruto de seguidores no genera dinero por sí solo.

### Ciclo de actualización
Versión nueva → manifiesto de novedades → anuncio con resumen y explicación → actualización gradual del cliente → reconciliación de versión/API → confirmación o rollback. El anuncio se conserva en “Novedades”.

## 5. Orden recomendado de implementación futura

| Etapa | Núcleo | Entrega demostrable |
|---|---|---|
| F0 | especificación, licencias, legal, threat model, economía y benchmarks | documentos aprobados y matriz de trazabilidad |
| F1 | plataforma, cuenta, personaje, PWA básica y observabilidad | acceso estable, perfil y caché segura |
| F2 | mapa 2D, caminar, edificios e interacciones | jugador puede recorrer un distrito y visitar lugares |
| F3 | CUP, Banco, ledger, empleo y necesidades | ciclo de ingreso/gasto reproducible |
| F4 | vivienda, decoración y familia básica | hogar único y permisos de visita |
| F5 | rutas interprovinciales, guagua, carro y combustible | viaje calculado por distancia y medio |
| F6 | empresas, empleo publicado por jugadores y logística provincial | oferta, stock, transporte y venta coherentes |
| F7 | Némesis Social, perfiles compartibles, amistades, grupos, salas de texto, fiestas y dominó | comunidad moderada, privacidad y feed reproducible |
| F8 | Némesis Bank ahorro/préstamos, eventos y gobierno local | solvencia, liquidez, presupuesto y auditoría probados |
| F9 | Radio/licencias, donaciones y NEM | derechos, proveedor y legalidad aprobados; sin pay-to-win |
| F9 | dominó, casino/lotería condicionados y La Calle | ocio probado, con protecciones y puertas legales |
| F10 | panel de administración y operación nacional | observabilidad, simulación de políticas y recuperación |
| Futuro | fábricas por ciudad, viajes al extranjero, puertos, aeropuerto y cadenas nacionales | expansión sin cambiar los contratos centrales |

Este orden es orientativo. La Fase 0 debe verificar que las dependencias técnicas y el coste permiten ejecutarlo; no autoriza empezar F1.

## 6. Contenido mínimo obligatorio de cada función

Cada ficha de función debe responder: **qué es; para qué existe; cómo funciona; quién puede usarla; qué necesita; qué datos modifica; qué cuesta; qué pasa sin conexión; riesgos y abusos; métricas; pruebas; criterios de aceptación; explicación visible al jugador**.

No debe existir una mecánica importante que el jugador no pueda entender. Las fórmulas completas pueden estar en “Cómo funciona”, y la UI puede mostrar un resumen legible y un enlace al detalle.

## 7. Reglas transversales y prohibiciones

- No vender CUP libre; la conversión NEM→CUP-R es unidireccional, restringida y nunca retirable.
- No permitir que NEM compre influencia social, seguidores, alcance, salario, propiedades que produzcan renta, ventajas de combate, acciones de mercado ni probabilidades de casino. Las casas/coches premium no generan renta, carga ni ventaja competitiva sustancial; buffs solo cosméticos o comodidad.
- No permitir apuestas con NEM, premios reales ni retiros.
- No permitir que likes, comentarios, visualizaciones o seguidores se generen desde el propio cliente como prueba de pago.
- No liquidar una nómina, venta o recompensa por una simple notificación visual.
- No aceptar del cliente el kilometraje, combustible, tiempo de llegada o ubicación final.
- No cachear como vigente una disponibilidad de producto, saldo, precio o plaza si la fuente puede haber cambiado.
- No penalizar automáticamente a un jugador por una señal aislada de fraude; preservar evidencia y revisión.
- Las reglas antiabuso deben tener límites, excepciones documentadas y apelación.

## 8. Qué falta decidir

Los parámetros numéricos y decisiones de producto se mantienen como pendientes: topes de recarga NEM; proveedor y países admitidos; edad mínima; límites de gasto; duración de viajes; tasas de consumo de combustible; escalas de energía/ánimo; límite de anuncios; reglas de lotería; porcentaje y presupuesto de recompensas sociales; tipos y precios de vivienda/vehículos; y duración de restricciones de cuentas nuevas.

No rellenar esos huecos con cifras arbitrarias. Diseñar parámetros versionados, después medir prototipos y simular abuso antes de aprobarlos.


## 9. Auditoría integral y dirección visual

La auditoría consolidada está en `docs/23_INTEGRAL_DESIGN_AUDIT_2026-12-02.md`. La dirección visual aprobada está en `docs/24_VISUAL_ART_DIRECTION_AND_ASSET_PIPELINE.md`: Costumbrismo Pixel Caribeño, cámara 2D top-down oblicua 3/4, cuadrícula 16×16 y assets cubanos originales. El benchmark valida motor, rendimiento y legibilidad, no reabre la decisión 2D/cámara. La economía revisada está en `docs/25_ECONOMY_NEM_CUPR_EXCHANGE_AND_MARKETS.md`; motor, IA, NPC y clima en `docs/26_ENGINE_WORLD_SIMULATION_AI_NPC_WEATHER.md`.

Godot 4 es el candidato preferido provisional; Phaser 4 es el segundo candidato por su ventaja web y Defold el tercer comparador ligero. Ningún motor es definitivo antes del benchmark Android/navegador. La dirección 2D oblicua 3/4 está aprobada. Los NPC se simulan jerárquicamente y el clima oficial se integra mediante adaptador INSMET con TTL y fallback. La IA estatal sigue siendo determinista, versionada y auditable.


## 11. Especificaciones canónicas ampliadas

Los requisitos de portada, teléfono y establecimientos se desarrollan en documento 28; misiones, eventos, encuestas y elecciones en 29; vivienda y sistema energético en 30; mercados, impuestos, cadenas, bodega y remesas en 31; servidor, IA, NPC y rendimiento en 32; Dashboard, pagos manuales, donaciones y monetización en 33; manuales en 34; y matriz de coherencia/gates en 35. Estos documentos son parte del alcance de diseño aprobado y no deben duplicarse con reglas diferentes en los módulos anteriores.

El mundo debe formar cadenas de dependencia entre jugadores: cada negocio necesita insumos, proveedores, transporte, clientes, energía, espacio, servicios bancarios y reglas públicas. El Estado mantiene infraestructura, servicios y presupuesto; no reemplaza todos los proveedores ni compra stock infinito. Debe haber alternativas NPC o reservas mínimas para resiliencia ante desconexión de jugadores.


## 12. Especificaciones sociales, bancarias, audio y operación

Fuentes canónicas ampliadas:
- doc 36: perfiles, tarjeta compartible, amistades, grupos, chat, fiestas, regalos, dominó y ranking provincial;
- doc 37: Némesis Bank comercial, cuentas de ahorro, préstamos y reglas de solvencia;
- doc 38: audio ambiental y radio futura, derechos musicales y descarga CDN sin streaming desde el servidor de simulación;
- doc 39: loading, conexión perdida, errores, reconexión y fallback;
- doc 40: Cloudflare Pages staging y separación frontend/backend;
- doc 41: ingresos sostenibles sin pay-to-win;
- doc 42: checklist de preparación y evidencia;
- doc 43: revisión diaria y gobierno documental.

La política CUP-R de docs 25/41 es más estricta que el diseño inicial: solo cosméticos, decoración, coleccionables no comerciables y entretenimiento opcional. No puede pagar transporte, comida esencial, electricidad, préstamos, ahorro, trámites necesarios, anuncios, inventario ni cualquier servicio que libere CUP.

Némesis Bank no es el BCN. El banco es comercial; BCN gestiona política monetaria y supervisión; Tesorería recauda y administra el presupuesto estatal. Ver docs 04 y 37.

## 13. Ciclo nacional de producción y comercio — NC-082

El ciclo canónico es: **recursos/producción primaria → proveedores → fábricas/transformación → almacenes → transporte/distribución → mayoristas y comercios → hogares, empresas y servicios → demanda, ingresos y nuevas órdenes de producción**.

El ciclo integra empleo/salarios, energía, crédito, impuestos, Tesorería, contratación pública, comercio exterior e inversión en capacidad. NPC generan oferta, trabajo, consumo y demanda agregada aun sin jugadores; los jugadores pueden intervenir en cualquier eslabón.

Los activos fabriles de fabricación comienzan estatales según el escenario; los jugadores acceden mediante arrendamientos, concesiones, cooperativas, asociaciones y adquisición progresiva. El stock inicial es finito y versionado. Almacenes y rutas forman parte del modelo base. Mercados tienen reglas/precios por canal y los precios deben poder explicarse desde existencias, demanda, costes, calidad y logística.

Doc 56 especifica el sistema; doc 57 define su implementación. Esta sección supersede diagramas históricos que dejen industria y comercio exterior fuera del ciclo central.
