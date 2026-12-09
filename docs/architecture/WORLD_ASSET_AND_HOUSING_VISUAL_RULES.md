# Especificación canónica — Assets compartidos del mundo y niveles visuales de vivienda

**ID de decisión:** `VIS-001`  
**Fecha:** 2026-12-09  
**Estado:** **APROBADA POR EL PROPIETARIO — SPECIFIED**. Es una regla de producto y arte; no afirma que los assets o el renderizado estén implementados ni verificados.  
**Alcance:** ciudades, municipios, provincias, estructuras públicas/comerciales y viviendas de jugadores.  
**Precedencia:** esta especificación gobierna la reutilización visual y las fachadas residenciales. Complementa, sin sustituir, los contratos de geografía (05), servicios urbanos (28), arte (24), assets/licencias (21), vida y vivienda (14), vivienda/energía (30) y línea base de implementación (48).

## 1. Decisión principal

NÉMESIS CUBA tendrá **un mundo visual compartido y consistente para todos los jugadores**. Los edificios y estructuras de un mismo tipo reutilizan los mismos assets y prefabs en todas las provincias y municipios. La localización puede cambiar los datos y el comportamiento de una entidad, pero no inventa otra apariencia para el mismo arquetipo.

La única diferencia ambiental territorial de primer nivel aprobada aquí es el perfil de entorno:

- **Interior / no costero (`INLAND`):** conjunto base de ciudad y paisaje terrestre, sin mar ni playa añadidos artificialmente.
- **Costero (`COASTAL`):** conjunto ambiental marítimo con mar/agua abierta, línea de costa, arena y playas donde corresponda, malecones, paseos, vegetación litoral y elementos portuarios o náuticos cuando la localidad los justifique.

El perfil costero añade o sustituye las piezas del entorno natural necesarias, pero **no crea una biblioteca diferente para cada provincia**. Se sigue reutilizando el catálogo común de calles, servicios, comercios, bancos, viviendas, mobiliario y señalética.

La regla aplica por igual a todos los jugadores: una ubicación no puede verse con assets diferentes según quién la visite, salvo estados compartidos del mundo (hora, clima, evento o daño visible) calculados y replicados de forma coherente.

## 2. Perfil geográfico de cada localidad

### 2.1 Clasificación

Cada asentamiento o zona jugable debe declarar un `environment_profile` explícito:

- `INLAND`
- `COASTAL`

La clasificación se determina con geometría/datos geográficos autorizados y la ubicación real de la zona jugable, no por el nombre de la provincia, por una suposición del agente ni por una etiqueta cultural.

La provincia o el municipio pueden contener zonas de ambos perfiles. Si un municipio tiene costa, solo los asentamientos, distritos o chunks realmente vinculados a esa costa reciben los elementos marítimos. Un barrio interior de ese mismo municipio no debe mostrar una playa porque el municipio tenga algún tramo de litoral.

### 2.2 Contenido del conjunto costero

El perfil `COASTAL` puede combinar, según la geografía de cada sitio:

- mar, agua abierta, oleaje sencillo y transiciones de orilla;
- arena, playa, dunas y vegetación litoral;
- malecones, paseos, muelles, embarcaderos y elementos de puerto;
- barcos, boyas, redes y objetos náuticos donde sean pertinentes;
- señalética, mobiliario y sonidos ambientales propios del litoral.

No toda localidad costera necesita todos estos elementos. La presencia de playa, puerto, muelle o malecón se decide por la geografía y el diseño del lugar, no se genera automáticamente por marcarlo como costero.

### 2.3 Contenido del conjunto interior

El perfil `INLAND` utiliza el entorno terrestre común: suelo urbano, aceras, calles, patios, vegetación, parques y transiciones de barrio apropiadas a la localidad. No incorpora mar, playas ni infraestructura marítima salvo que exista una característica geográfica concreta que lo justifique.

## 3. Estructuras y entidades: una apariencia común entre provincias

Cada clase de estructura utiliza un **arquetipo visual compartido**. Ejemplos:

- sucursal de Némesis Bank;
- Banco Central Némesis y sus instalaciones;
- CADECA;
- bodega, mercado y tienda;
- oficina de correos;
- policlínico, hospital y farmacia;
- escuela, universidad y centro de formación;
- estación de policía y bomberos;
- oficina administrativa;
- terminal, parada y estación de transporte;
- restaurante, cafetería, negocio y local de servicios;
- subestación y oficina de atención eléctrica.

Cuando dos entidades pertenecen al mismo arquetipo, utilizan el mismo `visual_prefab_id` y el mismo conjunto de sprites/animaciones en Camagüey, La Habana y el resto del país. **El banco de Camagüey se ve igual que el banco de La Habana**; lo mismo se aplica al resto de entidades equivalentes y a todos los municipios.

Las diferencias de función o escala que sean necesarias se modelan como datos de la entidad: capacidad, horarios, personal, servicios disponibles, inventario, colas, estado operativo y reglas locales. No se resuelven dibujando una versión provincial distinta del mismo edificio.

Una sede central y una sucursal pueden ser arquetipos diferentes si su función lo exige; la regla de identidad se aplica entre estructuras del mismo arquetipo, no obliga a que edificios con funciones distintas sean idénticos.

### 3.1 Identidad visual frente a datos locales

La definición de una estructura debe separar:

| Capa | Contenido | ¿Puede cambiar por provincia/municipio? |
|---|---|---|
| Arquetipo visual | fachada, volumen, sprites, materiales, techo, puertas y animaciones | No, si el arquetipo es el mismo |
| Entorno | suelo, costa, vegetación, agua, paisaje y mobiliario ambiental | Sí, según `environment_profile` y geografía |
| Identidad de entidad | nombre, ID, ubicación y titular institucional | Sí, como datos |
| Operación | horarios, capacidad, inventario, personal, colas y estado | Sí |
| Simulación regional | precios, salarios, demanda, oferta, producción, eventos, clima y políticas | Sí, según reglas y datos autorizados |

Los rótulos de texto y datos visibles pueden mostrar el nombre y estado de la entidad; no deben convertirse en una fachada provincial alternativa. No se crearán variaciones visuales por jugador.

## 4. Qué cambia por provincia y qué no

### Sí puede cambiar por provincia, municipio o localidad

- economía y condiciones del mercado;
- productos, recursos, existencias y cadenas de suministro;
- empleos, salarios, vacantes y demanda laboral;
- capacidad, personal, horarios y disponibilidad de servicios;
- eventos, misiones, costumbres, NPC y rutinas;
- clima y efectos ambientales, con fuentes, simulación u overrides documentados;
- rutas, transporte, tiempos y costes del juego;
- políticas y parámetros regionales aprobados;
- perfil ambiental costero/interior y su paisaje asociado.

### No cambia por provincia si la entidad es del mismo arquetipo

- el modelo exterior del banco, CADECA, mercado, escuela, hospital u otra estructura equivalente;
- la familia de sprites, proporciones, silueta y materiales de esa estructura;
- las fachadas residenciales de una misma categoría de vivienda;
- la escala visual y el diseño exterior de una casa por el hecho de que su propietario sea otro jugador.

Los datos no se deben codificar dentro de sprites específicos de una provincia. El cliente resuelve el asset por arquetipo y perfil ambiental; el servidor conserva la autoridad de los datos operativos y regionales.

## 5. Viviendas: categorías económicas y fachadas por nivel

Las viviendas tendrán varias categorías visuales relacionadas con su valor, tamaño, calidad y capacidad. El catálogo inicial se organiza en cinco niveles:

| Código estable | Nombre visible | Carácter exterior | Escala relativa |
|---|---|---|---|
| `ECONOMY` | Económica | vivienda sencilla, pequeña y funcional | Pequeña |
| `STANDARD` | Estándar | vivienda modesta y mejor equipada | Pequeña–media |
| `FAMILY` | Familiar / amplia | más superficie y espacios diferenciados | Media–grande |
| `UPPER` | Alta | fachada más amplia y acabados superiores | Grande |
| `LUXURY` | Lujo | vivienda de mayor tamaño y presencia | Muy grande |

Estos niveles son **categorías visuales**, no precios fijos. Los umbrales económicos, importes y reglas para asignar una categoría se definirán en el catálogo económico y en los parámetros aprobados; esta especificación no inventa precios en CUP. La valoración puede considerar superficie, tipo, conservación, equipamiento y ubicación. La categoría visual asignada a una propiedad debe quedar identificada de manera estable en el catálogo de esa propiedad.

### 5.1 Regla de fachada

- Cada categoría tiene una fachada/prefab exterior común y una huella de parcela definida.
- Todas las viviendas `ECONOMY` se ven como el mismo tipo económico; todas las `STANDARD` como el mismo tipo estándar, y así sucesivamente.
- Todas las viviendas `UPPER` y `LUXURY` mantienen el mismo diseño exterior de su categoría en todas las provincias y municipios.
- Las categorías superiores ocupan fachadas y huellas progresivamente mayores; una casa económica no se presenta exteriormente como una mansión.
- La fachada no se personaliza individualmente por dueño: no se cambian por jugador el diseño, los materiales, el volumen, la planta exterior ni los elementos principales.
- Una propiedad costera conserva su categoría de vivienda; el perfil costero afecta al terreno y entorno compartido, no transforma la fachada en otra clase económica.
- Los bloques de apartamentos pueden contener varias unidades privadas detrás de una fachada única compartida, como establece el documento 30.

El catálogo puede incorporar nuevas categorías o revisar un prefab mediante una nueva decisión documentada. No se añaden variantes por provincia o por propietario como atajo de personalización.

## 6. Interior: personalización del jugador dentro de los límites de su vivienda

La personalización fuerte ocurre **por dentro**. Cada propiedad apunta a un `interior_template_id` que corresponde a su categoría y tipo estructural.

- Una vivienda económica dispone de una planta, superficie, habitaciones y capacidad de colocación más limitadas.
- Una vivienda estándar permite más opciones dentro de una planta todavía compacta.
- Una vivienda familiar/amplia ofrece más habitaciones y zonas diferenciadas.
- Las categorías alta y lujo permiten interiores de mayor tamaño y más posibilidades de distribución y decoración.
- El jugador elige mobiliario, distribución permitida, colores interiores, iluminación, textiles y objetos decorativos, dentro de los puntos de colocación, colisiones, capacidad y límites de rendimiento definidos para esa vivienda.
- Las instalaciones funcionales dependen de la estructura y del catálogo habilitado; un objeto decorativo no concede una función que el servidor no soporte.

La decoración y distribución se almacenan como estado de la unidad privada, no como una modificación del prefab exterior. Los interiores de propietarios distintos no se mezclan ni se muestran sin autorización. Las visitas se rigen por los permisos de la vivienda y el documento 14.

Personalizar el interior no aumenta silenciosamente la categoría exterior ni convierte una vivienda económica en una de lujo. Para cambiar de categoría, el jugador debe adquirir/alquilar otra propiedad disponible o completar un proceso de mejora explícitamente definido para esa clase; no se permite ampliar la fachada individualmente.

## 7. Modelo de datos recomendado para el catálogo visual

Mantener separados los datos territoriales, el arquetipo de estructura, la propiedad y el estado personalizable. Como mínimo, el catálogo visual debe poder expresar:

- `environment_profile`: `INLAND` o `COASTAL`;
- `structure_archetype_id`: clase funcional/visual de la estructura;
- `visual_prefab_id`: prefab exterior compartido;
- `asset_family_id`: familia de sprites/tiles/animaciones;
- `housing_visual_tier`: `ECONOMY`, `STANDARD`, `FAMILY`, `UPPER` o `LUXURY`;
- `interior_template_id`: planta base del interior;
- `footprint_id`: huella de parcela y colisión;
- metadatos de licencia, versión, hash y procedencia de cada asset.

Los IDs son referencias estables, no valores que deban copiarse manualmente en cada provincia. La provincia y el municipio guardan el contexto y la configuración de simulación; no necesitan duplicar los mismos archivos de imagen.

El modelo puede evolucionar, pero debe conservar estas invariantes y los contratos del documento 45.

## 8. Reglas de carga, reutilización y rendimiento

- Reutilizar el mismo asset por ID en todos los chunks donde corresponda; no clonar archivos por municipio.
- Cargar bajo demanda los chunks y perfiles ambientales necesarios para la zona actual.
- Mantener atlas compartidos, caché y versiones para evitar descargar varias veces el mismo sprite.
- Separar tiles de entorno, estructuras, fachadas residenciales, interiores, personajes, objetos y UI.
- El perfil costero no debe obligar a cargar todo el catálogo marítimo en zonas interiores.
- No incluir assets de terceros sin la ficha, licencia, atribución y hash exigidos por los documentos 21 y 24.
- Las variaciones por clima, hora o eventos usan capas/estados compartidos y ligeros; no crean copias permanentes del mapa.

## 9. Ejemplos de referencia

1. **Camagüey y La Habana:** una sucursal de Némesis Bank usa el mismo prefab, sprites, dimensiones y animaciones en ambas ciudades. Puede tener personal, cola, inventario o servicios distintos si la simulación lo determina.
2. **Municipio costero:** usa el catálogo general de calles y edificios, junto con assets de mar, playa, litoral o puerto únicamente donde la geografía jugable lo respalde.
3. **Municipio interior:** mantiene el entorno terrestre y no recibe playas o malecones artificiales.
4. **Dos jugadores con casas de lujo:** sus fachadas corresponden al mismo prefab de lujo y tienen la huella definida para esa categoría. El interior de cada uno puede ser distinto porque se personaliza de forma privada.
5. **Casa económica:** su fachada se reconoce como económica y su interior ofrece únicamente la superficie, habitaciones, slots y estructuras funcionales de su categoría.

## 10. Criterios de aceptación obligatorios

Una implementación de este sistema no se considera terminada hasta demostrar:

1. La misma estructura del mismo arquetipo usa el mismo `visual_prefab_id` y los mismos assets en al menos dos provincias distintas, incluyendo el ejemplo Camagüey/La Habana.
2. La configuración provincial puede cambiar datos operativos sin cambiar el prefab de la estructura.
3. Una zona `COASTAL` presenta el conjunto marítimo solo en ubicaciones geográficamente justificadas; una zona `INLAND` no hereda playas por proximidad provincial.
4. Un mismo jugador y dos jugadores distintos ven la misma fachada para una vivienda de la misma categoría.
5. Cada uno de los cinco niveles residenciales tiene una fachada y huella reconocibles; las categorías de mayor valor tienen mayor escala que las económicas.
6. La personalización interior se guarda por unidad/propiedad y no modifica el asset exterior.
7. Dos interiores privados no comparten objetos, datos ni cambios sin permiso.
8. Los assets repetidos se referencian por ID y no se duplican innecesariamente por municipio.
9. Todos los assets externos tienen procedencia y licencia verificables.
10. Las reglas siguen siendo legibles y eficientes en el benchmark móvil objetivo.

## 11. Límites y cambios futuros

Esta decisión no determina el inventario oficial de municipios, coordenadas, geometrías, precios, límites económicos, dimensiones finales en píxeles, licencias de un paquete concreto ni el número de unidades disponibles. Esos elementos necesitan su propia fuente, parámetro o evidencia.

No autoriza reconstruir cada edificio real de Cuba ni crear una fachada única para cada negocio o jugador. Los hitos arquitectónicos singulares, si se desean más adelante, deberán registrarse como excepciones específicas y aprobadas; no invalidan la biblioteca compartida como regla base.

## 12. Documentos relacionados

- [05 — Mundo, mapa y geografía](../05_WORLD_MAP_AND_PROVINCES.md)
- [14 — Personaje, vida, vivienda y familia](../14_CHARACTER_LIFE_HOME_FAMILY.md)
- [21 — Assets, contenido y expansión](../21_ASSETS_CONTENT_AND_FUTURE_EXPANSION.md)
- [24 — Dirección visual y pipeline de assets](../24_VISUAL_ART_DIRECTION_AND_ASSET_PIPELINE.md)
- [28 — Ciudades y catálogo de servicios](../28_PRODUCT_EXPERIENCE_AND_APPLICATION_CATALOG_2026-12-02.md)
- [30 — Vivienda, hogar y energía](../30_HOUSING_HOME_ENERGY_AND_POWER_GRID_2026-12-02.md)
- [48 — Línea base de implementación](../implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md)
- [DECISION_LOG](../DECISION_LOG.md)
