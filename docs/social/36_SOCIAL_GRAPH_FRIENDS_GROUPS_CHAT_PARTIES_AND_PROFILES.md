# 36 — Red social, amistades, grupos, salas, fiestas y perfiles

Estado: especificación de producto. La red será textual y el servidor será autoritativo.

## 1. Objetivo

Némesis Social conecta jugadores por intereses, amistad, barrio, ciudad, provincia y actividad. No debe obligar a publicar ni revelar la ubicación real. Se compone de perfiles, solicitudes de amistad, feed recomendado, salas de chat, comunidades, eventos/fiestas, dominó y transferencias/regalos limitados.

## 2. Identidad y amistades

- Buscar jugadores mediante username exacto, alias público o filtros voluntarios.
- Enviar solicitud de amistad; el destinatario acepta, rechaza, bloquea o deja pendiente.
- La amistad es bilateral; seguir un perfil no convierte automáticamente a dos usuarios en amigos.
- Configurar quién puede enviar solicitudes: todos, amigos de amigos o nadie.
- Bloquear impide solicitudes, mensajes, invitaciones y notificaciones de la persona bloqueada.
- Reportar perfiles, mensajes, grupos y transacciones desde su contexto.
- No revelar la ubicación actual precisa. La proximidad del juego usa barrio/ciudad/provincia solo con reglas de privacidad y sin exponer coordenadas.

## 3. Perfil del jugador y tarjeta compartible

Cada perfil ofrece campos editables con moderación: biografía, intereses, avatar, ciudad/provincia pública opcional, ocupación de juego, negocios, logros, habilidades, rango, grupos públicos y estadísticas seleccionadas.

El propietario elige campo por campo qué se muestra. Ocultos por defecto:
- saldo bancario, ahorros, deuda, movimientos y patrimonio exacto;
- nombre real, correo, teléfono y dirección de vivienda;
- ubicación exacta, rutinas y actividad privada;
- relaciones familiares y datos de otros jugadores.

El botón Compartir genera una URL pública estable de perfil, por ejemplo /u/username, y una tarjeta de presentación con solo los campos autorizados. La tarjeta puede compartirse por WhatsApp y otras apps. Incluye nombre/avatar público, biografía, logros seleccionados, negocios visibles y enlaces del juego. La vista previa social usa metadatos de Open Graph generados únicamente con los campos públicos. Cambiar privacidad debe actualizar la tarjeta y su caché.

## 4. Feed y recomendación

Tres vistas principales: Seguidos, Cerca de mí y Para ti. El usuario puede ocultar categorías, silenciar cuentas, elegir intereses y ver por qué aparece una publicación.

La selección se realiza en el servidor:
1. publicaciones de amistades y seguidos;
2. contenido local de barrio/ciudad/provincia según ubicación virtual permitida y privacidad;
3. contenido de otras provincias relacionado con intereses o cuentas seguidas;
4. tendencias nacionales con interacción auténtica y diversidad;
5. campañas pagadas, siempre rotuladas como Publicidad.

Una publicación de Camagüey puede llegar a La Habana de forma orgánica si es tendencia nacional validada, si tiene relevancia para intereses del usuario o si su autor/negocio compró una campaña autorizada. La publicidad no se disfraza de contenido orgánico ni garantiza viralidad. Los likes/lecturas de cuentas automatizadas o coordinadas se excluyen. Ninguna campaña puede comprar votos, reputación, seguidores falsos o recompensas.

El ranking combina frescura, afinidad, calidad, diversidad, interacción auténtica, seguridad y relevancia regional. Limitar repetición de autores, reservar distribución para cuentas nuevas y ofrecer cronológico de seguidos como alternativa. Publicar una explicación sencilla de los factores principales.

## 5. Comunidades y grupos

Cualquier cuenta que supere los requisitos de confianza puede crear grupos por intereses, profesión, ciudad, provincia, empresa, afición o proyecto comunitario. Tipos: público, privado por invitación y no listado. Cada grupo define descripción, reglas, imagen/ícono de catálogo, capacidad, roles, moderadores, historial y salas.

Roles: propietario, administrador, moderador y miembro. Funciones: invitar, aprobar solicitudes, expulsar con motivo, silenciar, fijar anuncios, organizar actividades y reportar abusos. Transferir la propiedad del grupo debe requerir aceptación y quedar auditado. La inactividad del propietario tiene proceso de sucesión transparente.

## 6. Salas de chat

Primera etapa de chat: texto sin archivos, imágenes, audio, vídeo ni adjuntos. Salas:
- global de anuncios oficiales (solo lectura para jugadores);
- provincia, ciudad y barrio;
- intereses/temas;
- grupos/comunidades;
- sala de evento/fiesta;
- mesa de dominó.

No crear una sala distinta por cada sesión. Usar particiones/canales con límites de tamaño, paginación de historial, WebSocket y fallback HTTP. Cada mensaje valida permisos, tamaño, frecuencia, bloqueo y estado de cuenta. Filtros de spam, invitaciones abusivas, enlaces maliciosos, insultos, amenazas, acoso, doxxing y estafas. Reporte conserva evidencia mínima con acceso restringido y retención limitada. DMs uno-a-uno pueden habilitarse después de probar bloqueo, moderación y herramientas de soporte; no deben estar abiertos por defecto a cuentas nuevas.

## 7. Fiestas y eventos organizados por jugadores

Un jugador o grupo puede crear una fiesta/reunión con nombre, descripción, lugar público o local habilitado, fecha, duración, capacidad, anfitriones, invitados, RSVP, reglas y categoría. Puede invitar amigos o publicar el evento en el feed. El anfitrión puede elegir música/radio licenciada disponible, decoración cosmética y actividades. Las fiestas no deben bloquear calles ni exceder la capacidad del local. Las cancelaciones notifican y liberan reservas.

La primera versión no vende tickets por dinero real. Entradas CUP, alquiler de local y depósitos solo se activarán tras escrow, política de devolución y pruebas. NEM nunca concede prioridad de entrada ni poder social.

## 8. Dominó y matchmaking social

Desde amigos, grupos o buscador se puede invitar a una mesa de dominó casual. La app permite crear mesa pública/privada, elegir reglas, parejas, cupo, espectadores, invitaciones y reconexión. El reparto y los turnos los decide el servidor. La modalidad inicial no lleva apuestas. Véase documento 20.

## 9. Regalos y transferencias entre jugadores

- Regalos: catálogo de objetos permitidos, no transferibles premium ni bienes de origen dudoso.
- Dinero: únicamente CUP libre mediante transferencia bancaria autorizada o modalidad protegida. Nunca NEM ni CUP-R.
- Confirmación previa con remitente, destinatario, importe, comisión, saldo y motivo.
- Idempotencia, recibo, límites diarios/semanales, cooldown y controles de confianza.
- Límites más bajos para cuentas nuevas; no elevarlos comprando NEM.
- Rechazo/bloqueo de transferencias sospechosas, cuentas relacionadas, ciclos circulares y patrones de lavado.
- Transferencias de alto valor requieren reautenticación o revisión.
- El receptor puede bloquear futuras solicitudes; los regalos con entrega física usan reserva/escrow y reglas de cancelación.

Los importes y límites se establecen mediante simulación antiabuso; no se inventan cifras fijas en la especificación.

## 10. Ranking de provincias

Panel de clasificación semanal, mensual y acumulada. Mostrar:
- contribución económica total verificada;
- contribución por jugador activo para comparar provincias de distinto tamaño;
- empleos creados y turnos cumplidos;
- producción útil y entregas aceptadas;
- impuestos virtuales correctamente recaudados;
- proyectos comunitarios concluidos;
- fiabilidad de servicios y participación cívica.

No contar NEM, donaciones reales, compras premium, publicidad externa, transacciones circulares, anuncios publicados ni simple volumen bruto P2P. Presentar total y tasa normalizada por separado. Los premios serán insignias, trofeos o decoración comunitaria; cualquier presupuesto CUP exige una cuenta emisora y aprobación. La clasificación no debe penalizar a provincias pequeñas.

## 11. Criterios de aceptación

Una prueba de privacidad debe confirmar que la tarjeta compartida no filtra dinero, datos de cuenta ni ubicación privada. Pruebas de abuso deben cubrir solicitudes masivas, mensajes, bots, acoso, grupos falsos, campañas coordinadas, regalos entre cuentas alternas y transacciones circulares. El feed debe poder reconstruirse con la versión del algoritmo y sus señales permitidas.
