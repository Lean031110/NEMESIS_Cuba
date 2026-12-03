# 19 — Administración, estadísticas, seguridad y anti-trampas

## 1. Panel de administración

El panel no es una pantalla de juego. Debe separar funciones y permisos.

### Estado operativo
Salud de API, base de datos, cola, WebSocket, scheduler y workers; instancias y versiones desplegadas; latencia P50/P95/P99; errores, desconexiones y reconexiones; uso de CPU, RAM, almacenamiento, red y coste; backups y último ensayo de restauración; módulos activos y flags.

### Estado del mundo
Jugadores conectados/activos, sesiones y distribución regional; actividad por ciudad, ocupación de servicios y colas; viajes en curso, retrasos, incidencias y rutas; empleo, vacantes, salarios y producción; viviendas, disponibilidad, alquileres y mantenimiento.

### Economía
Oferta CUP total y variación; fuentes/sumideros por categoría; inflación de cesta, escasez, precios y diferencias provinciales; mediana/percentiles de patrimonio y distribución agregada; concentración empresarial; balances de Banco y Tesorería por separado; deuda, liquidez, pagos pendientes; ledger NEM separado con recargas verificadas, consumo, reembolsos y contracargos. No mezclar el valor de compra de NEM con el PIB ficticio ni con el patrimonio CUP.

### Comunidad y seguridad
Reportes, bloqueos, apelaciones y tiempos de respuesta; alertas de abuso, cuentas vinculadas sospechosas, bots e intentos de fraude; estafas simuladas reportadas, sanciones y reincidencia; recompensas de creadores por presupuesto y validez; entrega de anuncios y lectura de comunicados.

Los gráficos deben incluir periodo, unidad, fuente, definición del indicador y hora de actualización. Un KPI sin definición no puede guiar una decisión del Estado.

## 2. Panel de decisiones

Para las decisiones del Núcleo de Gestión Estatal:
1. Mostrar el indicador y anomalía detectada.
2. Explicar datos, incertidumbre y reglas aplicadas.
3. Simular escenarios alternativos.
4. Comparar impacto por región, grupo y periodo.
5. Mostrar riesgos, límites y efectos no deseados.
6. Requerir aprobación cuando la política esté fuera de parámetros preaprobados.
7. Activar con versión, fecha, responsable y rollback.
8. Comparar resultado real frente al pronóstico.

El panel no permite escribir un saldo arbitrario. Las acciones económicas manuales usan ajustes contables compensatorios, justificante, permisos y doble aprobación para importes altos.

## 3. Modelo de permisos administrativos

Roles separados: operador de infraestructura; administrador de cuentas; moderador de contenido; moderador de conducta; analista económico (lectura y simulación); gestor de eventos/anuncios; auditor de solo lectura; responsable de pagos/recargas con permisos acotados.

Aplicar mínimo privilegio, denegación por defecto y validación de autorización en cada petición. Ocultar botones no es autorización: la API vuelve a verificar cada acción.

Acciones de alto riesgo —ajustes monetarios, acreditaciones NEM, reembolsos, cambios fiscales, sanciones graves, bloqueos permanentes y permisos admin— requieren motivo, evidencia y doble control según la matriz de riesgo. Registrar quién solicitó, aprobó, ejecutó y revisó.

## 4. Principio anti-trampas

No existe una forma honesta de garantizar que ningún usuario encontrará nunca una vulnerabilidad. La meta es que el cliente manipulado no pueda decidir el estado del mundo, que los exploits tengan alcance acotado, se detecten rápido y se puedan reparar sin destruir datos legítimos.

Capas:
- Servidor autoritativo para reglas, posición, reloj, inventario y dinero.
- Validación de cada petición y permiso, incluso WebSocket.
- Límites de frecuencia, tamaño, orden y concurrencia.
- Idempotencia y protección contra replay.
- Transacciones atómicas, constraints y locks para inventario/mercado.
- RNG del servidor para sorteos y partidas.
- Datos del cliente tratados como no confiables.
- Validación de rutas, velocidad y presencia; detección de teletransporte imposible.
- Telemetría conductual y detección de anomalías.
- Auditoría protegida contra manipulación y acceso restringido.
- Pruebas de abuso, fuzzing, análisis estático y revisión de dependencias.
- Procedimiento de incidentes, congelación selectiva y compensaciones auditadas.

La detección automática no debe castigar definitivamente por una señal única. Se distinguen anomalía, sospecha, bloqueo preventivo temporal, investigación, decisión y apelación.

## 5. Restricciones progresivas para jugadores nuevos

Se crea un nivel de confianza de cuenta que aumenta con hitos legítimos, no por pagar NEM. Durante la etapa inicial:
- Verificación de correo y protección de sesión.
- Tutorial y límites bajos de acciones sensibles.
- Límites bajos a transferencias jugador-a-jugador y regalos CUP.
- Sin préstamos de alto valor ni operaciones masivas.
- Restricciones temporales a clasificados de gran valor y anuncios de negocios.
- Crear empresas, contratar nóminas y publicar ofertas requiere hitos/requisitos.
- Participación en apuestas simuladas de riesgo, si se habilitan, no disponible hasta cumplir edad, antigüedad y requisitos.
- Monetización de creadores requiere actividad y audiencia verificadas.
- Los límites aumentan mediante hitos, historial limpio y tiempo; nunca por comprar NEM.

Los jugadores nuevos pueden recorrer, trabajar en vacantes de acceso, estudiar, comunicarse dentro de límites, comprar artículos básicos, crear contenido y completar el tutorial. No bloquear el juego básico ni impedir la progresión normal.

No fijar todavía 24/48/72 horas o importes concretos. Determinar umbrales con simulaciones de ataque, análisis de fricción y revisión de equidad. Mostrar qué función está limitada, qué condición falta y cómo apelar.

## 6. Amenazas que deben modelarse

Multiplicación de cuentas, referidos falsos y auto-interacción; bots de trabajo, clickers y farming; doble gasto, replay, carreras concurrentes y duplicación de inventario; colusión de mercado y lavado entre cuentas; abuso de reembolsos/contracargos; manipulación de ubicación, reloj, velocidad y viajes; robo de sesión, phishing, XSS, CSRF, inyección, abuso de API/WebSocket; escalada de privilegios; spam, acoso, suplantación, doxxing y estafas; denegación de servicio y saturación de notificaciones.

Cada amenaza tendrá probabilidad, impacto, controles, evidencia, dueño y prueba.

## 7. Privacidad y almacenamiento

- Datos privados separados del perfil público.
- Cifrado en tránsito y protección de datos sensibles en reposo.
- Contraseñas con algoritmo de hashing moderno y parámetros actualizables.
- Sesiones revocables, rotación de tokens y protección CSRF cuando corresponda.
- Nunca registrar passwords, tokens, secretos ni números de pago.
- Retención limitada, acceso auditado y eliminación/rectificación según política y ley.
- No utilizar fingerprinting invasivo como base única para identificar multi-cuentas.
- Métricas de administración agregadas por defecto; investigar usuarios individuales solo con justificación y permisos.

## 8. Revisión de seguridad y aceptación

Antes de beta: threat model revisado por alguien distinto al autor; pruebas de API directa, WebSocket y cliente modificado; simulaciones de doble gasto y transferencias concurrentes; pruebas de fraude de recargas y webhooks duplicados; red team de cuentas alternas y farming; pruebas de privacidad/roles y revisión de logs; recuperación desde backup; ejercicio de incidentes.

La documentación debe decir “controles y pruebas ejecutadas”; nunca “imposible de hackear”.


## 9. Telemetría de fallos del cliente y solicitudes manuales

El flujo canónico de incidentes técnicos está en el documento 33: el cliente envía código, versión, pantalla, dispositivo aproximado, correlación y stack saneado; el backend elimina secretos, agrupa errores y genera una alerta al Dashboard por prioridad y recurrencia. Nunca registrar credenciales, tokens, datos de pago, contenido privado ni datos personales innecesarios. Un error no equivale a una infracción.

Las solicitudes de recarga NEM y donación también se gestionan desde el Dashboard, pero en colas y libros separados. El operador verifica el movimiento por el canal bancario autorizado y aprueba una sola vez mediante operación idempotente. No existe integración automática de Transfermóvil en esta fase.
