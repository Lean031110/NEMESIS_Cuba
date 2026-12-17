# 23 — Auditoría integral de coherencia y diseño

> **HISTORICAL_SNAPSHOT — auditoría de diseño F0 (2026-12-02).** Conserva el análisis de riesgos y recomendaciones iniciales; algunas propuestas fueron aprobadas, modificadas o supersedidas posteriormente. Para decisiones actuales consulta `docs/DECISION_LOG.md`, para el mapa de fuentes `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md`, y para el estado implementado `docs/status/CURRENT_STATUS.md`.

**Fecha:** 2026-12-02. **Estado:** auditoría documental F0; no autoriza implementación.

## Dictamen ejecutivo

La visión es viable como juego web 2D persistente si se construye por capas. Hay cinco riesgos estructurales: (1) NEM convertible en CUP restringido y bienes premium funcionales puede generar pay-to-win, arbitraje y exposición legal; (2) alcance desbordado: ciudad caminable, economía nacional, NPC, familias, fábricas y red social no caben en el primer prototipo; (3) simular todos los NPC cada frame es inviable; (4) datos meteorológicos externos pueden faltar o quedar obsoletos; (5) las recompensas, referidos, ruleta y robos crean vectores de farming y abuso.

**Recomendación:** cerrar F0 y construir primero un vertical slice de un distrito, no el país entero. Antes de activar NEM, casino o recompensas, probar ledger, seguridad, economía y legalidad.

## Matriz de coherencia

| Dominio | Dependencias | Invariante | Riesgo |
|---|---|---|---|
| Identidad | cuenta/personaje/consentimiento | no se crean identidades extra para farmear | multi-cuenta |
| Movimiento | mapa/rutas/colisiones/servidor | cliente no declara posición final | teleport |
| Interiores | portales/escenas/permisos | no revela interiores privados | privacidad |
| Vida | reloj/necesidades/salud | desconexión no causa daño irreversible | presión de conexión |
| Familia | edad/consentimiento/herencia | cuenta persiste tras muerte del personaje | pérdida de progreso |
| Negocios | licencia/formación/local/ledger | todo local tiene inventario y cuentas | negocio fantasma |
| Comercio | stock reservado/entrega/ledger | una unidad no se vende dos veces | duplicación |
| CUP | ledger/tesorería/banco | toda emisión tiene motivo y asiento | inflación |
| NEM | pagos/recibos/wallet | webhook no acredita dos veces | fraude |
| CUP-R | conversión/CADECA/catálogo | no es transferible ni retirable | arbitraje |
| Social | moderación/ranking/presupuesto | métricas falsas no generan premios | bots |
| NPC | horarios/nodos/scheduler | fuera de pantalla no usa tick por entidad | CPU |
| Clima | adaptador/estación/TTL | dato caducado no se presenta como actual | dato falso |
| IA estatal | datos/políticas/ledger | decisiones reproducibles y autorizadas | opacidad |
| Administración | RBAC/doble aprobación/auditoría | no se borra trazabilidad | abuso interno |
| PWA | caché/sincronización/versiones | cliente offline no confirma transacciones | doble gasto |

## Monedas y tipo de cambio: rediseño

Se propone tres saldos:
- **CUP libre:** moneda principal ficticia; transferible según límites y reglas.
- **NEM:** moneda premium adquirida mediante compra real cuando proveedor, territorio y distribución sean legalmente admisibles.
- **CUP-R:** saldo denominado en CUP, generado al convertir NEM en la CADECA del juego; solo paga categorías permitidas por catálogo. No es efectivo, no se retira, no se transfiere entre jugadores y no paga salarios, impuestos, apuestas, capital productivo, inventario revendible ni activos que generen renta.

La conversión es unidireccional NEM→CUP-R. No hay CUP→NEM, CUP-R→CUP, retiro ni conversión a dinero real. El usuario ve tasa, spread, límites, vigencia, saldo resultante y restricciones antes de confirmar.

### Tasa automática/manual
Automática: cesta fija de precios NPC, índice de poder adquisitivo ficticio, promedio móvil de 7 días, banda máxima por periodo, spread visible, límites por cuenta y revisión de reservas/consumo CUP-R. No usar el total de CUP como única variable: podría manipularse con emisión o acaparamiento.

Manual: dos aprobadores con permisos separados, motivo, fecha efectiva, aviso público, auditoría y prohibición de retroactividad. La CADECA de todas las ciudades consulta un servicio nacional único; no hay arbitraje por tasas locales distintas. Cotización breve, idempotencia y asiento contable atómico.

**Riesgo pay-to-win:** casas y carros NEM no deben generar renta, capacidad de carga, producción, velocidad sustancial, probabilidades ni acceso exclusivo a recursos escasos. Buffs comprados solo cosméticos o comodidad no competitiva. Cualquier ventaja funcional requiere decisión separada; recomendación: no incluirla.

## Mercados y empresas
Separar: (1) clasificados tipo Revolico, que solo publican anuncios; (2) mercado entre jugadores con escrow CUP, stock único, reserva, entrega y disputa; (3) compra estatal/NPC con presupuesto y necesidad finitos; (4) alquiler con contrato, depósito, plazo, daños, mantenimiento y devolución. El feed social enlaza un listing único; no crea stock duplicado.

Regla solicitada como progresión ficticia del juego, no como resumen de la ley cubana: TCP inicia con máximo 3 negocios/locales activos. Para ampliar, hitos de contabilidad, impuestos, capital, empleados, reputación, plan y formación, y conversión a MiPyME ficticia. Categorías técnicas requieren título o responsable cualificado. Cadenas: matriz y sucursales con inventario, gerente y resultados separados/consolidados. La ciudad/provincia ofrece catálogo según demanda, recursos e infraestructura.

## Edad, familia y sucesión
Edad inicial 18–25. La idea de un año de juego cada dos días reales queda como parámetro de prototipo, no constante. Solo adultos pueden iniciar relaciones románticas; consentimiento bilateral y posibilidad de terminar. Hijos son NPC dependientes; solo se vuelven elegibles como herederos/personajes cuando alcanzan adultez ficticia. La muerte del personaje no borra cuenta ni historial: el jugador elige sucesor elegible y se conserva legado. Enfermedades y muerte deben ser explicables, tratables y no castigos aleatorios injustos. Limitar herederos/beneficios para evitar farming.

## Robo, La Calle y emergencias
El robo a jugadores solo afecta CUP libre llevado encima, nunca banco, NEM o CUP-R. El 30% es techo absoluto por incidente, no premio garantizado. Requiere cooldown, requisitos, zonas seguras, protección de novatos, anti-acoso y validación de presencia. Detección, testigos, denuncia e investigación son resultados del servidor. Denuncia no equivale a culpabilidad; multas requieren evidencia, reglas y apelación. Misiones de banco/asalto/carterismo son escenarios ficticios abstractos, no instrucciones delictivas reales.

La app de emergencia separa denuncia de conducta, estafa/transacción, bug/soporte y cuenta comprometida. Cada caso recibe ID, estado, evidencia mínima, privacidad y apelación.

## Recompensas
Recompensa diaria con presupuesto CUP y sin castigar ausencias. Ruleta gratuita, sin giros NEM ni dinero real; probabilidades públicas y premios controlados. Referidos se pagan solo tras hitos legítimos distribuidos en varios días, nunca por registro aislado. Topes, revisión y detección de granjas. Misiones repetibles con límites y fuentes/sumideros conocidos.

## Clima, eventos y encuestas
INSMET es fuente primaria a investigar; no asumir API pública estable ni permiso de reutilización. Adaptador con provincia/estación, observación o pronóstico, timestamp, calidad y TTL. Modos automático (dato oficial fresco), simulado (estacional y determinista) y manual (override con autor, motivo, vigencia). Prioridad: override temporal > oficial fresco > simulado. Dato vencido nunca se presenta como actual. Al principio lluvia es visual y modifica rutinas leves, no economía/salud.

Eventos tienen borrador, revisión, calendario, presupuesto, público, reglas, cierre y rollback. Encuesta semanal con pregunta clara, privacidad, resultados agregados y respuesta pública del gobierno del juego. No es vinculante salvo regla y presupuesto explícitos.

## Protección de interfaz
Acciones reversibles permiten deshacer. Dinero, compra, venta, transferencia, publicación de alto impacto, herencia, contrato, sanción y destrucción muestran resumen y requieren confirmación. Operaciones críticas usan idempotency key, expiración, reautenticación si procede y recibo; doble toque no duplica.

## Orden de construcción
1. F0: decisiones, legalidad, licencias, economía y benchmarks.
2. F1: cuenta, personaje, servidor autoritativo, observabilidad y PWA base.
3. F2: motor 2D, distrito, movimiento, colisiones, interiores y NPC cercanos.
4. F3: CUP ledger, inventario, empleo, tienda NPC y necesidades.
5. F4: vivienda, negocios iniciales y mercado protegido.
6. F5: transporte y logística provincial.
7. F6: NPC agregados nacionales, clima, eventos y gobierno.
8. F7: social, clasificados, notificaciones y anuncios.
9. F8: familia, edad, sucesión y La Calle.
10. F9: NEM/CUP-R tras legalidad, seguridad y balance.
11. F10: expansión de ciudades, fábricas y comercio internacional.

## Gates antes de F1
Modelo de monedas probado; mercados y propiedad definidos; threat model revisado; benchmark motor/móvil; vertical slice; contratos NPC/clima/scheduler; política de edad/familia/sucesión; licencias registradas; coste estimado para 100/500/1000 concurrentes. No empezar por trading, casino, NEM, NPC nacionales o red social.

## Auditoría complementaria tras la ampliación documental 28–35

La auditoría ampliada se consolida en documento 35. Los puntos siguientes deben comprobarse durante el vertical slice:

- La fachada exterior es compartida y la vivienda interior instanciada por unidad; la propiedad se bloquea de forma transaccional.
- Revolico no es un marketplace que crea stock: es un clasificado. Mercado Estatal es compra institucional de precio fijo y cupos.
- La electricidad no se calcula con física detallada: se usa un balance de capacidad/demanda por nodos y circuitos, con prioridades y recuperación.
- Cada fuente de CUP, incluida remesa, nómina o recompensa, tiene origen, presupuesto/contrapartida y asiento.
- Los NPC fuera de pantalla se simulan por eventos y agregados; el cliente no procesa el país.
- Las elecciones son una mecánica ficticia con poderes limitados, voto secreto y auditoría.
- El pago NEM manual y las donaciones no acreditan nada hasta confirmación autorizada; la integración Transfermóvil no está probada.
- Las campañas de anuncios CUP son sumideros ficticios; no deben contabilizarse como ingresos reales del operador.
- Los manuales se escriben en paralelo a la implementación y reflejan versión de reglas.

No se ha realizado implementación, benchmark de cliente/servidor, prueba de carga, pentest, prueba de recuperación de backups ni revisión legal completa. El proyecto continúa en F0.


## Auditoría complementaria 36–43

La segunda ampliación incorpora:
- Social graph con perfiles privados por campo, tarjetas compartibles, amistades mutuas, bloqueo/reportes, grupos, salas de texto, fiestas, dominó y rankings regionales.
- Banco comercial, cuenta corriente/ahorro, préstamos y BCN/Tesorería separados.
- Radio como entretenimiento futuro; derechos de composición/master, permisos de videojuego/radio, CDN y caché local.
- Estados de carga, red degradada, pérdida de conexión, errores por código, reconexión con backoff y bloqueo de operaciones offline.
- Cloudflare Pages para previews automáticas del futuro cliente web; frontend estático separado del backend MMO; Vercel Hobby no se recomienda para el producto comercial.
- Monetización por cosméticos, contenido/experiencias opcionales, radio licenciada, donaciones y patrocinio admisible; CUP-R estrictamente no productivo/no sustitutivo.
- Checklist de implementación y política diaria de no marcar VERIFIED sin pruebas.

### Riesgos añadidos
1. **Privacidad de tarjeta pública:** nunca exponer saldo, ahorro, deuda, ubicación exacta o PII; campos seleccionables y regeneración de caché al cambiar privacidad.
2. **Abuso social:** multi-cuenta, spam, acoso, suplantación, campañas coordinadas y lavado por regalos/transferencias; bloquear, limitar, registrar y apelar.
3. **Crédito:** préstamos o interés de ahorro pueden crear CUP sin respaldo; modelar liquidez, cartera, provisiones, impagos y reservas; detener originación con circuit breaker.
4. **Radio:** licencias de “streaming” no equivalen a permisos para integrar canciones en un videojuego; no integrar catálogo comercial sin derechos sobre composición y grabación.
5. **Conectividad:** desconexión durante operación nunca puede duplicar pago, voto, mensaje, compra, remesa o viaje.
6. **P2W indirecto:** un artículo pagado que ahorra CUP necesario también da ventaja económica aunque no se pueda vender; prohibir sustitución de gastos necesarios.
7. **Staging:** previews usan datos sintéticos, secretos y backend de staging; no conectar por defecto a cuentas/moneda de producción.

No se ha implementado ni probado ninguno de estos sistemas. Las especificaciones y referencias no constituyen release readiness.
