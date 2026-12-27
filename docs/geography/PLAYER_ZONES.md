<!-- coderabbit-ai-generated:v1 -->

# Puertas y persistencia de zona

El barrio y la sala de Bodega La Esquina son escenarios originales de prueba. No representan Camagüey ni usan datos o sprites externos. El dibujo en NeighborhoodScene usa primitivas de Phaser y los mismos obstáculos rectangulares en miliunidades que usa el servidor.

## Integración

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ff1e9f10d7bd4b1152fada2046d3b00a2ae5128dc6b845ecc49a4f61a46bbf79 -->

El registro VENUES en packages/domain/src/neighborhood.ts vincula cada sala con el identificador de un lugar del barrio, su rótulo y sus colores. Incluye Bodega La Esquina y la sala de espera del Consultorio 28. Ambas son originales de prueba. DOORS genera un par de pasos inversos por lugar. El servidor comprueba tanto el origen como el destino y nunca acepta el salto directo entre interiores. El salón no concede acceso a funciones médicas, económicas ni de inventario.

Para incorporar una sala del barrio, registrar el lugar exterior con coordenadas y radio validados, definir una zona Neighborhood de id único con spawn, muebles y escala P2, y añadir una entrada a VENUES. No se importa automáticamente ningún plano GIS. Comprobar los retornos y obstáculos en neighborhood.test.ts, la transición y los rechazos en test:pg-p2 y la entrada, salida y cámara en navegador. La cámara, el planificador y la simulación de tiempo siguen siendo los de P2.

<!-- /coderabbit-ai-generated:v1 -->

POST /worlds/:worldId/players/me/zone requiere sesión, If-Match, Idempotency-Key y únicamente zoneId y sequence. La comprobación de distancia (700 miliunidades), reposo, ruta activa, secuencia y versión se hace en servidor con bloqueo de fila. Una llegada debe estar confirmada antes de cruzar. Reintentar una respuesta perdida con la misma clave e intención. Un conflicto exige reconciliar el estado. La escena se reconstruye con la zona confirmada y el reloj sigue avanzando.

## Actualización y verificación

Aplicar juntas 0033 y 0034 antes de activar la API. Ambas asignan al barrio los registros previos; las rutas conservan su UUID e historial. No arrancar un servidor anterior contra jugadores en interiores. No se modifica una migración aplicada.

Con PostgreSQL local desechable: npm run build, npm run test:migrations, npm run test:pg-p2 y npm run test:e2e. El escenario bodega-entrada-salida comprueba los dos POST y la vista del salón. La prueba de puerta de P2 cubre concurrencia, datos manipulados, distancia, historial exterior, reapertura del almacén y vuelta. En el juego, acércate a la bodega, pulsa Entrar y vuelve a la puerta para salir. La sala no añade operaciones comerciales ni concede permisos de inventario.
