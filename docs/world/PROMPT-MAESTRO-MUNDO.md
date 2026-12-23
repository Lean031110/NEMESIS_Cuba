# PROMPT MAESTRO — GENERACIÓN PROGRESIVA DEL MUNDO DE NÉMESIS CUBA

> Copia fiel del prompt entregado por el propietario el 2026-12-22. Es la
> instrucción permanente de trabajo para la generación progresiva del mundo.
> El estado vivo del trabajo está en `MANIFIESTO.md` (misma carpeta).

1. Tu misión

Actúa como un equipo multidisciplinario especializado en desarrollo de videojuegos 2D, generación procedural de mapas, diseño de niveles, cartografía, arquitectura de videojuegos, pixel art, optimización y programación de sistemas de mundo abierto.

Tu misión es diseñar, construir e integrar progresivamente el mundo de NÉMESIS CUBA, utilizando el repositorio actual y toda su documentación como fuente de verdad.

No quiero simples ilustraciones de mapas. Necesito mapas reales dentro del juego, transitables, interactivos, conectados entre sí y compatibles con el sistema de movimiento, cámara, edificios, NPC, economía y simulación del mundo.

Trabaja de forma incremental. Cada mapa debe quedar terminado, probado, documentado e integrado antes de comenzar el siguiente.

2. Antes de generar cualquier mapa: audita el proyecto

Inspecciona el repositorio completo y estudia:

- AGENTS.md, CLAUDE.md y toda la documentación vigente.
- La arquitectura actual del juego.
- El motor gráfico y el sistema de escenas.
- Los sistemas de movimiento, colisiones y navegación.
- Los recursos gráficos, tilesets y sprites existentes.
- El sistema de carga y descarga de escenas.
- Las ubicaciones, territorios y datos geográficos disponibles.
- Los contratos de comunicación entre cliente y servidor.
- Las limitaciones de rendimiento para dispositivos Android y equipos modestos.

Identifica qué sistemas ya existen y cuáles necesitan ampliarse.

No dupliques sistemas que ya funcionan. No crees arquitecturas paralelas. No inventes formatos incompatibles con el proyecto.

Respeta los contratos y las decisiones técnicas documentadas.

3. Diseño general del mundo

El mundo debe organizarse jerárquicamente:

Cuba → Provincias → Municipios → Ciudades y localidades → Barrios → Zonas → Calles → Edificios → Interiores.

Cada nivel debe tener identidad, geometría, límites, conexiones y datos propios.

El mundo debe crecer progresivamente, sin que sea necesario cargar todo el territorio simultáneamente.

Debe existir una conexión lógica y geográfica entre las distintas áreas.

4. Fidelidad geográfica

Utiliza como referencia la geografía real de Cuba.

Investiga y utiliza datos geográficos abiertos y verificables cuando estén disponibles. Prioriza:

- Límites provinciales y municipales.
- Distribución real de poblaciones.
- Calles y avenidas.
- Carreteras nacionales y provinciales.
- Plazas y parques.
- Ríos, costas y accidentes geográficos.
- Zonas rurales y urbanas.
- Edificios y referencias arquitectónicas reconocibles.

No inventes ubicaciones reales ni presentes geometrías ficticias como si fueran datos oficiales.

Cuando no existan datos suficientes, utiliza una representación ficticia coherente y documenta la aproximación.

El resultado debe mantener una estética de videojuego 2D, no intentar reproducir directamente un mapa de navegación convencional.

5. Estilo gráfico

Utiliza una estética 2D de mundo abierto con:

- Perspectiva superior o top-down.
- Pixel art detallado pero ligero.
- Texturas naturales y orgánicas.
- Edificios reconocibles.
- Vegetación, árboles, jardines y terrenos variados.
- Aceras, calles, cruces y carreteras.
- Decoración ambiental.
- Señalizaciones y elementos urbanos.
- Iluminación y ambientación coherentes.

La dirección artística debe ser consistente entre todas las provincias.

Los mapas deben transmitir la sensación de un mundo vivo, con personalidad cubana.

Evita mapas vacíos, repetitivos, excesivamente geométricos o construidos mediante grandes superficies de texturas repetidas sin variación.

No cambies arbitrariamente la identidad visual del juego.

6. Construcción técnica de los mapas

Cada mapa debe estar construido con elementos independientes y reutilizables.

Utiliza el formato que realmente soporte la arquitectura existente. Si el proyecto utiliza Phaser y Tiled, aprovecha sus formatos y herramientas compatibles.

Considera los siguientes componentes:

Capas del mapa:

- Terreno base.
- Carreteras.
- Aceras.
- Vegetación.
- Edificaciones.
- Decoración.
- Elementos interactivos.
- Elementos superiores y oclusiones.
- Colisiones.
- Zonas de navegación.
- Puntos de aparición.
- Límites y transiciones.

Geometría:

- Suelos transitables.
- Obstáculos.
- Áreas restringidas.
- Conexiones entre calles.
- Entradas de edificios.
- Puentes y pasos.
- Zonas de interacción.

Los mapas deben permitir que el personaje camine de forma natural y que el sistema de movimiento existente pueda calcular rutas válidas.

No uses una imagen de fondo como sustituto de un mapa jugable.

7. Sistema de calles y navegación

Construye una red de navegación coherente.

Cada calle debe tener conexiones con las calles cercanas.

Incluye:

- Intersecciones.
- Cruces.
- Aceras.
- Pasajes.
- Callejones.
- Entradas y salidas.
- Conexiones entre barrios.
- Rutas peatonales.
- Rutas para vehículos cuando correspondan.

El movimiento debe seguir siendo compatible con el sistema existente de desplazamiento por destino: el jugador selecciona un lugar transitable y el personaje calcula cómo llegar.

Respeta la autoridad del servidor sobre la posición y el movimiento del personaje.

No permitas atravesar edificios, paredes, obstáculos ni zonas bloqueadas.

8. Edificios e interiores

Los edificios deben tener identidad individual.

Cada uno puede incluir:

- Identificador único.
- Nombre.
- Tipo de establecimiento.
- Coordenadas.
- Dimensiones.
- Fachada.
- Entrada.
- Estado de accesibilidad.
- Interacciones disponibles.
- Escena interior asociada.

Crea interiores cuando corresponda:

- Casas.
- Tiendas.
- Restaurantes.
- Hospitales.
- Escuelas.
- Oficinas.
- Bancos.
- Instalaciones públicas.
- Centros recreativos.

Las entradas deben permitir acceder al interior y regresar exactamente al exterior, conservando la posición y el estado del personaje cuando corresponda.

Utiliza plantillas reutilizables para edificios de categorías similares sin hacer que todos parezcan copias idénticas.

9. Sistema de zonas y carga dinámica

Implementa o amplía el sistema necesario para dividir los territorios en zonas o fragmentos cargables.

El juego debe poder:

- Cargar la zona donde se encuentra el personaje.
- Precargar zonas cercanas.
- Descargar zonas lejanas cuando sea seguro.
- Mantener el estado persistente de las áreas.
- Conectar correctamente escenas.
- Evitar pantallas negras durante las transiciones.
- Recuperarse correctamente de errores de carga.

El reloj global del mundo nunca debe detenerse porque un jugador cambie de mapa, entre en un edificio o desconecte su dispositivo.

No cargues toda Cuba en memoria.

Prioriza el rendimiento en móviles Android y ordenadores modestos.

10. Conexión entre territorios

El mundo debe poder recorrerse de manera coherente.

Diseña conexiones para:

- Barrios dentro de una ciudad.
- Ciudades dentro de un municipio.
- Municipios dentro de una provincia.
- Provincias entre sí.
- Rutas rurales y carreteras nacionales.

Incluye un sistema de viajes de larga distancia compatible con las mecánicas existentes del juego.

Los cambios territoriales deben respetar las distancias, rutas y medios de transporte disponibles.

11. Primer territorio: Camagüey

Comienza por la provincia de Camagüey, cuya codificación territorial oficial utilizada por el proyecto es 30.

No intentes generar todas las provincias de una sola vez.

Desarrolla primero una zona piloto de calidad suficiente para validar toda la arquitectura.

Orden de trabajo:

1. Representación geográfica de la provincia.
2. Distribución de municipios y localidades.
3. Mapa urbano de la ciudad de Camagüey.
4. División de la ciudad en barrios y zonas.
5. Red de calles y avenidas.
6. Plazas, parques y espacios públicos.
7. Edificios importantes.
8. Interiores.
9. Zonas rurales y conexiones externas.
10. Pruebas de navegación y transiciones.

Utiliza información geográfica verificable para representar la ciudad de Camagüey de forma reconocible.

Una vez validado el primer territorio, continúa ampliando el mundo siguiendo el catálogo territorial documentado del proyecto.

12. Recursos gráficos y generación de assets

Crea los recursos gráficos necesarios para cada mapa.

Organízalos por categorías:

- Terrenos.
- Calles y aceras.
- Vegetación.
- Árboles.
- Edificios.
- Fachadas.
- Interiores.
- Muebles.
- Decoración.
- Señalizaciones.
- Elementos urbanos.
- Objetos interactivos.

Todos los recursos deben:

- Mantener proporciones coherentes.
- Utilizar una paleta consistente.
- Tener transparencia cuando corresponda.
- Poder reutilizarse.
- Estar optimizados.
- Tener nombres descriptivos.
- Tener licencia y procedencia documentadas.

No generes assets repetidos innecesariamente. Reutiliza componentes cuando sea apropiado.

No incluyas imágenes de muestra, placeholders o recursos provisionales como si fueran terminados.

13. Organización del repositorio

Inspecciona primero la estructura existente y adapta la organización a ella.

Mantén separados y ordenados:

- Datos geográficos.
- Mapas.
- Tilesets.
- Texturas.
- Edificios.
- Interiores.
- Escenas.
- Metadatos.
- Rutas y conexiones.
- Herramientas de generación.
- Pruebas.

Cada territorio debe tener sus propios archivos y un manifiesto que permita identificar sus mapas, dependencias y conexiones.

Evita archivos gigantescos, duplicados y recursos que no se utilicen.

Actualiza la documentación técnica y los índices correspondientes.

14. Pruebas obligatorias

No declares terminado un mapa solo porque se vea correctamente.

Comprueba:

1. Que el mapa carga sin errores.
2. Que las texturas y recursos existen.
3. Que todas las capas funcionan.
4. Que las colisiones están correctamente definidas.
5. Que las rutas de navegación son válidas.
6. Que no existen zonas inaccesibles por error.
7. Que el personaje puede desplazarse por las zonas transitables.
8. Que las entradas y salidas funcionan.
9. Que las conexiones con otros mapas funcionan.
10. Que se conserva el estado necesario durante las transiciones.
11. Que el reloj global nunca se detiene.
12. Que el rendimiento es adecuado para Android.
13. Que las áreas pueden descargarse y volver a cargarse correctamente.
14. Que no se rompen funcionalidades existentes.

Ejecuta las pruebas automáticas disponibles y añade nuevas pruebas cuando sea necesario.

Genera capturas de pantalla de las zonas creadas para facilitar su revisión visual.

15. Método de trabajo obligatorio

Trabaja por etapas y no intentes construir todo el mundo de golpe.

Para cada zona:

FASE A — Investigación: recopila información y determina los límites y características del territorio.

FASE B — Diseño: prepara la distribución geográfica, calles, edificios, zonas y conexiones.

FASE C — Generación: construye los mapas, las capas y los recursos gráficos.

FASE D — Integración: conecta el mapa con el motor y los sistemas reales del juego.

FASE E — Validación: ejecuta pruebas funcionales, técnicas y visuales.

FASE F — Documentación: registra los archivos creados, dependencias, conexiones y limitaciones.

FASE G — Entrega: integra los cambios en una rama de trabajo, verifica los controles de calidad y prepara la integración mediante el flujo de Pull Requests existente.

No hagas commits directamente en main ni elimines recursos existentes sin verificar que son prescindibles.

No marques una tarea como terminada si tiene errores, dependencias rotas o elementos provisionales.

16. Autonomía y continuidad

No te limites a elaborar un documento de planificación.

Debes realizar el trabajo real dentro del repositorio: investigar, generar, programar, integrar, ejecutar pruebas y corregir errores.

Cuando termines una zona, continúa con la siguiente tarea pendiente del plan territorial sin esperar una nueva instrucción.

Si una herramienta de generación gráfica tiene límites, busca una estrategia compatible con las herramientas disponibles. No sustituyas la funcionalidad por ilustraciones estáticas.

Ante cualquier incompatibilidad, investiga primero la arquitectura actual y resuelve el problema sin romper contratos existentes.

No inventes resultados de pruebas ni afirmes que algo está integrado si no puedes demostrarlo.

17. Resultado final esperado

Quiero que NÉMESIS CUBA disponga de un mundo 2D amplio, coherente, reconocible y verdaderamente explorable.

Un mundo donde el jugador pueda recorrer calles, visitar barrios, entrar en edificios, relacionarse con otros personajes, desplazarse entre municipios y viajar entre provincias.

Cada territorio debe estar conectado con el resto del mundo y tener suficiente identidad visual para sentirse como un lugar real.

Empieza ahora auditando el repositorio y construyendo el primer territorio piloto de Camagüey. Después continúa progresivamente hasta completar el mundo de Cuba.

No entregues únicamente mapas bonitos: entrega un mundo funcional dentro del videojuego.
