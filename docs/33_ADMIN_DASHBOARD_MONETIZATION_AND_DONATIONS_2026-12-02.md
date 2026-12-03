# 33 — Dashboard del propietario, soporte, monetización y donaciones

**Estado:** especificación. No existe aún un panel, pasarela de pago ni integración de Transfermóvil.

## 1. Dashboard de administración

La cuenta propietaria dispone de un Dashboard web separado del cliente de juego. Acceso con MFA, sesiones reforzadas y permisos explícitos. No se debe usar un único usuario compartido para todas las tareas. El propietario puede delegar funciones sin conceder acceso total.

### Áreas principales

1. **Resumen en tiempo real:** jugadores conectados, sesiones activas, latencia, errores, desconexiones, instancias, versión desplegada y estado de servicios.
2. **Mundo:** actividad por provincia/ciudad, viajes, ocupación, cortes energéticos simulados, eventos, población NPC agregada y uso de servicios.
3. **Economía:** balances CUP, NEM y CUP-R separados; oferta, fuentes y sumideros; inflación; nóminas; impuestos; tesorería; mercados; alquileres; compras estatales; remesas y bodega.
4. **Jugadores:** búsqueda por ID/username, estado de cuenta, historial administrativo permitido, reportes, límites activos y apelaciones.
5. **Moderación:** cola de contenido, reportes, bloqueos, advertencias, sanciones, evidencia y revisión.
6. **Incidentes técnicos:** errores agrupados, prioridad, versión afectada, recurrencia, logs saneados, asignación y estado de resolución.
7. **Noticias y anuncios:** editor, calendario, audiencia, vista previa, publicación, expiración, frecuencia y registro de cambios.
8. **Eventos y encuestas:** configuración, presupuesto, calendario, resultados agregados y respuesta pública.
9. **Elecciones:** convocatorias, reglas, candidaturas, integridad, escrutinio y auditoría.
10. **Publicidad:** espacios, campañas, patrocinadores, fechas, impresiones válidas y facturación externa si existe ruta legal.
11. **Pagos NEM:** solicitudes pendientes, verificación manual, aprobación/rechazo y recibos.
12. **Donaciones:** referencias pendientes, confirmaciones, objetivo del servidor, total por periodo y uso declarado.
13. **Operación:** CPU, RAM, almacenamiento, base de datos, cola, scheduler, backups, restauraciones, alertas y costes.
14. **Configuración:** feature flags, parámetros de equilibrio, catálogos, versiones de reglas y rollback.

Cada gráfica muestra definición, unidad, alcance, hora de actualización y fuente. El panel distingue dato en tiempo real, dato agregado, dato retrasado y dato no disponible.

## 2. Errores de cliente y notificaciones al propietario

El cliente puede detectar un error y enviar un evento de diagnóstico saneado. Campos permitidos:

- ID único de incidente y correlación de sesión;
- fecha UTC y versión del cliente;
- tipo de dispositivo, sistema operativo y navegador en granularidad necesaria;
- pantalla, escena o módulo;
- código de error y resumen;
- stack trace filtrado y breadcrumbs limitados;
- acción inmediata anterior descrita sin contenido privado;
- estado de red, latencia y código de respuesta;
- identificador de solicitud del servidor cuando exista.

Nunca se envían contraseñas, tokens, cookies, claves, contenido de mensajes privados, datos completos de pago, nombre real, teléfono ni dirección. Los logs se minimizan, se redactan y tienen retención definida. Se informa al usuario de la telemetría necesaria y se ofrece consentimiento para diagnósticos adicionales.

Pipeline: cliente reporta → API valida y limita → saneador elimina secretos → colector agrupa por firma → sistema deduplica y calcula impacto → alerta Dashboard → administrador asigna, inspecciona y comenta → arreglo vinculado a versión/commit → despliegue → verificación → cierre.

La alerta incluye resumen, usuarios/sesiones afectadas en agregado, última aparición, frecuencia, primera versión afectada, ejemplos de log y pasos de reproducción cuando se puedan inferir sin invadir privacidad. No se notifica por cada fallo idéntico: se agrupa y se dispara por severidad y umbral. Un error no demuestra trampa ni justifica ban automático.

## 3. Moderación, bans y limitaciones

Herramientas posibles con motivos y alcance claros:

- advertencia;
- silencio temporal en una función social;
- límite temporal de comentarios/publicaciones;
- límite de operaciones de mercado o transferencias;
- congelación preventiva de una transacción sospechosa;
- suspensión temporal;
- bloqueo permanente solo por infracción grave probada y procedimiento documentado.

Cada acción exige actor, jugador, motivo, regla infringida, evidencia, alcance, duración, fecha, notificación, revisión y apelación. Un límite debe decir qué función está restringida, por cuánto tiempo y cómo recurrir. Ningún moderador puede editar a mano saldos, borrar el libro contable o ocultar una sanción de la auditoría.

## 4. Noticias y anuncios desde Administración

El propietario puede crear noticia, aviso de mantenimiento, parche, anuncio publicitario, campaña estatal virtual o emergencia del mundo. El formulario editorial contiene título, cuerpo, categoría, imagen/sprite opcional aprobado, audiencia, prioridad, inicio, expiración, frecuencia y vista previa. Las comunicaciones sobre cambios económicos deben enlazar la regla y la fecha de vigencia. El historial conserva versiones previas y autoría.

Los anuncios de pantalla completa deben poder cerrarse, tener frecuencia máxima, etiqueta de publicidad y excluir pagos, formularios, conversaciones y acciones críticas. Preferir banners discretos y espacios del mundo.

## 5. Solicitud manual de compra NEM mediante Transfermóvil

### Estado real

Esta especificación no afirma que exista integración automática ni API pública. La vía de pago, elegibilidad del operador, cuentas receptoras, condiciones bancarias, territorios y términos de Transfermóvil requieren verificación antes de cobrar. No se deben ocultar ubicación, identidad o beneficiario real para saltarse controles.

### Flujo manual que se implementará primero, si la operación es admisible

1. El jugador abre Tienda NEM y selecciona un paquete con precio, cantidad, límites y condiciones visibles.
2. La app crea una solicitud pendiente con ID, paquete, importe esperado, cuenta de juego, hora y referencia única. No acredita NEM.
3. El jugador recibe instrucciones de pago aprobadas para su situación y realiza la transferencia por el canal indicado fuera del juego.
4. El Dashboard genera una notificación de solicitud pendiente para el responsable de pagos.
5. El administrador verifica el movimiento en el canal bancario autorizado y comprueba importe, moneda, referencia, beneficiario, fecha, estado y que no haya sido usado antes. Una captura enviada por el jugador no es prueba suficiente por sí sola.
6. El administrador aprueba o rechaza con motivo. La aprobación usa una clave idempotente y doble revisión por encima del umbral que se establezca.
7. Solo al aprobar, el backend acredita NEM una única vez en su ledger independiente y genera un recibo.
8. El jugador recibe notificación de compra confirmada o rechazada.

Estados: borrador → pendiente de pago → por verificar → aprobada/rechazada/caducada → acreditada o anulada mediante asiento compensatorio. Las solicitudes caducadas no se acreditan. Una transferencia no identificada va a una cola de conciliación, nunca a una acreditación manual sin evidencia.

No solicitar ni almacenar PIN, claves de Transfermóvil, contraseña bancaria, datos completos de tarjeta ni códigos de autenticación. El usuario no debe enviar credenciales. Si se usa QR o cobro a comercio, primero confirmar que el operador tiene contrato y requisitos aplicables. El pago entre cuentas y el pago online a comercio son vías distintas.

## 6. Donaciones

La página de donaciones es independiente de la tienda NEM. La aportación es voluntaria, no compra moneda ni altera salud, energía, salario, velocidad, probabilidad, vivienda, negocio, visibilidad social o acceso competitivo. La página muestra objetivo mensual, costes generales del proyecto, destino previsto, progreso agregado y notas de transparencia.

La donación no se utiliza como condición para jugar. No se prometen beneficios económicos ni reembolsos fuera de una política publicada. Si se habilita verificación manual, la solicitud de donación tiene un ID y registro separado de NEM; el administrador confirma el ingreso real y el sistema emite agradecimiento, no CUP ni NEM. La contabilidad real de donaciones debe mantenerse fuera del ledger ficticio del juego y cumplir requisitos aplicables.

## 7. Formas de financiar el mantenimiento sin pay-to-win

- Venta de cosméticos no transferibles: avatar, ropa visual, temas, animaciones, marcos, interiores estéticos y stickers.
- Donaciones voluntarias y transparentes.
- Patrocinios o espacios publicitarios externos con contratos y cobro real solo cuando el operador y proveedor puedan hacerlo legalmente.
- Acuerdos de marca dentro del mundo, claramente etiquetados como patrocinados.
- Campañas CUP de negocios de jugadores para carteles y promociones; son sumideros de la economía virtual, no se contabilizan como financiación real del hosting.
- Paquetes de apoyo cosmético no exclusivos y sin ventaja competitiva.
- Venta de productos digitales complementarios fuera del juego, si los canales y pagos son admisibles.

Los anuncios de negocios pagados en CUP son un sumidero de la economía ficticia, no ingresos reales para financiar servidores. La publicidad externa y la tienda NEM sí podrían ser ingresos reales, pero permanecen bloqueadas hasta resolver la ruta legal, proveedor, territorio, impuestos, protección al consumidor y distribución.

Prohibido: energía, velocidad de trabajo, salarios, inventario productivo, probabilidades, seguidores, alcance, votos, poder político, propiedad rentable o protección frente a apagones a cambio de dinero real/NEM.

## 8. Criterios de aceptación

- Una compra pendiente no crea NEM.
- Aprobar dos veces la misma solicitud no duplica la acreditación.
- Cada aprobación tiene operador, evidencia, fecha y recibo.
- Un bug no produce una sanción automática.
- Logs no contienen secretos ni datos personales innecesarios.
- El Dashboard distingue balances ficticios y donaciones/pagos reales.
- Una donación nunca cambia variables competitivas del personaje.
