# 17 — Red social textual, reels y economía de creadores

## 1. Objetivo

Crear una red social interna (nombre de trabajo: **Némesis Social**) para que los personajes compartan actividades, creen reputación, promocionen negocios y empleos y formen comunidades. Su audiencia incluye jugadores que viven en Cuba, la diáspora y personas de cualquier país; el idioma y la localización se amplían por etapas. La red será textual, ligera y compatible con teléfonos modestos y conexiones lentas.

En esta especificación los reels no son vídeos: son publicaciones breves por pantallas/tarjetas de texto, con estilo tipográfico, plantillas, stickers y música no necesaria. No habrá subida de vídeos ni imágenes de jugadores en esta fase.

## 2. Tipos de contenido predefinido

- Reel textual: secuencia breve de tarjetas con título, texto y cierre.
- Estado corto: qué está haciendo el personaje, opcional y con privacidad.
- Publicación larga: relato, opinión, tutorial o historia del mundo.
- Tarjeta de negocio: nombre, categoría, ciudad, horario, productos y enlace interno.
- Oferta de empleo: empresa, puesto, requisitos, salario, ubicación y vigencia.
- Evento: lugar, fecha, aforo y organizador.
- Anuncio clasificado: compra/venta dentro del mercado regulado.
- Logro: hito verificado, generado desde el sistema y no editable como si fuera una prueba.

Cada tipo usa una plantilla predefinida para mantener consistencia, legibilidad y moderación. El editor permite personalizar colores, marcos, iconos y stickers según las funciones desbloqueadas por el teléfono.

## 3. Interacciones

Seguir/dejar de seguir, me gusta y reacciones predefinidas, comentarios y respuestas, compartir dentro de la red, guardar publicaciones, reportar/bloquear/silenciar, visitar un perfil/negocio/empleo/evento desde la publicación, y cambiar entre feed de seguidos y recomendado.

Likes, visualizaciones y seguidores son eventos del servidor. El cliente no puede incrementar contadores. Se eliminan duplicados, loops de cuentas vinculadas, spam y patrones automatizados.

## 4. Reels textuales y algoritmo

Cada reel tiene contenido, autor, idioma, categoría, etiquetas, hora de creación, estado de moderación, región relevante y métricas válidas. El recomendador combina:
- Intereses declarados por el usuario.
- Cuentas seguidas y afinidad temática.
- Calidad y completitud del contenido.
- Interacción válida y no coordinada.
- Frescura y frecuencia.
- Diversidad de autores y temas.
- Relevancia regional cuando la publicación es local.

El algoritmo no debe ordenar únicamente por popularidad: eso favorece a primeros usuarios y granjas de interacción. Reservar espacio para autores nuevos, controlar repetición, explicar por qué recomienda una publicación y permitir cambiar entre “Seguidos”, “Provincia” y “Para ti”.

Los criterios se documentan, se versionan y se miden por diversidad, satisfacción, reportes, spam y distribución, no solo tiempo en pantalla. No utilizar patrones engañosos ni notificaciones compulsivas.

## 5. Recompensas a creadores

La idea de recompensar a creadores se implementará como **programa de recompensas en CUP del juego**, no como pago en dinero real ni conversión de NEM.

No se paga automáticamente por cada seguidor. Los seguidores brutos son fáciles de fabricar. La elegibilidad y recompensa dependen de señales verificadas: audiencia única y activa, lectura/retención mínima razonable, calidad, diversidad, interacciones auténticas, cumplimiento de reglas y presupuesto disponible.

Reglas:
- Recompensas solo para cuentas que cumplan antigüedad, reputación y actividad legítima.
- CUP sale de un presupuesto de marketing/comunidad aprobado; no se crea sin contrapartida.
- Topes por autor y periodo.
- Detección de cuentas alternas, auto-visualizaciones, compra de interacción y grupos coordinados.
- Publicar criterios generales y explicar por qué una recompensa se concede o retiene.
- Revisión y apelación de suspensiones.
- Ningún pago depende solo de recargas NEM, seguidores comprados o likes.
- No utilizar NEM para comprar alcance, visitas ni recompensas.

## 6. Promoción de negocios y empleos

Los negocios pueden crear campañas internas con presupuesto CUP aprobado, periodo, provincias/ciudades objetivo, frecuencia máxima, texto mediante plantilla, llamada a acción interna y métricas de impresiones válidas, visitas y ventas verificadas.

La promoción pagada debe marcarse como tal y no garantizar ventas. No puede financiarse con NEM, ya que comprar alcance que genera ingresos sería una ventaja económica directa.

Las ofertas de empleo requieren negocio activo, puesto real dentro del mundo, salario, requisitos, ciudad, turno, plazas, vigencia y responsable. No se permiten ofertas para extraer datos personales ni contratos falsos. El candidato ve requisitos antes de postular.

## 7. Moderación y seguridad social

Desde el inicio: límites anti-spam, filtros de insultos/estafas, reportes, bloqueos, silencios, revisión, apelación y registro de decisiones. Las salas de chat de texto por grupos, intereses y regiones se especifican en doc 36 y se habilitan por etapas tras probar moderación y escalado. Chat abierto sin moderación, voz, vídeo y adjuntos multimedia quedan fuera. No mostrar correo, teléfono, nombre real ni dirección de vivienda.

No se permiten amenazas, acoso coordinado, doxxing, extorsión, suplantación ni instrucciones reales para cometer delitos. Los administradores pueden retirar contenido mediante políticas transparentes y auditoría.

## 8. Teléfono y progresión social

Los teléfonos del juego pueden tener categorías de calidad. Mejorar de dispositivo puede desbloquear más estilos de interfaz, stickers, marcos, plantillas y herramientas de organización. Las funciones básicas —publicar, leer, comentar, bloquear y reportar— se mantienen para todos. Ninguna mejora de teléfono cambia el algoritmo a favor del jugador, sus probabilidades de recompensa o el valor de su negocio.

## 9. Métricas y pruebas

Medir usuarios activos, autores nuevos con alcance, diversidad, tasa de reportes, tiempo de moderación, interacciones inválidas detectadas, concentración de impresiones, coste de recompensas y CUP emitido frente a presupuesto. Simular granjas de cuentas y campañas coordinadas antes de activar pagos a creadores.


## 10. Ampliación social canónica

El documento 36 es la especificación de autoridad para amistades, solicitudes, perfiles, tarjetas compartibles, grupos, salas, fiestas y ranking provincial. Este documento conserva los principios de feed, promoción y recompensas, pero cualquier contradicción se resuelve a favor de doc 36 y de la política anti-pay-to-win de doc 41. Las campañas interprovinciales se etiquetan como patrocinadas; la viralidad orgánica debe basarse en interacción auténtica y diversidad.
