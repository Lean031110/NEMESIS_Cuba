# Investigación complementaria — ampliación de NÉMESIS CUBA

**Fecha de consulta:** 2026-12-02  
**Propósito:** respaldar decisiones sobre PWA offline, almacenamiento, seguridad, pagos premium, apuestas simuladas y assets.  
**Limitación:** esta nota no es asesoría legal, auditoría de seguridad ni validación de una implementación.

## 1. PWA y modo offline

### MDN — Offline and background operation
https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation

Un service worker puede interceptar peticiones y responder desde caché, con estrategias como cache-first o network-first. Esto permite que el shell y recursos estáticos sigan disponibles sin red. Las estrategias deben elegirse según la frescura requerida.

**Aplicación:** cachear interfaz y assets; marcar datos dinámicos como potencialmente antiguos; no tratar como confirmada ninguna operación de economía desde el dispositivo.

### MDN — Caching
https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching

La caché local mejora disponibilidad y rapidez, pero introduce riesgo de datos desactualizados. No es apropiada para todos los tipos de petición, especialmente las escrituras.

**Aplicación:** no almacenar respuestas de mutación como si fueran estado actual. Validar escrituras contra el servidor y revalidar tras reconexión.

### MDN — Storage quotas and eviction criteria
https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria

El almacenamiento web tiene cuotas y los datos son best-effort por defecto; el navegador puede desalojarlos según disponibilidad, cuota o decisión del usuario. Existe una API para solicitar persistencia, pero no se debe asumir que todos los navegadores la concederán.

**Aplicación:** la caché offline es temporal y reemplazable; el servidor es la fuente de verdad. Mostrar que el navegador puede limpiar datos locales.

### MDN — IndexedDB
https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Basic_Terminology

IndexedDB sirve para datos estructurados del lado del cliente, pero no implementa sincronización con el servidor por sí misma y los datos pueden borrarse por el navegador, modo privado, cuota o corrupción.

**Aplicación:** desarrollar un protocolo de sincronización propio con IDs idempotentes, versionado, expiración, resolución de conflictos y estado de confirmación del servidor.

## 2. Seguridad y autorización

### OWASP Authorization Cheat Sheet
https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html

OWASP recomienda denegar por defecto y comprobar permisos en cada petición. Ocultar controles en la interfaz no constituye autorización.

**Aplicación:** cada endpoint y mensaje WebSocket valida identidad, permiso, propiedad, ubicación, versión y reglas de negocio en el servidor.

### OWASP Logging Cheat Sheet
https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html

OWASP describe la importancia de registros de aplicación para investigar incidentes, protegerlos contra manipulación y accesos no autorizados, evitar registrar secretos/datos sensibles y limitar retención.

**Aplicación:** separar logs operativos, auditoría contable y eventos de seguridad; aplicar control de acceso, detección de manipulación, retención definida y alertas.

## 3. Pagos premium y azar

### Apple — App Review Guidelines
https://developer.apple.com/app-store/review/guidelines/

La sección 3.1.1 contiene reglas sobre compras integradas, monedas virtuales adquiridas y mecanismos de artículos aleatorios. La sección 5.3 agrupa juegos, gambling y loterías y exige revisar obligaciones legales y condiciones de distribución.

**Aplicación:** NEM, si se ofrece dentro de una app iOS, requiere revisar mecanismos de compra exigidos por Apple y reglas de la moneda adquirida. La existencia de NEM recargable impide tratar casino/lotería como un módulo trivial; separar NEM de apuestas y someter la función a revisión jurídica y de plataforma.

### Google Play — Real-Money Gambling, Games, and Contests
https://support.google.com/googleplay/android-developer/answer/9877032?hl=en

La política diferencia ofertas permitidas bajo requisitos de licencia/edad/territorio de otras formas de apuestas que utilizan dinero real o artículos comprados para competir por premios de valor real.

**Aplicación:** no permitir premios reales ni convertir artículos comprados en apuestas. Revisar las reglas aplicables a la versión y países de distribución antes de publicar.

### Google Play — Payments
https://support.google.com/googleplay/android-developer/answer/9858738?hl=en

La política explica requisitos de facturación para compras digitales en aplicaciones distribuidas mediante Play, el uso de monedas virtuales dentro del mismo juego y la divulgación de precios y probabilidades de artículos aleatorios.

**Aplicación:** abstraer proveedores y revisar condiciones comerciales/técnicas según canal y territorio.

### Apple — Age ratings definitions
https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions

Apple diferencia gambling y simulated gambling, y enumera casino, apuestas y loterías como ejemplos de actividades relevantes para clasificación.

**Aplicación:** la moneda ficticia no basta para ignorar la clasificación de edad. La edad mínima y las funciones de azar deben revisarse antes del lanzamiento.

## 4. Assets y licencias

### Kenney — Support / FAQ
https://kenney.nl/support

Kenney declara que los assets de sus páginas se publican como dominio público CC0 y que pueden utilizarse incluso en proyectos comerciales sin atribución. Comprobar el archivo de licencia del paquete concreto.

### Kenney — Board Game Info
https://kenney.nl/assets/board-game-info

La página identifica un conjunto concreto bajo CC0 y ofrece descarga gratuita.

### OpenGameArt
https://opengameart.org/

Catálogo con licencias variadas; revisar licencia, atribución y condiciones de redistribución de cada recurso.

## 5. Decisiones técnicas derivadas

1. Offline-first significa interfaz disponible y borradores, no autoridad económica local.
2. La sincronización es lógica de producto; IndexedDB no resuelve conflictos por sí sola.
3. El cliente manipulado debe considerarse no confiable; permisos y ubicación se verifican en cada petición.
4. Los logs deben ser útiles y protegidos, pero no recolectar secretos ni datos personales innecesarios.
5. NEM requiere compras verificadas desde servidor, libros separados y política de reembolso/contracargo.
6. Casino/lotería no pueden aceptar NEM ni entregar premios de valor real; siguen bloqueados hasta revisión legal y de plataforma.
7. Todo asset gratuito necesita registro de autor, versión y licencia; no basta con que cueste cero.

## 6. Limitaciones y siguiente investigación

- Esta investigación no determina si el juego puede ofrecer recargas NEM a usuarios desde Cuba o desde otros territorios; verificar proveedores, licencias, territorios, restricciones y normativa aplicable al operador y al usuario.
- No se seleccionó proveedor de pagos.
- No se aprobó edad mínima, clasificación por edades ni lanzamiento del casino.
- No se realizó auditoría de código, pentest ni benchmark real de PWA en los dispositivos objetivo.
- Los assets concretos deberán revisarse individualmente al elegir estilo y motor.


## 7. Disponibilidad de pagos para operaciones relacionadas con Cuba

### OFAC — FAQ 756, actualizada el 29 de septiembre de 2026
https://ofac.treasury.gov/faqs/756

OFAC señala que una persona sujeta a jurisdicción estadounidense puede utilizar plataformas de pago online para facilitar o procesar transacciones relacionadas con Cuba **cuando la transacción subyacente está autorizada**, sujeta a excepciones. La FAQ identifica, entre otras, restricciones relativas a entidades de la Cuba Restricted List y remite al alcance de 31 CFR § 515.421.

**Aplicación:** no asumir que todos los pagos con Cuba están autorizados ni que todos están prohibidos. La autorización depende de la actividad, partes, proveedor, bancos, entidad receptora y excepciones aplicables. El juego no debe procesar recargas hasta que un asesor competente revise el flujo completo y el proveedor confirme su elegibilidad.

### Stripe — Prohibited and Restricted Businesses
https://stripe.com/legal/restricted-businesses

La política de Stripe indica que sus servicios no pueden utilizarse para operaciones directas o indirectas con personas ubicadas en, residentes en o ciudadanas de jurisdicciones que enumera como prohibidas, incluyendo Cuba.

**Aplicación:** no diseñar NEM alrededor de Stripe para una operación/persona dentro de las restricciones publicadas por Stripe. No intentar eludir los controles mediante direcciones, entidades, residencia, ciudadanía o documentación falsa. La disponibilidad debe evaluarse por el proveedor de manera transparente.

## 8. Decisiones técnicas y legales derivadas adicionales

- Proveedor de NEM aún no seleccionado; esta investigación no recomienda un procesador concreto.
- No asumir que una cuenta de proveedor abierta en otro país permite procesar compras de personas en Cuba o transferir fondos al operador.
- Diferenciar la jurisdicción del operador, la localización/residencia del comprador, la entidad que recibe los fondos, bancos intermediarios y los territorios donde se distribuye el juego.
- La viabilidad de monetización debe resolverse antes de prometer recargas a jugadores o desarrollar una tienda que dependa de ellas.
