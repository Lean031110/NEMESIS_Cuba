# 05 — Mundo, mapa y geografía de Cuba

## 1. Cobertura territorial

El mundo debe incorporar las **15 provincias de Cuba y el municipio especial Isla de la Juventud**. Para la planificación inicial se usa la división de 15 provincias y 168 municipios que reflejan fuentes regionales consultadas; el inventario municipal completo debe contrastarse con la fuente estadística y normativa más reciente antes de cargar datos definitivos.

| Provincia / territorio | Capital o cabecera provincial de referencia |
|---|---|
| Pinar del Río | Pinar del Río |
| Artemisa | Artemisa |
| La Habana | La Habana |
| Mayabeque | San José de las Lajas |
| Matanzas | Matanzas |
| Villa Clara | Santa Clara |
| Cienfuegos | Cienfuegos |
| Sancti Spíritus | Sancti Spíritus |
| Ciego de Ávila | Ciego de Ávila |
| Camagüey | Camagüey |
| Las Tunas | Las Tunas |
| Holguín | Holguín |
| Granma | Bayamo |
| Santiago de Cuba | Santiago de Cuba |
| Guantánamo | Guantánamo |
| Municipio especial Isla de la Juventud | Nueva Gerona |

Los nombres, acentos, códigos y límites deben proceder de fuentes oficiales o conjuntos geográficos con licencia compatible. El juego no puede inferir que un territorio sea provincia cuando es municipio especial.

## 2. Modelo de jerarquía territorial

País → provincia o municipio especial → municipio → ciudad/asentamiento → distrito/barrio → parcela/edificio/interior.

Entidades con IDs estables:
- `country_id`
- `province_id` (nullable para el municipio especial si el modelo lo requiere)
- `municipality_id`
- `settlement_id`
- `district_id`
- `parcel_id`
- `building_id`
- `interior_id`

No usar nombres de texto como claves primarias. Guardar fuentes, versión, geometría, fecha de actualización y licencia para cada dataset.

## 3. Qué significa “todas las provincias funcionales”

Desde el primer lanzamiento nacional:
- Cada provincia y el municipio especial aparecen en el mapa general.
- Pueden elegirse como origen.
- Tienen al menos una zona inicial de aparición y servicios esenciales simulados.
- Se puede viajar hacia y desde cada territorio a través de una ruta real del grafo de transporte del juego.
- Su economía, población NPC, empleo, precios y eventos tienen identidad regional.
- Se muestran límites y nodos con el nivel de precisión que los datos permitan.

No significa que el primer lanzamiento tenga modelada cada calle, edificio o interior de los 168 municipios. Los municipios estarán presentes como nodos y datos desde el principio; la reconstrucción detallada de cada barrio se amplía por lotes, sin bloquear el mundo nacional.

## 4. Mapa y fuentes geográficas

Alternativas a investigar:
- Datos de OpenStreetMap para calles, caminos, edificios y POI, respetando ODbL, atribución y condiciones de base de datos.
- Límites oficiales y estadísticas territoriales cuando exista acceso y licencia.
- Natural Earth para capas generales adecuadas a escala nacional.
- Datos sintéticos para lotes y barrios ficticios cuando no haya datos fiables.

Nunca raspar tiles de un proveedor y redistribuirlos como si fueran propios. Preferir generar/servir vector tiles desde datos autorizados y empaquetar capas estáticas optimizadas para móvil. Diseñar caché offline donde sea legal y técnicamente viable.

## 5. Parcelas y asignación de vivienda

Una parcela es una superficie única del mapa con:
- Identificador persistente.
- Región y geometría.
- Uso/zona, accesibilidad y servicios próximos.
- Estado: disponible, ocupada, reservada, pública o fuera de mercado.
- Edificación, propietario, contrato y cargas.

La compra/asignación se realiza con una transacción atómica y restricción única. Dos jugadores no pueden adquirir simultáneamente la misma parcela. Las subdivisiones, fusiones y cambios de zonificación requieren versionado histórico.

## 6. Ciudades e instituciones

Cada ciudad/asentamiento urbano incluido como jugable debe tener como mínimo una zona residencial/parcelas, una sucursal o agencia del banco provincial correspondiente de la red Némesis Bank (o del banco territorial de Isla de la Juventud), un centro de salud (policlínico/consultorio) y acceso a una red hospitalaria. En cabeceras municipales y centros regionales el paquete incluye hospital o instalación de mayor capacidad; cuando el tamaño no justifique un hospital propio, el centro de salud enlaza mediante ruta a su hospital de referencia. Cada ciudad dispone además de mercado o punto de abastecimiento, acceso al transporte y trámites básicos. La cobertura se valida por ciudad/municipio, no se deja como edificios meramente decorativos.

La presencia de un edificio en el mapa no debe ser solo decorativa: debe enlazar con una interfaz, capacidad, horarios, coste, inventario, personal o servicio.

### Instituciones de cada jurisdicción

Cada una de las 15 provincias tiene un gobierno provincial, un banco provincial de Némesis Bank y una tesorería provincial. Isla de la Juventud conserva su categoría de municipio especial y cuenta con una administración territorial, un banco y una tesorería equivalentes. Existe un solo Gobierno Central, un único Banco Central Némesis y una Tesorería Nacional para todo el país. Los bancos y tesorerías subnacionales mantienen libros y balances separados; CUP sigue siendo una moneda nacional común. Ver documento 63.

## 7. Transporte y viajes

Modelar una red de nodos y aristas:
- Carreteras y rutas interurbanas.
- Ferrocarril donde la fuente geográfica y el diseño lo justifiquen.
- Ferris/conexiones marítimas y aéreas en fases posteriores.
- Terminales, paradas y transbordos.

Cada ruta tiene duración, precio, capacidad, frecuencia, horarios, estado y eventos de interrupción. El viaje conserva la provincia de origen del perfil como dato histórico, pero la ubicación actual del personaje cambia al finalizar la ruta.

No publicar tiempos o disponibilidad como “reales” si son valores ficticios o de equilibrio.

## 8. Criterios de aceptación geográfica

- 15 provincias + municipio especial cargados sin duplicados.
- Inventario municipal completo con fuente, código y fecha.
- Toda región tiene al menos un spawn, un nodo de transporte y servicios mínimos.
- Existe ruta de viaje alcanzable entre cada par de territorios requeridos.
- Cada parcela tiene ID y no permite doble asignación.
- Las geometrías se validan: sin autointersecciones críticas, coordenadas invertidas ni ubicaciones imposibles.
- Atribución/licencia del mapa visible y registrada.


## 9. Armonización con vivienda y servicios urbanos

La asignación de parcelas del apartado 5 se interpreta junto con NC-039 y el documento 30: la parcela identifica un edificio o terreno exterior único, no una casa nueva por jugador. Los bloques residenciales comparten una sola fachada y contienen unidades de apartamento/habitación independientes, cada una con propiedad/contrato e interior privado instanciado. Las casas individuales utilizan parcelas fijas y limitadas. Nunca se clona una fachada al crear una cuenta.

Los establecimientos mínimos por localidad, municipio y capital provincial se especifican en el documento 28. Cada nodo municipal tendrá servicios esenciales representados; los asentamientos pequeños pueden usar edificios compactos o agencias, mientras los hospitales de referencia, universidades y aeropuertos se concentran por escala. La generación eléctrica es regional y las ciudades tienen distribución/subestación y servicio, no una central térmica completa obligatoria en cada una.

El inventario de nombres municipales, límites, geometrías, barrios y puntos de servicio aún debe verificarse con datos oficiales y licencia geográfica antes de cargar el mapa productivo. Que un municipio aparezca como nodo no significa que todas sus calles o edificios estén modelados.


## 10. Instituciones y geografía administrativa

- Las 15 provincias y el municipio especial son jurisdicciones estables, con `territory_id` propio.
- Toda provincia tiene una administración provincial, un banco provincial y una tesorería provincial.
- Isla de la Juventud tiene instituciones territoriales equivalentes, sin cambiar su tipo geográfico.
- El Gobierno Central, el BCN y la Tesorería Nacional son instituciones únicas de alcance nacional.
- La base de datos comparte infraestructura, pero registros, libros, permisos y estadísticas se aíslan por `territory_id` e `institution_id`.
- Los nodos urbanos pueden mostrar sucursales de la institución territorial; no crean nuevas instituciones financieras por cada edificio.
- El servicio mínimo nacional exige que cada jurisdicción tenga una zona de aparición, un punto de transporte y servicios esenciales funcionales. El detalle de calles/interiores puede expandirse por lotes.
