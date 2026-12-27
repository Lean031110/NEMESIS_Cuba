<!-- coderabbit-ai-generated:v1 -->

# Puertas y persistencia de zona

El barrio y la sala de Bodega La Esquina son escenarios originales de prueba. No representan Camagüey ni usan datos o sprites externos. El dibujo en NeighborhoodScene usa primitivas de Phaser y los mismos obstáculos rectangulares en miliunidades que usa el servidor.

## Integración

El registro AUTHORITATIVE_NEIGHBORHOODS en packages/domain/src/neighborhood.ts contiene las zonas admitidas. El único par habilitado es el lugar bodega-la-esquina y el spawn interior. No añadir otra puerta sin declarar primero pares explícitos de origen y destino. No se importa automáticamente ningún plano GIS. La cámara, el planificador y la simulación de tiempo siguen siendo los de P2.

POST /worlds/:worldId/players/me/zone requiere sesión, If-Match, Idempotency-Key y únicamente zoneId y sequence. La comprobación de distancia (700 miliunidades), reposo, ruta activa, secuencia y versión se hace en servidor con bloqueo de fila. Una llegada debe estar confirmada antes de cruzar. Reintentar una respuesta perdida con la misma clave e intención. Un conflicto exige reconciliar el estado. La escena se reconstruye con la zona confirmada y el reloj sigue avanzando.

## Actualización y verificación

Aplicar juntas 0033 y 0034 antes de activar la API. Ambas asignan al barrio los registros previos; las rutas conservan su UUID e historial. No arrancar un servidor anterior contra jugadores en interiores. No se modifica una migración aplicada.

Con PostgreSQL local desechable: npm run build, npm run test:migrations, npm run test:pg-p2 y npm run test:e2e. El escenario bodega-entrada-salida comprueba los dos POST y la vista del salón. La prueba de puerta de P2 cubre concurrencia, datos manipulados, distancia, historial exterior, reapertura del almacén y vuelta. En el juego, acércate a la bodega, pulsa Entrar y vuelve a la puerta para salir. La sala no añade operaciones comerciales ni concede permisos de inventario.
