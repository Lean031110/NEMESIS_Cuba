<!-- coderabbit-ai-generated:v1 -->

# Puertas y persistencia de zona

El barrio y la sala de Bodega La Esquina son escenarios originales de prueba. No representan Camagüey ni usan datos o sprites externos. El dibujo en NeighborhoodScene usa primitivas de Phaser y los mismos obstáculos rectangulares en miliunidades que usa el servidor.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ab9e36d86fb5a9eb5f851e0c3860b72690102afdad8d74498d8fd7c718d649a6 -->

## Autorización territorial

Sin configuración no se publica el piloto. Para laboratorio usar NODE_ENV=test o development y MOVEMENT_ALLOW_TEST_ONLY=true en el proceso API. En staging y producción el indicador no concede acceso. No hay zonas certificadas: el registro autorizado de producción está vacío. Las referencias y paquetes pendientes nunca son elegibles.

Los seis endpoints autentican primero. Sin zona de aparición permitida responden 503 movement_zone_unavailable, sin crear filas. Un id de consulta fuera del registro activo devuelve 404 si el servicio está habilitado. Una posición o replay en zona revocada se rechaza sin traslado ni borrado; requiere revisión y migración autorizada antes de reactivar. Los controles del servidor prevalecen sobre la interfaz y el cliente no elige el punto de llegada.

## Integración

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ff1e9f10d7bd4b1152fada2046d3b00a2ae5128dc6b845ecc49a4f61a46bbf79 -->

El registro VENUES en packages/domain/src/neighborhood.ts vincula cada sala con el identificador de un lugar del barrio, su rótulo y sus colores. Incluye Bodega La Esquina y la sala de espera del Consultorio 28. Ambas son originales de prueba. DOORS genera un par de pasos inversos por lugar. El servidor comprueba tanto el origen como el destino y nunca acepta el salto directo entre interiores. El salón no concede acceso a funciones médicas, económicas ni de inventario.

Para incorporar una sala del barrio, registrar el lugar exterior con coordenadas y radio validados, definir una zona Neighborhood de id único con spawn, muebles y escala P2, y añadir una entrada a VENUES. No se importa automáticamente ningún plano GIS. Comprobar los retornos y obstáculos en neighborhood.test.ts, la transición y los rechazos en test:pg-p2 y la entrada, salida y cámara en navegador. La cámara, el planificador y la simulación de tiempo siguen siendo los de P2.

<!-- /coderabbit-ai-generated:v1 -->

POST /worlds/:worldId/players/me/zone requiere sesión, If-Match, Idempotency-Key y únicamente zoneId y sequence. La comprobación de distancia (700 miliunidades), reposo, ruta activa, secuencia y versión se hace en servidor con bloqueo de fila. Una llegada debe estar confirmada antes de cruzar. Reintentar una respuesta perdida con la misma clave e intención. Un conflicto exige reconciliar el estado. La escena se reconstruye con la zona confirmada y el reloj sigue avanzando.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a839c6f1d4dc35de8b164d6cbac354b776ab41eef77d82e2e77de42d1e91b759 -->

## Ejecución multizona en el piloto TEST_ONLY

La base de integración es #134 sobre #123. No incorpora material pendiente de #122 ni del pack #2/#64. El único exterior habilitado es Primer Encuentro. La procedencia es sintética, sin asignarle coordenadas terrestres ni usar calles de Camagüey. El identificador de territorio del barrio es una referencia de catálogo.

| Alcance | Evidencia y límite |
| --- | --- |
| País, provincia, municipio, asentamiento | Catálogo y atlas (#124); estar referenciado no implica importación ni licencia. |
| Localidad, barrio | #125 y #128 separan fuente importada, validación y navegación. El piloto real sigue pendiente; los corredores #129 no autorizan viajes. |
| Sector | Paquete de detalle generado por Vite con #117. Los bordes se comprueban en [partición](SCENE_PARTITIONING_AND_STREAMING.md); no cambian la zona en PostgreSQL. |
| Edificio, interior, sala | Las geometrías de #126 no conceden acceso. #127 y #130 habilitan dos salas de prueba, una por edificio. |
| Arte y actores | Se reutilizan los atlas de #123: reposo y marcha cardinal, pivote al pie, menor movimiento según preferencias. Sin nuevos sprites, acciones ni permisos de distribución. |

Una referencia identifica; importar exige fuente; validar exige integridad y geometría; navegar exige caminos accesibles; generar escena exige paquete; jugar exige además registro P2 y acceso autorizado. Verificar requiere pruebas de la revisión concreta. Ningún estado promueve automáticamente al siguiente. No hay viaje entre localidades ni un selector que permita saltar de zona.

### Ciclo y autoridad

1. El índice de dominio indexZones rechaza identificadores duplicados, apariciones inválidas, destinos ausentes y pares ambiguos. La API resuelve el par origen-destino sobre la posición persistida, verifica radio, tramo despejado y llegada transitable en la geometría vigente. El contrato actual admite múltiples salidas a destinos distintos, una por par dirigido.
2. Ante pérdida de respuesta el cliente serializa reintentos de la misma intención con igual clave, versión y secuencia. Un conflicto reconcilia; al agotar los reintentos solicita el estado. Sin confirmación permanece la última posición aceptada.
3. GameView mantiene un Phaser.Game por montaje y activa NeighborhoodScene tras confirmar la zona. Al cruzar retira la escena anterior, descarta descargas y conserva canvas y texturas compartidas. El teléfono sigue bajo React; al volver se actualizan estado y escala. El reloj usa tiempo del servidor y no cuenta frames.
4. La cámara restaura el zoom y limita el encuadre al área P2. A menos de 1,5× filtra rótulos lejanos; el solapamiento con el personaje tiene prioridad. Los marcadores conservan sus coordenadas. Los LOD territoriales no constituyen escenas jugables.

### Paquetes y recuperación

worldTiles.mjs verifica el JSON original. El manifiesto contiene por zona id, padre (territorio o lugar), tipo, versión, fuente y hash del descriptor, geometría P2, accesos y configuración de sala. Las colisiones, suelos, calles, fachadas y palmas permanecen en la base. El detalle decorativo restante viaja en 12 archivos /world/<hash>.json de 6000 miliunidades por lado, recortados al borde. La continuidad de portales de calle se exige al compilar y los hashes fijan los bytes lógicos esperados en el cliente. No son portales de viaje.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:27eba186331f1aaff9f8afb6d6e96700825cf4bc9318892cf36d00f3f0fe5c1b -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f055cbeb742bd8d4fceaae1c62d4be355b226a150a31d3868fbda068023dcf9e -->

sectorStream sigue la posición confirmada y solicita la celda más los vecinos cardinales. Cada descarga tiene 8 s y 32 KiB de límite, hasta 32 detalles, verificación de versión, zona y hash canónico. scene-store comparte solicitudes y aplica LRU (6 entradas y 32 KiB estimados: 512 bytes por escena + 320 por elemento + 24 por posición; no equivale al cuerpo HTTP, al heap JS ni a texturas GPU). Se hacen como máximo dos tandas de dos intentos por sector, separadas por 5 s. Tras agotar los intentos, solo se vuelve a solicitar al cambiar de celda, reabrir la escena o recuperar conexión. El E2E inyecta un cuerpo inválido al salir del consultorio y exige la recuperación de los cuatro sectores. Al alejarse se abortan peticiones y se destruyen gráficos aunque el JSON siga en caché. Al salir se invalida toda la caché de la escena. No se bloquea la geometría básica por falta de un vecino.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

### Matriz reproducible

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:76f68e17f70e5f508a245a2ec21ccf3185dfa933aec4caea766ff6754e0833aa -->

Ejecutar npm ci, npm run typecheck, npm run build, npm test, npm run test:geo --prefix tools/world-content y los laboratorios indicados abajo. Contrastar los presupuestos de #121 con mediciones de navegador por separado. El E2E controla la primera tesela, el cruce hacia el consultorio, la identidad del canvas en la bodega y la vuelta después de recargar. Cubrir 360×640, 390×844, 768×1024, 1280×720 y 1366×768. En 390×844, girar a 844×390 y volver. El marco 3:2 se ajusta al alto útil del teléfono en horizontal y la escala se recalcula sin reemplazar el canvas. Comprobar que sus límites quedan dentro de la pantalla y del área sobre el dock.

<!-- /coderabbit-ai-generated:v1 -->

En Chromium registrar canvas.dataset.zone, zoneHash, actors, sceneFps y sectors (celda, visibles, pendientes, fallos actuales, cargas, aciertos, expulsiones, bytes y lastReadyMs desde la petición hasta pintar, caché incluida). Para Android físico repetir entrada, ida, cambio de aplicación, regreso y desconexión durante 15 minutos, con dispositivo, RAM, SO, navegador y red registrados; muestrear intervalos RAF, mínimo por segundo, p95, heap y texturas. Chromium virtual no certifica Android, batería ni ausencia de fugas.

Staging: el despliegue posterior a #123 fue omitido por falta de CLOUDFLARE_API_TOKEN en el Environment staging según el propietario. Configurarlo solo en el entorno autorizado. Exigir SHA exacto, checks verdes, deployment registrado y smoke remoto satisfactorio antes de acreditar despliegue.

## Actualización y verificación

<!-- /coderabbit-ai-generated:v1 -->

Aplicar juntas 0033 y 0034 antes de activar la API. Ambas asignan al barrio los registros previos; las rutas conservan su UUID e historial. No arrancar un servidor anterior contra jugadores en interiores. No se modifica una migración aplicada.

Con PostgreSQL local desechable: npm run build, npm run test:migrations, npm run test:pg-p2 y npm run test:e2e. El escenario bodega-entrada-salida comprueba los dos POST y la vista del salón. La prueba de puerta de P2 cubre concurrencia, datos manipulados, distancia, historial exterior, reapertura del almacén y vuelta. En el juego, acércate a la bodega, pulsa Entrar y vuelve a la puerta para salir. La sala no añade operaciones comerciales ni concede permisos de inventario.
