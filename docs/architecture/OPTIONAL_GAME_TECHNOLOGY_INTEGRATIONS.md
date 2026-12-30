# Integraciones tecnológicas opcionales del mundo 2D

**Estado:** aprobadas para evaluación y prototipos aislados; NO activas en el runtime de producción.  
**Fecha de registro:** 2026-12-27  
**Base de referencia:** main `387e84aca6fff6a4f9b6764265e5f3fe072abcf5`.  
**Decisión de motor vigente:** Phaser 4 + TypeScript (NC-068).

Este documento incorpora dos tecnologías a la caja de herramientas de NÉMESIS CUBA sin convertirlas en dependencias obligatorias ni cargar código adicional al iniciar el juego. Se utilizarán únicamente cuando exista un caso de uso medible y se superen los gates de este documento.

## 1. Principios compartidos

1. Phaser 4 continúa siendo el único motor del cliente jugable. No se introduce Godot, Unity, Unreal ni un segundo motor.
2. El servidor conserva la autoridad de posición, rutas confirmadas, colisiones, permisos, vida, economía y estado persistente.
3. Las tecnologías opcionales no pueden convertirse en una segunda fuente de verdad.
4. El cliente no debe descargar ni inicializar una extensión hasta que una escena o efecto la necesite y el dispositivo supere sus comprobaciones de capacidad.
5. Toda dependencia debe tener versión o commit fijado, licencia registrada, procedencia, hash y pruebas reproducibles. No se permiten dependencias remotas cargadas desde CDN en tiempo de ejecución.
6. Debe existir un fallback sencillo de Phaser o una degradación sin efecto. El juego y la simulación deben seguir funcionando cuando la extensión no esté instalada o disponible.

## 2. Recast Navigation JS — navegación avanzada opcional

- Repositorio: https://github.com/isaac-mason/recast-navigation-js
- Paquete npm inspeccionado: `recast-navigation@0.44.0`.
- Licencia del repositorio y paquete: MIT.
- Implementación: port WebAssembly de Recast y Detour, con soporte documentado para navegador y Node.js.
- Capacidades: generación de NavMesh, consultas de rutas, simulación de multitudes y obstáculos temporales.

### Uso previsto en NÉMESIS

Recast queda registrado como herramienta opcional para fases en las que el contenido del mundo tenga geometría caminable poligonal validada, NPC que deban circular por espacios irregulares o necesidades de navegación/crowd que el pathfinding actual no cubra de forma eficiente.

Casos de uso potenciales:

- navegación de NPC por calles, aceras, parques e interiores;
- rutas de personajes no jugadores alrededor de edificios y obstáculos;
- simulación de grupos de NPC cercanos;
- generación fuera de línea de mallas de navegación versionadas por escena;
- obstáculos temporales cuando existan elementos del mundo que realmente cambien la geometría transitable.

### Límites obligatorios

- No sustituir ahora `findPath()` del dominio ni el contrato de movimiento por destino.
- No permitir que el cliente confirme una ruta, llegada o coordenada usando una NavMesh local.
- No calcular en navegador posiciones autoritativas ni colisiones.
- No generar NavMesh nacional completa mientras no exista geometría territorial verificada.
- No añadir Recast a la entrada principal de la aplicación ni al bundle inicial.
- Si una futura ruta de jugador utiliza Recast, el servidor deberá generar/validar la ruta canónica y persistir su progreso; el cliente solo representa la respuesta confirmada.

El movimiento actual de NÉMESIS se apoya en rutas persistentes calculadas por el servidor. El barrio de prueba es sintético y el registro territorial no incluye todavía límites ni geometría oficial. En mapas ortogonales simples, el algoritmo de dominio actual puede ser más sencillo y ligero que una NavMesh. Por eso Recast no se activa por defecto.

### Ruta de incorporación cuando exista necesidad

1. Obtener geometría caminable validada desde el registro de contenido. No inferir polígonos desde sprites, imágenes conceptuales o límites administrativos.
2. Convertir la geometría 2D a una representación de entrada estable para Recast, documentando escala, eje vertical, altura, pendientes y zonas no transitables.
3. Generar NavMesh fuera de línea para escenas estáticas. Guardar `sceneId`, `contentHash`, versión del generador, parámetros, licencia y hash del resultado.
4. Evaluar el runtime en Node.js y navegador por separado. La autoridad de rutas de jugador, cuando aplique, permanece en servidor.
5. Comparar rutas con los obstáculos y restricciones del dominio. Rechazar cualquier ruta que atraviese edificios, zonas privadas o límites.
6. Medir tamaño WASM, memoria, tiempo de generación, coste de consulta, crowd update y latencia en PostgreSQL/servidor y Android modesto.
7. Crear un adaptador y pruebas de regresión antes de conectar la función a una escena real.

**Alternativa a medir, no a instalar en paralelo:** https://github.com/isaac-mason/navcat. Navcat declara ser una implementación JavaScript pura y tree-shakeable para navegación de suelos 3D. Puede ser interesante si el tamaño o la carga WASM de Recast no encajan, pero también requiere convertir geometría y demostrar que aporta valor a nuestro mundo 2D.

## 3. EffekseerForWeb — efectos visuales opcionales

- Repositorio: https://github.com/effekseer/EffekseerForWeb
- Licencia inspeccionada: MIT.
- Implementación: runtime JavaScript/TypeScript + WebAssembly para reproducir efectos Effekseer en navegadores.
- Backends documentados: WebGL y WebGPU.
- Archivos de distribución documentados: `effekseer.js`, declaraciones TypeScript y runtime JS/WASM por backend, además de los recursos de cada efecto.

### Uso previsto en NÉMESIS

Effekseer queda registrado como proveedor opcional para efectos puramente visuales que no merezca la pena construir manualmente con los efectos sencillos de Phaser.

Ejemplos posibles:

- pequeñas salpicaduras de agua;
- chispas o humo puntual de maquinaria;
- fuegos artificiales de eventos;
- efectos breves de interacción;
- efectos ambientales discretos.

No es necesario para lluvia sencilla, sombras, noche, ventanas iluminadas ni partículas básicas; esos casos deben continuar con capas y sprites ligeros cuando sea suficiente.

### Límites y compatibilidad con Phaser

EffekseerForWeb no es un plugin oficial de Phaser. Su documentación permite registrar un contexto WebGL proporcionado por la aplicación, pero la integración con el renderizador y el ciclo de vida concretos de Phaser 4 todavía debe probarse.

- No crear un segundo canvas ni un segundo contexto WebGL sin una prueba que demuestre que es necesario y aceptable.
- Antes de dibujar, integrar/restaurar correctamente el estado del contexto compartido para no corromper el siguiente render de Phaser.
- Validar matrices de cámara, escala, profundidad, alpha, resize, pérdida/restauración del contexto y limpieza al destruir una escena.
- Empezar por WebGL. WebGPU no se activa hasta demostrar compatibilidad con el renderer y los dispositivos objetivo.
- Los efectos son cosméticos: jamás cambian colisiones, navegación, daño, economía, estados o interacción autoritativa.
- Mantener límite de efectos simultáneos, partículas, resolución y tiempo de vida. Respetar movimiento reducido y modo de ahorro.
- Cargar los archivos JS/WASM solo cuando una escena solicite un efecto Effekseer. La ausencia del runtime debe activar el fallback ligero o no mostrar el efecto.

Los archivos de efecto y todos sus recursos (texturas, modelos y sonidos) necesitan sus propios registros de autoría y licencia. La licencia MIT del runtime no concede derechos sobre los archivos artísticos de terceros.

### Ruta de incorporación cuando exista necesidad

1. Seleccionar un efecto original o con licencia aprobada y revisar todos sus recursos dependientes.
2. Fijar una release o commit del runtime y registrar SHA-256 de los archivos distribuidos.
3. Hospedar los archivos versionados en los recursos propios de NÉMESIS; nunca depender de un CDN de terceros durante la partida.
4. Implementar un adaptador de escena Phaser que reciba el contexto de render correcto, administre el ciclo de vida y restaure el estado del renderer.
5. Cargarlo de forma diferida y solo cuando un recurso de contenido declare explícitamente que requiere Effekseer.
6. Probar Chromium/WebGL, pérdida de contexto, escenas repetidas, navegación móvil y dispositivo Android modesto.
7. Comparar el resultado con una versión equivalente hecha con Phaser nativo y elegir la alternativa más ligera que cumpla el objetivo.

## 4. Gates de aceptación antes de producción

Ninguna de las dos integraciones se considerará IMPLEMENTED hasta cumplir todo lo siguiente:

- versión, commit y archivos binarios fijados y reproducibles;
- licencia y avisos de terceros incorporados al inventario;
- adaptador pequeño con responsabilidad única y fallback;
- carga diferida comprobada: no aumenta el coste de arranque del juego cuando no se usa;
- pruebas unitarias del adaptador y pruebas de navegador;
- prueba de escenas creadas/destruidas repetidamente sin fugas;
- benchmark de memoria, bundle, CPU y GPU en hardware modesto;
- validación de accesibilidad y movimiento reducido para efectos;
- ninguna modificación de la autoridad del servidor ni de los contratos NC-101–NC-105;
- CodeRabbit/CI y revisión de integración aprobadas.

**Estado final del registro:** Recast Navigation JS y EffekseerForWeb quedan incorporados como opciones documentadas y autorizadas para prototipos aislados. No se han añadido aún como dependencias de producción ni se afirma que estén activos en el juego. Esa separación evita aumentar el bundle, alterar Phaser o introducir una ruta no verificada antes de que exista la geometría y el benchmark que los justifiquen.
