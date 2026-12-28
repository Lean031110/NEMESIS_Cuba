# 38 — Audio del mundo, radio y derechos musicales

Estado: sistema de radio futuro. No se deben integrar canciones comerciales hasta demostrar derechos suficientes.

## 1. Audio ambiental gratuito

El juego utilizará paquetes de audio originales o con licencia comercial compatible para:
- ambientes por barrio, hora, clima e interior;
- pasos, puertas, electrodomésticos, vehículos y UI;
- lluvia, viento, parques, tiendas, terminales y fiestas;
- música ambiental original de fondo sin obligación de streaming.

Cada archivo lleva autor, origen, hash, formato, licencia, atribución, restricciones, versión y usos autorizados. Preferencia: composiciones originales encargadas al proyecto o recursos CC0 verificados. CC-BY requiere atribución visible y registro. No usar CC-NC en un juego monetizado; evitar CC-ND en música que se sincronice/integre con escenas o se edite. “Royalty-free” no es suficiente: se lee la licencia concreta. Creative Commons explica las restricciones NC/ND y el alcance CC0. Referencias en SOURCES.md.

## 2. Radio del jugador

En una fase posterior, el teléfono tendrá app Radio con emisoras por género/ambiente. El jugador podrá alquilar el acceso por periodo o desbloquear una emisora durante la vigencia de los derechos. El catálogo incluye una emisora gratuita con música original/CC0 para todos. Emisoras premium solo añaden entretenimiento y personalización; no aumentan energía, salario, productividad, reputación, alcance, probabilidad, velocidad ni ventaja económica.

La adquisición puede usar CUP libre para alquileres disponibles en el mundo o NEM/CUP-R únicamente si la categoría se aprueba en el catálogo premium y cumple la regla no pay-to-win. Nunca usar NEM para apostar ni transferir el derecho a otros jugadores. Las licencias musicales pueden tener vencimiento; por eso se prefiere renta por periodo sobre una compra perpetua salvo que el contrato conceda derechos permanentes.

## 3. Licencias de música

Para una canción comercial preexistente suelen existir derechos separados sobre la composición y sobre la grabación concreta. La OMPI/WIPO explica que el uso en videojuegos suele necesitar licencia de sincronización para composición y, cuando se usa una grabación existente, derechos master-use sobre la grabación. La radio dentro del juego puede activar derechos adicionales de comunicación, ejecución/radiodifusión, puesta a disposición, territorios, publicidad y uso promocional según el uso y jurisdicción. La licencia debe describir expresamente:
- uso dentro de videojuego interactivo y PWA/Android/PC;
- reproducción ambiental y radio elegible;
- distribución/descarga/caché en dispositivos;
- territorios, idiomas y duración;
- monetización, alquiler de emisoras y anuncios;
- trailers y materiales promocionales;
- atribución, reportes, límites de reproducciones y retirada de catálogo;
- derechos de compositor/editorial y titular de master.

No asumir que una licencia de escucha personal, Spotify, YouTube, radio abierta o “uso en streaming” permite integrar música en un videojuego. Obtener asesoría y contratos por escrito antes de lanzar una canción. La OMPI/WIPO explica la licencia de sincronización en videojuegos y los derechos de radiodifusión/ejecución musical.

## 4. Cómo evitar transmitir audio constantemente desde el servidor del juego

No implementar un servidor de radio que retransmita un flujo de audio distinto a cada jugador. Modelo eficiente:

1. Los archivos de audio se almacenan como objetos estáticos versionados en CDN/objeto estático (R2 es candidato para pruebas; no decisión de producción).
2. El backend solo envía metadatos ligeros: estación, catálogo permitido, playlist, track_id, posición de inicio, duración, hash, URL firmada o ruta pública y entitlement.
3. El cliente descarga/reproduce el archivo localmente, con precarga limitada de la siguiente pista y caché local con expiración.
4. El cliente consulta entitlement al cambiar de emisora o renovar periodo, no cada segundo.
5. El audio ambiental genérico se empaqueta con los recursos del cliente y se reutiliza.
6. El backend conserva registro de catálogo, licencias, usos y expiraciones.

Así el servidor no codifica ni transmite un flujo en vivo por jugador. Los clientes descargan pistas desde la CDN/almacenamiento de objetos. Sigue existiendo consumo de ancho de banda y coste de operaciones/almacenamiento; medirlo por minutos escuchados y no prometer coste cero. Cloudflare R2 publica 10 GB-mes, 1 millón de operaciones clase A y 10 millones clase B en su tramo gratuito, con egress a Internet sin cargo; superar cuotas puede generar coste. Véase referencia vigente en SOURCES.md.

## 5. Sincronización y ahorro

Las estaciones pueden tener playlists versionadas y franjas programadas. El servidor envía un timestamp de referencia y una posición inicial; el cliente corrige pequeñas diferencias localmente. No se requiere sincronizar una canción exacta entre todos los jugadores salvo eventos concretos. En una fiesta, el anfitrión selecciona una estación autorizada; la pista elegida se resuelve por catálogo y entitlement, no por subir archivos.

Usar Opus u Ogg con bitrate optimizado tras prueba de calidad, nombres con hash, CDN cache headers, descarga bajo demanda y precarga de una sola pista. No precargar una biblioteca completa. El cliente limita decode, volumen y pistas simultáneas. Música y efectos tienen sliders separados, botón mute y ahorro de datos.

## 6. Limitaciones PWA y móvil

El navegador puede bloquear autoplay hasta que el usuario toque un botón o interactúe con el juego. El jugador debe pulsar Reproducir/Activar radio; nunca iniciar audio alto sin consentimiento. No garantizar que la música siga sonando con pantalla apagada, pestaña cerrada o suspensión del navegador móvil. Mostrar el comportamiento real según el dispositivo y permitir apagar el audio. MDN documenta restricciones de autoplay y reproducción multimedia.

## 7. Fallbacks

Si falla una pista, continuar con la siguiente; si falla la emisora, usar ambiente local/sonido del juego o silencio; si no hay red y la pista ya está cacheada y la licencia lo permite, reproducirla localmente, de lo contrario indicar Sin conexión. Si expira el derecho, detener la siguiente pista con aviso no intrusivo y conservar sonido ambiente gratuito.

## 8. Criterios de aceptación

- No se utiliza música comercial sin derechos de composición y grabación debidamente autorizados.
- La radio no afecta resultados, economía ni competitividad.
- El servidor no entrega streams personalizados; solo catálogo y metadatos.
- El cliente descarga pistas desde CDN y limita precarga/cache.
- Autoplay bloqueado se trata con una invitación explícita y un control de volumen.
- Los derechos de cada pista tienen responsable, territorio, plazo y alcance documentados.


## 9. Referencias de derechos y CDN verificadas

- WIPO/OMPI, Intellectual Property and Music: https://www.wipo.int/en/web/music — distingue sincronización en producciones audiovisuales/videojuegos y licencias de ejecución/radio.
- WIPO, Mastering the Game (capítulo de música): https://www.wipo.int/publications/en/details.jsp?id=45851 — explica licencias de sincronización y master-use para videojuegos; también describe estaciones de radio dentro de juegos. Verificar contratos de todos los titulares/territorios.
- Cloudflare R2 Pricing: https://developers.cloudflare.com/r2/pricing/ — free tier Standard mensual, límites de operaciones, ausencia de egress, costes adicionales y retrieval en Infrequent Access.


## 8. Biblioteca candidata de efectos procedurales

Se registra [PlinkFX](https://github.com/maximilianfeix/plinkfx) como candidato para prototipos de efectos cortos. Su repositorio separa el código/reproductor bajo MIT de las definiciones de sonido y audio generado bajo CC0 1.0 (`LICENSE-SOUNDS`). No sustituye grabaciones ambientales ni música, y no se incorpora al runtime hasta comparar su bundle, mezcla, volumen y comportamiento móvil con el audio nativo de Phaser. La ficha completa está en [GITHUB_RESOURCES_2026-12-27](../research/GITHUB_RESOURCES_2026-12-27.md).
