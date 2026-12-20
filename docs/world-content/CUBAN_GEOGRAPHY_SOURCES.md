<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0f8f1180723f9a6ed9607339c228882fb3bab6b3745f62afcab255e86b76ec7e -->

# Fuentes cubanas reales y su efecto en el modelo

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1e64f1c8cf48176fd8736bb8cf4df08a57940dd6c29355e7858b438492ef26b6 -->

**v0.1:** el barrio inicial es sintético. El motor de #79 amplía tools/world-content con proyección, grafo, partición, hashes y procedencia; geo-registry empieza vacío. El registro exporta a packages/domain/data/playable-scenes.json. Fastify verifica el paquete y sirve exclusivamente Barrio Primer Encuentro en GET /worlds/:worldId/neighborhood. El cliente valida el hash y la paridad geométrica antes de dibujar con Phaser. La conversión de cartografía real a escenas jugables sigue pendiente. Ninguno de los 168 municipios queda certificado por este rescate. No distribuir el piloto ODbL de #75 hasta revisar sus condiciones.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Fecha de consulta de todas las fuentes: **2026-12-08**. Este documento separa lo
que está verificado en una fuente oficial cubana, lo que es secundario y lo que
**no** se ha podido verificar. El catálogo jugable `camaguey-demo` es sintético:
estas fuentes se usaron para la **nomenclatura y la estructura administrativa**,
no para geometría ni para coordenadas.

Desde la versión 2 del registro, la tabla de la DPA de la ONEI se leyó **completa**
(no solo Camagüey) y de ella se generó el paquete de referencia nacional
`reference/cuba-administrative/`: **15 provincias, 1 municipio especial y 168
municipios contando el especial**, sin geometría y sin marcar nada como jugable.
Ver la sección 7.

## 1. División político-administrativa vigente

### 1.1 Ley No. 110 de 2010

- **Título:** Ley No. 110 «Modificativa de la Ley No. 1304 de 3 de julio de 1976
  de la División Político-Administrativa».
- **Publicación:** Gaceta Oficial No. 023/2010, págs. 139-140 (extracto
  consultado en un repositorio jurídico, no en el sitio de la Gaceta).
- **URL consultada:** http://juriscuba.com/wp-content/uploads/2015/10/Ley-No.-110-De-la-Division-Politica-Administrativa.pdf
- **Afirmación que sostiene:** el territorio nacional se divide en **quince
  provincias y ciento sesenta y ocho municipios**, incluido el municipio especial
  Isla de la Juventud, y Camagüey figura entre las quince provincias.
- **Límite de la evidencia:** del extracto leído solo constan literalmente los
  artículos 1 a 4 (lista de provincias y los municipios de Pinar del Río y La
  Habana). **No** se ha leído el artículo con la lista de municipios de Camagüey
  en el texto de la ley; esa lista se toma de la ONEI (1.2). El PDF es un espejo
  no oficial: para uso jurídico hay que citar la Gaceta Oficial.

### 1.2 División Político-Administrativa (DPA) de la ONEI

- **Título:** «Cuba. División Político-Administrativa».
- **Editor:** Oficina Nacional de Estadística e Información (ONEI), República de
  Cuba.
- **URL:** https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF
- **Afirmación que sostiene:** la tabla completa de territorios de la DPA. En
  esta sesión se leyeron las claves **21 a 35** (territorios provinciales) y la
  **40** (territorio especial), con el siguiente recuento: Pinar del Río 11,
  Artemisa 11, La Habana 15, Mayabeque 11, Matanzas 13, Villa Clara 13,
  Cienfuegos 8, Sancti Spíritus 8, Ciego de Ávila 10, Camagüey 13, Las Tunas 8,
  Holguín 14, Granma 13, Santiago de Cuba 9, Guantánamo 10 = **167 municipios**,
  más el territorio especial **40** con **1 municipio especial** (Isla de la
  Juventud, código 4001) = **168**.
- **Camagüey (clave 30)** es el caso verificado con más detalle, con sus **13
  municipios** codificados del 01 al 13:

  | Código | Municipio |
  | --- | --- |
  | 3001 | Carlos M. de Céspedes |
  | 3002 | Esmeralda |
  | 3003 | Sierra de Cubitas |
  | 3004 | Minas |
  | 3005 | Nuevitas |
  | 3006 | Guáimaro |
  | 3007 | Sibanicú |
  | 3008 | Camagüey |
  | 3009 | Florida |
  | 3010 | Vertientes |
  | 3011 | Jimaguayú |
  | 3012 | Najasa |
  | 3013 | Santa Cruz del Sur |

- **Uso en el catálogo:** los nodos de referencia `cu-camaguey` y
  `cu-camaguey-camaguey` guardan `metadata.administrativeCode` (`30` y `3008`) y
  el nombre oficial, sin geometría.

### 1.3 Anuario Estadístico de Camagüey 2023

- **Título:** «Anuario Estadístico de Camagüey 2023».
- **Editor:** Oficina Nacional de Estadística e Información de Camagüey.
- **URL:** http://www.onei.gob.cu/sites/default/files/publicaciones/2024-12/anuario-estadistico-provincial-2023-camaguey.pdf
- **Afirmación que sostiene:** Cuba pasó de 14 provincias y 169 municipios (Ley
  1304, 3 de julio de 1976) a **15 provincias y 168 municipios** con la nueva
  división establecida a partir de 2011; la publicación recoge indicadores por
  municipio de Camagüey.
- **Uso:** confirma que la DPA cambia por ley y que el catálogo no puede tratar
  provincias y municipios como constantes inmutables.

### 1.4 Decreto-Ley No. 269 de 2010 (límites)

- **Título:** Decreto-Ley No. 269, modificativo de la Ley No. 1304, sobre límites
  territoriales.
- **Editor:** Consejo de Estado de la República de Cuba.
- **URL:** https://www.fgr.gob.cu/sites/default/files/2021-04/Decreto%20Ley%20269.pdf
- **Afirmación que sostiene:** el artículo 10 describe cesiones de territorio
  entre municipios de Camagüey (por ejemplo, Esmeralda cede a Sierra de Cubitas
  parte del asentamiento Banao; Minas cede a Sierra de Cubitas el área de la loma
  Las Guásimas; Sibanicú cede a Minas la zona norte y asentamientos aledaños;
  Guáimaro cede a Minas el área norte de la UBPC La Prudenciana).
- **Uso:** prueba documental de que los límites municipales son móviles. Por eso
  el modelo no incrusta polígonos oficiales ni deduce pertenencia territorial de
  coordenadas: la pertenencia se declara con `parentId`.

## 2. Ciudad de Camagüey (nivel sub-municipal)

### 2.1 Portal Camagüey de EcuRed (fuente secundaria, no oficial)

- **Título:** «Portal:Camagüey», EcuRed (enciclopedia colaborativa cubana).
- **URL:** https://www.ecured.cu/Portal:Camag%C3%BCey
- **Afirmación que sostiene:** la ciudad de Camagüey es la cabecera provincial y
  está dividida en **cuatro distritos**; el portal enumera consejos populares
  (Previsora, La Esperanza, San Blas Oeste, Edén-Juruquey, Puerto Príncipe,
  Lenin-Albaisa, Garrido-La Caridad, Jayamá, Julio Antonio Mella, Vista Hermosa,
  La Belén, Agramonte-Simoni, Vigía-Florat, Centro, San Juan de Dios, América
  Latina, Buenos Aires-Bella Vista, entre otros).
- **Límite de la evidencia:** EcuRed **no es una fuente oficial** y la lista del
  portal no es estable ni exhaustiva; en el extracto consultado aparecen más
  nombres de los que un recuento cerrado permitiría afirmar. **No** se ha
  verificado el número exacto de consejos populares ni sus códigos.
- **Uso:** solo como pista de nomenclatura para el nivel `neighborhood`. El
  catálogo demo **no** reutiliza esos nombres: usa barrios ficticios
  (`demo-barrio-almendros`, `demo-barrio-centro`) para no sugerir que reproduce
  la ciudad real.

### 2.2 Informe de rendición de cuenta del Gobierno Provincial de Camagüey (2025)

- **Título:** «Informe de rendición de cuenta del Gobierno Provincial de Camagüey
  a la Asamblea Nacional del Poder Popular».
- **Editor:** Asamblea Nacional del Poder Popular / Gobierno Provincial de
  Camagüey.
- **URL:** https://www.parlamentocubano.gob.cu/sites/default/files/documento/2025-07/informe-de-rendicion-de-cuenta-de-la-provincia-camaguey-ante-la-anpp-20.6.25-vf.pdf
- **Afirmación que sostiene:** la provincia registra **93 barrios precarios, 25
  focos y 9 degradados**, con 45 665 habitantes y 14 726 viviendas, concentrados
  sobre todo en los municipios de Camagüey (37), Florida (22) y Nuevitas (13),
  que representan el 61 % de los barrios y focos.
- **Uso:** confirma que la unidad «barrio» es una unidad real de política pública
  y que el nivel `neighborhood` del modelo tiene sentido operativo. **No** se usa
  para ubicar barrios reales ni para caracterizar a sus habitantes; el catálogo
  demo no representa barrios reales.

## 3. Cifras que se citan con cautela

- La portada de **onei.gob.cu** muestra para Camagüey una superficie de
  15 283,16 km² y una población de 758 856, mientras el **Anuario Demográfico
  2024** de la misma ONEI da 653 203 habitantes para 2024. Son cifras de años y
  criterios distintos. En este trabajo **no se usan como dato duro** ni se
  incorporan al catálogo; se dejan registradas para que un trabajo posterior las
  concilie con su año de referencia.

## 4. Búsquedas que no dieron resultado utilizable

- **Geometrías oficiales descargables** (shapefiles/GeoJSON de municipios o
  consejos populares de Camagüey) publicadas por la ONEI, GEOCUBA u otra entidad
  cubana: no se encontró un servicio público y licenciado en esta sesión.
- **Lista oficial codificada de consejos populares** de la ciudad de Camagüey:
  no encontrada; solo listas secundarias.
- **Texto completo de la Ley 110** con el articulado de Camagüey: no verificado
  (solo extracto).
- **Cartografía de barrios precarios**: el informe parlamentario da cifras, no
  geometría.

## 5. Decisiones de diseño que se derivan de estas fuentes

1. **La jerarquía es declarativa, no derivada de coordenadas.** Como los límites
   cambian por ley (Decreto-Ley 269) y no hay geometría oficial licenciada, la
   pertenencia se expresa con `parentId` + `relationToParent`, y las coordenadas
   son del mundo de juego.
2. **Tipos extensibles.** La DPA cubana se reorganizó en 2011 (Ley 110) y puede
   volver a hacerlo. Un `enum` cerrado de provincias y municipios habría quedado
   obsoleto; el esquema valida la forma y las relaciones, no una lista política.
3. **Códigos administrativos en `metadata`, nunca en el `id`.** Si un código
   cambia, los ids estables del juego no se rompen.
4. **Nombre visible + `localization`.** Se guarda el nombre en español de Cuba
   (`es-CU`) con nombres alternativos y notas, sin imponer un único idioma.
5. **El catálogo jugable es sintético.** Los nodos de referencia solo repiten
   nombre y código; no hay coordenadas, áreas ni distancias oficiales. Cualquier
   afirmación geográfica real queda fuera del catálogo y se cita aquí.
6. **Paquete de referencia separado.** Implementado en la versión 2:
   `reference/cuba-administrative/` es un catálogo de solo lectura
   (`catalogRole: "reference"`), con su cita, su fecha de consulta y su nivel de
   confianza, y no se mezcla con el contenido jugable.

## 6. Advertencias de integridad

- Las URLs de PDF de la ONEI y del Parlamento pueden cambiar; se citan con fecha
  de consulta y título exacto.
- Ninguna cifra de este documento se ha inventado. Donde no hubo verificación se
  dice explícitamente «no verificado».
- Este documento no convierte el proyecto en una fuente cartográfica ni
  geográfica oficial.

## 7. Paquete de referencia nacional (implementado en la versión 2)

- **Archivo generado:** `tools/world-content/reference/cuba-administrative/cuba-administrative.json`
  (184 localizaciones: 1 país, 15 provincias, 167 municipios y 1 municipio especial).
- **Generador:** `source.mjs` (tabla transcrita de la DPA) + `build-reference.mjs`
  (`--check` para detectar derivas). Los ids son `cu-…` derivados del nombre con
  las tildes plegadas; el código administrativo va aparte, en
  `administrativeCode`.
- **Fuente única de los 15 territorios y sus municipios:** la DPA de la ONEI
  citada en 1.2, consultada el 2026-12-08. Ley 110 de 2010 sostiene el marco
  (15 provincias, 168 municipios incluido el especial).
- **Isla de la Juventud** se modela como `special-municipality`, hija directa del
  país, con `metadata.territoryCode: "40"`. No es una provincia y no contiene
  municipios; cuenta como uno de los 168.
- **Grafías conservadas con tilde** y con la fuente tal cual: Güines, Alquízar,
  Güira de Melena, Ciénaga de Zapata, Jagüey Grande, Cabaiguán, Quemado de
  Güines, Mayarí, Niceto Pérez, Bartolomé Masó (Granma), Songo–La Maya
  (Santiago de Cuba), Camagüey, Ciego de Ávila, Sancti Spíritus.
- **Notas de grafía** registradas en el propio registro (`nameNote`), no como
  sustituciones silenciosas. Solo hay tres, y todas nacen de la extracción de
  texto del PDF de la ONEI:
  - *Antilla* (Holguín, 04): el PDF extrae «Antillas»; la grafía oficial del
    municipio es «Antilla».
  - *Bartolomé Masó* (Granma, 11): el PDF extrae «Bartolome Masó» sin tilde; la
    grafía oficial es «Bartolomé Masó».
  - *Songo–La Maya* (Santiago de Cuba, 05): el PDF extrae «Songo - La Maya»; la
    grafía oficial usa raya: «Songo–La Maya».
- **Confianza:** `high` para provincia/municipio y sus códigos (transcritos de la
  tabla oficial); `medium` en las tres grafías con nota, porque la DPA no es un
  diccionario normativo de topónimos.
- **Limitaciones:** el PDF de la DPA es la única fuente oficial usada para la
  lista completa; no se ha contrastado municipio por municipio con la Gaceta
  Oficial. No hay geometría, ni barrios, ni consejos populares, ni población, ni
  superficies en el paquete. Si una unidad cambiara por ley, el paquete quedaría
  desactualizado: se regenera desde `source.mjs` y se revisa la fecha de consulta.
