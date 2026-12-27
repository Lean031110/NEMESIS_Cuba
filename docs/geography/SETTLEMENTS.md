<!-- coderabbit-ai-generated:v1 -->

# Atlas de localidades · referencia y atribución

El explorador de Territorios conserva los identificadores de [ONEI DPA](https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF) del catálogo de #43. La isla especial depende de Cuba. Los enlaces por código no incorporan polígonos ni modifican el origen o la posición del jugador.

**© [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)**. [CU.zip](https://download.geonames.org/export/dump/CU.zip), corte descargado 2026-12-23, [diccionario](https://download.geonames.org/export/dump/readme.txt). Al redistribuir los puntos conservar crédito, enlace a licencia y aviso de cambios. Esta licencia no se extiende al código, ONEI ni a los recursos visuales. Sin imágenes de terceros. Los datos OSM de #75 permanecen separados y fuera del paquete: [ODbL y atribución](https://www.openstreetmap.org/copyright) pendientes de revisión para la distribución del derivado.

Transformación: clase P activa (PPL, PPLL, PPLX, PPLF, PPLA, PPLA2, PPLA3, PPLC); id de GeoNames independiente del código ONEI. Cruce de ADM1 y DPA por tabla explícita; ADM2 solo si concuerda con la provincia. El importador informa 58 conflictos por stderr; omite también 3739209 (ADM1 00). Isla de la Juventud se vincula a 4001. 457 puntos quedan solo a nivel provincial. Hay 16 002 referencias, con representación de los 168 municipios y 116 registros PPLA2; no se da por acreditada una cabecera por municipio. Las categorías y posiciones son comunitarias. El índice nacional incluye 15 capitales y Nueva Gerona.

Camagüey (30): 1343 puntos. Ciudad: GeoNames 3566067, DPA 3008. Para investigar conexiones se priorizan Florida y Nuevitas por su clasificación de cabecera en el mismo catálogo. Los puntos no generan carreteras ni destinos transitables. #117 conserva la validación métrica y de topología para paquetes de escenas. La rama feat/world-camaguey-pilot en 739d60b contiene otra escena sintética y recursos en borrador, con conflictos con #123. No mezclar su escala de 480 × 360 con las miliunidades del barrio.

El mapa esquemático proyecta WGS84 a una vista nacional equirectangular; no mide distancias. SVG y lista comparten páginas de 16 puntos. Vite sirve el índice (1810 bytes aproximadamente) y fragmentos por provincia de hasta 160 kB sin comprimir. Se cancela la solicitud al salir. El navegador necesita contexto seguro para comprobar SHA-256. El fallo permite reintentar y no detiene la simulación.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5c46b8fc723c28920926df3bc989874bcba3674ba0128ca21b7c6b476610dcd6 -->

## Cobertura municipal

`node tools/world-content/scripts/settlements.mjs --coverage > cobertura.json` verifica las 168 DPA, incluida 4001, y emite el manifiesto de GeoNames con la matriz. `assigned` cuenta puntos vinculados. `provincialOnly` se repite como contexto provincial: no sumar por municipio. `ppla2` enumera evidencias, sin inferir cabeceras de otros tipos. Una fila sin asignaciones bloquea la validación incluso si hay puntos provinciales. La envolvente nacional filtra extremos, no certifica pertenencia poligonal.

## Actualización

<!-- /coderabbit-ai-generated:v1 --> desde la raíz

1. Descargar CU.zip, revisar licencia, fecha y diccionario; extraer CU.txt. Comparar SHA-256 con tools/world-content/data/settlements/manifest.json. Ante un corte nuevo revisar los códigos, actualizar fecha y digest en tools/world-content/scripts/settlements.mjs y conservar evidencia de los cambios.
2. Ejecutar `node tools/world-content/scripts/settlements.mjs /ruta/CU.txt 2>conflictos.log`. Inspeccionar descartes, nuevas cabeceras y variaciones por provincia.
3. Ejecutar `node tools/world-content/scripts/settlements.mjs`, `npm run test:geo --prefix tools/world-content`, `npm test -w @nemesis/web -- src/territory` y `npm run build`. Publicar fragmentos y manifiesto juntos. CI comprueba el conjunto local sin descargar datos externos.
