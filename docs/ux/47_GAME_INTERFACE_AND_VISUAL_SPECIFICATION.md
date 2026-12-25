# 47 — Especificación integral de interfaz de NÉMESIS CUBA

**Estado:** SPECIFIED. Documento canónico de experiencia visual y comportamiento del cliente.
**Alcance:** portal público, entrada, HUD del mundo 2D, teléfono, paneles contextuales, navegación, estados y adaptación móvil/PC.
**Precedencia:** complementa docs 24, 28, 34 y 39. La dirección visual 2D oblicua 3/4 y el estilo Costumbrismo Pixel Caribeño ya están aprobados. Este documento define cómo debe sentirse y comportarse la interfaz; no afirma que esté implementada.

**Actualización de precedencia — 2026-12-25:** para la composición de la experiencia jugable, este documento se complementa con [UX-001 — Mundo a pantalla completa, HUD persistente y centro de aplicaciones](UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md). UX-001 manda sobre la jerarquía mundo/HUD/teléfono, el viewport completo, la orientación y la composición del centro de aplicaciones cuando una descripción de esta especificación refleje la antigua carcasa estrecha de teléfono. Se mantienen aquí los requisitos de componentes, accesibilidad, contenido, estados y calidad que no entren en conflicto. Ambos documentos están especificados; no implican implementación.

---

## 1. Objetivo de experiencia

La interfaz debe hacer que el jugador sienta que está viviendo dentro de una ciudad cubana contemporánea, no administrando un conjunto de formularios. El mundo 2D es el centro de la experiencia. El teléfono virtual es el centro de administración personal. Los edificios son puntos físicos de interacción y no simples decorados.

Principios obligatorios:

1. **El mundo manda:** el mapa ocupa la mayor superficie posible; los paneles nunca lo tapan sin motivo.
2. **El teléfono es el centro de servicios:** banco, trabajo, viajes, perfil, inventario futuro, mensajes y ayuda se organizan allí.
3. **Información progresiva:** mostrar primero lo necesario; los detalles aparecen al abrir una ficha.
4. **Acciones comprensibles:** cada botón explica qué hará, cuánto cuesta, cuánto tarda y qué requisito puede impedirlo.
5. **Respuesta inmediata y honesta:** confirmar una acción solo cuando el núcleo local o el servidor correspondiente la haya aceptado.
6. **Móvil primero:** usable con una mano, controles táctiles grandes y texto legible.
7. **Ligera:** arte pixelado, paneles compactos, animaciones discretas, carga por demanda y sin vídeos automáticos.
8. **Coherencia cubana:** señalética, arquitectura, vocabulario, comercios, transporte y ambiente visual propios; sin caricaturizar ni copiar otros juegos.
9. **Accesible:** contraste, foco visible, teclado, escalado de texto, movimiento reducido y alternativas al color.
10. **Estado visible:** conexión, hora de Cuba, ubicación y actividad actual nunca deben quedar ocultos.

## 2. Identidad visual y sistema de diseño

### 2.1 Dirección artística

- Nombre: **Costumbrismo Pixel Caribeño**.
- Cámara: 2D top-down oblicua 3/4, cuadrícula ortogonal; no usar diamantes isométricos.
- Tile de referencia: 16×16 px; personaje aproximado 16×32 px; escalado entero y nearest-neighbor.
- Pivote de personajes en los pies; profundidad por coordenada Y.
- Arquitectura: portales, balcones, mosaicos hidráulicos, tejas, patios, parques, bodegas, cafeterías, paradas, terminales, guaguas, almendrones, bicicletas y vegetación tropical.
- El arte debe ser original o contar con licencia comercial compatible y atribución registrada. No copiar sprites, mapas, interfaz o personajes de Stardew Valley, Sunflower Land u otras obras.

### 2.2 Paleta semántica

Usar tokens centralizados, no colores aislados repetidos por componente:

- Fondo profundo: azul petróleo/verde noche.
- Superficie principal: azul verdoso oscuro.
- Superficie elevada: un tono más claro, sin perder contraste.
- Texto principal: crema claro.
- Texto secundario: gris salvia claro.
- Acento de acción primaria: coral/terracota.
- Acento económico: oro envejecido, solo para cantidades y datos monetarios.
- Acento informativo: turquesa.
- Éxito: verde legible.
- Advertencia: ámbar.
- Error: coral/rojo con icono y texto; nunca depender solo del color.
- Separadores: líneas finas de baja intensidad.

No usar neón excesivo, glassmorphism pesado, gradientes en cada tarjeta ni sombras grandes por todas partes. La interfaz debe sentirse cálida, contemporánea y ligeramente artesanal.

### 2.3 Tipografía, iconos y densidad

- Tipografía UI: sans-serif legible del sistema.
- Cifras de reloj, saldos, IDs y datos técnicos: monoespaciada.
- Títulos breves, con jerarquía clara; evitar textos completos en mayúsculas.
- Iconos simples y consistentes, acompañados de etiqueta en acciones importantes.
- No usar emojis como sustituto permanente de iconografía funcional.
- Tamaño base recomendado: 16 px en móvil; nunca reducir texto esencial por debajo de 12 px.
- Interlineado de lectura 1.4–1.6.
- Áreas táctiles objetivo: 44×44 CSS px como mínimo; preferible 48×48.
- Separación suficiente para evitar pulsaciones accidentales.

### 2.4 Componentes base

Construir un sistema reutilizable:
- Button: primary, secondary, quiet, destructive, icon-only con etiqueta accesible.
- IconButton: estado normal, hover/focus, pressed, disabled.
- Card: surface, elevated, interactive.
- Chip/Badge: estado, categoría, contador; no decorar sin significado.
- ProgressBar: valor y texto accesibles.
- Meter: energía, ánimo, salud y necesidades futuras.
- Tabs: navegación entre secciones de una app.
- Modal/Sheet: confirmaciones y formularios cortos.
- Toast: resultado breve, no sustituye errores persistentes.
- EmptyState: explica por qué no hay datos y cuál es el siguiente paso.
- Skeleton: solo para carga real; no simular datos.
- Tooltip: información secundaria, nunca requisito crítico exclusivo de hover.
- FormField: label, ayuda, error y estado de validación.
- StatusBanner: conexión, mantenimiento, modo local o datos desactualizados.

Cada componente define estados default, hover, focus-visible, pressed, loading, disabled, error y success cuando aplique.

## 3. Arquitectura de pantallas

La experiencia se divide en cinco superficies:

1. **Portal público:** antes de entrar al juego.
2. **Entrada y recuperación:** carga, creación local/proceso de cuenta cuando exista backend, selección de personaje.
3. **Mundo jugable:** mapa, personaje y HUD.
4. **Teléfono y paneles:** servicios personales y administración de vida.
5. **Superficies de sistema:** inventario, diálogo contextual, mapa ampliado, viaje, descanso como actividad del personaje, ayuda, errores y mantenimiento.

No mezclar portal público con el HUD del juego. El motor 2D no debe cargarse en la portada.

## 4. Portal público

Diseño responsive, rápido y con una primera pantalla que explique el juego sin prometer sistemas no implementados.

### 4.1 Cabecera

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cee7dd3d01bab2df769642f7b473ac3be5118c81ac06ddeef8b87bbb6672b695 -->

- Logotipo y nombre.
- Navegación: El juego, Mundo, Novedades, Ayuda.
- Botones: Entrar y Crear cuenta.
- Menú compacto en móvil.
- No mostrar botones que lleven a páginas inexistentes.

En las rutas de acceso, el formulario precede a la descripción del producto tanto en el DOM como en pantalla. Comprobar a 360 × 640 que se ve el primer control sin desplazamiento y que el nombre NÉMESIS no se divide con guiones.

<!-- /coderabbit-ai-generated:v1 -->

### 4.2 Hero

- Imagen/captura real del juego, no un mockup presentado como gameplay.
- Titular corto: «Tu vida. Tu barrio. Tu historia.» (texto provisional editable).
- Explicación: simulador de vida persistente inspirado en Cuba contemporánea.
- Acción primaria: Jugar / Entrar.
- Acción secundaria: Conocer el mundo.
- Etiqueta de estado clara: prototipo local, alpha, beta o disponible; nunca inventar disponibilidad.
- En prototipo, mostrar aviso de que no hay servidor ni multijugador.

### 4.3 Secciones

- Cómo se juega: crear personaje, explorar, trabajar, administrar recursos y convivir.
- Mundo: 16 territorios de diseño; indicar qué zonas están jugables, en desarrollo o planificadas.
- Sistemas: empleo, economía, transporte, vivienda y vida social; distinguir IMPLEMENTED de PLANNED.
- Novedades: notas de versión con fecha.
- Estado del servicio: solo cuando exista servicio online.
- Ayuda y reglas comunitarias.
- Información legal, privacidad, edad y licencias.
- Donaciones/tienda solo cuando superen sus gates legales y operativos.

## 5. Pantalla de entrada y creación del personaje

### 5.1 Carga

La pantalla de carga utiliza estados reales del documento 39: BOOT, COMPATIBILITY, ASSETS, AUTH, CONNECT, SYNC, READY, DEGRADED, MAINTENANCE y FATAL. En modo prototipo local puede mostrarse una secuencia simplificada, claramente etiquetada.

Debe mostrar:
- Logo y versión del cliente.
- Nombre de la fase actual en lenguaje comprensible.
- Progreso solo si se puede medir; de lo contrario, indicador indeterminado con mensaje específico.
- Acción Reintentar cuando sea segura.
- Aviso de conexión y datos locales cuando corresponda.

Nunca dejar spinner infinito ni inventar porcentaje.
- La composición de referencia puede incluir avatar, saludo y nombre/personaje, categoría y ubicación actual, pero solo después de recuperar esos datos de la sesión/servidor; antes se usa la marca del juego y un estado neutro.
- Las fases aparecen como pasos ordenados: completadas, activa y pendientes. Un check solo se muestra tras la confirmación de la fase real; nunca se simula una conexión o sincronización exitosa.
- Puede incluir una tarjeta inferior «¿Sabías que…?» con un consejo breve, útil y verificable del manual/Academia. El consejo debe pertenecer a una función disponible o identificarse claramente como futura; no presentar reglas hipotéticas como vigentes.
- No afirmar «tu vida está guardada» hasta confirmar en servidor la persistencia de la sesión/snapshot correspondiente. Mantener visibles los errores y acciones de recuperación.

### 5.2 Creación

- Campo username de 3–18 caracteres según regla actual del prototipo.
- Selector de territorio de origen con las 15 provincias y el municipio especial.
- Vista previa del avatar cuando el editor de apariencia esté implementado.
- Resumen de condiciones iniciales: asignación ficticia, vivienda inicial y limitaciones de la versión.
- Botón «Entrar al mundo».
- Validación inline junto al campo; conservar lo escrito tras error.
- No pedir nombre legal, teléfono, dirección, PIN ni credenciales bancarias para crear personaje.

En la versión online, el formulario de cuenta y el de personaje son pasos separados. Correo privado para login/recuperación cuando el backend exista; no se convierte en dato público.

## 6. Pantalla principal del mundo

### 6.1 Composición de escritorio

- El mundo es la ruta/superficie principal y ocupa el viewport completo; no se monta dentro de una carcasa estrecha de teléfono.
- HUD superior compacto (15–20 % de altura como máximo), con marca discreta, identidad, ubicación/hora, saldos separados, necesidades y estado/actividad real; los datos secundarios se contraen.
- Canvas Phaser ocupa el resto del viewport, sin letterboxing fijo que desperdicie el formato panorámico.
- El acceso «Mi teléfono» es el único control global permanente del borde inferior; el resto de acciones son contextuales.
- Al abrir «Mi teléfono», el centro de aplicaciones sustituye al HUD y usa el espacio disponible como workspace ancho; al cerrarlo vuelve a la misma escena/cámara/posición.
- El jugador puede compactar u ocultar información secundaria desde Ajustes, sin esconder alertas críticas.

### 6.2 Composición móvil

- El mundo ocupa todo el viewport bajo un HUD de altura objetivo 15–18 %; nunca más de aproximadamente el 20 % en estado normal.
- HUD en una o dos filas compactas: identidad, ubicación/hora, dinero en mano y banco, necesidades y conexión; plegar detalles secundarios.
- Canvas llena el área restante y se adapta al alto de retrato sin recortarse a una relación 3:2 obligatoria.
- «Mi teléfono» permanece fijo en la zona inferior segura como único control global; interacciones de mundo aparecen por contexto.
- Al abrir el centro de aplicaciones, este ocupa el viewport, oculta el HUD y muestra dashboard, apps, carpetas y búsqueda; al volver se conserva el contexto del mundo.
- Responder a portrait y landscape, incluidos cambios de orientación, sin reiniciar escena ni perder ruta/cámara.
- Respetar safe areas, notch, teclado virtual y tamaño táctil; no exigir teclado físico ni hover.

### 6.3 HUD y reglas de información

Orden de prioridad:
1. Estado crítico (error, conexión, acción bloqueada, viaje/turno en curso).
2. Ubicación y hora.
3. CUP disponible.
4. Necesidades esenciales.
5. Objetivo y acción contextual.
6. Datos secundarios (logros, estadísticas, reputación futura).

Mostrar el saldo con unidad y aclaración de moneda ficticia en primera visita. No mostrar NEM/CUP-R mientras no existan. No representar un saldo calculado localmente como saldo oficial online.

Los medidores muestran valor numérico y etiqueta; color no es la única señal. Al tocar un medidor se abre una explicación de qué lo modifica y cómo recuperarlo.

### 6.4 Cámara y mundo

- Seguimiento suave del personaje, sin mareo ni retraso excesivo.
- Zoom por pasos discretos, limitado por legibilidad y rendimiento.
- Oclusión por profundidad Y.
- Edificios con señalética legible y punto de interacción claro.
- Resaltar edificio cercano con contorno/sombra/indicador y texto.
- No depender de encontrar un píxel exacto: mostrar botón «Interactuar» cuando el personaje esté dentro del radio.
- En móvil, permitir toque en destino con feedback visual; cancelar destino al usar control direccional.
- Evitar que el personaje atraviese paredes; colisiones visibles y consistentes.
- Abrir el centro de aplicaciones nunca pausa el reloj mundial ni la simulación. La visibilidad de la escena puede cambiar, pero no se crea una pausa global ni personal.

### 6.5 Overlay de descanso (siesta)

Cuando el personaje inicia una siesta desde el mundo, la escena jugable permanece visible detrás de una capa oscura/translúcida. En móvil, el contenido de descanso se presenta como una tarjeta anclada en la zona inferior segura; en escritorio, como panel compacto sobre la escena, sin tapar innecesariamente al personaje ni las señales importantes del entorno.

La tarjeta contiene:
- Icono de luna/descanso y título de estado, por ejemplo «Echando una siesta».
- Cuenta atrás visible en segundos, derivada de `startedAtMs` y `endsAtMs` confirmados por el servidor.
- Barra de progreso de la ventana de 30 segundos; el cálculo visual puede interpolarse en el cliente, pero nunca determina cuándo termina la siesta ni cuándo se acredita la recuperación.
- Acción «Levantarse» únicamente si el dominio incorpora y autoriza cancelar anticipadamente la siesta. Si no existe esa operación, no mostrar un botón que aparente funcionar; mostrar el estado y el tiempo restante.

Mientras está activa:
- Atenuar el HUD secundario, el mapa y los controles incompatibles; conservar legibles la hora, el estado de conexión y cualquier aviso crítico.
- Bloquear movimiento del personaje y acciones incompatibles con el descanso. No bloquear consultas inocuas ni ocultar errores de sincronización.
- El reloj mundial, NPC, calendario y necesidades continúan avanzando: la siesta es una actividad del personaje, nunca una pausa global ni una línea temporal personal congelada (NC-101/NC-102; docs 07 y `WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md`).
- Al completar la ventana, retirar el overlay y reflejar la recuperación solo después de la confirmación autoritativa. Aplicarla una sola vez incluso tras reconexión o reinicio. No fijar aquí una cantidad de energía; se lee del registro de parámetros/balance.

La cuenta atrás no debe reiniciarse al reabrir el teléfono, cambiar de app, volver de segundo plano o reconectar. Para lectores de pantalla, anunciar inicio y finalización, no cada cambio de segundo. El overlay respeta `prefers-reduced-motion` y las safe areas.

## 7. Teléfono virtual

El teléfono es la interfaz principal de servicios y aplicaciones. Se llama «teléfono» por su papel como organizador de módulos; no necesita una carcasa física ni debe imitar el hardware, operador o interfaz de una marca real. Su composición responde a UX-001.

### 7.1 Carcasa y navegación

- Vista de Inicio con cuadrícula de apps.
- Barra superior con hora y conexión reales; batería solo cuando el navegador exponga un dato fiable y el diseño justifique mostrarlo. No usar operador, señal o porcentajes ficticios.
- Dock inferior fijo, separado del área que se desplaza, con hasta cinco accesos principales del preset activo. El resto de aplicaciones permanece en el catálogo/cuadrícula desplazable; búsqueda y accesos esenciales siguen disponibles. No crear un segundo dock ni duplicar navegación dentro de cada app.
- Búsqueda global de apps y servicios.
- Carpetas, búsqueda, orden personalizable y dock son capacidades objetivo del catálogo extensible; no limitar el diseño a una lista fija de apps.
- Botón Atrás siempre visible en móvil; Escape y Alt+Left donde proceda en PC.
- Cerrar teléfono devuelve exactamente al mismo punto del mundo y conserva la cámara.
- No abrir dos apps simultáneamente en el mismo teléfono salvo que se diseñe explícitamente multitarea.

### 7.2 Inicio

- Saludo por username.
- Tarjetas compactas: estado personal, saldo CUP, actividad en curso y avisos importantes.
- Accesos rápidos configurables: Banco, Trabajo, Viajar, Mapa, Ayuda.
- Avisos pendientes con fecha y prioridad.
- Tutorial inicial visible y descartable, con opción de reabrirlo.
- La composición detallada de Inicio, el lanzador desplazable y el dock fijo se especifican en docs/18 §2.1 y en la ampliación de referencia del §19 de este documento.

### 7.3 Apps y orden de presentación

**Disponibles en el prototipo actual:** Inicio, Perfil, Banco, Trabajo, Viajar, Ayuda y Ajustes. Las apps futuras deben ocultarse o aparecer como «Próximamente» sin controles engañosos.

**Catálogo futuro, sujeto a implementación y feature flags:**
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:226d673d35039bc625de0bdb21e145d0c296dc5330e128bff7e83b14857c1c60 -->

- Mapa y Misiones. La región Misiones debe poder enfocarse y desplazarse con teclado aunque no haya recompensas disponibles.
- Notificaciones y Mi perfil. Verificar el contraste de la pestaña y la categoría seleccionadas también con la bandeja vacía.

<!-- /coderabbit-ai-generated:v1 -->
- Némesis Bank.
- CADECA.
- Revolico.
- Mercado Estatal.
- Bodega y Oficina de Correos.
- Vivienda y Energía del Hogar.
- Trabajo y Negocios.
- Educación y Salud.
- Transporte.
- Némesis Social.
- Publicidad.
- Noticias, Encuestas, Elecciones y Eventos.
- Ayuda / Academia y Soporte.
- Tienda NEM y Donaciones, bloqueadas hasta gate legal.
- Ajustes.

El teléfono no mostrará app de Administración a usuarios normales.

### 7.4 Plantilla interna de cada app

Todas las apps siguen el mismo patrón:
1. Título, icono y frase de propósito.
2. Resumen/estado actual.
3. Acción principal.
4. Datos relevantes en tarjetas o lista.
5. Requisitos, coste, tiempo y consecuencias antes de confirmar.
6. Historial/recibos cuando aplique.
7. Ayuda contextual.
8. Estados loading, empty, error, offline, disabled y success.

Cada app tiene manual contextual conectado al documento 34.

## 8. Pantallas funcionales del prototipo

### 8.1 Banco

- Encabezado Némesis Bank y etiqueta «CUP ficticio».
- Saldo derivado del libro mayor, no editable desde UI.
- Estado de conciliación visible: cuadrado / incidencia.
- Historial ordenado cronológicamente con concepto, fecha y cantidad.
- Detalle de asiento/recibo disponible sin exponer datos privados.
- En esta fase no inventar botones de transferir, ahorro, préstamos ni tarjetas si no están implementados.
- Mensajes de error deben explicar saldo insuficiente o acción no disponible.

### 8.2 Trabajo

- Mostrar empleo actual o estado «Sin empleo».
- Centro de trabajo y distancia/ubicación.
- Vacantes con requisitos, horario y paga de prueba claramente etiquetada.
- Acción solicitar/aceptar contrato solo si existe.
- Turno en curso con progreso, duración restante y recompensa esperada identificada como estimación.
- Al completar, confirmar nómina tras asiento contable.
- Evitar doble cobro por doble toque o reconexión.

### 8.3 Viajar

- Selector de origen y destino; origen actual no editable.
- Lista de territorios con duración, tarifa y estado.
- Resumen de ruta y paradas cuando existan datos.
- Confirmación con precio y tiempo antes de viajar.
- Bloquear si falta saldo, hay turno/acción incompatible o destino no disponible.
- Durante el viaje, mostrar ruta, destino y tiempo restante; no permitir cobro duplicado.
- No mostrar mapas geográficos falsos: el prototipo usa territorios esquemáticos.

### 8.4 Perfil

- Username, avatar provisional, provincia de origen y estadísticas implementadas.
- Datos personales privados nunca visibles aquí.
- Personalización futura por capas, sin prometer elementos no creados.

### 8.5 Ayuda y Ajustes

- Tutorial por pasos, glosario, controles y manuales.
- Ajustes de volumen, sonido, idioma si se implementa, escala UI, contraste, movimiento reducido, HUD y controles.
- Botón para restablecer partida local con confirmación clara y advertencia irreversible.
- En el prototipo, explicar que los datos viven en ese navegador y pueden perderse al borrar sus datos.

## 9. Interacciones con edificios

Al acercarse a un edificio:
- Mostrar nombre, tipo y una frase que explique su función.
- Mostrar acción primaria clara: Abrir banco, Ver vacantes, Comprar alimentos, Ir a terminal, Descansar.
- Mostrar coste/requisito antes de ejecutar.
- Permitir interacción con tecla E, toque/click o botón accesible.
- Si la función está planificada, informar «Servicio aún no disponible» sin cobrar ni cambiar estado.
- Si está cerrado por horario del juego, mostrar horario y siguiente apertura solo cuando esa regla exista.

La ficha contextual no debe cubrir al personaje ni el botón del teléfono.

## 10. Diálogos, confirmaciones y notificaciones

- Diálogos cortos, con lenguaje natural cubano neutral, sin estereotipos ni exceso de jerga.
- Confirmaciones obligatorias para acciones irreversibles, gasto relevante, borrar partida y operaciones futuras de propiedad.
- Mostrar importe total, moneda, destino y consecuencias.
- Toast para resultado breve; historial para eventos importantes.
- Notificaciones con categoría, hora, origen y estado leído/no leído.
- No interrumpir movimiento con popups para eventos no críticos.
- No usar modal para cada acción rutinaria.

## 11. Estados de sistema y errores

Aplicar doc 39:
- BOOT/COMPATIBILITY/ASSETS/AUTH/CONNECT/SYNC/READY.
- DEGRADED con lecturas cacheadas y fecha de sincronización.
- MAINTENANCE con sistemas afectados y actualización.
- FATAL con código de incidente, reintentar o volver a zona segura.
- En el prototipo local, mostrar claramente «Partida local» y no fingir conexión online.

En modo online:
- Pérdida de WebSocket: banner persistente «Reconectando».
- Acciones económicas deshabilitadas hasta confirmación del servidor.
- Datos cacheados marcados como desactualizados.
- Errores 401/403, 409, 429 y 5xx con acciones específicas.
- Botón copiar código y reportar problema.
- No mostrar stack trace, token, ruta local ni datos privados.

## 12. Accesibilidad

- Navegación completa por teclado.
- Foco visible y orden lógico.
- Etiquetas accesibles para canvas, botones e iconos.
- Alternativa DOM para información e interacciones esenciales del mapa; no dejar todo el juego encerrado en un canvas inaccesible.
- Texto escalable hasta 200% sin perder funciones.
- Contraste WCAG 2.2 AA como objetivo mínimo para texto y controles.
- No comunicar éxito/error solo con color o animación.
- Respetar prefers-reduced-motion y ajuste interno.
- No parpadear ni usar animaciones rápidas repetidas.
- Controles táctiles grandes, separación y alternativa a gestos complejos.
- Mensajes de estado anunciables por lector de pantalla sin inundar cada frame.

## 13. Rendimiento y adaptación

- Cargar solo distrito actual y recursos visibles/próximos.
- Atlas de sprites comprimidos y versionados; no cargar regiones nacionales completas al entrar.
- Escalado pixel-perfect y evitar blur.
- Limitar efectos, filtros y partículas en móvil modesto.
- No renderizar UI React en cada frame; separar snapshot de simulación y render.
- Medir FPS, memoria, tiempo de carga, tamaño inicial y uso de CPU en Android real y navegador.
- Definir presets bajo/medio/alto después del benchmark, no inventar mínimos de hardware.
- Objetivo visual estable; cualquier presupuesto numérico final se registra en doc 44 tras medición.

## 14. Reglas de contenido y monetización en UI

- CUP se etiqueta como moneda ficticia.
- NEM y CUP-R no aparecen en prototipo.
- Nada de pay-to-win, loot boxes o presión de compra.
- Publicidad pagada siempre identificada y no tapa acciones críticas.
- No activar tienda, donaciones o pagos reales hasta aprobación legal, proveedor, territorios y operación.
- No usar música comercial sin derechos; audio puede estar apagado por defecto.

## 15. Flujo principal del jugador

1. Abre el juego y ve la versión/estado.
2. Crea o carga personaje.
3. Entra en el distrito; recibe orientación breve.
4. Identifica ubicación, hora, saldo y necesidades.
5. Se mueve con teclado o toque.
6. Se acerca a un edificio y ve su acción contextual.
7. Abre teléfono para consultar banco, trabajo o viajes.
8. Ejecuta una acción y recibe resultado verificable.
9. Observa el cambio en el mundo/HUD y en el historial.
10. Continúa jugando o sale; el prototipo guarda localmente.

Cada paso debe poder completarse sin tutorial externo.

## 16. No objetivos de esta especificación

- No decide motor definitivo ni sustituye benchmark.
- No define arte final de cada sprite ni mapa geográfico real.
- No crea backend, cuentas, WebSocket, multijugador ni pagos.
- No autoriza usar assets de terceros sin licencia.
- No convierte pantallas planificadas en funcionalidades existentes.
- No fija salarios, precios, límites o parámetros económicos definitivos.

## 17. Criterios de aceptación visual y funcional

La interfaz no se considera terminada por verse atractiva en una captura. Debe superar:

1. Capturas comparables de portal, creación, mundo, teléfono, Banco, Trabajo, Viajar y errores en escritorio y móvil.
2. Uso completo a 360×800 CSS px sin scroll horizontal ni botones cortados.
3. Uso a 768 px tablet y 1366×768 escritorio.
4. Todas las acciones primarias alcanzables en máximo dos pasos desde el HUD/teléfono.
5. Abrir/cerrar teléfono conserva ubicación, cámara y estado.
6. Ninguna app planificada ejecuta acciones inexistentes.
7. Cada coste se ve antes de confirmar; cada movimiento CUP tiene recibo/historial.
8. No se confirma una acción económica sin resultado del dominio autoritativo.
9. Teclado, foco, lector de pantalla y contraste pasan revisión manual.
10. No hay texto ilegible, solapamientos, targets táctiles pequeños ni HUD que oculte el personaje.
11. Medición en Android físico y navegador con resultados registrados.
12. Pruebas visuales/regresión para estados loading, empty, disabled, error, offline y success.

### Evidencias obligatorias

- Capturas por viewport y pantalla.
- Lista de dispositivos/navegadores y versiones.
- Resultados de test automatizado y manual.
- Medición de rendimiento.
- Incidencias conocidas y deuda visual.
- Checklist doc 42 actualizado sin marcar VERIFIED antes de demostrarlo.

## 18. Orden de implementación recomendado

1. Auditar UI actual y crear inventario de pantallas/componentes.
2. Corregir responsive móvil sin cambiar reglas del núcleo.
3. Crear tokens y componentes accesibles.
4. Refinar HUD del mundo y controles.
5. Refinar carcasa y navegación del teléfono.
6. Unificar diseño interno de Banco, Trabajo, Viajar, Perfil, Ayuda y Ajustes.
7. Completar estados loading/empty/error/offline.
8. Añadir pruebas responsive, accesibilidad y visual regression.
9. Probar en Android físico y navegador.
10. Actualizar docs 46, CURRENT_STATUS y checklist 42 con evidencia real.

**Regla final:** el prototipo actual es la referencia funcional, no el límite visual definitivo. Mejorar la interfaz sin romper las reglas del núcleo, no añadir sistemas de juego nuevos como excusa para rediseñar y no presentar como disponible nada que no esté implementado.


---

## 18. Fuente única de estilos y componentes — actualización 2026-12-10

Esta especificación define los flujos y la experiencia del juego, pero **no autoriza a cada página a crear su propia paleta, tipografía, escala de medidas o componentes**. La implementación visual debe obedecer el sistema compartido:

- Contrato: [Sistema de diseño compartido](../../docs/design/DESIGN_SYSTEM.md).
- Tokens: `packages/design-system/tokens.css`.
- Estilos globales: `packages/design-system/base.css`.
- Componentes React: `packages/design-system/components.tsx`.
- Reglas para agentes: `AGENTS.md`.

Todas las pantallas del jugador, teléfono, HUD, overlays y administración deben reutilizar los mismos componentes y tokens. La composición puede cambiar según la función y el contexto, pero la identidad visual, los estados de controles, la tipografía, los radios, las medidas y los espacios deben mantenerse consistentes.

No se añaden colores o dimensiones arbitrarias en CSS ni estilos inline. Cuando falte un patrón, se amplía el paquete compartido y se actualizan sus pruebas y documentación. El control obligatorio es `npm run design:check`, ejecutado también en CI.



## 19. Correspondencia con referencias visuales externas — 2026-12-17

Las tres capturas de Cubita Life aportadas por el propietario se utilizan como **referencia de composición y jerarquía**, no como especificación de reglas de juego ni como permiso para reutilizar su marca, código, textos, iconos, sprites, tipografías o assets. La identidad final debe ser NÉMESIS CUBA y obedecer `packages/design-system/`, `docs/design/DESIGN_SYSTEM.md` y VIS-001 para el arte del mundo.

| Referencia | Patrón que se adopta | Fuente NÉMESIS que gobierna |
|---|---|---|
| Mundo durante la siesta | Escena atenuada + panel inferior con estado, cuenta atrás y progreso; restricciones solo para acciones incompatibles | §6.5, NC-101/NC-102, docs 07 y contrato continuo de tiempo |
| Teléfono | Inicio de un vistazo, tarjetas contextuales, misiones, recomendaciones, búsqueda, catálogo vertical y dock persistente | §7.1–7.4 y docs 18/28 |
| Entrada/carga | Marca, avatar cuando esté disponible, etapas reales, progreso medible, consejo útil y recuperación clara | §5.1 y docs 39 |

Los datos del clima, cartera, reputación, misiones, avisos, ubicación, avatar y estado de conexión se muestran únicamente si existe una fuente vigente y autorizada. El clima debe corresponder a la ubicación actual del personaje, no inferirse de su provincia de origen. La cartera muestra CUP ficticio confirmado; no añadir diamantes ni una moneda ajena al modelo económico de NÉMESIS. No presentar premios, servicios o aplicaciones todavía deshabilitados como disponibles.

**Estado de esta ampliación: SPECIFIED.** No declara que el overlay de siesta, el dashboard completo del teléfono ni el splash descrito estén IMPLEMENTED o VERIFIED. Para alcanzar VERIFIED hacen falta implementación integrada, pruebas de comportamiento y accesibilidad, capturas por viewport y evidencia en navegador/dispositivo según §17.


### 19.1 Brecha observada en el código — corte 2026-12-17

Inspección documental de `main` en `9676288f503b60a70a5996f68f050aff404dbf2b` (sin prueba visual de navegador en esta actualización):

- `HomeApp.tsx` ya presenta saludo, hora, energía, saciedad, cartera CUP, accesos rápidos y un resumen del mundo. Aún no representa la composición completa de la referencia: no se verificó el bloque de clima, misiones destacadas, «Para ti hoy», búsqueda global y cuadrícula completa con dock fijo.
- `PhoneShell.tsx` ya tiene navegación y catálogo de apps, pero su configuración actual de navegación principal contiene siete entradas. Debe reconciliarse con el objetivo de hasta cinco accesos fijos y el resto del catálogo desplazable; no añadir un segundo dock paralelo.
- `WorldApp.tsx` muestra una tarjeta de siesta dentro del contenido de la app. No se verificó el overlay sobre la escena con oscurecimiento, cuenta atrás y panel anclado descrito en §6.5.
- Corregido en la rama de v0.1 (NC-101/NC-102): `HomeApp.tsx` y `WorldApp.tsx` ya no afirman que la siesta detiene el tiempo del personaje, y `packages/domain/src/life.ts` y `packages/game-store/src/life.ts` aplican el tiempo real continuo sin `timeOffsetMs`. La migración `0032` respalda la retirada. No se declara verificado en dispositivo real.
- La pantalla de entrada de §5.1 y docs 39 tiene estados técnicos especificados; esta inspección no aporta evidencia de una splash integrada con avatar, pasos visuales y consejo contextual ni de su validación en un navegador real.

Por tanto, la interfaz de referencia queda **SPECIFIED / NOT VERIFIED**. La implementación requiere una entrega posterior que alinee dominio, persistencia, API, UI y pruebas con NC-101/NC-102; no basta con cambiar el texto o dibujar una cuenta atrás.
