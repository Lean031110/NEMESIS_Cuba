# 48 — Línea base de implementación y decisiones técnicas cerradas

**Corte de auditoría:** 2026-12-02 (America/Havana).  
**Estado:** BASE DE DISEÑO APROBADA PARA INICIAR IMPLEMENTACIÓN TRAS MIGRACIÓN DE REPOSITORIO.  
**No significa:** servidor, multijugador, pagos, operación, rendimiento o lanzamiento verificados.

## 1. Dictamen

La documentación de producto, economía, social, audio, administración, interfaz y estados de conectividad ya permite iniciar una implementación por módulos. Se cierran aquí las decisiones técnicas que podían resolverse con la prioridad de producto existente. Los valores financieros, legales, geográficos y de capacidad que necesitan evidencia no se inventan: permanecen registrados como gates en el documento 44.

**Estado de migración (2026-12-03):** el corpus documental ya está importado en el repositorio privado `Lean031110/NEMESIS_Cuba`, rama `main`. El repositorio padre `NEMESIS_MCA` conserva el expediente histórico. El código de producción debe desarrollarse únicamente en el repositorio privado; el prototipo original permanece en la rama fuente y no forma parte de esta migración documental.

## 2. Decisiones técnicas cerradas

### 2.1 Cliente y motor de mundo

**Elección: Phaser 4 + TypeScript para el mundo 2D web.** React + Vite se mantiene para portal, teléfono virtual, formularios, paneles, ayuda y Dashboard. Phaser renderiza el mundo y gestiona escenas, cámara, entrada, sprites, animaciones y audio espacial básico. La integración se hace mediante una interfaz pequeña de cliente; React no accede directamente al estado interno del motor.

Motivo: el producto es navegador/PWA mobile-first; Phaser es un framework HTML5 que funciona directamente en navegador, admite WebGL/Canvas, TypeScript e integración con React. Evita añadir una exportación WebAssembly a un producto cuya primera plataforma es web. Godot 4 y Defold quedan como alternativas descartadas para la primera versión, no como dependencias paralelas. No se cambia de motor por gusto: solo se reabre NC-068 si una prueba reproducible en los dispositivos objetivo demuestra que Phaser incumple los mínimos de carga, estabilidad, memoria, temperatura o batería.

El benchmark sigue siendo una puerta de aceptación, no una excusa para mantener tres implementaciones. El primer prototipo de producción usa Phaser; el benchmark compara la escena diseñada, no reescribe el juego en tres motores.

Fuentes oficiales consultadas:
- Phaser 4: https://www.phaser.io/oss/docs
- Instalación y versiones: https://www.phaser.io/oss/docs/phaser/getting-started/installation
- Licencia: https://phaser.io/download/license

### 2.2 Interfaz

**Elección: React + TypeScript + Vite** para las superficies web. La especificación 47 es la única fuente visual canónica. No se permite inventar una segunda navegación, otro catálogo de aplicaciones o una distribución distinta del HUD sin actualizar primero el documento 47 y sus criterios.

El portal público no carga el motor de mundo hasta entrar al juego. El mundo Phaser se carga diferido; el teléfono y los paneles permanecen DOM accesible. No se reconstruyen formularios y tablas dentro del Canvas.

### 2.3 Backend y persistencia

**Elección: Node.js LTS + TypeScript + Fastify + PostgreSQL**, desplegados inicialmente como monolito modular.

- Fastify expone API HTTP versionada y un endpoint WebSocket autenticado.
- PostgreSQL es la fuente persistente de verdad para identidades, estado, inventario, propiedad, ledger, contratos, scheduler y auditoría.
- Las migraciones SQL son versionadas, revisables y compatibles con expand/contract.
- Las transacciones críticas se ejecutan en PostgreSQL con restricciones, control de concurrencia y claves idempotentes.
- El patrón transactional outbox guarda cambio y evento en la misma transacción; inbox/receipts hacen idempotente el consumo.
- Los trabajos programados se guardan en PostgreSQL y se reclaman con bloqueo transaccional (por ejemplo, SKIP LOCKED), reintentos acotados, backoff y dead-letter.
- No se añade Redis, Kafka, Kubernetes ni microservicios al inicio. Se introducen solo si métricas reproducibles demuestran un cuello de botella y existe un plan operativo que justifique el coste.
- El worker de simulación puede correr como proceso separado del mismo monolito y versión de código, con límites explícitos de concurrencia.

No se acoplan reglas de dominio a Fastify, React, Phaser ni al proveedor de hosting. El núcleo de dominio se puede probar sin navegador ni red.

### 2.4 Tiempo real

HTTP es el canal de comandos y consultas. WebSocket transmite eventos/snapshots autorizados, presencia aproximada y cambios visuales. WebSocket no es la fuente de verdad ni transporta la lógica económica. Si falla, el cliente pasa a lectura degradada y usa HTTP para sincronizar; no cambia el resultado de las operaciones.

### 2.5 Infraestructura y despliegue

- Desarrollo: Docker Compose local con API, worker y PostgreSQL; datos sintéticos.
- Preview frontend: Cloudflare Workers Builds + Workers Static Assets, conectados al repositorio privado independiente. Cada push a branch/PR permitido genera una preview aislada; el push siguiente actualiza la preview de esa rama. Workers Builds Free dispone de 3.000 minutos/mes, un build simultáneo y timeout de 20 minutos según documentación oficial consultada.
- CI: GitHub Actions en cada PR para formato, lint, typecheck, pruebas, migraciones y build. En repositorio privado se respeta la cuota incluida del plan.
- Backend de staging: VPS o entorno separado de bajo coste, con base de datos independiente y datos sintéticos. Workers Static Assets solo entrega el frontend; no aloja el scheduler durable, PostgreSQL ni el proceso persistente del MMO.
- Producción: no se configura hasta medir concurrencia, latencia, coste mensual, recuperación y SLO. Una sola instancia no garantiza cero interrupciones.
- Secretos: nunca se empaquetan en el frontend ni en variables públicas tipo VITE_. Preview y producción usan secretos y bases de datos separados.

Cloudflare recomienda Workers Builds para nuevas aplicaciones conectadas a Git. El plan Free consultado ofrece 3.000 minutos de build al mes, un build simultáneo y timeout de 20 minutos. GitHub recibe checks y comentarios; Worker Previews crean URL aislada por branch y se actualizan en cada push. Requiere Wrangler 4.135.0 o posterior y configuración de preview independiente. Fuentes: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/ ; https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ ; https://developers.cloudflare.com/workers/previews/ ; https://developers.cloudflare.com/workers/static-assets/

## 3. Repositorio y licencia

El producto de producción reside en el repositorio GitHub **privado e independiente** `Lean031110/NEMESIS_Cuba` (verificado el 2026-12-03; rama predeterminada `main`). La propiedad intelectual del juego será reservada por el titular; no se publicará una licencia abierta por defecto. El repositorio privado no sustituye una decisión explícita de licencia, términos de usuario final ni asesoría jurídica.

El agente debe:
1. comprobar que el repositorio privado existe y tiene acceso;
2. copiar el corpus documental canónico y el inventario de licencias;
3. conservar este repositorio público como historial/documentación de referencia, sin añadir allí backend ni secretos;
4. migrar el prototipo solo como referencia y auditar cada fragmento antes de reutilizarlo;
5. iniciar el desarrollo en ramas feature del repositorio nuevo, con main protegida;
6. abrir PRs y no fusionar ni publicar producción sin revisión.

Si el agente no puede acceder al repositorio privado `Lean031110/NEMESIS_Cuba`, no debe iniciar código de producción en el repositorio público. Debe informar el bloqueo de acceso y continuar solamente con tareas independientes no bloqueadas.

## 4. Límites entre cliente y servidor

| Responsabilidad | Cliente web | Servidor |
|---|---|---|
| Renderizar mapa, sprites, UI y animaciones | Sí | No |
| Entrada de teclado/toque y cámara | Sí | Valida intención y posición resultante |
| Posición final, colisiones críticas y viajes | No decide | Autoridad |
| CUP, NEM, CUP-R, inventarios y propiedades | Nunca decide saldo/resultado | Autoridad transaccional |
| Empleo, nómina, impuestos, préstamos | Solo presenta y solicita | Calcula y registra |
| NPC, economía, electricidad y scheduler | Presentación/interpolación | Simulación por eventos y lotes |
| Feed, anuncios y rankings | Presentación | Reglas, orden y elegibilidad |
| Caché y borradores | Sí, sin confirmar | Sincroniza y decide |
| Audio local/CDN | Reproduce assets autorizados | Entrega catálogo/derechos, no retransmite música por usuario |

El cliente envía comandos con actor/sesión, versión esperada, idempotency key y parámetros de intención. El servidor vuelve a validar identidad, permiso, propiedad, ubicación, estado, límites y precio. Nunca acepta saldo final, impuesto, comisión, ganador, inventario final, posición confirmada o recompensa elegidos por el cliente.

## 5. Módulos y dueño de cada dato

El monolito se organiza por dominios con esquemas/servicios y propietarios de escritura definidos. Otros módulos consultan contratos o emiten comandos; no escriben tablas ajenas.

1. Identidad y sesiones: cuenta, credenciales, MFA de administración, sesiones y recuperación.
2. Personajes y perfiles: avatar, atributos, privacidad por campo, tarjeta compartible.
3. Mundo y geografía: territorios, ciudades, barrios, edificios, chunks, puertas y unidades.
4. Movimiento y transporte: posición confirmada, rutas, cola de viaje, tarifas y combustible.
5. Tiempo y scheduler: periodos diarios/semanales, turnos, remesas, bodega, vencimientos y eventos.
6. Ledger: único dueño de asientos y saldos CUP/NEM/CUP-R; doble partida, monedas separadas, inmutabilidad y conciliación.
7. Red bancaria Némesis Bank: 15 bancos provinciales y una institución bancaria territorial equivalente para Isla de la Juventud; cada uno administra sus clientes y conserva libro, balance, depósitos, cartera, liquidez y riesgos propios. Ninguno altera asientos directamente.
8. Banco Central Némesis: autoridad monetaria única; reglas, reservas, bandas, límites, supervisión de los 16 bancos territoriales y compensación/liquidación interbancaria. No gestiona depósitos minoristas.
9. Tesorerías: una Nacional, 15 provinciales y una territorial equivalente para Isla de la Juventud; cada una mantiene presupuesto y libro fiscal separados de los bancos.
10. Gobierno: un Gobierno Central y un gobierno autónomo por cada provincia; Isla de la Juventud tiene administración territorial equivalente y conserva su condición de municipio especial. Las competencias locales están limitadas por el marco nacional.
10. Trabajo y formación: ofertas, requisitos, contratos, turnos, nóminas y progresión.
11. Necesidades y hogar: energía, ánimo, salud ficticia, descanso, comida y consumo de vivienda.
12. Vivienda y catastro: edificio compartido, unidad individual, alquiler/propiedad, permisos, escrow y transmisión.
13. Red eléctrica: generación regional, subestaciones, circuitos, medidores, tarifas, averías y recuperación.
14. Empresas y suministro: proveedores, producción, inventario, sucursales, contratos y transporte de carga.
15. Mercados: Revolico clasificados, transacciones P2P con escrow, Mercado Estatal y alquileres.
16. Misiones y progresión: objetivos, prerequisitos, estados, recompensas presupuestadas y legado.
17. NPC/Estado inteligente: rutinas, economía agregada, IA determinista y reglas versionadas.
18. Comunidad: amistades, grupos, chats, fiestas, dominó, regalos y límites antiabuso.
19. Red social: posts, comentarios, reacciones, algoritmo orgánico, campañas patrocinadas y moderación.
20. Gobierno y rankings: encuestas, elecciones ficticias, presupuesto comunitario y contribución provincial.
21. Contenido y audio: catálogo de assets, sonidos, estaciones, permisos y CDN.
22. Administración y soporte: Dashboard, roles, noticias, reportes, incidentes, sanciones, appeals y auditoría.
23. Monetización: solicitudes manuales NEM, donaciones, cosméticos, radio y campañas reales detrás de gates.

Cada módulo debe entregar la ficha y contratos del documento 45, el manual asociado al documento 34, migraciones, pruebas y feature flag. No se permiten tablas compartidas con varios dueños.

## 6. Reglas funcionales que no se deben reinterpretar

- Las fachadas exteriores son compartidas. La vivienda de cada usuario es una unidad existente con interior privado instanciado; visitas solo por permiso. No generar una fachada nueva por jugador.
- Cada ciudad debe tener los servicios esenciales definidos en 28. La densidad y catálogo se amplían por lotes, sin inventar inventarios geográficos oficiales.
- Revolico solo publica clasificados informales. La negociación se cierra en un flujo P2P separado con escrow, entrega, disputa y recibo.
- Mercado Estatal es compra formal del Estado: precio fijo visible, cupo/calidad, presupuesto finito y necesidad configurada. No compra infinitamente ni garantiza vender todo.
- Compraventa de casa: reserva, validación, escrow, transferencia única e impuesto al cerrar. La tasa/base/sujeto siguen pendientes de simulación y configuración; no hardcodear.
- Cada cadena de suministro define proveedor, insumo, precio, inventario, transporte, tiempo, merma, factura e impuestos. NPC/reserva estatal amortiguan la ausencia de jugadores, sin borrar la dependencia comercial.
- La remesa se presenta cada tres horas y vence 30 minutos después; se recoge en Correos, no acumula y representa apoyo de un familiar en el exterior. El importe es pequeño/limitado por diseño y queda pendiente de simulación; se financia desde una cuenta explícita de remesas/entrada externa del mundo, con techo de emisión, elegibilidad y anti-multi-cuenta. No es ingreso dominante ni puede convertirse en NEM.
- Los mandados de bodega se renuevan cada siete días; el contenido depende del catálogo, hogar, stock y reglas de entrega. Todo periodo tiene ID único y job idempotente.
- La red eléctrica se simula por balance de capacidad y demanda por circuito; no por física de cables. El apagón afecta humor/confort y funciones no esenciales, con alternativas solares/baterías. Nunca obliga a pagar para evitar un castigo irreversible.
- Sueño en cama recupera hasta 100% y permite tres sesiones completas por día de juego. Siesta de 30 s recupera parcialmente; desde el cuarto uso su rendimiento decrece. Sofá ilimitado y de recuperación menor por tiempo efectivo. Café/energizante son consumibles equilibrados. Sin avanzar el reloj global.
- Viaje muestra ruta, tramos, ETA, coste, promociones y estado. El tiempo máximo real es 180 s; el minijuego es opcional y no entrega ventajas económicas.
- Las tarjetas públicas de perfil muestran solo campos elegidos expresamente: username, avatar, biografía, hitos/logros y enlaces públicos aprobados. Nunca exponen dinero, depósitos, deuda, correo, teléfono, dirección, unidad de vivienda ni ubicación precisa.
- El feed prioriza contenido reciente/relevante, relaciones, proximidad y tendencias auténticas. Campañas pagadas se etiquetan patrocinadas y abren distribución fuera de la zona; el pago no compra seguidores ni influencia resultados competitivos. Un post puede volverse tendencia orgánicamente.
- Regalos y transferencias entre jugadores tienen límites por cuenta, edad/antigüedad, destinatario, ventana, riesgo y presupuesto; no sirven para blanquear CUP ni mover NEM/CUP-R.
- Elecciones son ficción del juego, voto secreto, calendario y elegibilidad públicos, protección contra coerción y auditoría. Los cargos comunitarios no pueden tocar ledger, sancionar cuentas ni decidir apelaciones.
- Ranking provincial mide contribuciones validadas y normalizadas por población/actividad; no se reduce a CUP total. Pesos transparentes, anti-farming y recompensas cosméticas/comunitarias no transferibles.
- Radio tiene al menos una emisora gratuita. Estaciones opcionales de pago/alquiler solo venden acceso a contenido de audio, no ventajas. El backend entrega playlist/metadatos; el cliente obtiene archivos desde CDN y los cachea. Cada pista exige derechos verificables de composición, grabación/master, videojuego, radio, territorio, plazo y distribución.
- Sonidos ambientales propios o con licencia compatible se guardan localmente/CDN; no se transmite audio continuo a través del servidor de simulación.
- Las compras NEM manuales quedan en solicitud pendiente hasta que el administrador verifique el pago fuera del juego y apruebe. Acreditación una sola vez mediante ledger idempotente. Transfermóvil no está integrado y no se presume API pública.
- Donaciones no otorgan NEM, poder, prioridad, votos, visibilidad ni premios; muestran finalidad, estado y política de devolución. No se habilitan sin ruta legal/proveedor admisible.
- Las misiones/eventos diarios son opcionales y no castigan ausencias, ni usan rachas punitivas, FOMO coercitivo, anuncios intrusivos o recompensas aleatorias pagadas.

## 7. Economía y fuentes/sumideros

Cada flujo CUP incluye cuenta emisora, cuenta receptora, presupuesto o contrapartida, límite por periodo, condición de elegibilidad, asiento, reverso, auditoría y prueba de inflación. No existe comando genérico para editar un saldo.

- CUP libre: moneda simulada principal.
- NEM: saldo premium separado; compra real apagada por defecto.
- CUP-R: conversión unidireccional NEM→CUP-R con catálogo no comerciable, cosmético/entretenimiento opcional y sin sustitución de gastos CUP.
- Ninguna moneda se mezcla en un asiento.
- Ingresos de nómina, remesa, misiones, compras estatales o eventos salen de cuentas explícitas; la Tesorería y BCN no son saldos infinitos.
- Impuesto de propiedad, electricidad, alquiler, precios de bodega, salarios, remesa, límites sociales, préstamos e intereses siguen PENDING hasta simulación. No se completan por intuición.
- Los préstamos son deuda contractual en CUP con evaluación determinista, límite de exposición y provisión; nunca se ofrecen para comprar NEM, apuestas o moneda premium. La cuenta de ahorro empieza sin intereses. El interés futuro requiere fuente de financiación.
- La progresión gratuita debe permitir todos los sistemas centrales. Los productos premium no pueden ahorrar costes CUP necesarios ni crear rentas, más capacidad, producción, velocidad, inventario, protección, alcance comercial, ventaja electoral o probabilidades.

## 8. NPC e IA de simulación

- NPC cercanos: máquinas de estado/rutinas deterministas, navegación solo cerca del jugador, necesidades simplificadas y acciones observables.
- NPC de la ciudad: agenda/eventos por lotes y resultados agregados por barrio.
- Población nacional: tablas estadísticas y simulaciones agregadas; no entidades activas por persona ni ticks por frame.
- El scheduler produce decisiones reproducibles a partir de semilla, estado, versión de reglas y ventana temporal.
- IA estatal: módulos de abastecimiento, energía, transporte, presupuesto, clima y eventos con límites; toda acción económica pasa por el ledger.
- LLM opcional solo para redacción/diálogo ambiental controlado, con filtro y contenido preaprobado. No controla precio, dinero, sanción, elección, propiedad ni política.
- Toda decisión automática registra regla/model version, inputs mínimos, resultado, razón y correlation ID.

## 9. Seguridad, resiliencia y datos

- Deny-by-default; autorización por objeto y por operación en HTTP y WebSocket.
- Sesiones seguras, hashing moderno de contraseñas con biblioteca mantenida, MFA obligatorio para roles administrativos, RBAC/ABAC y separación de funciones.
- Rate limits por identidad, sesión, endpoint y riesgo; protección CSRF/XSS/SQLi/SSRF/IDOR/replay y abuso de WebSocket.
- Acciones sensibles con idempotencia, expiración, optimistic version/locking, confirmación y recibo.
- Logs estructurados saneados; nunca passwords, tokens, cookies, datos bancarios completos, mensajes privados ni PII innecesaria.
- Telemetría cliente opcional con consentimiento/aviso, retención mínima y botón de reporte. Incidentes agrupados y deduplicados; crash no banea.
- Reconexión con cursor confirmado, snapshot/delta y reconciliación idempotente. Operación crítica offline queda pendiente y no aparece como aceptada.
- Backups cifrados, restore drills, RPO/RTO medidos antes de producción; migraciones y rollback probados.

## 10. Calidad y pruebas

“100% de funcionalidades probadas” significa que el 100% de los criterios de aceptación de cada historia tiene al menos una prueba trazable; no significa que 100% de cobertura de líneas demuestre ausencia de errores.

Mínimos:
- Unitarias para reglas y estados.
- Property-based/fuzz para ledger, moneda, límites, idempotencia y parsing.
- Contract tests para API, eventos y schemas.
- Integration tests con PostgreSQL real efímero para transacciones, locks, outbox y scheduler.
- Migration tests desde base vacía y desde la versión anterior.
- E2E Playwright para flujos críticos y todos los viewports principales.
- Tests de seguridad: permisos cruzados, IDOR, replay, rate abuse, CSRF/XSS, input inválido y cliente manipulado.
- Load/soak/chaos: concurrencia, desconexión, caída de worker, DB lenta, reintentos, cola acumulada, despliegue y recuperación.
- Visual regression y accesibilidad automatizada/manual para el doc 47.
- Prueba física en Android modesto y navegadores móviles antes de aprobar motor/performance.
- Objetivo inicial: ≥85% statement coverage general y ≥95% en dominio crítico (economía, identidad/permisos, scheduler y propiedad); además, todos los invariantes críticos deben tener pruebas positivas, negativas y de concurrencia. Si una cobertura no es viable, se documenta y no se falsea.
- Cada requisito del backlog lleva IDs de tests y evidencia; NOT TESTED no se convierte en PASS.

## 11. Orden de implementación obligatorio

1. Repositorio privado independiente ya creado; faltan decisión de licencia/avisos, estructura de producción, protección de ramas y CI.
2. Modelo de datos, contratos, migraciones y núcleo de reglas puro.
3. Identidad/sesiones, seguridad, permisos, auditoría y telemetría.
4. Ledger autoritativo, doble partida, idempotencia real, reconciliación y simulador de economía.
5. Scheduler durable, outbox/inbox, reloj, recuperación tras caída y tareas periódicas.
6. API/WebSocket, snapshots/deltas, reconexión y cliente degradado.
7. Cliente React/Phaser: portal, carga, HUD, teléfono y un distrito compacto.
8. Autoridad de movimiento, colisiones, fachadas compartidas, interiores privados y NPC cercanos.
9. Bucle jugable: necesidades, descanso, empleo, nómina, banco básico y bodega/mercado de NPC.
10. Vivienda/propiedad, energía doméstica y apagones.
11. Empresas, inventario, proveedores, logística, Revolico, P2P escrow y Mercado Estatal.
12. Transporte, remesas y mandados con pruebas de estabilidad económica.
13. Misiones/eventos y progreso a largo plazo.
14. Social, perfiles, feed, amigos, grupos, chat, fiestas y dominó con moderación.
15. Encuestas, elecciones ficticias y ranking provincial.
16. Ahorro, préstamos y herramientas económicas avanzadas tras simulación.
17. Dashboard de administración y herramientas operativas completas.
18. Radio, monetización real, solicitudes NEM y donaciones solo cuando gates legales/proveedor/derechos se aprueben.
19. Expandir mapa, municipios, servicios, contenido, rendimiento y carga por lotes.

No se desarrolla primero el contenido fácil para postergar la base. Tampoco se construyen todos los módulos simultáneamente: cada bloque termina con contratos, pruebas, manual, evidencia y aceptación antes de integrar el siguiente.

## 12. Estado del prototipo preexistente

El prototipo React/Canvas descrito en el documento 46 es una demostración local útil, no una base de MMO validada. No tiene servidor, auth, PostgreSQL, sincronización, cuentas multiusuario, permisos, panel ni red. Su GameWorld muta estado en el navegador y localStorage es editable por el jugador. El ledger local no cumple todavía el contrato idempotente de retorno del resultado previo y el constructor de snapshots no valida rigurosamente los datos.

Se conserva como referencia visual y funcional. El agente hará una evaluación archivo por archivo. Reutilizar únicamente código aislado cuya semántica, pruebas, licencia y frontera de seguridad se demuestren; reescribir la autoridad de dominio en el servidor. No borrar el prototipo antes de documentar qué se rescata y por qué.

## 13. Gates que se mantienen abiertos deliberadamente

- Verificar acceso del agente, protección de `main`, licencia/avisos y CI en el repositorio privado.
- Elegir y documentar licencia/avisos comerciales definitivos y política de contribución.
- Revisar legalidad, proveedores, territorios, fiscalidad, reembolsos y canal de distribución antes de cualquier pago/donación.
- Obtener derechos de música por pista y territorio antes de radio comercial.
- Verificar política de edad, privacidad, chat, relaciones, elecciones ficticias y moderación.
- Incorporar inventario municipal/geográfico con fuente, fecha y licencia.
- Simular salarios, precios, impuestos, remesas, préstamos, ahorro, energía y recompensas antes de activar economía amplia.
- Medir FPS, memoria, batería, carga, latencia, concurrencia y coste de hosting en hardware real.
- Probar recuperación de datos, respuesta a incidentes y soporte antes de producción.

Estos gates no bloquean el desarrollo de infraestructura genérica ni la lógica con datos TEST_ONLY; sí bloquean la activación de las funciones afectadas.

## 14. Regla final de autoridad documental

- docs/README.md es el índice.
- DECISION_LOG.md conserva decisiones y supersesiones.
- Documento 47 gobierna interfaz.
- Documento 44 gobierna parámetros.
- Documento 45 gobierna contratos de módulos.
- Documento 42 gobierna el estado de implementación.
- Documento 46 describe únicamente el prototipo local.
- Documento 48 fija esta línea base técnica y el orden de trabajo.
- Documento 49 es el prompt operativo para el agente.

Ante cualquier contradicción, registrar el hallazgo, identificar la regla más reciente y actualizar la fuente secundaria. No inventar un comportamiento para “hacer que compile”.

### Actualización NC-098 (2026-12-05)

El modelo territorial-institucional obligatorio y la separación de libros/moneda se especifican en `docs/architecture/63_PROVINCIAL_GOVERNANCE_BANKING_AND_ECONOMY.md`. Los objetivos de cada release de producto están en `docs/planning/64_GAME_RELEASE_ROADMAP.md`. El modelo se diseña desde el ledger inicial: `institution_id`, `territory_id`, `ledger_book_id`, conciliación por libro y liquidación interbancaria mediante BCN. CUP es una sola moneda nacional; los libros y balances de las 16 instituciones bancarias territoriales y de las tesorerías se mantienen separados. La implementación permanece pendiente de los gates técnicos de Fase 1 y Fase 2.
