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
12. **Aportaciones comunitarias:** referencias pendientes, confirmaciones, objetivo e hitos del proyecto, total por periodo y uso declarado; esta sección permanece deshabilitada hasta superar el gate legal/financiero.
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

## 5. Compras NEM y pagos reales — deshabilitados por la visión vigente

La compra de NEM con dinero real queda **DEFERRED/DISABLED**. Los flujos manuales de Transfermóvil descritos en versiones históricas de este documento no son una autorización para cobrar ni deben implementarse como ruta activa. No existe una integración aprobada ni una ruta de pago validada para el proyecto.

La visión aprobada prioriza aportaciones voluntarias destinadas al proyecto, no la venta de moneda virtual. No habilitar compras NEM, cosméticos pagados, suscripciones, publicidad comercial ni otra monetización sin una nueva decisión expresa del propietario, análisis P2W, revisión legal y de proveedor, y actualización coordinada de los documentos 25, 33 y 41.

No pedir PIN, claves bancarias, contraseñas, códigos de autenticación ni capturas como sustituto de una verificación financiera válida. No ocultar ubicación, identidad, beneficiario ni utilizar cuentas prestadas o intermediarios nominales para eludir controles.

## 6. Aportaciones voluntarias para sostener el proyecto

### Estado actual

**No hay campaña activa ni mecanismo autorizado para recibir aportaciones.** La página puede explicar la visión y el estado de preparación, pero no debe mostrar un botón funcional de pago, una cuenta receptora ni instrucciones de transferencia hasta que se supere el gate legal/financiero definido en PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md.

### Principios obligatorios

- La aportación es voluntaria y no es requisito para jugar.
- El dinero se destina a gastos comprobables del proyecto: infraestructura, pruebas, desarrollo contratado cuando proceda, seguridad, moderación, accesibilidad, traducción, arte/licencias, asesoría y operación.
- No se usa para salarios, dividendos, reparto de beneficios ni enriquecimiento personal del creador.
- No compra CUP, NEM, CUP-R, objetos, poder, prioridad, exposición, seguidores, protección ni ventaja competitiva.
- No se presenta como donación benéfica, ayuda humanitaria a Cuba ni como aportación deducible de impuestos salvo que una entidad y un tratamiento legal hayan sido verificados.
- Los fondos reales se contabilizan fuera de la economía ficticia y del ledger del videojuego.

### Gate previo a cualquier recaudación

Antes de aceptar fondos deben estar verificados y documentados el operador y beneficiario, jurisdicciones, elegibilidad del proveedor y banco, aprobación escrita para la actividad concreta, términos, obligaciones fiscales, tratamiento de comisiones/cambio, políticas de reembolso, contabilidad separada, presupuesto y un hito medible. Está prohibido usar identidades, países, residencias, cuentas o entidades ficticias; no utilizar cuentas prestadas para sortear requisitos.

### Registro y control

Cada aportación confirmada debe tener referencia única, importe bruto, moneda, fecha, proveedor, comisiones, neto, estado, recibo y destino presupuestario. Las aportaciones pendientes o disputadas no se contabilizan como fondos disponibles. No se mezclan con solicitudes NEM ni saldos CUP/NEM/CUP-R.

### Transparencia pública

Durante una campaña activa, el portal publica objetivo, plazo, total bruto, comisiones, neto disponible, gastos por categoría, saldo reservado, avance del hito y explicación de desviaciones. Los comprobantes se redactan para proteger información personal y bancaria. Los nombres de aportantes solo se muestran con consentimiento expreso; no hay ranking de donantes.

El informe no debe afirmar que un pago llegó hasta que el proveedor y la conciliación lo confirmen. El sistema debe permitir suspender aportaciones y publicar incidencias o retrasos.

## 7. Política de sostenibilidad sin monetización comercial

La estrategia externa vigente es el apoyo voluntario y transparente al proyecto, sujeto a validación legal y de proveedor. No se consideran fuentes activas ni se implementan por defecto:

- ventas de NEM o CUP-R;
- cosméticos, pases, paquetes o contenidos con pago;
- suscripciones de apoyo;
- publicidad o patrocinio comercial;
- venta de productos digitales complementarios.

Cualquier reintroducción de estas opciones requiere aprobación expresa del propietario y revisión de la visión, del modelo P2W, de la legalidad y de los documentos canónicos. La publicidad CUP contratada entre jugadores sigue siendo una mecánica interna de la economía ficticia y no financia el hosting.

No se permite presión emocional, urgencia falsa, contadores engañosos, beneficios exclusivos para quienes aporten ni penalizar a quienes no puedan hacerlo. El apoyo se agradece, pero no compra influencia sobre moderación, economía, rankings o decisiones de seguridad.

## 8. Criterios de aceptación

- Una compra pendiente no crea NEM.
- Aprobar dos veces la misma solicitud no duplica la acreditación.
- Cada aprobación tiene operador, evidencia, fecha y recibo.
- Un bug no produce una sanción automática.
- Logs no contienen secretos ni datos personales innecesarios.
- El Dashboard distingue balances ficticios y aportaciones reales del proyecto.
- El panel no habilita cobros si el gate legal/financiero está incompleto.
- Cada aportación confirmada tiene referencia única, conciliación y destino presupuestario.
- Los informes públicos separan bruto, comisiones, neto, gastos y fondos reservados.
- No existe remuneración personal del creador, premio ni ventaja de juego asociada a aportar.
- El cierre o la suspensión de una campaña conserva un historial y una explicación pública.
