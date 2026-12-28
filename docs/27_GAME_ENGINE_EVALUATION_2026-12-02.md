# 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 27 — Evaluación comparativa de motores gratuitos para NÉMESIS CUBA

**Fecha de investigación:** 2026-12-02  
**Estado:** documento de investigación fechado 2026-12-02. La decisión vigente es NC-068: Phaser 4 + TypeScript. Godot/Defold y su ranking se conservan únicamente como comparación histórica; no son candidatos activos. El único benchmark pendiente es de aceptación de Phaser en Android modesto y navegador móvil.  
**Alcance:** motores y frameworks gratuitos con código disponible y una ruta razonable a 2D, Android y/o navegador. No es un inventario de cada proyecto experimental existente.

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 1. Dictamen ejecutivo

**Decisión NC-068: Phaser 4 + TypeScript para el mundo 2D web. React + Vite se mantiene para el portal, teléfono, HUD DOM y paneles. Godot 4 y Defold no se usarán como motores paralelos del primer producto.**

**Ajuste de alcance visual confirmado por el propietario:** no se busca potencia gráfica alta ni realismo. El objetivo es pixel art 2D sencillo, legible, ligero y con personalidad; la inmersión debe venir principalmente de la simulación, el sonido, la música, los ciclos horarios, el clima, las animaciones pequeñas, las rutinas de NPC, los interiores y las interacciones. No invertir en shaders pesados, iluminación dinámica costosa, partículas abundantes ni grandes efectos 3D si no aportan juego.

No se recomienda escribir un motor gráfico propio. NÉMESIS CUBA sí tendrá su propio núcleo de simulación, reglas, economía y mundo persistente, independiente del motor visual.

**Análisis histórico previo a NC-068 — no vigente:** la razón entonces propuesta para colocar Godot primero no es que gane en todos los apartados. Era el mejor equilibrio documental entre:
- motor 2D completo y editor visual integrado;
- exportación nativa a Android y escritorio;
- exportación web disponible;
- licencia MIT permisiva;
- posibilidad de inspeccionar, modificar y redistribuir el propio motor;
- herramientas de escenas, animación, UI, tilemaps, depuración y perfiles en un solo entorno;
- menor cantidad de infraestructura de juego que tendríamos que construir a mano.

**Contexto histórico:** el análisis original comparó web-first/PWA con Godot Web export y Phaser HTML5. La decisión ya está cerrada en NC-068: Phaser 4 + TypeScript para el cliente web; no se mantiene un segundo motor ni se reabre la selección por preferencias.

**No hay benchmark real todavía.** Phaser 4 está seleccionado por NC-068 como objetivo de implementación web; la aceptación de rendimiento no está demostrada por esta investigación documental. No afirmar FPS, memoria, batería ni carga sin ejecutar la escena en dispositivos objetivo.

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 2. Qué estamos intentando optimizar

NÉMESIS CUBA no es solo un juego 2D de caminar por un mapa. Debe combinar:
- mundo 2D top-down oblicuo 3/4, pixel art y grandes mapas divididos en chunks;
- Android de gama baja y media como plataforma real;
- navegador móvil/desktop y PWA como vía de acceso prioritaria;
- interfaz compleja de teléfono virtual, inventario, mercado, bancos, negocios, mapas y paneles;
- decenas de NPC visibles cerca del jugador, más población de ciudad/nacional simulada por eventos;
- reconexión, sincronización y estado autoritativo del servidor;
- economía, inventarios, viajes, horarios y negocios persistentes;
- posibilidad de evolucionar el cliente sin reescribir economía, IA estatal o base de datos.

El motor gráfico no debe simular a toda la población nacional ni ser autoridad de saldos, inventarios, contratos, multas o transacciones. El servidor y el Simulation Core conservan esa responsabilidad.

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 3. Criterios y ponderación

Ponderación propuesta para el caso concreto (no pretende ser una clasificación universal):

| Criterio | Peso | Qué significa para el proyecto |
|---|---:|---|
| Android de gama baja y rendimiento 2D | 25% | FPS estables, memoria, carga, calor, controles táctiles; evitar efectos caros |
| Navegador/PWA | 20% | carga, compatibilidad móvil, integración web y distribución |
| Herramientas 2D y productividad | 15% | editor, tilemaps, escenas, animación, UI, depuración para arte sencillo |
| Licencia y autonomía | 15% | uso comercial, sin royalties, posibilidad de fork y modificación |
| Complejidad de desarrollo/mantenimiento | 10% | cuánto código base debemos construir y mantener |
| Integración TypeScript/web/backend | 10% | contratos API, WebSocket, herramientas web y ecosistema |
| Comunidad, documentación y continuidad | 10% | estabilidad, soporte, releases y recursos de aprendizaje |

No se asigna una puntuación numérica final a cada motor: hacerlo sin implementar la misma escena en hardware idéntico daría una falsa precisión. La ponderación sirve para organizar el benchmark.

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4. Motores evaluados

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.1 Godot 4 — mejor equilibrio general

**Licencia:** MIT, código abierto. Se puede usar comercialmente, modificar y redistribuir; hay que conservar los avisos de copyright/licencia del motor y revisar avisos de terceros.

**Fortalezas para NÉMESIS**
- Editor completo, escenas, nodos, tilemaps, animaciones, UI, físicas, audio, profiler y depurador.
- Flujo 2D maduro y adecuado al arte pixelado.
- Exportación Android nativa y exportación web.
- GDScript permite prototipar sin cargar al equipo con C#; C# 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# no debe ser la primera elección si se exige web.
- MIT reduce dependencia contractual y permite modificar el motor.
- Separa bien escenas/renderizado del código de dominio si imponemos esa arquitectura.

**Riesgos**
- La exportación web de Godot 4 usa WebAssembly y WebGL 2, con renderer Compatibility; Forward+/Mobile no son los renderers web.
- La exportación multihilo web puede exigir aislamiento cross-origin y headers especiales; la opción de un hilo evita esa barrera pero tiene límites.
- El rendimiento web en teléfonos puede ser inferior al APK nativo y la carga inicial debe medirse.
- PWA no es una capacidad mágica del motor: service worker, caché, actualización, manifest y sincronización requieren trabajo de integración web.
- Hay que cuidar tamaño de exportación y plugins web.

**Juicio:** mejor punto de partida si valoramos editor, Android nativo, autonomía y velocidad de desarrollo. La duda decisiva es si su build web ofrece experiencia aceptable en los teléfonos reales.

Fuentes oficiales:
- https://godotengine.org/license/
- https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_android.html
- https://docs.godotengine.org/en/latest/tutorials/export/exporting_for_web.html
- https://docs.godotengine.org/en/stable/about/complying_with_licenses.html

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.2 Phaser 4 + TypeScript — mejor encaje web-first

**Licencia:** MIT.

**Fortalezas**
- Se ejecuta de forma nativa en el navegador; no necesita convertir el juego a WebAssembly.
- HTML5, WebGL/Canvas, JavaScript y TypeScript.
- Integración directa con DOM, CSS, APIs web, PWA, service workers y bibliotecas web.
- Buen encaje para interfaz y juego que deben convivir en un mismo sitio web.
- Control explícito sobre el tamaño del cliente y sobre qué bibliotecas se incorporan.
- Puede integrarse con WebSocket y API HTTP sin capas especiales.

**Riesgos**
- Es un framework de juego, no un editor completo equivalente a Godot.
- El equipo debe seleccionar/crear herramientas para escenas, mapas, UI, animación, depuración y pipeline de assets.
- Android se obtiene a través del navegador/PWA o empaquetado web (por ejemplo, wrapper); no equivale a un runtime Android nativo integrado.
- La productividad puede caer si terminamos creando un editor y herramientas internas antes de producir contenido.
- Hay que probar la versión Phaser 4 exacta y sus plugins; no asumir que todo plugin de Phaser 3 funciona igual.

**Juicio:** candidato más fuerte si el navegador/PWA es el producto principal y el APK nativo no es requisito crítico. No es automáticamente el mejor para un equipo que necesita un editor visual integrado.

Fuentes:
- https://phaser.io/download/license
- https://phaser.io/oss/docs/phaser/getting-started/what-is-phaser
- https://github.com/phaserjs/phaser/releases

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.3 Defold — candidato ligero para móvil/web

**Licencia:** Defold License, derivada de Apache 2.0, no idéntica a MIT/Apache estándar. Es gratuita, permite comercializar juegos y modificar/distribuir el motor, pero impide comercializar versiones originales o derivadas del propio editor/motor como producto. Exige incluir licencia y avisos.

**Fortalezas**
- Editor integrado, tilemaps, atlas, animación, UI, profiler y pipeline.
- Exportación a Android, HTML5 y escritorio.
- Orientación a builds ligeras y juegos 2D.
- Sin suscripción, royalty ni runtime fee.
- Código fuente disponible.

**Riesgos**
- Lua sería un lenguaje adicional frente al stack TypeScript que ya se contempla.
- Menor ecosistema general que Godot y menor alineación con una aplicación web rica en DOM.
- La licencia merece revisión específica por no ser una licencia OSI estándar.
- No hay prueba aún de que su menor peso compense el trabajo de integrar el teléfono/UI web y sistemas del juego.

**Juicio:** tercer candidato para benchmark, especialmente para tamaño de descarga, FPS, memoria y consumo en Android. No lo elegiría solo por ser ligero.

Fuentes:
- https://defold.com/license/
- https://defold.com/about/
- https://defold.com/

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.4 GDevelop — excelente para prototipos, menos adecuado como base central

**Licencia:** el editor y motor se anuncian como MIT/open source. El producto ofrece funciones gratuitas y otras funciones/servicios de publicación o nube sujetas a planes; hay que distinguir la licencia del motor de los límites de servicios alojados.

**Fortalezas**
- Editor visual y sistema de eventos accesible.
- Exportación web y Android.
- Prototipado rápido de mecánicas, UI y escenas sencillas.
- Extensible con JavaScript.

**Riesgos**
- La lógica compleja de economía, simulación, permisos y contratos puede volverse difícil de mantener si se expresa principalmente como eventos visuales.
- No conviene que la lógica autoritativa del MMO viva dentro del cliente.
- Dependencia opcional de servicios/funciones cloud de pago para ciertos flujos de publicación o colaboración.
- Menos adecuado que Godot/Phaser para una arquitectura TypeScript/código estrictamente diseñada y testeada.

**Juicio:** útil para prototipos visuales y pruebas de interacción; no lo seleccionaría como base principal del cliente persistente.

Fuentes:
- https://gdevelop.io/
- https://gdevelop.io/pricing
- https://gdevelop.io/page/gdevelop-for-game-studios-indies-and-education

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.5 libGDX — potente, pero demasiado code-first para nuestra primera opción

**Licencia:** Apache 2.0.

**Fortalezas**
- Android, escritorio, iOS y HTML5/WebGL desde una API común.
- Buenas APIs 2D, batching de sprites, atlas, tilemaps TMX, UI, física, audio y herramientas comunitarias.
- Control fino, rendimiento y ecosistema Java.
- Framework maduro y multiplataforma.

**Riesgos**
- Es un framework code-first, no un editor visual completo para diseñar niveles.
- Requiere construir o integrar más herramientas de escenas, contenido, UI y pipeline.
- Java/Kotlin añade otra decisión de stack y más carga de aprendizaje.
- El backend HTML5 y sus dependencias deben validarse para el caso real; no asumir paridad perfecta con Android.

**Juicio:** alternativa seria para un equipo Java con experiencia y deseo de controlar cada subsistema. No ofrece una ventaja suficiente sobre Godot para nuestro equipo y calendario actuales.

Fuentes:
- https://libgdx.com/features/
- https://libgdx.com/funding/
- https://github.com/libgdx/libgdx

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.6 Cocos Creator — técnicamente atractivo, condiciones del editor por revisar

**Licencia:** el repositorio del runtime Cocos Engine v3.8.9 declara MIT. Sin embargo, el acuerdo del editor Cocos Creator distingue el motor abierto de componentes del editor cerrados y contiene condiciones propias.

**Fortalezas**
- C++ para infraestructura de runtime y TypeScript para APIs/lógica de alto nivel.
- 2D/3D, editor, animación, UI, físicas y pipeline.
- Android y Web; tecnología orientada a rendimiento multiplataforma.
- TypeScript encaja con el stack web.

**Riesgos**
- No debemos asumir que el editor completo tiene exactamente la misma licencia MIT que el runtime.
- La documentación/condiciones de distribución del editor y sus modificaciones requieren revisión antes de adoptar.
- Ecosistema y herramientas pueden ser menos familiares para el equipo.
- No se ha comprobado la calidad de su PWA/offline ni el rendimiento en los móviles objetivo.

**Juicio:** técnicamente merece reconocimiento, pero la separación entre runtime MIT y editor bajo acuerdo propio reduce su ventaja de autonomía. Mantenerlo como alternativa de investigación, no como candidato principal.

Fuentes:
- https://github.com/cocos/cocos-engine
- https://github.com/cocos/cocos-engine/blob/v3.8.9/licenses/EDITOR_license_and_terms_en.txt
- https://github.com/cocos/cocos-engine/blob/v3.8.9/package.json

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.7 Bevy — interesante a largo plazo, prematuro para esta entrega

**Licencia:** MIT o Apache 2.0.  
**Lenguaje:** Rust.

**Fortalezas**
- ECS/data-oriented, adecuado conceptualmente para grandes cantidades de entidades.
- Rust ofrece control de memoria y concurrencia.
- Abierto, extensible y con renderizado moderno.
- Interesante para simulación o cliente altamente personalizado.

**Riesgos**
- Ecosistema/editor integrado menos maduro que Godot.
- Curva de aprendizaje alta y cambios de API entre versiones pre-1.0.
- Android y WebAssembly requieren validación adicional.
- El coste de construir herramientas y pipeline es elevado.

**Juicio:** no lo elegiría para el primer cliente de NÉMESIS. Su modelo ECS puede inspirar el Simulation Core, sin obligarnos a adoptar Bevy como motor.

Fuentes:
- https://bevy.org/
- https://github.com/bevyengine/bevy

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.8 MonoGame — framework para equipos C#, no solución lista para el proyecto

**Licencia:** Microsoft Public License, con algunas partes bajo licencias distintas; el proyecto es gratuito y open source.

**Fortalezas**
- Control de bajo nivel, Android y escritorio.
- Adecuado para 2D y equipos con experiencia C#.
- Sin runtime fees ni royalties.

**Riesgos**
- No es un editor completo: escenas, mapas, UI y herramientas se construyen/integran.
- La documentación oficial consultada marca Web como “coming soon” en la tabla de plataformas, así que no sirve como apuesta segura para PWA.
- Requiere más ingeniería de base que Godot.

**Juicio:** descartado para la primera versión web-first; podría tener sentido en un producto nativo C#.

Fuentes:
- https://monogame.net/
- https://docs.monogame.net/articles/getting_started/platforms.html

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.9 LÖVE (Love2D) — excelente minimalismo, demasiadas piezas externas

**Licencia:** zlib.  
**Lenguaje:** Lua.

**Fortalezas:** muy ligero, simple, buen punto de partida para 2D y control directo del código.

**Riesgos:** no tiene editor de escenas completo; Android/web requieren rutas y herramientas adicionales; no resuelve la distribución PWA de forma nativa.

**Juicio:** bueno para prototipos 2D pequeños, no para el cliente multiplataforma persistente que queremos.

Fuente: https://love2d.org/

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.10 raylib — biblioteca gráfica, no motor completo

**Licencia:** zlib/liberal.  
**Lenguaje principal:** C, con bindings.

**Fortalezas:** ligera, sencilla, multiplataforma y útil para prototipos/tecnología propia.

**Riesgos:** no trae editor de escenas, pipeline de contenido, UI de juego, animación/tilemaps de alto nivel ni flujo PWA listo. Construiríamos demasiado.

**Juicio:** no elegir como motor principal. Puede ser útil para herramientas pequeñas o experimentos técnicos.

Fuente: https://www.raylib.com/

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.11 Unity Personal — no es la opción gratuita/autónoma preferida

Unity tiene un plan Personal gratuito sujeto a sus términos, elegibilidad y límites comerciales vigentes. No es software open source y no permite el mismo nivel de autonomía sobre el motor que Godot. Es potente y multiplataforma, pero añade una relación contractual y complejidad innecesaria para este 2D.

**Juicio:** no recomendado frente a Godot para este proyecto, salvo que aparezca una necesidad concreta de ecosistema Unity o contratación de equipo especializado.

Fuente: https://unity.com/products

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 4.12 Unreal Engine — descartado por desajuste de alcance

Unreal es un motor completo y potente, pero orientado especialmente a experiencias 3D de alta fidelidad. Su coste operativo, tamaño, complejidad y requisitos de dispositivo no se justifican para un MMO 2D pixel art mobile-first. Sus condiciones comerciales tampoco son equivalentes a una licencia MIT.

**Juicio:** no es candidato práctico para este producto.

Fuente: https://www.unrealengine.com/

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 5. Resumen comparativo

| Motor | 2D/editor integrado | Android | Navegador | Licencia/autonomía | Veredicto |
|---|---|---|---|---|---|
| Godot 4 | Excelente | Nativo | WebAssembly/WebGL2 | MIT | **Primero** |
| Phaser 4 | Bueno, más código/herramientas propias | Web/PWA | Nativo web | MIT | **SELECCIONADO por NC-068** |
| Defold | Bueno | Nativo | HTML5 | Defold License | **Descartado para primera implementación (histórico)** |
| GDevelop | Editor visual muy accesible | Sí | Sí | MIT; servicios con límites/planes | Prototipos |
| libGDX | APIs buenas, code-first | Sí | HTML5 | Apache 2.0 | Alternativa técnica |
| Cocos Creator | Editor completo | Sí | Sí | Runtime MIT; editor con términos propios | Investigar licencia |
| Bevy | ECS fuerte, editor menos maduro | Sí, validar | WASM, validar | MIT/Apache 2.0 | Futuro/experimental |
| MonoGame | Framework, no editor completo | Sí | Web en evolución | Ms-PL y avisos terceros | No para web-first |
| LÖVE | Minimalista | Con ruta adicional | No nativo oficial equivalente | zlib | No |
| raylib | Biblioteca, no editor | Sí, según plataforma | Compilación específica | zlib | No |
| Unity Personal | Excelente | Sí | Sí | Propietaria, plan condicionado | No preferido |
| Unreal | Excelente 3D | Sí, exigente | No ruta web general equivalente | Propietaria/royalties | Descartado |

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 6. Arquitectura recomendada, independiente del motor

El cliente solo presenta el mundo y envía intenciones. El servidor valida y el Simulation Core procesa las reglas.

- **Cliente:** Godot inicialmente, aislado detrás de adaptadores.
- **Simulation Core:** servicio propio, determinista, por eventos y pruebas; no depende de nodos Godot ni de escenas Phaser.
- **Backend:** identidad, API, WebSocket, permisos, persistencia y transacciones.
- **Datos:** contratos versionados, eventos idempotentes y snapshots.
- **PWA:** si el motor final no gestiona bien la experiencia web, mantener una shell web externa para login, descargas, actualizaciones y servicios; no fingir que el juego completo funciona offline.
- **Seguridad:** servidor autoritativo. El cliente nunca decide CUP/NEM/CUP-R, inventario, propiedad, multas, contratos ni resultados.

No crear microservicios prematuramente. Empezar con un backend modular y procesos separados solo cuando la carga lo justifique.

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 7. Benchmark de aceptación obligatorio para Phaser 4

NC-068 ya seleccionó el motor. No implementar escenas duplicadas en Godot/Defold. Construir una escena de aceptación con assets, lógica y configuración visual representativos en Phaser 4:

1. Distrito cubano 2D de referencia, cámara oblicua 3/4, pixel-perfect.
2. Mapa con al menos 4 chunks visibles y carga/descarga de chunks.
3. 50 NPC visibles con animación y movimiento; prueba adicional de 100.
4. 500 NPC simulados fuera de pantalla por scheduler/eventos, no como sprites activos.
5. Edificios con entrada/salida e interiores.
6. UI del teléfono, inventario y panel de mercado.
7. Conexión WebSocket, pérdida de red, reconexión y reconciliación.
8. Android real de gama baja y media; navegador móvil real.
9. Medición de APK/paquete web, primera carga, memoria, FPS/frame time p50/p95, CPU, temperatura, batería y latencia.
10. Prueba de 30 minutos y prueba de reanudación después de suspender la app.

**Matriz de hardware:** incluir el móvil Android modesto disponible para pruebas y al menos otro dispositivo de nivel medio. No inferir resultados de emulador ni de PC.

**Criterios de aceptación propuestos para el prototipo, sujetos a confirmar con hardware:**
- objetivo 30 FPS sostenidos en móvil de gama baja; 60 FPS como objetivo en gama media;
- p95 de frame time ≤33,3 ms para objetivo de 30 FPS;
- sin fugas de memoria ni degradación continua durante 30 minutos;
- sin duplicar transacciones al reconectar;
- primera carga web y tamaño de descarga medidos con caché fría y caliente;
- movimiento y UI usables con pantalla táctil.

No establecer un límite de MB definitivo hasta tener la primera compilación y conocer la conectividad real de los jugadores.

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 8. Regla de decisión al terminar el benchmark

> **HISTORICAL_SNAPSHOT.** Esta regla pertenece al corte anterior a NC-068. Godot, Phaser y Defold ya no son tres opciones abiertas: la decisión vigente está en `docs/DECISION_LOG.md` y el estado actual en `docs/status/CURRENT_STATUS.md`.

Elegir Godot si:
- el APK nativo cumple el objetivo de rendimiento;
- su exportación web es suficientemente fluida y carga en un tiempo aceptable;
- el editor reduce claramente el coste de construir distritos, edificios, UI y animaciones;
- el puente web/PWA no se convierte en una fuente de fallos.

Elegir Phaser si:
- la experiencia en navegador es requisito principal e innegociable;
- ofrece una ventaja medible de carga y rendimiento web;
- el equipo puede asumir construir/integrar herramientas de edición;
- el empaquetado Android satisface el uso real.

Elegir Defold si:
- ofrece una mejora clara de tamaño, memoria, batería o FPS;
- su editor cubre el pipeline de contenido necesario;
- la integración de UI, PWA y backend no exige más trabajo que las otras opciones;
- la licencia es aceptada por el propietario.

Si ninguno supera los criterios, revisar el alcance del cliente, no iniciar un motor propio de inmediato. Un motor propio solo se reconsidera si una limitación demostrada de los tres candidatos bloquea el producto y el coste de resolverla supera el coste total de mantener tecnología propia.

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 9. Recomendación histórica — SUPERSEDIDA POR NC-068

Esta sección conserva la recomendación preliminar emitida antes de que el propietario cerrara la decisión. No debe utilizarse como instrucción vigente. NC-068 selecciona Phaser 4 + TypeScript para el mundo 2D web; Godot 4 y Defold no se desarrollarán en paralelo para la primera versión. La aceptación de rendimiento Phaser en Android modesto y navegador móvil sigue pendiente. No construir motor gráfico propio. La separación del repositorio de NEMESIS_MCA se ejecutó; la visibilidad actual de `Lean031110/NEMESIS_Cuba` es pública y no constituye un gate de selección del motor (NC-067).

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 10. Limitaciones de esta investigación

- Es una comparación documental de características y licencias, no una auditoría jurídica.
- No se compilaron proyectos ni se midieron FPS, memoria, temperatura, batería o tamaño.
- “Gratuito” no significa que todos los servicios cloud, publicación, plugins o activos sean gratuitos.
- Las licencias de plugins, assets, fuentes y herramientas se deben auditar individualmente.
- Las versiones y condiciones pueden cambiar; fijar versiones exactas y revisar licencias antes de iniciar desarrollo.

## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# Fuentes principales

Se priorizaron páginas oficiales de licencia, documentación y repositorios de los motores. Las páginas comparativas de terceros solo sirvieron para descubrir candidatos, no para decidir condiciones legales.


## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 11. Perfil gráfico y de inmersión aprobado por el propietario

El propietario confirma que no desea gráficos de alta potencia. El objetivo es **sencillez visual con inmersión**, no fidelidad gráfica ni efectos espectaculares.

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# Objetivos visuales
- 2D pixel art de baja resolución lógica, cámara top-down oblicua 3/4.
- Escenarios limpios, reconocibles y con identidad cubana; pocos colores bien elegidos.
- Personajes pequeños, expresivos y animaciones cortas reutilizables.
- Tilemaps, atlas, chunks y oclusión simple; escalado nítido.
- Interiores funcionales, no renderizados complejos.
- Efectos modestos: lluvia sencilla, charcos opcionales, sombras falsas/sprites, luces estáticas o muy limitadas.
- No usar 3D, ray tracing, postprocesado pesado, blur global ni simulación física compleja como requisitos.

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# La inmersión vendrá del mundo
- Ambiente sonoro por zona y hora: calles, parque, cafetería, lluvia, interiores y transporte.
- Música contextual opcional y controles de volumen.
- Ciclo día/noche legible y cambios de ambiente.
- Rutinas NPC: abrir negocios, ir al trabajo, conversar, comprar, viajar y regresar a casa.
- Mundo reactivo: inventarios agotados, eventos, clima, transporte y precios que cambian.
- Interacciones útiles y feedback rápido: puertas, objetos, conversaciones, trabajos y actividades.
- UI coherente del teléfono virtual, animaciones de estado y notificaciones.
- Detalles pequeños que refuercen presencia: ventiladores, luces de ventanas, banderas, árboles, carteles y sonidos locales.

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# Consecuencia para la elección del motor
Este objetivo reduce la importancia de la potencia del renderer y aumenta la importancia de las herramientas 2D, facilidad de producir contenido, compatibilidad web/móvil y bajo coste de mantenimiento. NC-068 elige Phaser por el requisito de navegador/PWA; la decisión se reabre solo si el benchmark de aceptación muestra un incumplimiento objetivo. No asignar ventajas por características 3D que el juego no necesita.

### 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# Benchmark visual reducido
La escena de comparación no debe ser una demo espectacular. Debe incluir:
1. Un distrito pequeño con plaza, una calle, una tienda, una vivienda y un interior.
2. Personaje con cuatro direcciones y 3–5 animaciones básicas.
3. 20–30 NPC visibles como prueba inicial, con rutina sencilla; prueba de estrés posterior a 50.
4. Ciclo día/noche, lluvia ligera y audio ambiental.
5. UI del teléfono y una interacción de negocio.
6. Prueba de 30 minutos en Android modesto y navegador móvil.
7. Medir FPS/frame time, memoria, tamaño, carga, temperatura, batería y coste de desarrollo.

La meta es que se sienta vivo y responda con fluidez, no impresionar con efectos. Los criterios cuantitativos de rendimiento del documento siguen vigentes, pero no deben forzar efectos visuales innecesarios.


## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 12. Revisión de versión de referencia al 2 de diciembre de 2026

La página oficial de versiones indica Godot 4.7.2 como stable, publicada el 18 de agosto de 2026; Godot 4.8 estaba en release candidate 1, publicada el 27 de noviembre de 2026. Por reproducibilidad, el primer benchmark formal debe usar 4.7.2 estable y puede añadir 4.8 RC1 como prueba exploratoria separada. No convertir la candidata en dependencia de producción sin release estable y verificación de plugins/exportación. Fuentes y fecha están registradas en research/SOURCES.md.

Esta comprobación de versión pertenece al análisis histórico de Godot y no cambia la decisión vigente. NC-068 selecciona Phaser 4 + TypeScript; Godot y Defold quedan descartados para la primera implementación. Sigue pendiente el benchmark de aceptación del cliente Phaser en Android y navegador real.


## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# 12. Decisión final de selección — NC-068 (2026-12-02)

La comparación original se conserva como evidencia histórica de alternativas. La decisión que manda a partir de esta sección es Phaser 4 + TypeScript para el mundo 2D del cliente web.

Motivos:
1. El producto prioriza navegador móvil/PWA y escritorio web; no requiere una APK nativa como primera distribución.
2. Phaser funciona directamente en HTML5, ofrece renderer WebGL/Canvas y soporta JavaScript/TypeScript.
3. React puede conservar el DOM accesible para teléfono, formularios, bancos, social, portal y Dashboard, mientras Phaser gestiona solamente el mundo.
4. Se evita mantener dos runtimes gráficos y una exportación WebAssembly cuando la vía prioritaria es web.

Godot 4 y Defold quedan como opciones descartadas para la primera implementación, no como motores a mantener en paralelo. Esta decisión no elimina la obligación de pruebas en teléfonos reales. El primer distrito de producción debe superar el benchmark de aceptación documentado; si no lo supera, se reabre la decisión con métricas y no por preferencia.

Fuentes oficiales verificadas:
- https://www.phaser.io/oss/docs — Phaser 4, HTML5, WebGL/Canvas y TypeScript.
- https://www.phaser.io/oss/docs/phaser/getting-started/installation — instalación oficial.
- https://phaser.io/download/license — licencia del framework.


## 

> **HISTORICAL_SNAPSHOT de evaluación.** Las referencias a cámara top-down oblicua 3/4 describen el corte 2026-12-02 y quedan supersedidas por VIS-002 (isométrico 2.5D). La evaluación de motor (Phaser 4) sigue vigente; la proyección no.

# Nota de vigencia — auditoría documental 2026-12-17

Las comparaciones, puntuaciones cualitativas, versiones y recomendaciones de Godot/Defold que aparecen en las secciones de investigación son registros históricos del proceso de selección. No son instrucciones activas para construir motores paralelos. La decisión vigente es NC-068 y está reflejada en la sección 12 y en `docs/DECISION_LOG.md`. El trabajo pendiente es validar rendimiento/compatibilidad del cliente Phaser en dispositivos reales, no repetir una competición de tres motores.
