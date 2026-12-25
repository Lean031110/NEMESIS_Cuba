# 21 — Assets gratuitos, contenido y expansión futura

## 1. Política de recursos visuales y sonoros

La dirección visual aprobada para el mundo es pixel art 2D con proyección isométrica 2.5D 2:1 (VIS-002, NC-107). Se priorizan recursos ligeros, modulares y legibles en teléfonos modestos: sprites, tilesets, iconos, interfaz, personajes, vehículos, edificios y objetos con escala compatible; paletas coherentes; variantes para interiores, negocios y viviendas; y descarga bajo demanda por región. La proyección pertenece al cliente y no altera la cuadrícula lógica ni la autoridad del servidor.

No descargar un paquete completo sin auditar su licencia. “Gratis”, “free download” o “royalty-free” no significan automáticamente que pueda redistribuirse o usarse comercialmente.

## 2. Registro de licencias por asset

Cada recurso externo tendrá una ficha con asset_id, nombre, autor y URL original; archivo/versión y hash; licencia exacta y versión; permiso de uso comercial, modificación y redistribución; requisito de atribución y texto exacto de crédito; restricciones, marcas, dependencias y fecha de verificación; y ubicación del archivo de licencia dentro del proyecto.

No integrar recursos sin ficha y comprobación. Conservar copia de los términos aplicables sin sustituir la licencia original. Revisar incompatibilidades con la licencia que finalmente se elija para el videojuego.

## 3. Fuentes candidatas

- **Kenney:** muchas páginas publican assets CC0 y su FAQ indica que pueden utilizarse incluso en proyectos comerciales sin atribución obligatoria. Verificar la licencia del paquete concreto y conservar su archivo LICENSE.
- **OpenGameArt:** catálogo con licencias variadas; cada elemento debe revisarse individualmente (CC0, CC-BY, GPL y otras no son intercambiables).
- **Material propio:** priorizar elementos originales para dar identidad a las ciudades ficticias y evitar depender de paquetes genéricos.
- **Iconos y fuentes:** comprobar licencia, atribución, cobertura de caracteres en español y uso en producto comercial.

## 4. Coherencia artística

Crear guía de estilo con escala de tiles y proporciones; cámara isométrica 2.5D aprobada por el propietario según VIS-002; el benchmark valida rendimiento, escala y legibilidad; paletas y códigos de color para barrios, zonas y servicios; jerarquía visual de edificios, calles e interiores; animaciones de bajo coste; contraste, tamaño de texto y accesibilidad; reglas de composición para negocios, vivienda, transporte y UI.

Los paquetes gratuitos pueden servir para prototipos; no deben mezclarse sin dirección artística. La identidad visual final requiere revisión de consistencia.

## 5. Contenido generado por jugadores

La red social será textual. Las plantillas permiten variedad sin cargar imágenes: tipografía, fondos vectoriales simples, stickers, marcos y colores preaprobados; plantillas para reels, anuncios de negocio, empleo, eventos y estados; límites de caracteres por tipo; no ejecutar HTML, CSS, scripts ni enlaces arbitrarios enviados por usuarios; sanitizar texto, bloquear contenido abusivo y permitir reportar.

## 6. Módulos futuros ya previstos en contratos

Aunque no se implementen en la primera versión, diseñar puntos de extensión para fábricas por ciudad y cadenas productivas; agricultura, pesca y producción regional; almacenes, carga, distribución y empresas logísticas; puertos, aeropuertos, terminales y viajes al extranjero; turismo, hoteles, alquileres y servicios internacionales ficticios; importaciones/exportaciones simuladas y aduanas del universo; servicios energéticos, apagones, agua y comunicaciones; eventos culturales, deporte, educación y asociaciones; mascotas y actividades de ocio. Las salas de chat textual, amistades, grupos y fiestas están especificadas en doc 36; solo chat abierto sin moderación, voz/vídeo y adjuntos permanecen diferidos.

## 7. Viajes al extranjero

Se considera expansión futura, no requisito del MVP. Exigirá catálogo de países/ciudades y permisos ficticios; rutas internacionales, aeropuertos/puertos y tarifas; moneda extranjera puramente ficticia si se necesita, nunca asociada a monedas reales negociables; reglas de residencia y duración dentro del juego, sin presentarlas como asesoría real; protección contra fuga de CUP, arbitraje y abuso de cuentas; catálogo de bienes importados/exportados, impuestos y logística; revisión legal de pagos y distribución.

## 8. Servicios urbanos y cortes de suministro

Como futura capa sistémica, cada localidad puede simular electricidad, agua, conectividad, recogida de residuos y transporte. Una interrupción se representa como estado de servicio con zona, inicio, previsión, impacto y alternativas. El widget de apagón solo se muestra cuando exista un subsistema energético o una incidencia del mundo confirmada; no se inventa un estado real de Cuba.

Los servicios pueden afectar producción, conservación de inventario, movilidad y vida, pero necesitan límites para que un fallo general no vuelva injugable el mundo.

## 9. Criterios para añadir una futura función

Antes de aceptar una idea nueva, comprobar qué problema o experiencia mejora; qué módulo la posee; qué datos necesita y quién es autoridad; qué fuente/sumidero económico crea; qué acciones permite offline; qué abuso o efecto secundario genera; qué dependencias añade; qué cuesta mantenerla; qué pruebas demostrarán que funciona; y si puede reutilizar contratos existentes.

Si no se puede responder, entra al backlog como hipótesis, no al MVP.


## 10. Generación de arte con IA y control de calidad

Pipeline recomendado: recursos CC0 verificados como base de prototipo; arte original para edificios cubanos, rótulos, mobiliario y personajes distintivos; generación con IA para bocetos, propuestas de paleta, objetos aislados y referencias originales; edición manual para cuadrícula, bordes, sombras, perspectiva, animaciones y atlas; validación en motor sobre el mapa real.

Una imagen generada no se acepta directamente como tileset. Revisar que los tiles encajen, que no haya líneas de un píxel, que las escalas y puntos de apoyo coincidan, que las animaciones mantengan proporciones y que el sprite sea legible a tamaño de juego. Pixelorama, LibreSprite o Aseprite pueden servir para organizar capas, celdas, paletas y exportar atlas; seleccionar herramienta según licencia y coste.

Se pueden usar Kenney Tiny Town/Tiny City como base CC0 tras verificar el paquete y conservar su licencia. No se mezclan recursos de licencias incompatibles ni se usa Sunnyside World para entrenar modelos: la licencia del creador consultada prohíbe ese uso. La IA no sustituye la ficha de procedencia, licencia, autor, hash y revisión de cada asset.

El objetivo visual es definir claramente edificios y objetos con pixel art ligero, no texturas realistas. La IA puede acelerar variantes, pero el criterio final es consistencia manual y rendimiento en Android modesto.


## 11. Audio y radio futura

El catálogo de sonidos debe priorizar material original/CC0 verificado y conservar una ficha de licencia por archivo. La radio comercial es una función futura y se rige por doc audio/38: derechos de composición y master, autorización de uso en videojuego interactivo, distribución/caché y territorios. No transmitir audio personalizado desde el servidor de simulación; usar archivos estáticos CDN y metadatos de playlist. No usar música comercial hasta tener contratos adecuados.


## 12. Bibliotecas territoriales compartidas y perfiles ambientales

Los assets de producción se organizan en una biblioteca nacional compartida. Un mismo arquetipo de estructura (por ejemplo, sucursal bancaria, CADECA, mercado, correos, policlínico o escuela) reutiliza el mismo prefab y los mismos sprites en todas las provincias y municipios. No se crean copias o rediseños por provincia; la capacidad, inventario, personal, horarios, precios y demás comportamiento se resuelven mediante datos de simulación.

El entorno geográfico utiliza perfiles `INLAND` y `COASTAL`. El segundo incorpora mar, costa, arena/playa, malecones y activos marítimos solo donde la geografía de la zona jugable los justifique. El perfil costero no sustituye la biblioteca común de estructuras.

Las viviendas reutilizan una fachada y huella comunes por categoría económica; su interior se instancia y personaliza por propiedad. La taxonomía, los IDs y los criterios son obligatorios según [VIS-001](architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md). La ficha de licencia, autoría, versión, hash y atribución de cada asset continúa siendo obligatoria; la reutilización no elimina los controles de derechos de la sección 2.

## 13. Registro de activos de la tercera pasada (2026-12-10)

`tools/world-content/content/assets/registry.json` registra autor, procedencia,
URL de origen, licencia exacta, permisos, atribución, archivo, SHA-256, versión y
estado (`draft`, `review`, `approved`, `rejected`). La validación vive en
`tools/world-content/src/assets.mjs`.

Los 15 prefabs actuales son `code-drawn-placeholder` en estado `draft` con
licencia del proyecto. No son arte final aprobado, no se importó arte de la PR
#2 y ningún activo está `approved`. Un activo aprobado exige archivo, SHA-256,
URL de origen y permiso de redistribución.
