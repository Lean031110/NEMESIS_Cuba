# 24 — Dirección visual, mundo 2D y pipeline de assets

**Estado:** dirección artística aprobada por el propietario; benchmark pendiente para validar motor, rendimiento y legibilidad.

## 1. Estilo
Nombre interno: **Costumbrismo Pixel Caribeño**. El mundo combina pixel art nítido con proyección isométrica 2.5D, edificios modulares y escala humana. TheoTown es un benchmark de perspectiva y legibilidad, nunca una fuente de assets. La identidad cubana incluye portales coloniales, mosaicos, adoquines, tejas, balcones, patios, parques, guaguas, almendrones, bicicletas, malecones, cafeterías, bodegas y vegetación tropical. No copiar recursos de otros juegos.

## 2. Cámara y proyección
Dirección vigente: **2D isométrica 2.5D**, con celdas en rombo 2:1. Tile de referencia 32×16 píxeles fuente; personaje orientativo 24×32; nearest-neighbor y escalado entero; pivote en los pies; profundidad por posición lógica, elevación y punto de apoyo. La transformación se aplica exclusivamente en el renderizador y no cambia la cuadrícula lógica ni los contratos del servidor. NC-107 sustituye la proyección anterior de NC-028; ver VIS-002.

## 3. Paleta y texturas
Caribe: turquesa/azul profundo; vegetación palma/botella/lima moderada; arquitectura crema, coral, ocre, añil, terracota y rosa colonial; sombras azul petróleo/violeta grisáceo; acentos vino y oro envejecido; noche índigo con ventanas cálidas.

Texturas originales: adoquín irregular, mosaico hidráulico, teja de barro, madera pintada, estuco sutil, cemento, arena, agua, hojas de palma, carteles y señalética. Cada material tendrá 3–5 variantes, bordes de transición y autotile. No añadir ruido excesivo.

## 4. Escenas e interiores
La ciudad se divide en chunks/distritos. Edificios tienen base y parte superior para oclusión. Entrar carga/activa una escena interior separada con estado propio. Interiores tienen planta legible, paredes recortadas, puertas, muebles con colisión, zonas de interacción y privacidad. La vista exterior se atenúa o congela durante la transición; evitar blur gaussiano global por frame. El techo/pared frontal se oculta para revelar el interior. No mostrar el interior privado de vecinos.

## 5. Personajes
Animaciones iniciales: idle, caminar 4 direcciones, interactuar, sentarse, cargar, usar teléfono, trabajar, dormir, daño y emotes. Personalización por capas: cuerpo/tono, pelo, ropa, calzado y accesorios; palette swapping y piezas compartidas para reducir atlas. Ampliar a 8 direcciones si el benchmark lo justifica.

## 6. Recursos gratuitos investigados
- **Sunnyside World**, Daniel Diggle: https://danieldiggle.itch.io/sunnyside — pack 16×16, terreno, interiores, edificios, UI, cultivos, personajes y más de 20 acciones. Licencia V1 del autor permite proyectos gratuitos/comerciales y modificación; atribución no obligatoria pero apreciada; prohíbe revender/reempaquetar el pack y entrenar IA con esos assets. Úsese como base de prototipo y referencia, no redistribuir como pack. Revisar el LICENSE dentro del ZIP descargado.
- **Kenney Tiny Town:** https://kenney.nl/assets/tiny-town — 16×16, 130 assets, CC0.
- **Kenney Tiny Farm:** https://kenney.nl/assets/tiny-farm — 16×16, 130 assets, CC0.
- **Kenney Roguelike/RPG Pack:** https://kenney.nl/assets/roguelike-rpg-pack — catálogo externo describe 1700 piezas 16×16 CC0, incluyendo terreno, interiores, muebles y UI; verificar licencia en fuente original y descarga.
- OpenGameArt: https://opengameart.org/ — licencias mixtas, revisar cada archivo.
- Itch.io pixel art: https://itch.io/game-assets/free/tag-pixel-art — usar solo packs con licencia comercial clara.

No asumir que todos los packs de un mismo autor tienen igual licencia. Registrar autor, URL, versión, licencia, fecha, atribución, restricciones, hash y archivos usados.

## 7. Assets originales prioritarios
Arquitectura colonial modular; mosaico hidráulico, adoquín, acera, carretera y patio; guagua, almendrón, bicicleta, moto y triciclo; CADECA, banco, policlínico, bodega, mercado y mobiliario; NPC cubanos con vestimenta diversa; interiores domésticos/comerciales; iconos CUP/NEM/CUP-R y teléfono.

## 8. Pipeline
Brief → boceto → sprite → limpieza pixel-perfect → paleta → atlas → metadata → importación → prueba de escena → prueba móvil → revisión licencia → aprobación. Cada asset tiene ID, dimensiones/grid, pivot, animación/FPS, colisión/oclusor, licencia, versión, hash y escena de validación.

IA puede ayudar a crear bocetos y piezas originales, pero los atlas requieren revisión humana: limpieza de píxeles, transparencia, alineación, autotiling, colisiones y consistencia. No usar una imagen conceptual como tileset sin verificar celdas.

## 9. Aceptación
Sin seams, autotiles correctos, escala coherente, profundidad por pies, UI legible en móvil, pixel art nítido, interiores privados, rendimiento dentro del presupuesto y cero assets sin licencia registrada.

## 10. Arte conceptual
Se generó una lámina original de pueblo caribeño, plaza, edificios, vehículos, personajes e interior como referencia de dirección. Es concept sheet, no atlas de producción: sus elementos no están alineados a grid ni validados como sprites independientes.

## 11. Ajuste de alcance visual — sencillez e inmersión

El propietario confirma que no busca un apartado gráfico potente. El arte debe ser sencillo, ligero y fácil de producir; el juego debe generar inmersión mediante la vida del mundo.

- Mantener pixel art 2D ligero y escala humana con proyección isométrica 2.5D 2:1; priorizar legibilidad y rendimiento móvil.
- Priorizar legibilidad, paleta coherente, arquitectura cubana reconocible y animaciones cortas.
- Evitar 3D, shaders pesados, iluminación dinámica compleja, bloom, blur, partículas abundantes y efectos que consuman memoria o batería.
- La lluvia puede representarse con capas sencillas; la noche con paleta/overlay ligero y ventanas iluminadas mediante sprites.
- Crear ambientes sonoros por zona/hora, música contextual opcional y sonidos de interacción.
- Hacer que NPC tengan horarios y rutinas visibles; los negocios abren/cierran, las calles cambian de actividad y los servicios reaccionan a eventos.
- Favorecer interiores útiles y pequeños detalles ambientales sobre escenarios enormes vacíos.
- El benchmark debe usar una escena modesta, no una demo gráfica de exhibición.

La sensación de presencia debe proceder de la coherencia entre el lugar, la hora, el sonido y lo que hacen los habitantes. Los gráficos apoyan esa experiencia; no son el objetivo principal.


## 12. Aclaración de escala entre el prototipo y el arte de producción

Los tiles de producción se diseñan a 32×16 píxeles fuente por celda isométrica. Phaser proyecta las coordenadas lógicas X/Y en el cliente con nearest-neighbor y escala entera; no usar blur ni escalado fraccional. El prototipo actual puede conservar geometría dibujada mientras se desarrolla un laboratorio aislado; no declarar migrado el mundo hasta verificar picking, profundidad, movimiento y rendimiento.


## 13. Sistema de assets reutilizables por territorio y arquetipo

La dirección artística se produce como una biblioteca de prefabs nacionales compartidos, no como un pack distinto por provincia. Los edificios equivalentes conservan el mismo diseño exterior, escala, materiales y sprites en todas las localidades; sus diferencias funcionales y económicas llegan desde los datos. Camagüey y La Habana, por ejemplo, usan el mismo prefab para una sucursal bancaria del mismo arquetipo.

El entorno se compone mediante perfiles `INLAND` y `COASTAL`: el perfil costero aporta agua, línea de costa, playa/arena, malecones o elementos portuarios solo cuando la geografía local lo requiera. Calles, instituciones, negocios y fachadas residenciales continúan usando sus assets compartidos.

Las viviendas tienen cinco familias de fachada (`ECONOMY`, `STANDARD`, `FAMILY`, `UPPER`, `LUXURY`). Una categoría conserva una fachada y huella comunes; la diferencia de tamaño se expresa por categoría, no por propietario. Los interiores sí permiten personalización privada, acotada por el `interior_template_id` y la capacidad de la vivienda.

La especificación canónica de perfiles, catálogos, metadatos y pruebas es [VIS-001](architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md). Este documento mantiene la autoridad sobre la dirección artística, el pipeline y las licencias individuales.

## 14. Estado del pipeline visual (2026-12-10)

Los prefabs siguen dibujados por código y se declaran placeholders en el
registro de activos. El catálogo cubre 15 arquetipos: bodega, CADECA, mercado,
escuela, consultorio, hospital, farmacia, oficina postal, delegación, banco,
restaurante, cafetería, vivienda, parque y transporte.

Las cinco categorías residenciales tienen perfil visual y reglas de colocación
en `packages/domain/src/housing-visual.ts`. El contenido puede declarar
`housingCategory` en un edificio `casa`; `buildings.ts` resuelve entonces la
fachada compartida de la categoría (convención `prefab-vivienda-<sufijo>` →
frame `vivienda-<sufijo>`) sin cambiar tamaño, colisión ni profundidad. Sus
fachadas todavía no son arte aprobado: VIS-001 permanece parcial y ninguna
categoría se marca `approved`. El procedimiento para añadir categorías está en
[`art/ASSET_INTEGRATION_STATUS.md`](art/ASSET_INTEGRATION_STATUS.md).


## 15. Vigencia de la dirección artística — 2026-12-25

NC-107 supersede la proyección top-down oblicua 3/4 y la malla de producción cuadrada 16×16 de NC-028. La fuente canónica de proyección, escala, capas, picking, pipeline y aceptación es [VIS-002 — Dirección de arte isométrica pixel art](design/ISOMETRIC_PIXEL_ART_DIRECTION.md). El cambio afecta a la presentación gráfica, no a coordenadas lógicas, pathfinding ni autoridad del servidor. La escena jugable requiere migración técnica y verificación.

## 16. Registro ampliado de recursos gratuitos (2026-12-27)

La investigación de nuevos editores y bibliotecas de assets se mantiene en [GITHUB_RESOURCES_2026-12-27](research/GITHUB_RESOURCES_2026-12-27.md). Incluye Pixelorama, LDtk, packs 2D CC0, Game Icons y recursos con licencias separadas para código y contenido. El inventario es una lista de candidatos: no implica que sus assets estén aprobados para producción. Cada pack debe superar la revisión de autoría, licencia, grid, pivotes, paleta y coherencia con Costumbrismo Pixel Caribeño.
