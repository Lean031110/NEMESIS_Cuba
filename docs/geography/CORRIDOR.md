<!-- coderabbit-ai-generated:v1 -->

# Corredor de referencia en Camagüey

[Roads 5.0.0](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/) de Natural Earth (Tom Patterson, Nathaniel Vaughn Kelso y colaboradores), [dominio público](https://www.naturalearthdata.com/about/terms-of-use/). Corte 2026-12-23 del [GeoJSON](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_roads.geojson). Escala 1:10 000 000. Se conserva exclusivamente el elemento CUB 250205, 38 vértices WGS84, sin corregir su trazado. No es cartografía vial a escala urbana.

Las referencias de localidad proceden del [atlas adaptado de GeoNames](SETTLEMENTS.md), © GeoNames, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Mantener crédito, licencia y aviso de transformación con los itinerarios. Se mantienen separadas la geometría original de dominio público y las referencias. No se usa OSM.

Desde la raíz, ejecutar node tools/world-content/scripts/corridor.mjs para verificar el hash y recalcular sin red. Para regenerar, pasar la ruta local del GeoJSON como argumento. Ante una versión nueva revisar la licencia, identificador, trazado, puntos, escala y hashes antes de cambiar las referencias y la regresión del navegador.

El cálculo usa el marco local UTM de la ciudad, el grafo de #117 y los vértices más cercanos dentro de 3 km de referencias PPLA/PPLA2 de la provincia. La regla selecciona Florida, Sibanicú, Guáimaro y Carlos Manuel de Céspedes además de Camagüey. Excluye Nuevitas por falta de una vía próxima en este extracto. El navegador recibe distancias y polilíneas encuadradas, con orientación norte arriba. La distancia excluye los saltos entre cada referencia y la vía. El grafo es solo de análisis: no confirma sentidos de circulación, cierres, tiempos, conexiones de último tramo ni permisos de viaje. No se registra como camino para el jugador.
