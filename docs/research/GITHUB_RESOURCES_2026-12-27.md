# Investigación de repositorios gratuitos para NÉMESIS CUBA

**Fecha de revisión:** 2026-12-27  
**Repositorios objetivo:** proyecto `Lean031110/NEMESIS_Cuba`, rama `main` inspeccionada en `387e84aca6fff6a4f9b6764265e5f3fe072abcf5`.  
**Dirección del juego:** Phaser 4, TypeScript, mundo 2D pixel art con proyección isométrica 2.5D (VIS-002), prioridad móvil y equipos modestos. La referencia 3/4 es histórica.

Este inventario recoge repositorios públicos encontrados en GitHub que pueden ayudar a crear mapas, sprites, efectos, audio y datos territoriales. La palabra «gratis» no basta: se ha inspeccionado el README y/o el archivo de licencia de los proyectos recomendados. La licencia del código de una herramienta no cubre automáticamente las imágenes, sonidos, fuentes o paquetes que se importen con ella.

## Resumen de selección

| Repositorio | Licencia revisada | Para qué puede servir | Prioridad |
|---|---|---|---|
| [Recast Navigation JS](https://github.com/isaac-mason/recast-navigation-js) | MIT | NavMesh, rutas y multitudes de NPC; integración opcional en servidor | Evaluar cuando haya geometría caminable |
| [EffekseerForWeb](https://github.com/effekseer/EffekseerForWeb) | MIT | Efectos especiales WebGL/WebGPU, cargados bajo demanda | Prototipo visual aislado |
| [LDtk](https://github.com/deepnight/ldtk) | MIT | Editor visual para producir mapas y capas 2D | Muy recomendable para evaluar |
| [Pixelorama](https://github.com/Orama-Interactive/Pixelorama) | MIT | Crear y animar sprites, tiles, personajes y objetos | Muy recomendable como herramienta artística |
| [Tiddybub/2d-assets](https://github.com/Tiddybub/2d-assets) | El repositorio declara CC0 1.0 para sus packs | Colección de packs 2D con catálogo, fuente y licencia por pack | Revisar packs para prototipos |
| [PlinkFX](https://github.com/maximilianfeix/plinkfx) | Código MIT; definiciones y audio CC0 1.0 | Efectos de sonido procedurales y reproductor Web Audio pequeño | Recomendable para prototipos de SFX |
| [Game Icons](https://github.com/game-icons/icons) | CC-BY (el README del repo no concreta la versión) | Iconos SVG para inventario, teléfono, actividades y menús | Útil con atribución |
| [geoBoundaries](https://github.com/wmgeolab/geoBoundaries) | El proyecto declara CC BY 4.0 / ODbL; revisar el registro de cada dataset | Posibles límites administrativos para representar territorios | Investigar cobertura de Cuba |
| [Flatbush](https://github.com/mourner/flatbush) | ISC | Índice espacial 2D de puntos y rectángulos | Solo si el benchmark lo necesita |
| [navcat](https://github.com/isaac-mason/navcat) | MIT | Alternativa JavaScript pura para navegación basada en superficies 3D | Comparar con Recast; no instalar ambos |
| [Rare-Works/game-assets](https://github.com/Rare-Works/game-assets) | MIT para la herramienta; cada asset conserva su propia licencia | Agente de búsqueda/selección de arte gratuito con registro de origen | Evaluar el flujo; no integra escenas Phaser directamente |
| [CC0 Pixel Game Kits](https://github.com/spriteai-org/free-cc0-pixel-game-kits) | CC0 1.0 en el repositorio inspeccionado | Tres kits pequeños con sprites, tiles y sonidos para prototipos | Opcional; revisar estilo y origen por archivo |

## 1. Mapas y navegación

### LDtk — editor visual de mapas

**Repositorio:** https://github.com/deepnight/ldtk  
**Licencia del código:** MIT.

Es un editor 2D de niveles y mapas. Permite diseñar niveles, capas y entidades y exportar un proyecto JSON.

**Aplicación posible:** diseñar barrios, interiores, edificios y zonas de prueba mediante interfaz gráfica, en vez de dibujar cada posición manualmente en código.

**Condición de integración:** LDtk sería una herramienta de autoría, no un segundo motor. Su JSON debe pasar por un conversor propio hacia el contrato de escenas de NÉMESIS (`TerritorySceneConfig`) y después por `parseSceneConfig()` / `validateSceneConfig()`. No se debe cargar JSON de LDtk directamente en Phaser saltándose las validaciones, la geometría de colisión ni VIS-001.

### geoBoundaries — límites administrativos

**Repositorio:** https://github.com/wmgeolab/geoBoundaries  
**Licencia publicada por el proyecto:** CC BY 4.0 / ODbL, según el material y su origen.

Es un catálogo global de límites administrativos. Puede ayudar a investigar polígonos de provincias/municipios para elaborar una representación geográfica.

**Precauciones:** durante esta revisión no se validó un archivo concreto de Cuba ni su precisión. Antes de adoptar datos hay que confirmar nivel ADM, fecha, fuente original, cobertura, topología, sistema de coordenadas, licencia de ese registro y atribución. No reemplaza el catálogo administrativo de ONEI ni convierte un polígono de municipio en un mapa de calles. No usarlo como autoridad de movimiento.

### Recast Navigation JS y navcat

La evaluación y sus límites están en [Integraciones tecnológicas opcionales](../architecture/OPTIONAL_GAME_TECHNOLOGY_INTEGRATIONS.md).

Recast/Detour aporta NavMesh y crowd simulation mediante WebAssembly. navcat, del mismo autor, es una alternativa JavaScript pura. Ambas se orientan a navegación de superficies 3D. Solo se justificarán cuando el mundo contenga geometría caminable validada y el benchmark pruebe una ventaja frente al `findPath()` actual.

### Flatbush — consultas espaciales

**Repositorio:** https://github.com/mourner/flatbush  
**Licencia:** ISC.

Es un índice espacial estático para puntos y rectángulos 2D, con bajo consumo de memoria. Podría acelerar búsquedas de objetos cercanos, zonas o entidades en grandes escenas ya cargadas.

No es un sistema de navegación ni colisiones. No añadirlo antes de medir que las consultas espaciales actuales son un cuello de botella; los objetos dinámicos pueden requerir otro índice.

## 2. Arte 2D, tiles y sprites

### Pixelorama — creación de arte original

**Repositorio:** https://github.com/Orama-Interactive/Pixelorama  
**Licencia del código:** MIT.

Editor de pixel art de código abierto para dibujar sprites, tiles, personajes y animaciones. Es una herramienta de producción artística, no una biblioteca de imágenes incluida.

**Aplicación posible:** producir assets originales en la escala aprobada (tiles fuente 16×16, personajes orientativos 16×32), revisar transparencias, pivotes, animaciones y atlas antes de importarlos.

### Tiddybub/2d-assets — biblioteca grande de packs

**Repositorio:** https://github.com/Tiddybub/2d-assets  
**Licencia declarada por el repositorio:** CC0 1.0 Universal. El README declara 1.102 packs y el catálogo contiene campos de licencia, autor/fuente, URL original y carpeta de cada pack.

El catálogo enumera categorías de personajes, efectos, fantasía, urbano moderno, naturaleza, tiles/terreno, UI y vehículos. Puede servir para encontrar placeholders o piezas de prototipo.

**Reglas para utilizarlo:**

1. Elegir un pack concreto, no copiar el repositorio entero al juego.
2. Verificar que la licencia y la página de origen del pack coinciden con su entrada de `catalog.json` y con su `SOURCE.md`.
3. Registrar hash, autor, URL, licencia, fecha y archivos usados en `tools/world-content/content/assets/registry.json`.
4. Revisar la estética y la escala. La mayoría de los packs no fueron creados para representar arquitectura, ropa o cultura cubana.
5. No declarar un placeholder como arte aprobado. Sustituirlo por arte original cuando el resultado no respete Costumbrismo Pixel Caribeño.

El carácter CC0 es una declaración del repositorio y sus registros; la revisión de procedencia debe realizarse pack por pack antes de producción.

### CC0 Pixel Game Kits — recursos de prototipo

**Repositorio:** https://github.com/spriteai-org/free-cc0-pixel-game-kits  
**Licencia publicada:** CC0 1.0 Universal.

El repositorio contiene tres kits de ejemplo (incluido uno costero/de granja) con sprites, tiles y algunos sonidos. La demo jugable está hecha en Godot; NÉMESIS no debe importar ese proyecto ni incorporar Godot. Solo podrían extraerse archivos individuales con su procedencia revisada y probarse como placeholders en Phaser.

No se considera arte de producción aprobado: primero hay que comprobar coherencia de estilo, grid, pivote, transparencia, animaciones y uso comercial declarado.

### Game Icons — iconografía SVG

**Repositorio:** https://github.com/game-icons/icons  
**Licencia indicada en el README:** CC-BY. El README consultado no concreta la versión exacta; confirmar la ficha/licencia de cada icono.

Puede aportar iconos de inventario, actividades, herramientas, interacción, vehículos y ocio. No es pixel art y su estilo puede contrastar con los sprites. Usarlo solo en superficies donde esa mezcla visual sea intencional y registrar nombre del icono, autor y atribución requerida.

## 3. Audio y efectos

### PlinkFX — biblioteca de efectos procedurales

**Repositorio:** https://github.com/maximilianfeix/plinkfx  
**Licencias separadas:** el código y el reproductor están bajo MIT; las definiciones de sonidos y el audio generado están dedicados a CC0 1.0 en `LICENSE-SOUNDS`.

El README consultado declara 303 efectos de sonido y un reproductor Web Audio pequeño. Incluye sonidos de UI, monedas, pasos, vehículos y otros motivos de juego.

**Aplicación posible:** placeholders o efectos cortos originales para botones, pasos, recoger objetos, vehículos y acciones. No sustituye grabaciones ambientales reales, música ni el sistema de radio.

Antes de añadirlo al runtime, comparar con el audio que ya ofrece Phaser y medir bundle, mezcla, volumen, latencia y comportamiento móvil. Respetar las reglas de interacción/autoplay del navegador.

### EffekseerForWeb

Ver el documento de [integraciones tecnológicas opcionales](../architecture/OPTIONAL_GAME_TECHNOLOGY_INTEGRATIONS.md). El runtime es MIT, pero cada efecto y recurso incluido necesita su propia licencia.

## 4. Automatización de búsqueda de assets

### Rare-Works/game-assets

**Repositorio:** https://github.com/Rare-Works/game-assets  
**Licencia de la herramienta:** MIT. Los recursos descargados conservan la licencia de su autor original.

El proyecto describe un servidor MCP para buscar arte libre (CC0 y CC-BY sujeto a aceptar atribución), mostrar opciones y copiar recursos con registro de origen/licencia. Su integración directa en escenas se documenta para Unity, Godot, Unreal y Blender; no se debe asumir que coloca assets dentro de Phaser.

Puede evaluarse como herramienta de investigación para agentes, pero cualquier archivo seleccionado debe entrar por el pipeline de assets de NÉMESIS, no directamente al bundle.

## 5. Recursos no seleccionados o con cautela

- `odrick/free-tex-packer`: el README del autor indica que ya no tiene tiempo para mantenerlo, y en la ruta revisada no se encontró un archivo de licencia raíz. No incorporarlo sin una comprobación de licencia y una evaluación de mantenimiento.
- `mapeditor/tiled`: el README describe un editor de mapas por tiles muy capaz, pero no se verificó la licencia desde los archivos consultados. LDtk ofrece una opción MIT confirmada para nuestra evaluación inicial.
- `phaserjs/examples`: repositorio útil para estudiar patrones Phaser 4, pero los ejemplos de `master` pueden ir por delante de la versión fijada en el proyecto y no se confirmó un archivo de licencia raíz en esta revisión. Consultar ejemplos para aprender; no copiar ni redistribuir código/recursos sin validar versión y licencia.
- `ZzFX`: alternativa MIT ligera para sintetizar SFX; se prioriza evaluar PlinkFX porque su repositorio documenta separadamente la licencia MIT del motor y CC0 de las definiciones/audio.
- No se recomienda añadir Jolt Physics, Terrain3D ni Voxel Tools al juego web 2D: no resuelven una necesidad actual y sus casos de uso principales no corresponden con nuestra arquitectura.

## 6. Reglas comunes del pipeline de contenido

Cada recurso que pase de investigación a producción debe tener:

- identificador estable;
- nombre del archivo y hash SHA-256;
- autor/titular y URL de origen;
- versión/fecha de descarga;
- licencia exacta y copia del aviso correspondiente;
- atribución requerida y texto exacto;
- restricciones de modificación, redistribución o uso;
- escena/módulo que lo utiliza;
- estado `candidate`, `draft`, `approved` o `retired`.

No se importan packs enteros por comodidad, no se infiere que todos los recursos de una web comparten licencia y no se usa contenido con cláusulas NC si el producto puede monetizarse. Las fuentes y licencias se revalidan al descargar una nueva versión.


## 7. Herramientas con integración directa para agentes de IA (2026-12-27)

Esta revisión añadió tres servidores MCP con distintos niveles de utilidad y riesgo:

| Servidor MCP | Integración agente | Uso para NÉMESIS | Estado |
|---|---|---|---|
| [Rare-Works/game-assets](https://github.com/Rare-Works/game-assets) | stdio; paquete PyPI `game-assets@0.77.0`; OpenHands puede configurarlo como MCP | Buscar, previsualizar, descargar y registrar licencia/origen de assets 2D/3D/audio | **Primario** |
| [LDtk MCP Lite](https://github.com/helloworldiesc/ldtk-mcp-lite) | stdio; Node.js 18+; licencia MIT | Inspeccionar, renderizar y validar mapas `.ldtk`; read-only | **Condicional** |
| [Pixelorama-MCP](https://github.com/abidoo22/Pixelorama-MCP) | stdio + bridge en Pixelorama; licencia MIT del repositorio | Crear y animar sprites con el editor mediante IA | **Experimental / seguridad requerida** |
| [Tiled MCP](https://github.com/shpaker/tiled-mcp) | MCP stdio + extensión Tiled 1.12; MIT | Editar, inspeccionar y renderizar mapas abiertos con un agente | **Condicional; no se adopta Tiled por defecto** |
| [PixelForge MCP](https://github.com/freema/pixelforge-mcp) | MCP stdio; MIT; versión 0.3.1 inspeccionada | Generar sprites/animaciones/fondos con Gemini | **Condicional; requiere API key y cuota/coste aprobado** |

OpenHands admite stdio, SSE y Streamable HTTP. Su configuración se administra desde Agent Canvas, **Customize → MCP Servers**; la configuración no es por proyecto y no debe subirse al repositorio. La guía operativa, campos de instalación y límites de seguridad están en [AI_AGENT_MCP_TOOLING_2026-12-27](AI_AGENT_MCP_TOOLING_2026-12-27.md).

Pixelorama-MCP requiere que el editor y su bridge local estén disponibles en el mismo host que el agente. El repositorio declara que su suite de test no contiene pruebas reales y ofrece `eval_gdscript`; por eso no se permite habilitarlo sin revisión del bridge y se prohíbe usar `eval_gdscript`. LDtk MCP Lite no permite editar mapas. Ninguno de los tres se añade como dependencia de producción.

### Candidatos no seleccionados (coste o licencia)

- [mattt/aseprite-mcp](https://github.com/mattt/aseprite-mcp) es un servidor MCP Apache-2.0 con pruebas Go, pero requiere una copia instalada y licenciada de Aseprite; no se considera una solución completamente gratuita.
- [with-pebbly/aseprite-ai-artist](https://github.com/with-pebbly/aseprite-ai-artist) es una integración de agentes con Aseprite (MIT para la herramienta), pero también requiere Aseprite 1.3+ con licencia. No se prioriza frente a Pixelorama.
- [Ziad-Amr1/libresprite-game-mcp](https://github.com/Ziad-Amr1/libresprite-game-mcp) declara crear assets con LibreSprite y MCP, pero en esta revisión no se encontró un archivo de licencia en la raíz del repositorio. No incorporar hasta aclarar licencia, pruebas y mantenimiento.
- [PengLx/TiledMCP](https://github.com/PengLx/TiledMCP) anuncia 52 herramientas y 1.400+ pruebas, pero el manifiesto inspeccionado marca el paquete como privado (`private: true`) y la API en borrador 0.0.x; no se selecciona para el proyecto. Se prefiere revisar `shpaker/tiled-mcp`, con licencia MIT declarada.