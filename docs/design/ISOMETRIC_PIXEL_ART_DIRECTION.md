# VIS-002 — Dirección de arte isométrica pixel art

**Estado:** APROBADO NO IMPLEMENTADO · dirección visual aprobada por el propietario el 2026-12-25 (NC-107). Documento integrado en `main` el 2026-12-28 desde la PR [#144](https://github.com/Lean031110/NEMESIS_Cuba/pull/144), que sigue abierta. La escena de juego **no** está migrada a isométrico.  
**Referencia visual:** TheoTown, exclusivamente como benchmark de composición, perspectiva y legibilidad.  
**Precedencia:** sustituye la proyección top-down oblicua 3/4 de NC-028, que queda como referencia histórica. Solo afecta al renderizado: no cambia coordenadas lógicas, pathfinding, colisiones, contratos ni movimiento autoritativo. Mantiene el presupuesto gráfico ligero de NC-038 y la biblioteca de prefabs compartidos de VIS-001.

## 1. Objetivo visual

NÉMESIS CUBA tendrá un mundo **2D con proyección isométrica 2.5D**, en pixel art nítido y detallado a pequeña escala. Calles, manzanas, edificios, vehículos y vegetación se leen desde una cámara elevada en diagonal y se construyen con piezas modulares que forman barrios coherentes.

TheoTown es una referencia de claridad urbana: calles legibles, edificios reconocibles, repetición modular y pequeños detalles sin ruido. La identidad, los mapas, sprites, personajes e interfaz de NÉMESIS son originales y cubanos.

El objetivo no es competir en potencia gráfica. La inmersión debe venir de la vida persistente del barrio, los NPC, negocios, interiores, horarios e interacciones.

## 2. Benchmark y límites

Se adopta como referencia de alto nivel la perspectiva isométrica compacta, la lectura clara de manzanas, las siluetas reconocibles, la modularidad de calles/aceras/parques y el pixel art nítido. No copiar, extraer, calcar ni reutilizar código, sprites, mapas, personajes, iconos, interfaz, nombres internos ni recursos de TheoTown, Stardew Valley, Sunflower Land u otros juegos.

## 3. Proyección y cuadrícula

- Proyección de renderizado: isométrica 2.5D, rombo **2:1**.
- Tile de referencia: **32 × 16 píxeles fuente** por celda lógica; piezas menores pueden usar submúltiplos coherentes.
- Escalado entero y nearest-neighbor. No aplicar blur, antialiasing ni escalado fraccional.
- La cuadrícula del dominio continúa siendo X/Y ortogonal. La transformación isométrica pertenece al renderizador y no cambia contratos de movimiento, colisión, pathfinding ni autoridad del servidor.
- Para ancho de tile (W), alto (H) y elevación (z):
  - `screenX = originX + (worldX - worldY) * W / 2`
  - `screenY = originY + (worldX + worldY) * H / 2 - z`
- El picking debe invertir la transformación y comprobar el rombo real del tile, no solo su rectángulo envolvente.
- Edificios y props elevados declaran huella, elevación, anclaje y clase de profundidad.

## 4. Escala de sprites y anclajes

- Personaje base orientativo: **24 × 32 píxeles fuente**, anclado en los pies.
- Primer corte: idle y caminar en cuatro direcciones. Ocho direcciones pueden incorporarse después del benchmark.
- Puertas, aceras, vehículos, mobiliario y plantas mantienen proporciones estables.
- Animaciones breves; conservar silueta, paleta y punto de apoyo entre frames.

## 5. Edificios, calles y profundidad

Cada prefab declara huella lógica y se compone de sombra, base/fachadas, tejado/terraza, balcones/portales/toldos, puertas/ventanas, elementos superiores y máscaras de oclusión/interacción. Las dos caras visibles comparten ángulo, escala y fuente de luz. La profundidad usa posición lógica, elevación y anclaje. Tejados y paredes frontales pueden ocultarse al entrar a interiores.

VIS-001 sigue gobernando la reutilización de prefabs por arquetipo y las cinco categorías de fachada residencial. La perspectiva nueva no autoriza fachadas distintas para cada provincia o propietario.

## 6. Identidad cubana

Arquitectura colonial, republicana, art déco y residencial contemporánea; casas, portales, balcones, azoteas, patios, rejas y terrazas; adoquines, aceras, mosaicos hidráulicos, tejas, estuco, hormigón y madera; bodegas, cafeterías, parques, escuelas, policlínicos, talleres, mercados e instituciones ficticias; guaguas, almendrones, bicicletas, motos, vehículos de carga, palmeras, almendros, flamboyanes, jardines y malecones/playas solo donde el perfil geográfico lo justifique.

Los pueblos y ciudades jugables pueden ser simplificados o ficticios. No es necesario calcar cada edificio o geometría real; se priorizan coherencia y reconocibilidad cubana.

## 7. Acabado pixel art

- Contornos limpios; contraste suficiente entre suelo, fachadas, tejados y objetos.
- Clusters deliberados; evitar ruido aleatorio y dithering excesivo.
- Paletas limitadas con variaciones controladas por ambiente y hora.
- Luz preferentemente resuelta con color y sprites; sombras estáticas y ventanas cálidas bastan.
- Evitar bloom, blur por frame, iluminación dinámica compleja, partículas abundantes y shaders costosos.
- HUD, teléfono y paneles siguen planos en coordenadas de pantalla y usan tokens compartidos.

## 8. Cámara y capas

La cámara conserva seguimiento, modo libre, arrastre y zoom de NC-105. El zoom solo cambia presentación y nivel de detalle; no altera distancias, colisiones, permisos ni reglas de simulación. Separar terreno, decoración baja, sombras, entidades, edificios, oclusores altos, interiores, clima y UI. Cargar atlas/chunks bajo demanda.

## 9. Contrato con movimiento y simulación

El servidor sigue siendo autoridad de posición, ruta, velocidad, colisión e interacción. Los IDs y coordenadas lógicas no se reemplazan por coordenadas de pantalla. El renderizador proyecta coordenadas lógicas; el picking convierte el punto de pantalla en celda lógica y valida su geometría. Pathfinding, colisiones, proximidad e IA NPC permanecen independientes del renderizador. Una oclusión no puede bloquear interacciones autorizadas ni permitir atravesar paredes.

## 10. Metadata y pipeline

Cada asset registra `asset_id`, categoría, huella lógica, dimensiones fuente, escala, anclaje, elevación, profundidad, colisión, oclusión, paleta, animación/FPS, procedencia, licencia, versión y hash.

Flujo: brief → boceto → sprite original → limpieza pixel-perfect → revisión de proyección/paleta → atlas → metadata → importación → prueba de escena → QA móvil → licencia → aprobación. Una imagen conceptual de IA no es automáticamente un tileset: revisar celdas, bordes, transparencia, anclajes, oclusión, autotiling y consistencia.

## 11. Criterios de aceptación

- Rombos que encajan sin seams ni desplazamientos.
- Ningún edificio flotante ni prop enterrado.
- Profundidad correcta al pasar delante y detrás de edificios.
- Picking correcto en cuatro cuadrantes y todos los zooms admitidos.
- Personajes anclados por los pies.
- Interiores con oclusión correcta y privacidad preservada.
- UI nítida y accesible.
- Pruebas en dispositivo modesto y cumplimiento de presupuestos medidos.
- Procedencia y licencia verificadas para cada asset.

## 12. Migración incremental

1. Identidad y especificación; no declarar migrado el juego por cambiar la documentación.
2. Laboratorio aislado con escena isométrica sin reemplazar el barrio actual.
3. Proyección y picking sobre modelo lógico; probar movimiento y colisiones.
4. Kit urbano mínimo: suelo, acera, calle, cruce, vivienda, edificio público, vegetación y vehículo.
5. Profundidad e interiores.
6. Chunks y contenido, de forma progresiva y reversible.
7. Capturas reales, tamaño de atlas, memoria, rendimiento y accesibilidad móvil.

**Estado honesto:** VIS-002 y la marca están especificadas. La escena de juego existente aún no se considera convertida a isométrico; requiere implementación y pruebas antes de marcarla IMPLEMENTED o VERIFIED.
